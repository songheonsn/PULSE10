/**
 * S3 일정 확인 (F-07). 공통 타입 TripDraft 하나를 입력으로 받는다.
 * 지금은 부산 샘플을 넣고, F-05 연동 후에는 generateItinerary 성공 결과의 draft를 그대로 넘긴다.
 *
 * 날짜 탭(DayTabs)과 타임라인(DayTimeline)은 S6에서도 같은 방식으로 재사용한다.
 * 선택한 날짜(selectedDayNo)는 F-08 지도도 함께 받아 같은 날짜를 표시한다.
 */
"use client";

import { useId, useMemo, useState } from "react";
import type { TripDraft } from "@/types";
import { formatDateShort, formatTripLength, getListedPlaces, groupByDay } from "@/lib/trip";
import { DayTabs, dayPanelId, dayTabId } from "./DayTabs";
import { DayTimeline } from "./DayTimeline";

interface TripReviewProps {
  draft: TripDraft;
}

export function TripReview({ draft }: TripReviewProps) {
  const { trip } = draft;
  const days = useMemo(() => groupByDay(draft), [draft]);
  const listed = useMemo(() => getListedPlaces(draft), [draft]);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;

  const idPrefix = useId();
  const [selectedDayNo, setSelectedDayNo] = useState(1);
  // 다른 초안으로 바뀌어 일수가 줄면 1일차로 되돌린다.
  const selectedDay = days.find((day) => day.day_no === selectedDayNo) ?? days[0];

  return (
    <main className="page">
      <header className="trip-header">
        <h1>{trip.city_name}</h1>
        <p className="trip-period">
          {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} · {formatTripLength(days.length)}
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

      {/* F-06 배너. '장소 더 담기'로 S4 진입은 F-09 작업에서 연결한다. */}
      {trip.place_count_status !== "ok" && trip.place_count_message && (
        <p className="banner" role="status">
          {trip.place_count_message}
        </p>
      )}

      {selectedDay && (
        <section aria-label="일차별 일정" className="day-schedule">
          <DayTabs
            days={days}
            selectedDayNo={selectedDay.day_no}
            onSelect={setSelectedDayNo}
            idPrefix={idPrefix}
          />
          <div
            role="tabpanel"
            id={dayPanelId(idPrefix, selectedDay.day_no)}
            aria-labelledby={dayTabId(idPrefix, selectedDay.day_no)}
            className="day"
          >
            <DayTimeline day={selectedDay} />
          </div>
        </section>
      )}
    </main>
  );
}
