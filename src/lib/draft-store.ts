/**
 * 화면 사이에서 편집 중인 초안을 넘기는 브라우저 저장소 (클라이언트 컴포넌트 전용).
 * - 기기 단위 익명 사용자 ID: localStorage에 한 번 만들어 계속 사용 (docs/schema.md users)
 * - 편집 중인 초안: sessionStorage. S1이 쓰고 S2가 읽는다. 저장(F-16)과는 별개다.
 *   바뀌면 subscribeCurrentDraft로 구독한 화면(S3·S6)에 알린다.
 */
import type { TripDraft, Uuid } from "@/types";
import { createUuid } from "./trip-draft";

const USER_ID_KEY = "pulse10:user-id";
export const DRAFT_KEY = "pulse10:trip-draft";

export function getDeviceUserId(): Uuid {
  const existing = localStorage.getItem(USER_ID_KEY);
  if (existing) return existing;
  const id = createUuid();
  localStorage.setItem(USER_ID_KEY, id);
  return id;
}

type DraftListener = () => void;
const draftListeners = new Set<DraftListener>();

export function saveCurrentDraft(draft: TripDraft): void {
  const raw = JSON.stringify(draft);
  if (sessionStorage.getItem(DRAFT_KEY) === raw) return;
  sessionStorage.setItem(DRAFT_KEY, raw);
  // sessionStorage는 같은 탭 안에서 변경 이벤트가 없으므로 구독한 화면에 직접 알린다.
  for (const listener of [...draftListeners]) listener();
}

/** 현재 초안 */
export function readCurrentDraft(): TripDraft | null {
  return parseDraft(sessionStorage.getItem(DRAFT_KEY));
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

/** 저장된 원문(JSON 문자열)을 초안으로 읽는다. 없거나 형태가 다르면 null. */
export function parseDraft(raw: string | null): TripDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as TripDraft;
    if (
      !value?.trip?.id ||
      !Array.isArray(value.places) ||
      !Array.isArray(value.trip_places) ||
      !Array.isArray(value.itinerary_items)
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}
