/**
 * 화면 사이에서 편집 중인 초안을 넘기는 브라우저 저장소 (클라이언트 컴포넌트 전용).
 * - 기기 단위 익명 사용자 ID: localStorage에 한 번 만들어 계속 사용 (docs/schema.md users)
 * - 편집 중인 초안: sessionStorage. S1이 쓰고 S2가 읽는다. 저장(F-16)과는 별개다.
 *   바뀌면 subscribeCurrentDraft로 구독한 화면(S3·S6)에 알린다.
 *
 * 브라우저 저장소는 막혀 있거나(SecurityError: 쿠키·사이트 데이터 차단 등) 공간이 부족할 수 있다(QuotaExceededError).
 * 화면은 sessionStorage·localStorage를 직접 만지지 말고 이 파일의 함수만 쓴다.
 * 읽기는 예외를 던지지 않고 상태(DraftSnapshot)로, 쓰기는 결과(StorageWriteResult)로 알린다.
 */
import type { TripDraft, Uuid } from "@/types";
import { createUuid } from "./trip-draft";

const USER_ID_KEY = "pulse10:user-id";
export const DRAFT_KEY = "pulse10:trip-draft";

// ---------------------------------------------------------------------------
// 저장소 접근과 실패 분류
// ---------------------------------------------------------------------------

/** blocked: 브라우저가 저장소를 막음 · quota: 저장 공간 부족 · unknown: 그 밖의 실패 */
export type StorageFailureReason = "blocked" | "quota" | "unknown";

export interface StorageFailure {
  reason: StorageFailureReason;
  /** 왜 + 어떻게 고치나. 화면은 앞에 '무슨 일'을 붙여 보여준다. */
  message: string;
}

export type StorageWriteResult = { ok: true } | ({ ok: false } & StorageFailure);

/**
 * sessionStorage: 이 탭의 편집 중인 초안. 탭마다 공간이 따로라 새 탭에서는 다시 쓸 수 있다.
 * localStorage: 사용자 ID·내 일정 저장본. 이 사이트 전체가 공간 하나를 같이 쓴다(다른 탭을 닫아도 늘지 않는다).
 */
export type StorageKind = "sessionStorage" | "localStorage";

const BLOCKED_MESSAGE =
  "브라우저가 이 사이트의 데이터 저장을 막고 있어요. 브라우저 설정에서 이 사이트의 쿠키와 사이트 데이터를 허용한 뒤 다시 시도해 주세요.";
const UNKNOWN_MESSAGE = "브라우저 저장소를 쓰지 못했어요. 잠시 후 다시 시도해 주세요.";
const QUOTA_MESSAGE: Record<StorageKind, string> = {
  sessionStorage:
    "이 탭의 브라우저 저장 공간이 가득 찼어요. 이 사이트를 새 탭에서 열면 다시 진행할 수 있어요. 이 탭에서 아직 넘기지 못한 편집은 새 탭으로 옮겨지지 않아요.",
  localStorage:
    "이 사이트가 브라우저에 저장할 수 있는 공간이 가득 찼어요. 브라우저 설정에서 이 사이트 데이터를 지우면 공간이 생기지만, 내 일정에 저장한 여행도 함께 지워져요.",
};

/** 원인과 고치는 방법. 화면은 앞에 '무슨 일'을 붙여 보여준다. 공간 부족은 저장소마다 고치는 방법이 다르다. */
export function storageFailureMessage(reason: StorageFailureReason, kind: StorageKind): string {
  if (reason === "blocked") return BLOCKED_MESSAGE;
  if (reason === "quota") return QUOTA_MESSAGE[kind];
  return UNKNOWN_MESSAGE;
}

/** 저장소를 쓰지 못했을 때 던지는 예외. 저장본 보관소(@/lib/saved-trips/store)처럼 예외로 실패를 알리는 곳에서 쓴다. */
export class StorageUnavailableError extends Error {
  readonly reason: StorageFailureReason;
  constructor(reason: StorageFailureReason, kind: StorageKind, options?: { cause?: unknown }) {
    super(storageFailureMessage(reason, kind), options);
    this.name = "StorageUnavailableError";
    this.reason = reason;
  }
}

