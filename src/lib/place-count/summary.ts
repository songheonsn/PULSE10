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
import { dayWindowMinutes, toMinutes, weekdayOfDay } from "@/lib/rebuild/schedule-rules";
import { getDayCount } from "@/lib/trip";
import type { Place, Trip, TripDraft } from "@/types";
import {
  MAX_CATEGORIES,
  MAX_CATEGORY_LENGTH,
  MAX_DAY_DETAILS,
  MAX_UNSCHEDULED_DETAILS,
  OTHER_CATEGORY,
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
  return (cleaned || OTHER_CATEGORY).slice(0, MAX_CATEGORY_LENGTH);
}

/**
 * 여행 기간 중 하루 범위 안에서 알려진 운영시간으로 최소 체류(MIN_STAY_MINUTES)라도 할 수 있는 날이 있는지.
 * 운영시간 정보가 없는 장소·요일은 막지 않는다(영업 확인으로도, 휴무로도 보지 않는다).
 */
function hoursConstraintOf(trip: Trip, place: Place, dayCount: number): HoursConstraint {
  if (!place.opening_hours) return "none";
  // 첫날·마지막 날은 시간이 다를 수 있으므로 앞의 8일과 마지막 날을 본다(그 사이는 요일이 반복된다).
  const dayNos = new Set([...Array.from({ length: Math.min(dayCount, 8) }, (_, i) => i + 1), dayCount]);
  for (const dayNo of dayNos) {
    const { start: dayStart, end: dayEnd } = dayWindowMinutes(trip, dayNo);
    if (dayEnd - dayStart < MIN_STAY_MINUTES) continue;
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

/** 분류 종류가 상한을 넘으면 많은 순으로 (상한 - 1)개를 남기고 나머지를 "기타"로 묶는다. */
function limitCategories(sorted: { category: string; count: number }[]): { category: string; count: number }[] {
  if (sorted.length <= MAX_CATEGORIES) return sorted;
  const kept = sorted.filter((c) => c.category !== OTHER_CATEGORY).slice(0, MAX_CATEGORIES - 1);
  const keptNames = new Set(kept.map((c) => c.category));
  const other = sorted.filter((c) => !keptNames.has(c.category)).reduce((sum, c) => sum + c.count, 0);
  return [...kept, { category: OTHER_CATEGORY, count: other }].sort(
    (a, b) => b.count - a.count || a.category.localeCompare(b.category),
  );
}

export function buildPlaceCountSummary(draft: TripDraft): PlaceCountSummary {
  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);
  const windowOf = (dayNo: number) => {
    const { start, end } = dayWindowMinutes(trip, dayNo);
    return Math.max(0, end - start);
  };
  // 서버 검증이 날짜별 분의 상한으로 쓰므로 가장 긴 날의 값을 보낸다.
  const window = Math.max(1, windowOf(1), windowOf(dayCount), dayCount > 2 ? windowOf(2) : 0);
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
  const sortedCategories = [...categoryCounts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  const categories = limitCategories(sortedCategories);

  const itemsByDay = new Map<number, typeof items>();
  for (const item of items) itemsByDay.set(item.day_no, [...(itemsByDay.get(item.day_no) ?? []), item]);
  const days: PlaceCountDaySummary[] = [];
  const totals = { stay_minutes: 0, travel_minutes: 0, wait_minutes: 0, free_minutes: 0, empty_days: 0 };
  for (let dayNo = 1; dayNo <= dayCount; dayNo++) {
    const dayItems = (itemsByDay.get(dayNo) ?? []).sort((a, b) => a.seq - b.seq);
    const stay = dayItems.reduce((sum, item) => sum + item.stay_minutes, 0);
    const travel = dayItems.reduce((sum, item) => sum + (item.travel_minutes ?? 0), 0);
    let wait = 0;
    if (dayItems.length > 0) {
      const first = toMinutes(dayItems[0].arrive_time);
      const last = dayItems[dayItems.length - 1];
      const span = toMinutes(last.arrive_time) + last.stay_minutes - first;
      wait = Math.max(0, span - stay - travel);
    }
    const free = Math.max(0, windowOf(dayNo) - stay - travel - wait);
    totals.stay_minutes += stay;
    totals.travel_minutes += travel;
    totals.wait_minutes += wait;
    totals.free_minutes += free;
    // 도착·출발 때문에 넣을 시간이 없는 날은 빈 날로 세지 않는다.
    if (dayItems.length === 0 && windowOf(dayNo) >= MIN_STAY_MINUTES) totals.empty_days += 1;
    if (dayNo <= MAX_DAY_DETAILS) {
      days.push({
        day_no: dayNo,
        visits: dayItems.length,
        stay_minutes: stay,
        travel_minutes: travel,
        wait_minutes: wait,
        free_minutes: free,
      });
    }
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
    totals,
    categories,
    days,
    unscheduled: unscheduled.slice(0, MAX_UNSCHEDULED_DETAILS),
  };
}
