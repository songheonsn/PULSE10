/**
 * F-06 장소 수 판단을 동선 결과와 분리해 뒤에서 받아 오는 갱신기 (브라우저 전용).
 *
 * 흐름
 * 1. generateItinerary(F-05·F-14)는 장소 수 상태를 ok/null로 초기화한 결과를 바로 돌려준다. 화면은 기다리지 않고 이동한다.
 * 2. 같은 결과로 start(draft)를 부르면, 서버 판단(/api/place-count)을 요청한다.
 * 3. 판단이 도착하면 화면 사이 초안 저장소의 현재 초안이 "같은 동선 생성 결과"일 때만 상태·문구를 써 넣는다.
 *    S3·S6은 저장소 변경을 구독하고 있어 배너만 갱신된다.
 *
 * 이전 판단이 새 일정에 붙지 않게 하는 방법
 * - 동선 생성 결과마다 생성 키(여행 ID + last_routed_at + 일정 항목 ID 목록)를 만든다. 일정 항목 ID는 생성·재구성마다
 *   새로 만들어지고, 수동 수정(F-12·F-13)에서는 유지된다.
 * - 가장 최근에 시작한 생성 키의 판단만 받는다. 그 뒤에 다른 동선을 만들었거나, 저장소의 초안이 다른 생성 결과(다른 여행,
 *   재구성 실패로 저장되지 않은 결과 등)면 버린다.
 * - 수동 수정 결과는 같은 생성 키를 유지하므로 판단을 이어서 쓴다(기존 동작: 수동 수정은 장소 수 상태를 바꾸지 않는다).
 * - 판단 전에 읽어 둔 초안을 다른 화면(S5 등)이 ok/null 그대로 다시 저장해도, 같은 생성 키면 도착한 판단을 다시 적용한다.
 */
import type { PlaceCountAssessment, TripDraft } from "@/types";

const NONE: PlaceCountAssessment = { status: "ok", message: null };

export interface DraftStoreLike {
  read(): TripDraft | null;
  write(draft: TripDraft): void;
  subscribe(listener: () => void): () => void;
}

/** 동선 생성 결과 하나를 가리키는 키 */
export function generationKey(draft: TripDraft): string {
  const itemIds = draft.itinerary_items.map((item) => item.id).sort();
  return [draft.trip.id, draft.trip.last_routed_at ?? "", ...itemIds].join("|");
}

export interface PlaceCountUpdater {
  /** 동선 생성 성공 결과로 판단을 시작한다. 판단을 반영(또는 버림)하면 끝나는 Promise */
  start(draft: TripDraft): Promise<void>;
}

export function createPlaceCountUpdater(deps: {
  assess: (draft: TripDraft) => PlaceCountAssessment | Promise<PlaceCountAssessment>;
  store: DraftStoreLike;
}): PlaceCountUpdater {
  /** 가장 최근에 시작한 생성 키 */
  let latestKey: string | null = null;
  /** 가장 최근 생성 키에 도착한 판단 */
  let arrived: PlaceCountAssessment | null = null;
  let subscribed = false;

  function reconcile() {
    if (!latestKey || !arrived) return;
    const current = deps.store.read();
    if (!current || generationKey(current) !== latestKey) return;
    const { place_count_status, place_count_message } = current.trip;
    if (place_count_status === arrived.status && place_count_message === arrived.message) return;
    deps.store.write({
      ...current,
      trip: { ...current.trip, place_count_status: arrived.status, place_count_message: arrived.message },
    });
  }

  return {
    async start(draft) {
      if (draft.itinerary_items.length === 0) return;
      const key = generationKey(draft);
      latestKey = key;
      arrived = null;
      if (!subscribed) {
        subscribed = true;
        deps.store.subscribe(reconcile);
      }
      let assessment: PlaceCountAssessment;
      try {
        assessment = await deps.assess(draft);
      } catch {
        assessment = NONE;
      }
      // 그사이 다른 동선을 만들었으면 버린다.
      if (latestKey !== key) return;
      arrived = assessment.status === "ok" || !assessment.message ? NONE : assessment;
      reconcile();
    },
  };
}
