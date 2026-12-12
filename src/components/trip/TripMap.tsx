/**
 * 번호 마커 지도 (S3 F-08, S6 F-15, S4 F-11에서 재사용).
 * 지도 제공자 연동 전에는 위경도를 SVG 좌표로 옮긴 배치도로 그린다.
 * - 마커 번호는 넘겨받은 label을 그대로 쓴다(S3·S6은 seq, S4는 list_no).
 * - showRoute면 마커를 넘겨받은 순서대로 선으로 잇는다(S3·S6).
 * - 핀은 --pin 색, '새로 추가'(dashed)는 점선 테두리.
 */
import type { LatLng } from "@/types";
import { projectToViewport, type MapMarker } from "@/lib/map";

interface TripMapProps {
  markers: MapMarker[];
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
  /** 방문 순서 연결선 표시 */
  showRoute?: boolean;
  /** 화면 읽기 프로그램용 지도 제목. 예: "1일차 방문 순서 지도" */
  label: string;
  emptyMessage?: string;
}

const VIEWPORT = { width: 360, height: 220, paddingX: 64, paddingY: 32 };
const MARKER_R = 14;

export function TripMap({ markers, center, showRoute = false, label, emptyMessage = "표시할 장소가 없습니다." }: TripMapProps) {
  const points = projectToViewport(markers, center, VIEWPORT);
  const routeText = markers.map((m) => `${m.label} ${m.name}${m.pinned ? "(핀)" : ""}`).join(" → ");

  return (
    <figure className="trip-map">
      <svg
        viewBox={`0 0 ${VIEWPORT.width} ${VIEWPORT.height}`}
        role="img"
        aria-label={markers.length > 0 ? `${label}: ${routeText}` : `${label}: ${emptyMessage}`}
      >
        <rect className="trip-map-bg" width={VIEWPORT.width} height={VIEWPORT.height} rx={12} />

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
          <text x={VIEWPORT.width / 2} y={VIEWPORT.height / 2} className="trip-map-empty" textAnchor="middle">
            {emptyMessage}
          </text>
        )}
      </svg>
      <figcaption className="trip-map-caption">지도 연동 전 좌표 배치도</figcaption>
    </figure>
  );
}
