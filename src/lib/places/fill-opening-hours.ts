/**
 * 동선을 계산하기 직전에 담은 국내 장소의 운영시간을 채운다 (F-05·F-14). 브라우저 전용.
 * 카카오 검색은 운영시간을 주지 않아 한국관광공사 정보로 보충한다. 해외 장소는 Google 검색 결과를 그대로 쓴다.
 * 계절·공휴일에 따라 달라지므로 여행 날짜가 바뀌었을 수 있는 계산 시점마다 다시 채운다(서버가 하루 동안 기억한다).
 * 조회에 실패하면 원래 값을 두고 계산을 계속한다. 운영시간이 없다는 이유로 동선 생성을 막지 않는다.
 */
import type { TripDraft } from "@/types";
import { MAX_OPENING_HOURS_PLACES, type OpeningHoursRequest, type OpeningHoursResponse } from "./opening-hours-types";
import { isInSouthKorea } from "./region";

const TIMEOUT_MS = 10_000;

async function requestOpeningHours(body: OpeningHoursRequest): Promise<OpeningHoursResponse> {
  const response = await fetch("/api/places/opening-hours", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return (await response.json()) as OpeningHoursResponse;
}

export async function fillOpeningHours(
  draft: TripDraft,
  request: ((body: OpeningHoursRequest) => Promise<OpeningHoursResponse>) | null = typeof window === "undefined" ? null : requestOpeningHours,
): Promise<TripDraft> {
  const listed = new Set(draft.trip_places.map((tp) => tp.place_id));
  const places = draft.places
    .filter((place) => listed.has(place.id) && isInSouthKorea(place))
    .slice(0, MAX_OPENING_HOURS_PLACES)
    .map(({ id, name, address, lat, lng }) => ({ id, name, address, lat, lng }));
  if (!request || places.length === 0) return draft;

  try {
    const result = await request({ start_date: draft.trip.start_date, end_date: draft.trip.end_date, places });
    if (!result.ok) return draft;
    const { hours } = result;
    return {
      ...draft,
      places: draft.places.map((place) => (Object.hasOwn(hours, place.id) ? { ...place, opening_hours: hours[place.id] } : place)),
    };
  } catch {
    return draft;
  }
}
