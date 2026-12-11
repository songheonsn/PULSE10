/**
 * F-14 동선 다시 짜기 (S4 → S6). docs/contracts.md의 rebuildItinerary(draft).
 *
 * S4에서 편집한 초안의 장소 목록과 핀 상태를 그대로 F-05 generateItinerary에 넘기고,
 * 결과가 현재 핀 장소를 모두 포함하는지 확인한 뒤 ScheduleResult로 돌려준다.
 */
import type { ScheduleErrorCode, ScheduleResult, TripDraft } from "@/types";
import { generateItinerary, type GenerateItinerary } from "./generate-itinerary";
import { fitsVisitWindow, toMinutes } from "./schedule-rules";

const RETRY_HINT = "다시 시도하거나 장소를 편집해 주세요.";

/**
 * 성공 결과가 재구성 조건을 지키는지 확인한다. 문제가 없으면 null.
 * - 같은 여행이고, 담은 목록·핀 상태가 호출 시점과 같다.
 * - 현재 핀 장소가 모두 일정에 있다. (날짜·순서·시각은 재배치될 수 있다.)
 * - 일정 항목은 담은 장소만 가리킨다.
 * - 각 방문·체류가 하루 범위(11:00~17:00)와 알려진 운영시간 안에 있다.
 */
export function findRebuildProblem(input: TripDraft, output: TripDraft): string | null {
  if (output.trip.id !== input.trip.id) return "다른 여행의 결과가 돌아왔어요.";

  const pinnedById = new Map(input.trip_places.map((tp) => [tp.id, tp.is_pinned]));
  const sameList =
    output.trip_places.length === input.trip_places.length &&
    output.trip_places.every((tp) => pinnedById.get(tp.id) === tp.is_pinned);
  if (!sameList) return "담은 장소나 핀 상태가 바뀐 결과가 돌아왔어요.";

  if (output.itinerary_items.some((item) => !pinnedById.has(item.trip_place_id))) {
    return "담지 않은 장소가 일정에 들어 있어요.";
  }

  const scheduled = new Set(output.itinerary_items.map((item) => item.trip_place_id));
  const missingPins = input.trip_places.filter((tp) => tp.is_pinned && !scheduled.has(tp.id));
  if (missingPins.length > 0) return `핀 장소 ${missingPins.length}곳을 일정에 넣지 못했어요.`;

  const placeIdByTripPlaceId = new Map(input.trip_places.map((tp) => [tp.id, tp.place_id]));
  const placeById = new Map(output.places.map((p) => [p.id, p]));
  const outOfWindow = output.itinerary_items.filter((item) => {
    const place = placeById.get(placeIdByTripPlaceId.get(item.trip_place_id) ?? "");
    return !place || !fitsVisitWindow(output.trip, place, item.day_no, toMinutes(item.arrive_time), item.stay_minutes);
  });
  if (outOfWindow.length > 0) return `하루 시간이나 운영시간을 벗어난 방문이 ${outOfWindow.length}곳 있어요.`;

  return null;
}

/** 연동 규격의 rebuildItinerary(draft). S4의 '동선 다시 짜기'가 호출한다. */
export function rebuildItinerary(draft: TripDraft): Promise<ScheduleResult> {
  return rebuildItineraryWith(draft, generateItinerary);
}

/**
 * 계산 함수를 바꿔 끼울 수 있는 rebuildItinerary. 실패 흐름 확인용(/dev/rebuild)이며,
 * 화면 연동에서는 위의 rebuildItinerary(draft)를 쓴다.
 */
export async function rebuildItineraryWith(draft: TripDraft, generate: GenerateItinerary): Promise<ScheduleResult> {
  // 호출 시점의 장소 목록·핀 상태를 고정한다. 계산 쪽이 입력을 바꿔도 S4의 편집 입력은 영향받지 않는다.
  const input = structuredClone(draft);

  let result: ScheduleResult;
  try {
    result = await generate(structuredClone(input));
  } catch {
    return { ok: false, code: "ROUTING_UNAVAILABLE", message: `이동 정보를 불러오지 못했어요. ${RETRY_HINT}` };
  }
  if (!result.ok) return result;

  const problem = findRebuildProblem(input, result.draft);
  if (problem) return { ok: false, code: "NO_FEASIBLE_ROUTE", message: `${problem} ${RETRY_HINT}` };

  return result;
}

/**
 * S4 → S6 화면 상태. 마지막 유효한 일정과 S4 편집 입력을 따로 보관한다.
 * 실패해도 lastValidDraft를 새 장소 목록의 계산 결과처럼 보여주거나 저장하지 않는다.
 */
export interface RebuildState {
  /** 마지막 유효한 일정 (S3에서 넘어온 일정 또는 직전 재구성 성공 결과). 저장 대상 */
  lastValidDraft: TripDraft;
  /** S4에서 편집 중인 입력 (장소 목록·핀) */
  editingDraft: TripDraft;
  /** 재구성 호출 중. 중복 호출을 막는다. */
  pending: boolean;
  /** 마지막 재구성 실패 */
  error: { code: ScheduleErrorCode; message: string } | null;
}

export function createRebuildState(validDraft: TripDraft): RebuildState {
  return { lastValidDraft: validDraft, editingDraft: validDraft, pending: false, error: null };
}

export function startRebuild(state: RebuildState): RebuildState {
  return { ...state, pending: true, error: null };
}

/** 성공하면 결과를 새 유효 일정이자 다음 편집의 출발점으로 삼는다. 실패하면 두 초안을 그대로 둔다. */
export function applyRebuildResult(state: RebuildState, result: ScheduleResult): RebuildState {
  if (result.ok) {
    return { lastValidDraft: result.draft, editingDraft: result.draft, pending: false, error: null };
  }
  return { ...state, pending: false, error: { code: result.code, message: result.message } };
}
