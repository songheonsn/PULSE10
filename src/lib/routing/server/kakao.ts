/**
 * 카카오모빌리티 길찾기(국내 자동차). 서버 전용.
 * 문서: https://developers.kakaomobility.com/guide/navi-api/start.html
 *
 * - 자동차 길찾기 GET /v1/directions: 현재 교통 기준. 일 10,000건 무료
 * - 미래 운행 정보 GET /v1/future/directions?departure_time=YYYYMMDDHHMM(KST, 현재 이후만): 일 5,000건 무료
 * - 다중 목적지 POST /v1/destinations/directions: 출발지 1곳 → 목적지 최대 30곳, 반경 최대 10km. 일 1,000건 무료
 *   (요청 1건 단위로 적혀 있다. 단건 8원 / 다중 20원이므로 목적지 3곳 이상일 때만 쓴다)
 * 카카오모빌리티는 도보·대중교통 API를 공개하지 않는다(도보는 제휴 계약 필요).
 */
import type { LatLng } from "@/types";
import { distanceKm } from "../dev-estimate";
import { requestJson, secondsToMinutes, type UpstreamContext } from "./upstream";

const BASE = "https://apis-navi.kakaomobility.com";
export const KAKAO_MULTI_MAX_DESTINATIONS = 30;
export const KAKAO_MULTI_RADIUS_M = 10_000;
/** 다중 목적지를 쓰는 최소 목적지 수 (요금 20원 ≥ 단건 8원 × 3) */
export const KAKAO_MULTI_MIN_DESTINATIONS = 3;

interface KakaoRoute {
  result_code?: number;
  key?: string;
  summary?: { duration?: number };
}

const xy = (p: LatLng) => `${p.lng},${p.lat}`;
const headers = (key: string) => ({ Authorization: `KakaoAK ${key}`, "Content-Type": "application/json" });

function readDuration(route: KakaoRoute | undefined): number | null {
  // 0 성공. 1·101~107·301~304 등은 경로 없음(도로를 못 찾음, 교통 장애, 반경 밖 등)
  if (!route || route.result_code !== 0) return null;
  const seconds = route.summary?.duration;
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 ? secondsToMinutes(seconds) : null;
}

/**
 * 자동차 구간 하나. departureKst(YYYYMMDDHHMM)가 있으면 미래 운행 정보 길찾기, 없으면 현재 교통 기준.
 * 경로가 없으면 null.
 */
export async function kakaoCarLeg(
  ctx: UpstreamContext,
  key: string,
  from: LatLng,
  to: LatLng,
  departureKst: string | null,
): Promise<number | null> {
  const params = new URLSearchParams({ origin: xy(from), destination: xy(to), summary: "true" });
  if (departureKst) params.set("departure_time", departureKst);
  const path = departureKst ? "/v1/future/directions" : "/v1/directions";
  const body = (await requestJson(ctx, "kakao", 1, `${BASE}${path}?${params}`, { headers: headers(key) })) as {
    routes?: KakaoRoute[];
  } | null;
  return readDuration(body?.routes?.[0]);
}

/** 다중 목적지 한 줄에 넣을 수 있는 목적지인지 (반경 10km 안) */
export function fitsKakaoMultiRadius(origin: LatLng, destination: LatLng): boolean {
  return distanceKm(origin, destination) * 1000 < KAKAO_MULTI_RADIUS_M;
}

/** 출발지 1곳 → 목적지 여러 곳(최대 30, 반경 10km 안). 목적지 순서대로 분 또는 null */
export async function kakaoCarRow(
  ctx: UpstreamContext,
  key: string,
  origin: LatLng,
  destinations: LatLng[],
): Promise<(number | null)[]> {
  if (destinations.length > KAKAO_MULTI_MAX_DESTINATIONS) throw new RangeError("카카오 다중 목적지는 30곳까지입니다.");
  const body = (await requestJson(ctx, "kakao", 1, `${BASE}/v1/destinations/directions`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify({
      origin: { x: String(origin.lng), y: String(origin.lat) },
      destinations: destinations.map((d, i) => ({ key: String(i), x: String(d.lng), y: String(d.lat) })),
      radius: KAKAO_MULTI_RADIUS_M,
      priority: "TIME",
    }),
  })) as { routes?: KakaoRoute[] } | null;
  const byKey = new Map((body?.routes ?? []).map((r) => [r.key, r]));
  return destinations.map((_, i) => readDuration(byKey.get(String(i))));
}
