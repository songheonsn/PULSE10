/**
 * 한국관광공사 TourAPI의 이용시간·쉬는날 문장을 places.opening_hours 형태(docs/schema.md)로 바꾼다 (F-02·F-05).
 *
 * 원문은 사람이 쓴 문장이라("[하절기(3월~10월)] 09:00~18:00 (입장마감 17:00)") 아는 표현으로 모두 읽힐 때만 쓴다.
 * 시설마다 시간이 다르거나 읽지 못한 글자가 하나라도 남으면 추측하지 않고 정보 없음(null)으로 둔다.
 * 계절·공휴일에 따라 달라지므로 여행 날짜별로 계산한 뒤 요일로 묶는다. 여행에 없는 요일은 키를 생략한다.
 */
import type { LocalDate, OpeningHours, OpeningTimeRange, Weekday } from "@/types";
import { isChuseok, isKoreanHoliday, isSeollal, shiftDate, toUtc } from "./korean-holidays";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const KO_DAYS = "일월화수목금토";
const DAY = 24 * 60;

type Range = [number, number];

interface Condition {
  months: Set<number> | null;
  /** 원문에 달이 적히지 않은 하절기·동절기에서 어느 쪽인지 알 수 없는 달 */
  unsureMonths: Set<number>;
  days: Set<number> | null;
  /** "주말·공휴일"처럼 공휴일을 함께 적음 */
  holiday: boolean;
}
interface Rule extends Condition {
  range: Range;
}

const emptyCondition = (): Condition => ({ months: null, unsureMonths: new Set(), days: null, holiday: false });

/** 줄바꿈 태그를 살려 줄 단위로 나누고, 나머지 태그와 ※ 안내는 뺀다. */
function toLines(html: string): { lines: string[]; notes: string } {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[∼〜～]/g, "~")
    .replace(/：/g, ":");
  const notes: string[] = [];
  const lines = text.split("\n").map((line) => {
    const at = line.indexOf("※");
    if (at < 0) return line.trim();
    notes.push(line.slice(at + 1));
    return line.slice(0, at).trim();
  });
  return { lines: lines.filter(Boolean), notes: notes.join("\n") };
}

// ─── 공통 표현 ───────────────────────────────────────────────

/** "월·화요일" → "월요일·화요일", "매주 일, 월" → "매주 일요일, 월요일". "1월·2월", "월 2회"는 그대로 둔다. */
function expandDayNames(text: string): string {
  const D = `[${KO_DAYS}]`;
  const full = (names: string) => names.replace(new RegExp(D, "g"), "$&요일");
  return text
    .replace(new RegExp(String.raw`(?<![\d가-힣])(${D}(?:\s*[·,/~\-]\s*${D})+)요일`, "g"), (_, names: string) => full(names))
    .replace(new RegExp(String.raw`매주\s*(${D}(?:\s*[·,/~\-]\s*${D})*)(?![가-힣]|\s*\d)`, "g"), (_, names: string) => `매주 ${full(names)}`);
}

/** 시간·휴무일을 바꾸지 않는 안내만 true. "강좌에 따라 상이", "주말은 준비시간 없이 운영"은 false */
function isHarmlessNote(note: string): boolean {
  const rest = note.replace(new RegExp(LAST_CALL.source.slice(1), "g"), "").trim();
  if (!/[가-힣\d]/.test(rest)) return true;
  return (
    /전화|홈페이지|예약|문의|참조|재료\s*소진|기상|날씨|우천/.test(rest) &&
    !/\d|휴[무관업장점]|요일|평일|주[중말]|휴일|명절|제외|없이|준비|브레이크|상이|다르|다름|변동|[하동]절기/.test(rest)
  );
}

const TIME = String.raw`\d{1,2}:\d{2}`;
const RANGE = String.raw`${TIME}\s*[~\-–]\s*(?:익일|다음\s*날|새벽)?\s*${TIME}`;
const DAY_NAME = "[월화수목금토일]요일";
const DAY_UNIT = `(?:매일|평일|주중|주말|(?:법정)?공휴일|${DAY_NAME}\\s*[~\\-]\\s*${DAY_NAME}|${DAY_NAME}|[월화수목금토일]\\s*~\\s*[월화수목금토일](?!요일))`;
const DAYS = String.raw`(?:매주\s*)?${DAY_UNIT}(?:\s*(?:[,/·]|및)\s*${DAY_UNIT})*`;
const MONTHS = String.raw`(?:\d{1,2}월?\s*[~\-,/]\s*)*\d{1,2}월(?!\s*\d{1,2}일)`;
const SEASON = "(?:하절기|동절기|간절기|극성수기|성수기|비수기|평시|봄|여름|가을|겨울)";

