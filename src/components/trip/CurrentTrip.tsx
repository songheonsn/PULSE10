/**
 * S3·S4가 같은 초안을 보도록 화면 사이 초안 저장소(@/lib/draft-store)에서 현재 일정을 읽는다.
 * - 동선을 만든 적 있는 초안(trips.last_routed_at이 있음: S2 '동선 만들기'(F-05)·S4 '동선 다시 짜기'(F-14)
 *   성공 결과, S7에서 연 저장 여행)이면 그 초안을 쓴다. 일정 항목 수로 판정하지 않는다. 동선을 만든 뒤
 *   S2에서 장소를 모두 빼면 항목이 0개가 되지만, 그 여행은 생성 전 여행이 아니다.
 * - 저장소에 초안이 없으면(처음 열었을 때) 부산 샘플의 생성 결과를 쓴다.
 * - S3·S4 모두 S1·S2에서 만든 여행이 아직 동선 생성 전이면 샘플 대신 S2로 가는 안내를 보여준다
 *   (사용자의 여행과 부산 샘플을 혼동하지 않게). S4에서 샘플을 열면 '동선 다시 짜기' 결과가
 *   저장소의 사용자 초안을 덮어쓰므로, S4 주소로 바로 들어와도 편집기를 열지 않는다.
 */
"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import type { TripDraft } from "@/types";
import { DRAFT_KEY, parseDraft, subscribeCurrentDraft } from "@/lib/draft-store";
import { isDevelopmentTravelProvider } from "@/lib/routing/travel-leg";
import { busanSample } from "@/lib/sample";
import { PlaceEditor } from "./PlaceEditor";
import { TripReview } from "./TripReview";

// 초안 저장소가 바뀌면(늦게 도착한 장소 수 판단 F-06 등) 다시 그린다.
const subscribe = subscribeCurrentDraft;
const readDraftRaw = () => sessionStorage.getItem(DRAFT_KEY);
const readOnServer = () => undefined;

interface CurrentTripDraft {
  draft: TripDraft;
  isSample: boolean;
  /** 저장소에 있지만 아직 동선을 만들지 않은 여행(last_routed_at이 null인 S1·S2 초안). 없으면 null */
  ungenerated: TripDraft | null;
}

/** 서버 렌더링 중에는 undefined(읽는 중). 브라우저에서는 현재 일정과 샘플 여부. */
function useCurrentTripDraft(): CurrentTripDraft | undefined {
  const raw = useSyncExternalStore(subscribe, readDraftRaw, readOnServer);
  return useMemo(() => {
    if (raw === undefined) return undefined;
    const stored = parseDraft(raw);
    if (stored?.trip.last_routed_at) return { draft: stored, isSample: false, ungenerated: null };
    return { draft: busanSample.generatedDraft, isSample: true, ungenerated: stored };
  }, [raw]);
}

function Loading() {
  return (
    <main className="page">
      <p className="empty">일정을 불러오는 중…</p>
    </main>
  );
}

/** 동선 생성 전 여행 안내(S3·S4 공통). 샘플 대신 S2로 보낸다. */
function UngeneratedNotice({ draft }: { draft: TripDraft }) {
  return (
    <main className="page">
      <div className="notice" role="status">
        <p>
          {draft.trip.city_name} 여행은 아직 동선을 만들지 않았습니다. 장소 정하기에서 장소를 담고 &apos;동선 만들기&apos;를
          눌러 주세요.
        </p>
        <Link href="/trip/places" className="primary-button">
          장소 정하기로 가기
        </Link>
      </div>
    </main>
  );
}

function SampleNote() {
  return <p className="sample-note page-note">샘플 데이터 · docs/examples/busan-trip.json</p>;
}

/** S3 일정 확인: 현재 일정을 TripReview에 넘긴다. */
export function CurrentTripReview({ editPlacesHref, editOrderHref }: { editPlacesHref: string; editOrderHref: string }) {
  const current = useCurrentTripDraft();
  if (!current) return <Loading />;
  if (current.ungenerated) return <UngeneratedNotice draft={current.ungenerated} />;
  return (
    <>
      {current.isSample && <SampleNote />}
      {!current.isSample && isDevelopmentTravelProvider && (
        <p className="sample-note page-note">이동시간은 개발용 어림값입니다 (실제 이동 서비스 연동 전)</p>
      )}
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
  if (current.ungenerated) return <UngeneratedNotice draft={current.ungenerated} />;
  return (
    <>
      {current.isSample && <SampleNote />}
      <PlaceEditor key={current.draft.trip.id} draft={current.draft} backHref={backHref} />
    </>
  );
}
