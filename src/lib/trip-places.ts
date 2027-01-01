/**
 * 담은 장소 편집 (F-02·F-04, docs/contracts.md의 addPlace·removePlace·setPlacePinned).
 * S2와 S4가 함께 쓰는 순수 함수다. 입력 초안을 바꾸지 않고 변경된 초안을 새로 돌려준다.
 * 편집 대상은 provider_place_id가 아니라 trip_places.id다.
 */
import type { Place, ScheduleResult, TripDraft, TripPlace, Uuid } from "@/types";
import { createUuid, toIsoTimestamp } from "./trip-draft";

export interface PlaceEditOptions {
  /** 변경 시각. 생략하면 현재 시각 */
  now?: Date;
}

/**
 * 이 여행에 이미 담긴 장소의 trip_places 행. 없으면 undefined.
 * 같은 장소는 places.id 또는 지도 제공자 ID(provider_place_id)가 같은 장소다.
 */
export function findTripPlaceFor(draft: TripDraft, place: Place): TripPlace | undefined {
  const samePlaceIds = new Set(
    draft.places
      .filter((p) => p.id === place.id || p.provider_place_id === place.provider_place_id)
      .map((p) => p.id),
  );
  return draft.trip_places.find((tp) => samePlaceIds.has(tp.place_id));
}

/**
 * 장소를 담은 목록 끝에 추가한다. 목록 번호(list_no)는 마지막 번호 다음, 핀은 꺼진 상태다.
 * 이미 담긴 장소면 같은 초안을 그대로 돌려준다(같은 여행에 중복으로 담지 않는다).
 */
export function addPlace(draft: TripDraft, place: Place, options: PlaceEditOptions = {}): TripDraft {
  if (findTripPlaceFor(draft, place)) return draft;

  const now = toIsoTimestamp(options.now ?? new Date());
  const lastListNo = draft.trip_places.reduce((max, tp) => Math.max(max, tp.list_no), 0);
  const tripPlace: TripPlace = {
    id: createUuid(),
    trip_id: draft.trip.id,
    place_id: place.id,
    list_no: lastListNo + 1,
    is_pinned: false,
    added_at: now,
  };

  return {
    ...draft,
    trip: { ...draft.trip, updated_at: now },
    // 다른 담은 장소가 이미 같은 장소 정보를 쓰고 있으면 places에 다시 넣지 않는다.
    places: draft.places.some((p) => p.id === place.id) ? draft.places : [...draft.places, place],
    trip_places: [...draft.trip_places, tripPlace],
  };
}

/** 여러 장소를 순서대로 담는다. 새로 담긴 장소가 없으면 같은 초안을 그대로 돌려준다. */
export function addPlaces(draft: TripDraft, places: readonly Place[], options: PlaceEditOptions = {}): TripDraft {
  return places.reduce((next, place) => addPlace(next, place, options), draft);
}

/**
 * 담은 장소를 삭제한다. 연결 행과 그 장소의 일정 항목을 함께 제거하고,
 * 목록 번호와 마커 번호가 계속 일치하도록 남은 장소의 list_no를 1부터 다시 매긴다.
 * 더 이상 쓰지 않는 장소 정보는 이 초안에서만 뺀다(다른 여행의 연결과 장소 원본은 저장소에 남는다).
 * 없는 trip_places.id면 같은 초안을 그대로 돌려준다.
 */
export function removePlace(draft: TripDraft, tripPlaceId: Uuid, options: PlaceEditOptions = {}): TripDraft {
  const removed = draft.trip_places.find((tp) => tp.id === tripPlaceId);
  if (!removed) return draft;

  const trip_places = draft.trip_places
    .filter((tp) => tp.id !== tripPlaceId)
    .sort((a, b) => a.list_no - b.list_no)
    .map((tp, i) => (tp.list_no === i + 1 ? tp : { ...tp, list_no: i + 1 }));
  const usedPlaceIds = new Set(trip_places.map((tp) => tp.place_id));

  return {
    ...draft,
    trip: { ...draft.trip, updated_at: toIsoTimestamp(options.now ?? new Date()) },
    places: draft.places.filter((p) => usedPlaceIds.has(p.id)),
    trip_places,
    itinerary_items: draft.itinerary_items.filter((item) => item.trip_place_id !== tripPlaceId),
  };
}

/**
 * 담은 장소의 핀을 켜거나 끈다 (F-04). 목록 번호·장소 정보·현재 일정 항목은 그대로 두고 is_pinned만 바꾼다.
 * 바뀐 핀 상태는 다음 동선 생성·재구성(generateItinerary) 입력으로 쓰인다.
 * 없는 trip_places.id이거나 이미 같은 상태면 같은 초안을 그대로 돌려준다.
 */
export function setPlacePinned(
  draft: TripDraft,
  tripPlaceId: Uuid,
  pinned: boolean,
  options: PlaceEditOptions = {},
): TripDraft {
  const target = draft.trip_places.find((tp) => tp.id === tripPlaceId);
  if (!target || target.is_pinned === pinned) return draft;

  return {
    ...draft,
    trip: { ...draft.trip, updated_at: toIsoTimestamp(options.now ?? new Date()) },
    trip_places: draft.trip_places.map((tp) => (tp.id === tripPlaceId ? { ...tp, is_pinned: pinned } : tp)),
  };
}

/** 입력 초안의 핀 장소 중 결과 일정(itinerary_items)에 배치되지 않은 장소. list_no 순 */
export function findMissingPinnedPlaces(input: TripDraft, output: TripDraft): TripPlace[] {
  const scheduled = new Set(output.itinerary_items.map((item) => item.trip_place_id));
  return input.trip_places
    .filter((tp) => tp.is_pinned && !scheduled.has(tp.id))
    .sort((a, b) => a.list_no - b.list_no);
}

/**
 * 동선 생성 결과가 호출 시점의 핀 장소를 모두 포함하는지 확인한다 (F-04).
 * 하나라도 빠졌으면 성공 결과를 NO_FEASIBLE_ROUTE 실패로 바꿔, 화면이 이전 초안과 편집 입력을 유지하게 한다.
 * 핀 장소의 날짜·순서·시각은 재배치될 수 있으므로 포함 여부만 본다.
 */
export function ensurePinnedPlacesIncluded(input: TripDraft, result: ScheduleResult): ScheduleResult {
  if (!result.ok) return result;
  const missing = findMissingPinnedPlaces(input, result.draft);
  if (missing.length === 0) return result;
  return {
    ok: false,
    code: "NO_FEASIBLE_ROUTE",
    message: `핀 장소 ${missing.length}곳을 일정에 넣지 못했어요. 핀이나 장소를 줄인 뒤 다시 시도해 주세요.`,
  };
}
