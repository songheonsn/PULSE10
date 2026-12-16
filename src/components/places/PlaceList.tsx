/**
 * 담은 장소 목록 (F-02). 목록 번호(list_no)·이름·분류를 표시하고 삭제를 지원한다. S2·S4에서 함께 쓴다.
 * 번호는 지도 마커 번호(F-03)와 같은 list_no다.
 * onTogglePin을 넘기면 장소별 핀 켜기·끄기 버튼을 보여준다 (F-04). 핀 장소는 마커 색과 '핀' 배지로 구별한다.
 */
import type { Place, TripPlace, Uuid } from "@/types";

interface PlaceListProps {
  /** list_no 순으로 정렬된 담은 장소 (getListedPlaces 결과) */
  items: { tripPlace: TripPlace; place: Place }[];
  onRemove: (tripPlaceId: Uuid) => void;
  /** 핀 켜기·끄기. 넘기지 않으면 핀 버튼을 숨긴다. */
  onTogglePin?: (tripPlaceId: Uuid, pinned: boolean) => void;
  /** 삭제·핀 변경을 잠시 막는다(예: S2에서 동선을 만드는 중). */
  disabled?: boolean;
}

export function PlaceList({ items, onRemove, onTogglePin, disabled = false }: PlaceListProps) {
  const pinCount = items.filter(({ tripPlace }) => tripPlace.is_pinned).length;
  return (
    <section aria-labelledby="listed-places-title">
      <h2 id="listed-places-title">
        담은 장소{" "}
        <span className="muted">
          {items.length}곳{pinCount > 0 && ` · 핀 ${pinCount}곳`}
        </span>
      </h2>
      {onTogglePin && items.length > 0 && (
        <p className="list-hint">핀을 켠 장소는 동선을 만들 때 꼭 포함됩니다. 날짜·순서·시각은 바뀔 수 있어요.</p>
      )}
      {items.length === 0 ? (
        <p className="empty">아직 담은 장소가 없습니다. 위에서 장소를 검색해 담아 주세요.</p>
      ) : (
        <ol className="place-list listed-places">
          {items.map(({ tripPlace, place }) => (
            <li key={tripPlace.id}>
              <span className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`} aria-hidden="true">
                {tripPlace.list_no}
              </span>
              <div className="place-info">
                <span className="stop-name">
                  <span className="visually-hidden">{tripPlace.list_no}번 </span>
                  {place.name}
                  {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
                </span>
                <span className="stop-category">{place.category}</span>
              </div>
              {onTogglePin && (
                <button
                  type="button"
                  className={`pin-toggle${tripPlace.is_pinned ? " is-on" : ""}`}
                  aria-pressed={tripPlace.is_pinned}
                  aria-label={`${place.name} 핀 ${tripPlace.is_pinned ? "끄기" : "켜기"}`}
                  disabled={disabled}
                  onClick={() => onTogglePin(tripPlace.id, !tripPlace.is_pinned)}
                >
                  {tripPlace.is_pinned ? "핀 해제" : "핀"}
                </button>
              )}
              <button
                type="button"
                className="remove-button"
                aria-label={`${place.name} 삭제`}
                disabled={disabled}
                onClick={() => onRemove(tripPlace.id)}
              >
                삭제
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
