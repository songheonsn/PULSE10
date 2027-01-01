/**
 * 카카오 로컬 API·Google Places API (New) 호출. 서버 전용.
 * 비밀 키(KAKAO_REST_API_KEY, GOOGLE_MAPS_API_KEY)는 서버 환경 변수에서만 읽고 응답·오류 문구에 넣지 않는다.
 *
 * 사용하는 API (2026-12 공식 문서·현재 키로 확인)
 * - 카카오 키워드로 장소 검색 GET /v2/local/search/keyword.json: size 최대 15, radius 최대 20000m라 rect로 범위를 준다.
 *   응답에 운영시간 필드가 없다.
 * - 카카오 주소 검색 GET /v2/local/search/address.json: address_type REGION(지명)만 여행지로 쓴다.
 * - Google Text Search (New) POST /v1/places:searchText: pageSize 최대 20, locationRestriction은 사각형만.
 *   regularOpeningHours를 field mask에 넣으면 Enterprise 요금 등급이 된다.
 * - Google Autocomplete (New) POST /v1/places:autocomplete + Place Details (New) GET /v1/places/{id}:
 *   같은 세션 토큰으로 묶어 세션 요금으로 청구된다. 자동완성은 좌표를 주지 않아 선택한 뒤 상세를 부른다.
 * - Google 구버전 Places API·Geocoding API는 현재 키에서 쓸 수 없어 사용하지 않는다.
 */
import "server-only";
import type { CitySelection, IsoTimestamp, Place } from "@/types";
import { searchBoundsAround } from "../region";
import type { CitySearchItem, SearchErrorCode } from "../types";
import { localFirst } from "./local-first";
import {
  fromGoogleCityDetails,
  fromGooglePlace,
  fromGoogleSuggestion,
  fromKakaoPlace,
  fromKakaoRegion,
  uniqueByProviderId,
  type GooglePlace,
  type GoogleSuggestion,
  type KakaoAddressDocument,
  type KakaoKeywordDocument,
} from "./normalize";

/** 검색 실패. message는 화면에 그대로 보여 줄 수 있는 문구다(키·내부 응답을 넣지 않는다). */
/** 여행지 좌표를 받지 못함. 이 서버가 정한 문구라 응답에 그대로 보낸다(다른 여행지를 고르게 안내). */
export const CITY_COORDINATES_MISSING_MESSAGE = "여행지 위치를 받지 못했어요. 다른 여행지를 골라 주세요.";

export class SearchError extends Error {
  readonly code: SearchErrorCode;
  /** 서버 로그용 원인. 화면에 보내지 않는다. */
  readonly detail?: string;

  constructor(code: SearchErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "SearchError";
    this.code = code;
    this.detail = detail;
  }
}

const TIMEOUT_MS = 6000;
/** 한 번에 돌려줄 장소 수 (카카오 size 최대 15에 맞춘다) */
export const PLACE_RESULT_LIMIT = 15;
const CITY_RESULT_LIMIT = 8;

const KAKAO_BASE = "https://dapi.kakao.com/v2/local/search";
const GOOGLE_BASE = "https://places.googleapis.com/v1";

const GOOGLE_PLACE_FIELDS = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryTypeDisplayName",
  "places.regularOpeningHours",
].join(",");

/** 여행지 자동완성에서 고를 장소 유형 (최대 5개) */
const GOOGLE_CITY_TYPES = ["locality", "administrative_area_level_1", "administrative_area_level_2", "colloquial_area"];

function readKey(name: "KAKAO_REST_API_KEY" | "GOOGLE_MAPS_API_KEY"): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function hasKakaoKey(): boolean {
  return readKey("KAKAO_REST_API_KEY") !== null;
}
export function hasGoogleKey(): boolean {
  return readKey("GOOGLE_MAPS_API_KEY") !== null;
}

function requireKey(name: "KAKAO_REST_API_KEY" | "GOOGLE_MAPS_API_KEY", label: string): string {
  const key = readKey(name);
  if (!key) {
    throw new SearchError("NOT_CONFIGURED", `${label} 검색이 설정되지 않았습니다. 서버의 ${name} 환경 변수를 확인해 주세요.`);
  }
  return key;
}

/** 제한 시간 안에 JSON을 받는다. HTTP 오류·시간 초과·형식 오류는 PROVIDER_ERROR(429는 RATE_LIMITED) */
async function fetchJson<T>(label: string, url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new SearchError(
      "PROVIDER_ERROR",
      timedOut ? `${label} 응답이 늦어 검색하지 못했습니다.` : `${label}에 연결하지 못했습니다.`,
      String(error),
    );
  }
  if (!response.ok) {
    const body = (await response.text().catch(() => "")).slice(0, 300);
    if (response.status === 429) {
      throw new SearchError("RATE_LIMITED", `${label} 호출 한도를 넘었습니다. 잠시 후 다시 검색해 주세요.`, body);
    }
    throw new SearchError("PROVIDER_ERROR", `${label} 검색에 실패했습니다. (HTTP ${response.status})`, body);
  }
  try {
    return (await response.json()) as T;
  } catch (error) {
    throw new SearchError("PROVIDER_ERROR", `${label} 응답을 읽지 못했습니다.`, String(error));
  }
}

