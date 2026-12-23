/**
 * S2 '← 여행 정보 다시 입력' → S1 → S2 회귀 테스트 (F-01~F-04).
 * 부산에 장소 2곳·핀 1개를 담은 초안(동선을 만든 상태 포함)에서 여행 정보를 다시 입력할 때
 * - 같은 여행지 날짜 변경: 여행 ID·담은 목록·순서·핀 유지, 이전 동선·장소 수 판단만 초안에서 비움
 * - 같은 여행지 인원 변경: 동선까지 그대로
 * - 여행지 변경: 확인할 비울 장소·핀 수, 취소(확정하지 않음)하면 초안 그대로, 확인하면 빈 새 여행
 * - 새 여행 만들기: 다시 입력 경로와 구분되고 빈 여행으로 시작
 * - 새로 고침(초안 저장소에서 다시 읽기)과 내 일정 저장본 보존
 * 실행: npm test
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { getDraftSnapshot, readCurrentDraft, saveCurrentDraft } from "@/lib/draft-store";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";
import { listSavedTrips, loadSavedTrip } from "@/lib/saved-trips/list-saved-trips";
import { EDIT_TRIP_INFO_PATH, NEW_TRIP_PATH, TRIP_INFO_EDIT_FROM } from "@/lib/saved-trips/routes";
import { saveTrip } from "@/lib/saved-trips/save-trip";
import { localSavedTripStore } from "@/lib/saved-trips/store";
import { addPlace, setPlacePinned } from "@/lib/trip-places";
import type { Place, TripDraft, TripInput } from "@/types";
import { createTripDraft, isSameCity, planTripInfoChange, tripInputFromDraft } from "./trip-draft";

const USER = "00000000-0000-4000-8000-000000000001";
const BUSAN = { name: "부산", lat: 35.1796, lng: 129.0756 };
const TOKYO = { name: "도쿄", lat: 35.6762, lng: 139.6503 };
const opts = { userId: USER, now: new Date("2026-12-11T00:00:00Z") };

function place(id: string, name: string, dLat: number, dLng: number): Place {
  return {
    id,
    provider_place_id: `kakao-${id}`,
    name,
    category: "관광지",
    address: "부산광역시",
    lat: BUSAN.lat + dLat,
    lng: BUSAN.lng + dLng,
    opening_hours: null,
    fetched_at: "2026-12-10T08:00:00Z",
  };
}

/** 부산 12/18~12/20, 2명. 해운대·감천문화마을을 담고 감천문화마을에 핀 */
function busanWithPlaces(): TripDraft {
  const created = createTripDraft(
    { city: BUSAN, start_date: "2026-12-18", end_date: "2026-12-20", party_size: 2 },
    { userId: USER, now: new Date("2026-12-10T08:00:00Z") },
  );
  assert.ok(created.ok);
  let draft = addPlace(created.draft, place("p-1", "해운대해수욕장", 0.0, 0.08), {
    now: new Date("2026-12-10T08:01:00Z"),
  });
  draft = addPlace(draft, place("p-2", "감천문화마을", -0.08, -0.06), { now: new Date("2026-12-10T08:02:00Z") });
  return setPlacePinned(draft, draft.trip_places[1].id, true);
}

/** 위 초안으로 동선을 만든 상태(S2 '동선 만들기' 성공 뒤 S3에서 돌아온 경우) */
async function busanGenerated(): Promise<TripDraft> {
  const result = await computeAutoItinerary(busanWithPlaces(), {
    travelLeg: async () => ({ travel_mode: "subway", travel_minutes: 30 }),
    now: new Date("2026-12-10T09:00:00Z"),
  });
  assert.ok(result.ok, "테스트 준비: 동선 생성 성공");
  return {
    ...result.draft,
    trip: { ...result.draft.trip, place_count_status: "too_few", place_count_message: "더 담아도 돼요." },
  };
}

const withInput = (draft: TripDraft, patch: Partial<TripInput>): TripInput => ({
  ...tripInputFromDraft(draft),
  ...patch,
});

/** 담은 목록·순서·핀만 뽑는다 */
const listed = (draft: TripDraft) =>
  [...draft.trip_places]
    .sort((a, b) => a.list_no - b.list_no)
    .map((tp) => ({
      id: tp.id,
      place_id: tp.place_id,
      list_no: tp.list_no,
      is_pinned: tp.is_pinned,
      added_at: tp.added_at,
    }));

