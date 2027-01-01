"use client";

/**
 * 장소 키워드 검색과 결과 목록 (F-02). S2(F-02)와 S4(F-09)에서 같은 컴포넌트를 쓴다.
 * - 입력을 멈추면 자동으로 검색하고, 엔터·검색 버튼은 바로 검색한다.
 * - 여행지 좌표로 제공자가 정해진다(국내 카카오, 해외 Google). 결과 아래에 출처를 표시한다.
 * - 개발용 목록(PLACE_SEARCH_PROVIDER=dev) 결과는 '개발용 데이터'로 눈에 띄게 표시한다.
 * - 검색 중·결과 없음·오류(다시 시도)를 보여 준다.
 * - 담으면 검색어와 결과를 비우고 담았다고 알린다. 다음 장소는 새로 검색한다.
 * - categories를 넘기면 검색창 아래에 분류 버튼을 보여 준다. 누르면 그 분류를 검색어로 넣어 같은 검색을 한다(추천이 아니다).
 * - 사진을 넣으면 사진 속 장소를 읽어 검색한다. 확실한 한 곳은 바로 담고, 아니면 후보를 보여 준다(use-photo-search).
 * 이미 담긴 장소는 '담김'으로 표시하고 다시 담을 수 없게 한다(중복 판단은 호출하는 화면의 isAdded).
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { searchPlacesWithSource, type PlaceSearchSource } from "@/lib/place-search";
import type { CitySelection, Place } from "@/types";
import { useDebouncedSearch } from "./use-debounced-search";
import { usePhotoSearch } from "./use-photo-search";

interface PlaceSearchProps {
  /** 검색할 여행지 (trips.city_name·city_lat·city_lng) */
  city: CitySelection;
  /** 이 여행에 이미 담긴 장소인지 */
  isAdded: (place: Place) => boolean;
  onAdd: (place: Place) => void;
  /** 담기를 잠시 막는다(예: 동선을 만드는 중). 검색은 계속할 수 있다. */
  disabled?: boolean;
  /** 눌러서 바로 검색할 분류 이름. 넘기지 않으면 버튼을 그리지 않는다. */
  categories?: readonly string[];
}

const SOURCE_LABEL: Record<PlaceSearchSource, string> = {
  kakao: "검색 결과 제공: 카카오",
  google: "검색 결과 제공: Google",
  dev: "개발용 데이터입니다. 실제 장소 검색 결과가 아닙니다.",
};

