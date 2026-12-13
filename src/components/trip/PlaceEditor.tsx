/**
 * S4 장소 추가·삭제 (F-09)·핀 켜기·끄기 (F-10). S3에서 넘겨받은 TripDraft를 편집한다.
 * - 장소 검색 → 담기, 담은 목록에서 삭제 (공통 장소 기능: searchPlaces·addPlace·removePlace)
 * - 장소별 핀 켜기·끄기 (F-04 setPlacePinned). '동선 다시 짜기'를 누른 시점의 핀 상태가 F-14로 간다.
 * - 직전 동선 생성(last_routed_at) 이후 담은 장소에 '새로 추가' 표시
 * - '동선 다시 짜기'로 편집한 초안을 F-14 rebuildItinerary에 넘긴다.
 *   화면 상태는 F-14의 RebuildState로 관리한다. 마지막 유효한 일정과 편집 중인 입력을 따로 두고,
 *   실패하면 편집한 목록을 그대로 두고 다시 시도할 수 있다.
 *
 * 장소·핀 기능은 F-02·F-04(@/lib/place-search, @/lib/trip-places), 재구성은 F-14(@/lib/rebuild/rebuild-itinerary)를 쓴다.
 * 성공하면 결과를 초안 저장소(@/lib/draft-store)에 쓰고 S6 수정 결과 확인(/trip/result?from=rebuild)으로 간다.
 * S6의 '다시 수정'은 이 화면으로 돌아오고, 저장소의 결과에서 이어서 편집한다.
 * 다시 짜지 않은 변경은 저장하지 않으므로, S3로 돌아가기 전에 안내하고 확인을 받는다.
 * 담은 장소 지도(F-11)는 목록과 같은 list_no 번호 마커로 그리고, '새로 추가'는 점선 마커로 구분한다.
 * 핀을 바꾸면(F-10) 지도 마커 색도 함께 바뀐다(getListedMarkers가 is_pinned를 읽음).
 */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Place, TripDraft } from "@/types";
import { searchPlaces } from "@/lib/place-search";
import { addPlace, findTripPlaceFor, removePlace, setPlacePinned } from "@/lib/trip-places";
import { saveCurrentDraft } from "@/lib/draft-store";
import { resultPath } from "@/lib/edit-result/routes";
import {
  applyRebuildResult,
  createRebuildState,
  rebuildItinerary,
  startRebuild,
  type RebuildState,
} from "@/lib/rebuild/rebuild-itinerary";
import { getListedPlaces, isNewlyAdded } from "@/lib/trip";
import { getListedMarkers } from "@/lib/map";
import { TripMap } from "./TripMap";

/**
 * 두 초안의 담은 장소가 같은지. 같은 장소들이 같은 핀 상태로 담겨 있으면 같다고 본다.
 * 동선 재구성은 담은 순서와 관계없이 방문 순서를 새로 정하므로 목록 순서는 비교하지 않는다.
 * (지운 장소를 다시 담아 목록 끝으로 가도 변경이 아니다.)
 */
function sameListedPlaces(a: TripDraft, b: TripDraft): boolean {
  if (a === b) return true;
  if (a.trip_places.length !== b.trip_places.length) return false;
  const pinnedByPlace = new Map(b.trip_places.map((tp) => [tp.place_id, tp.is_pinned]));
  return a.trip_places.every((tp) => pinnedByPlace.get(tp.place_id) === tp.is_pinned);
}

interface PlaceEditorProps {
  draft: TripDraft;
  /** S3로 돌아가는 주소 */
  backHref: string;
}

