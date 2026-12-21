"use client";

/**
 * 장소 키워드 검색과 결과 목록 (F-02). S2(F-02)와 S4(F-09)에서 같은 컴포넌트를 쓴다.
 * - 입력을 멈추면 자동으로 검색하고, 엔터·검색 버튼은 바로 검색한다.
 * - 여행지 좌표로 제공자가 정해진다(국내 카카오, 해외 Google). 결과 아래에 출처를 표시한다.
 * - 개발용 목록(PLACE_SEARCH_PROVIDER=dev) 결과는 '개발용 데이터'로 눈에 띄게 표시한다.
 * - 검색 중·결과 없음·오류(다시 시도)를 보여 준다.
 * 이미 담긴 장소는 '담김'으로 표시하고 다시 담을 수 없게 한다(중복 판단은 호출하는 화면의 isAdded).
 */
import { useId, useState, type FormEvent } from "react";
import { searchPlacesWithSource, type PlaceSearchSource } from "@/lib/place-search";
import type { CitySelection, Place } from "@/types";
import { useDebouncedSearch } from "./use-debounced-search";

interface PlaceSearchProps {
  /** 검색할 여행지 (trips.city_name·city_lat·city_lng) */
  city: CitySelection;
  /** 이 여행에 이미 담긴 장소인지 */
  isAdded: (place: Place) => boolean;
  onAdd: (place: Place) => void;
  /** 담기를 잠시 막는다(예: 동선을 만드는 중). 검색은 계속할 수 있다. */
  disabled?: boolean;
}

const SOURCE_LABEL: Record<PlaceSearchSource, string> = {
  kakao: "검색 결과 제공: 카카오",
  google: "검색 결과 제공: Google",
  dev: "개발용 데이터입니다. 실제 장소 검색 결과가 아닙니다.",
};

export function PlaceSearch({ city, isAdded, onAdd, disabled = false }: PlaceSearchProps) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const { state, searchNow, retry } = useDebouncedSearch(query, (q) => searchPlacesWithSource(q, city), {
    scopeKey: `${city.lat},${city.lng}`,
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    searchNow();
  }

  const results = state.status === "done" ? state.result.places : [];
  const source = state.status === "done" ? state.result.source : null;

  return (
    <section className="place-search" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`}>장소 검색</h2>
      <form className="search-bar" role="search" onSubmit={handleSubmit}>
        <label htmlFor={`${ids}-query`} className="visually-hidden">
          {city.name}에서 장소 검색
        </label>
        <input
          id={`${ids}-query`}
          className="text-input"
          type="search"
          placeholder={`${city.name}의 장소 이름이나 분류 (예: 시장, 카페)`}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
          value={query}
          aria-describedby={`${ids}-status`}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="secondary-button" disabled={!query.trim() || state.status === "loading"}>
          검색
        </button>
      </form>

      <div id={`${ids}-status`} aria-live="polite" aria-busy={state.status === "loading" || undefined}>
        {state.status === "loading" && <p className="field-hint">‘{state.query}’ 검색 중…</p>}
        {state.status === "error" && (
          <div className="search-error" role="alert">
            <p className="field-error">{state.message}</p>
            <button type="button" className="add-button" onClick={retry}>
              다시 시도
            </button>
          </div>
        )}
        {state.status === "done" && results.length === 0 && (
          <p className="field-hint">
            {city.name}에서 ‘{state.query}’ 검색 결과가 없습니다. 다른 이름이나 분류로 검색해 보세요.
          </p>
        )}
      </div>

      {results.length > 0 && state.status === "done" && (
        <>
          <ul className="search-results place-results" aria-label={`‘${state.query}’ 검색 결과`}>
            {results.map((place) => {
              const added = isAdded(place);
              return (
                <li key={place.provider_place_id}>
                  <div className="place-info">
                    <span className="stop-name">{place.name}</span>
                    <span className="stop-category">
                      {place.category}
                      {place.address && ` · ${place.address}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="add-button"
                    disabled={added || disabled}
                    aria-label={added ? `${place.name} 담김` : `${place.name} 담기`}
                    onClick={() => onAdd(place)}
                  >
                    {added ? "담김" : "담기"}
                  </button>
                </li>
              );
            })}
          </ul>
          {source && <p className={source === "dev" ? "dev-data-note" : "field-hint"}>{SOURCE_LABEL[source]}</p>}
        </>
      )}
    </section>
  );
}
