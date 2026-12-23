/**
 * F-06 장소 수 판단 요약의 형태와 상한 (브라우저·서버 공용).
 * 요약을 만드는 쪽(summary.ts)과 서버 검증(validate.ts)이 같은 정의를 쓴다.
 *
 * 여행 일수·담은 장소 수에는 기능 명세상 상한이 없다. 그래서 개수(…_count, totals)는 항상 정확히 보내고,
 * 세부 목록(categories·days·unscheduled)만 아래 상한까지 잘라 보낸다. 요약 크기는 여행 크기와 관계없이
 * MAX_BODY_BYTES 안에 들어온다.
 */

/** 요약 형식 버전. 형식을 바꾸면 올리고 서버 검증도 함께 고친다. */
export const SUMMARY_VERSION = 2;

/** 장소 하나의 운영시간 정보 상태 */
export type HoursInfo = "unknown" | "known";

/**
 * 미배치 장소의 운영시간 제약.
 * - none: 알려진 운영시간으로 보면 여행 기간 중 하루 범위 안에 방문할 수 있는 날이 있다(또는 정보 없음).
 * - limited: 알려진 운영시간·휴무 때문에 여행 기간 중 하루 범위 안에 최소 체류도 할 수 없다.
 */
export type HoursConstraint = "none" | "limited";

export interface PlaceCountDaySummary {
  day_no: number;
  /** 그날 방문 수 */
  visits: number;
  /** 그날 체류 분 합 */
  stay_minutes: number;
  /** 그날 이동 분 합 */
  travel_minutes: number;
  /** 문 여는 시각을 기다리는 등 방문 사이 빈 분 */
  wait_minutes: number;
  /** 하루 활동 가능 분 중 체류·이동·대기에 쓰지 않은 분 */
  free_minutes: number;
}

export interface UnscheduledPlaceSummary {
  category: string;
  pinned: boolean;
  /** 계산에서 쓰는 분류 기본 체류 분 */
  expected_stay_minutes: number;
  hours_info: HoursInfo;
  hours_constraint: HoursConstraint;
}

/** 여행 전체 합계. 날짜 세부 목록을 잘라도 정확하다. */
export interface PlaceCountTotals {
  stay_minutes: number;
  travel_minutes: number;
  wait_minutes: number;
  free_minutes: number;
  /** 방문이 없는 날 수. 도착·출발 때문에 넣을 시간이 없는 날은 빼고 센다 */
  empty_days: number;
}

export interface PlaceCountSummary {
  version: typeof SUMMARY_VERSION;
  /** 출발일과 마지막 날을 포함한 여행 일수 */
  day_count: number;
  /** 하루 활동 가능 분 (10:00~18:00이면 480). 날마다 다르면 가장 긴 날의 값 */
  day_window_minutes: number;
  /** 담은 장소 수 */
  listed_count: number;
  pinned_count: number;
  /** 일정에 배치된 장소 수 */
  scheduled_count: number;
  /** 담았지만 배치되지 않은 장소 수 */
  unscheduled_count: number;
  /** 미배치 중 운영시간 제약(limited) 때문인 장소 수 */
  unscheduled_hours_limited_count: number;
  /** 배치된 장소 중 체류 120분 이상인 장소 수 */
  long_stay_count: number;
  /** 운영시간 정보가 없는 담은 장소 수 */
  hours_unknown_count: number;
  totals: PlaceCountTotals;
  /** 분류별 담은 장소 수 (많은 순). 종류가 많으면 나머지를 "기타"로 묶는다. */
  categories: { category: string; count: number }[];
  /** 날짜별 세부. 앞에서부터 MAX_DAY_DETAILS일까지만 */
  days: PlaceCountDaySummary[];
  /** 미배치 장소 세부. 목록 순서로 MAX_UNSCHEDULED_DETAILS곳까지만 */
  unscheduled: UnscheduledPlaceSummary[];
}

/** 분류 문자열 상한 (글자) */
export const MAX_CATEGORY_LENGTH = 40;
/** 분류 종류 상한. 넘으면 많은 순으로 (상한 - 1)개를 남기고 나머지를 "기타"로 묶는다. */
export const MAX_CATEGORIES = 30;
/** 날짜별 세부 상한 */
export const MAX_DAY_DETAILS = 31;
/** 미배치 장소 세부 상한 */
export const MAX_UNSCHEDULED_DETAILS = 30;
/** 개수 검증용 넉넉한 상한 (명세상 제한은 아니다) */
export const MAX_DAYS = 3660;
export const MAX_PLACES = 10_000;
/** 서버가 받는 요청 본문 바이트 상한. 세부 목록 상한 기준 최대 요약보다 크게 잡는다. */
export const MAX_BODY_BYTES = 16 * 1024;
/** 분류를 묶을 때 쓰는 이름 */
export const OTHER_CATEGORY = "기타";
