"use client";

/**
 * F-14 확인용 화면: 임시 S4 편집 → rebuildItinerary → S6.
 *
 * 실제 S4(F-07~F-11)와 장소 편집 함수(F-01~F-06의 addPlace·removePlace·setPlacePinned)가 머지되기 전까지
 * 부산 샘플로 장소 담기·핀을 바꿔 보는 임시 입력이다. S4가 머지되면 S4의 '동선 다시 짜기'가
 * 같은 rebuildItinerary와 RebuildState 함수를 호출하게 하고 이 화면은 지운다.
 */
import { useRef, useState } from "react";
import { RebuildResult } from "@/components/rebuild/RebuildResult";
import { generateItinerary, type GenerateItinerary } from "@/lib/rebuild/generate-itinerary";
import {
  applyRebuildResult,
  createRebuildState,
  rebuildItinerary,
  rebuildItineraryWith,
  startRebuild,
  type RebuildState,
} from "@/lib/rebuild/rebuild-itinerary";
import { busanSample } from "@/lib/sample";
import { groupByDay } from "@/lib/trip";
import type { Place, TripDraft } from "@/types";
import styles from "./RebuildCheck.module.css";

/** 샘플에서 담을 수 있는 장소 전체 */
const CATALOG: Place[] = busanSample.generatedDraft.places;

type GeneratorMode = "ok" | "no_feasible" | "routing_error" | "drop_pin" | "out_of_window";

const MODE_LABEL: Record<GeneratorMode, string> = {
  ok: "정상 응답",
  no_feasible: "NO_FEASIBLE_ROUTE 반환",
  routing_error: "이동 서비스 예외 (→ ROUTING_UNAVAILABLE)",
  drop_pin: "핀 하나 빠진 성공 응답 (→ 검증 실패)",
  out_of_window: "17:00을 넘긴 성공 응답 (→ 검증 실패)",
};

/** 확인용으로 F-05 응답을 바꿔 끼운다. 정상 응답은 rebuildItinerary(draft)를 그대로 호출한다. */
function generatorFor(mode: Exclude<GeneratorMode, "ok">): GenerateItinerary {
  switch (mode) {
    case "no_feasible":
      return () => ({ ok: false, code: "NO_FEASIBLE_ROUTE", message: "조건에 맞는 동선을 찾지 못했어요. 장소나 핀을 바꿔 다시 시도해 주세요." });
    case "routing_error":
      return () => Promise.reject(new Error("routing provider timeout"));
    case "drop_pin":
      return async (draft) => {
        const result = await generateItinerary(draft);
        if (!result.ok) return result;
        const pinned = new Set(draft.trip_places.filter((tp) => tp.is_pinned).map((tp) => tp.id));
        const dropIndex = result.draft.itinerary_items.findIndex((item) => pinned.has(item.trip_place_id));
        return {
          ok: true,
          draft: { ...result.draft, itinerary_items: result.draft.itinerary_items.filter((_, i) => i !== dropIndex) },
        };
      };
    case "out_of_window":
      return async (draft) => {
        const result = await generateItinerary(draft);
        if (!result.ok) return result;
        const [first, ...rest] = result.draft.itinerary_items;
        return { ok: true, draft: { ...result.draft, itinerary_items: [{ ...first, arrive_time: "16:30" }, ...rest] } };
      };
  }
}

// ── 임시 S4 편집 (F-01~F-06 장소 편집 함수 대역) ──
// 연동 규격과 같은 형태로 둔다: addPlace(draft, place), removePlace(draft, tripPlaceId),
// setPlacePinned(draft, tripPlaceId, pinned). 편집 대상은 provider_place_id가 아니라 trip_places.id다.

function removePlace(draft: TripDraft, tripPlaceId: string): TripDraft {
  const removed = draft.trip_places.find((tp) => tp.id === tripPlaceId);
  if (!removed) return draft;
  const trip_places = draft.trip_places
    .filter((tp) => tp.id !== tripPlaceId)
    .sort((a, b) => a.list_no - b.list_no)
    .map((tp, i) => ({ ...tp, list_no: i + 1 }));
  return {
    ...draft,
    places: draft.places.filter((p) => p.id !== removed.place_id),
    trip_places,
    itinerary_items: draft.itinerary_items.filter((item) => item.trip_place_id !== tripPlaceId),
  };
}

function addPlace(draft: TripDraft, place: Place): TripDraft {
  if (draft.trip_places.some((tp) => tp.place_id === place.id)) return draft; // 같은 여행에 중복 담기 없음
  return {
    ...draft,
    places: [...draft.places, place],
    trip_places: [
      ...draft.trip_places,
      {
        id: crypto.randomUUID(),
        trip_id: draft.trip.id,
        place_id: place.id,
        list_no: draft.trip_places.length + 1,
        is_pinned: false,
        added_at: new Date().toISOString(),
      },
    ],
  };
}

