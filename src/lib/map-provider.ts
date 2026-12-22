/**
 * 여행지 좌표로 지도 제공자를 정한다 (S3 F-08, S4 F-11, S6 F-15).
 * 국내는 카카오 지도, 해외는 Google 지도. 장소 검색·이동시간 제공자 선택과 같은 기준(isInSouthKorea)을 쓴다.
 * 해외 장소·경로 데이터는 Google에서 오므로 Google 지도 위에 표시한다(Google Maps Platform 약관).
 */
import type { LatLng } from "@/types";
import { isInSouthKorea } from "@/lib/places/region";

export type MapProvider = "kakao" | "google";

export function getMapProvider(center: LatLng): MapProvider {
  return isInSouthKorea(center) ? "kakao" : "google";
}
