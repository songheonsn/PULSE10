/**
 * F-06 장소 수 판단 요약의 형태와 상한 (브라우저·서버 공용).
 * 요약을 만드는 쪽(summary.ts)과 서버 검증(validate.ts)이 같은 정의를 쓴다.
 */

/** 요약 형식 버전. 형식을 바꾸면 올리고 서버 검증도 함께 고친다. */
export const SUMMARY_VERSION = 1;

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

export interface PlaceCountSummary {
  version: typeof SUMMARY_VERSION;
  /** 출발일과 마지막 날을 포함한 여행 일수 */
  day_count: number;
  /** 하루 활동 가능 분 (11:00~17:00이면 360) */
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
  /** 분류별 담은 장소 수 (많은 순) */
  categories: { category: string; count: number }[];
  days: PlaceCountDaySummary[];
  unscheduled: UnscheduledPlaceSummary[];
}

/** 분류 문자열 상한. 서버 검증과 같은 값을 쓴다. */
export const MAX_CATEGORY_LENGTH = 40;
/** 서버가 받는 여행 일수 상한 */
export const MAX_DAYS = 30;
/** 서버가 받는 담은 장소 수 상한 */
export const MAX_PLACES = 100;
/** 서버가 받는 분류 종류 상한 */
export const MAX_CATEGORIES = 30;
/** 서버가 받는 요청 본문 바이트 상한 */
export const MAX_BODY_BYTES = 16 * 1024;
