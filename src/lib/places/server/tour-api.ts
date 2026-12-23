/**
 * 한국관광공사 국문 관광정보 서비스(KorService2) 조회. 서버 전용.
 * 카카오 장소의 좌표 주변에서 같은 장소를 찾아(locationBasedList2) 이용시간 원문을 받는다(detailIntro2).
 *
 * - 비밀 키 TOUR_API_KEY(일반 인증키 Decoding)는 URL에 들어가므로 오류 문구에 URL을 넣지 않는다.
 * - 개발 계정은 하루 1,000건이고, 한꺼번에 많이 부르면 일부를 거절한다. 동시 요청을 줄이고 한 번 더 시도한다.
 *   하루 한도를 넘었으면 다시 시도하지 않고, 한동안 부르지 않고 바로 실패한다(동선 만들기가 기다리지 않게).
 *   한 사람이 하루 한도를 다 쓰지 못하도록 실제 호출 수도 센다.
 * - HTTP 200으로도 오류를 보내므로 resultCode를 확인한다. 오류는 예외로 던져 '정보 없음'과 구분한다.
 */
import "server-only";
import type { OpeningHoursPlace } from "../opening-hours-types";
import type { TourHoursText } from "../tour-hours";
import { matchTourPlace, TOUR_SEARCH_RADIUS_M, type TourCandidate } from "../tour-match";
import { SearchError } from "./providers";
import { RateLimiter } from "./request-guard";

const BASE = "https://apis.data.go.kr/B551011/KorService2";
const TIMEOUT_MS = 4000;
const RETRY_DELAY_MS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 하루 한도(1,000건)보다 조금 적게. 서버 인스턴스마다 따로 센다. */
const DAILY_CALLS = 900;
/** 하루 한도를 넘었다는 응답을 받은 뒤 부르지 않는 시간 */
const QUOTA_BLOCK_MS = 10 * 60_000;
/** 한꺼번에 부른 탓이 아니라 계속 거절당할 때 부르지 않는 시간과 기준 횟수 */
const REFUSED_BLOCK_MS = 60_000;
const REFUSED_LIMIT = 8;

let calls = new RateLimiter({ windowMs: DAY_MS, perClient: DAILY_CALLS, total: DAILY_CALLS });
let blockedUntil = 0;
let refusedInARow = 0;

/** 테스트용: 호출 수와 차단 상태를 처음으로 되돌린다. */
export function resetTourGuard(): void {
  calls = new RateLimiter({ windowMs: DAY_MS, perClient: DAILY_CALLS, total: DAILY_CALLS });
  blockedUntil = 0;
  refusedInARow = 0;
}

const isBlocked = () => Date.now() < blockedUntil;
const rateLimited = (detail: string) => new SearchError("RATE_LIMITED", "운영시간을 조회하지 못했습니다.", detail);

export function readTourKey(): string | null {
  return process.env.TOUR_API_KEY?.trim() || null;
}

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

async function requestOnce(operation: string, params: Record<string, string>, key: string): Promise<Row[]> {
  if (isBlocked()) throw rateLimited(`${operation} 한도 초과로 잠시 중단`);
  if (!calls.take(null).ok) throw rateLimited(`${operation} 이 서버의 하루 호출 상한`);
  const query = new URLSearchParams({ serviceKey: key, MobileOS: "ETC", MobileApp: "PULSE10", _type: "json", ...params });
  let response: Response;
  try {
    response = await fetch(`${BASE}/${operation}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (error) {
    throw new SearchError("PROVIDER_ERROR", "운영시간을 조회하지 못했습니다.", `${operation} ${error instanceof Error ? error.name : "fetch"}`);
  }
  // 한도·키 오류는 _type=json이어도 XML이나 일반 문장으로 온다.
  const raw = await response.text().catch(() => "");
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // 아래에서 결과 코드 없음으로 처리한다.
  }
  const root = (body as { response?: { header?: { resultCode?: unknown }; body?: { items?: unknown } } } | null)?.response;
  const code = text(root?.header?.resultCode);
  if (!response.ok || code !== "0000") {
    const detail = `${operation} HTTP ${response.status} code ${code || "없음"}`;
    if (code === "22" || /LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS|quota exceeded/i.test(raw)) {
      blockedUntil = Date.now() + QUOTA_BLOCK_MS;
      throw rateLimited(detail);
    }
    if (response.status === 429 || code === "23") {
      if (++refusedInARow >= REFUSED_LIMIT) blockedUntil = Date.now() + REFUSED_BLOCK_MS;
      throw rateLimited(detail);
    }
    throw new SearchError("PROVIDER_ERROR", "운영시간을 조회하지 못했습니다.", detail);
  }
  refusedInARow = 0;
  // 결과가 없으면 items가 빈 문자열이다.
  const items = root?.body?.items;
  const item = items && typeof items === "object" ? (items as { item?: unknown }).item : null;
  return (Array.isArray(item) ? item : item ? [item] : []).filter((row): row is Row => typeof row === "object" && row !== null);
}

async function request(operation: string, params: Record<string, string>, key: string): Promise<Row[]> {
  try {
    return await requestOnce(operation, params, key);
  } catch (error) {
    if (isBlocked()) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return requestOnce(operation, params, key);
  }
}

/** 유형마다 이용시간·쉬는날 필드 이름이 다르다. */
const HOURS_FIELDS: Record<string, [time: string, rest: string, season?: string]> = {
  "12": ["usetime", "restdate", "useseason"],
  "14": ["usetimeculture", "restdateculture"],
  "28": ["usetimeleports", "restdateleports", "openperiod"],
  "38": ["opentime", "restdateshopping"],
  "39": ["opentimefood", "restdatefood"],
};

/** 같은 장소의 이용시간 원문. 관광공사에 없거나 원문이 비어 있으면 null, 조회 실패는 예외 */
export async function fetchTourHoursText(place: OpeningHoursPlace): Promise<TourHoursText | null> {
  const key = readTourKey();
  if (!key) throw new SearchError("NOT_CONFIGURED", "운영시간 조회가 설정되지 않았습니다.", "TOUR_API_KEY 없음");

  const nearby = await request(
    "locationBasedList2",
    { mapX: String(place.lng), mapY: String(place.lat), radius: String(TOUR_SEARCH_RADIUS_M), numOfRows: "400", pageNo: "1", arrange: "E" },
    key,
  );
  const match = matchTourPlace(
    place,
    nearby.map((row): TourCandidate => ({
      contentId: text(row.contentid),
      contentTypeId: text(row.contenttypeid),
      title: text(row.title),
      address: text(row.addr1),
      distanceM: Number.parseFloat(text(row.dist)),
    })),
  );
  if (!match) return null;

  const [detail] = await request("detailIntro2", { contentId: match.contentId, contentTypeId: match.contentTypeId }, key);
  const [timeField, restField, seasonField] = HOURS_FIELDS[match.contentTypeId];
  const hours: TourHoursText = { time: text(detail?.[timeField]), rest: text(detail?.[restField]) };
  // 오일장의 장날(쇼핑)과 한 철만 여는 곳의 기간은 따로 온다.
  const fairDays = text(detail?.fairday);
  const season = seasonField ? text(detail?.[seasonField]) : "";
  if (fairDays) hours.fair_days = fairDays;
  if (season) hours.season = season;
  return hours.time || hours.rest || fairDays || season ? hours : null;
}
