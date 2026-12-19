/**
 * 여행지 좌표로 장소 검색 제공자와 검색 범위를 정한다 (F-01·F-02).
 * trips에는 city_name·city_lat·city_lng만 있으므로, 국가 코드를 따로 저장하지 않고 좌표만으로 판단한다.
 * S2·S4·서버가 같은 규칙을 쓰도록 브라우저·서버 공용 순수 함수로 둔다.
 */
import type { LatLng } from "@/types";

/** 실제 API 제공자. 국내는 카카오, 해외는 Google */
export type LivePlaceProvider = "kakao" | "google";

/**
 * 대한민국 영역을 감싼 대략적인 다각형 [경도, 위도].
 * 사각형으로 잡으면 쓰시마·후쿠오카·북한 일부가 들어가므로 해안선·휴전선을 따라 꺾었다.
 * 백령도·울릉도·독도·마라도·가거도를 포함한다. 경계에 아주 가까운 바다 좌표는 정확하지 않을 수 있다.
 */
const SOUTH_KOREA_POLYGON: ReadonlyArray<readonly [number, number]> = [
  [124.5, 38.1], // 백령도 북서
  [124.95, 38.0],
  [125.2, 37.7], // 옹진반도(북한) 남쪽, 연평도 북쪽
  [126.1, 37.65],
  [126.6, 37.78], // 강화·교동 북쪽, 개성 남쪽
  [126.7, 37.95], // 파주
  [127.1, 38.3], // 연천·철원
  [128.0, 38.35],
  [128.4, 38.65], // 고성(강원) 해안
  [129.0, 38.65],
  [131.0, 37.75], // 울릉도 북쪽
  [132.0, 37.6],
  [132.0, 37.0], // 독도 동쪽
  [129.6, 35.6], // 울산 앞바다
  [129.35, 35.15], // 부산 기장 앞바다 (쓰시마 제외)
  [128.9, 34.85],
  [128.3, 34.5],
  [127.5, 33.9], // 거문도 남쪽
  [126.9, 33.1],
  [126.2, 33.0], // 마라도 남쪽
  [125.9, 33.2],
  [124.9, 34.0], // 가거도 서쪽
  [124.5, 35.0],
];

/** 점이 다각형 안에 있는지 (ray casting) */
function insidePolygon(lng: number, lat: number, polygon: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 좌표가 대한민국 안이면 true */
export function isInSouthKorea({ lat, lng }: LatLng): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return insidePolygon(lng, lat, SOUTH_KOREA_POLYGON);
}

/** 여행지 좌표에 맞는 실제 장소 검색 제공자. 국내는 카카오, 해외는 Google */
export function selectPlaceProvider(city: LatLng): LivePlaceProvider {
  return isInSouthKorea(city) ? "kakao" : "google";
}

/** 검색 범위 사각형 (남서·북동 모서리) */
export interface SearchBounds {
  low: LatLng;
  high: LatLng;
}

/** 여행지 중심에서 남북·동서로 검색하는 거리(km). 제주 섬 전체, 도쿄 23구·근교를 덮는 정도 */
export const SEARCH_HALF_SIZE_KM = 45;

const KM_PER_LAT_DEGREE = 111.32;

/**
 * 여행지 중심 좌표를 기준으로 한 검색 범위.
 * 카카오 키워드 검색의 radius는 최대 20km라 넓은 여행지(제주 등)를 덮지 못하므로 rect로, Google은 locationRestriction으로 쓴다.
 */
export function searchBoundsAround({ lat, lng }: LatLng, halfSizeKm = SEARCH_HALF_SIZE_KM): SearchBounds {
  const dLat = halfSizeKm / KM_PER_LAT_DEGREE;
  // 고위도에서 경도 1도의 거리가 짧아지므로 보정한다. 극지방에서 폭이 무한히 커지지 않게 cos 값을 제한한다.
  const dLng = halfSizeKm / (KM_PER_LAT_DEGREE * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));
  const clampLat = (v: number) => Math.min(90, Math.max(-90, v));
  const clampLng = (v: number) => Math.min(180, Math.max(-180, v));
  return {
    low: { lat: clampLat(lat - dLat), lng: clampLng(lng - dLng) },
    high: { lat: clampLat(lat + dLat), lng: clampLng(lng + dLng) },
  };
}
