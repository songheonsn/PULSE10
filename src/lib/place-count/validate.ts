/**
 * F-06 서버 검증 (순수 함수).
 *
 * - parseSummary: 브라우저가 보낸 요약을 키·형식·범위·숫자 사이 관계까지 확인하고, 허용한 키만 정해진 순서로 다시 만든다.
 *   알 수 없는 키(프롬프트·모델 지정 등)는 무시하지 않고 요청 전체를 거절한다.
 *   세부 목록은 상한(types.ts)까지만 받는다. 브라우저 요약(summary.ts)이 같은 상한으로 잘라 보낸다.
 * - parseAssessmentOutput: Claude 응답 JSON을 PlaceCountAssessment 규격으로 확인한다.
 *   규격·의미가 맞지 않으면 null을 돌려주고, 호출부는 ok/null로 처리한다.
 */
import type { PlaceCountAssessment } from "@/types";
import {
  MAX_CATEGORIES,
  MAX_CATEGORY_LENGTH,
  MAX_DAY_DETAILS,
  MAX_DAYS,
  MAX_PLACES,
  MAX_UNSCHEDULED_DETAILS,
  SUMMARY_VERSION,
  type PlaceCountDaySummary,
  type PlaceCountSummary,
  type PlaceCountTotals,
  type UnscheduledPlaceSummary,
} from "./types";

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Obj, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}