/** 브라우저 저장소 예외를 원인별로 나눈다. 브라우저마다 이름·코드가 달라 둘 다 본다. */
export function classifyStorageError(error: unknown): StorageFailureReason {
  if (error instanceof StorageUnavailableError) return error.reason;
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  // Chrome·Safari: QuotaExceededError(22) · Firefox: NS_ERROR_DOM_QUOTA_REACHED(1014)
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014) {
    return "quota";
  }
  if (name === "SecurityError" || code === 18) return "blocked";
  return "unknown";
}

export function toStorageFailure(error: unknown, kind: StorageKind): StorageFailure {
  const reason = classifyStorageError(error);
  return { reason, message: storageFailureMessage(reason, kind) };
}

/** window.sessionStorage 같은 속성을 읽는 것만으로도 SecurityError가 날 수 있어 여기서만 연다. */
function openStorage(kind: StorageKind): Storage {
  let storage: Storage | undefined;
  try {
    storage = (globalThis as { [K in StorageKind]?: Storage })[kind];
  } catch (error) {
    throw new StorageUnavailableError("blocked", kind, { cause: error });
  }
  if (!storage) throw new StorageUnavailableError("blocked", kind);
  return storage;
}

type ReadResult = { ok: true; value: string | null } | ({ ok: false } & StorageFailure);

function readItem(kind: StorageKind, key: string): ReadResult {
  try {
    return { ok: true, value: openStorage(kind).getItem(key) };
  } catch (error) {
    return { ok: false, ...toStorageFailure(error, kind) };
  }
}

function writeItem(kind: StorageKind, key: string, value: string): StorageWriteResult {
  try {
    openStorage(kind).setItem(key, value);
    return { ok: true };
  } catch (error) {
    return { ok: false, ...toStorageFailure(error, kind) };
  }
}

// ---------------------------------------------------------------------------
// 기기 단위 익명 사용자 ID
// ---------------------------------------------------------------------------

export type DeviceUserIdResult = { ok: true; id: Uuid } | ({ ok: false } & StorageFailure);

/**
 * 기기 단위 익명 사용자 ID를 읽고, 없으면 만들어 둔다. 예외를 던지지 않는다. 이미 있는 ID는 그대로 쓴다.
 * 새 ID를 저장하지 못하면 실패로 돌려준다. 저장되지 않은 ID를 쓰면 부를 때마다 다른 사용자가 되기 때문이다.
 */
export function readDeviceUserId(): DeviceUserIdResult {
  const existing = readItem("localStorage", USER_ID_KEY);
  if (!existing.ok) return existing;
  if (existing.value) return { ok: true, id: existing.value };
  const id = createUuid();
  const written = writeItem("localStorage", USER_ID_KEY, id);
  return written.ok ? { ok: true, id } : written;
}

/** readDeviceUserId와 같지만 실패하면 StorageUnavailableError를 던진다(저장본 보관소용). */
export function getDeviceUserId(): Uuid {
  const result = readDeviceUserId();
  if (!result.ok) throw new StorageUnavailableError(result.reason, "localStorage");
  return result.id;
}

// ---------------------------------------------------------------------------
// 편집 중인 초안
// ---------------------------------------------------------------------------

/**
 * 화면이 읽는 초안 상태.
 * - ready: 형식이 맞는 초안 · empty: 이 탭에 초안이 없음
 * - invalid: 초안이 있지만 JSON이 깨졌거나 필드가 맞지 않음(내 일정의 저장본과는 별개다)
 * - unavailable: 브라우저 저장소를 읽지 못함
 */
export type DraftSnapshot =
  | { status: "ready"; draft: TripDraft }
  | { status: "empty" }
  | { status: "invalid" }
  | ({ status: "unavailable" } & StorageFailure);

