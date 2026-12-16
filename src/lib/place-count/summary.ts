/**
 * F-06 장소 수 판단에 보낼 요약 (브라우저·서버 공용, 순수 함수).
 *
 * 동선 계산이 끝난 초안에서 판단에 필요한 숫자만 뽑는다.
 * - 보내지 않는 값: 사용자 ID, 여행 ID, 여행지 이름, 장소 이름·주소·좌표, 날짜, 저장 시각
 * - 보내는 값: 여행 일수, 하루 활동 가능 분, 담은·핀·배치·미배치 장소 수, 분류별 개수,
 *   날짜별 방문 수·체류·이동·대기·여유 분, 미배치 장소별 분류·운영시간 제약 여부
 *
 * 운영시간을 모르는 장소는 "unknown"으로 두고 지어내지 않는다.
 */
import { MIN_STAY_MINUTES, defaultStayMinutes } from "@/lib/itinerary/plan-itinerary";
import { toMinutes, weekdayOfDay } from "@/lib/rebuild/schedule-rules";
import { getDayCount } from "@/lib/trip";
import type { Place, Trip, TripDraft } from "@/types";
import {
  MAX_CATEGORY_LENGTH,
  SUMMARY_VERSION,
  type HoursConstraint,
  type PlaceCountDaySummary,
  type PlaceCountSummary,
  type UnscheduledPlaceSummary,
} from "./types";

const LONG_STAY_MINUTES = 120;

export function cleanCategory(category: string): string {
  // 줄바꿈·제어 문자를 지우고 길이를 줄인다. 분류는 지도 제공자 문자열이라 판단용 데이터로만 쓴다.
  const cleaned = category.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "기타").slice(0, MAX_CATEGORY_LENGTH);
}

/**
 * 여행 기간 중 하루 범위 안에서 알려진 운영시간으로 최소 체류(MIN_STAY_MINUTES)라도 할 수 있는 날이 있는지.
 * 운영시간 정보가 없는 장소·요일은 막지 않는다(영업 확인으로도, 휴무로도 보지 않는다).
 */
function hoursConstraintOf(trip: Trip, place: Place, dayCount: number): HoursConstraint {
  if (!place.opening_hours) return "none";
  const dayStart = toMinutes(trip.day_start_time);
  const dayEnd = toMinutes(trip.day_end_time);
  for (let dayNo = 1; dayNo <= dayCount; dayNo++) {
    const ranges = place.opening_hours[weekdayOfDay(trip, dayNo)];
    if (ranges === undefined) return "none";
    const fits = ranges.some((r) => {
      const open = Math.max(dayStart, toMinutes(r.opens_at));
      const close = Math.min(dayEnd, toMinutes(r.closes_at));
      return close - open >= MIN_STAY_MINUTES;
    });
    if (fits) return "none";
  }
  return "limited";
}

export function buildPlaceCountSummary(draft: TripDraft): PlaceCountSummary {
  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);
  const window = toMinutes(trip.day_end_time) - toMinutes(trip.day_start_time);
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  const listed = draft.trip_places.flatMap((tp) => {
    const place = placeById.get(tp.place_id);
    return place ? [{ tripPlace: tp, place }] : [];
  });
  const listedIds = new Set(listed.map(({ tripPlace }) => tripPlace.id));
  const items = draft.itinerary_items.filter((item) => listedIds.has(item.trip_place_id));
  const scheduledIds = new Set(items.map((item) => item.trip_place_id));

  const categoryCounts = new Map<string, number>();
  for (const { place } of listed) {
    const category = cleanCategory(place.category);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }
  const categories = [...categoryCounts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const days: PlaceCountDaySummary[] = [];
  for (let dayNo = 1; dayNo <= dayCount; dayNo++) {
    const dayItems = items.filter((item) => item.day_no === dayNo).sort((a, b) => a.seq - b.seq);
    const stay = dayItems.reduce((sum, item) => sum + item.stay_minutes, 0);
    const travel = dayItems.reduce((sum, item) => sum + (item.travel_minutes ?? 0), 0);
    let wait = 0;
    if (dayItems.length > 0) {
      const first = toMinutes(dayItems[0].arrive_time);
      const last = dayItems[dayItems.length - 1];
      const span = toMinutes(last.arrive_time) + last.stay_minutes - first;
      wait = Math.max(0, span - stay - travel);
    }
    days.push({
      day_no: dayNo,
      visits: dayItems.length,
      stay_minutes: stay,
      travel_minutes: travel,
      wait_minutes: wait,
      free_minutes: Math.max(0, window - stay - travel - wait),
    });
  }

  const unscheduled: UnscheduledPlaceSummary[] = listed
    .filter(({ tripPlace }) => !scheduledIds.has(tripPlace.id))
    .sort((a, b) => a.tripPlace.list_no - b.tripPlace.list_no)
    .map(({ tripPlace, place }) => ({
      category: cleanCategory(place.category),
      pinned: tripPlace.is_pinned,
      expected_stay_minutes: defaultStayMinutes(place.category),
      hours_info: place.opening_hours ? "known" : "unknown",
      hours_constraint: hoursConstraintOf(trip, place, dayCount),
    }));

  return {
    version: SUMMARY_VERSION,
    day_count: dayCount,
    day_window_minutes: window,
    listed_count: listed.length,
    pinned_count: listed.filter(({ tripPlace }) => tripPlace.is_pinned).length,
    scheduled_count: scheduledIds.size,
    unscheduled_count: unscheduled.length,
    unscheduled_hours_limited_count: unscheduled.filter((u) => u.hours_constraint === "limited").length,
    long_stay_count: items.filter((item) => item.stay_minutes >= LONG_STAY_MINUTES).length,
    hours_unknown_count: listed.filter(({ place }) => !place.opening_hours).length,
    categories,
    days,
    unscheduled,
  };
}
