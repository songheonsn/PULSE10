/**
 * S6 수정 결과 확인 — F-14 재구성 성공 결과를 보여준다.
 *
 * 지금은 결과 확인용 최소 화면이다. 날짜 탭·타임라인은 F-07~F-11이 S3용으로 만드는 공통 표시를
 * 머지 후 재사용하고, 선택한 날짜의 지도·연결선은 F-15에서 붙인다.
 */
import { TRAVEL_MODE_LABEL, formatDateShort, getUnscheduledPlaces, groupByDay } from "@/lib/trip";
import type { TripDraft } from "@/types";

export function RebuildResult({ draft }: { draft: TripDraft }) {
  const days = groupByDay(draft);
  const pinCount = draft.trip_places.filter((tp) => tp.is_pinned).length;
  const unscheduled = getUnscheduledPlaces(draft);

  return (
    <section aria-labelledby="rebuild-result-title">
      <h2 id="rebuild-result-title">수정 결과 확인</h2>
      <p className="banner" role="status">
        {pinCount > 0
          ? `핀 장소 ${pinCount}곳을 모두 포함해 동선을 다시 짰어요. 날짜·순서·시각은 바뀔 수 있어요.`
          : "담은 장소로 동선을 다시 짰어요."}
      </p>

      {days.map((day) => (
        <article key={day.day_no} className="day">
          <h3 className="day-title">
            {day.day_no}일차 <span>{formatDateShort(day.date)}</span>
          </h3>
          {day.entries.length === 0 ? (
            <p className="empty">배치된 장소가 없습니다.</p>
          ) : (
            <ol className="timeline">
              {day.entries.map(({ item, tripPlace, place, leave_time }) => (
                <li key={item.id} className="timeline-item">
                  {item.travel_mode && item.travel_minutes !== null && (
                    <p className="leg">
                      {TRAVEL_MODE_LABEL[item.travel_mode]} {item.travel_minutes}분
                    </p>
                  )}
                  <div className="stop">
                    <span
                      className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`}
                      aria-label={`방문 순서 ${item.seq}${tripPlace.is_pinned ? ", 핀" : ""}`}
                    >
                      {item.seq}
                    </span>
                    <div className="stop-body">
                      <p className="stop-time">
                        {item.arrive_time}–{leave_time} · {item.stay_minutes}분 체류
                      </p>
                      <p className="stop-name">
                        {place.name}
                        {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
                      </p>
                      <p className="stop-category">{place.category}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="day-total">총 이동 {day.total_travel_minutes}분</p>
        </article>
      ))}

      {unscheduled.length > 0 && (
        <p className="empty">일정에 배치되지 않은 장소: {unscheduled.map(({ place }) => place.name).join(", ")}</p>
      )}
    </section>
  );
}
