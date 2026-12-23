/**
 * 데이터 스키마 타입 — docs/schema.md의 테이블 5개와 필드 이름을 그대로 따른다.
 * 필드를 바꾸면 docs/schema.md와 docs/examples/busan-trip.json도 함께 고친다.
 *
 * 표기 규칙
 * - UUID, 타임스탬프(UTC ISO 8601), 날짜(YYYY-MM-DD), 시각(HH:MM)은 모두 문자열이다.
 * - 날짜·시각은 여행지 현지 기준이다.
 */

/** UUID 문자열 */
export type Uuid = string;
/** UTC ISO 8601 타임스탬프. 예: "2026-12-10T08:00:00Z" */
export type IsoTimestamp = string;
/** 현지 날짜 YYYY-MM-DD. 예: "2026-12-18" */
export type LocalDate = string;
/** 현지 시각 HH:MM. 예: "11:00" */
export type LocalTime = string;

/** users · 사용자 */
export interface User {
  id: Uuid;
  created_at: IsoTimestamp;
}

/** AI 장소 수 판단 결과 (F-06) */
export type PlaceCountStatus = "ok" | "too_few" | "too_many";

/** trips · 여행 */
export interface Trip {
  id: Uuid;
  user_id: Uuid;
  city_name: string;
  city_lat: number;
  city_lng: number;
  /** 출발일. 현지 날짜 */
  start_date: LocalDate;
  /** 마지막 날. start_date 이상 */
  end_date: LocalDate;
  /** 1 이상 */
  party_size: number;
  /** 하루 일정 시작·종료. 동선을 만들 때 자동으로 고른다(@/lib/day-hours DAY_WINDOWS). 만들기 전에는 "10:00"~"18:00" */
  day_start_time: LocalTime;
  day_end_time: LocalTime;
  /** 사용자가 넣은 첫날 관광 시작 시각. 없으면(null·생략) day_start_time을 따른다 */
  first_day_start_time?: LocalTime | null;
  /** 사용자가 넣은 마지막 날 관광 종료 시각. 없으면(null·생략) day_end_time을 따른다 */
  last_day_end_time?: LocalTime | null;
  place_count_status: PlaceCountStatus;
  /** 배너 문구. 표시할 문구가 없으면 null */
  place_count_message: string | null;
  /** 마지막 자동 생성·재구성 성공 시각. 생성 전에는 null */
  last_routed_at: IsoTimestamp | null;
  /** 마지막 저장 성공 시각. 저장 전에는 null */
  saved_at: IsoTimestamp | null;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

/** opening_hours의 요일 키 */
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** 운영시간 범위. 자정을 넘는 범위는 자정에서 나눠 저장한다. */
export interface OpeningTimeRange {
  opens_at: LocalTime;
  closes_at: LocalTime;
}

/**
 * 요일별 운영시간.
 * - 알려진 휴무일: 빈 배열 []
 * - 정보가 없는 요일: 키 생략
 */
export type OpeningHours = Partial<Record<Weekday, OpeningTimeRange[]>>;

/** places · 지도 장소 정보 */
export interface Place {
  id: Uuid;
  /** 지도 API의 장소 식별자 */
  provider_place_id: string;
  name: string;
  category: string;
  address: string;
  lat: number;
  lng: number;
  /** 운영시간 전체 정보가 없으면 null */
  opening_hours: OpeningHours | null;
  fetched_at: IsoTimestamp;
}

/** trip_places · 여행에 담은 장소 (담은 목록과 핀) */
export interface TripPlace {
  id: Uuid;
  trip_id: Uuid;
  place_id: Uuid;
  /** 1부터 시작하는 목록·마커 번호. 방문 순서가 아니다. */
  list_no: number;
  /** 핀: 자동 생성·재구성 결과에 반드시 포함 */
  is_pinned: boolean;
  /** 담은 시각. last_routed_at보다 늦으면 '새로 추가' */
  added_at: IsoTimestamp;
}

/** 이동 수단 */
export type TravelMode = "walk" | "subway" | "bus" | "car";

/** itinerary_items · 방문 일정 항목 */
export interface ItineraryItem {
  id: Uuid;
  trip_id: Uuid;
  /** trip_places.id. 여행 안에서 고유 */
  trip_place_id: Uuid;
  /** 1부터 시작하는 여행 일차 (start_date = 1일차) */
  day_no: number;
  /** 1부터 시작하는 그날 방문 순서 */
  seq: number;
  arrive_time: LocalTime;
  /** 양의 정수. 체류 종료는 day_end_time 이내 */
  stay_minutes: number;
  /** 바로 앞 장소에서 오는 교통수단. 그날 첫 항목은 null */
  travel_mode: TravelMode | null;
  /** 바로 앞 장소에서 오는 이동 분. 그날 첫 항목은 null */
  travel_minutes: number | null;
  /** 수동 수정 후 다시 계산된 항목 여부 */
  recalculated: boolean;
}
