/**
 * 카카오맵 대중교통 경로 조회(국내 버스·지하철). 서버 전용.
 * 문서: https://developers.kakao.com/docs/ko/kakaomap/rest-api#transit
 *
 * - GET https://dapi.kakao.com/v2/routing/publictraffic?start_x&start_y&end_x&end_y (x=경도, y=위도, WGS84)
 * - 키: 기존 KAKAO_REST_API_KEY (Authorization: KakaoAK). 일 1,000건 무료, 넘으면 10원/건.
 *   서버도 하루 상한(TRAVEL_TIME_KAKAO_TRANSIT_DAILY, 기본 1000)을 따로 센다.
 * - 출발 시각 인자가 없다. 결과는 조회한 시점의 대중교통 기준이며 여행 당일 시간표·배차를 반영하지 않는다.
 *   그래서 반영 방식(basis)은 current_traffic으로 기록하고, 화면은 국내 버스·지하철 구간에 그 사실을 안내한다.
 * - 응답 status: OK(routes 있음) / NO_RESULTS / STARTNODES_NULL / ENDNODES_NULL / EQUAL_POINTS / INVALID_REQUEST.
 *   OK 외 앞의 네 값은 "대중교통 경로 없음"(null)이고, INVALID_REQUEST·알 수 없는 값은 제공자 오류다.
 *   권한·한도 오류(본문 code -3·-10 등)는 upstream.ts가 HTTP 상태와 함께 구분한다.
 *
 * 표시 교통수단(기존 travel_mode 4종에 맞춤)
 * - 여러 경로 중 총 소요시간(totalTime)이 가장 짧은 경로를 쓴다.
 * - 경로 type이 SUBWAY면 subway, BUS면 bus.
 * - BUS_AND_SUBWAY(혼합)는 가장 오래 타는 승차 구간(step.time 최대)의 종류를 쓴다. 해외 Google 대중교통과 같은 기준이다.
 *   승차 구간 정보가 없으면 bus로 둔다.
 * - 분은 totalTime(초, 도보 포함)을 올림한 값이다.
 */
import type { LatLng, TravelMode } from "@/types";
import { requestJson, secondsToMinutes, TravelServiceError, type UpstreamContext } from "./upstream";

export const KAKAO_TRANSIT_URL = "https://dapi.kakao.com/v2/routing/publictraffic";

/** 대중교통 경로가 없다는 응답(제공자 오류 아님) */
export const KAKAO_TRANSIT_NO_ROUTE = new Set(["NO_RESULTS", "STARTNODES_NULL", "ENDNODES_NULL", "EQUAL_POINTS"]);

interface TransitStep {
  properties?: { type?: string; time?: number };
}

interface TransitRoute {
  properties?: { type?: string; totalTime?: number };
  steps?: TransitStep[];
}

export interface KakaoTransitBody {
  status?: string;
  routes?: TransitRoute[];
}

const validSeconds = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** 경로 하나의 표시 교통수단 */
export function kakaoTransitMode(route: TransitRoute): TravelMode {
  const type = route.properties?.type;
  if (type === "SUBWAY") return "subway";
  if (type === "BUS") return "bus";
  const rides = (route.steps ?? []).filter((s) => s.properties?.type === "SUBWAY" || s.properties?.type === "BUS");
  if (rides.length === 0) return "bus";
  const longest = rides.reduce((a, b) => ((b.properties?.time ?? 0) > (a.properties?.time ?? 0) ? b : a));
  return longest.properties?.type === "SUBWAY" ? "subway" : "bus";
}

/** 응답 본문 해석. 경로 없음이면 null, 형식이 다르거나 요청 오류면 TravelServiceError */
export function readKakaoTransit(body: KakaoTransitBody | null): { minutes: number; travel_mode: TravelMode } | null {
  const status = body?.status;
  if (status && KAKAO_TRANSIT_NO_ROUTE.has(status)) return null;
  if (status !== "OK") {
    throw new TravelServiceError("PROVIDER_ERROR", `카카오맵 대중교통 응답 오류(status ${status ?? "없음"})`, { cause: { status } });
  }
  const routes = (body?.routes ?? []).filter((r) => validSeconds(r?.properties?.totalTime));
  if (routes.length === 0) throw new TravelServiceError("PROVIDER_ERROR", "카카오맵 대중교통 응답 형식이 달라요.");
  const fastest = routes.reduce((a, b) => (b.properties!.totalTime! < a.properties!.totalTime! ? b : a));
  return { minutes: secondsToMinutes(fastest.properties!.totalTime!), travel_mode: kakaoTransitMode(fastest) };
}

/** 국내 대중교통 구간 하나. 경로가 없으면 null */
export async function kakaoTransitLeg(
  ctx: UpstreamContext,
  key: string,
  from: LatLng,
  to: LatLng,
): Promise<{ minutes: number; travel_mode: TravelMode } | null> {
  const params = new URLSearchParams({
    start_x: String(from.lng),
    start_y: String(from.lat),
    end_x: String(to.lng),
    end_y: String(to.lat),
  });
  const body = (await requestJson(
    ctx,
    "kakaomap",
    1,
    `${KAKAO_TRANSIT_URL}?${params}`,
    { headers: { Authorization: `KakaoAK ${key}` } },
    "kakao_transit",
  )) as KakaoTransitBody | null;
  return readKakaoTransit(body);
}
