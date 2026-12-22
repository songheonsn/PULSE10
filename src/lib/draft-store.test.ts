/**
 * 브라우저 저장소 예외 처리 회귀 테스트 (첫 화면, F-01·02·05·12·14·16·17의 초안 읽기·쓰기).
 * Node에는 sessionStorage·localStorage가 없으므로 테스트마다 대역을 globalThis에 붙인다.
 * - SecurityError: 속성 접근 자체가 막힌 경우(Chrome 쿠키 차단)와 getItem/setItem이 막힌 경우
 * - QuotaExceededError: 쓰기만 실패(Chrome·Safari 이름, 코드 22, Firefox 이름)
 * - 손상된 JSON·잘못된 내부 필드: 형식 검사(isTripDraft)
 * - 정상 저장·재저장·새 탭 복원
 * 실행: npm test
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";
import { applyManualEdit } from "@/lib/manual-edit/apply-manual-edit";
import { busanBeforeGeneration } from "@/lib/place-count/test-fixtures";
import { searchDevPlaces } from "@/lib/dev/dev-search-catalog";
import { fromGooglePlace, fromKakaoPlace } from "@/lib/places/server/normalize";
import { busanSample } from "@/lib/sample";
import { listSavedTrips, loadSavedTrip } from "@/lib/saved-trips/list-saved-trips";
import { saveTrip } from "@/lib/saved-trips/save-trip";
import { localSavedTripStore } from "@/lib/saved-trips/store";
import { createTripDraft } from "@/lib/trip-draft";
import { addPlace } from "@/lib/trip-places";
import type { TripDraft } from "@/types";
import {
  classifyStorageError,
  DRAFT_KEY,
  getDeviceUserId,
  getDraftSnapshot,
  isTripDraft,
  parseDraft,
  readCurrentDraft,
  readDeviceUserId,
  saveCurrentDraft,
  storageFailureMessage,
  StorageUnavailableError,
  subscribeCurrentDraft,
} from "./draft-store";

// ---------------------------------------------------------------------------
// 저장소 대역
// ---------------------------------------------------------------------------

const domError = (name: string, code = 0) => Object.assign(new Error(name), { name, code });
const securityError = () => domError("SecurityError", 18);
const quotaError = () => domError("QuotaExceededError", 22);

interface FakeStorageOptions {
  failGet?: () => Error;
  failSet?: () => Error;
}

/** 메모리 Storage. failGet/failSet을 바꿔 가며 실패를 흉내 낸다. */
class FakeStorage {
  map = new Map<string, string>();
  options: FakeStorageOptions = {};
  setCalls = 0;
  getItem(key: string) {
    if (this.options.failGet) throw this.options.failGet();
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.setCalls += 1;
    if (this.options.failSet) throw this.options.failSet();
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

type Kind = "sessionStorage" | "localStorage";

/** 정상 저장소를 붙인다 */
function install(kind: Kind, storage: FakeStorage = new FakeStorage()): FakeStorage {
  Object.defineProperty(globalThis, kind, { configurable: true, value: storage });
  return storage;
}

/** 속성 접근만으로 SecurityError가 나는 저장소(쿠키·사이트 데이터 차단) */
function block(kind: Kind) {
  Object.defineProperty(globalThis, kind, {
    configurable: true,
    get() {
      throw securityError();
    },
  });
}

function uninstall(kind: Kind) {
  delete (globalThis as Record<string, unknown>)[kind];
}

function newDraft(city = "부산"): TripDraft {
  const result = createTripDraft(
    { city: { name: city, lat: 35.1796, lng: 129.0756 }, start_date: "2026-12-18", end_date: "2026-12-20", party_size: 2 },
    { userId: "00000000-0000-4000-8000-000000000001", now: new Date("2026-12-10T08:00:00Z") },
  );
  assert.ok(result.ok);
  return result.draft;
}

let session: FakeStorage;
let local: FakeStorage;

beforeEach(() => {
  session = install("sessionStorage");
  local = install("localStorage");
});

afterEach(() => {
  uninstall("sessionStorage");
  uninstall("localStorage");
});

// ---------------------------------------------------------------------------
// SecurityError
// ---------------------------------------------------------------------------

describe("SecurityError: 브라우저가 저장소를 막음", () => {
  test("sessionStorage 속성 접근이 막혀도 스냅샷 읽기는 예외 없이 unavailable(blocked)을 돌려준다 (첫 화면·S2·S3·S6)", () => {
    block("sessionStorage");
    const snapshot = getDraftSnapshot();
    assert.equal(snapshot.status, "unavailable");
    assert.equal(snapshot.status === "unavailable" && snapshot.reason, "blocked");
    assert.equal(snapshot.status === "unavailable" && snapshot.message, storageFailureMessage("blocked", "sessionStorage"));
    assert.equal(readCurrentDraft(), null);
  });

  test("막힌 상태의 스냅샷은 매번 같은 객체다 (useSyncExternalStore 무한 렌더 방지)", () => {
    block("sessionStorage");
    assert.equal(getDraftSnapshot(), getDraftSnapshot());
  });

  test("getItem/setItem 호출이 막힌 경우(Safari 방식)도 같은 결과", () => {
    session.options = { failGet: securityError, failSet: securityError };
    assert.equal(getDraftSnapshot().status, "unavailable");
    const written = saveCurrentDraft(newDraft());
    assert.equal(written.ok, false);
    assert.equal(!written.ok && written.reason, "blocked");
  });

  test("sessionStorage가 막히면 초안 쓰기는 예외 없이 실패를 돌려주고 구독자에게 알리지 않는다 (S1·S2·S4·S5·S7)", () => {
    block("sessionStorage");
    let notified = 0;
    const off = subscribeCurrentDraft(() => (notified += 1));
    const written = saveCurrentDraft(newDraft());
    off();
    assert.deepEqual(written, { ok: false, reason: "blocked", message: storageFailureMessage("blocked", "sessionStorage") });
    assert.equal(notified, 0);
  });

  test("localStorage가 막히면 사용자 ID 읽기는 실패를 돌려준다 (S1 '다음'에서 예외로 멈추지 않음)", () => {
    block("localStorage");
    const result = readDeviceUserId();
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.reason, "blocked");
    assert.throws(() => getDeviceUserId(), (e) => e instanceof StorageUnavailableError && e.reason === "blocked");
  });

  test("저장소가 아예 없는 환경도 blocked로 다룬다", () => {
    uninstall("sessionStorage");
    uninstall("localStorage");
    assert.equal(getDraftSnapshot().status, "unavailable");
    assert.equal(readDeviceUserId().ok, false);
  });

  test("F-16: localStorage가 막히면 saveTrip은 예외 대신 SAVE_FAILED와 원인·복구 문구를 돌려준다", async () => {
    block("localStorage");
    const result = await saveTrip(busanSample.generatedDraft);
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.code, "SAVE_FAILED");
    assert.ok(!result.ok && result.message.includes(storageFailureMessage("blocked", "localStorage")));
  });

  test("F-17: localStorage가 막히면 목록 읽기 실패가 blocked로 분류된다(S7이 원인을 안내)", async () => {
    block("localStorage");
    await assert.rejects(listSavedTrips(), (e) => classifyStorageError(e) === "blocked");
  });
});

