/**
 * 카카오·Google 응답을 공통 데이터 형태(Place, CitySearchItem, CitySelection)로 바꾼다. 서버 전용.
 * - places.id는 UUID여야 하므로 "제공자:식별자"에서 항상 같은 UUID를 만든다(UUID v5 형식, SHA-1).
 *   같은 장소를 다시 검색해도 같은 id가 나와 addPlace의 중복 방지가 그대로 작동한다.
 * - provider_place_id에는 지도 API의 식별자를 그대로 둔다.
 * - 운영시간은 제공자가 준 값만 변환한다. 카카오 키워드 검색 응답에는 운영시간이 없으므로 null이다.
 */
import "server-only";
import { createHash } from "node:crypto";
import type { CitySelection, IsoTimestamp, Place, Uuid } from "@/types";
import { fromGoogleOpeningHours, type GoogleOpeningHours } from "../opening-hours";
import type { LivePlaceProvider } from "../region";
import type { CitySearchItem } from "../types";

/** 이름 기반 UUID (v5 형식). 같은 입력이면 항상 같은 값 */
export function stablePlaceUuid(provider: LivePlaceProvider, providerPlaceId: string): Uuid {
  const bytes = createHash("sha1").update(`pulse10-place:${provider}:${providerPlaceId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const DEFAULT_CATEGORY = "장소";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function coordinate(value: unknown, limit: number): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

// ─── 카카오 로컬 API ───────────────────────────────────────────

/** 키워드로 장소 검색 응답의 documents[] 중 쓰는 필드 */
export interface KakaoKeywordDocument {
  id?: string;
  place_name?: string;
  category_name?: string;
  category_group_name?: string;
  address_name?: string;
  road_address_name?: string;
  /** 경도 */
  x?: string;
  /** 위도 */
  y?: string;
}

/** "여행 > 관광,명소 > 해수욕장,해변" → "해수욕장,해변" (가장 구체적인 분류) */
function kakaoCategory(doc: KakaoKeywordDocument): string {
  const segments = text(doc.category_name)
    .split(">")
    .map((s) => s.trim())
    .filter(Boolean);
  return segments[segments.length - 1] || text(doc.category_group_name) || DEFAULT_CATEGORY;
}

/** 카카오 키워드 검색 결과 한 건 → Place. 식별자·이름·좌표가 없으면 null */
export function fromKakaoPlace(doc: KakaoKeywordDocument, fetchedAt: IsoTimestamp): Place | null {
  const providerId = text(doc.id);
  const name = text(doc.place_name);
  const lat = coordinate(doc.y, 90);
  const lng = coordinate(doc.x, 180);
  if (!providerId || !name || lat === null || lng === null) return null;
  return {
    id: stablePlaceUuid("kakao", providerId),
    provider_place_id: providerId,
    name,
    category: kakaoCategory(doc),
    address: text(doc.road_address_name) || text(doc.address_name),
    lat,
    lng,
    // 카카오 로컬 API(키워드 검색)는 운영시간을 제공하지 않는다. 임의로 채우지 않는다.
    opening_hours: null,
    fetched_at: fetchedAt,
  };
}

/** 주소 검색 응답의 documents[] 중 쓰는 필드 */
export interface KakaoAddressDocument {
  address_name?: string;
  /** REGION(지명) / ROAD(도로명) / REGION_ADDR(지번 주소) / ROAD_ADDR(도로명 주소) */
  address_type?: string;
  x?: string;
  y?: string;
  address?: {
    region_1depth_name?: string;
    region_2depth_name?: string;
    region_3depth_name?: string;
  } | null;
}

/** 카카오 주소 검색 결과 중 지명(REGION) → 여행지 후보. 상세 주소·좌표 없음은 제외(null) */
export function fromKakaoRegion(doc: KakaoAddressDocument): CitySearchItem | null {
  if (doc.address_type !== "REGION") return null;
  const fullName = text(doc.address_name);
  const lat = coordinate(doc.y, 90);
  const lng = coordinate(doc.x, 180);
  if (!fullName || lat === null || lng === null) return null;
  const region = doc.address ?? {};
  const name =
    text(region.region_3depth_name) || text(region.region_2depth_name) || text(region.region_1depth_name) || fullName;
  return {
    source: "kakao",
    id: `kakao-region:${fullName}`,
    name,
    description: `대한민국 ${fullName}`,
    city: { name, lat, lng },
  };
}

// ─── Google Places API (New) ─────────────────────────────────

/** Text Search(New) places[] 중 쓰는 필드 (요청 field mask와 맞춘다) */
export interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  primaryTypeDisplayName?: { text?: string };
  regularOpeningHours?: GoogleOpeningHours;
}

/** Google 장소 한 건 → Place. 식별자·이름·좌표가 없으면 null */
export function fromGooglePlace(place: GooglePlace, fetchedAt: IsoTimestamp): Place | null {
  const providerId = text(place.id);
  const name = text(place.displayName?.text);
  const lat = coordinate(place.location?.latitude, 90);
  const lng = coordinate(place.location?.longitude, 180);
  if (!providerId || !name || lat === null || lng === null) return null;
  return {
    id: stablePlaceUuid("google", providerId),
    provider_place_id: providerId,
    name,
    category: text(place.primaryTypeDisplayName?.text) || DEFAULT_CATEGORY,
    address: text(place.formattedAddress),
    lat,
    lng,
    opening_hours: fromGoogleOpeningHours(place.regularOpeningHours),
    fetched_at: fetchedAt,
  };
}

/** Autocomplete(New) suggestions[] 중 쓰는 필드 */
export interface GoogleSuggestion {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
  };
}

/** Google 자동완성 한 건 → 여행지 후보. 좌표는 선택할 때 Place Details로 받는다. */
export function fromGoogleSuggestion(suggestion: GoogleSuggestion): CitySearchItem | null {
  const prediction = suggestion.placePrediction;
  const id = text(prediction?.placeId);
  const name = text(prediction?.structuredFormat?.mainText?.text) || text(prediction?.text?.text);
  if (!id || !name) return null;
  return {
    source: "google",
    id,
    name,
    description: text(prediction?.structuredFormat?.secondaryText?.text),
    city: null,
  };
}

/** Place Details(New) 응답 → 고른 여행지. 이름·좌표가 없으면 null */
export function fromGoogleCityDetails(place: GooglePlace): CitySelection | null {
  const name = text(place.displayName?.text);
  const lat = coordinate(place.location?.latitude, 90);
  const lng = coordinate(place.location?.longitude, 180);
  if (!name || lat === null || lng === null) return null;
  return { name, lat, lng };
}

/** 같은 provider_place_id가 여러 번 오면 처음 것만 남긴다. */
export function uniqueByProviderId(places: Place[]): Place[] {
  const seen = new Set<string>();
  return places.filter((p) => (seen.has(p.provider_place_id) ? false : (seen.add(p.provider_place_id), true)));
}