export function PlaceEditor({ draft: initialDraft, backHref }: PlaceEditorProps) {
  const ids = useId();
  const [rebuild, setRebuild] = useState<RebuildState>(() => createRebuildState(initialDraft));
  const router = useRouter();
  // '동선 다시 짜기'에 성공해 S6로 이동하는 중. 이동하는 동안 다시 누르거나 편집하지 못하게 막는다.
  const [leaving, setLeaving] = useState(false);
  // 다시 짜는 중에 브라우저 뒤로 가기 등으로 화면을 떠나면, 늦게 온 결과로 저장·이동하지 않는다.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // 다시 짜는 중이거나 S6로 이동하는 중에는 S3로 돌아가는 링크도 막아 두 이동이 겹치지 않게 한다.
  const busy = rebuild.pending || leaving;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const searchSeq = useRef(0);
  // 직전 동선 생성 이후 이 화면에서 담은 trip_place id. 시각 비교(isNewlyAdded)는 초 단위라
  // 다시 짜기 직후 같은 초에 담은 장소를 놓치므로, 이 화면에서 담은 장소는 id로도 기록한다.
  const [addedIds, setAddedIds] = useState<ReadonlySet<string>>(() => new Set());

  const draft = rebuild.editingDraft;
  const { trip } = draft;
  const listed = useMemo(() => getListedPlaces(draft), [draft]);
  const pinCount = listed.filter(({ tripPlace }) => tripPlace.is_pinned).length;
  // '새로 추가'한 trip_place id. 목록 배지·요약 개수·지도 점선 마커가 모두 이 집합 하나로 판정한다.
  const newIds = new Set(
    listed
      .filter(({ tripPlace }) => addedIds.has(tripPlace.id) || isNewlyAdded(tripPlace, trip.last_routed_at))
      .map(({ tripPlace }) => tripPlace.id),
  );
  const newCount = newIds.size;
  // 목록과 같은 getListedPlaces 순서로 만든 마커라 목록 번호와 마커 번호가 같다. '새로 추가'는 점선.
  const markers = getListedMarkers(draft).map((marker) => ({ ...marker, dashed: newIds.has(marker.id) }));
  // 다시 짜지 않은 변경이 있다(담은 장소 목록이 마지막 유효한 일정과 다르다). 저장되지 않는다.
  // 담았다가 바로 지워 목록이 처음과 같아지면 변경으로 보지 않는다.
  const unsaved = useMemo(
    () => !sameListedPlaces(rebuild.editingDraft, rebuild.lastValidDraft),
    [rebuild.editingDraft, rebuild.lastValidDraft],
  );

  // 입력할 때마다 검색한다. 늦게 도착한 이전 검색 결과는 버린다.
  useEffect(() => {
    const seq = ++searchSeq.current;
    const city = { name: trip.city_name, lat: trip.city_lat, lng: trip.city_lng };
    searchPlaces(query, city).then((found) => {
      if (seq === searchSeq.current) setResults(found);
    });
  }, [query, trip.city_name, trip.city_lat, trip.city_lng]);

  function edit(next: TripDraft) {
    // 다시 짜는 동안에는 목록을 바꾸지 않는다. 요청 중인 입력과 화면이 어긋나지 않게 하고 중복 요청을 막는다.
    if (rebuild.pending || leaving || next === draft) return;
    // 목록이 바뀌면 이전 재구성 결과·오류 안내는 더 이상 맞지 않는다. 마지막 유효한 일정은 그대로 둔다.
    setRebuild((state) => ({ ...state, editingDraft: next, error: null }));
  }

  function handleAdd(place: Place) {
    const next = addPlace(draft, place);
    const added = findTripPlaceFor(next, place);
    if (next === draft || !added) return;
    edit(next);
    if (!rebuild.pending && !leaving) setAddedIds((ids) => new Set(ids).add(added.id));
  }

  async function handleRebuild() {
    if (rebuild.pending || leaving || listed.length === 0) return;
    setRebuild(startRebuild);
    const result = await rebuildItinerary(draft);
    if (!mounted.current) return;
    setRebuild((state) => applyRebuildResult(state, result));
    if (result.ok) {
      // 새 유효 일정을 S3·S6와 함께 쓰는 초안 저장소에 두고 S6에서 확인한다.
      saveCurrentDraft(result.draft);
      setAddedIds(new Set());
      setLeaving(true);
      router.push(resultPath("rebuild"));
    }
    // 실패하면 applyRebuildResult가 편집 중인 목록과 마지막 유효한 일정을 그대로 둔다.
  }

  function handleBack(event: React.MouseEvent<HTMLAnchorElement>) {
    if (busy) {
      event.preventDefault();
      return;
    }
    if (
      unsaved &&
      !window.confirm("동선을 다시 짜지 않은 변경은 일정에 반영되지 않습니다. 변경을 버리고 일정 확인으로 돌아갈까요?")
    ) {
      event.preventDefault();
    }
  }

  const trimmed = query.trim();

  return (
    <main className="page">
      <header className="editor-header">
        <Link href={backHref} className="back-link" aria-disabled={busy || undefined} onClick={handleBack}>
          ← 일정 확인
        </Link>
        <p className="step-label-s4">S4 · 장소 추가·삭제</p>
        <h1 className="editor-title">{trip.city_name} 장소 편집</h1>
        {unsaved && (
          <p className="unsaved-note" role="status">
            아직 동선을 다시 짜지 않은 변경이 있습니다. &apos;동선 다시 짜기&apos;에 성공해야 일정에 반영됩니다.
          </p>
        )}
      </header>

      <section aria-labelledby={`${ids}-search`}>
        <h2 id={`${ids}-search`}>장소 검색</h2>
        <input
          className="place-search-input"
          type="search"
          placeholder="장소 이름·분류·주소로 검색 (예: 시장)"
          aria-label="장소 검색"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results.length > 0 && (
          <ul className="place-search-results" aria-label="장소 검색 결과">
            {results.map((place) => {
              const added = findTripPlaceFor(draft, place) !== undefined;
              return (
                <li key={place.provider_place_id}>
                  <span className="stop-name">{place.name}</span>
                  <span className="stop-category">{place.category}</span>
                  <button
                    type="button"
                    className="small-button"
                    disabled={added || rebuild.pending || leaving}
                    aria-label={added ? `${place.name} 담음` : `${place.name} 담기`}
                    onClick={() => handleAdd(place)}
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
        {listed.length > 0 && (
          <>
            <TripMap
              markers={markers}
              center={{ lat: trip.city_lat, lng: trip.city_lng }}
              label="담은 장소 지도"
            />
            <p className="list-hint">핀을 켠 장소는 동선을 다시 짤 때 꼭 포함됩니다. 날짜·순서·시각은 바뀔 수 있어요.</p>
          </>
        )}
        {listed.length === 0 ? (
          <p className="empty">담은 장소가 없습니다. 위에서 장소를 검색해 담아 주세요.</p>
        ) : (
          <ol className="place-list">
            {listed.map(({ tripPlace, place }) => {
              const isNewPlace = newIds.has(tripPlace.id);
              return (
                <li key={tripPlace.id}>
                  <span
                    className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}${isNewPlace ? " marker-new" : ""}`}
                    aria-label={`목록 번호 ${tripPlace.list_no}`}
                  >
                    {tripPlace.list_no}
                  </span>
                  <span className="place-list-body">
                    <span className="stop-name">
                      {place.name}
                      {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
                      {isNewPlace && <span className="new-badge">새로 추가</span>}
                    </span>
                    <span className="stop-category">{place.category}</span>
                  </span>
                  {/* 보이는 글자와 읽히는 이름을 같게 둔다(음성 명령으로 '핀 해제'를 눌러도 찾을 수 있게). */}
                  <button
                    type="button"
                    className={`pin-toggle${tripPlace.is_pinned ? " is-on" : ""}`}
                    aria-label={`${place.name} ${tripPlace.is_pinned ? "핀 해제" : "핀"}`}
                    disabled={busy}
                    onClick={() => edit(setPlacePinned(draft, tripPlace.id, !tripPlace.is_pinned))}
                  >
                    {tripPlace.is_pinned ? "핀 해제" : "핀"}
                  </button>
                  <button
                    type="button"
                    className="small-button danger"
                    aria-label={`${place.name} 삭제`}
                    disabled={rebuild.pending || leaving}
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
        {rebuild.error && (
          <p className="rebuild-error" role="alert">
            동선을 다시 짜지 못했습니다. 편집한 목록은 그대로 두었습니다. ({rebuild.error.code})
            <br />
            {rebuild.error.message}
          </p>
        )}
        <button
          type="button"
          className="rebuild-button"
          disabled={listed.length === 0 || rebuild.pending || leaving}
          onClick={handleRebuild}
        >
          {rebuild.pending
            ? "동선을 다시 짜는 중…"
            : leaving
              ? "결과 화면으로 이동하는 중…"
              : rebuild.error
                ? "다시 시도"
                : "동선 다시 짜기"}
        </button>
      </section>
    </main>
  );
}