describe("다시 입력할 때 채울 값", () => {
  test("지금 초안의 여행지·기간·인원을 그대로 채운다", () => {
    const draft = busanWithPlaces();
    assert.deepEqual(tripInputFromDraft(draft), {
      city: BUSAN,
      start_date: "2026-12-18",
      end_date: "2026-12-20",
      party_size: 2,
      first_day_start_time: "",
      last_day_end_time: "",
    });
  });

  test("채운 값 그대로 다음을 누르면 초안을 바꾸지 않는다", () => {
    const draft = busanWithPlaces();
    const change = planTripInfoChange(draft, tripInputFromDraft(draft), opts);
    assert.equal(change.kind, "unchanged");
    assert.equal(change.kind === "unchanged" && change.draft, draft);
  });
});

describe("같은 여행지에서 날짜만 바꿈", () => {
  test("종료일만 바꾸면 여행 ID·담은 목록·순서·핀을 유지한다 (보고된 재현: 장소 0곳이 되던 문제)", () => {
    const draft = busanWithPlaces();
    const change = planTripInfoChange(draft, withInput(draft, { end_date: "2026-12-21" }), opts);
    assert.equal(change.kind, "same-trip");
    if (change.kind !== "same-trip") return;
    const next = change.draft;
    assert.equal(next.trip.id, draft.trip.id);
    assert.equal(next.trip.end_date, "2026-12-21");
    assert.equal(next.trip.start_date, "2026-12-18");
    assert.equal(next.trip_places.length, 2);
    assert.deepEqual(listed(next), listed(draft));
    assert.deepEqual(next.places, draft.places);
    assert.equal(next.trip_places.filter((tp) => tp.is_pinned).length, 1);
    // 여행 소유·생성 정보는 그대로, 변경 시각만 갱신
    assert.equal(next.trip.created_at, draft.trip.created_at);
    assert.equal(next.trip.user_id, draft.trip.user_id);
    assert.equal(next.trip.updated_at, "2026-12-11T00:00:00Z");
  });

  test("기간을 바꾸면 이전 날짜로 계산한 국내 운영시간만 비운다", () => {
    const draft = busanWithPlaces();
    const hours = { mon: [] };
    draft.places[0] = { ...draft.places[0], opening_hours: hours };
    draft.places[1] = { ...draft.places[1], opening_hours: hours, lat: 35.68, lng: 139.76 };
    const dates = planTripInfoChange(draft, withInput(draft, { end_date: "2026-12-21" }), opts);
    assert.deepEqual(dates.kind === "same-trip" && dates.draft.places.map((p) => p.opening_hours), [null, hours]);
    const party = planTripInfoChange(draft, withInput(draft, { party_size: draft.trip.party_size + 1 }), opts);
    assert.deepEqual(party.kind === "same-trip" && party.draft.places.map((p) => p.opening_hours), [hours, hours]);
  });

  test("동선을 만든 뒤 기간을 바꾸면 초안의 동선·장소 수 판단만 비우고 장소·핀은 둔다", async () => {
    const draft = await busanGenerated();
    assert.ok(draft.itinerary_items.length > 0);
    assert.ok(draft.trip.last_routed_at);

    for (const patch of [{ end_date: "2026-12-19" }, { end_date: "2026-12-22" }, { start_date: "2026-12-17" }]) {
      const change = planTripInfoChange(draft, withInput(draft, patch), opts);
      assert.equal(change.kind, "same-trip", JSON.stringify(patch));
      if (change.kind !== "same-trip") return;
      assert.equal(change.routeCleared, true);
      assert.equal(change.draft.trip.id, draft.trip.id);
      assert.deepEqual(change.draft.itinerary_items, []);
      assert.equal(change.draft.trip.last_routed_at, null);
      assert.equal(change.draft.trip.place_count_status, "ok");
      assert.equal(change.draft.trip.place_count_message, null);
      assert.deepEqual(listed(change.draft), listed(draft));
    }
    // 원래 초안 객체는 바뀌지 않는다
    assert.ok(draft.itinerary_items.length > 0);
  });
});