/** 초안이 있지만 열 수 없는 상태(저장소를 읽지 못함·손상) */
export type DraftProblem = Extract<DraftSnapshot, { status: "invalid" | "unavailable" }>;

const EMPTY_SNAPSHOT: DraftSnapshot = { status: "empty" };
const INVALID_SNAPSHOT: DraftSnapshot = { status: "invalid" };
const UNAVAILABLE_SNAPSHOTS = new Map<StorageFailureReason, DraftSnapshot>();
let lastSnapshot: { raw: string; snapshot: DraftSnapshot } | null = null;

/**
 * 현재 초안 상태. 예외를 던지지 않는다.
 * useSyncExternalStore의 getSnapshot으로 쓸 수 있도록, 저장된 원문이 같으면 같은 객체를 돌려준다
 * (원문이 같은데 매번 새 객체를 주면 화면이 끝없이 다시 그려진다).
 */
export function getDraftSnapshot(): DraftSnapshot {
  const read = readItem("sessionStorage", DRAFT_KEY);
  if (!read.ok) {
    let snapshot = UNAVAILABLE_SNAPSHOTS.get(read.reason);
    if (!snapshot) {
      snapshot = { status: "unavailable", reason: read.reason, message: read.message };
      UNAVAILABLE_SNAPSHOTS.set(read.reason, snapshot);
    }
    return snapshot;
  }
  const raw = read.value;
  if (!raw) return EMPTY_SNAPSHOT;
  if (lastSnapshot?.raw === raw) return lastSnapshot.snapshot;
  const draft = parseDraft(raw);
  const snapshot: DraftSnapshot = draft ? { status: "ready", draft } : INVALID_SNAPSHOT;
  lastSnapshot = { raw, snapshot };
  return snapshot;
}

/** 서버 렌더링 중의 스냅샷. 화면은 null을 '읽는 중'으로 다룬다. */
export const getServerDraftSnapshot = (): DraftSnapshot | null => null;

type DraftListener = () => void;
const draftListeners = new Set<DraftListener>();

/**
 * 초안을 쓴다. 예외를 던지지 않고 결과를 돌려준다. 실패하면 이전 초안이 그대로 남고 구독자에게 알리지 않는다.
 * 호출한 화면은 실패하면 다음 화면으로 넘어가지 말고, 입력을 그대로 둔 채 원인과 복구 방법을 보여준다.
 */
export function saveCurrentDraft(draft: TripDraft): StorageWriteResult {
  const raw = JSON.stringify(draft);
  const current = readItem("sessionStorage", DRAFT_KEY);
  if (current.ok && current.value === raw) return { ok: true };
  const written = writeItem("sessionStorage", DRAFT_KEY, raw);
  if (!written.ok) return written;
  // sessionStorage는 같은 탭 안에서 변경 이벤트가 없으므로 구독한 화면에 직접 알린다.
  for (const listener of [...draftListeners]) listener();
  return written;
}

/** 현재 초안. 없거나, 형식이 맞지 않거나, 저장소를 읽지 못하면 null. */
export function readCurrentDraft(): TripDraft | null {
  const snapshot = getDraftSnapshot();
  return snapshot.status === "ready" ? snapshot.draft : null;
}

/**
 * 같은 탭에서 초안이 바뀌면 알림을 받는다(useSyncExternalStore의 subscribe로 쓸 수 있다).
 * S3·S6은 동선 결과를 먼저 보여준 뒤 늦게 도착한 장소 수 판단(F-06)을 이 알림으로 반영한다.
 */
