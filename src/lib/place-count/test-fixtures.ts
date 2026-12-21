/**
 * F-06 테스트용 초안 생성 도우미 (테스트 전용, 앱 코드에서 쓰지 않는다).
 * 부산 샘플의 생성 전 여행 정보를 바탕으로 일수·장소를 바꿔 만든다.
 */
import { readFileSync } from "node:fs";
import type { OpeningHours, Place, TripDraft, TripPlace } from "@/types";

const sample = JSON.parse(readFileSync(new URL("../../../docs/examples/busan-trip.json", import.meta.url), "utf8"));

export interface FixturePlace {
  name?: string;
  category?: string;
  pinned?: boolean;
  opening_hours?: OpeningHours | null;
  /** 도시 중심에서 떨어진 정도(대략 km). 기본은 장소마다 조금씩 다르다. */
  offsetKm?: number;
}

let seq = 0;
function uuid(): string {
  seq += 1;
  return `00000000-0000-4000-8000-${String(900000000000 + seq).padStart(12, "0")}`;
}

export function makePlace(p: FixturePlace, i: number, city: { lat: number; lng: number }): Place {
  const km = p.offsetKm ?? 1 + (i % 4);
  const angle = (i * 137.5 * Math.PI) / 180;
  return {
    id: uuid(),
    provider_place_id: `fixture-${seq}`,
    name: p.name ?? `장소 ${i + 1}`,
    category: p.category ?? "관광지",
    address: "부산광역시 어딘가 123",
    lat: city.lat + (km / 111) * Math.cos(angle),
    lng: city.lng + (km / 91) * Math.sin(angle),
    opening_hours: p.opening_hours ?? null,
    fetched_at: "2026-12-10T08:00:00Z",
  };
}

/** start_date부터 dayCount일 여행에 places를 담은 생성 전 초안 */
export function makeDraft(dayCount: number, places: FixturePlace[], startDate = "2026-12-18"): TripDraft {
  const base = sample.before_generation.trip;
  const end = new Date(Date.parse(`${startDate}T00:00:00Z`) + (dayCount - 1) * 86_400_000).toISOString().slice(0, 10);
  const trip = { ...base, start_date: startDate, end_date: end };
  const placeRows = places.map((p, i) => makePlace(p, i, { lat: trip.city_lat, lng: trip.city_lng }));
  const tripPlaces: TripPlace[] = placeRows.map((place, i) => ({
    id: uuid(),
    trip_id: trip.id,
    place_id: place.id,
    list_no: i + 1,
    is_pinned: places[i].pinned ?? false,
    added_at: "2026-12-10T08:00:00Z",
  }));
  return { trip, places: placeRows, trip_places: tripPlaces, itinerary_items: [] };
}

export function many(count: number, place: FixturePlace = {}): FixturePlace[] {
  return Array.from({ length: count }, () => ({ ...place }));
}

/** 부산 샘플의 생성 전 초안 그대로 */
export function busanBeforeGeneration(): TripDraft {
  return structuredClone(sample.before_generation) as TripDraft;
}
