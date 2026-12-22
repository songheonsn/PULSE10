/**
 * 이동시간 조회 API(/api/travel/legs)의 요청·응답 형태. 브라우저와 서버가 함께 쓴다.
 *
 * - 한 요청은 좌표 목록(points)과 그 사이 구간(pairs: [출발 인덱스, 도착 인덱스])을 받는다.
 *   F-13·확정 단계의 구간 하나도, F-05·F-14의 계획용 여러 구간도 같은 형태로 보낸다.
 * - 출발 일시는 여행지 현지 시각 "YYYY-MM-DDTHH:MM"이다. 서버가 좌표의 시간대로 UTC로 바꾼다.
 * - legs[k]는 pairs[k]의 결과다. null은 "제공자가 경로를 찾지 못함"이며 추정값으로 채우지 않는다.
 */
import type { LatLng, TravelLeg } from "@/types";

/**
 * 요청하는 이동수단.
 * - auto: 서버 규칙으로 고른다. 국내·해외 모두 직선 1km 이하면 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차
 *   (국내: 도보·대중교통 카카오맵, 자동차 카카오모빌리티 / 해외: 모두 Google). 다음 수단으로 넘어가는 것은 "경로 없음" 응답뿐이다.
 * - walk / transit / car: 그 수단만 조회하고 다른 수단으로 바꾸지 않는다. 지원하지 않는 지역이면 UNSUPPORTED_MODE.
 */
export type TravelModeRequest = "auto" | "walk" | "transit" | "car";
export const TRAVEL_MODE_REQUESTS: readonly TravelModeRequest[] = ["auto", "walk", "transit", "car"];

/**
 * 조회 정밀도.
 * - plan: 동선 후보를 고를 때. 시각에 덜 민감한 값(교통 미반영 자동차, 다중 목적지)을 써서 호출 수와 비용을 줄인다.
 * - exact: 확정 일정·수동 재계산. 실제 출발 시각을 넣어 조회한다.
 */
export type TravelQuality = "plan" | "exact";

export interface TravelLegsRequest {
  points: LatLng[];
  pairs: [number, number][];
  /** 여행지 현지 출발 일시 YYYY-MM-DDTHH:MM */
  departure: string;
  quality: TravelQuality;
  mode?: TravelModeRequest;
}

/** 실제 이동 정보 출처. dev_estimate는 개발용 어림값(실제 경로 아님) */
export type TravelDataSource = "live" | "dev_estimate";

/**
 * 출발 시각 반영 방식.
 * - scheduled: 요청한 날짜·시각 그대로 조회
 * - same_weekday: 대중교통 시간표가 아직 없는 먼 날짜라 같은 요일·같은 현지 시각(가까운 날짜)으로 조회
 * - current_traffic: 조회 시점 기준. 출발 시각이 이미 지났거나 계획 단계인 카카오 자동차(길찾기·다중 목적지)와,
 *   출발 시각을 받지 않는 카카오맵 국내 대중교통(여행 당일 시간표 미반영)
 * - time_independent: 시각을 쓰지 않는 조회(국내·해외 도보, 교통 미반영 자동차, 같은 위치)
 */
export type DepartureBasis = "scheduled" | "same_weekday" | "current_traffic" | "time_independent";

export interface ResolvedLeg extends TravelLeg {
  /** local: 출발지와 도착지가 5m 이내라 0분 도보 (외부 조회 없음) */
  provider: "kakao" | "google" | "dev" | "local";
  basis: DepartureBasis;
}

export interface TravelUsage {
  /** 이번 요청에서 실제로 외부 API에 보낸 HTTP 요청 수 */
  upstream_requests: number;
  /** 과금 단위 수(Google: 경로·행렬 요소, 카카오모빌리티·카카오맵: 요청) */
  billable_units: number;
  /** 같은 요청 안의 중복 구간·같은 위치(5m 이내)라 외부 호출 없이 채운 구간 수. 요청 사이 캐시는 두지 않는다. */
  deduplicated: number;
}

export interface TravelLegsSuccess {
  ok: true;
  source: TravelDataSource;
  legs: (ResolvedLeg | null)[];
  usage: TravelUsage;
}

export type TravelErrorCode =
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "RATE_LIMITED"
  | "NOT_CONFIGURED"
  | "UNSUPPORTED_MODE"
  | "PROVIDER_ERROR";

export interface TravelLegsFailure {
  ok: false;
  code: TravelErrorCode;
  message: string;
}

export type TravelLegsResponse = TravelLegsSuccess | TravelLegsFailure;

/** 요청 한 번의 상한. 장소 25곳까지 한 번에 계획할 수 있다. */
export const MAX_POINTS = 25;
export const MAX_PAIRS = 160;
