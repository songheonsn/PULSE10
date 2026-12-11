"use client";

/**
 * S2 자리 화면: S1이 만든 초안(sessionStorage)을 그대로 보여준다.
 * 장소 검색·담기(F-02~F-04)는 이후 작업에서 이 화면을 대체한다.
 */
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { DRAFT_KEY, parseDraft } from "@/lib/draft-store";
import { formatDateShort, formatTripLength, getDayCount } from "@/lib/trip";

// sessionStorage는 탭 안에서 변경 이벤트가 없으므로 구독은 비워 둔다. 화면을 열 때 한 번 읽는다.
const subscribe = () => () => {};
const readDraftRaw = () => sessionStorage.getItem(DRAFT_KEY);
const readOnServer = () => undefined;

export default function DraftPreview() {
  // 서버 렌더링 중에는 undefined(읽는 중), 브라우저에서는 문자열 또는 null(없음)
  const raw = useSyncExternalStore(subscribe, readDraftRaw, readOnServer);
  const draft = useMemo(() => (raw === undefined ? null : parseDraft(raw)), [raw]);

  if (raw === undefined) return <p className="empty">초안을 불러오는 중…</p>;

  if (!draft) {
    return (
      <div className="notice">
        <p>아직 만든 여행 초안이 없습니다.</p>
        <Link href="/trip/new" className="primary-button">
          여행 정보 입력하기
        </Link>
      </div>
    );
  }

  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);

  return (
    <>
      <section className="day" aria-labelledby="draft-summary">
        <h2 id="draft-summary" className="day-title">
          받은 여행 초안
        </h2>
        <dl className="summary-list">
          <dt>여행지</dt>
          <dd>{trip.city_name}</dd>
          <dt>기간</dt>
          <dd>
            {trip.start_date} – {trip.end_date}
            <span className="muted">
              {" "}
              · {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} · {formatTripLength(dayCount)}
            </span>
          </dd>
          <dt>인원</dt>
          <dd>{trip.party_size}명</dd>
          <dt>하루 범위</dt>
          <dd>
            {trip.day_start_time}–{trip.day_end_time}
          </dd>
          <dt>담은 장소</dt>
          <dd>{draft.trip_places.length}곳</dd>
        </dl>
      </section>

      <p className="empty">장소 검색·담기(F-02~F-04)는 다음 작업에서 이 화면에 구현합니다.</p>

      <Link href="/trip/new">← 여행 정보 다시 입력</Link>
    </>
  );
}