// ---------------------------------------------------------------------------
// QuotaExceededError
// ---------------------------------------------------------------------------

describe("QuotaExceededError: 저장 공간 부족", () => {
  test("초안 쓰기가 실패하면 quota로 알리고 이전 초안을 그대로 둔다", () => {
    const before = newDraft("부산");
    assert.deepEqual(saveCurrentDraft(before), { ok: true });
    session.options = { failSet: quotaError };

    let notified = 0;
    const off = subscribeCurrentDraft(() => (notified += 1));
    const written = saveCurrentDraft(newDraft("강릉"));
    off();

    assert.deepEqual(written, { ok: false, reason: "quota", message: storageFailureMessage("quota", "sessionStorage") });
    assert.equal(notified, 0);
    assert.equal(readCurrentDraft()?.trip.city_name, "부산");
  });

  test("브라우저별 용량 초과 예외를 모두 quota로 분류한다", () => {
    assert.equal(classifyStorageError(domError("QuotaExceededError", 22)), "quota");
    assert.equal(classifyStorageError(domError("Error", 22)), "quota");
    assert.equal(classifyStorageError(domError("NS_ERROR_DOM_QUOTA_REACHED", 1014)), "quota");
    assert.equal(classifyStorageError(domError("SecurityError", 18)), "blocked");
    assert.equal(classifyStorageError(new TypeError("x")), "unknown");
    assert.equal(classifyStorageError(null), "unknown");
  });

  test("공간 부족 안내는 저장소마다 고치는 방법이 다르다(탭별 sessionStorage는 새 탭, 사이트 공용 localStorage는 사이트 데이터)", () => {
    const session = storageFailureMessage("quota", "sessionStorage");
    const local = storageFailureMessage("quota", "localStorage");
    assert.match(session, /새 탭/);
    assert.match(session, /옮겨지지 않아요/);
    assert.match(local, /사이트 데이터/);
    assert.match(local, /내 일정에 저장한 여행도 함께 지워져요/);
    assert.doesNotMatch(session + local, /탭을 닫/);
    assert.equal(storageFailureMessage("blocked", "sessionStorage"), storageFailureMessage("blocked", "localStorage"));
  });

  test("사용자 ID를 새로 만들 공간이 없으면 localStorage용 안내를 돌려준다(S1)", () => {
    local.options = { failSet: quotaError };
    const result = readDeviceUserId();
    assert.equal(!result.ok && result.message, storageFailureMessage("quota", "localStorage"));
  });

  test("새 사용자 ID를 저장하지 못하면 실패를 돌려주고, 저장되지 않은 ID를 쓰지 않는다", () => {
    local.options = { failSet: quotaError };
    const first = readDeviceUserId();
    const second = readDeviceUserId();
    assert.equal(first.ok, false);
    assert.equal(!first.ok && first.reason, "quota");
    assert.equal(second.ok, false);
  });

  test("이미 있는 사용자 ID는 쓰기가 막혀도 그대로 읽는다(기존 ID 유지)", () => {
    local.map.set("pulse10:user-id", "existing-user");
    local.options = { failSet: quotaError };
    assert.deepEqual(readDeviceUserId(), { ok: true, id: "existing-user" });
    assert.equal(local.setCalls, 0);
  });

  test("F-16: 저장 공간이 부족하면 SAVE_FAILED와 원인을 알리고 이전 저장본을 덮어쓰지 않는다", async () => {
    const first = await saveTrip(busanSample.generatedDraft, localSavedTripStore, new Date("2026-12-12T00:00:00Z"));
    assert.ok(first.ok);
    const userId = getDeviceUserId();
    const savedRaw = local.map.get(`pulse10:saved-trips:${userId}`);

    local.options = { failSet: quotaError };
    const edited = structuredClone(first.draft);
    edited.trip.party_size = 5;
    const second = await saveTrip(edited, localSavedTripStore, new Date("2026-12-13T00:00:00Z"));

    assert.equal(second.ok, false);
    assert.ok(!second.ok && second.message.includes(storageFailureMessage("quota", "localStorage")));
    assert.equal(local.map.get(`pulse10:saved-trips:${userId}`), savedRaw);
    local.options = {};
    const { cards } = await listSavedTrips();
    assert.equal(cards.length, 1);
    assert.equal(cards[0].party_size, 2);
    assert.equal(cards[0].saved_at, "2026-12-12T00:00:00Z");
  });
});

