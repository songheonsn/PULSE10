/**
 * S6 수정 결과 확인.
 *
 * S4 '동선 다시 짜기'(F-14) 또는 S5 '수정 완료'(F-12·F-13)가 성공 결과를 초안 저장소에 쓰고 이 화면으로 온다.
 * 날짜 탭·타임라인은 S3(F-07)의 DayTabs·DayTimeline을 그대로 쓰고, 수동 수정 항목에는 '다시 계산됨'을 켠다.
 * 자동 재구성 결과면 핀 유지 안내를 보여준다. '다시 수정'은 들어온 편집 화면으로 돌아간다.
 * '← 일정 확인'은 S3(/trip/review)로 간다. 결과는 이미 초안 저장소에 있으므로 S3에서 저장 전 수정 결과가 그대로 보인다.
 *
 * '저장'은 S3과 같은 저장 동작(useSaveTrip → saveTrip, F-16)을 쓰고 성공하면 S7로 간다.
 * 선택한 날짜의 수정된 동선은 지도 위에 번호 마커와 연결선으로 그린다(F-15, RegionTripMap: 국내 카카오·해외 Google).
 * 지도 키가 없거나 불러오지 못하면 S3(F-08)과 같은 TripMap 좌표 배치도로 그리고, 저장은 지도와 무관하게 동작한다.
 * 날짜 탭 하나(selectedDayNo)로 지도와 타임라인을 함께 바꾼다.
 */
"use client";

import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { PlaceCountBanner } from "@/components/trip/PlaceCountBanner";
import { getDraftSnapshot, getServerDraftSnapshot, subscribeCurrentDraft } from "@/lib/draft-store";
import { DraftProblemNotice } from "@/components/trip/DraftProblemNotice";
import { DayTabs, dayPanelId, dayTabId } from "@/components/trip/DayTabs";
import { useSaveTrip } from "@/components/saved-trips/use-save-trip";
import { DayTimeline } from "@/components/trip/DayTimeline";
import { RegionTripMap } from "@/components/trip/RegionTripMap";
import { describeDayHours } from "@/lib/day-hours";
import { getDayMarkers } from "@/lib/map";
import { EDIT_RETURN_PATH, type EditSource } from "@/lib/edit-result/routes";
import { TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";
import { formatDateShort, formatTripLength, getListedPlaces, getUnscheduledPlaces, groupByDay } from "@/lib/trip";
import type { TripDraft } from "@/types";
import styles from "./EditResult.module.css";

export function EditResultScreen({ source }: { source: EditSource | null }) {
  // 초안 저장소가 바뀌면(늦게 도착한 장소 수 판단 F-06 등) 다시 그린다. 서버 렌더링 중에는 null(읽는 중).
  const snapshot = useSyncExternalStore(subscribeCurrentDraft, getDraftSnapshot, getServerDraftSnapshot);

  if (snapshot === null) {
    return (
      <main className="page">
        <p className="muted">결과를 불러오는 중…</p>
      </main>
    );
  }

  if (snapshot.status === "unavailable" || snapshot.status === "invalid") {
    return <DraftProblemNotice problem={snapshot} />;
  }

  const draft = snapshot.status === "ready" ? snapshot.draft : null;
  if (!draft || draft.itinerary_items.length === 0) {
    return (
      <main className="page">
        <div className="notice">
          <p>확인할 수정 결과가 없습니다.</p>
          <Link href={TRIP_REVIEW_PATH} className="primary-button">
            일정 확인으로 가기
          </Link>
        </div>
      </main>
    );
  }

  return <EditResult key={draft.trip.id} draft={draft} source={source} />;
}

function EditResult({ draft, source }: { draft: TripDraft; source: EditSource | null }) {
  const { trip } = draft;
  const days = useMemo(() => groupByDay(draft), [draft]);
  const listed = useMemo(() => getListedPlaces(draft), [draft]);
  const unscheduled = useMemo(() => getUnscheduledPlaces(draft), [draft]);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;

  const idPrefix = useId();
  const [selectedDayNo, setSelectedDayNo] = useState(1);
  const selectedDay = days.find((day) => day.day_no === selectedDayNo) ?? days[0];
  const { save, pending, error } = useSaveTrip(draft);

  return (
    <main className="page">
      <header className="trip-header">
        <Link
          href={TRIP_REVIEW_PATH}
          className="back-link"
          aria-disabled={pending || undefined}
          onClick={(event) => pending && event.preventDefault()}
        >
          ← 일정 확인
        </Link>
        <p className="step-label">S6 · 수정 결과 확인</p>
        <h1>{trip.city_name}</h1>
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

      {source === "rebuild" && (
        <p className="banner" role="status">
          {pinCount > 0
            ? `핀 장소 ${pinCount}곳을 모두 포함해 동선을 다시 짰어요. 핀 장소의 날짜·순서·시각은 바뀔 수 있어요.`
            : "담은 장소로 동선을 다시 짰어요."}
        </p>
      )}

      {/* F-06: 동선 다시 짜기(F-14) 직후 새 장소 수 판단을 바로 보여준다. 직접 수정(S5)은 장소 수가 바뀌지 않아 S3에서 본 배너와 같다. */}
      {source === "rebuild" && <PlaceCountBanner trip={trip} editPlacesHref={EDIT_RETURN_PATH.rebuild} />}

      {unscheduled.length > 0 && (
        <p className="empty" role="status">
          일정에 넣지 못한 장소 {unscheduled.length}곳: {unscheduled.map(({ place }) => place.name).join(", ")}.
          핀이 아닌 장소는 하루 시간 안에 들어가지 않으면 빠질 수 있습니다.
        </p>
      )}

      {selectedDay && (
        <section aria-label="일차별 수정 결과" className="day-schedule">
          <DayTabs days={days} selectedDayNo={selectedDay.day_no} onSelect={setSelectedDayNo} idPrefix={idPrefix} />
          <div
            role="tabpanel"
            id={dayPanelId(idPrefix, selectedDay.day_no)}
            aria-labelledby={dayTabId(idPrefix, selectedDay.day_no)}
            className="day"
          >
            {/* 빈 날은 지도를 그리지 않는다. 같은 안내를 DayTimeline이 보여 주므로 두 번 나오지 않게 한다(S3와 같은 방식). */}
            {selectedDay.entries.length > 0 && (
              <RegionTripMap
                markers={getDayMarkers(selectedDay)}
                center={{ lat: trip.city_lat, lng: trip.city_lng }}
                showRoute
                label={`${selectedDay.day_no}일차 수정된 방문 순서 지도`}
              />
            )}
            <DayTimeline day={selectedDay} showRecalculated />
          </div>
        </section>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.actions}>
        {source && (
          <Link
            href={EDIT_RETURN_PATH[source]}
            className={styles.secondary}
            aria-disabled={pending || undefined}
            onClick={(event) => pending && event.preventDefault()}
          >
            다시 수정
          </Link>
        )}
        <button type="button" className={styles.primary} disabled={pending} onClick={save}>
          {pending ? "저장하는 중…" : "저장"}
        </button>
      </div>
    </main>
  );
}
