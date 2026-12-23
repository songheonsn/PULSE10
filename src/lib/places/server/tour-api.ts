/**
 * 한국관광공사 국문 관광정보 서비스(KorService2) 조회. 서버 전용.
 * 카카오 장소의 좌표 주변에서 같은 장소를 찾아(locationBasedList2) 이용시간 원문을 받는다(detailIntro2).
 *
 * - 비밀 키 TOUR_API_KEY(일반 인증키 Decoding)는 URL에 들어가므로 오류 문구에 URL을 넣지 않는다.
 * - 개발 계정은 하루 1,000건이고, 한꺼번에 많이 부르면 일부를 거절한다. 동시 요청을 줄이고 한 번 더 시도한다.
 * - HTTP 200으로도 오류를 보내므로 resultCode를 확인한다. 오류는 예외로 던져 '정보 없음'과 구분한다.
 */
import "server-only";
import type { OpeningHoursPlace } from "../opening-hours-types";
import type { TourHoursText } from "../tour-hours";
import { matchTourPlace, TOUR_SEARCH_RADIUS_M, type TourCandidate } from "../tour-match";
import { SearchError } from "./providers";

const BASE = "https://apis.data.go.kr/B551011/KorService2";
const TIMEOUT_MS = 4000;
const RETRY_DELAY_MS = 400;

export function readTourKey(): string | null {
  return process.env.TOUR_API_KEY?.trim() || null;
}

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

async function requestOnce(operation: string, params: Record<string, string>, key: string): Promise<Row[]> {
  const query = new URLSearchParams({ serviceKey: key, MobileOS: "ETC", MobileApp: "PULSE10", _type: "json", ...params });
  let response: Response;
  try {
    response = await fetch(`${BASE}/${operation}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (error) {
    throw new SearchError("PROVIDER_ERROR", "운영시간을 조회하지 못했습니다.", `${operation} ${error instanceof Error ? error.name : "fetch"}`);
  }
  const body: unknown = await response.json().catch(() => null);
  const root = (body as { response?: { header?: { resultCode?: unknown }; body?: { items?: unknown } } } | null)?.response;
  const code = text(root?.header?.resultCode);
  if (!response.ok || code !== "0000") {
    throw new SearchError(
      response.status === 429 || code === "22" || code === "23" ? "RATE_LIMITED" : "PROVIDER_ERROR",
      "운영시간을 조회하지 못했습니다.",
      `${operation} HTTP ${response.status} code ${code || "없음"}`,
    );
  }
  // 결과가 없으면 items가 빈 문자열이다.
  const items = root?.body?.items;
  const item = items && typeof items === "object" ? (items as { item?: unknown }).item : null;
  return (Array.isArray(item) ? item : item ? [item] : []).filter((row): row is Row => typeof row === "object" && row !== null);
}

async function request(operation: string, params: Record<string, string>, key: string): Promise<Row[]> {
  try {
    return await requestOnce(operation, params, key);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return requestOnce(operation, params, key);
  }
}

/** 유형마다 이용시간·쉬는날 필드 이름이 다르다. */
const HOURS_FIELDS: Record<string, [time: string, rest: string]> = {
  "12": ["usetime", "restdate"],
  "14": ["usetimeculture", "restdateculture"],
  "28": ["usetimeleports", "restdateleports"],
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
  const [timeField, restField] = HOURS_FIELDS[match.contentTypeId];
  const hours = { time: text(detail?.[timeField]), rest: text(detail?.[restField]) };
  return hours.time || hours.rest ? hours : null;
}
