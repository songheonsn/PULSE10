/**
 * 첫 화면(/).
 * - '새 여행 만들기'는 S1, '내 일정'은 S7로 간다.
 * - 이 탭에서 만들던 여행(초안 저장소)이 있으면 이어서 볼 수 있게 S3로 가는 버튼을 하나 더 둔다.
 *   아직 동선을 만들지 않은 초안이면 S3가 S2로 안내한다.
 * - 브라우저가 저장소를 막고 있으면 화면은 그대로 두고 여행을 만들 수 없는 이유와 고치는 방법을 알린다.
 *   손상된 초안이면 이어서 보기 버튼을 숨긴다(S3에서 같은 초안을 열지 않도록).
 */
"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { isAnalyticsEnabled } from "@/lib/analytics/track";
import { getDraftSnapshot, getServerDraftSnapshot, subscribeCurrentDraft } from "@/lib/draft-store";
import { NEW_TRIP_PATH, SAVED_TRIPS_PATH, TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";

export function HomeScreen() {
  // 서버 렌더링 중에는 null(읽는 중): 이어서 보기 버튼 없이 그린다.
  const snapshot = useSyncExternalStore(subscribeCurrentDraft, getDraftSnapshot, getServerDraftSnapshot);
  const draft = snapshot?.status === "ready" ? snapshot.draft : null;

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
      {snapshot?.status === "unavailable" && (
        <p className="notice" role="alert">
          이 브라우저에서는 여행을 만들거나 이어서 볼 수 없어요. {snapshot.message}
        </p>
      )}
      {isAnalyticsEnabled && <p className="muted">서비스 개선을 위해 익명 사용 기록을 수집합니다.</p>}
    </main>
  );
}
