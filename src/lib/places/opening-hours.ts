/**
 * 지도 API의 운영시간을 places.opening_hours 형태(docs/schema.md)로 바꾼다.
 * - 알려진 휴무일: 빈 배열 [] / 정보가 없는 요일: 키 생략 / 전체 정보가 없으면 null
 * - 자정을 넘는 범위는 자정에서 나눈다. 그날 자정까지 여는 범위의 끝은 "24:00"이다.
 * 제공자가 주지 않은 운영시간은 만들지 않는다. 형태를 해석할 수 없으면 null(정보 없음)로 둔다.
 */
import type { OpeningHours, OpeningTimeRange, Weekday } from "@/types";

/** Google Places API (New)의 regularOpeningHours 중 쓰는 부분. day는 0=일요일 */
export interface GooglePoint {
  day?: number;
  hour?: number;
  minute?: number;
}
export interface GooglePeriod {
  open?: GooglePoint;
  close?: GooglePoint;
}
export interface GoogleOpeningHours {
  periods?: GooglePeriod[];
}

/** Google day 번호 순서(0=일요일) */
const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY = 24 * 60;
const WEEK = 7 * DAY;

function pointMinutes(point: GooglePoint | undefined): number | null {
  if (!point) return null;
  const { day, hour = 0, minute = 0 } = point;
  if (!Number.isInteger(day) || day! < 0 || day! > 6) return null;
  if (!Number.isInteger(hour) || hour < 0 || hour > 24 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return null;
  }
  return day! * DAY + hour * 60 + minute;
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** 한 요일 안의 [시작, 끝) 분 범위를 정렬하고 겹치거나 이어지는 범위를 합친다. */
function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/**
 * Google regularOpeningHours → OpeningHours.
 * - 필드가 없으면 null (운영시간 정보 없음)
 * - periods가 있으면 그 주의 일정이 모두 나온 것이므로, 여는 시간이 없는 요일은 휴무([])다.
 * - 항상 여는 장소는 close 없이 일요일 00:00 open 하나로 온다 → 매일 00:00~24:00
 * - 그 밖에 close가 빠진 범위처럼 해석할 수 없는 값이 있으면 null로 둔다.
 */
export function fromGoogleOpeningHours(hours: GoogleOpeningHours | null | undefined): OpeningHours | null {
  if (!hours || !Array.isArray(hours.periods)) return null;
  const { periods } = hours;

  const byDay: Array<Array<[number, number]>> = WEEKDAYS.map(() => []);

  for (const period of periods) {
    const start = pointMinutes(period.open);
    if (start === null) return null;
    let end: number;
    if (!period.close) {
      const alwaysOpen = periods.length === 1 && start === 0;
      if (!alwaysOpen) return null;
      end = WEEK;
    } else {
      const close = pointMinutes(period.close);
      if (close === null) return null;
      // 토요일 밤 → 일요일 새벽처럼 주를 넘으면 다음 주로 본다.
      end = close <= start ? close + WEEK : close;
    }

    // 날짜 경계(자정)마다 나눈다.
    for (let dayStart = Math.floor(start / DAY) * DAY; dayStart < end; dayStart += DAY) {
      const from = Math.max(start, dayStart) - dayStart;
      const to = Math.min(end, dayStart + DAY) - dayStart;
      if (to > from) byDay[(dayStart / DAY) % 7].push([from, to]);
    }
  }

  const result: OpeningHours = {};
  WEEKDAYS.forEach((weekday, i) => {
    result[weekday] = mergeRanges(byDay[i]).map(
      ([from, to]): OpeningTimeRange => ({ opens_at: toTime(from), closes_at: toTime(to) }),
    );
  });
  return result;
}
