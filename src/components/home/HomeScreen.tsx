/**
 * 첫 화면(/).
 * - '새 여행 만들기'는 S1, '내 일정'은 S7로 간다.
 * - 이 탭에서 만들던 여행(초안 저장소)이 있으면 이어서 볼 수 있게 S3로 가는 버튼을 하나 더 둔다.
 *   아직 동선을 만들지 않은 초안이면 S3가 S2로 안내한다.
 */
"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { DRAFT_KEY, parseDraft, subscribeCurrentDraft } from "@/lib/draft-store";
import { NEW_TRIP_PATH, SAVED_TRIPS_PATH, TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";

const readDraftRaw = () => sessionStorage.getItem(DRAFT_KEY);
const readOnServer = () => null;

export function HomeScreen() {
  const raw = useSyncExternalStore(subscribeCurrentDraft, readDraftRaw, readOnServer);
  const draft = useMemo(() => parseDraft(raw), [raw]);

  return (
    <main className="page">
      <header>
        <p className="step-label">PULSE10</p>
        <h1 className="page-title home-title">가고 싶은 장소를 고르면 날짜별 동선을 짜 드려요</h1>
      </header>
      <nav className="home-actions" aria-label="시작하기">
        <Link href={NEW_TRIP_PATH} className="primary-button">
          새 여행 만들기
        </Link>
        {draft && (
          <Link href={TRIP_REVIEW_PATH} className="outline-button">
            {draft.trip.city_name} 여행 이어서 보기
          </Link>
        )}
        <Link href={SAVED_TRIPS_PATH} className="outline-button">
          내 일정
        </Link>
      </nav>
    </main>
  );
}
