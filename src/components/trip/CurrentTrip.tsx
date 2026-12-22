/**
 * S3·S4가 같은 초안을 보도록 화면 사이 초안 저장소(@/lib/draft-store)에서 현재 일정을 읽는다.
 * - 동선을 만든 적 있는 초안(trips.last_routed_at이 있음: S2 '동선 만들기'(F-05)·S4 '동선 다시 짜기'(F-14)
 *   성공 결과, S7에서 연 저장 여행)이면 그 초안을 쓴다. 일정 항목 수로 판정하지 않는다. 동선을 만든 뒤
 *   S2에서 장소를 모두 빼면 항목이 0개가 되지만, 그 여행은 생성 전 여행이 아니다.
 * - 저장소에 초안이 없으면(주소로 바로 열었거나 새 탭) 새 여행 만들기(S1)·내 일정(S7)으로 안내한다.
 * - 저장소를 읽지 못했거나(브라우저 차단) 초안이 손상됐으면 원인을 알리고 같은 두 곳으로 안내한다(DraftProblemNotice).
 * - S3·S4 모두 S1·S2에서 만든 여행이 아직 동선 생성 전이면 S2로 가는 안내를 보여준다.
 * - 샘플 일정은 쓰지 않는다. 사용자가 만든 여행으로 저장되거나 저장소의 초안을 덮어쓸 수 있기 때문이다.
 */
"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { TripDraft } from "@/types";
import { getDraftSnapshot, getServerDraftSnapshot, subscribeCurrentDraft, type DraftSnapshot } from "@/lib/draft-store";
import { isDevelopmentTravelProvider } from "@/lib/routing/travel-leg";
import { NEW_TRIP_PATH, SAVED_TRIPS_PATH } from "@/lib/saved-trips/routes";
import { DraftProblemNotice } from "./DraftProblemNotice";
import { PlaceEditor } from "./PlaceEditor";
import { TripReview } from "./TripReview";

/**
 * 초안 저장소가 바뀌면(늦게 도착한 장소 수 판단 F-06 등) 다시 그린다.
 * 서버 렌더링 중에는 null(읽는 중). 스냅샷은 저장소 원문이 같으면 같은 객체다.
 */
function useCurrentTripDraft(): DraftSnapshot | null {
  return useSyncExternalStore(subscribeCurrentDraft, getDraftSnapshot, getServerDraftSnapshot);
}

function Loading() {
  return (
    <main className="page">
      <p className="empty">일정을 불러오는 중…</p>
    </main>
  );
}

/** 볼 여행이 없을 때의 안내(S3·S4 공통). */
function NoTripNotice() {
  return (
    <main className="page">
      <div className="notice" role="status">
        <p>지금 보고 있는 여행이 없어요. 새 여행을 만들거나 내 일정에서 저장한 여행을 열어 보세요.</p>
        <Link href={NEW_TRIP_PATH} className="primary-button">
          새 여행 만들기
        </Link>
        <Link href={SAVED_TRIPS_PATH} className="outline-button">
          내 일정
        </Link>
      </div>
    </main>
  );
}

/** 동선 생성 전 여행 안내(S3·S4 공통). S2로 보낸다. */
function UngeneratedNotice({ draft }: { draft: TripDraft }) {
  return (
    <main className="page">
      <div className="notice" role="status">
        <p>
          {draft.trip.city_name} 여행은 아직 동선을 만들지 않았어요. 장소 정하기에서 장소를 담고 &apos;동선 만들기&apos;를
          눌러 주세요.
        </p>
        <Link href="/trip/places" className="primary-button">
          장소 정하기로 가기
        </Link>
      </div>
    </main>
  );
}

/** S3 일정 확인: 현재 일정을 TripReview에 넘긴다. */
export function CurrentTripReview({ editPlacesHref, editOrderHref }: { editPlacesHref: string; editOrderHref: string }) {
  const snapshot = useCurrentTripDraft();
  if (snapshot === null) return <Loading />;
  if (snapshot.status === "empty") return <NoTripNotice />;
  if (snapshot.status !== "ready") return <DraftProblemNotice problem={snapshot} />;
  const { draft } = snapshot;
  if (!draft.trip.last_routed_at) return <UngeneratedNotice draft={draft} />;
  return (
    <>
      {isDevelopmentTravelProvider && (
        <p className="sample-note page-note">이동시간은 개발용 어림값이에요. 실제 경로로 조회한 값이 아니에요.</p>
      )}
      {/* 다른 여행으로 바뀌면 선택한 날짜 등 화면 상태를 처음부터 시작한다. */}
      <TripReview
        key={draft.trip.id}
        draft={draft}
        editPlacesHref={editPlacesHref}
        editOrderHref={editOrderHref}
      />
    </>
  );
}

/** S4 장소 추가·삭제: S3에서 보던 현재 일정에서 편집을 시작한다. */
export function CurrentPlaceEditor({ backHref }: { backHref: string }) {
  const snapshot = useCurrentTripDraft();
  if (snapshot === null) return <Loading />;
  if (snapshot.status === "empty") return <NoTripNotice />;
  if (snapshot.status !== "ready") return <DraftProblemNotice problem={snapshot} />;
  const { draft } = snapshot;
  if (!draft.trip.last_routed_at) return <UngeneratedNotice draft={draft} />;
  return <PlaceEditor key={draft.trip.id} draft={draft} backHref={backHref} />;
}