export function PlaceSearch({ city, isAdded, onAdd, disabled = false, categories = [] }: PlaceSearchProps) {
  const ids = useId();
  const [query, setQuery] = useState("");
  /** 방금 담은 장소. 새로 검색하면 지운다. */
  const [justAdded, setJustAdded] = useState<{ place: Place } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const { state, searchNow, retry } = useDebouncedSearch(query, (q) => searchPlacesWithSource(q, city), {
    scopeKey: `${city.lat},${city.lng}`,
  });

  const photoInputRef = useRef<HTMLInputElement>(null);
  const photo = usePhotoSearch({ city, isAdded, onAdd, disabled });

  function handlePhoto(file: File | undefined) {
    if (!file) return;
    setQuery("");
    setJustAdded(null);
    void photo.start(file);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    searchNow();
  }

  function searchCategory(category: string) {
    setJustAdded(null);
    photo.clear();
    // 검색어가 바뀌면 자동으로 검색한다. 같은 검색어면 실패한 검색만 다시 한다.
    if (query === category) searchNow();
    else setQuery(category);
  }

  function handleAdd(place: Place) {
    onAdd(place);
    setQuery("");
    setJustAdded({ place });
  }

  // 결과가 사라지면 누른 버튼도 없어진다. 긴 목록 아래쪽에서 담았어도 검색창이 보이게 하고, 초점을 안내로 옮긴다.
  // 휴대폰 키보드가 올라오지 않도록 입력칸에는 초점을 두지 않는다.
  useEffect(() => {
    if (!justAdded) return;
    formRef.current?.scrollIntoView({ block: "nearest" });
    statusRef.current?.focus({ preventScroll: true });
  }, [justAdded]);

  const results = state.status === "done" ? state.result.places : [];
  const source = state.status === "done" ? state.result.source : null;

  function renderPlace(place: Place, add: (place: Place) => void) {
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
          onClick={() => add(place)}
        >
          {added ? "담김" : "담기"}
        </button>
      </li>
    );
  }

  return (
    <section className="place-search" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`}>장소 검색</h2>
      <form ref={formRef} className="search-bar" role="search" onSubmit={handleSubmit}>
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
          onChange={(e) => {
            setQuery(e.target.value);
            setJustAdded(null);
            photo.clear();
          }}
        />
        <button type="submit" className="secondary-button" disabled={!query.trim() || state.status === "loading"}>
          검색
        </button>
      </form>

      {categories.length > 0 && (
        <div className="category-chips" role="group" aria-label="분류로 검색">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className="category-chip"
              aria-pressed={query.trim() === category}
              onClick={() => searchCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>
      )}

      <div className="photo-search">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            handlePhoto(e.target.files?.[0]);
            // 같은 사진을 다시 골라도 동작하게 한다.
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="add-button"
          aria-describedby={`${ids}-photo-hint`}
          disabled={disabled || photo.state.status === "loading"}
          onClick={() => photoInputRef.current?.click()}
        >
          사진으로 장소 찾기
        </button>
        <p id={`${ids}-photo-hint`} className="field-hint">
          지도 앱의 장소 화면을 캡처해 넣으면 찾아서 담아 드려요. 사진은 AI(Claude)로 읽고 PULSE10에 저장하지 않아요.
        </p>
      </div>

      <div aria-live="polite" aria-busy={photo.state.status === "loading" || undefined}>
        {photo.state.status === "loading" && <p className="field-hint">사진에서 장소를 찾고 있어요…</p>}
        {photo.state.status === "error" && (
          <p className="field-error" role="alert">
            {photo.state.message}
          </p>
        )}
        {photo.state.status === "done" && photo.state.added && isAdded(photo.state.added) && (
          <p className="field-ok">‘{photo.state.added.name}’ 장소를 담았어요.</p>
        )}
        {photo.state.status === "done" && photo.state.already && (
          <p className="field-hint">‘{photo.state.already.name}’ 장소는 이미 담겨 있어요.</p>
        )}
        {photo.state.status === "done" && !photo.state.added && !photo.state.already && photo.state.matches.length === 0 && (
          <p className="field-hint">사진에서 장소 이름을 찾지 못했어요. 이름이 보이는 사진을 넣거나 직접 검색해 주세요.</p>
        )}
      </div>

      {photo.state.status === "done" &&
        photo.state.matches.map(({ read, candidates, source: photoSource }) => (
          <div key={`${read.name}|${read.address}`} className="photo-match">
            {candidates.length === 0 ? (
              <p className="field-hint">
                {city.name}에서 사진 속 ‘{read.name}’{read.address && ` (${read.address})`} 장소를 찾지 못했어요. 이름으로 직접 검색해 보세요.
              </p>
            ) : (
              <>
                <p className="field-hint">사진에서 읽은 ‘{read.name}’ 검색 결과예요. 맞는 곳을 담아 주세요.</p>
                <ul className="search-results place-results" aria-label={`사진에서 읽은 ‘${read.name}’ 검색 결과`}>
                  {/* 여러 곳을 이어서 담을 수 있게 결과를 그대로 둔다. */}
                  {candidates.map((place) => renderPlace(place, onAdd))}
                </ul>
                {photoSource && (
                  <p className={photoSource === "dev" ? "dev-data-note" : "field-hint"}>{SOURCE_LABEL[photoSource]}</p>
                )}
              </>
            )}
          </div>
        ))}

      <div
        ref={statusRef}
        id={`${ids}-status`}
        tabIndex={-1}
        aria-live="polite"
        aria-busy={state.status === "loading" || undefined}
      >
        {/* 담은 뒤 아래 목록에서 지웠으면 안내도 보이지 않는다. */}
        {justAdded && isAdded(justAdded.place) && <p className="field-ok">‘{justAdded.place.name}’ 장소를 담았어요.</p>}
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
            {results.map((place) => renderPlace(place, handleAdd))}
          </ul>
          {source && <p className={source === "dev" ? "dev-data-note" : "field-hint"}>{SOURCE_LABEL[source]}</p>}
        </>
      )}
    </section>
  );
}
