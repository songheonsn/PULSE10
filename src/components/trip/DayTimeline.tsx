/**
 * 하루 타임라인 (S3·S6 공통). 표시 규칙은 docs/design.md "타임라인"을 따른다.
 * 입력은 groupByDay(draft)가 만든 DaySchedule 한 개다.
 * 방문 없는 날은 '이날은 일정이 없어요'를 보여 주고, 화면별 다음 행동(S3의 [장소 추가·삭제])은 emptyAction으로 받는다.
 */
import type { ReactNode } from "react";
import type { DaySchedule } from "@/lib/trip";
import { TRAVEL_MODE_LABEL } from "@/lib/trip";
import { hasOpeningHoursOn, OPENING_HOURS_MISSING_NOTICE } from "@/lib/places/hours-notice";
import { DOMESTIC_TRANSIT_NOTICE, hasDomesticTransitLeg } from "@/lib/routing/transit-notice";

interface DayTimelineProps {
  day: DaySchedule;
  /** `다시 계산됨` 표시 여부. 수동 수정 결과를 보여주는 S5·S6에서 켠다. */
  showRecalculated?: boolean;
  /** 방문 없는 날 안내 아래에 둘 버튼. S3은 [장소 추가·삭제], S6은 두지 않는다(docs/design.md "States"). */
  emptyAction?: ReactNode;
}

export function DayTimeline({ day, showRecalculated = false, emptyAction }: DayTimelineProps) {
  if (day.entries.length === 0) {
    return (
      <div className="day-empty">
        <p className="empty">이날은 일정이 없어요</p>
        {emptyAction}
      </div>
    );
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
                {!hasOpeningHoursOn(place, day.date) && <p className="stop-category">{OPENING_HOURS_MISSING_NOTICE}</p>}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>
      {hasDomesticTransitLeg(day) && <p className="day-note">{DOMESTIC_TRANSIT_NOTICE}</p>}
    </>
  );
}
