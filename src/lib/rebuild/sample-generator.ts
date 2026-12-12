/**
 * [임시] F-05 generateItinerary 대역 — 부산 샘플 개발용.
 *
 * F-01~F-06의 실제 generateItinerary가 머지되기 전까지 F-14 흐름(S4 → S6)을 확인하기 위한 계산이다.
 * 실제 이동시간 조회·AI 장소 수 판단은 하지 않는다. 반환 형태는 연동 규격(ScheduleResult)을 따른다.
 *
 * - 담은 장소만 사용한다. 핀 장소를 먼저, 그다음 list_no 순으로 날짜에 고르게 배치한다.
 * - 하루 범위(day_start_time~day_end_time)와 알려진 운영시간 안에서 이동과 체류가 끝나야 한다.
 * - 핀 장소를 하나라도 넣을 수 없으면 NO_FEASIBLE_ROUTE. 핀이 아닌 장소는 빠질 수 있다.
 * - 체류 분은 부산 샘플의 값을 쓰고, 없으면 90분. 구간은 고정값 버스 30분.
 */
import { busanSample } from "@/lib/sample";
import { addMinutes, getDayCount } from "@/lib/trip";
import { DEV_FIXED_LEG } from "@/lib/manual-edit/get-travel-leg";
import type { ItineraryItem, Place, ScheduleResult, Trip, TripDraft, TripPlace } from "@/types";
import { fitsVisitWindow, toMinutes } from "./schedule-rules";

const DEFAULT_STAY_MINUTES = 90;
const FIXED_LEG = DEV_FIXED_LEG;
const SIMULATED_DELAY_MS = 400;

const sampleStayByTripPlaceId = new Map(
  busanSample.generatedDraft.itinerary_items.map((item) => [item.trip_place_id, item.stay_minutes]),
);

interface DayPlan {
  day_no: number;
  /** 그날 마지막 체류가 끝나는 시각(분). 비어 있으면 null */
  endMinutes: number | null;
  stops: { tripPlace: TripPlace; arrive: number; stay: number; first: boolean }[];
}

/** 이 날 끝에 장소를 붙일 수 있으면 도착 시각(분)을 돌려준다. */
function fitAtEnd(trip: Trip, day: DayPlan, place: Place, stay: number): number | null {
  const arrive =
    day.endMinutes === null ? toMinutes(trip.day_start_time) : day.endMinutes + FIXED_LEG.travel_minutes;
  return fitsVisitWindow(trip, place, day.day_no, arrive, stay) ? arrive : null;
}

export async function generateSampleItinerary(draft: TripDraft): Promise<ScheduleResult> {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));

  const { trip } = draft;
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  const dayCount = getDayCount(trip.start_date, trip.end_date);

  if (draft.trip_places.length === 0) {
    return { ok: false, code: "NO_FEASIBLE_ROUTE", message: "담은 장소가 없어 동선을 짤 수 없어요. 장소를 담은 뒤 다시 시도해 주세요." };
  }

  const ordered = [...draft.trip_places].sort(
    (a, b) => Number(b.is_pinned) - Number(a.is_pinned) || a.list_no - b.list_no,
  );
  const days: DayPlan[] = Array.from({ length: dayCount }, (_, i) => ({ day_no: i + 1, endMinutes: null, stops: [] }));

  ordered.forEach((tripPlace, index) => {
    const place = placeById.get(tripPlace.place_id);
    if (!place) return;
    const stay = sampleStayByTripPlaceId.get(tripPlace.id) ?? DEFAULT_STAY_MINUTES;
    // 기본은 날짜를 돌아가며 배치하고, 넘치면 남은 날 중 들어가는 날을 찾는다.
    for (let offset = 0; offset < dayCount; offset++) {
      const day = days[(index + offset) % dayCount];
      const arrive = fitAtEnd(trip, day, place, stay);
      if (arrive === null) continue;
      day.stops.push({ tripPlace, arrive, stay, first: day.endMinutes === null });
      day.endMinutes = arrive + stay;
      return;
    }
  });

  const placed = new Set(days.flatMap((day) => day.stops.map((s) => s.tripPlace.id)));
  const missingPins = draft.trip_places.filter((tp) => tp.is_pinned && !placed.has(tp.id));
  if (missingPins.length > 0) {
    return {
      ok: false,
      code: "NO_FEASIBLE_ROUTE",
      message: `핀 장소 ${missingPins.length}곳을 일정에 넣을 수 없어요. 핀이나 장소를 줄인 뒤 다시 시도해 주세요.`,
    };
  }

  const itinerary_items: ItineraryItem[] = days.flatMap((day) =>
    day.stops.map((stop, i) => ({
      id: crypto.randomUUID(),
      trip_id: trip.id,
      trip_place_id: stop.tripPlace.id,
      day_no: day.day_no,
      seq: i + 1,
      arrive_time: addMinutes("00:00", stop.arrive),
      stay_minutes: stop.stay,
      travel_mode: stop.first ? null : FIXED_LEG.travel_mode,
      travel_minutes: stop.first ? null : FIXED_LEG.travel_minutes,
      recalculated: false,
    })),
  );

  const now = new Date().toISOString();
  return {
    ok: true,
    draft: {
      ...draft,
      // 장소 수 판단(F-06)은 하지 않는다. 이전 배너를 새 결과에 이어 붙이지 않도록 초기값으로 둔다.
      trip: { ...trip, place_count_status: "ok", place_count_message: null, last_routed_at: now, updated_at: now },
      itinerary_items,
    },
  };
}