function parseDays(text: string): Pick<Condition, "days" | "holiday"> {
  const days = new Set<number>();
  let holiday = false;
  for (const unit of text.match(new RegExp(DAY_UNIT, "g")) ?? []) {
    if (unit === "매일") for (let d = 0; d < 7; d++) days.add(d);
    else if (unit === "평일" || unit === "주중") for (let d = 1; d <= 5; d++) days.add(d);
    else if (unit === "주말") days.add(0).add(6);
    else if (unit.endsWith("공휴일")) holiday = true;
    else {
      const [from, to = from] = unit.split(/[~-]/).map((s) => KO_DAYS.indexOf(s.trim()[0]));
      for (let d = from; ; d = (d + 1) % 7) {
        days.add(d);
        if (d === to) break;
      }
    }
  }
  return { days, holiday };
}

function parseMonths(text: string): Set<number> | null {
  const months = new Set<number>();
  for (const part of text.split(/[,/]/)) {
    const [from, to = from] = part.split(/[~-]/).map((s) => Number.parseInt(s.trim(), 10));
    if (!(from >= 1 && from <= 12 && to >= 1 && to <= 12)) return null;
    for (let m = from; ; m = (m % 12) + 1) {
      months.add(m);
      if (m === to) break;
    }
  }
  return months;
}

/** 달이 적히지 않은 하절기·동절기. 통상 겹치지 않는 달만 확정한다. */
function bareSeason(word: string): Pick<Condition, "months" | "unsureMonths"> | null {
  const unsureMonths = new Set([3, 10, 11]);
  if (word === "하절기") return { months: new Set([4, 5, 6, 7, 8, 9]), unsureMonths };
  if (word === "동절기") return { months: new Set([12, 1, 2]), unsureMonths };
  return null;
}

function parseRange(text: string): Range | null {
  const [a, b] = (text.match(new RegExp(TIME, "g")) ?? []).map((t) => {
    const [h, m] = t.split(":").map(Number);
    return h <= 24 && m < 60 && h * 60 + m <= DAY ? h * 60 + m : Number.NaN;
  });
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b || a === DAY) return null;
  return [a, b <= a || /익일|다음/.test(text) ? b + DAY : b];
}

// ─── 이용시간 ────────────────────────────────────────────────

const MEAL = String.raw`(?:(?:점심|저녁|식사|음료|음식|브런치)\s*)?`;
const LAST_WORD = String.raw`(?:(?:마지막|최종)\s*(?:주문|입장)|라스트\s*오더|(?:입장|매표|이용|주문|발권|관람)\s*마감)`;
const CLOCK = String.raw`(?:${TIME}|\d{1,2}시(?:\s*\d{1,2}분)?)`;
const LAST_CALL = new RegExp(
  String.raw`^(?:${MEAL}${LAST_WORD}\s*(?:시간)?\s*:?\s*${MEAL}${CLOCK}(?:\s*[,/]\s*${MEAL}${CLOCK})*|${CLOCK}\s*${LAST_WORD}|${CLOCK}\s*까지\s*입장(?:\s*가능)?)`,
);
const BREAK_WORD = String.raw`(?:준비\s*시간|휴게\s*시간|브레이크\s*타임|점심\s*시간)`;
const BREAK = new RegExp(
  String.raw`^(?:${BREAK_WORD}\s*:?\s*${RANGE}(?:\s*[,/]\s*${RANGE})*|${RANGE}\s*${BREAK_WORD}(?![\s:(]*${TIME}))`,
);
const ALWAYS = /^(?:연중\s*)?(?:상시\s*(?:개방|운영|이용(?:\s*가능)?)|24시간(?:\s*(?:개방|운영|영업))?|연중\s*개방)/;
const FILLER = /^(?:까지|운영|영업|개방|이용|관람)(?=[\s,/)]|$)/;
const HEADER_WORDS = /^(?:운영|영업|이용|관람)\s*시간$/;

