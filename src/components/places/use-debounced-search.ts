"use client";

/**
 * 입력하는 동안 자동으로 검색하는 훅 (F-01 여행지, F-02 장소 공통).
 * - 디바운스: 입력이 delayMs 동안 멈추면 검색한다. 엔터·검색 버튼(searchNow)은 바로 검색한다.
 * - 한글 조합 중(끝 글자가 'ㅎ'처럼 낱자)이면 자동 검색을 미룬다.
 * - 늦게 도착한 이전 응답은 버린다. 같은 검색어·범위를 연달아 요청하지 않는다.
 * - 실패하면 오류 상태와 다시 시도(retry)를 준다.
 * 호출량 제한·결과 캐시는 검색 함수(searchPlaces 등)와 서버가 맡는다.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type DebouncedSearchState<T> =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | { status: "done"; query: string; result: T }
  | { status: "error"; query: string; code: string; message: string };

interface Options {
  /** 입력이 멈춘 뒤 자동 검색까지 기다리는 시간 */
  delayMs?: number;
  /** 범위가 바뀌면(예: 여행지) 같은 검색어도 다시 검색한다. */
  scopeKey?: string;
  /** false면 자동 검색하지 않는다(예: 여행지를 이미 고름). */
  enabled?: boolean;
}

/** 끝 글자가 조합 중인 한글 낱자(자음·모음)면 true */
function isComposingHangul(text: string): boolean {
  return /[ㄱ-ㆎ]$/.test(text);
}

function errorInfo(error: unknown): { code: string; message: string } {
  const code = typeof (error as { code?: unknown })?.code === "string" ? (error as { code: string }).code : "PROVIDER_ERROR";
  const message = error instanceof Error && error.message ? error.message : "검색하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  return { code, message };
}

export function useDebouncedSearch<T>(
  query: string,
  search: (query: string) => Promise<T>,
  { delayMs = 350, scopeKey = "", enabled = true }: Options = {},
) {
  const [state, setState] = useState<DebouncedSearchState<T>>({ status: "idle" });
  const requestNo = useRef(0);
  const lastRun = useRef<string | null>(null);
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  });

  const run = useCallback(
    (raw: string, force = false) => {
      const q = raw.trim();
      const runKey = `${scopeKey}|${q}`;
      if (!q) {
        requestNo.current += 1;
        lastRun.current = null;
        setState({ status: "idle" });
        return;
      }
      // 같은 검색을 연달아 보내지 않는다(다시 시도는 force).
      if (!force && runKey === lastRun.current) return;
      lastRun.current = runKey;
      const no = ++requestNo.current;
      setState({ status: "loading", query: q });
      searchRef.current(q).then(
        (result) => {
          if (no === requestNo.current) setState({ status: "done", query: q, result });
        },
        (error: unknown) => {
          if (no !== requestNo.current) return;
          lastRun.current = null; // 실패한 검색은 같은 검색어로 다시 할 수 있다.
          setState({ status: "error", query: q, ...errorInfo(error) });
        },
      );
    },
    [scopeKey],
  );

  useEffect(() => {
    if (!enabled) {
      requestNo.current += 1;
      lastRun.current = null;
      setState({ status: "idle" });
      return;
    }
    const q = query.trim();
    if (!q) {
      run("");
      return;
    }
    if (isComposingHangul(q)) return;
    const timer = setTimeout(() => run(q), delayMs);
    return () => clearTimeout(timer);
  }, [query, enabled, delayMs, run]);

  // 화면을 떠나면 늦게 온 응답을 버린다.
  useEffect(
    () => () => {
      requestNo.current += 1;
    },
    [],
  );

  return {
    state,
    /** 엔터·검색 버튼: 기다리지 않고 바로 검색한다. */
    searchNow: () => run(query),
    /** 실패한 검색을 다시 한다. */
    retry: () => run(state.status === "error" ? state.query : query, true),
  };
}
