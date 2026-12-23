/**
 * F-13 수동 수정 재계산 (S5). docs/contracts.md의 applyManualEdit(draft, edit).
 *
 * - 순서 수정(move): 같은 날 안이나 다른 날로 옮긴다. 영향받은 날짜마다 seq를 다시 매기고,
 *   바뀐 위치부터 그날 끝까지 앞뒤 이동 구간과 도착 시각을 다시 계산한다.
 * - 시각 수정(time): 그 항목의 시각을 지정한 값으로 유지하고 뒤 항목을 다시 계산한다.
 * - 바뀐 위치보다 앞의 항목은 순서·구간이 그대로이므로 시각도 그대로 둔다.
 * - 다시 계산한 항목은 recalculated = true. 다른 날짜와 last_routed_at은 바꾸지 않는다.
 * - 지정 시각이 앞 방문 종료 + 이동시간보다 이르거나, 하루 범위·운영시간을 벗어나면 INVALID_EDIT.
 *   옮긴 결과 그날 방문을 하루 범위·운영시간 안에 넣을 수 없어도 INVALID_EDIT.
 * - 이동 구간 조회가 실패하면 ROUTING_UNAVAILABLE.
 * 실패하면 입력 초안을 바꾸지 않으므로 S5는 이전 초안을 그대로 보여주면 된다.
 * 수동 결과는 자동 재구성(generateItinerary)에 다시 넣지 않는다.
 */
import { addMinutes, getDateForDay, getDayCount } from "@/lib/trip";
import { getDayWindow } from "@/lib/day-hours";
import { dayWindowMinutes, earliestFittingArrive, fitsVisitWindow, toMinutes } from "@/lib/rebuild/schedule-rules";
import type { ItineraryItem, ManualEdit, Place, ScheduleResult, TravelLeg, TripDraft, Uuid } from "@/types";
import { getTravelLeg, type GetTravelLeg } from "./get-travel-leg";
import { createLegSession, TravelLegError } from "@/lib/routing/travel-leg";
import { routingUnavailableMessage } from "@/lib/itinerary/auto-itinerary";

