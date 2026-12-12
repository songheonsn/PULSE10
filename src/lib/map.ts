/**
 * 지도 표시용 공통 계산 (S2·S3·S4·S6). 지도 제공자 연동 전에는 위경도를 화면 좌표로 옮겨 그린다.
 * 제공자를 붙일 때도 마커 목록(MapMarker[])은 그대로 넘기고, 이 파일의 투영 함수만 쓰지 않으면 된다.
 * 표시 규칙은 docs/design.md "지도 핀·마커"를 따른다.
 */
import type { LatLng, TripDraft } from "@/types";
import { getListedPlaces, type DaySchedule } from "./trip";

/** 지도에 찍을 마커 한 개 */
export interface MapMarker {
  /** 목록·타임라인의 같은 항목과 맞추는 키 (trip_places.id) */
  id: string;
  /** 마커 번호. S3·S5·S6은 seq, S2·S4는 list_no */
  label: number;
  name: string;
  lat: number;
  lng: number;
  /** 핀 장소: --pin 색 */
  pinned: boolean;
  /** S4 '새로 추가': 점선 테두리 */
  dashed?: boolean;
}

/** 선택한 날짜의 마커 (seq 순). 다른 날짜의 장소는 넣지 않는다. */
export function getDayMarkers(day: DaySchedule): MapMarker[] {
  return day.entries.map(({ item, tripPlace, place }) => ({
    id: tripPlace.id,
    label: item.seq,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    pinned: tripPlace.is_pinned,
  }));
}

/**
 * 담은 장소 전체의 마커 (S2 F-03, list_no 순).
 * 목록(PlaceList)과 같은 getListedPlaces 결과로 만들므로 목록 번호와 마커 번호가 항상 같다.
 */
export function getListedMarkers(draft: TripDraft): MapMarker[] {
  return getListedPlaces(draft).map(({ tripPlace, place }) => ({
    id: tripPlace.id,
    label: tripPlace.list_no,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    pinned: tripPlace.is_pinned,
  }));
}

export interface MapViewport {
  width: number;
  height: number;
  /** 좌우 여백(px). 마커 아래 장소 이름이 잘리지 않게 둔다. */
  paddingX: number;
  /** 위아래 여백(px) */
  paddingY: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

/** 마커가 한 곳뿐이거나 아주 가까울 때 쓰는 최소 범위(도). 약 500m */
const MIN_SPAN_DEG = 0.005;

/**
 * 위경도를 뷰포트 안의 x·y로 옮긴다(등장방형 투영, 위도에 따라 경도 폭 보정).
 * 모든 점이 여백 안에 들어오도록 맞추고, 가로·세로 비율은 유지한다.
 * points가 비어 있으면 center를 가운데로 둔다.
 */
export function projectToViewport(points: LatLng[], center: LatLng, viewport: MapViewport): ProjectedPoint[] {
  const ref = points.length > 0 ? points : [center];
  const lats = ref.map((p) => p.lat);
  const lngs = ref.map((p) => p.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  // 경도 1도의 실제 거리는 위도가 높을수록 짧아진다.
  const lngScale = Math.cos((midLat * Math.PI) / 180);

  const spanX = Math.max((Math.max(...lngs) - Math.min(...lngs)) * lngScale, MIN_SPAN_DEG * lngScale);
  const spanY = Math.max(Math.max(...lats) - Math.min(...lats), MIN_SPAN_DEG);
  const innerW = viewport.width - viewport.paddingX * 2;
  const innerH = viewport.height - viewport.paddingY * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);

  return points.map((p) => ({
    x: viewport.width / 2 + (p.lng - midLng) * lngScale * scale,
    // 화면 y는 아래로 갈수록 커지고 위도는 북쪽으로 커진다.
    y: viewport.height / 2 - (p.lat - midLat) * scale,
  }));
}
