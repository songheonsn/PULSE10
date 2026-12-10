/**
 * 화면 사이에서 편집 중인 초안을 넘기는 브라우저 저장소 (클라이언트 컴포넌트 전용).
 * - 기기 단위 익명 사용자 ID: localStorage에 한 번 만들어 계속 사용 (docs/schema.md users)
 * - 편집 중인 초안: sessionStorage. S1이 쓰고 S2가 읽는다. 저장(F-16)과는 별개다.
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

export function saveCurrentDraft(draft: TripDraft): void {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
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
