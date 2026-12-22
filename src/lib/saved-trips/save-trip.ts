/**
 * F-16 저장 (docs/contracts.md의 saveTrip(draft)). S3·S6이 같은 함수를 호출한다.
 *
 * 여행·담은 장소·장소 연결·일정 항목을 한 번에 확정한다. 같은 여행 ID를 다시 저장하면
 * 그 저장본을 덮어써 카드가 하나만 남는다. 실패하면 SAVE_FAILED를 돌려주고 이전 저장 내용은 그대로다.
 * 성공하면 saved_at·updated_at이 갱신된 초안을 돌려준다. 호출한 화면은 이 초안으로 편집을 이어 간다.
 */
import type { ScheduleResult, TripDraft } from "@/types";
import { classifyStorageError, storageFailureMessage } from "@/lib/draft-store";
import { toIsoTimestamp } from "@/lib/trip-draft";
import { savedTripStore, type SavedTripStore } from "./store";

const SAVE_FAILED_MESSAGE = "일정을 저장하지 못했어요. 다시 시도해 주세요.";

/** 저장 실패 문구. 브라우저 저장소가 막혔거나 공간이 부족하면 그 원인과 고치는 방법을 알린다. */
function saveFailedMessage(error: unknown): string {
  const reason = classifyStorageError(error);
  return reason === "unknown" ? SAVE_FAILED_MESSAGE : `일정을 저장하지 못했어요. 이 화면의 일정과 이전에 저장한 일정은 그대로 있어요. ${storageFailureMessage(reason, "localStorage")}`;
}

/**
 * 저장할 초안의 연결이 맞는지 확인한다. 문제가 없으면 null.
 * 화면 사이에서 넘어온 초안이 깨져 있으면 저장본을 덮어쓰지 않는다.
 */
export function findSaveProblem(draft: TripDraft): string | null {
  const { trip } = draft;
  if (!trip?.id) return "여행 정보가 없어요.";
  if (!Array.isArray(draft.places) || !Array.isArray(draft.trip_places) || !Array.isArray(draft.itinerary_items)) {
    return "장소나 일정 정보가 없어요.";
  }

  const placeIds = new Set(draft.places.map((p) => p.id));
  if (draft.trip_places.some((tp) => tp.trip_id !== trip.id || !placeIds.has(tp.place_id))) {
    return "담은 장소의 연결이 맞지 않아요.";
  }
  const tripPlaceIds = new Set(draft.trip_places.map((tp) => tp.id));
  if (draft.itinerary_items.some((item) => item.trip_id !== trip.id || !tripPlaceIds.has(item.trip_place_id))) {
    return "일정에 담지 않은 장소가 들어 있어요.";
  }
  return null;
}

export async function saveTrip(
  draft: TripDraft,
  store: SavedTripStore = savedTripStore,
  now: Date = new Date(),
): Promise<ScheduleResult> {
  if (findSaveProblem(draft)) return { ok: false, code: "SAVE_FAILED", message: SAVE_FAILED_MESSAGE };

  // 다른 시각 값과 같이 초 단위(…:00Z)로 맞춘다.
  const savedAt = toIsoTimestamp(now);
  let saved: TripDraft;
  try {
    // 저장본은 현재 사용자 소유로 확정한다(목록·조회도 이 사용자 범위로만 한다).
    // 사용자 ID를 읽지 못하면(브라우저 저장소 차단) 예외 대신 SAVE_FAILED로 돌려준다.
    saved = structuredClone({
      ...draft,
      trip: { ...draft.trip, user_id: store.currentUserId(), saved_at: savedAt, updated_at: savedAt },
    });
    await store.put({ draft: saved, saved_at: savedAt });
  } catch (error) {
    return { ok: false, code: "SAVE_FAILED", message: saveFailedMessage(error) };
  }
  return { ok: true, draft: saved };
}
