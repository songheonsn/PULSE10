/**
 * 퍼널 이벤트 7개의 이름과 함께 남기는 값 (docs/analytics.md).
 *
 * 값에는 개수·도시 이름·결과 코드·여행 ID(무작위)만 넣는다. 장소 이름, 여행 날짜, 화면에 보이는 오류 문구는 넣지 않는다.
 */
import type { ScheduleErrorCode, SavedTripCard, TripDraft, Uuid } from "@/types";
import { isInSouthKorea } from "@/lib/places/region";
import { getDayCount } from "@/lib/trip";

/** 동선을 만들지 못한 이유. STORAGE는 계산은 됐지만 브라우저에 기록하지 못해 일정을 볼 수 없었던 경우 */
export type RouteFailureReason = ScheduleErrorCode | "STORAGE";

export interface AnalyticsEvents {
  /** 화면에 들어옴. 유입 경로(referrer·utm)는 PostHog가 붙인다. */
  page_viewed: { screen: string };
  /** S1을 마치고 S2로 감 */
  trip_info_submitted: { trip_id: Uuid; city: string; is_domestic: boolean; nights: number; party_size: number };
  /** S2에서 장소를 담음. place_count는 담은 뒤의 개수 */
  place_added: { trip_id: Uuid; place_count: number };
  /** S2 '동선 만들기'의 결과. 실패하면 failure_reason이 있고 excluded_count는 없다. */
  route_generated: {
    trip_id: Uuid;
    success: boolean;
    is_domestic: boolean;
    place_count: number;
    excluded_count: number | null;
    failure_reason: RouteFailureReason | null;
  };
  /** S4 '동선 다시 짜기' 또는 S5 '수정 완료'가 일정에 반영됨 */
  itinerary_edited: { trip_id: Uuid; edit_type: "rebuild" | "manual" };
  /** 저장 성공 */
  itinerary_saved: { trip_id: Uuid; place_count: number; day_count: number };
  /** S7에서 저장한 일정을 다시 엶. '다시 확인'인지는 PostHog에서 minutes_since_saved로 거른다. */
  saved_trip_opened: { trip_id: Uuid; minutes_since_saved: number };
}

export type AnalyticsEventName = keyof AnalyticsEvents;

const SCREENS: Record<string, string> = {
  "/": "home",
  "/trip/new": "S1",
  "/trip/places": "S2",
  "/trip/review": "S3",
  "/trip/edit-places": "S4",
  "/trip/edit": "S5",
  "/trip/result": "S6",
  "/trips": "S7",
};

export function screenOf(pathname: string): string {
  return SCREENS[pathname] ?? "other";
}

const isDomestic = ({ trip }: TripDraft) => isInSouthKorea({ lat: trip.city_lat, lng: trip.city_lng });
const dayCountOf = ({ trip }: TripDraft) => getDayCount(trip.start_date, trip.end_date);

export function tripInfoSubmitted(draft: TripDraft): AnalyticsEvents["trip_info_submitted"] {
  return {
    trip_id: draft.trip.id,
    city: draft.trip.city_name,
    is_domestic: isDomestic(draft),
    nights: dayCountOf(draft) - 1,
    party_size: draft.trip.party_size,
  };
}

/** 성공이면 결과 초안을, 실패면 요청한 초안과 이유를 넘긴다. */
export function routeGenerated(
  draft: TripDraft,
  failure: RouteFailureReason | null = null,
): AnalyticsEvents["route_generated"] {
  const placeCount = draft.trip_places.length;
  return {
    trip_id: draft.trip.id,
    success: failure === null,
    is_domestic: isDomestic(draft),
    place_count: placeCount,
    excluded_count: failure === null ? placeCount - draft.itinerary_items.length : null,
    failure_reason: failure,
  };
}

export function itinerarySaved(draft: TripDraft): AnalyticsEvents["itinerary_saved"] {
  return { trip_id: draft.trip.id, place_count: draft.trip_places.length, day_count: dayCountOf(draft) };
}

export function savedTripOpened(
  card: Pick<SavedTripCard, "trip_id" | "saved_at">,
  now: Date = new Date(),
): AnalyticsEvents["saved_trip_opened"] {
  const elapsed = Math.floor((now.getTime() - Date.parse(card.saved_at)) / 60_000);
  // 기기 시각을 되돌렸거나 저장 시각을 읽지 못하면 0으로 둬 '다시 확인'으로 세지 않는다.
  return { trip_id: card.trip_id, minutes_since_saved: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0 };
}
