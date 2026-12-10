/**
 * S4 장소 추가·삭제 (F-09). S3에서 넘겨받은 TripDraft를 편집한다.
 * - 장소 검색 → 담기, 담은 목록에서 삭제 (공통 장소 기능: searchPlaces·addPlace·removePlace)
 * - 직전 동선 생성(last_routed_at) 이후 담은 장소에 '새로 추가' 표시
 * - '동선 다시 짜기'로 편집한 초안을 F-14 rebuildItinerary에 넘긴다.
 *   실패하면 편집한 목록을 그대로 두고 다시 시도할 수 있다.
 *
 * 공통 장소 기능과 F-14는 아직 임시 연결(@/lib/stubs/*)이다. 실제 함수가 들어오면 아래 import만 바꾼다.
 * 핀 변경(F-10)과 S4 지도(F-11)는 다음 작업에서 이 화면에 붙인다.
 */
"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Place, ScheduleResult, TripDraft } from "@/types";
import { addPlace, removePlace, searchPlaces } from "@/lib/stubs/places";
import { rebuildItinerary } from "@/lib/stubs/rebuild";
import { getListedPlaces, isNewlyAdded } from "@/lib/trip";

interface PlaceEditorProps {
  draft: TripDraft;
  /** S3로 돌아가는 주소 */
  backHref: string;
}

type RebuildState =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "done"; result: ScheduleResult };

export function PlaceEditor({ draft: initialDraft, backHref }: PlaceEditorProps) {
  const ids = useId();
  const [draft, setDraft] = useState(initialDraft);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [rebuild, setRebuild] = useState<RebuildState>({ status: "idle" });
  const searchSeq = useRef(0);
  // 재구성 요청 중에 목록을 바꾸면, 늦게 온 응답은 바뀐 목록의 결과가 아니므로 버린다.
  const editSeq = useRef(0);

  const { trip } = draft;
  const listed = useMemo(() => getListedPlaces(draft), [draft]);
  const listedProviderIds = useMemo(() => new Set(listed.map(({ place }) => place.provider_place_id)), [listed]);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;
  const newCount = listed.filter(({ tripPlace }) => isNewlyAdded(tripPlace, trip.last_routed_at)).length;

  // 입력할 때마다 검색한다. 늦게 도착한 이전 검색 결과는 버린다.
  useEffect(() => {
    const seq = ++searchSeq.current;
    searchPlaces(query, trip.city_name).then((found) => {
      if (seq === searchSeq.current) setResults(found);
    });
  }, [query, trip.city_name]);

  function edit(next: TripDraft) {
    editSeq.current += 1;
    setDraft(next);
    // 목록이 바뀌면 이전 재구성 결과 안내는 더 이상 맞지 않는다.
    setRebuild({ status: "idle" });
  }

  async function handleRebuild() {
    if (rebuild.status === "pending" || listed.length === 0) return;
    setRebuild({ status: "pending" });
    const requestedAt = editSeq.current;
    const result = await rebuildItinerary(draft);
    if (requestedAt !== editSeq.current) return;
    setRebuild({ status: "done", result });
    // 성공 시 S6로 이동은 F-14·S6 연결 후 추가한다. 실패 시 draft(편집 중 목록)는 그대로 둔다.
  }

  const trimmed = query.trim();

  return (
    <main className="page">
      <header className="editor-header">
        <Link href={backHref} className="back-link">
          ← 일정 확인
        </Link>
        <p className="step-label-s4">S4 · 장소 추가·삭제</p>
        <h1 className="editor-title">{trip.city_name} 장소 편집</h1>
      </header>

      <section aria-labelledby={`${ids}-search`}>
        <h2 id={`${ids}-search`}>장소 검색</h2>
        <input
          className="place-search-input"
          type="search"
          placeholder="장소 이름이나 분류로 검색 (예: 시장)"
          aria-label="장소 검색"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results.length > 0 && (
          <ul className="place-search-results" aria-label="장소 검색 결과">
            {results.map((place) => {
              const added = listedProviderIds.has(place.provider_place_id);
              return (
                <li key={place.provider_place_id}>
                  <span className="stop-name">{place.name}</span>
                  <span className="stop-category">{place.category}</span>
                  <button
                    type="button"
                    className="small-button"
                    disabled={added}
                    aria-label={added ? `${place.name} 담음` : `${place.name} 담기`}
                    onClick={() => edit(addPlace(draft, place))}
                  >
                    {added ? "담음" : "담기"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {trimmed && results.length === 0 && <p className="empty">검색 결과가 없습니다.</p>}
      </section>

      <section aria-labelledby={`${ids}-listed`}>
        <h2 id={`${ids}-listed`}>담은 장소</h2>
        <p className="editor-summary">
          {listed.length}곳 · 핀 {pinCount}곳{newCount > 0 && ` · 새로 추가 ${newCount}곳`}
        </p>
        {listed.length === 0 ? (
          <p className="empty">담은 장소가 없습니다. 위에서 장소를 검색해 담아 주세요.</p>
        ) : (
          <ol className="place-list">
            {listed.map(({ tripPlace, place }) => {
              const isNew = isNewlyAdded(tripPlace, trip.last_routed_at);
              return (
                <li key={tripPlace.id}>
                  <span
                    className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}${isNew ? " marker-new" : ""}`}
                    aria-label={`목록 번호 ${tripPlace.list_no}`}
                  >
                    {tripPlace.list_no}
                  </span>
                  <span className="place-list-body">
                    <span className="stop-name">
                      {place.name}
                      {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
                      {isNew && <span className="new-badge">새로 추가</span>}
                    </span>
                    <span className="stop-category">{place.category}</span>
                  </span>
                  <button
                    type="button"
                    className="small-button danger"
                    aria-label={`${place.name} 삭제`}
                    onClick={() => edit(removePlace(draft, tripPlace.id))}
                  >
                    삭제
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="rebuild-bar" aria-live="polite">
        {rebuild.status === "done" && !rebuild.result.ok && (
          <p className="rebuild-error" role="alert">
            동선을 다시 짜지 못했습니다. 편집한 목록은 그대로 두었습니다. ({rebuild.result.code})
            <br />
            {rebuild.result.message}
          </p>
        )}
        {rebuild.status === "done" && rebuild.result.ok && (
          <p className="rebuild-ok">새 동선이 준비되었습니다. (S6 연결 예정)</p>
        )}
        <button
          type="button"
          className="rebuild-button"
          disabled={listed.length === 0 || rebuild.status === "pending"}
          onClick={handleRebuild}
        >
          {rebuild.status === "pending"
            ? "동선을 다시 짜는 중…"
            : rebuild.status === "done" && !rebuild.result.ok
              ? "다시 시도"
              : "동선 다시 짜기"}
        </button>
      </section>
    </main>
  );
}
