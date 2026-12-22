/**
 * F-17 저장본 조회 (docs/contracts.md의 listSavedTrips(), loadSavedTrip(tripId)).
 *
 * - listSavedTrips: 현재 사용자의 저장본을 카드(SavedTripCard)로 만들어 최근 저장 순으로 돌려준다.
 *   저장 값이 깨져 읽지 못했으면 unreadable: true를 함께 돌려줘, S7이 '저장한 여행 없음'과 구분해 안내한다.
 * - loadSavedTrip: 저장본 하나를 새 편집 초안으로 돌려준다. S7은 이 초안을 초안 저장소에 쓰고 S3로 간다.
 *
 * 둘 다 마지막 저장에 성공한 내용만 읽는다(편집 중인 초안은 저장 전까지 목록을 바꾸지 않는다).
 * 형태가 맞지 않는 저장본은 목록과 조회에서 뺀다. 화면 사이 초안과 같은 형식 검사(isTripDraft)를 써서,
 * 날짜·필드가 깨진 저장본을 S3에 열어 화면이 깨지지 않게 한다.
 */
import type { SavedTripCard, TripDraft, Uuid } from "@/types";
import { isTripDraft } from "@/lib/draft-store";
import { getDayCount } from "@/lib/trip";
import { findSaveProblem } from "./save-trip";
import { savedTripStore, type SavedTripRecord, type SavedTripStore } from "./store";

function isUsableRecord(record: unknown): record is SavedTripRecord {
  if (!record || typeof record !== "object") return false;
  const { draft, saved_at } = record as Partial<SavedTripRecord>;
  return typeof saved_at === "string" && isTripDraft(draft) && !findSaveProblem(draft);
}

export function toSavedTripCard({ draft, saved_at }: SavedTripRecord): SavedTripCard {
  const { trip } = draft;
  return {
    trip_id: trip.id,
    city_name: trip.city_name,
    start_date: trip.start_date,
    end_date: trip.end_date,
    party_size: trip.party_size,
    day_count: getDayCount(trip.start_date, trip.end_date),
    // S7의 장소 수는 담은 목록의 수다(docs/schema.md).
    place_count: draft.trip_places.length,
    pin_count: draft.trip_places.filter((tp) => tp.is_pinned).length,
    saved_at,
  };
}

/** S7 카드 목록. unreadable이면 저장 값이 깨져 저장본을 읽지 못한 것이다(저장한 여행이 없는 것과 다르다). */
export interface SavedTripList {
  cards: SavedTripCard[];
  unreadable: boolean;
}

export async function listSavedTrips(store: SavedTripStore = savedTripStore): Promise<SavedTripList> {
  const { records, corrupt } = await store.readAll();
  const cards = Object.values(records)
    .filter(isUsableRecord)
    .map(toSavedTripCard)
    .sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  return { cards, unreadable: corrupt };
}

/** 저장본을 새 편집 초안으로 돌려준다. 없거나 깨져 있으면 null. */
export async function loadSavedTrip(tripId: Uuid, store: SavedTripStore = savedTripStore): Promise<TripDraft | null> {
  const { records } = await store.readAll();
  const record: unknown = records[tripId];
  if (!isUsableRecord(record) || record.draft.trip.id !== tripId) return null;
  // 편집하다가 저장본이 바뀌지 않도록 복사본을 넘긴다.
  return structuredClone(record.draft);
}
