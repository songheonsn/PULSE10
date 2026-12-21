/**
 * 장소·여행지 검색 서비스 (F-01·F-02). 서버 전용, 검색 API 라우트가 부른다.
 * - 장소: 여행지 좌표로 제공자를 고른다. 국내는 카카오, 해외는 Google (selectPlaceProvider)
 * - 여행지: 국내 지명은 카카오, 해외 도시는 Google 자동완성
 * - 같은 검색은 10분 동안 캐시하고, 동시에 들어온 같은 검색은 한 번만 부른다.
 * - 개발용 목록은 PLACE_SEARCH_PROVIDER=dev를 명시했을 때만 쓴다. 키가 없다고 몰래 개발용 목록으로 바꾸지 않는다.
 */
import "server-only";
import type { CitySelection, Place } from "@/types";
import { searchDevCities, searchDevPlaces } from "../../dev/dev-search-catalog";
import { selectPlaceProvider } from "../region";
import type { CitySearchItem, PlaceSearchSource } from "../types";
import {
  hasGoogleKey,
  hasKakaoKey,
  resolveGoogleCity,
  searchGoogleCities,
  searchGooglePlaces,
  searchKakaoPlaces,
  searchKakaoRegions,
  SearchError,
} from "./providers";
import { TtlCache } from "./request-guard";

const CACHE_TTL_MS = 10 * 60 * 1000;

/** PLACE_SEARCH_PROVIDER=dev이고 운영 빌드가 아니면 개발용 목록을 쓴다. */
export function isDevSearchMode(): boolean {
  return process.env.PLACE_SEARCH_PROVIDER?.trim().toLowerCase() === "dev" && process.env.NODE_ENV !== "production";
}

/** 검색어 비교용: 앞뒤 공백 제거, 연속 공백 하나로, 소문자 */
export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

const placeCache = new TtlCache<{ source: PlaceSearchSource; places: Place[] }>(CACHE_TTL_MS, 500);
const cityCache = new TtlCache<CitySearchItem[]>(CACHE_TTL_MS, 300);
const cityResolveCache = new TtlCache<CitySelection>(60 * 60 * 1000, 300);

/** 여행지 안에서 키워드로 장소를 찾는다. fetched_at은 지도 API를 실제로 조회한 시각이다(캐시면 그때 시각). */
export async function searchPlacesOnServer(
  query: string,
  city: CitySelection,
): Promise<{ source: PlaceSearchSource; places: Place[] }> {
  if (isDevSearchMode()) return { source: "dev", places: searchDevPlaces(query, city) };

  const provider = selectPlaceProvider(city);
  // 좌표를 약 10m 단위로 맞춰 같은 여행지의 같은 검색을 한 캐시로 모은다.
  const key = `${provider}|${city.lat.toFixed(4)},${city.lng.toFixed(4)}|${normalizeQuery(query)}`;
  return placeCache.getOrLoad(key, async () => ({
    source: provider,
    places: provider === "kakao" ? await searchKakaoPlaces(query, city) : await searchGooglePlaces(query, city),
  }));
}

/** 이름이 같은 Google 결과 중 대한민국 도시인지 (자동완성 설명이 한국어로 온다) */
function isKoreanSuggestion(item: CitySearchItem): boolean {
  return /대한민국|south korea|republic of korea/i.test(item.description);
}

/**
 * 국내외 여행지 후보. 카카오 지명(좌표 포함)을 먼저, Google 해외 도시를 뒤에 둔다.
 * 카카오가 국내 지명을 찾았으면 Google의 대한민국 결과는 겹치므로 뺀다(영문 'jeju'처럼 카카오가 못 찾으면 남긴다).
 * 한쪽만 실패하면 나머지 결과를 돌려주고, 둘 다 실패하면 오류를 낸다.
 */
export async function searchCitiesOnServer(query: string, sessionToken: string | null): Promise<CitySearchItem[]> {
  if (isDevSearchMode()) return searchDevCities(query);

  const useKakao = hasKakaoKey();
  const useGoogle = hasGoogleKey();
  if (!useKakao && !useGoogle) {
    throw new SearchError("NOT_CONFIGURED", "여행지 검색이 설정되지 않았습니다. 서버의 KAKAO_REST_API_KEY·GOOGLE_MAPS_API_KEY를 확인해 주세요.");
  }

  return cityCache.getOrLoad(normalizeQuery(query), async () => {
    const [kakao, google] = await Promise.allSettled([
      useKakao ? searchKakaoRegions(query) : Promise.resolve([]),
      useGoogle ? searchGoogleCities(query, sessionToken) : Promise.resolve([]),
    ]);
    if (kakao.status === "rejected" && google.status === "rejected") throw kakao.reason;
    for (const failed of [kakao, google]) {
      if (failed.status === "rejected") console.warn("[city-search] 한쪽 제공자 실패:", describeError(failed.reason));
    }
    const domestic = kakao.status === "fulfilled" ? kakao.value : [];
    const overseas = google.status === "fulfilled" ? google.value : [];
    const merged = [...domestic, ...(domestic.length > 0 ? overseas.filter((item) => !isKoreanSuggestion(item)) : overseas)];
    return merged.slice(0, 10);
  });
}

/** Google 자동완성에서 고른 여행지의 좌표 */
export async function resolveCityOnServer(placeId: string, sessionToken: string | null): Promise<CitySelection> {
  if (isDevSearchMode()) throw new SearchError("BAD_REQUEST", "개발용 여행지는 좌표가 이미 들어 있습니다.");
  return cityResolveCache.getOrLoad(placeId, () => resolveGoogleCity(placeId, sessionToken));
}

/** 서버 로그용 (키는 오류에 들어가지 않는다) */
export function describeError(error: unknown): string {
  if (error instanceof SearchError) return `${error.code}: ${error.message}${error.detail ? ` / ${error.detail}` : ""}`;
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