const at = (source: string) => new RegExp(`^(?:${source})`);
const RANGE_AT = at(RANGE);
const DAYS_AT = at(DAYS);
const MONTHS_AT = at(String.raw`(?:${SEASON}(?:\s*[,/·]\s*${SEASON})*\s*)?\(?\s*${MONTHS}\s*\)?`);
const SEASON_AT = at(SEASON);

/** 글 맨 앞의 조건(달·계절·요일)을 읽어 into에 더한다. 읽은 글자 수, 조건이 아니면 0, 쓸 수 없는 조건이면 null */
function readCondition(text: string, into: Condition): number | null {
  const months = MONTHS_AT.exec(text);
  if (months) {
    const parsed = parseMonths(months[0].replace(new RegExp(SEASON, "g"), "").replace(/[()\s·]/g, "").replace(/^[,/]+/, ""));
    if (!parsed) return null;
    into.months = new Set([...(into.months ?? []), ...parsed]);
    return months[0].length;
  }
  const season = SEASON_AT.exec(text);
  if (season) {
    const parsed = bareSeason(season[0]);
    if (!parsed || into.months) return null;
    Object.assign(into, parsed);
    return season[0].length;
  }
  const days = DAYS_AT.exec(text);
  if (days) {
    const parsed = parseDays(days[0]);
    into.days = new Set([...(into.days ?? []), ...parsed.days!]);
    into.holiday ||= parsed.holiday;
    return days[0].length;
  }
  return 0;
}

/** 글 전체가 조건이면 그 조건, 아니면 null */
function wholeCondition(text: string): Condition | null {
  const condition = emptyCondition();
  let rest = text.trim();
  if (!rest) return null;
  while (rest) {
    const length = readCondition(rest, condition);
    if (!length) return null;
    rest = rest.slice(length).replace(/^[\s,/·()]+/, "");
  }
  return condition;
}

interface ParsedTimes {
  rules: Rule[];
  breaks: Rule[];
  /** 이용시간에 함께 적힌 휴무 문장. 예: "10:00~18:00 (월요일 휴무)" */
  closed: string[];
}