const EDIT_HINT = "다른 순서나 시각으로 다시 수정해 주세요.";
const TRAVEL_MODES = ["walk", "subway", "bus", "car"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 그날 다시 계산할 범위. order는 수정 후 방문 순서, from부터 끝까지 다시 계산한다. */
interface DayPlan {
  day_no: number;
  order: ItineraryItem[];
  from: number;
  /** 시각 수정: from 위치 항목의 지정 도착 시각(분) */
  fixedArrive?: number;
}

class EditError extends Error {
  readonly code: "INVALID_EDIT" | "ROUTING_UNAVAILABLE";

  constructor(code: EditError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

const invalid = (reason: string) => new EditError("INVALID_EDIT", `${reason} ${EDIT_HINT}`);

/** 연동 규격의 applyManualEdit(draft, edit). S5가 호출한다. */
export function applyManualEdit(draft: TripDraft, edit: ManualEdit): Promise<ScheduleResult> {
  return applyManualEditWith(draft, edit, getTravelLeg);
}

/** 이동 구간 함수를 바꿔 끼울 수 있는 applyManualEdit. 실패 흐름 확인용이며, 화면에서는 위 함수를 쓴다. */
export async function applyManualEditWith(
  draft: TripDraft,
  edit: ManualEdit,
  travelLeg: GetTravelLeg,
): Promise<ScheduleResult> {
  // S5의 화면 상태를 건드리지 않도록 복사본에서 계산한다.
  const input = structuredClone(draft);
  try {
    const plans = planEdit(input, edit);
    if (plans.length === 0) return { ok: true, draft: input };

    // 이번 수정 한 번에서만 쓰는 조회 세션: 출발지·도착지·출발 시각이 같은 구간은 한 번만 조회한다.
    // 날짜는 차례로 계산하므로 조회가 실패하면 뒤 날짜의 조회는 시작하지 않는다.
    const legs = createLegSession(travelLeg).leg;
    const recalculated = new Map<number, ItineraryItem[]>();
    for (const plan of plans) recalculated.set(plan.day_no, await recalcDay(input, plan, legs));

    const now = new Date().toISOString();
    return {
      ok: true,
      draft: {
        ...input,
        trip: { ...input.trip, updated_at: now },
        itinerary_items: [
          ...input.itinerary_items.filter((item) => !recalculated.has(item.day_no)),
          ...[...recalculated.values()].flat(),
        ],
      },
    };
  } catch (error) {
    if (error instanceof EditError) return { ok: false, code: error.code, message: error.message };
    throw error;
  }
}

function dayItems(draft: TripDraft, dayNo: number): ItineraryItem[] {
  return draft.itinerary_items.filter((item) => item.day_no === dayNo).sort((a, b) => a.seq - b.seq);
}

/** 수정 입력을 검증하고 영향받은 날짜별 새 순서를 만든다. 바뀌는 것이 없으면 빈 배열. */
function planEdit(draft: TripDraft, edit: ManualEdit): DayPlan[] {
  const target = draft.itinerary_items.find((item) => item.trip_place_id === edit.trip_place_id);
  if (!target) throw invalid("일정에 없는 장소예요.");
  const source = dayItems(draft, target.day_no);
  const sourceIndex = source.indexOf(target);

  if (edit.kind === "time") {
    if (!HHMM.test(edit.arrive_time)) throw invalid("방문 시각은 HH:MM 형식이어야 해요.");
    return [{ day_no: target.day_no, order: source, from: sourceIndex, fixedArrive: toMinutes(edit.arrive_time) }];
  }

  const dayCount = getDayCount(draft.trip.start_date, draft.trip.end_date);
  if (!Number.isInteger(edit.to_day_no) || edit.to_day_no < 1 || edit.to_day_no > dayCount) {
    throw invalid("여행 기간 밖의 날짜로는 옮길 수 없어요.");
  }
  const rest = source.filter((item) => item !== target);
  const toIndex = edit.to_seq - 1;

  if (edit.to_day_no === target.day_no) {
    if (!Number.isInteger(edit.to_seq) || toIndex < 0 || toIndex > rest.length) throw invalid("옮길 위치가 올바르지 않아요.");
    if (toIndex === sourceIndex) return [];
    rest.splice(toIndex, 0, target);
    return [{ day_no: target.day_no, order: rest, from: Math.min(sourceIndex, toIndex) }];
  }

  const destination = dayItems(draft, edit.to_day_no);
  if (!Number.isInteger(edit.to_seq) || toIndex < 0 || toIndex > destination.length) {
    throw invalid("옮길 위치가 올바르지 않아요.");
  }
  destination.splice(toIndex, 0, target);
  return [
    { day_no: target.day_no, order: rest, from: sourceIndex },
    { day_no: edit.to_day_no, order: destination, from: toIndex },
  ];
}

/** plan.from부터 그날 끝까지 구간·도착 시각을 다시 계산한 그날의 일정 항목 */
async function recalcDay(draft: TripDraft, plan: DayPlan, travelLeg: GetTravelLeg): Promise<ItineraryItem[]> {
  const { trip } = draft;
  const date = getDateForDay(trip.start_date, plan.day_no);
  const placeOf = placeLookup(draft);
  const result: ItineraryItem[] = [];

  for (const [i, original] of plan.order.entries()) {
    const item: ItineraryItem = { ...original, day_no: plan.day_no, seq: i + 1 };
    if (i < plan.from) {
      result.push(item);
      continue;
    }

    const place = placeOf(item.trip_place_id);
    const prev = result[i - 1];
    const prevLeave = prev ? toMinutes(prev.arrive_time) + prev.stay_minutes : null;
    const leg =
      prev && prevLeave !== null
        ? await fetchLeg(travelLeg, placeOf(prev.trip_place_id), place, `${date}T${addMinutes("00:00", prevLeave)}`)
        : null;
    const earliest = prevLeave === null ? dayWindowMinutes(trip, plan.day_no).start : prevLeave + leg!.travel_minutes;

    let arrive: number;
    if (plan.fixedArrive !== undefined && i === plan.from) {
      arrive = plan.fixedArrive;
      if (arrive < earliest) {
        const reason = prev ? "앞 방문 종료와 이동 시간보다" : "하루 시작 시각보다";
        throw invalid(`${place.name} 방문 시각이 ${reason} 이르러요. ${addMinutes("00:00", earliest)} 이후로 정해 주세요.`);
      }
      if (!fitsVisitWindow(trip, place, plan.day_no, arrive, item.stay_minutes)) {
        const window = getDayWindow(trip, plan.day_no);
        throw invalid(`${place.name} 방문이 ${plan.day_no}일차 하루 시간(${window.start}~${window.end})이나 운영시간을 벗어나요.`);
      }
    } else {
      const fit = earliestFittingArrive(trip, place, plan.day_no, earliest, item.stay_minutes);
      if (fit === null) {
        throw invalid(`${plan.day_no}일차 ${place.name} 방문을 하루 시간과 운영시간 안에 넣을 수 없어요.`);
      }
      arrive = fit;
    }

    result.push({
      ...item,
      arrive_time: addMinutes("00:00", arrive),
      travel_mode: leg?.travel_mode ?? null,
      travel_minutes: leg?.travel_minutes ?? null,
      recalculated: true,
    });
  }
  return result;
}

function placeLookup(draft: TripDraft): (tripPlaceId: Uuid) => Place {
  const placeIdByTripPlaceId = new Map(draft.trip_places.map((tp) => [tp.id, tp.place_id]));
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  return (tripPlaceId) => {
    const place = placeById.get(placeIdByTripPlaceId.get(tripPlaceId) ?? "");
    if (!place) throw invalid("담은 목록에 없는 장소가 일정에 있어요.");
    return place;
  };
}

async function fetchLeg(travelLeg: GetTravelLeg, from: Place, to: Place, departure: string): Promise<TravelLeg> {
  let leg: TravelLeg;
  try {
    leg = await travelLeg({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }, departure);
  } catch (error) {
    // F-05와 같은 실패 종류별 안내를 쓴다(서버 원문·키 이름은 화면에 쓰지 않는다). 수정 전 일정은 그대로다.
    const message =
      error instanceof TravelLegError ? routingUnavailableMessage(error) : "이동 정보를 불러오지 못했어요. 다시 시도해 주세요.";
    throw new EditError("ROUTING_UNAVAILABLE", message);
  }
  const valid =
    TRAVEL_MODES.includes(leg?.travel_mode) && Number.isInteger(leg.travel_minutes) && leg.travel_minutes >= 0;
  if (!valid) throw new EditError("ROUTING_UNAVAILABLE", "이동 정보가 올바르지 않아요. 다시 시도해 주세요.");
  return { travel_mode: leg.travel_mode, travel_minutes: leg.travel_minutes };
}