describe("같은 여행지에서 인원만 바꿈", () => {
  test("동선과 장소 수 판단까지 그대로 둔다 (인원은 계산에 쓰지 않음)", async () => {
    const draft = await busanGenerated();
    const change = planTripInfoChange(draft, withInput(draft, { party_size: 4 }), opts);
    assert.equal(change.kind, "same-trip");
    if (change.kind !== "same-trip") return;
    assert.equal(change.routeCleared, false);
    assert.equal(change.draft.trip.id, draft.trip.id);
    assert.equal(change.draft.trip.party_size, 4);
    assert.deepEqual(change.draft.itinerary_items, draft.itinerary_items);
    assert.equal(change.draft.trip.last_routed_at, draft.trip.last_routed_at);
    assert.equal(change.draft.trip.place_count_status, "too_few");
    assert.deepEqual(listed(change.draft), listed(draft));
  });
});

describe("여행지 판정", () => {
  test("같은 도시를 다시 검색해 중심 좌표가 조금 달라도 같은 여행지다", () => {
    const draft = busanWithPlaces();
    const repicked = { name: "부산", lat: BUSAN.lat + 0.01, lng: BUSAN.lng - 0.02 };
    assert.equal(isSameCity(draft.trip, repicked), true);
    const change = planTripInfoChange(draft, withInput(draft, { city: repicked, end_date: "2026-12-21" }), opts);
    assert.equal(change.kind, "same-trip");
    // 여행지 좌표는 지금 초안 값을 유지한다
    assert.equal(change.kind === "same-trip" && change.draft.trip.city_lat, BUSAN.lat);
  });

  test("이름이 같아도 멀리 떨어진 곳(경기 광주·광주광역시)은 다른 여행지다", () => {
    const trip = { city_name: "광주", city_lat: 35.1595, city_lng: 126.8526 };
    assert.equal(isSameCity(trip, { name: "광주", lat: 37.4294, lng: 127.2551 }), false);
  });
});

describe("여행지를 바꿈", () => {
  test("비울 장소·핀 수를 알려 주고, 확정 전까지 지금 초안은 그대로다(취소)", () => {
    const draft = busanWithPlaces();
    const before = JSON.stringify(draft);
    saveCurrentDraft(draft);
    const change = planTripInfoChange(draft, withInput(draft, { city: TOKYO }), opts);
    assert.equal(change.kind, "new-trip");
    if (change.kind !== "new-trip") return;
    assert.equal(change.clearedPlaces, 2);
    assert.equal(change.clearedPins, 1);
    // 취소: 화면은 change.draft를 기록하지 않는다. 초안 저장소와 원래 객체가 그대로다.
    assert.equal(JSON.stringify(draft), before);
    assert.equal(readCurrentDraft()?.trip.id, draft.trip.id);
    assert.equal(readCurrentDraft()?.trip_places.length, 2);
  });

  test("확인하면 장소가 빈 새 여행(새 여행 ID)으로 시작한다", () => {
    const draft = busanWithPlaces();
    const change = planTripInfoChange(draft, withInput(draft, { city: TOKYO }), opts);
    assert.ok(change.kind === "new-trip");
    assert.notEqual(change.draft.trip.id, draft.trip.id);
    assert.equal(change.draft.trip.city_name, "도쿄");
    assert.deepEqual(change.draft.trip_places, []);
    assert.deepEqual(change.draft.places, []);
    assert.deepEqual(change.draft.itinerary_items, []);
    // 기간·인원은 입력한 값
    assert.equal(change.draft.trip.start_date, "2026-12-18");
    assert.equal(change.draft.trip.party_size, 2);
  });

  test("담은 장소가 없으면 비울 것이 없어 확인이 필요 없다", () => {
    const created = createTripDraft(tripInputFromDraft(busanWithPlaces()), opts);
    assert.ok(created.ok);
    const change = planTripInfoChange(created.draft, withInput(created.draft, { city: TOKYO }), opts);
    assert.ok(change.kind === "new-trip");
    assert.equal(change.clearedPlaces, 0);
  });

  test("잘못된 입력이면 초안을 만들지 않는다", () => {
    const draft = busanWithPlaces();
    const change = planTripInfoChange(draft, withInput(draft, { end_date: "2026-12-01" }), opts);
    assert.equal(change.kind, "invalid");
    assert.ok(change.kind === "invalid" && change.errors.end_date);
  });
});