function setPlacePinned(draft: TripDraft, tripPlaceId: string, pinned: boolean): TripDraft {
  return {
    ...draft,
    trip_places: draft.trip_places.map((tp) => (tp.id === tripPlaceId ? { ...tp, is_pinned: pinned } : tp)),
  };
}

function isNewlyAdded(draft: TripDraft, addedAt: string): boolean {
  const routedAt = draft.trip.last_routed_at;
  return routedAt !== null && Date.parse(addedAt) > Date.parse(routedAt);
}

/** "1일차: A → B" 형태 요약 */
function summarizeSchedule(draft: TripDraft): string[] {
  return groupByDay(draft).map(
    (day) => `${day.day_no}일차: ${day.entries.map((e) => e.place.name).join(" → ") || "배치 없음"}`,
  );
}

export function RebuildCheck() {
  const [state, setState] = useState<RebuildState>(() => createRebuildState(busanSample.generatedDraft));
  const [view, setView] = useState<"s4" | "s6">("s4");
  const [mode, setMode] = useState<GeneratorMode>("ok");
  const inFlight = useRef(false);

  const { editingDraft, lastValidDraft, pending, error } = state;

  const edit = (change: (draft: TripDraft) => TripDraft) =>
    setState((s) => ({ ...s, editingDraft: change(s.editingDraft) }));

  async function handleRebuild() {
    if (inFlight.current) return; // 중복 클릭 방지
    inFlight.current = true;
    setState(startRebuild);
    const result =
      mode === "ok" ? await rebuildItinerary(editingDraft) : await rebuildItineraryWith(editingDraft, generatorFor(mode));
    setState((s) => applyRebuildResult(s, result));
    inFlight.current = false;
    if (result.ok) setView("s6");
  }

  if (view === "s6") {
    return (
      <>
        <RebuildResult draft={lastValidDraft} />
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => setView("s4")}>
            다시 수정
          </button>
          <button type="button" className={styles.primary} disabled title="F-16 저장은 다음 작업 단위">
            저장 (F-16 예정)
          </button>
        </div>
      </>
    );
  }

  const includedByPlaceId = new Map(editingDraft.trip_places.map((tp) => [tp.place_id, tp]));
  const pinCount = editingDraft.trip_places.filter((tp) => tp.is_pinned).length;

  return (
    <>
      <section aria-labelledby="s4-title">
        <h2 id="s4-title">장소 추가·삭제 (임시 S4)</h2>
        <p className="empty">
          담은 장소 {editingDraft.trip_places.length}곳 · 핀 {pinCount}곳
        </p>
        <ul className={styles.placeRows}>
          {CATALOG.map((place) => {
            const tripPlace = includedByPlaceId.get(place.id);
            return (
              <li key={place.id} className={styles.placeRow}>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={!!tripPlace}
                    disabled={pending}
                    onChange={() => edit((d) => (tripPlace ? removePlace(d, tripPlace.id) : addPlace(d, place)))}
                  />
                  <span className={`marker marker-list${tripPlace?.is_pinned ? " marker-pinned" : ""}`}>
                    {tripPlace ? tripPlace.list_no : "–"}
                  </span>
                  <span className="stop-name">{place.name}</span>
                  {tripPlace && isNewlyAdded(editingDraft, tripPlace.added_at) && (
                    <span className={styles.newBadge}>새로 추가</span>
                  )}
                </label>
                {tripPlace && (
                  <button
                    type="button"
                    className={tripPlace.is_pinned ? styles.pinOn : styles.pinOff}
                    aria-pressed={tripPlace.is_pinned}
                    disabled={pending}
                    onClick={() => edit((d) => setPlacePinned(d, tripPlace.id, !tripPlace.is_pinned))}
                  >
                    핀
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <fieldset className={styles.modes}>
        <legend>임시 F-05 응답 (확인용)</legend>
        {(Object.keys(MODE_LABEL) as GeneratorMode[]).map((m) => (
          <label key={m}>
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />{" "}
            {MODE_LABEL[m]}
          </label>
        ))}
      </fieldset>

      {error && (
        <div className={styles.error} role="alert">
          <p>
            <strong>{error.code}</strong> {error.message}
          </p>
          <p className={styles.preserved}>
            편집 중 입력 보존: 장소 {editingDraft.trip_places.length}곳 · 핀 {pinCount}곳 (위 목록)
          </p>
          <div className={styles.preserved}>
            마지막 유효한 일정 보존 (이전 장소 목록 기준, 이번 편집의 결과 아님):
            <ul>
              {summarizeSchedule(lastValidDraft).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={pending} onClick={handleRebuild}>
          {pending ? "동선 짜는 중…" : error ? "다시 시도" : "동선 다시 짜기"}
        </button>
      </div>
    </>
  );
}
