/**
 * 연동 규격 타입 — docs/contracts.md의 "공통 데이터"를 따른다.
 * 세 담당 범위가 주고받는 형태이므로, 바꿀 때는 이 값을 읽거나 제공하는 담당자와 검토한다.
 */
import type {
  IsoTimestamp,
  ItineraryItem,
  LocalDate,
  LocalTime,
  Place,
  PlaceCountStatus,
  TravelMode,
  Trip,
  TripPlace,
  Uuid,
} from "./schema";

/** 편집 중인 여행 초안. 각 행의 키는 docs/schema.md를 따른다. */
export interface TripDraft {
  /** 여행 한 개 */
  trip: Trip;
  /** 담은 목록에 연결된 장소 정보 */
  places: Place[];
  /** 관계·핀 목록 */
  trip_places: TripPlace[];
  /** 현재 방문 순서 */
  itinerary_items: ItineraryItem[];
}

/** 계산·저장 실패 코드 (docs/contracts.md "자동 생성과 수동 편집") */
export type ScheduleErrorCode =
  | "NO_FEASIBLE_ROUTE"
  | "ROUTING_UNAVAILABLE"
  | "INVALID_EDIT"
  | "SAVE_FAILED";

/**
 * 계산·저장 결과. 실패하면 호출한 화면이 이전 초안과 입력을 유지한다.
 * `if (result.ok) { result.draft } else { result.code }` 형태로 분기한다.
 */
export type ScheduleResult =
  | { ok: true; draft: TripDraft }
  | { ok: false; code: ScheduleErrorCode; message: string };

/** 순서 수정: to_seq는 이동 후 목록의 1부터 시작하는 위치 */
export interface ManualMoveEdit {
  kind: "move";
  trip_place_id: Uuid;
  to_day_no: number;
  to_seq: number;
}

/** 방문 시각 수정 */
export interface ManualTimeEdit {
  kind: "time";
  trip_place_id: Uuid;
  arrive_time: LocalTime;
}

/** S5 수동 수정 입력 (applyManualEdit) */
export type ManualEdit = ManualMoveEdit | ManualTimeEdit;

/** 구간 이동 결과 (getTravelLeg) */
export interface TravelLeg {
  travel_mode: TravelMode;
  travel_minutes: number;
}

/** getTravelLeg에 넘기는 출발지·목적지 좌표 */
export interface LatLng {
  lat: number;
  lng: number;
}

/** AI 장소 수 판단 응답 형태 (F-06) */
export interface PlaceCountAssessment {
  status: PlaceCountStatus;
  message: string | null;
}

/** S7 내 일정 카드 */
export interface SavedTripCard {
  trip_id: Uuid;
  city_name: string;
  start_date: LocalDate;
  end_date: LocalDate;
  party_size: number;
  day_count: number;
  place_count: number;
  pin_count: number;
  saved_at: IsoTimestamp;
}