describe("새 여행 만들기와 다시 입력 경로 구분", () => {
  test("첫 화면·내 일정의 새 여행은 다시 입력 표시 없이 S1을 연다", () => {
    assert.equal(NEW_TRIP_PATH, "/trip/new");
    assert.equal(new URL(NEW_TRIP_PATH, "http://x").searchParams.get("from"), null);
    assert.equal(new URL(EDIT_TRIP_INFO_PATH, "http://x").pathname, NEW_TRIP_PATH);
    assert.equal(new URL(EDIT_TRIP_INFO_PATH, "http://x").searchParams.get("from"), TRIP_INFO_EDIT_FROM);
  });

  test("새 여행은 지금 초안이 있어도 빈 목록·새 여행 ID로 만든다", () => {
    const draft = busanWithPlaces();
    const created = createTripDraft(tripInputFromDraft(draft), opts);
    assert.ok(created.ok);
    assert.notEqual(created.draft.trip.id, draft.trip.id);
    assert.deepEqual(created.draft.trip_places, []);
  });
});

// ---------------------------------------------------------------------------
// 새로 고침과 내 일정 저장본 (브라우저 저장소 대역)
// ---------------------------------------------------------------------------

class MemoryStorage {
  map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

beforeEach(() => {
  for (const kind of ["sessionStorage", "localStorage"]) {
    Object.defineProperty(globalThis, kind, { configurable: true, value: new MemoryStorage() });
  }
});

afterEach(() => {
  for (const kind of ["sessionStorage", "localStorage"]) delete (globalThis as Record<string, unknown>)[kind];
});

describe("새로 고침과 저장본 보존", () => {
  test("같은 여행지 날짜 변경 결과를 기록하면 새로 고쳐도(저장소에서 다시 읽어도) 같은 여행 ID·장소·핀이다", () => {
    const draft = busanWithPlaces();
    const change = planTripInfoChange(draft, withInput(draft, { end_date: "2026-12-21" }), opts);
    assert.ok(change.kind === "same-trip");
    assert.equal(saveCurrentDraft(change.draft).ok, true);

    const reloaded = getDraftSnapshot();
    assert.equal(reloaded.status, "ready");
    if (reloaded.status !== "ready") return;
    assert.equal(reloaded.draft.trip.id, draft.trip.id);
    assert.equal(reloaded.draft.trip.end_date, "2026-12-21");
    assert.deepEqual(listed(reloaded.draft), listed(draft));
    // 새로 고친 S1(다시 입력)은 바뀐 값을 채운다
    assert.equal(tripInputFromDraft(reloaded.draft).end_date, "2026-12-21");
  });

  test("저장한 여행을 연 뒤 기간·인원·여행지를 바꿔도 내 일정의 저장본은 저장 버튼 전까지 그대로다", async () => {
    const generated = await busanGenerated();
    const saved = await saveTrip(generated, localSavedTripStore, new Date("2026-12-12T00:00:00Z"));
    assert.ok(saved.ok);
    const opened = await loadSavedTrip(generated.trip.id);
    assert.ok(opened);
    const savedBefore = JSON.stringify(opened);
    saveCurrentDraft(opened);

    const dateChange = planTripInfoChange(opened, withInput(opened, { end_date: "2026-12-21" }), opts);
    assert.ok(dateChange.kind === "same-trip" && dateChange.routeCleared);
    saveCurrentDraft(dateChange.draft);
    // 다시 짜기 전까지 초안의 저장 시각은 저장본 기준 그대로(F-16이 갱신)
    assert.equal(dateChange.draft.trip.saved_at, opened.trip.saved_at);

    const partyChange = planTripInfoChange(dateChange.draft, withInput(dateChange.draft, { party_size: 5 }), opts);
    assert.ok(partyChange.kind === "same-trip");
    saveCurrentDraft(partyChange.draft);

    const cityChange = planTripInfoChange(partyChange.draft, withInput(partyChange.draft, { city: TOKYO }), opts);
    assert.ok(cityChange.kind === "new-trip");
    saveCurrentDraft(cityChange.draft);

    assert.equal(JSON.stringify(await loadSavedTrip(generated.trip.id)), savedBefore);
    const list = await listSavedTrips(localSavedTripStore);
    assert.equal(list.unreadable, false);
    assert.equal(list.cards.length, 1);
    assert.equal(list.cards[0].trip_id, generated.trip.id);
    assert.equal(list.cards[0].end_date, "2026-12-20");
    assert.equal(list.cards[0].place_count, 2);
    assert.equal(list.cards[0].pin_count, 1);
  });
});