function int(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function category(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > MAX_CATEGORY_LENGTH) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

const MINUTES_PER_DAY = 24 * 60;
const SUMMARY_KEYS = [
  "version",
  "day_count",
  "day_window_minutes",
  "listed_count",
  "pinned_count",
  "scheduled_count",
  "unscheduled_count",
  "unscheduled_hours_limited_count",
  "long_stay_count",
  "hours_unknown_count",
  "totals",
  "categories",
  "days",
  "unscheduled",
] as const;
const TOTAL_KEYS = ["stay_minutes", "travel_minutes", "wait_minutes", "free_minutes", "empty_days"] as const;
const DAY_KEYS = ["day_no", "visits", "stay_minutes", "travel_minutes", "wait_minutes", "free_minutes"] as const;
const UNSCHEDULED_KEYS = ["category", "pinned", "expected_stay_minutes", "hours_info", "hours_constraint"] as const;

function parseTotals(value: unknown, dayCount: number, window: number): PlaceCountTotals | null {
  if (!isObj(value) || !hasExactKeys(value, TOTAL_KEYS)) return null;
  const max = dayCount * window;
  const stay = int(value.stay_minutes, 0, max);
  const travel = int(value.travel_minutes, 0, max);
  const wait = int(value.wait_minutes, 0, max);
  const free = int(value.free_minutes, 0, max);
  const empty = int(value.empty_days, 0, dayCount);
  if (stay === null || travel === null || wait === null || free === null || empty === null) return null;
  if (stay + travel + wait + free > max) return null;
  return { stay_minutes: stay, travel_minutes: travel, wait_minutes: wait, free_minutes: free, empty_days: empty };
}

function parseDay(value: unknown, dayNo: number, window: number, listed: number): PlaceCountDaySummary | null {
  if (!isObj(value) || !hasExactKeys(value, DAY_KEYS)) return null;
  const no = int(value.day_no, dayNo, dayNo);
  const visits = int(value.visits, 0, listed);
  const stay = int(value.stay_minutes, 0, window);
  const travel = int(value.travel_minutes, 0, window);
  const wait = int(value.wait_minutes, 0, window);
  const free = int(value.free_minutes, 0, window);
  if (no === null || visits === null || stay === null || travel === null || wait === null || free === null) return null;
  // 체류 + 이동 + 대기 + 여유는 하루 활동 가능 분을 넘지 않는다.
  if (stay + travel + wait + free > window) return null;
  return { day_no: no, visits, stay_minutes: stay, travel_minutes: travel, wait_minutes: wait, free_minutes: free };
}

function parseUnscheduled(value: unknown): UnscheduledPlaceSummary | null {
  if (!isObj(value) || !hasExactKeys(value, UNSCHEDULED_KEYS)) return null;
  const name = category(value.category);
  const stay = int(value.expected_stay_minutes, 1, MINUTES_PER_DAY);
  if (name === null || stay === null || typeof value.pinned !== "boolean") return null;
  if (value.hours_info !== "known" && value.hours_info !== "unknown") return null;
  if (value.hours_constraint !== "none" && value.hours_constraint !== "limited") return null;
  return {
    category: name,
    pinned: value.pinned,
    expected_stay_minutes: stay,
    hours_info: value.hours_info,
    hours_constraint: value.hours_constraint,
  };
}

/** 요약을 검증해 정규화한 복사본을 돌려준다. 올바르지 않으면 null. */
export function parseSummary(value: unknown): PlaceCountSummary | null {
  if (!isObj(value) || !hasExactKeys(value, SUMMARY_KEYS)) return null;
  if (value.version !== SUMMARY_VERSION) return null;

  const dayCount = int(value.day_count, 1, MAX_DAYS);
  const window = int(value.day_window_minutes, 1, MINUTES_PER_DAY);
  const listed = int(value.listed_count, 1, MAX_PLACES);
  if (dayCount === null || window === null || listed === null) return null;
  const pinned = int(value.pinned_count, 0, listed);
  const scheduled = int(value.scheduled_count, 0, listed);
  const unscheduledCount = int(value.unscheduled_count, 0, listed);
  const limited = int(value.unscheduled_hours_limited_count, 0, listed);
  const longStay = int(value.long_stay_count, 0, listed);
  const hoursUnknown = int(value.hours_unknown_count, 0, listed);
  if (
    pinned === null ||
    scheduled === null ||
    unscheduledCount === null ||
    limited === null ||
    longStay === null ||
    hoursUnknown === null
  ) {
    return null;
  }
  if (scheduled + unscheduledCount !== listed) return null;
  if (limited > unscheduledCount || longStay > scheduled) return null;

  const totals = parseTotals(value.totals, dayCount, window);
  if (!totals) return null;

  // 분류: 상한까지, 합계는 담은 장소 수와 같다.
  if (!Array.isArray(value.categories) || value.categories.length === 0 || value.categories.length > MAX_CATEGORIES) {
    return null;
  }
  const categories: PlaceCountSummary["categories"] = [];
  for (const c of value.categories) {
    if (!isObj(c) || !hasExactKeys(c, ["category", "count"])) return null;
    const name = category(c.category);
    const count = int(c.count, 1, listed);
    if (name === null || count === null) return null;
    categories.push({ category: name, count });
  }
  if (categories.reduce((sum, c) => sum + c.count, 0) !== listed) return null;
  if (new Set(categories.map((c) => c.category)).size !== categories.length) return null;

  // 날짜: 앞에서부터 min(일수, 상한)일. 잘리지 않았으면 합계와 맞아야 한다.
  const dayDetails = Math.min(dayCount, MAX_DAY_DETAILS);
  if (!Array.isArray(value.days) || value.days.length !== dayDetails) return null;
  const days: PlaceCountDaySummary[] = [];
  for (const [i, d] of value.days.entries()) {
    const day = parseDay(d, i + 1, window, listed);
    if (!day) return null;
    days.push(day);
  }
  const sum = (key: keyof Omit<PlaceCountDaySummary, "day_no">) => days.reduce((acc, d) => acc + d[key], 0);
  const emptyInDetails = days.filter((d) => d.visits === 0).length;
  if (dayDetails === dayCount) {
    if (sum("visits") !== scheduled || sum("stay_minutes") !== totals.stay_minutes) return null;
    if (sum("travel_minutes") !== totals.travel_minutes || sum("wait_minutes") !== totals.wait_minutes) return null;
    if (emptyInDetails !== totals.empty_days) return null;
  } else if (sum("visits") > scheduled || emptyInDetails > totals.empty_days) {
    return null;
  }

  // 미배치 장소: 앞에서부터 min(미배치 수, 상한)곳. 잘리지 않았으면 제약 수와 맞아야 한다.
  const unscheduledDetails = Math.min(unscheduledCount, MAX_UNSCHEDULED_DETAILS);
  if (!Array.isArray(value.unscheduled) || value.unscheduled.length !== unscheduledDetails) return null;
  const unscheduled: UnscheduledPlaceSummary[] = [];
  for (const u of value.unscheduled) {
    const item = parseUnscheduled(u);
    if (!item) return null;
    unscheduled.push(item);
  }
  const limitedInDetails = unscheduled.filter((u) => u.hours_constraint === "limited").length;
  if (unscheduledDetails === unscheduledCount ? limitedInDetails !== limited : limitedInDetails > limited) return null;

  return {
    version: SUMMARY_VERSION,
    day_count: dayCount,
    day_window_minutes: window,
    listed_count: listed,
    pinned_count: pinned,
    scheduled_count: scheduled,
    unscheduled_count: unscheduledCount,
    unscheduled_hours_limited_count: limited,
    long_stay_count: longStay,
    hours_unknown_count: hoursUnknown,
    totals,
    categories,
    days,
    unscheduled,
  };
}

/** 배너 문구 길이 상한 (글자) */
export const MAX_MESSAGE_LENGTH = 80;

/** 상태와 반대 뜻을 담은 문구. 이런 문구가 오면 배너를 띄우지 않는다. */
const CONTRADICTIONS: Record<"too_few" | "too_many", RegExp> = {
  // 장소가 적다는 판단인데 "장소가 많다·빠듯하다·줄이라"고 하는 문구 ("여유가 많아요"는 맞는 뜻이라 허용)
  too_few: /(장소|곳)[이가은는]? ?(조금 |너무 |꽤 )?많|많은 편|과도|빠듯|벅차|줄여|덜어|빼 ?보/,
  // 장소가 많다는 판단인데 "장소가 적다·여유가 많다·더 담으라"고 하는 문구
  too_many: /(장소|곳)[이가은는]? ?(조금 |너무 |꽤 )?적|적은 편|여유(가|로운)? ?(시간이 )?많(아|은)|더 담|더 추가|추가해 ?보/,
};

/**
 * Claude 응답 텍스트(JSON)를 규격에 맞게 확인한다.
 * - status는 ok / too_few / too_many 중 하나
 * - ok면 message는 null로 바꾼다
 * - too_few / too_many면 한국어 한두 문장(줄바꿈·링크·마크다운 없음, 80자 이내)이어야 하고 상태와 뜻이 맞아야 한다
 */
export function parseAssessmentOutput(text: string): PlaceCountAssessment | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(value)) return null;
  const { status, message } = value;
  if (status === "ok") return { status: "ok", message: null };
  if (status !== "too_few" && status !== "too_many") return null;
  if (typeof message !== "string") return null;

  const trimmed = message.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_MESSAGE_LENGTH) return null;
  if (!/[가-힣]/.test(trimmed)) return null;
  if (/[\r\n<>`*#[\]{}]|https?:|www\./i.test(trimmed)) return null;
  if (CONTRADICTIONS[status].test(trimmed)) return null;
  return { status, message: trimmed };
}
