/**
 * F-12 길게 눌러 끌기 (Pointer Events, 라이브러리 없음).
 *
 * - 항목을 LONG_PRESS_MS 동안 누르면 끌기가 시작된다. 그 전에 MOVE_TOLERANCE_PX 넘게 움직이면
 *   스크롤로 보고 끌기를 시작하지 않는다.
 * - 끄는 동안 원래 항목은 제자리에 남아 '원래 자리'를 표시하고, 떠 있는 사본이 손가락을 따라온다.
 *   놓을 틈(gap)은 지금 보이는 목록의 항목 중앙선과 포인터 위치로 정한다.
 * - 다른 날로 옮기기
 *   - 날짜 탭 위에 놓으면 그날 끝으로 옮긴다(findDayTarget이 탭을 찾는다).
 *   - 화면 왼쪽·오른쪽 가장자리에 EDGE_DWELL_MS 머물면 onEdge로 앞·뒤 날짜를 연다. 끌기는 이어지고,
 *     새로 보이는 날의 목록을 다시 재서 그 안에 놓을 수 있다.
 * - 놓으면 onDrop(source, target)을 부른다. 제자리 여부는 부르는 쪽이 판단한다.
 *   Esc·pointercancel은 끌기를 취소한다.
 * - 버튼·입력 위에서 누른 경우는 끌기로 보지 않는다(시각·위아래·다른 날 버튼이 그대로 동작).
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 250;
const MOVE_TOLERANCE_PX = 8;
/** 가장자리로 보는 화면 좌우 폭 */
export const EDGE_PX = 32;
const EDGE_DWELL_MS = 600;

function preventTouchScroll(event: TouchEvent) {
  event.preventDefault();
}

export type EdgeDirection = "prev" | "next";

export interface DragSource<T> {
  dayNo: number;
  index: number;
  payload: T;
}

export type DropTarget =
  /** 지금 보이는 날의 목록. gap은 0(첫 항목 앞)~n(마지막 뒤) */
  | { kind: "list"; dayNo: number; gap: number }
  /** 날짜 탭. 그날 끝으로 */
  | { kind: "day"; dayNo: number };

export interface DragState<T> {
  source: DragSource<T>;
  /** 날짜 탭 위면 kind "day" */
  target: DropTarget;
  edge: EdgeDirection | null;
  /** 떠 있는 사본 위치 (viewport 기준) */
  ghost: { left: number; top: number; width: number };
}

interface Press<T> {
  pointerId: number;
  source: DragSource<T>;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
  element: HTMLElement;
  edgeTimer: ReturnType<typeof setTimeout> | null;
  edge: EdgeDirection | null;
  lastX: number;
  lastY: number;
  /** 끌기 시작 후 값. mids는 보이는 날이 바뀌면 다시 잰다. */
  active: null | { mids: number[]; offsetY: number; left: number; width: number };
}

interface Options<T> {
  /** 지금 보이는 날 */
  dayNo: number;
  /** 지금 보이는 날의 항목 수 */
  count: number;
  disabled: boolean;
  onDrop: (source: DragSource<T>, target: DropTarget) => void;
  /** 포인터 아래 날짜 탭의 day_no. 없으면 null */
  findDayTarget: (x: number, y: number) => number | null;
  onEdge: (direction: EdgeDirection) => void;
}