/** 이용시간 문장 → 규칙. 하나라도 읽지 못하는 표현이 있으면 null */
function parseTimes(html: string): ParsedTimes | null {
  const { lines, notes } = toLines(expandDayNames(html));
  if (!notes.split(/[\n※]/).every(isHarmlessNote)) return null;
  const rules: Rule[] = [];
  const breaks: Rule[] = [];
  const closed: string[] = [];
  /** [하절기]·[평일] 같은 묶음 제목. 다음 제목까지 이어진다. */
  let section = emptyCondition();

  const enterSection = (next: Condition) => {
    // 계절 제목 아래의 요일 제목은 계절을 이어받는다.
    section = next.months ? next : { ...next, months: section.months, unsureMonths: section.unsureMonths };
  };

  for (const line of lines) {
    let rest = line.replace(/^[-•*]\s*/, "");
    let inline = emptyCondition();
    let hasInline = false;
    let consumed = false;
    let lineConsumed = false;
    /** 마지막 조건 뒤에 읽은 시간. 뒤에 붙은 "(평일)"은 여기에 적용한다. */
    let group: Rule[] = [];
    let lastCallInGroup = false;
    const read = (length: number) => {
      rest = rest.slice(length);
      consumed = true;
      lineConsumed = true;
    };
    const scoped = (range: Range): Rule => ({
      range,
      months: inline.months ?? section.months,
      unsureMonths: inline.months ? inline.unsureMonths : section.unsureMonths,
      days: inline.days ?? section.days,
      holiday: inline.days || inline.holiday ? inline.holiday : section.holiday,
    });

    for (;;) {
      rest = rest.replace(/^[\s,/·:]+/, "").replace(/^-\s*/, "");
      if (!rest) break;

      if (rest[0] === "[") {
        const end = rest.indexOf("]");
        if (end < 0) return null;
        const title = rest.slice(1, end).trim();
        const condition = wholeCondition(title);
        if (condition) enterSection(condition);
        else if (!HEADER_WORDS.test(title)) return null; // 시설별 시간
        rest = rest.slice(end + 1);
        inline = emptyCondition();
        hasInline = false;
        group = [];
        lastCallInGroup = false;
        continue;
      }

      const lastCall = LAST_CALL.exec(rest);
      if (lastCall) {
        lastCallInGroup = true;
        read(lastCall[0].length);
        continue;
      }
      const pause = BREAK.exec(rest);
      if (pause) {
        for (const text of pause[0].match(new RegExp(RANGE, "g")) ?? []) {
          const range = parseRange(text);
          if (!range) return null;
          const rule = scoped(range);
          breaks.push(rule);
          group.push(rule);
        }
        read(pause[0].length);
        continue;
      }
      const always = ALWAYS.exec(rest);
      const range = always ? null : RANGE_AT.exec(rest);
      if (always || range) {
        const parsed: Range | null = always ? [0, DAY] : parseRange(range![0]);
        if (!parsed) return null;
        const rule = scoped(parsed);
        rules.push(rule);
        group.push(rule);
        read((always ?? range)![0].length);
        continue;
      }
      if (rest[0] === "(") {
        const end = rest.indexOf(")");
        if (end < 0) return null;
        const inner = rest.slice(1, end).trim();
        const after = rest.slice(end + 1);
        const condition = wholeCondition(inner);
        if (condition && group.length > 0) {
          // "10:00~19:00 (평일) / 10:00~21:00 (주말)": 뒤에 붙은 조건은 바로 앞 시간의 것이다.
          // 준비시간·마지막 주문까지 섞여 있으면 어느 쪽의 조건인지 알 수 없다.
          if (lastCallInGroup || (group.some((rule) => breaks.includes(rule)) && group.some((rule) => rules.includes(rule)))) return null;
          for (const rule of group) if (!narrow(rule, condition)) return null;
          group = [];
          rest = after;
        } else if (condition && consumed) {
          rest = after; // 마지막 주문에만 붙은 조건
        } else if (/휴[무관업장점]/.test(inner) && !new RegExp(TIME).test(inner)) {
          // 계절·요일 묶음 안의 휴무는 그 조건에서만 쉬는 것인지 알 수 없다.
          if (hasInline || section.months || section.days || section.holiday) return null;
          closed.push(inner);
          rest = after;
        } else if (condition || new RegExp(TIME).test(inner)) {
          rest = `${inner} ${after}`; // 안쪽 표현은 밖에서와 같은 규칙으로 읽는다.
        } else {
          if (!isHarmlessNote(inner)) return null;
          rest = after;
        }
        continue;
      }

      const fresh = consumed && hasInline ? emptyCondition() : inline;
      const length = readCondition(rest, fresh);
      if (length === null) return null;
      if (length > 0) {
        inline = fresh;
        hasInline = true;
        consumed = false;
        group = [];
        lastCallInGroup = false;
        rest = rest.slice(length);
        continue;
      }
      const filler = FILLER.exec(rest);
      if (!filler) return null;
      rest = rest.slice(filler[0].length);
    }
    // 조건만 있는 줄은 다음 줄들의 제목이다.
    if (hasInline && !consumed) {
      if (lineConsumed) return null; // "10:00~18:00 평일"처럼 뒤에 남은 조건
      enterSection(inline);
    }
  }
  return rules.length > 0 ? { rules, breaks, closed } : null;
}

/** 이미 읽은 규칙에 조건을 더한다. 같은 종류의 조건이 벌써 있으면 false */
function narrow(rule: Rule, by: Condition): boolean {
  if (by.months && (rule.months || rule.unsureMonths.size > 0)) return false;
  if ((by.days || by.holiday) && (rule.days || rule.holiday)) return false;
  if (by.months) Object.assign(rule, { months: by.months, unsureMonths: by.unsureMonths });
  if (by.days || by.holiday) Object.assign(rule, { days: by.days, holiday: by.holiday });
  return true;
}

type Match = "yes" | "no" | "unsure";

