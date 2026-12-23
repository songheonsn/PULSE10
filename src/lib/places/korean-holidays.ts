/**
 * 대한민국 공휴일·음력 명절 판정. 관광공사 휴무일 문장("법정공휴일", "설·추석 당일")을 날짜로 바꿀 때 쓴다.
 * 음력은 런타임의 단기력(dangi) 달력으로 계산한다. 선거일·임시공휴일은 다루지 않는다.
 */
import type { LocalDate } from "@/types";

const DAY_MS = 86_400_000;
const lunarFormat = new Intl.DateTimeFormat("en-u-ca-dangi", { month: "numeric", day: "numeric", timeZone: "UTC" });

export function toUtc(date: LocalDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function shiftDate(date: LocalDate, days: number): LocalDate {
  return new Date(toUtc(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** 음력 "월-일". 윤달은 숫자가 아닌 표기가 붙어 명절과 겹치지 않는다. */
function lunarMonthDay(date: LocalDate): string {
  const parts = lunarFormat.formatToParts(toUtc(date));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("month")}-${part("day")}`;
}

export const isSeollal = (date: LocalDate) => lunarMonthDay(date) === "1-1";
export const isChuseok = (date: LocalDate) => lunarMonthDay(date) === "8-15";

const SOLAR_HOLIDAYS = new Set(["01-01", "03-01", "05-05", "06-06", "08-15", "10-03", "10-09", "12-25"]);
/** 노동절·제헌절은 2026년부터 공휴일이고 대체공휴일도 있다(관공서의 공휴일에 관한 규정, 2026-04-28 개정). */
const SOLAR_HOLIDAYS_FROM_2026 = new Set(["05-01", "07-17"]);
/** 일요일과 겹쳐도 대체공휴일이 없는 날 */
const NO_SUBSTITUTE = new Set(["01-01", "06-06"]);

const isFestival = (date: LocalDate) =>
  [-1, 0, 1].some((n) => isSeollal(shiftDate(date, n)) || isChuseok(shiftDate(date, n)));

function isBaseHoliday(date: LocalDate): boolean {
  return (
    SOLAR_HOLIDAYS.has(date.slice(5)) ||
    (date >= "2026-01-01" && SOLAR_HOLIDAYS_FROM_2026.has(date.slice(5))) ||
    lunarMonthDay(date) === "4-8" ||
    isFestival(date)
  );
}

/** 겹쳐서 대체공휴일이 생기는 날. 명절 연휴는 일요일, 나머지는 토·일요일과 겹칠 때 */
function needsSubstitute(date: LocalDate): boolean {
  if (!isBaseHoliday(date) || NO_SUBSTITUTE.has(date.slice(5))) return false;
  const weekday = toUtc(date).getUTCDay();
  return weekday === 0 || (weekday === 6 && !isFestival(date));
}

/** 법정공휴일(대체공휴일 포함). 일요일 자체는 공휴일로 세지 않는다. */
export function isKoreanHoliday(date: LocalDate): boolean {
  if (isBaseHoliday(date)) return true;
  const weekday = toUtc(date).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  // 바로 앞이 주말·공휴일로 이어져 있고 그 안에 겹친 날이 있으면 첫 평일이 대체공휴일이다.
  for (let prev = shiftDate(date, -1); ; prev = shiftDate(prev, -1)) {
    const day = toUtc(prev).getUTCDay();
    if (needsSubstitute(prev)) return true;
    if (day !== 0 && day !== 6 && !isBaseHoliday(prev)) return false;
  }
}