export function useReorderDrag<T>({ dayNo, count, disabled, onDrop, findDayTarget, onEdge }: Options<T>) {
  const [drag, setDrag] = useState<DragState<T> | null>(null);
  const itemsRef = useRef<(HTMLElement | null)[]>([]);
  const pressRef = useRef<Press<T> | null>(null);
  const latest = useRef({ dayNo, count, onDrop, findDayTarget, onEdge });
  useLayoutEffect(() => {
    latest.current = { dayNo, count, onDrop, findDayTarget, onEdge };
  });

  const end = useCallback(() => {
    const press = pressRef.current;
    if (press) {
      clearTimeout(press.timer);
      if (press.edgeTimer) clearTimeout(press.edgeTimer);
      press.element.removeEventListener("touchmove", preventTouchScroll);
    }
    pressRef.current = null;
    setDrag(null);
  }, []);

  /** 지금 보이는 목록의 항목 중앙선(page 기준) */
  const measureMids = useCallback(
    () =>
      itemsRef.current.slice(0, latest.current.count).map((el) => {
        const r = el?.getBoundingClientRect();
        return r ? r.top + r.height / 2 + window.scrollY : Number.POSITIVE_INFINITY;
      }),
    [],
  );

  /** 마지막 포인터 위치로 놓을 곳·사본 위치를 다시 정한다. */
  const update = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const { mids, offsetY, left, width } = press.active;
    const x = press.lastX;
    const y = press.lastY;
    const tabDay = latest.current.findDayTarget(x, y);
    const target: DropTarget =
      tabDay !== null
        ? { kind: "day", dayNo: tabDay }
        : { kind: "list", dayNo: latest.current.dayNo, gap: mids.filter((mid) => mid < y + window.scrollY).length };
    setDrag({ source: press.source, target, edge: press.edge, ghost: { left, top: y - offsetY, width } });
  }, []);

  const setEdge = useCallback(
    (edge: EdgeDirection | null) => {
      const press = pressRef.current;
      if (!press || press.edge === edge) return;
      if (press.edgeTimer) clearTimeout(press.edgeTimer);
      press.edge = edge;
      press.edgeTimer = null;
      // 머무는 동안 EDGE_DWELL_MS마다 한 날씩 넘긴다.
      const arm = () => {
        press.edgeTimer = setTimeout(() => {
          if (pressRef.current !== press || press.edge !== edge || !edge) return;
          latest.current.onEdge(edge);
          arm();
        }, EDGE_DWELL_MS);
      };
      if (edge) arm();
    },
    [],
  );

  const activate = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    const own = itemsRef.current[press.source.index]?.getBoundingClientRect();
    if (!own) return end();
    press.active = { mids: measureMids(), offsetY: press.startY - own.top, left: own.left, width: own.width };
    // 다른 날을 열면 누른 항목이 화면에서 빠진다. 터치 이벤트는 계속 그 요소로 가므로 거기서도 스크롤을 막는다.
    press.element.addEventListener("touchmove", preventTouchScroll, { passive: false });
    try {
      press.element.setPointerCapture(press.pointerId);
    } catch {
      // 이미 손을 뗀 경우. 다음 pointerup에서 정리된다.
    }
    navigator.vibrate?.(20);
    update();
  }, [end, measureMids, update]);

  // 끄는 중 보이는 날이 바뀌면 새 목록을 다시 잰다.
  useLayoutEffect(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    press.active.mids = measureMids();
    update();
  }, [dayNo, count, measureMids, update]);

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      if (!press.active) {
        if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > MOVE_TOLERANCE_PX) end();
        return;
      }
      setEdge(
        event.clientX < EDGE_PX ? "prev" : event.clientX > window.innerWidth - EDGE_PX ? "next" : null,
      );
      update();
    }
    function onUp(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.active) {
        press.lastX = event.clientX;
        press.lastY = event.clientY;
        const tabDay = latest.current.findDayTarget(event.clientX, event.clientY);
        const target: DropTarget =
          tabDay !== null
            ? { kind: "day", dayNo: tabDay }
            : {
                kind: "list",
                dayNo: latest.current.dayNo,
                gap: press.active.mids.filter((mid) => mid < event.clientY + window.scrollY).length,
              };
        const { source } = press;
        end();
        latest.current.onDrop(source, target);
        return;
      }
      end();
    }
    function onCancel(event: PointerEvent) {
      if (pressRef.current && event.pointerId === pressRef.current.pointerId) end();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && pressRef.current) end();
    }
    // 끄는 중에는 터치 스크롤을 막는다 (passive: false여야 preventDefault가 듣는다).
    function onTouchMove(event: TouchEvent) {
      if (pressRef.current?.active) event.preventDefault();
    }
    // 길게 누를 때 뜨는 모바일 메뉴를 막는다.
    function onContextMenu(event: Event) {
      if (pressRef.current) event.preventDefault();
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onContextMenu);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onContextMenu);
    };
  }, [end, setEdge, update]);

  // 편집이 막히거나 화면을 떠나면 진행 중인 끌기를 정리한다.
  useEffect(() => {
    if (disabled) end();
  }, [disabled, end]);
  useEffect(() => end, [end]);

  /** 항목 요소에 붙일 props. payload는 떠 있는 사본 표시와 onDrop에 그대로 돌려준다. */
  function itemProps(index: number, payload: T) {
    return {
      ref: (el: HTMLElement | null) => {
        itemsRef.current[index] = el;
      },
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (disabled || pressRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
        if ((event.target as HTMLElement).closest("button, input, a, select, textarea")) return;
        pressRef.current = {
          pointerId: event.pointerId,
          source: { dayNo: latest.current.dayNo, index, payload },
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          timer: setTimeout(activate, LONG_PRESS_MS),
          element: event.currentTarget,
          edgeTimer: null,
          edge: null,
          active: null,
        };
      },
    };
  }

  return { drag, itemProps, cancel: end };
}