function matches(rule: Condition, date: LocalDate, holiday: boolean): Match {
  const month = Number(date.slice(5, 7));
  if (rule.unsureMonths.has(month)) return "unsure";
  if (rule.months && !rule.months.has(month)) return "no";
  if (holiday && rule.holiday) return "yes";
  if (!rule.days && !rule.holiday) return "yes";
  return rule.days?.has(toUtc(date).getUTCDay()) ? "yes" : "no";
}

/** 그날 여는 범위(분, 자정을 넘으면 24시 초과). 알 수 없으면 null */
function rangesOn(times: ParsedTimes, date: LocalDate): Range[] | null {
  const holiday = isKoreanHoliday(date);
  const applicable: Rule[] = [];
  for (const rule of times.rules) {
    const match = matches(rule, date, holiday);
    if (match === "unsure") return null;
    if (match === "yes") applicable.push(rule);
  }
  if (applicable.length === 0) return null;

  // "월~일 11:00~20:00, 토 11:00~20:30"처럼 겹치면 더 좁게 적은 규칙을 따른다.
  const width = (rule: Rule) =>
    (holiday && rule.holiday ? 0 : (rule.days?.size ?? 8)) * 100 + (rule.months?.size ?? 13);
  const narrowest = Math.min(...applicable.map(width));
  const chosen = applicable.filter((rule) => width(rule) === narrowest);
  // 요일로 나눠 적은 곳의 평일 공휴일은 어느 쪽 시간인지 알 수 없다.
  const weekday = toUtc(date).getUTCDay();
  if (holiday && weekday >= 1 && weekday <= 5 && chosen.some((r) => r.days && r.days.size < 7 && !r.holiday)) return null;

  let ranges = chosen.map((rule) => rule.range);
  // "11:30~21:00 / 15:00~17:30"처럼 이름 없이 겹쳐 적은 시간은 준비시간인지 다른 시설인지 알 수 없다.
  if (ranges.some(([a, b], i) => ranges.some(([c, d], j) => i < j && a < d && c < b && !(a === c && b === d)))) return null;
  for (const pause of times.breaks) {
    if (matches(pause, date, holiday) === "no") continue;
    const [from, to] = pause.range;
    ranges = ranges.flatMap(([start, end]): Range[] =>
      to <= start || from >= end
        ? [[start, end]]
        : ([[start, from], [to, end]] as Range[]).filter(([a, b]) => b > a),
    );
  }
  return ranges.length > 0 ? ranges : null;
}

// ─── 쉬는날 ──────────────────────────────────────────────────

type Closed = "closed" | "open" | "unsure";
interface ClosedRule {
  on: (date: LocalDate) => Closed;
  /** 요일로 정한 정기휴무. 공휴일과 겹치면 옮길 수 있다. */
  weekly: boolean;
}

const ORDINALS: Record<string, number> = { 첫: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5 };
const ORDINAL = String.raw`(?:(?:첫|둘|두|셋|세|넷|네|다섯|[1-5])\s*(?:번째|째)|마지막)(?:\s*주)?`;
const MONTH_DAY = String.raw`\d{1,2}(?:월\s*\d{1,2}일|\.\d{1,2})`;

