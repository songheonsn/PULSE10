/**
 * S3·S4가 같은 초안을 보도록 화면 사이 초안 저장소(@/lib/draft-store)에서 현재 일정을 읽는다.
 * - 일정 항목이 있는 초안(S4 '동선 다시 짜기' 성공 결과 등)이 있으면 그 초안을 쓴다.
 * - 없으면(처음 열었거나 S1·S2에서 장소만 담은 상태) 부산 샘플의 생성 결과를 쓴다.
 *   F-05가 연결되면 S2 → 동선 생성 성공 결과가 저장소에 쓰여 샘플 대신 열린다.
 */
"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { TripDraft } from "@/types";
import { DRAFT_KEY, parseDraft } from "@/lib/draft-store";
import { busanSample } from "@/lib/sample";
import { PlaceEditor } from "./PlaceEditor";
import { TripReview } from "./TripReview";

// sessionStorage는 같은 탭 안에서 변경 이벤트가 없으므로 화면을 열 때 한 번 읽는다(S2와 같은 방식).
const subscribe = () => () => {};
const readDraftRaw = () => sessionStorage.getItem(DRAFT_KEY);
const readOnServer = () => undefined;

/** 서버 렌더링 중에는 undefined(읽는 중). 브라우저에서는 현재 일정과 샘플 여부. */
function useCurrentTripDraft(): { draft: TripDraft; isSample: boolean } | undefined {
  const raw = useSyncExternalStore(subscribe, readDraftRaw, readOnServer);
  return useMemo(() => {
    if (raw === undefined) return undefined;
    const stored = parseDraft(raw);
    if (stored && stored.itinerary_items.length > 0) return { draft: stored, isSample: false };
    return { draft: busanSample.generatedDraft, isSample: true };
  }, [raw]);
}

function Loading() {
  return (
    <main className="page">
      <p className="empty">일정을 불러오는 중…</p>
    </main>
  );
}

/** S3 일정 확인: 현재 일정을 TripReview에 넘긴다. */
export function CurrentTripReview({ editPlacesHref, editOrderHref }: { editPlacesHref: string; editOrderHref: string }) {
  const current = useCurrentTripDraft();
  if (!current) return <Loading />;
  return (
    <>
      {current.isSample && <p className="sample-note page-note">샘플 데이터 · docs/examples/busan-trip.json</p>}
      {/* 다른 여행으로 바뀌면 선택한 날짜 등 화면 상태를 처음부터 시작한다. */}
      <TripReview
        key={current.draft.trip.id}
        draft={current.draft}
        editPlacesHref={editPlacesHref}
        editOrderHref={editOrderHref}
      />
    </>
  );
}

/** S4 장소 추가·삭제: S3에서 보던 현재 일정에서 편집을 시작한다. */
export function CurrentPlaceEditor({ backHref }: { backHref: string }) {
  const current = useCurrentTripDraft();
  if (!current) return <Loading />;
  return <PlaceEditor key={current.draft.trip.id} draft={current.draft} backHref={backHref} />;
}
