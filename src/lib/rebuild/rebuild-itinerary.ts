/**
 * F-14 동선 다시 짜기 (S4 → S6). docs/contracts.md의 rebuildItinerary(draft).
 *
 * S4에서 편집한 초안의 장소 목록과 핀 상태를 그대로 F-05 generateItinerary에 넘기고,
 * 결과가 현재 핀 장소를 모두 포함하는지 확인한 뒤 ScheduleResult로 돌려준다.
 */
import { fillOpeningHours } from "@/lib/places/fill-opening-hours";
import { DAY_WINDOWS } from "@/lib/day-hours";
import { getDayCount } from "@/lib/trip";
import type { ScheduleErrorCode, ScheduleResult, TripDraft } from "@/types";
import { generateWithKnownHours, type GenerateItinerary } from "./generate-itinerary";
import { fitsVisitWindow, toMinutes } from "./schedule-rules";

const RETRY_HINT = "다시 시도하거나 장소를 편집해 주세요.";

/**
 * 성공 결과가 재구성 조건을 지키는지 확인한다. 문제가 없으면 null.
 * 실제 F-05 결과에 대한 마지막 방어선이므로, 기준값(여행 기간·첫날과 마지막 날 시각·운영시간)은
 * 계산 쪽이 돌려준 값이 아니라 호출 시점의 입력 초안에서 읽는다.
 *
 * - 같은 여행이고, 여행 기간·첫날과 마지막 날 시각·담은 목록·핀 상태가 호출 시점과 같다. 하루 범위는 DAY_WINDOWS 중 하나다.
 * - 일정 항목은 같은 여행의 담은 장소만 가리키고, 한 장소는 한 번만 배치된다.
 * - day_no는 1~여행 일수, 그날 seq는 1부터 겹치지 않게 이어진다. 체류 분은 양의 정수다.
 * - 그날 첫 항목은 구간이 없고(전날 구간이 이어지지 않음), 이후 항목은 구간이 있다.
 * - 다음 도착은 앞 방문 종료 + 이동 분 이후다.
 * - 현재 핀 장소가 모두 일정에 있다. (날짜·순서·시각은 재배치될 수 있다.)
 * - 각 방문·체류가 그날의 하루 범위와 알려진 운영시간 안에 있다.
 */
export function findRebuildProblem(input: TripDraft, output: TripDraft): string | null {
  const { trip } = input;
  if (output.trip.id !== trip.id) return "다른 여행의 결과가 돌아왔어요.";
  const sameTripFrame =
    output.trip.start_date === trip.start_date &&
    output.trip.end_date === trip.end_date &&
    (output.trip.first_day_start_time ?? null) === (trip.first_day_start_time ?? null) &&
    (output.trip.last_day_end_time ?? null) === (trip.last_day_end_time ?? null) &&
    // 하루 범위는 계산이 정하지만, 정해 둔 범위 가운데 하나여야 한다.
    [trip, ...DAY_WINDOWS].some(
      (w) => w.day_start_time === output.trip.day_start_time && w.day_end_time === output.trip.day_end_time,
    );
  if (!sameTripFrame) return "여행 기간이나 하루 시간이 바뀐 결과가 돌아왔어요.";

  const pinnedById = new Map(input.trip_places.map((tp) => [tp.id, tp.is_pinned]));
  const sameList =
    output.trip_places.length === input.trip_places.length &&
    output.trip_places.every((tp) => pinnedById.get(tp.id) === tp.is_pinned);
  if (!sameList) return "담은 장소나 핀 상태가 바뀐 결과가 돌아왔어요.";

  const items = output.itinerary_items;
  if (items.some((item) => item.trip_id !== trip.id || !pinnedById.has(item.trip_place_id))) {
    return "담지 않은 장소가 일정에 들어 있어요.";
  }
  if (new Set(items.map((item) => item.trip_place_id)).size !== items.length) {
    return "같은 장소가 일정에 두 번 들어 있어요.";
  }

  const dayCount = getDayCount(trip.start_date, trip.end_date);
  if (items.some((item) => !Number.isInteger(item.day_no) || item.day_no < 1 || item.day_no > dayCount)) {
    return "여행 기간 밖의 날짜에 배치된 방문이 있어요.";
  }
  if (items.some((item) => !Number.isInteger(item.stay_minutes) || item.stay_minutes <= 0)) {
    return "체류 시간이 올바르지 않은 방문이 있어요.";
  }

  const missingPins = input.trip_places.filter((tp) => tp.is_pinned && !items.some((i) => i.trip_place_id === tp.id));
  if (missingPins.length > 0) return `핀 장소 ${missingPins.length}곳을 일정에 넣지 못했어요.`;

  for (let dayNo = 1; dayNo <= dayCount; dayNo++) {
    const dayItems = items.filter((item) => item.day_no === dayNo).sort((a, b) => a.seq - b.seq);
    if (dayItems.some((item, i) => item.seq !== i + 1)) return `${dayNo}일차 방문 순서가 겹치거나 비어 있어요.`;

    for (const [i, item] of dayItems.entries()) {
      if (i === 0) {
        if (item.travel_mode !== null || item.travel_minutes !== null) {
          return `${dayNo}일차 첫 방문에 이전 구간이 이어져 있어요.`;
        }
        continue;
      }
      if (item.travel_mode === null || item.travel_minutes === null || item.travel_minutes < 0) {
        return `${dayNo}일차 ${item.seq}번째 방문의 이동 구간이 비어 있어요.`;
      }
      const prev = dayItems[i - 1];
      const earliest = toMinutes(prev.arrive_time) + prev.stay_minutes + item.travel_minutes;
      if (toMinutes(item.arrive_time) < earliest) {
        return `${dayNo}일차 ${item.seq}번째 방문이 앞 방문 종료와 이동 시간보다 일찍 시작해요.`;
      }
    }
  }

  const placeIdByTripPlaceId = new Map(input.trip_places.map((tp) => [tp.id, tp.place_id]));
  const placeById = new Map(input.places.map((p) => [p.id, p]));
  const window = { ...trip, day_start_time: output.trip.day_start_time, day_end_time: output.trip.day_end_time };
  const outOfWindow = items.filter((item) => {
    const place = placeById.get(placeIdByTripPlaceId.get(item.trip_place_id) ?? "");
    return !place || !fitsVisitWindow(window, place, item.day_no, toMinutes(item.arrive_time), item.stay_minutes);
  });
  if (outOfWindow.length > 0) return `하루 시간이나 운영시간을 벗어난 방문이 ${outOfWindow.length}곳 있어요.`;

  return null;
}

/** 연동 규격의 rebuildItinerary(draft). S4의 '동선 다시 짜기'가 호출한다. */
export async function rebuildItinerary(draft: TripDraft): Promise<ScheduleResult> {
  // 계산과 결과 검사가 같은 운영시간을 보도록 먼저 채운다.
  return rebuildItineraryWith(await fillOpeningHours(draft), generateWithKnownHours);
}

/**
 * 계산 함수를 바꿔 끼울 수 있는 rebuildItinerary. 실패 흐름 테스트용이며,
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
