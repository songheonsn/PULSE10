/**
 * 장소·여행지 검색 API(/api/places/search, /api/cities/*)가 브라우저와 주고받는 형태 (F-01·F-02).
 * 장소 자체는 공통 타입 Place, 고른 여행지는 CitySelection으로 변환해 돌려준다. 공통 타입은 바꾸지 않는다.
 */
import type { CitySelection, Place } from "@/types";
import type { LivePlaceProvider } from "./region";

/**
 * 검색 결과를 만든 곳.
 * - kakao·google: 실제 지도 API
 * - dev: 개발·테스트용 고정 목록 (PLACE_SEARCH_PROVIDER=dev일 때만). 실제 검색 결과로 쓰지 않는다.
 */
export type PlaceSearchSource = LivePlaceProvider | "dev";

/** 검색 실패 코드 */
export type SearchErrorCode =
  /** 검색어·좌표가 올바르지 않음 */
  | "BAD_REQUEST"
  /** 짧은 시간에 요청이 너무 많음. 잠시 후 다시 */
  | "RATE_LIMITED"
  /** 서버에 API 키가 설정되지 않음 */
  | "NOT_CONFIGURED"
  /** 지도 API 오류·시간 초과 */
  | "PROVIDER_ERROR"
  /** 허용하지 않은 출처에서 호출 */
  | "FORBIDDEN";

export interface SearchFailure {
  ok: false;
  code: SearchErrorCode;
  message: string;
}

/** GET /api/places/search 응답 */
export type PlaceSearchResponse = { ok: true; source: PlaceSearchSource; places: Place[] } | SearchFailure;

/**
 * 여행지 검색 결과 한 줄.
 * 카카오(국내)는 좌표가 바로 오고, Google(해외) 자동완성은 좌표가 없어 선택할 때 /api/cities/resolve로 받는다.
 */
export interface CitySearchItem {
  source: PlaceSearchSource;
  /** 제공자 식별자. Google은 장소 ID, 카카오·개발용은 결과를 구분하는 값 */
  id: string;
  /** 여행지 이름. trips.city_name이 된다. 예: 부산, 강릉시, 파리 */
  name: string;
  /** 구분용 설명. 예: 대한민국 강원특별자치도 강릉시, 프랑스 */
  description: string;
  /** 좌표를 이미 알면 들어 있다. 없으면 resolve가 필요하다. */
  city: CitySelection | null;
}

/** GET /api/cities/search 응답 */
export type CitySearchResponse = { ok: true; items: CitySearchItem[] } | SearchFailure;

/** GET /api/cities/resolve 응답 */
export type CityResolveResponse = { ok: true; city: CitySelection } | SearchFailure;

/** 검색어 최대 길이. 더 길면 BAD_REQUEST */
export const MAX_QUERY_LENGTH = 60;
