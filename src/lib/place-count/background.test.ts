/**
 * F-06 판단을 동선과 분리해 늦게 반영하는 갱신기 테스트. 실제 API를 부르지 않는다.
 * 실행: npm test
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";
import { applyManualEdit } from "@/lib/manual-edit/apply-manual-edit";
import { generateItinerary } from "@/lib/rebuild/generate-itinerary";
import { rebuildItineraryWith } from "@/lib/rebuild/rebuild-itinerary";
import { removePlace } from "@/lib/trip-places";
import type { PlaceCountAssessment, TripDraft } from "@/types";
import { createPlaceCountUpdater, generationKey, type DraftStoreLike } from "./background";
import { busanBeforeGeneration, makeDraft, many } from "./test-fixtures";

const MANY: PlaceCountAssessment = { status: "too_many", message: "담은 장소가 많은 편이에요. 몇 곳을 빼 보셔도 좋아요." };
const FEW: PlaceCountAssessment = { status: "too_few", message: "일정에 여유가 많아요. 장소를 더 담아 보셔도 좋아요." };

/** 화면 사이 초안 저장소 대역 (saveCurrentDraft처럼 같은 값이면 알리지 않는다) */
function memoryStore(initial: TripDraft | null = null) {
  let raw = initial ? JSON.stringify(initial) : null;
  const listeners = new Set<() => void>();
  let writes = 0;
  const store: DraftStoreLike = {
    read: () => (raw ? (JSON.parse(raw) as TripDraft) : null),
    write: (d) => {
      const next = JSON.stringify(d);
      if (next === raw) return;
      raw = next;
      writes += 1;
      for (const l of [...listeners]) l();
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
  return { store, writes: () => writes };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function generated(draft: TripDraft, now = new Date("2026-12-11T00:00:00Z")): Promise<TripDraft> {
  const r = await computeAutoItinerary(draft, { now });
  assert.ok(r.ok);
  return r.draft;
}

describe("동선을 먼저 보여주고 판단은 나중에 반영 (리뷰 2)", () => {
  test("generateItinerary는 판단을 기다리지 않고 ok/null 결과를 바로 돌려준다", async () => {
    const draft = makeDraft(1, many(10));
    const stale = { ...draft, trip: { ...draft.trip, place_count_status: "too_few" as const, place_count_message: "이전 배너" } };
    const started = Date.now();
    const result = await generateItinerary(stale);
    assert.ok(result.ok);
    assert.equal(result.draft.trip.place_count_status, "ok");
    assert.equal(result.draft.trip.place_count_message, null, "이전 배너가 새 일정에 남지 않는다");
    assert.ok(Date.now() - started < 2000);
  });

  test("판단이 도착하면 같은 생성 결과의 초안에 상태·문구를 써 넣는다", async () => {
    const draft = await generated(makeDraft(1, many(10)));
    const { store } = memoryStore(draft);
    const gate = deferred<PlaceCountAssessment>();
    const updater = createPlaceCountUpdater({ assess: () => gate.promise, store });
    const done = updater.start(draft);
    assert.equal(store.read()!.trip.place_count_status, "ok", "판단 전에는 배너 없음");
    gate.resolve(MANY);
    await done;
    assert.deepEqual(
      [store.read()!.trip.place_count_status, store.read()!.trip.place_count_message],
      [MANY.status, MANY.message],
    );
    // 일정은 그대로다
    assert.deepEqual(store.read()!.itinerary_items, draft.itinerary_items);
  });

  test("화면이 초안을 저장하기 전에 판단이 먼저 와도, 저장되는 순간 반영한다", async () => {
    const draft = await generated(makeDraft(3, many(2)));
    const { store } = memoryStore(null);
    const updater = createPlaceCountUpdater({ assess: async () => FEW, store });
    await updater.start(draft);
    assert.equal(store.read(), null);
    store.write(draft);
    assert.equal(store.read()!.trip.place_count_status, "too_few");
  });
});

describe("이전 판단이 바뀐 일정에 붙지 않는다 (리뷰 4)", () => {
  test("먼저 시작한 판단이 늦게 오면, 그 사이 새로 만든 동선에는 반영하지 않는다", async () => {
    const first = await generated(makeDraft(1, many(10)));
    let second = first;
    for (const tp of first.trip_places.slice(3)) second = removePlace(second, tp.id);
    second = await generated(second, new Date("2026-12-11T00:05:00Z"));

    const { store } = memoryStore(first);
    const slow = deferred<PlaceCountAssessment>();
    const updater = createPlaceCountUpdater({
      assess: (d) => (generationKey(d) === generationKey(first) ? slow.promise : Promise.resolve({ status: "ok", message: null })),
      store,
    });
    const p1 = updater.start(first);
    store.write(second); // 재구성 결과가 저장됨
    await updater.start(second);
    slow.resolve(MANY); // 첫 판단이 늦게 도착
    await p1;
    assert.equal(store.read()!.trip.place_count_status, "ok");
    assert.equal(store.read()!.trip.place_count_message, null);
  });

  test("같은 초 안에 두 번 만들어도 일정 항목 ID로 구분한다", async () => {
    const now = new Date("2026-12-11T00:00:00Z");
    const a = await generated(makeDraft(1, many(10)), now);
    const b = await generated(a, now);
    assert.equal(a.trip.last_routed_at, b.trip.last_routed_at);
    assert.notEqual(generationKey(a), generationKey(b));
  });

  test("재구성이 실패해 저장되지 않은 결과의 판단은 현재 일정에 붙지 않는다", async () => {
    const current = await generated(makeDraft(2, many(6)));
    const { store } = memoryStore(current);
    const updater = createPlaceCountUpdater({ assess: async () => MANY, store });
    // 재구성 계산은 성공했지만 결과 검증에서 실패한 경우: 결과는 저장소에 쓰이지 않는다.
    const rejected = await rebuildItineraryWith(current, async (d) => {
      const r = await computeAutoItinerary(d, { now: new Date("2026-12-11T00:09:00Z") });
      assert.ok(r.ok);
      void updater.start(r.draft);
      return { ok: true, draft: { ...r.draft, trip: { ...r.draft.trip, end_date: "2027-01-01" } } };
    });
    assert.equal(rejected.ok, false);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(store.read()!.trip.place_count_status, "ok");
  });

  test("다른 여행을 열면 이전 여행의 판단을 쓰지 않는다", async () => {
    const tripA = await generated(makeDraft(1, many(10)));
    const tripB = await generated(busanBeforeGeneration());
    const { store } = memoryStore(tripA);
    const gate = deferred<PlaceCountAssessment>();
    const updater = createPlaceCountUpdater({ assess: () => gate.promise, store });
    const p = updater.start(tripA);
    store.write(tripB); // S7에서 다른 저장 여행을 엶
    gate.resolve(MANY);
    await p;
    assert.equal(store.read()!.trip.id, tripB.trip.id);
    assert.equal(store.read()!.trip.place_count_status, tripB.trip.place_count_status);
  });

  test("판단 전에 읽어 둔 초안을 S5가 ok/null로 다시 저장해도 같은 생성 결과면 판단을 다시 적용한다", async () => {
    const draft = await generated(makeDraft(1, many(10)));
    const { store } = memoryStore(draft);
    const updater = createPlaceCountUpdater({ assess: async () => MANY, store });
    const beforeArrival = store.read()!; // S5가 판단 도착 전에 읽음
    await updater.start(draft);
    assert.equal(store.read()!.trip.place_count_status, "too_many");

    const first = beforeArrival.itinerary_items.find((i) => i.day_no === 1 && i.seq === 1)!;
    const edited = await applyManualEdit(beforeArrival, { kind: "move", trip_place_id: first.trip_place_id, to_day_no: 1, to_seq: 2 });
    assert.ok(edited.ok);
    assert.equal(edited.draft.trip.place_count_status, "ok");
    store.write(edited.draft); // S5 '수정 완료'
    assert.equal(store.read()!.trip.place_count_status, "too_many");
    assert.equal(generationKey(store.read()!), generationKey(draft), "수동 수정은 생성 키를 유지한다");
  });

  test("판단 실패·ok면 아무것도 쓰지 않는다", async () => {
    const draft = await generated(makeDraft(2, many(6)));
    for (const assess of [async () => ({ status: "ok", message: null }) as PlaceCountAssessment, async () => { throw new Error("x"); }]) {
      const { store, writes } = memoryStore(draft);
      await createPlaceCountUpdater({ assess, store }).start(draft);
      assert.equal(writes(), 0);
    }
  });
});
