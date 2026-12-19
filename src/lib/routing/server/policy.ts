/**
 * 구간별 이동수단·제공자 선택 규칙. 서버 전용 순수 함수.
 *
 * 현재 키(카카오 REST, Google Routes)로 실제 조회할 수 있는 조합만 고른다. 지원하지 않는 수단은 추정하지 않고
 * UNSUPPORTED_MODE로 알린다.
 *
 * | 지역 | auto(기본)                                   | walk        | transit                       | car        |
 * |------|----------------------------------------------|-------------|-------------------------------|------------|
 * | 국내 | 카카오 자동차 (설정 시 Google 대중교통 → 카카오 자동차) | 미지원      | 설정 시 Google 대중교통        | 카카오     |
 * | 해외 | 직선 1km 이하 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차 (모두 Google) | Google | Google | Google |
 *
 * - 국내 도보: 카카오모빌리티 도보 API는 제휴 계약 전용이고, Google은 한국 도보 길찾기를 제공하지 않는다.
 * - 국내 대중교통: Google은 한국 대중교통 결과를 주지만, Google 지도가 아닌 지도(카카오)와 함께 표시하면
 *   약관(20.2) 위반이라 TRAVEL_GOOGLE_TRANSIT_KR=1일 때만 쓴다.
 * - 대중교통 결과가 없는 지역(예: 일본은 API로 대중교통이 나오지 않음)은 다음 수단으로 넘어간다.
 */
import type { LatLng } from "@/types";
import { distanceKm } from "../dev-estimate";
import type { TravelModeRequest } from "../types";
import type { TravelConfig } from "./config";
import type { GoogleMode } from "./google";
import { isDomestic } from "./timezone";

export type Attempt = { provider: "kakao" } | { provider: "google"; mode: GoogleMode };

/** 해외 auto에서 도보를 먼저 시도하는 직선거리 상한(km). 도보 약 15~20분 */
export const WALK_FIRST_MAX_KM = 1.0;

export type AttemptPlan = { ok: true; domestic: boolean; attempts: Attempt[] } | { ok: false; message: string };

const KR_WALK_UNSUPPORTED =
  "국내 도보 이동시간은 현재 키로 조회할 수 없어요. 카카오모빌리티 도보 API(제휴 계약) 또는 TMAP 보행자 경로 API 키가 필요해요.";
const KR_TRANSIT_DISABLED =
  "국내 대중교통 이동시간은 기본으로 꺼져 있어요. Google 대중교통(TRAVEL_GOOGLE_TRANSIT_KR=1, Google 지도와 함께 표시할 때만) 또는 ODsay 같은 국내 대중교통 API 키가 필요해요.";

export function planAttempts(from: LatLng, to: LatLng, mode: TravelModeRequest, config: TravelConfig): AttemptPlan {
  const domestic = isDomestic(from) && isDomestic(to);
  const google = (m: GoogleMode): Attempt => ({ provider: "google", mode: m });
  const kakao: Attempt = { provider: "kakao" };

  if (domestic) {
    switch (mode) {
      case "walk":
        return { ok: false, message: KR_WALK_UNSUPPORTED };
      case "transit":
        return config.googleTransitInKorea
          ? { ok: true, domestic, attempts: [google("TRANSIT")] }
          : { ok: false, message: KR_TRANSIT_DISABLED };
      case "car":
        return { ok: true, domestic, attempts: [kakao] };
      default:
        return { ok: true, domestic, attempts: config.googleTransitInKorea ? [google("TRANSIT"), kakao] : [kakao] };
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
        attempts:
          distanceKm(from, to) <= WALK_FIRST_MAX_KM
            ? [google("WALK"), google("TRANSIT"), google("DRIVE")]
            : [google("TRANSIT"), google("DRIVE")],
      };
  }
}
