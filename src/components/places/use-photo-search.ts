"use client";

/**
 * 사진으로 장소 찾기의 진행 상태 (F-02). PlaceSearch가 쓴다.
 * 사진을 모두 읽은 뒤 확실한 장소를 사진 순서대로 한꺼번에 담는다. 나머지는 사용자가 고른다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { findPlacesInPhotos } from "@/lib/place-photo/client";
import { summarizePhotos, type PhotoSummary } from "@/lib/place-photo/summary";
import { MAX_PHOTOS } from "@/lib/place-photo/types";
import type { CitySelection, Place } from "@/types";

export type PhotoSearchState =
  | { status: "idle" }
  /** skipped: 한 번에 넣을 수 있는 수를 넘어 읽지 않은 사진 수 */
  | { status: "loading"; finished: number; total: number; skipped: number }
  | { status: "done"; summary: PhotoSummary; skipped: number };

interface Options {
  city: CitySelection;
  isAdded: (place: Place) => boolean;
  onAdd: (places: Place[]) => void;
  disabled: boolean;
}

export function usePhotoSearch(options: Options) {
  const [state, setState] = useState<PhotoSearchState>({ status: "idle" });
  const running = useRef<AbortController | null>(null);
  // 사진을 읽는 동안 목록이 바뀔 수 있으므로, 담을 때는 가장 최근 화면의 함수를 쓴다.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => () => running.current?.abort(), []);

  const start = useCallback(async (chosen: readonly File[]) => {
    const files = chosen.slice(0, MAX_PHOTOS);
    if (files.length === 0) return;
    const skipped = chosen.length - files.length;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setState({ status: "loading", finished: 0, total: files.length, skipped });
    const outcomes = await findPlacesInPhotos(files, latest.current.city, controller.signal, (finished) => {
      if (!controller.signal.aborted) setState({ status: "loading", finished, total: files.length, skipped });
    });
    if (controller.signal.aborted) return;
    const { isAdded, onAdd, disabled } = latest.current;
    const summary = summarizePhotos(outcomes, isAdded, !disabled);
    if (summary.toAdd.length > 0) onAdd(summary.toAdd);
    setState({ status: "done", summary, skipped });
  }, []);

  /** 끝난 결과를 지운다. 읽는 중이면 그대로 둔다. */
  const clear = useCallback(() => setState((current) => (current.status === "loading" ? current : { status: "idle" })), []);

  return { state, start, clear };
}