// ---------------------------------------------------------------------------
// 손상된 JSON · 잘못된 내부 필드
// ---------------------------------------------------------------------------

describe("손상된 JSON과 잘못된 내부 필드", () => {
  test("손상된 JSON은 invalid이고 예외를 던지지 않는다", () => {
    session.map.set(DRAFT_KEY, "{not json");
    assert.equal(getDraftSnapshot().status, "invalid");
    assert.equal(readCurrentDraft(), null);
    assert.equal(parseDraft("{not json"), null);
  });

  test("trip.id와 배열만 있는 불완전한 초안은 invalid다 (S2가 날짜를 그리다 깨지던 경우)", () => {
    session.map.set(DRAFT_KEY, JSON.stringify({ trip: { id: "t1" }, places: [], trip_places: [], itinerary_items: [] }));
    assert.equal(getDraftSnapshot().status, "invalid");
  });

  test("없으면 empty, 빈 문자열도 empty", () => {
    assert.equal(getDraftSnapshot().status, "empty");
    session.map.set(DRAFT_KEY, "");
    assert.equal(getDraftSnapshot().status, "empty");
  });

  const generated = () => structuredClone(busanSample.generatedDraft);
  const cases: [string, (d: TripDraft & Record<string, unknown>) => void][] = [
    ["JSON 값이 배열", (d) => Object.assign(d, { trip: [] })],
    ["시작일 형식이 틀림", (d) => (d.trip.start_date = "12/18")],
    ["없는 날짜", (d) => (d.trip.end_date = "2026-02-30")],
    ["종료일이 시작일보다 빠름", (d) => (d.trip.end_date = "2026-12-01")],
    ["인원 0", (d) => (d.trip.party_size = 0)],
    ["여행지 좌표가 숫자가 아님", (d) => ((d.trip as unknown as Record<string, unknown>).city_lat = "35")],
    ["하루 시작 시각 형식이 틀림", (d) => (d.trip.day_start_time = "11시")],
    ["장소 수 상태가 규격 밖", (d) => ((d.trip as unknown as Record<string, unknown>).place_count_status = "bad")],
    ["places가 배열이 아님", (d) => ((d as Record<string, unknown>).places = {})],
    ["장소 좌표 누락", (d) => delete (d.places[0] as unknown as Record<string, unknown>).lat],
    ["담은 장소가 없는 장소를 가리킴", (d) => (d.trip_places[0].place_id = "missing")],
    ["담은 장소가 다른 여행 소속", (d) => (d.trip_places[0].trip_id = "other-trip")],
    ["핀 값이 boolean이 아님", (d) => ((d.trip_places[0] as unknown as Record<string, unknown>).is_pinned = "true")],
    ["일정 항목이 담지 않은 장소를 가리킴", (d) => (d.itinerary_items[0].trip_place_id = "missing")],
    ["일정 항목의 도착 시각이 틀림", (d) => (d.itinerary_items[0].arrive_time = "25:00")],
    ["일정 항목의 일차가 0", (d) => (d.itinerary_items[0].day_no = 0)],
    ["운영시간이 객체가 아님", (d) => ((d.places[0] as unknown as Record<string, unknown>).opening_hours = "매일 10시")],
    ["운영시간 요일 키가 틀림", (d) => ((d.places[0] as unknown as Record<string, unknown>).opening_hours = { monday: [] })],
    ["운영시간 범위 시각이 틀림", (d) => ((d.places[0] as unknown as Record<string, unknown>).opening_hours = { mon: [{ opens_at: "9시", closes_at: "18:00" }] })],
    ["교통수단이 규격 밖", (d) => ((d.itinerary_items[1] as unknown as Record<string, unknown>).travel_mode = "plane")],
  ];
  for (const [name, corrupt] of cases) {
    test(`잘못된 내부 필드: ${name} → invalid`, () => {
      const d = generated() as TripDraft & Record<string, unknown>;
      corrupt(d);
      assert.equal(isTripDraft(d), false);
      session.map.set(DRAFT_KEY, JSON.stringify(d));
      assert.equal(getDraftSnapshot().status, "invalid");
    });
  }

  test("F-17: 내부 필드가 깨진 저장본은 목록·열기에서 빼고, 유효한 저장 여행은 그대로 연다", async () => {
    const valid = await saveTrip(busanSample.generatedDraft, localSavedTripStore, new Date("2026-12-12T00:00:00Z"));
    assert.ok(valid.ok);
    const userId = getDeviceUserId();
    const key = `pulse10:saved-trips:${userId}`;
    const records = JSON.parse(local.map.get(key)!);
    const broken = structuredClone(busanSample.generatedDraft);
    broken.trip.id = "broken-trip";
    broken.trip_places.forEach((tp) => (tp.trip_id = "broken-trip"));
    broken.itinerary_items.forEach((item) => (item.trip_id = "broken-trip"));
    (broken.trip as unknown as Record<string, unknown>).start_date = undefined;
    records["broken-trip"] = { draft: broken, saved_at: "2026-12-13T00:00:00Z" };
    local.map.set(key, JSON.stringify(records));

    const { cards, unreadable } = await listSavedTrips();
    assert.equal(unreadable, false);
    assert.deepEqual(cards.map((c) => c.trip_id), [valid.draft.trip.id]);
    assert.equal(await loadSavedTrip("broken-trip"), null);
    const opened = await loadSavedTrip(valid.draft.trip.id);
    assert.ok(opened && isTripDraft(opened));
  });
});

