"use client";

/**
 * 장소 키워드 검색과 결과 목록 (F-02). S2·S4에서 함께 쓴다.
 * 이미 담긴 장소는 '담김'으로 표시하고 다시 담을 수 없게 한다.
 */
import { useId, useRef, useState, type FormEvent } from "react";
import { searchPlaces } from "@/lib/place-search";
import type { CitySelection, Place } from "@/types";

interface PlaceSearchProps {
  /** 검색할 여행지 (trips.city_name·city_lat·city_lng) */
  city: CitySelection;
  /** 이 여행에 이미 담긴 장소인지 */
  isAdded: (place: Place) => boolean;
  onAdd: (place: Place) => void;
  /** 담기를 잠시 막는다(예: S2에서 동선을 만드는 중). 검색은 계속할 수 있다. */
  disabled?: boolean;
}

type SearchState =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | { status: "done"; query: string; results: Place[] }
  | { status: "error"; query: string };

export function PlaceSearch({ city, isAdded, onAdd, disabled = false }: PlaceSearchProps) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  // 늦게 도착한 이전 검색 응답이 최신 결과를 덮어쓰지 않도록 요청 번호를 둔다.
  const requestNo = useRef(0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const keyword = query.trim();
    if (!keyword) return;
    const no = ++requestNo.current;
    setSearch({ status: "loading", query: keyword });
    try {
      const results = await searchPlaces(keyword, city);
      if (no === requestNo.current) setSearch({ status: "done", query: keyword, results });
    } catch {
      if (no === requestNo.current) setSearch({ status: "error", query: keyword });
    }
  }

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
          placeholder="장소 이름이나 분류 (예: 해운대, 시장)"
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="secondary-button" disabled={!query.trim()}>
          검색
        </button>
      </form>

      <div aria-live="polite">
        {search.status === "loading" && <p className="field-hint">검색 중…</p>}
        {search.status === "error" && (
          <p className="field-error">검색하지 못했습니다. 잠시 후 다시 검색해 주세요.</p>
        )}
        {search.status === "done" && search.results.length === 0 && (
          <p className="field-hint">‘{search.query}’ 검색 결과가 없습니다.</p>
        )}
      </div>

      {search.status === "done" && search.results.length > 0 && (
        <ul className="search-results place-results" aria-label={`‘${search.query}’ 검색 결과`}>
          {search.results.map((place) => {
            const added = isAdded(place);
            return (
              <li key={place.provider_place_id}>
                <div className="place-info">
                  <span className="stop-name">{place.name}</span>
                  <span className="stop-category">
                    {place.category} · {place.address}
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
      )}
    </section>
  );
}
