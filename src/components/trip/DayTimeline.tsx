/**
 * 하루 타임라인 (S3·S6 공통). 표시 규칙은 docs/design.md "타임라인"을 따른다.
 * 입력은 groupByDay(draft)가 만든 DaySchedule 한 개다.
 */
import type { DaySchedule } from "@/lib/trip";
import { TRAVEL_MODE_LABEL } from "@/lib/trip";

interface DayTimelineProps {
  day: DaySchedule;
  /** `다시 계산됨` 표시 여부. 수동 수정 결과를 보여주는 S5·S6에서 켠다. */
  showRecalculated?: boolean;
}

export function DayTimeline({ day, showRecalculated = false }: DayTimelineProps) {
  if (day.entries.length === 0) {
    return <p className="empty">이 날은 배치된 장소가 없습니다.</p>;
  }

  return (
    <>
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
                  {showRecalculated && item.recalculated && <span className="recalc-badge">다시 계산됨</span>}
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
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>
    </>
  );
}