// ---------------------------------------------------------------------------
// 정상 초안은 통과 (형식 검사가 실제 흐름의 결과를 막지 않음)
// ---------------------------------------------------------------------------

describe("정상 초안은 형식 검사를 통과한다", () => {
  test("S1 createTripDraft 결과", () => assert.ok(isTripDraft(newDraft())));
  test("운영시간: 자정까지 여는 범위의 끝 24:00, 휴무일 빈 배열, 정보 없음 null은 정상", () => {
    const d = structuredClone(busanSample.generatedDraft);
    d.places[0].opening_hours = { mon: [{ opens_at: "18:00", closes_at: "24:00" }], tue: [] };
    d.places[1].opening_hours = null;
    assert.ok(isTripDraft(d));
  });
  test("실제 검색 결과(카카오·Google·개발용)를 담은 초안은 정상 (운영시간 24:00·휴무·null 포함)", () => {
    const fetchedAt = "2026-12-10T08:00:00Z";
    const kakao = fromKakaoPlace(
      { id: "7913306", place_name: "해운대해수욕장", category_name: "여행 > 관광,명소 > 해수욕장,해변", category_group_name: "관광명소", address_name: "부산 해운대구 우동", road_address_name: "", x: "129.159854668484", y: "35.1585232170784" },
      fetchedAt,
    );
    const google = fromGooglePlace(
      {
        id: "ChIJLU7jZClu5kcR4PcOOO6p3I0",
        displayName: { text: "에펠탑" },
        formattedAddress: "Av. Gustave Eiffel, 75007 Paris",
        location: { latitude: 48.8583701, longitude: 2.2944813 },
        primaryTypeDisplayName: { text: "역사적 명소" },
        regularOpeningHours: {
          periods: [
            { open: { day: 2, hour: 9, minute: 0 }, close: { day: 3, hour: 0, minute: 0 } },
            { open: { day: 5, hour: 18, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } },
          ],
        },
      },
      fetchedAt,
    );
    const alwaysOpen = fromGooglePlace(
      { id: "always", displayName: { text: "24시 편의점" }, formattedAddress: "x", location: { latitude: 48.85, longitude: 2.29 }, regularOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } },
      fetchedAt,
    );
    assert.ok(kakao && google && alwaysOpen);
    const city = { name: "부산", lat: 35.1796, lng: 129.0756 };
    const dev = ["시장", "카페", "해변", "타워", "박물관"].flatMap((q) => searchDevPlaces(q, city));
    assert.ok(dev.length > 0);
    let draft = newDraft();
    for (const place of [kakao, google, alwaysOpen, ...dev]) draft = addPlace(draft, place);
    assert.ok(draft.trip_places.length >= 3);
    assert.ok(isTripDraft(draft));
  });
  test("부산 샘플: 생성 전·생성 결과", () => {
    assert.ok(isTripDraft(busanSample.beforeGeneration));
    assert.ok(isTripDraft(busanSample.generatedDraft));
  });
  test("F-05 자동 동선 결과와 F-12 수동 수정 결과", async () => {
    const auto = await computeAutoItinerary(busanBeforeGeneration(), { now: new Date("2026-12-11T00:00:00Z") });
    assert.ok(auto.ok);
    assert.ok(isTripDraft(auto.draft));
    const first = auto.draft.itinerary_items.find((i) => i.day_no === 1 && i.seq === 1)!;
    const edited = await applyManualEdit(auto.draft, { kind: "move", trip_place_id: first.trip_place_id, to_day_no: 1, to_seq: 2 });
    assert.ok(edited.ok);
    assert.ok(isTripDraft(edited.draft));
  });
});

