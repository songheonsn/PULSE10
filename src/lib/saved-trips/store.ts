/**
 * 저장본 보관소 어댑터 (F-16·F-17). 저장 기술은 이 파일 하나에만 둔다.
 *
 * 지금은 브라우저 localStorage에 기기 단위 익명 사용자별로 저장한다.
 * 한 사용자의 저장본 전체를 키 하나에 두고 setItem 한 번으로 바꾸므로, 쓰기에 실패하면
 * 이전 저장 내용과 saved_at이 그대로 남는다(docs/schema.md "쓰기 규칙").
 *
 * 서버 저장으로 바꿀 때는 같은 SavedTripStore 형태로 구현해 아래 savedTripStore만 바꾼다.
 * 그때는 요청 본문의 user_id가 아니라 서버가 확인한 사용자로 범위를 제한한다.
 */
import type { IsoTimestamp, TripDraft, Uuid } from "@/types";
import { getDeviceUserId } from "@/lib/draft-store";

/** 여행 한 개의 저장본. 여행·장소·장소 연결·일정 항목을 한 덩어리로 확정한다. */
export interface SavedTripRecord {
  draft: TripDraft;
  saved_at: IsoTimestamp;
}

/** 현재 사용자의 저장본 전체. 저장 값이 깨져 읽지 못했으면 corrupt가 true이고 records는 비어 있다. */
export interface SavedTripSnapshot {
  /** trip_id → 저장본 */
  records: Record<Uuid, SavedTripRecord>;
  corrupt: boolean;
}

export interface SavedTripStore {
  /** 현재 사용자의 저장본 전체와, 저장 값이 깨져 읽지 못했는지 */
  readAll(): Promise<SavedTripSnapshot>;
  /** 저장본 하나를 넣거나 같은 trip_id를 덮어쓴다. 실패하면 예외를 던지고 이전 내용은 남는다. */
  put(record: SavedTripRecord): Promise<void>;
  /** 현재 사용자 ID */
  currentUserId(): Uuid;
}

const KEY_PREFIX = "pulse10:saved-trips:";

function keyFor(userId: Uuid): string {
  return `${KEY_PREFIX}${userId}`;
}

/**
 * 저장 값이 깨져 있을 때 원문을 옮겨 두는 키. 다음 저장이 원문을 덮어써도 남는다.
 * 처음 깨진 원문을 보존하려고, 이미 값이 있으면 다시 쓰지 않는다.
 */
function corruptKeyFor(userId: Uuid): string {
  return `${keyFor(userId)}:corrupt`;
}

/**
 * 저장본 전체를 읽는다. 값이 JSON이 아니거나 객체가 아니면 corrupt: true와 빈 목록을 돌려준다.
 * 깨진 값 때문에 목록과 저장이 계속 실패하지 않게 하려는 것이다(PR #13 리뷰).
 */
function readRecords(userId: Uuid): SavedTripSnapshot {
  const raw = localStorage.getItem(keyFor(userId));
  if (!raw) return { records: {}, corrupt: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return { records: value as Record<Uuid, SavedTripRecord>, corrupt: false };
    }
  } catch {
    // 아래에서 깨진 값으로 처리한다.
  }
  return { records: {}, corrupt: true };
}

export const localSavedTripStore: SavedTripStore = {
  async readAll() {
    return readRecords(getDeviceUserId());
  },
  async put(record) {
    const userId = getDeviceUserId();
    const { records, corrupt } = readRecords(userId);
    // 깨진 원문은 지우지 않고 옆 키로 옮겨 둔 뒤 새 저장본으로 시작한다.
    // 옆 키에 이미 원문이 있으면 처음 깨진 원문을 남기도록 건너뛴다.
    const corruptKey = corruptKeyFor(userId);
    if (corrupt && localStorage.getItem(corruptKey) === null) {
      localStorage.setItem(corruptKey, localStorage.getItem(keyFor(userId)) ?? "");
    }
    records[record.draft.trip.id] = record;
    localStorage.setItem(keyFor(userId), JSON.stringify(records));
  },
  currentUserId() {
    return getDeviceUserId();
  },
};

/** 화면이 쓰는 보관소. 서버 저장으로 바꾸면 이 줄만 바꾼다. */
export const savedTripStore: SavedTripStore = localSavedTripStore;
