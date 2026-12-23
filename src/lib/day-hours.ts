/**
 * 하루 일정 시간 (F-01·F-05). 어느 날 몇 시부터 몇 시까지 일정을 넣을 수 있는지는 이 파일의 getDayWindow로만 읽는다.
 * - 하루 범위(trip.day_start_time~day_end_time)는 동선을 만들 때 DAY_WINDOWS에서 자동으로 고른다.
 * - 첫날 시작·마지막 날 종료 시각은 사용자가 S1에서 넣었으면 그 값을 쓴다. 비어 있으면 하루 범위를 따른다.
 */
import { getDayCount } from "./trip";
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

type TripHours = Pick<
  Trip,
  "start_date" | "end_date" | "day_start_time" | "day_end_time" | "first_day_start_time" | "last_day_end_time"
>;

/** n일차에 일정을 넣을 수 있는 시간. 끝이 시작보다 이르면 그날은 비워 둔다. */
export function getDayWindow(trip: TripHours, dayNo: number): { start: LocalTime; end: LocalTime } {
  const isLast = dayNo === getDayCount(trip.start_date, trip.end_date);
  return {
    start: (dayNo === 1 && trip.first_day_start_time) || trip.day_start_time,
    end: (isLast && trip.last_day_end_time) || trip.day_end_time,
  };
}

/** S3·S6 여행 정보에 쓰는 하루 시간 문구. 예: ["하루 10:00–18:00", "첫날 14:00부터", "마지막 날 13:00까지"] */
export function describeDayHours(trip: TripHours): string[] {
  return [
    `하루 ${trip.day_start_time}–${trip.day_end_time}`,
    ...(trip.first_day_start_time ? [`첫날 ${trip.first_day_start_time}부터`] : []),
    ...(trip.last_day_end_time ? [`마지막 날 ${trip.last_day_end_time}까지`] : []),
  ];
}
