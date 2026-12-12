/**
 * 담은 장소 목록 (F-02). 목록 번호(list_no)·이름·분류를 표시하고 삭제를 지원한다. S2·S4에서 함께 쓴다.
 * 번호는 지도 마커 번호(F-03)와 같은 list_no다.
 */
import type { Place, TripPlace, Uuid } from "@/types";

interface PlaceListProps {
  /** list_no 순으로 정렬된 담은 장소 (getListedPlaces 결과) */
  items: { tripPlace: TripPlace; place: Place }[];
  onRemove: (tripPlaceId: Uuid) => void;
}

export function PlaceList({ items, onRemove }: PlaceListProps) {
  return (
    <section aria-labelledby="listed-places-title">
      <h2 id="listed-places-title">
        담은 장소 <span className="muted">{items.length}곳</span>
      </h2>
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
                </span>
                <span className="stop-category">{place.category}</span>
              </div>
              <button
                type="button"
                className="remove-button"
                aria-label={`${place.name} 삭제`}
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