function isoNow(): IsoTimestamp {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

// ─── 장소 검색 (F-02) ────────────────────────────────────────

/** 국내 여행지 안에서 키워드로 장소를 찾는다 (카카오). 옆 지역보다 여행지 안의 장소를 먼저 둔다. */
export async function searchKakaoPlaces(query: string, city: CitySelection): Promise<Place[]> {
  const key = requireKey("KAKAO_REST_API_KEY", "카카오 장소");
  const { low, high } = searchBoundsAround(city);
  const params = new URLSearchParams({
    query,
    rect: [low.lng, low.lat, high.lng, high.lat].map((v) => v.toFixed(6)).join(","),
    size: String(PLACE_RESULT_LIMIT),
    sort: "accuracy",
  });
  const data = await fetchJson<{ documents?: KakaoKeywordDocument[] }>("카카오 장소", `${KAKAO_BASE}/keyword.json?${params}`, {
    headers: { Authorization: `KakaoAK ${key}` },
  });
  const fetchedAt = isoNow();
  const documents = localFirst(data.documents ?? [], query, city.name);
  const places = documents.flatMap((doc) => fromKakaoPlace(doc, fetchedAt) ?? []);
  return uniqueByProviderId(places).slice(0, PLACE_RESULT_LIMIT);
}

/** 해외 여행지 안에서 키워드로 장소를 찾는다 (Google Text Search). */
export async function searchGooglePlaces(query: string, city: CitySelection): Promise<Place[]> {
  const key = requireKey("GOOGLE_MAPS_API_KEY", "Google 장소");
  const { low, high } = searchBoundsAround(city);
  const data = await fetchJson<{ places?: GooglePlace[] }>("Google 장소", `${GOOGLE_BASE}/places:searchText`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": GOOGLE_PLACE_FIELDS,
    },
    body: JSON.stringify({
      textQuery: query,
      languageCode: "ko",
      pageSize: PLACE_RESULT_LIMIT,
      locationRestriction: {
        rectangle: {
          low: { latitude: low.lat, longitude: low.lng },
          high: { latitude: high.lat, longitude: high.lng },
        },
      },
    }),
  });
  const fetchedAt = isoNow();
  const places = (data.places ?? []).flatMap((place) => fromGooglePlace(place, fetchedAt) ?? []);
  return uniqueByProviderId(places).slice(0, PLACE_RESULT_LIMIT);
}

// ─── 여행지 검색 (F-01) ──────────────────────────────────────

/** 국내 지명 (카카오 주소 검색의 REGION). 좌표가 함께 온다. */
export async function searchKakaoRegions(query: string): Promise<CitySearchItem[]> {
  const key = requireKey("KAKAO_REST_API_KEY", "카카오 여행지");
  const params = new URLSearchParams({ query, size: "10" });
  const data = await fetchJson<{ documents?: KakaoAddressDocument[] }>("카카오 여행지", `${KAKAO_BASE}/address.json?${params}`, {
    headers: { Authorization: `KakaoAK ${key}` },
  });
  return (data.documents ?? []).flatMap((doc) => fromKakaoRegion(doc) ?? []).slice(0, CITY_RESULT_LIMIT);
}

/** 국내외 도시 자동완성 (Google). 좌표가 없어 고를 때 resolveGoogleCity를 부른다. */
export async function searchGoogleCities(query: string, sessionToken: string | null): Promise<CitySearchItem[]> {
  const key = requireKey("GOOGLE_MAPS_API_KEY", "Google 여행지");
  const data = await fetchJson<{ suggestions?: GoogleSuggestion[] }>("Google 여행지", `${GOOGLE_BASE}/places:autocomplete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      input: query,
      languageCode: "ko",
      includedPrimaryTypes: GOOGLE_CITY_TYPES,
      ...(sessionToken ? { sessionToken } : {}),
    }),
  });
  return (data.suggestions ?? []).flatMap((s) => fromGoogleSuggestion(s) ?? []).slice(0, CITY_RESULT_LIMIT);
}

/** Google 자동완성에서 고른 도시의 이름·좌표 (Place Details). 같은 세션 토큰으로 자동완성 세션을 끝낸다. */
export async function resolveGoogleCity(placeId: string, sessionToken: string | null): Promise<CitySelection> {
  const key = requireKey("GOOGLE_MAPS_API_KEY", "Google 여행지");
  const params = new URLSearchParams({ languageCode: "ko" });
  if (sessionToken) params.set("sessionToken", sessionToken);
  const data = await fetchJson<GooglePlace>(
    "Google 여행지",
    `${GOOGLE_BASE}/places/${encodeURIComponent(placeId)}?${params}`,
    { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "id,displayName,location" } },
  );
  const city = fromGoogleCityDetails(data);
  if (!city) throw new SearchError("PROVIDER_ERROR", CITY_COORDINATES_MISSING_MESSAGE);
  return city;
}
