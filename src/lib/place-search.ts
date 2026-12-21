/**
 * S2·S4 장소 키워드 검색 (F-02, docs/contracts.md의 searchPlaces). 브라우저에서 부른다.
 * 서버의 /api/places/search가 여행지 좌표로 제공자(국내 카카오, 해외 Google)를 골라 공통 Place로 돌려준다.
 * 비밀 키는 서버에만 있다.
 *
 * 같은 여행지·검색어는 잠시 기억해 다시 부르지 않고, 응답을 기다리는 같은 검색은 한 요청으로 합친다.
 * 실패한 검색은 기억하지 않는다(다시 시도하면 새로 부른다).
 */
import type { CitySelection, Place } from "@/types";
import type { PlaceSearchResponse, PlaceSearchSource, SearchErrorCode, SearchFailure } from "./places/types";

export type { PlaceSearchSource } from "./places/types";

/** 검색 실패. message는 화면에 보여 줄 수 있는 문구다. */
export class PlaceSearchError extends Error {
  readonly code: SearchErrorCode;
  constructor(code: SearchErrorCode, message: string) {
    super(message);
    this.name = "PlaceSearchError";
    this.code = code;
  }
}

export interface PlaceSearchResult {
  /** 결과를 만든 곳. dev는 개발·테스트용 고정 목록이다. 검색하지 않았으면(빈 검색어) null */
  source: PlaceSearchSource | null;
  places: Place[];
}

const CLIENT_CACHE_MS = 5 * 60 * 1000;
const CLIENT_CACHE_MAX = 100;
const cache = new Map<string, { expiresAt: number; promise: Promise<PlaceSearchResult> }>();

function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

/** 응답 본문이 실패 형태면 PlaceSearchError로 바꾼다. */
export async function readSearchResponse<T extends { ok: true }>(response: Response): Promise<T> {
  let body: T | SearchFailure | null = null;
  try {
    body = (await response.json()) as T | SearchFailure;
  } catch {
    // 서버가 JSON이 아닌 응답을 준 경우 아래에서 처리한다.
  }
  if (body && body.ok) return body;
  if (body && body.ok === false) throw new PlaceSearchError(body.code, body.message);
  throw new PlaceSearchError("PROVIDER_ERROR", `검색 서버 응답을 읽지 못했습니다. (HTTP ${response.status})`);
}

async function request(query: string, city: CitySelection): Promise<PlaceSearchResult> {
  const params = new URLSearchParams({ q: query, name: city.name, lat: String(city.lat), lng: String(city.lng) });
  let response: Response;
  try {
    response = await fetch(`/api/places/search?${params}`, { headers: { Accept: "application/json" } });
  } catch {
    throw new PlaceSearchError("PROVIDER_ERROR", "네트워크에 연결하지 못했습니다. 연결을 확인하고 다시 검색해 주세요.");
  }
  const body = await readSearchResponse<Extract<PlaceSearchResponse, { ok: true }>>(response);
  return { source: body.source, places: body.places };
}

/** 검색 결과와 출처(카카오·Google·개발용)를 함께 돌려준다. S2·S4 검색 화면이 출처 표시에 쓴다. */
export function searchPlacesWithSource(query: string, city: CitySelection): Promise<PlaceSearchResult> {
  const q = normalizeQuery(query);
  if (!q) return Promise.resolve({ source: null, places: [] });

  const key = `${city.lat.toFixed(4)},${city.lng.toFixed(4)}|${q.toLowerCase()}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.promise;

  const promise = request(q, city);
  if (cache.size >= CLIENT_CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { expiresAt: now + CLIENT_CACHE_MS, promise });
  // 실패는 기억하지 않는다.
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  return promise;
}

/**
 * 여행지 안에서 키워드로 장소를 찾는다 (연동 규격 searchPlaces). 빈 검색어는 빈 배열.
 * 실패하면 PlaceSearchError를 던진다. 운영시간은 제공자가 준 값만 들어 있고, 없으면 null이다.
 */
export async function searchPlaces(query: string, city: CitySelection): Promise<Place[]> {
  return (await searchPlacesWithSource(query, city)).places;
}