export function subscribeCurrentDraft(listener: DraftListener): () => void {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// 초안 형식 검사
// ---------------------------------------------------------------------------

/** 저장된 원문(JSON 문자열)을 초안으로 읽는다. 없거나, JSON이 아니거나, 형식이 다르면 null. */
export function parseDraft(raw: string | null): TripDraft | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  return isTripDraft(value) ? value : null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PLACE_COUNT_STATUSES = ["ok", "too_few", "too_many"];
const TRAVEL_MODES = ["walk", "subway", "bus", "car"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPositiveInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const isNullableString = (v: unknown) => v === null || typeof v === "string";
const isLocalTime = (v: unknown) => typeof v === "string" && TIME_RE.test(v);

function isLocalDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

function isTrip(v: unknown): boolean {
  if (!isObj(v)) return false;
  return (
    isId(v.id) &&
    typeof v.user_id === "string" &&
    typeof v.city_name === "string" &&
    isNum(v.city_lat) &&
    isNum(v.city_lng) &&
    isLocalDate(v.start_date) &&
    isLocalDate(v.end_date) &&
    v.start_date <= v.end_date &&
    isPositiveInt(v.party_size) &&
    isLocalTime(v.day_start_time) &&
    isLocalTime(v.day_end_time) &&
    // 이 필드가 생기기 전에 저장한 여행에는 없다.
    (v.first_day_start_time == null || isLocalTime(v.first_day_start_time)) &&
    (v.last_day_end_time == null || isLocalTime(v.last_day_end_time)) &&
    PLACE_COUNT_STATUSES.includes(v.place_count_status as string) &&
    isNullableString(v.place_count_message) &&
    isNullableString(v.last_routed_at) &&
    isNullableString(v.saved_at)
  );
}

function isPlace(v: unknown): v is Obj {
  return (
    isObj(v) &&
    isId(v.id) &&
    typeof v.name === "string" &&
    isNum(v.lat) &&
    isNum(v.lng) &&
    // 운영시간은 정보가 없으면 null. 동선 계산이 요일별 배열을 읽는다.
    (v.opening_hours == null || isOpeningHours(v.opening_hours))
  );
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function isOpeningHours(v: unknown): boolean {
  if (!isObj(v)) return false;
  return Object.entries(v).every(
    ([day, ranges]) =>
      WEEKDAYS.includes(day) &&
      Array.isArray(ranges) &&
      // 자정까지 여는 범위의 끝은 "24:00"이다(@/lib/places/opening-hours).
      ranges.every((r) => isObj(r) && isLocalTime(r.opens_at) && (isLocalTime(r.closes_at) || r.closes_at === "24:00")),
  );
}

/**
 * 화면 사이에서 넘어온 값이 화면이 그릴 수 있는 초안인지 확인한다.
 * 화면이 읽는 필드의 형식(docs/schema.md)과, 담은 장소·일정 항목이 같은 여행의 장소를 가리키는지까지 본다.
 * 내 일정(F-17)의 저장본을 열 때도 같은 검사를 쓴다.
 */
export function isTripDraft(value: unknown): value is TripDraft {
  if (!isObj(value) || !isTrip(value.trip)) return false;
  const tripId = (value.trip as Obj).id;
  const { places, trip_places: tripPlaces, itinerary_items: items } = value;
  if (!Array.isArray(places) || !Array.isArray(tripPlaces) || !Array.isArray(items)) return false;

  if (!places.every(isPlace)) return false;
  const placeIds = new Set(places.map((p) => p.id));

  const tripPlaceIds = new Set<unknown>();
  for (const tp of tripPlaces) {
    if (
      !isObj(tp) ||
      !isId(tp.id) ||
      tp.trip_id !== tripId ||
      !placeIds.has(tp.place_id) ||
      !isPositiveInt(tp.list_no) ||
      typeof tp.is_pinned !== "boolean"
    ) {
      return false;
    }
    tripPlaceIds.add(tp.id);
  }

  return items.every(
    (item) =>
      isObj(item) &&
      isId(item.id) &&
      item.trip_id === tripId &&
      tripPlaceIds.has(item.trip_place_id) &&
      isPositiveInt(item.day_no) &&
      isPositiveInt(item.seq) &&
      isLocalTime(item.arrive_time) &&
      isNum(item.stay_minutes) &&
      (item.travel_mode === null || TRAVEL_MODES.includes(item.travel_mode as string)) &&
      (item.travel_minutes === null || isNum(item.travel_minutes)),
  );
}
