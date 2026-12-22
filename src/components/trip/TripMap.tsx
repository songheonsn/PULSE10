/**
 * 좌표 배치도: 위경도를 거리 비율(위쪽이 북쪽)대로 SVG에 옮겨 번호 마커로 그린다. 도로·지명 같은 지도 배경은 없다.
 * - S2·S3·S4·S6은 카카오·Google 지도(RegionTripMap)를 쓰고, 키가 없거나 지도를 불러오지 못하면 이 배치도로 대신 그린다(variant="fallback").
 * - 마커 번호는 넘겨받은 label을 그대로 쓴다(S3·S6은 seq, S2·S4는 list_no).
 * - showRoute면 마커를 넘겨받은 순서대로 선으로 잇는다(S3·S6).
 * - 핀은 --pin 색, '새로 추가'(dashed)는 점선 테두리.
 * - size="large"는 세로가 긴 배치도로 그린다(S2 F-03 '지도 크게 보기').
 */
import type { LatLng } from "@/types";
import { coordinateLayoutCaption, projectToViewport, type CoordinateLayoutVariant, type MapMarker } from "@/lib/map";

/** default는 목록 위 작은 지도, large는 S2 '크게 보기'의 세로가 긴 지도 (카카오·Google 지도도 같은 값을 받는다) */
export type TripMapSize = "default" | "large";

interface TripMapProps {
  markers: MapMarker[];
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
  /** 방문 순서 연결선 표시 */
  showRoute?: boolean;
  /** 화면 읽기 프로그램용 지도 제목. 예: "1일차 방문 순서 지도" */
  label: string;
  emptyMessage?: string;
  /** 기본(default)은 목록 위 작은 지도, large는 크게 보기용 세로가 긴 지도 */
  size?: TripMapSize;
  /** fallback이면 지도를 불러오지 못해 대신 그린다는 안내를 붙인다(S3·S4·S6). */
  variant?: CoordinateLayoutVariant;
}

const VIEWPORTS = {
  default: { width: 360, height: 220, paddingX: 64, paddingY: 32 },
  large: { width: 360, height: 520, paddingX: 64, paddingY: 40 },
} as const;
const MARKER_R = 14;

export function TripMap({
  markers,
  center,
  showRoute = false,
  label,
  emptyMessage = "표시할 장소가 없어요.",
  size = "default",
  variant = "layout",
}: TripMapProps) {
  const viewport = VIEWPORTS[size];
  const caption = coordinateLayoutCaption(variant, markers.length);
  const points = projectToViewport(markers, center, viewport);
  const routeText = markers
    .map((m) => `${m.label} ${m.name}${m.pinned ? "(핀)" : ""}${m.dashed ? "(새로 추가)" : ""}`)
    .join(" → ");

  return (
    <figure className="trip-map">
      <svg
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        role="img"
        aria-label={markers.length > 0 ? `${label}: ${routeText}` : `${label}: ${emptyMessage}`}
      >
        <rect className="trip-map-bg" width={viewport.width} height={viewport.height} rx={12} />

        {showRoute && points.length > 1 && (
          <polyline
            className="trip-map-route"
            points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
            fill="none"
          />
        )}

        {markers.map((marker, i) => {
          const { x, y } = points[i];
          return (
            <g key={marker.id} className="trip-map-marker" data-pinned={marker.pinned || undefined}>
              <circle
                cx={x}
                cy={y}
                r={MARKER_R}
                className={`trip-map-dot${marker.pinned ? " is-pinned" : ""}${marker.dashed ? " is-dashed" : ""}`}
              />
              <text x={x} y={y} className="trip-map-label" textAnchor="middle" dominantBaseline="central">
                {marker.label}
              </text>
              <text x={x} y={y + MARKER_R + 12} className="trip-map-name" textAnchor="middle">
                {marker.name}
              </text>
            </g>
          );
        })}

        {markers.length === 0 && (
          <text x={viewport.width / 2} y={viewport.height / 2} className="trip-map-empty" textAnchor="middle">
            {emptyMessage}
          </text>
        )}
      </svg>
      {caption && <figcaption className="trip-map-caption">{caption}</figcaption>}
    </figure>
  );
}
