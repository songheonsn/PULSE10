/**
 * F-12 길게 눌러 끌기 (Pointer Events, 라이브러리 없음).
 *
 * - 항목을 LONG_PRESS_MS 동안 누르면 끌기가 시작된다. 그 전에 MOVE_TOLERANCE_PX 넘게 움직이면
 *   스크롤로 보고 끌기를 시작하지 않는다.
 * - 끄는 동안 원래 항목은 제자리에 남아 '원래 자리'를 표시하고, 떠 있는 사본이 손가락을 따라온다.
 *   놓을 위치(gap)는 끌기 시작 시점에 잰 항목 중앙선과 포인터 위치로 정한다.
 * - 놓으면 onDrop(fromIndex, toIndex)를 부른다. toIndex는 옮긴 뒤 목록의 0부터 시작하는 위치다.
 *   제자리면 부르지 않는다. Esc·pointercancel은 끌기를 취소한다.
 * - 버튼·입력 위에서 누른 경우는 끌기로 보지 않는다(시각 버튼·위아래 버튼이 그대로 동작).
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 250;
const MOVE_TOLERANCE_PX = 8;

export interface DragState {
  fromIndex: number;
  /** 놓을 틈. 0이면 첫 항목 앞, n이면 마지막 항목 뒤 */
  gap: number;
  /** 떠 있는 사본 위치 (viewport 기준) */
  ghost: { left: number; top: number; width: number };
}

interface Press {
  pointerId: number;
  index: number;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
  element: HTMLElement;
  /** 끌기 시작 시 잰 값 */
  active: null | { mids: number[]; offsetY: number; left: number; width: number };
}

interface Options {
  disabled: boolean;
  onDrop: (fromIndex: number, toIndex: number) => void;
}

export function useReorderDrag({ disabled, onDrop }: Options) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const itemsRef = useRef<(HTMLElement | null)[]>([]);
  const pressRef = useRef<Press | null>(null);
  const onDropRef = useRef(onDrop);
  useLayoutEffect(() => {
    onDropRef.current = onDrop;
  });

  const end = useCallback(() => {
    const press = pressRef.current;
    if (press) clearTimeout(press.timer);
    pressRef.current = null;
    setDrag(null);
  }, []);

  const gapAt = (mids: number[], pageY: number) => mids.filter((mid) => mid < pageY).length;

  const activate = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    const rects = itemsRef.current.map((el) => el?.getBoundingClientRect() ?? null);
    const own = rects[press.index];
    if (!own) return end();
    const mids = rects.map((r) => (r ? r.top + r.height / 2 + window.scrollY : Number.POSITIVE_INFINITY));
    press.active = { mids, offsetY: press.startY - own.top, left: own.left, width: own.width };
    try {
      press.element.setPointerCapture(press.pointerId);
    } catch {
      // 이미 손을 뗀 경우. 다음 pointerup에서 정리된다.
    }
    navigator.vibrate?.(20);
    setDrag({
      fromIndex: press.index,
      gap: gapAt(mids, press.startY + window.scrollY),
      ghost: { left: own.left, top: own.top, width: own.width },
    });
  }, [end]);

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (!press.active) {
        if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > MOVE_TOLERANCE_PX) end();
        return;
      }
      const { mids, offsetY, left, width } = press.active;
      setDrag({
        fromIndex: press.index,
        gap: gapAt(mids, event.clientY + window.scrollY),
        ghost: { left, top: event.clientY - offsetY, width },
      });
    }
    function onUp(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.active) {
        const gap = gapAt(press.active.mids, event.clientY + window.scrollY);
        const toIndex = gap > press.index ? gap - 1 : gap;
        if (toIndex !== press.index) onDropRef.current(press.index, toIndex);
      }
      end();
    }
    function onCancel(event: PointerEvent) {
      if (pressRef.current && event.pointerId === pressRef.current.pointerId) end();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") end();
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
  }, [end]);

  // 화면을 떠나거나 편집이 막히면 진행 중인 끌기를 정리한다.
  useEffect(() => {
    if (disabled) end();
  }, [disabled, end]);
  useEffect(() => end, [end]);

  /** 항목 요소에 붙일 props */
  function itemProps(index: number) {
    return {
      ref: (el: HTMLElement | null) => {
        itemsRef.current[index] = el;
      },
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (disabled || pressRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
        if ((event.target as HTMLElement).closest("button, input, a, select, textarea")) return;
        pressRef.current = {
          pointerId: event.pointerId,
          index,
          startX: event.clientX,
          startY: event.clientY,
          timer: setTimeout(activate, LONG_PRESS_MS),
          element: event.currentTarget,
          active: null,
        };
      },
    };
  }

  return { drag, itemProps, cancel: end };
}
