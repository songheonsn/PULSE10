/**
 * S1 여행지 검색 (F-01). 브라우저에서 부른다.
 * 서버의 /api/cities/search가 국내 지명(카카오)과 해외 도시(Google 자동완성)를 돌려준다.
 * Google 결과는 좌표가 없어, 고를 때 resolveCity가 /api/cities/resolve로 좌표를 받는다.
 * 고른 결과는 CitySelection(trips.city_name·city_lat·city_lng)이 된다.
 */
import type { CitySelection } from "@/types";
import { createUuid } from "./trip-draft";
import { PlaceSearchError, readSearchResponse } from "./place-search";
import type { CityResolveResponse, CitySearchItem, CitySearchResponse } from "./places/types";

export type { CitySearchItem } from "./places/types";

/**
 * Google 자동완성 세션 토큰. 여행지 하나를 고를 때까지 같은 값을 쓰고, 고른 뒤에는 새로 만든다.
 * (자동완성 여러 번 + 상세 한 번이 한 세션으로 청구된다.)
 */
export function createCitySearchSession(): string {
  return createUuid();
}

async function getJson<T extends { ok: true }>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    throw new PlaceSearchError("PROVIDER_ERROR", "네트워크에 연결하지 못했습니다. 연결을 확인하고 다시 검색해 주세요.");
  }
  return readSearchResponse<T>(response);
}

/** 이름으로 국내외 여행지 후보를 찾는다. 빈 검색어는 빈 배열. 실패하면 PlaceSearchError */
export async function searchCities(query: string, sessionToken: string): Promise<CitySearchItem[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ q, session: sessionToken });
  const body = await getJson<Extract<CitySearchResponse, { ok: true }>>(`/api/cities/search?${params}`);
  return body.items;
}

/** 고른 후보의 좌표가 있으면 그대로, 없으면(Google) 서버에서 받아 CitySelection으로 돌려준다. */
export async function resolveCity(item: CitySearchItem, sessionToken: string): Promise<CitySelection> {
  if (item.city) return item.city;
  const params = new URLSearchParams({ id: item.id, session: sessionToken });
  const body = await getJson<Extract<CityResolveResponse, { ok: true }>>(`/api/cities/resolve?${params}`);
  return body.city;
}
