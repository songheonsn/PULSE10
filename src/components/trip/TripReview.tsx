/**
 * S3 일정 확인 (F-07 날짜 탭·타임라인, F-08 지도). 공통 타입 TripDraft 하나를 입력으로 받는다.
 *
 * 날짜 탭(DayTabs)과 타임라인(DayTimeline)은 S6에서도 같은 방식으로 재사용한다.
 * 제목 줄에서 S4 '장소 추가·삭제'와 S5 '순서·시간 수정'으로 가고, 화면 아래 '저장'은 S6과 같은
 * 저장 동작(useSaveTrip, F-16)을 써서 성공하면 S7 내 일정으로 간다. '← 처음으로'는 첫 화면(/)으로 가며, 초안은 그대로 남아
 * 첫 화면에서 이어서 볼 수 있다.
 * 선택한 날짜(selectedDayNo) 하나로 타임라인과 지도를 함께 바꾼다. 지도는 S6과 같은 RegionTripMap으로, 국내는 카카오 지도,
 * 해외는 Google 지도다. 키가 없거나 불러오지 못하면 좌표 배치도(TripMap)로 그리고, 저장은 지도와 무관하게 동작한다.
 */
"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import type { TripDraft } from "@/types";
import { useSaveTrip } from "@/components/saved-trips/use-save-trip";
import { describeDayHours } from "@/lib/day-hours";
import { getDayMarkers } from "@/lib/map";
import { HOME_PATH } from "@/lib/saved-trips/routes";
import { formatDateShort, formatTripLength, getListedPlaces, getUnscheduledPlaces, groupByDay } from "@/lib/trip";
import { DayTabs, dayPanelId, dayTabId } from "./DayTabs";
import { DayTimeline } from "./DayTimeline";
import { PlaceCountBanner } from "./PlaceCountBanner";
import { RegionTripMap } from "./RegionTripMap";

interface TripReviewProps {
  draft: TripDraft;
  /** S4 장소 추가·삭제 주소. 배너의 '장소 더 담기'·'장소 빼기'와 장소 편집 버튼이 이 주소로 간다. */
  editPlacesHref: string;
  /** S5 순서·시간 수정 주소 */
  editOrderHref: string;
}

export function TripReview({ draft, editPlacesHref, editOrderHref }: TripReviewProps) {
  const { trip } = draft;
  const days = useMemo(() => groupByDay(draft), [draft]);
  const listed = useMemo(() => getListedPlaces(draft), [draft]);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;
  // 담았지만 어느 날에도 배치되지 않은 장소. 핀이 아닌 장소는 자동 배치에서 빠질 수 있다.
  const unscheduled = useMemo(() => getUnscheduledPlaces(draft), [draft]);

  const idPrefix = useId();
  // 다른 여행을 열 때는 부모가 key={draft.trip.id}로 이 화면을 새로 그려 1일차부터 시작한다.
  const [selectedDayNo, setSelectedDayNo] = useState(1);
  // 같은 여행에서 일수가 줄어 선택한 날짜가 없어지면 1일차를 보여준다.
  const selectedDay = days.find((day) => day.day_no === selectedDayNo) ?? days[0];
  const { save, pending: saving, error: saveError } = useSaveTrip(draft);

  return (
    <main className="page">
      <header className="trip-header">
        <Link
          href={HOME_PATH}
          className="back-link"
          aria-disabled={saving || undefined}
          onClick={(event) => saving && event.preventDefault()}
        >
          ← 처음으로
        </Link>
        {/*
          여행 전체를 편집하는 버튼은 제목 줄 오른쪽에 둔다(날짜 탭 위에 두면 그날만 편집하는 버튼처럼 보인다).
          저장(F-16)은 화면 아래 고정 버튼으로 둔다.
        */}
        <div className="trip-title-row">
          <h1>{trip.city_name}</h1>
          <nav className="review-actions" aria-label="일정 편집">
            <Link href={editPlacesHref} className="small-button">
              장소 추가·삭제
            </Link>
            <Link href={editOrderHref} className="small-button">
              순서·시간 수정
            </Link>
          </nav>
        </div>
        <p className="trip-period">
          {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} · {formatTripLength(days.length)}
        </p>
        <ul className="trip-stats">
          <li>{trip.party_size}명</li>
          <li>장소 {listed.length}곳</li>
          <li>핀 {pinCount}곳</li>
          {describeDayHours(trip).map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </header>

      {/* F-06 배너: 상태·문구는 F-01~F-06이 계산하고, 표시와 S4 연결은 S3가 맡는다. */}
      <PlaceCountBanner trip={trip} editPlacesHref={editPlacesHref} />

      {unscheduled.length > 0 && (
        <p className="empty" role="status">
          일정에 넣지 못한 장소 {unscheduled.length}곳: {unscheduled.map(({ place }) => place.name).join(", ")}.
          핀이 아닌 장소는 하루 시간 안에 들어가지 않으면 빠질 수 있어요.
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
            {/* 빈 날은 지도를 그리지 않는다. 같은 안내를 DayTimeline이 보여 주므로 두 번 나오지 않게 한다. */}
            {selectedDay.entries.length > 0 && (
              <RegionTripMap
                markers={getDayMarkers(selectedDay)}
                center={{ lat: trip.city_lat, lng: trip.city_lng }}
                showRoute
                label={`${selectedDay.day_no}일차 방문 순서 지도`}
              />
            )}
            <DayTimeline
              day={selectedDay}
              emptyAction={
                <Link href={editPlacesHref} className="small-button">
                  장소 추가·삭제
                </Link>
              }
            />
          </div>
        </section>
      )}

      <section className="bottom-bar" aria-label="일정 저장">
        {saveError && (
          <p className="bottom-bar-error" role="alert">
            {saveError}
          </p>
        )}
        <button type="button" className="bottom-bar-button" disabled={saving} onClick={save}>
          {saving ? "저장하는 중…" : "저장"}
        </button>
      </section>
    </main>
  );
}
