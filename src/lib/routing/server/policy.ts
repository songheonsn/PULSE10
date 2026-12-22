/**
 * 구간별 이동수단·제공자 선택 규칙. 서버 전용 순수 함수.
 *
 * 현재 키(카카오 REST, Google Routes)로 실제 조회할 수 있는 조합만 고른다. 지원하지 않는 수단은 추정하지 않고
 * UNSUPPORTED_MODE로 알린다.
 *
 * | 지역 | auto(기본)                                   | walk        | transit                       | car        |
 * |------|----------------------------------------------|-------------|-------------------------------|------------|
 * | 국내 | 직선 1km 이하 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차 (도보·대중교통 카카오맵, 자동차 카카오모빌리티) | 카카오맵 | 카카오맵(자동차로 바꾸지 않음) | 카카오모빌리티 |
 * | 해외 | 직선 1km 이하 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차 (모두 Google) | Google | Google | Google |
 *
 * - 다음 수단으로 넘어가는 것은 제공자가 "경로 없음"이라고 답한 구간뿐이다. 권한·한도·서버 오류는 요청 전체를 실패시킨다.
 * - 국내 도보: 카카오맵 도보 경로 조회(KAKAO_REST_API_KEY, 대중교통과 별도 일 1,000건). 가까운 구간은 대중교통보다
 *   걷는 편이 빠르거나 대중교통 경로가 없어 자동차로 잡히므로(예: 170m가 '자동차 3분'), 해외처럼 도보를 먼저 조회한다.
 * - 국내 대중교통: 카카오맵 대중교통 경로 조회(KAKAO_REST_API_KEY). 출발 시각을 넣을 수 없어 조회 시점 기준이다.
 * - 대중교통 결과가 없는 지역(예: 일본은 Google API로 대중교통이 나오지 않음)은 다음 수단으로 넘어간다.
 */
import type { LatLng } from "@/types";
import { distanceKm } from "../dev-estimate";
import type { TravelModeRequest } from "../types";
import type { TravelConfig } from "./config";
import type { GoogleMode } from "./google";
import { isDomestic } from "./timezone";

/** kakao: 카카오모빌리티 자동차, kakao_transit: 카카오맵 대중교통, kakao_walk: 카카오맵 도보, google: Google Routes */
export type Attempt =
  | { provider: "kakao" }
  | { provider: "kakao_transit" }
  | { provider: "kakao_walk" }
  | { provider: "google"; mode: GoogleMode };

/** auto에서 도보를 먼저 시도하는 직선거리 상한(km, 국내·해외 공통). 도보 약 15~20분 */
export const WALK_FIRST_MAX_KM = 1.0;

export type AttemptPlan = { ok: true; domestic: boolean; attempts: Attempt[] } | { ok: false; message: string };

export function planAttempts(from: LatLng, to: LatLng, mode: TravelModeRequest, config: TravelConfig): AttemptPlan {
  const domestic = isDomestic(from) && isDomestic(to);
  const google = (m: GoogleMode): Attempt => ({ provider: "google", mode: m });
  const kakao: Attempt = { provider: "kakao" };
  const kakaoTransit: Attempt = { provider: "kakao_transit" };
  const kakaoWalk: Attempt = { provider: "kakao_walk" };
  const walkFirst = distanceKm(from, to) <= WALK_FIRST_MAX_KM;

  if (domestic) {
    switch (mode) {
      case "walk":
        return { ok: true, domestic, attempts: [kakaoWalk] };
      case "transit":
        return { ok: true, domestic, attempts: [kakaoTransit] };
      case "car":
        return { ok: true, domestic, attempts: [kakao] };
      default:
        return { ok: true, domestic, attempts: walkFirst ? [kakaoWalk, kakaoTransit, kakao] : [kakaoTransit, kakao] };
    }
  }
  switch (mode) {
    case "walk":
      return { ok: true, domestic, attempts: [google("WALK")] };
    case "transit":
      return { ok: true, domestic, attempts: [google("TRANSIT")] };
    case "car":
      return { ok: true, domestic, attempts: [google("DRIVE")] };
    default:
      return {
        ok: true,
        domestic,
        attempts: walkFirst
            ? [google("WALK"), google("TRANSIT"), google("DRIVE")]
            : [google("TRANSIT"), google("DRIVE")],
      };
  }
}
