/**
 * 자동 생성·재구성 결과가 지켜야 하는 시간 규칙 (docs/contracts.md "자동 생성과 수동 편집").
 * - 방문과 체류는 하루 범위(day_start_time~day_end_time) 안에서 끝난다.
 * - 알려진 운영시간 안에서 머문다. 알려진 휴무일([])에는 배치하지 않는다.
 * - 운영시간 정보가 없는 요일(키 생략)이나 장소(null)는 배치를 막지 않는다.
 */
import { getDateForDay } from "@/lib/trip";
import type { LocalTime, Place, Trip, Weekday } from "@/types";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function toMinutes(time: LocalTime): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** n일차의 요일 키 */
export function weekdayOfDay(trip: Trip, dayNo: number): Weekday {
  const [y, m, d] = getDateForDay(trip.start_date, dayNo).split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** [arrive, leave] 체류가 그 요일의 알려진 운영시간과 맞는지. 정보가 없으면 true */
export function fitsOpeningHours(place: Place, weekday: Weekday, arrive: number, leave: number): boolean {
  const ranges = place.opening_hours?.[weekday];
  if (ranges === undefined) return true;
  return ranges.some((r) => toMinutes(r.opens_at) <= arrive && leave <= toMinutes(r.closes_at));
}

/** 하루 범위와 운영시간을 모두 지키는지 */
export function fitsVisitWindow(trip: Trip, place: Place, dayNo: number, arrive: number, stay: number): boolean {
  const leave = arrive + stay;
  return (
    toMinutes(trip.day_start_time) <= arrive &&
    leave <= toMinutes(trip.day_end_time) &&
    fitsOpeningHours(place, weekdayOfDay(trip, dayNo), arrive, leave)
  );
}
