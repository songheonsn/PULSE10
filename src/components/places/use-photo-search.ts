"use client";

/**
 * 사진으로 장소 찾기의 진행 상태 (F-02). PlaceSearch가 쓴다.
 * 사진에서 장소를 한 곳만 읽었고 검색 결과가 확실히 같은 곳이면 바로 담는다. 나머지는 사용자가 고른다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { findPlacesInPhoto, type PhotoMatch } from "@/lib/place-photo/client";
import type { CitySelection, Place } from "@/types";

export type PhotoSearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  /** added: 자동으로 담은 장소, already: 이미 담겨 있던 장소 */
  | { status: "done"; matches: PhotoMatch[]; added: Place | null; already: Place | null };

interface Options {
  city: CitySelection;
  isAdded: (place: Place) => boolean;
  onAdd: (place: Place) => void;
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

  const start = useCallback(async (file: File) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setState({ status: "loading" });
    try {
      const matches = await findPlacesInPhoto(file, latest.current.city, controller.signal);
      if (controller.signal.aborted) return;
      const { isAdded, onAdd, disabled } = latest.current;
      const same = matches.length === 1 ? matches[0].same : null;
      const already = same && isAdded(same) ? same : null;
      const added = same && !already && !disabled ? same : null;
      if (added) onAdd(added);
      setState({ status: "done", matches: added || already ? [] : matches, added, already });
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({ status: "error", message: error instanceof Error ? error.message : "사진을 읽지 못했어요. 다시 시도해 주세요." });
    }
  }, []);

  /** 끝난 결과를 지운다. 읽는 중이면 그대로 둔다. */
  const clear = useCallback(() => setState((current) => (current.status === "loading" ? current : { status: "idle" })), []);

  return { state, start, clear };
}
