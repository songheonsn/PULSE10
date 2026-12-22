/**
 * 카카오맵 도보 경로 조회(국내 도보). 서버 전용.
 * 문서: https://developers.kakao.com/docs/ko/kakaomap/rest-api#walking
 *
 * - GET https://dapi.kakao.com/v2/routing/walk?start_x&start_y&end_x&end_y (x=경도, y=위도, WGS84)
 * - 키: 기존 KAKAO_REST_API_KEY (Authorization: KakaoAK). 대중교통과 별도로 일 1,000건 무료, 넘으면 10원/건.
 *   서버도 하루 상한(TRAVEL_TIME_KAKAO_WALK_DAILY, 기본 1000)을 따로 센다.
 * - 경로 옵션(route_mode)은 기본값(BROAD_FIRST, 넓은 길 우선)을 쓴다. 출발 시각 인자는 없다(도보는 시각과 무관).
 * - 응답 status: OK(route 있음) / SAME_POINT / START_LINK_NOT_FOUND / END_LINK_NOT_FOUND / TOO_MANY_SEARCH_LINK /
 *   TOO_FAR_AWAY / ROUTE_RESULT_NOT_FOUND. OK 외 값은 "도보 경로 없음"(null)이라 다음 수단(대중교통)으로 넘어간다.
 *   알 수 없는 status·형식이 다른 응답은 제공자 오류다. 권한·한도 오류는 upstream.ts가 구분한다.
 * - 분은 route.properties.totalTime(초)을 올림한 값이다.
 */
import type { LatLng } from "@/types";
import { requestJson, secondsToMinutes, TravelServiceError, type UpstreamContext } from "./upstream";

export const KAKAO_WALK_URL = "https://dapi.kakao.com/v2/routing/walk";

/** 도보 경로가 없다는 응답(제공자 오류 아님) */
export const KAKAO_WALK_NO_ROUTE = new Set([
  "SAME_POINT",
  "START_LINK_NOT_FOUND",
  "END_LINK_NOT_FOUND",
  "TOO_MANY_SEARCH_LINK",
  "TOO_FAR_AWAY",
  "ROUTE_RESULT_NOT_FOUND",
]);

export interface KakaoWalkBody {
  status?: string;
  route?: { properties?: { totalTime?: number; totalDistance?: number } };
}

/** 응답 본문 해석. 경로 없음이면 null, 형식이 다르면 TravelServiceError */
export function readKakaoWalk(body: KakaoWalkBody | null): number | null {
  const status = body?.status;
  if (status && KAKAO_WALK_NO_ROUTE.has(status)) return null;
  if (status !== "OK") {
    throw new TravelServiceError("PROVIDER_ERROR", `카카오맵 도보 응답 오류(status ${status ?? "없음"})`, { cause: { status } });
  }
  const seconds = body?.route?.properties?.totalTime;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    throw new TravelServiceError("PROVIDER_ERROR", "카카오맵 도보 응답 형식이 달라요.");
  }
  return secondsToMinutes(seconds);
}

/** 국내 도보 구간 하나. 경로가 없으면 null */
export async function kakaoWalkLeg(ctx: UpstreamContext, key: string, from: LatLng, to: LatLng): Promise<number | null> {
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
    `${KAKAO_WALK_URL}?${params}`,
    { headers: { Authorization: `KakaoAK ${key}` } },
    "kakao_walk",
  )) as KakaoWalkBody | null;
  return readKakaoWalk(body);
}
