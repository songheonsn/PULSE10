/** 운영시간을 모르는 방문의 안내 (S3·S6 타임라인 공용) */
import type { LocalDate, Place, Weekday } from "@/types";

export const OPENING_HOURS_MISSING_NOTICE = "운영시간 정보가 없어요";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** 방문하는 날의 운영시간(휴무 포함)을 아는지 */
export function hasOpeningHoursOn(place: Pick<Place, "opening_hours">, date: LocalDate): boolean {
  return place.opening_hours?.[WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]] !== undefined;
}