const monthDay = (text: string) => {
  const [m, d] = text.match(/\d+/g)!;
  return `${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
};
const when = (test: (date: LocalDate) => boolean, result: Closed = "closed", weekly = false): ClosedRule => ({
  on: (date) => (test(date) ? result : "open"),
  weekly,
});
const weekly = (test: (date: LocalDate) => boolean, result: Closed = "closed") => when(test, result, true);
const onDays = (days: Set<number>, date: LocalDate) => days.has(toUtc(date).getUTCDay());

/** 앞에서부터 맞는 표현을 지워 가며 읽는다. 순서가 중요하다(좁은 표현이 먼저). */
const CLOSED_PATTERNS: Array<[RegExp, (text: string) => ClosedRule[]]> = [
  [/연[중증]\s*(?:무휴|개방|운영)/g, () => []],
  [
    new RegExp(String.raw`(?:(?:매월|매달|${MONTHS})\s*)?${ORDINAL}(?:\s*[,/·]\s*${ORDINAL})*\s*${DAY_NAME}`, "g"),
    (text) => {
      const day = KO_DAYS.indexOf(text.match(/([월화수목금토일])요일$/)![1]);
      const nths = new Set([...text.matchAll(/(다섯|첫|둘|두|셋|세|넷|네|[1-5])\s*(?:번째|째)/g)].map((m) => ORDINALS[m[1]] ?? Number(m[1])));
      const months = /^\d/.test(text) && /^[^째]*\d월/.test(text) ? parseMonths(text.match(new RegExp(`^${MONTHS}`))![0]) : null;
      const last = text.includes("마지막");
      return [
        weekly((date) => {
          if (toUtc(date).getUTCDay() !== day || (months && !months.has(Number(date.slice(5, 7))))) return false;
          return (
            nths.has(Math.ceil(Number(date.slice(8)) / 7)) || (last && shiftDate(date, 7).slice(5, 7) !== date.slice(5, 7))
          );
        }),
      ];
    },
  ],
  [new RegExp(String.raw`격주\s*${DAYS}`, "g"), (text) => [weekly((date) => onDays(parseDays(text).days!, date), "unsure")]],
  [
    new RegExp(String.raw`(?:매년\s*)?${MONTH_DAY}\s*~\s*${MONTH_DAY}`, "g"),
    (text) => {
      const [from, to] = text.match(new RegExp(MONTH_DAY, "g"))!.map(monthDay);
      return [when((date) => (from <= to ? date.slice(5) >= from && date.slice(5) <= to : date.slice(5) >= from || date.slice(5) <= to))];
    },
  ],
  [new RegExp(String.raw`(?:매년\s*)?${MONTH_DAY}`, "g"), (text) => [when((date) => date.slice(5) === monthDay(text))]],
  [
    /(?:매월|매달)\s*\d{1,2}일(?:\s*[,/·]\s*\d{1,2}일)*/g,
    (text) => [when((date) => text.match(/\d+/g)!.map(Number).includes(Number(date.slice(8))))],
  ],
  [
    new RegExp(String.raw`매년\s*${MONTHS}`, "g"),
    (text) => [when((date) => parseMonths(text.replace("매년", ""))?.has(Number(date.slice(5, 7))) ?? false)],
  ],
  [/신정/g, () => [when((date) => date.slice(5) === "01-01")]],
  [/근로자의\s*날|노동절/g, () => [when((date) => date.slice(5) === "05-01")]],
  [
    /(?<![가-힣])(?:설날?|구정|추석|명절)(?:\s*[·,/]?\s*(?:설날?|구정|추석)(?![가-힣]))*\s*(?:연휴|당일|전날|전일)?(?:\s*(?:및|[,·])\s*(?:연휴|당일|다음\s*날))?/g,
    (text) => {
      const both = text.includes("명절");
      const near = (date: LocalDate, before: number, after: number) => {
        for (let n = -after; n <= before; n++) {
          const day = shiftDate(date, n);
          if (((both || /설|구정/.test(text)) && isSeollal(day)) || ((both || text.includes("추석")) && isChuseok(day))) return true;
        }
        return false;
      };
      const before = /연휴|전날|전일/.test(text) ? 1 : 0;
      const after = /연휴|다음/.test(text) ? 1 : 0;
      const rules = [when((date) => near(date, before, after))];
      // "명절", "설·추석"만 적으면 앞뒤 연휴에도 쉬는지 알 수 없다.
      if (!/연휴|당일|전날|전일|다음/.test(text)) rules.push(when((date) => near(date, 1, 1), "unsure"));
      return rules;
    },
  ],
  [/[월화수목금토일]요일을?\s*제외한\s*(?:법정|관공서|국가)?\s*공휴일/g, () => [when(isKoreanHoliday, "unsure")]],
  [/(?:주중|법정|관공서|국가)?\s*공휴일/g, () => [when(isKoreanHoliday)]],
  [new RegExp(DAYS, "g"), (text) => [weekly((date) => onDays(parseDays(text).days!, date))]],
];

/** "월요일이 공휴일인 경우 그 다음날 휴관"처럼 공휴일과 겹친 정기휴무를 옮긴다는 문장 */
const SHIFTED = new RegExp(
  String.raw`(?:단,?\s*)?(?:(?:매주\s*)?(?:${DAY_NAME}|정기\s*휴[무관]?일|휴[무관]일)[이가은는과와]\s*)?(?:(?:법정|대체)\s*)?공?휴일(?:\s*및\s*대체\s*공휴일)?(?:인|이면|일\s*(?:경우|때|시)|[이과와]\s*겹|에\s*해당|은?\s*제외)([^/]*)`,
  "g",
);
/** 휴무일을 다 읽은 뒤 남아도 되는 말 */
const CLOSED_FILLER = /(?:기타\s*)?임시\s*휴[무관]일?|(?:정기\s*)?휴[무관업장점]일?|및|[\s/,·.:*\-]/g;

/** 쉬는날 문장 → 판정 함수. 읽지 못한 글자가 남으면 null. 빈 문장은 휴무 안내가 없는 것으로 본다. */
function parseClosed(html: string): ((date: LocalDate) => Closed) | null {
  const { lines, notes } = toLines(expandDayNames(html));
  let text = lines.join(" / ");
  if (/\[/.test(text)) return null; // 시설별 휴무
  // "둘째 주 화요일, 수요일"은 뒤 요일이 매주인지 둘째 주인지 알 수 없다.
  if (new RegExp(String.raw`${ORDINAL}\s*${DAY_NAME}\s*[~,·\-]\s*${DAY_NAME}`).test(text)) return null;

  let shifted = false;
  let unreadable = false;
  const takeShifted = (part: string) =>
    part.replace(SHIFTED, (_, tail: string) => {
      shifted = true;
      if (/\d|설|추석|명절|매주|매월|매달/.test(tail)) unreadable = true; // 뒤에 다른 휴무가 이어진다.
      return " ";
    });
  for (const note of notes.split(/[\n※]/)) if (!isHarmlessNote(takeShifted(note))) unreadable = true;
  text = text.replace(/\(([^)]*)\)/g, (_, raw: string) => {
    const inner = takeShifted(raw).trim();
    if (/^당일\s*포함\s*3일$/.test(inner)) return " 연휴 ";
    // "(단, 정원 등은 정상 운영)"은 본 시설의 휴무를 바꾸지 않는다.
    if (/정상\s*운영$/.test(inner) && !/\d|요일|휴일|명절/.test(inner)) return " ";
    return isHarmlessNote(inner) ? " " : ` ${inner} `;
  });
  text = takeShifted(text);

  const rules: ClosedRule[] = [];
  let known = !/[가-힣\d]/.test(html);
  for (const [pattern, build] of CLOSED_PATTERNS) {
    text = text.replace(pattern, (found: string) => {
      known = true;
      rules.push(...build(found));
      return " ";
    });
  }
  if (unreadable || !known || text.replace(CLOSED_FILLER, "")) return null;

  const judge = (date: LocalDate, some: ClosedRule[]): Closed => {
    const results = some.map((rule) => rule.on(date));
    return results.includes("closed") ? "closed" : results.includes("unsure") ? "unsure" : "open";
  };
  if (!shifted) return (date) => judge(date, rules);

  const weeklyRules = rules.filter((rule) => rule.weekly);
  const fixedRules = rules.filter((rule) => !rule.weekly);
  return (date) => {
    if (judge(date, fixedRules) === "closed") return "closed";
    const result = judge(date, rules);
    if (judge(date, weeklyRules) === "closed") return isKoreanHoliday(date) ? "unsure" : "closed";
    // "다음 평일"로 옮기기도 하므로 앞으로 이어진 주말·공휴일을 모두 거슬러 본다.
    for (let day = shiftDate(date, -1); isKoreanHoliday(day) || onDays(WEEKEND, day); day = shiftDate(day, -1)) {
      if (isKoreanHoliday(day) && judge(day, weeklyRules) !== "open") return "unsure";
    }
    return result;
  };
}

const WEEKEND = new Set([0, 6]);

// ─── 여는 날·운영 기간 ───────────────────────────────────────

/** 장서는날(fairday) "1일 / 6일", "월-토요일" → 여는 날인지. 읽지 못하면 null */
function parseOpenDays(html: string): ((date: LocalDate) => boolean) | null {
  const text = expandDayNames(toLines(html).lines.join(" / ")).trim();
  if (/^(?:매월\s*)?\d{1,2}일(?:\s*[/,·]\s*\d{1,2}일)*$/.test(text)) {
    const days = new Set(text.match(/\d+/g)!.map(Number));
    return (date) => days.has(Number(date.slice(8)));
  }
  if (new RegExp(`^${DAYS}$`).test(text)) {
    const { days, holiday } = parseDays(text);
    return holiday ? null : (date) => onDays(days!, date);
  }
  return null;
}

/** 이용시기(useseason)·개장기간(openperiod) "12월~3월", "7.12~8.25" → 여는 기간인지. 읽지 못하면 null */
function parseSeason(html: string): ((date: LocalDate) => boolean) | null {
  const text = toLines(html).lines.join(" / ").trim();
  if (/^(?:연중(?:\s*(?:무휴|개방|운영))?|봄\s*,\s*여름\s*,\s*가을\s*,\s*겨울)$/.test(text)) return () => true;
  if (new RegExp(String.raw`^${MONTH_DAY}\s*~\s*${MONTH_DAY}$`).test(text)) {
    const [from, to] = text.match(new RegExp(MONTH_DAY, "g"))!.map(monthDay);
    return (date) => (from <= to ? date.slice(5) >= from && date.slice(5) <= to : date.slice(5) >= from || date.slice(5) <= to);
  }
  if (new RegExp(`^${MONTHS}$`).test(text)) {
    const months = parseMonths(text.replace(/\s/g, ""));
    return months && ((date) => months.has(Number(date.slice(5, 7))));
  }
  return null;
}

// ─── 요일별 운영시간 ─────────────────────────────────────────

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function toDayRanges(today: Range[], yesterday: Range[]): OpeningTimeRange[] {
  const clipped = [
    ...yesterday.filter(([, end]) => end > DAY).map(([, end]): Range => [0, end - DAY]),
    ...today.map(([start, end]): Range => [start, Math.min(end, DAY)]),
  ].sort((a, b) => a[0] - b[0]);
  const merged: Range[] = [];
  for (const [start, end] of clipped) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.map(([start, end]) => ({ opens_at: toTime(start), closes_at: toTime(end) }));
}

export interface TourHoursText {
  /** 이용시간·영업시간 원문 */
  time: string;
  /** 쉬는날 원문 */
  rest: string;
  /** 장서는날 원문. 오일장처럼 여는 날이 정해진 곳에만 있다. */
  fair_days?: string;
  /** 이용시기·개장기간 원문. 한 철만 여는 곳에만 있다. */
  season?: string;
}

/**
 * 관광공사 원문 → 여행 날짜의 요일별 운영시간. 확정할 수 있는 날이 하나도 없으면 null.
 * 같은 요일이 여러 번 있는 긴 여행에서 날짜마다 시간이 다르면 그 요일은 정보 없음(키 생략)으로 둔다.
 */
export function fromTourHours(text: TourHoursText, dates: LocalDate[]): OpeningHours | null {
  const times = parseTimes(text.time);
  const closedBy = parseClosed([text.rest, ...(times?.closed ?? [])].filter((part) => part.trim()).join("<br>"));
  const openOn = [
    text.fair_days?.trim() ? parseOpenDays(text.fair_days) : () => true,
    text.season?.trim() ? parseSeason(text.season) : () => true,
  ];
  if (!closedBy || openOn.includes(null)) return null;
  const closed = (date: LocalDate): Closed => (openOn.every((test) => test!(date)) ? closedBy(date) : "closed");

  const openRanges = (date: LocalDate): Range[] | null =>
    closed(date) === "open" && times ? rangesOn(times, date) : null;

  const byDay = new Map<Weekday, OpeningTimeRange[] | null>();
  for (const date of dates) {
    const weekday = WEEKDAYS[toUtc(date).getUTCDay()];
    let value: OpeningTimeRange[] | null;
    if (closed(date) === "closed") value = [];
    else {
      const today = openRanges(date);
      value = today && toDayRanges(today, openRanges(shiftDate(date, -1)) ?? []);
    }
    const seen = byDay.get(weekday);
    byDay.set(weekday, seen === undefined || JSON.stringify(seen) === JSON.stringify(value) ? value : null);
  }

  const known = [...byDay].filter((entry): entry is [Weekday, OpeningTimeRange[]] => entry[1] !== null);
  return known.length > 0 ? Object.fromEntries(known) : null;
}