// ---------------------------------------------------------------------------
// 정상 저장 · 재저장 · 새 탭 복원
// ---------------------------------------------------------------------------

describe("정상 저장·재저장·새 탭 복원", () => {
  test("초안 저장 후 읽기, 같은 원문이면 같은 스냅샷 객체", () => {
    const draft = newDraft();
    let notified = 0;
    const off = subscribeCurrentDraft(() => (notified += 1));
    assert.deepEqual(saveCurrentDraft(draft), { ok: true });
    const a = getDraftSnapshot();
    const b = getDraftSnapshot();
    assert.equal(a, b);
    assert.equal(a.status === "ready" && a.draft.trip.id, draft.trip.id);

    // 같은 초안을 다시 쓰면 쓰지 않고 알리지도 않는다.
    const setCalls = session.setCalls;
    assert.deepEqual(saveCurrentDraft(structuredClone(draft)), { ok: true });
    assert.equal(session.setCalls, setCalls);
    assert.equal(notified, 1);

    // 바뀐 초안은 새 스냅샷
    assert.deepEqual(saveCurrentDraft({ ...draft, trip: { ...draft.trip, party_size: 3 } }), { ok: true });
    off();
    assert.equal(notified, 2);
    const c = getDraftSnapshot();
    assert.notEqual(c, a);
    assert.equal(c.status === "ready" && c.draft.trip.party_size, 3);
  });

  test("사용자 ID는 한 번 만들고 계속 같은 값을 쓴다", () => {
    const first = readDeviceUserId();
    assert.ok(first.ok);
    assert.deepEqual(readDeviceUserId(), first);
    assert.equal(local.map.get("pulse10:user-id"), first.id);
  });

  test("F-16: 같은 여행을 재저장하면 카드 하나가 갱신된다", async () => {
    const first = await saveTrip(busanSample.generatedDraft, localSavedTripStore, new Date("2026-12-12T00:00:00Z"));
    assert.ok(first.ok);
    const edited = structuredClone(first.draft);
    edited.trip.party_size = 4;
    const second = await saveTrip(edited, localSavedTripStore, new Date("2026-12-13T00:00:00Z"));
    assert.ok(second.ok);
    const { cards } = await listSavedTrips();
    assert.equal(cards.length, 1);
    assert.equal(cards[0].party_size, 4);
    assert.equal(cards[0].saved_at, "2026-12-13T00:00:00Z");
  });

  test("새 탭 복원: 새 탭(빈 sessionStorage)에서는 초안이 없고, 같은 사용자 ID로 저장 여행을 열어 초안으로 복원한다", async () => {
    const saved = await saveTrip(busanSample.generatedDraft, localSavedTripStore, new Date("2026-12-12T00:00:00Z"));
    assert.ok(saved.ok);
    assert.deepEqual(saveCurrentDraft(saved.draft), { ok: true });
    const userId = getDeviceUserId();

    // 새 탭: sessionStorage는 탭마다 새로, localStorage는 공유
    session = install("sessionStorage");
    assert.equal(getDraftSnapshot().status, "empty");
    assert.deepEqual(readDeviceUserId(), { ok: true, id: userId });

    const { cards } = await listSavedTrips();
    assert.equal(cards.length, 1);
    const opened = await loadSavedTrip(cards[0].trip_id);
    assert.ok(opened);
    assert.deepEqual(saveCurrentDraft(opened), { ok: true });
    const restored = readCurrentDraft();
    assert.deepEqual(restored, saved.draft);
  });

  test("새 탭에서 저장 여행을 열 때 sessionStorage 쓰기가 실패하면 실패를 돌려주고 초안은 비어 있다(S7이 안내·버튼 해제)", async () => {
    const saved = await saveTrip(busanSample.generatedDraft, localSavedTripStore);
    assert.ok(saved.ok);
    session = install("sessionStorage");
    session.options = { failSet: quotaError };
    const opened = await loadSavedTrip(saved.draft.trip.id);
    assert.ok(opened);
    const written = saveCurrentDraft(opened);
    assert.equal(written.ok, false);
    assert.equal(getDraftSnapshot().status, "empty");
  });
});
