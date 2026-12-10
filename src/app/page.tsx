/**
 * 첫 화면: 부산 샘플의 generated.draft를 읽어 여행 정보와 일차별 장소·핀을 보여준다.
 * 공통 세팅 확인용 샘플 화면이며, S3(F-07~F-11)의 실제 구현은 해당 담당 브랜치에서 진행한다.
 * 표시 규칙은 docs/design.md를 따른다.
 */
import { busanSample } from "@/lib/sample";
import {
  TRAVEL_MODE_LABEL,
  formatDateShort,
  formatTripLength,
  getDayCount,
  getListedPlaces,
  getUnscheduledPlaces,
  groupByDay,
} from "@/lib/trip";

export default function HomePage() {
  const draft = busanSample.generatedDraft;
  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);
  const listed = getListedPlaces(draft);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;
  const days = groupByDay(draft);
  const unscheduled = getUnscheduledPlaces(draft);

  return (
    <main className="page">
      <p className="sample-note">샘플 데이터 · docs/examples/busan-trip.json</p>

      <header className="trip-header">
        <h1>{trip.city_name}</h1>
        <p className="trip-period">
          {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} · {formatTripLength(dayCount)}
        </p>
        <ul className="trip-stats">
          <li>{trip.party_size}명</li>
          <li>장소 {listed.length}곳</li>
          <li>핀 {pinCount}곳</li>
          <li>
            하루 {trip.day_start_time}–{trip.day_end_time}
          </li>
        </ul>
      </header>

      {trip.place_count_status !== "ok" && trip.place_count_message && (
        <p className="banner" role="status">
          {trip.place_count_message}
        </p>
      )}

      <section aria-labelledby="days-title">
        <h2 id="days-title">일차별 일정</h2>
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
      </section>

      <section aria-labelledby="places-title">
        <h2 id="places-title">담은 장소</h2>
        <ol className="place-list">
          {listed.map(({ tripPlace, place }) => (
            <li key={tripPlace.id}>
              <span className={`marker marker-list${tripPlace.is_pinned ? " marker-pinned" : ""}`}>
                {tripPlace.list_no}
              </span>
              <span className="stop-name">{place.name}</span>
              <span className="stop-category">{place.category}</span>
              {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
            </li>
          ))}
        </ol>
        {unscheduled.length > 0 && (
          <p className="empty">일정에 배치되지 않은 장소: {unscheduled.map(({ place }) => place.name).join(", ")}</p>
        )}
      </section>
    </main>
  );
}
