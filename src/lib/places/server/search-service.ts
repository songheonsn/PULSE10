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
const cityCache = new TtlCache<CitySearchOutcome>(CACHE_TTL_MS, 300);
const cityResolveCache = new TtlCache<CitySelection>(60 * 60 * 1000, 300);

/** 여행지 안에서 키워드로 장소를 찾는다. fetched_at은 지도 API를 실제로 조회한 시각이다(캐시면 그때 시각). */
export async function searchPlacesOnServer(
  query: string,
  city: CitySelection,
): Promise<{ source: PlaceSearchSource; places: Place[] }> {
  if (isDevSearchMode()) return { source: "dev", places: searchDevPlaces(query, city) };

  const provider = selectPlaceProvider(city);
  // 좌표를 약 10m 단위로 맞춰 같은 여행지의 같은 검색을 한 캐시로 모은다. 국내 결과는 여행지 이름에 따라 순서가 달라진다.
  const key = `${provider}|${normalizeQuery(city.name)}|${city.lat.toFixed(4)},${city.lng.toFixed(4)}|${normalizeQuery(query)}`;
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
 *
 * 부분 실패 처리:
 * - 키가 없어 건너뛴 제공자는 성공으로 세지 않는다. 설정된 제공자만 결과를 판단한다.
 * - 설정된 제공자 중 하나가 실패해도 다른 쪽 후보가 있으면 그 후보를 돌려주되, 빠진 결과가 있으므로 캐시에 남기지 않는다.
 *   (제공자가 회복한 뒤 같은 검색어를 다시 부르면 바로 전체 결과가 나온다.)
 * - 실패한 제공자가 있고 보여 줄 후보가 하나도 없으면 오류(재시도 안내)를 낸다. 빈 목록으로 숨기지 않는다.
 * - 설정된 제공자가 모두 정상이고 결과가 없을 때만 빈 목록을 돌려주고 캐시한다.
 */
export async function searchCitiesOnServer(query: string, sessionToken: string | null): Promise<CitySearchItem[]> {
  if (isDevSearchMode()) return searchDevCities(query);

  const useKakao = hasKakaoKey();
  const useGoogle = hasGoogleKey();
  if (!useKakao && !useGoogle) {
    throw new SearchError("NOT_CONFIGURED", "여행지 검색이 설정되지 않았습니다. 서버의 KAKAO_REST_API_KEY·GOOGLE_MAPS_API_KEY를 확인해 주세요.");
  }

  const result = await cityCache.getOrLoad(
    normalizeQuery(query),
    async (): Promise<CitySearchOutcome> => {
      const [kakao, google] = await Promise.all([
        useKakao ? settle(searchKakaoRegions(query)) : SKIPPED,
        useGoogle ? settle(searchGoogleCities(query, sessionToken)) : SKIPPED,
      ]);
      const failures = [kakao, google].filter((r): r is Failed => r.status === "failed");
      for (const failed of failures) console.warn("[city-search] 제공자 실패:", describeError(failed.reason));

      const domestic = kakao.status === "ok" ? kakao.value : [];
      const overseas = google.status === "ok" ? google.value : [];
      const merged = [...domestic, ...(domestic.length > 0 ? overseas.filter((item) => !isKoreanSuggestion(item)) : overseas)];
      const items = merged.slice(0, 10);
      if (failures.length > 0 && items.length === 0) return { kind: "failed", reason: failures[0].reason };
      return { kind: "items", items, complete: failures.length === 0 };
    },
    // 동시에 기다리던 요청은 같은 결과(실패 포함)를 받지만, 캐시에는 모든 제공자가 정상일 때만 남긴다.
    (outcome) => outcome.kind === "items" && outcome.complete,
  );
  if (result.kind === "failed") throw toRetryableError(result.reason);
  return result.items;
}

type Settled<T> = { status: "ok"; value: T } | Failed | { status: "skipped" };
type Failed = { status: "failed"; reason: unknown };
const SKIPPED: Settled<never> = { status: "skipped" };

/**
 * 여행지 검색 한 번의 결과.
 * - items: 보여 줄 후보. complete는 설정된 제공자가 모두 정상 응답했을 때만 true이고, false면 캐시하지 않는다.
 * - failed: 실패한 제공자가 있고 보여 줄 후보가 없다. 캐시하지 않고 재시도 오류로 바꾼다.
 */
type CitySearchOutcome =
  | { kind: "items"; items: CitySearchItem[]; complete: boolean }
  | { kind: "failed"; reason: unknown };

function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return promise.then(
    (value) => ({ status: "ok", value }),
    (reason: unknown) => ({ status: "failed", reason }),
  );
}

/** 제공자 실패를 기존 오류 규격(SearchFailure)으로 바꾼다. 호출 한도 초과는 그 안내를 그대로 쓴다. */
function toRetryableError(reason: unknown): SearchError {
  if (reason instanceof SearchError && reason.code === "RATE_LIMITED") return reason;
  return new SearchError(
    "PROVIDER_ERROR",
    "여행지 검색 서비스가 잠시 응답하지 않습니다. 잠시 후 다시 검색해 주세요.",
    describeError(reason),
  );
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
