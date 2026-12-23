/**
 * 하루 일정 시간 (F-01·F-05). 어느 날 몇 시부터 몇 시까지 일정을 넣을 수 있는지는 이 파일의 getDayWindow로만 읽는다.
 * - 하루 범위(trip.day_start_time~day_end_time)는 동선을 만들 때 DAY_WINDOWS에서 자동으로 고른다.
 * - 첫날 시작·마지막 날 종료 시각은 사용자가 S1에서 넣었으면 그 값을 쓴다. 비어 있으면 하루 범위를 따른다.
 *   첫날을 늦게 시작하면 하루 범위의 끝이 먼저 와 버리므로, 시작부터 3시간(최대 22:00)은 쓸 수 있게 그날만 종료를 늦춘다.
 */
import { addMinutes, getDayCount } from "./trip";
import type { LocalTime, Trip } from "@/types";

export interface DayHours {
  day_start_time: LocalTime;
  day_end_time: LocalTime;
}

/** 자동으로 고르는 하루 범위. 앞에서부터 시도하고, 담은 장소가 다 들어가지 않을 때만 다음으로 넓힌다. */
export const DAY_WINDOWS: readonly DayHours[] = [
  { day_start_time: "10:00", day_end_time: "18:00" },
  { day_start_time: "10:00", day_end_time: "19:00" },
  { day_start_time: "09:00", day_end_time: "19:00" },
  { day_start_time: "09:00", day_end_time: "20:00" },
  { day_start_time: "09:00", day_end_time: "21:00" },
];
export const DEFAULT_DAY_HOURS = DAY_WINDOWS[0];
export const WIDEST_DAY_HOURS = DAY_WINDOWS[DAY_WINDOWS.length - 1];

/** 늦게 시작하는 첫날에 보장하는 시간(분)과 그때도 넘기지 않는 종료 시각 */
const LATE_START_MINUTES = 180;
const LATE_START_LIMIT: LocalTime = "22:00";

type TripHours = Pick<
  Trip,
  "start_date" | "end_date" | "day_start_time" | "day_end_time" | "first_day_start_time" | "last_day_end_time"
>;

/** n일차에 일정을 넣을 수 있는 시간. 끝이 시작보다 이르면 그날은 비워 둔다. */
export function getDayWindow(trip: TripHours, dayNo: number): { start: LocalTime; end: LocalTime } {
  const isLast = dayNo === getDayCount(trip.start_date, trip.end_date);
  const firstStart = dayNo === 1 ? trip.first_day_start_time : null;
  return {
    start: firstStart || trip.day_start_time,
    end: (isLast && trip.last_day_end_time) || lateEnd(firstStart, trip.day_end_time),
  };
}

/** 첫날 시작이 늦으면 늦춘 종료 시각, 아니면 하루 범위의 종료 시각. HH:MM은 문자열로 비교해도 순서가 같다. */
function lateEnd(firstStart: LocalTime | null | undefined, dayEnd: LocalTime): LocalTime {
  if (!firstStart || firstStart >= LATE_START_LIMIT) return dayEnd;
  const wanted = addMinutes(firstStart, LATE_START_MINUTES);
  // 21시 이후 시작은 3시간을 더하면 자정을 넘어 이른 시각이 된다.
  const end = wanted < firstStart || wanted > LATE_START_LIMIT ? LATE_START_LIMIT : wanted;
  return end > dayEnd ? end : dayEnd;
}

/** S3·S6 여행 정보에 쓰는 하루 시간 문구. 예: ["하루 10:00–18:00", "첫날 14:00부터", "마지막 날 13:00까지"] */
export function describeDayHours(trip: TripHours): string[] {
  const first = getDayWindow(trip, 1);
  const extended = !(getDayCount(trip.start_date, trip.end_date) === 1 && trip.last_day_end_time) && first.end !== trip.day_end_time;
  return [
    `하루 ${trip.day_start_time}–${trip.day_end_time}`,
    ...(trip.first_day_start_time ? [`첫날 ${trip.first_day_start_time}부터${extended ? ` ${first.end}까지` : ""}`] : []),
    ...(trip.last_day_end_time ? [`마지막 날 ${trip.last_day_end_time}까지`] : []),
  ];
}
