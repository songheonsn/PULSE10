/**
 * 임시 연결: 공통 장소 기능 (docs/contracts.md — F-01~F-06 제공)
 *   searchPlaces(query, city), addPlace(draft, place), removePlace(draft, tripPlaceId)
 *
 * S4(F-09)를 먼저 확인하기 위한 개발용 구현이다. F-02~F-04의 실제 함수가 들어오면
 * S4는 import 경로만 바꾸고, 이 파일은 지운다. 입력·출력 형태는 연동 규격을 따른다.
 * 검색 목록은 부산 샘플 장소와 개발용 장소(좌표는 대략값, 운영시간 미상)다.
 */
import type { IsoTimestamp, Place, TripDraft, TripPlace, Uuid } from "@/types";
import { busanSample } from "@/lib/sample";

const DEV_FETCHED_AT = "2026-12-10T08:00:00Z";

function devPlace(n: number, name: string, category: string, lat: number, lng: number): Place {
  return {
    id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`,
    provider_place_id: `dev-busan-${n}`,
    name,
    category,
    address: "부산광역시",
    lat,
    lng,
    opening_hours: null,
    fetched_at: DEV_FETCHED_AT,
  };
}

/** 개발용 검색 목록: 부산 샘플 6곳 + 추가 후보 */
const DEV_CATALOG: { city: string; place: Place }[] = [
  ...busanSample.generatedDraft.places,
  devPlace(1, "태종대", "관광지", 35.0532, 129.0866),
  devPlace(2, "해동용궁사", "관광지", 35.1883, 129.2233),
  devPlace(3, "용두산공원", "공원", 35.1006, 129.0326),
  devPlace(4, "국제시장", "시장", 35.1012, 129.0283),
  devPlace(5, "송도해수욕장", "관광지", 35.0758, 129.017),
  devPlace(6, "부산시민공원", "공원", 35.1681, 129.0573),
  devPlace(7, "동백섬", "관광지", 35.153, 129.152),
  devPlace(8, "전포카페거리", "카페거리", 35.1555, 129.064),
].map((place) => ({ city: "부산", place }));

function nowIso(): IsoTimestamp {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function newUuid(): Uuid {
  return crypto.randomUUID();
}

/** 이름·분류에 검색어가 들어간 장소. 빈 검색어는 빈 배열. */
export async function searchPlaces(query: string, city: string): Promise<Place[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return DEV_CATALOG.filter(
    (entry) =>
      entry.city === city &&
      (entry.place.name.toLowerCase().includes(q) || entry.place.category.toLowerCase().includes(q)),
  ).map((entry) => entry.place);
}

/** 장소를 담은 목록 끝에 추가한다. 같은 장소(provider_place_id)가 이미 있으면 초안을 그대로 돌려준다. */
export function addPlace(draft: TripDraft, place: Place): TripDraft {
  const existing = draft.places.find((p) => p.provider_place_id === place.provider_place_id);
  if (existing && draft.trip_places.some((tp) => tp.place_id === existing.id)) return draft;

  const now = nowIso();
  const tripPlace: TripPlace = {
    id: newUuid(),
    trip_id: draft.trip.id,
    place_id: existing?.id ?? place.id,
    list_no: draft.trip_places.reduce((max, tp) => Math.max(max, tp.list_no), 0) + 1,
    is_pinned: false,
    added_at: now,
  };
  return {
    ...draft,
    trip: { ...draft.trip, updated_at: now },
    places: existing ? draft.places : [...draft.places, place],
    trip_places: [...draft.trip_places, tripPlace],
  };
}

/**
 * 담은 장소를 뺀다. 연결 행과 그 일정 항목을 함께 지우고, 남은 목록 번호를 1부터 다시 매긴다.
 * 다른 연결이 없는 장소 정보는 초안에서 뺀다(장소 원본 저장소는 건드리지 않는다).
 */
export function removePlace(draft: TripDraft, tripPlaceId: Uuid): TripDraft {
  const target = draft.trip_places.find((tp) => tp.id === tripPlaceId);
  if (!target) return draft;

  const tripPlaces = draft.trip_places
    .filter((tp) => tp.id !== tripPlaceId)
    .sort((a, b) => a.list_no - b.list_no)
    .map((tp, i) => ({ ...tp, list_no: i + 1 }));
  const stillLinked = tripPlaces.some((tp) => tp.place_id === target.place_id);

  return {
    ...draft,
    trip: { ...draft.trip, updated_at: nowIso() },
    places: stillLinked ? draft.places : draft.places.filter((p) => p.id !== target.place_id),
    trip_places: tripPlaces,
    itinerary_items: draft.itinerary_items.filter((item) => item.trip_place_id !== tripPlaceId),
  };
}
