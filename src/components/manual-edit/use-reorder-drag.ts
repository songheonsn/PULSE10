/**
 * F-12 길게 눌러 끌기 (Pointer Events, 라이브러리 없음).
 *
 * - 항목의 드래그 손잡이(handleProps)를 LONG_PRESS_MS 동안 누르면 끌기가 시작된다.
 *   그 전에 MOVE_TOLERANCE_PX 넘게 움직이면 끌기를 시작하지 않는다.
 * - 끄는 동안 원래 항목은 제자리에 남아 '원래 자리'를 표시하고, 떠 있는 사본이 손가락을 따라온다.
 *   놓을 틈(gap)은 지금 보이는 목록의 항목 중앙선과 포인터 위치로 정한다.
 * - 다른 날로 옮기기 (날짜 탭 기준)
 *   - 날짜 탭 위에서 바로 놓으면 그날 끝으로 옮긴다(findDayTarget이 탭을 찾는다).
 *   - 지금 보이지 않는 날의 탭 위에 TAB_DWELL_MS 머물면 onOpenDay로 그 날을 연다. 끌기는 이어지고,
 *     새로 보이는 날의 목록을 다시 재서 원하는 자리에 놓을 수 있다. 한 번 열면 그 탭에서는 다시 넘기지 않는다.
 * - 끄는 동안 화면이 스크롤되도록, 포인터가 화면 위(날짜 탭 줄 바로 아래)·아래 끝 근처면 화면을,
 *   날짜 탭 줄의 좌우 끝 근처면 탭 줄을 자동으로 스크롤한다. 스크롤되면 놓을 위치를 다시 잰다.
 * - 날짜 탭과 일정 목록(isInsideList) 밖에서 놓으면 취소한다(target.kind "none").
 * - 놓으면 onDrop(source, target)을 부른다. 제자리·취소 여부는 부르는 쪽이 판단한다.
 *   Esc·pointercancel로 취소하면 onCancel(source)을 부른다.
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 250;
const MOVE_TOLERANCE_PX = 8;
const TAB_DWELL_MS = 500;
/** 이 거리 안으로 화면 위·아래 끝에 다가가면 화면을 스크롤한다. */
const SCROLL_ZONE_PX = 56;
/** 이 거리 안으로 탭 줄 좌우 끝에 다가가면 탭 줄을 가로로 스크롤한다. */
const TAB_SCROLL_ZONE_PX = 40;
/** 한 프레임에 스크롤하는 최대 거리 */
const MAX_SCROLL_STEP_PX = 14;

function preventTouchScroll(event: TouchEvent) {
  event.preventDefault();
}

/** zone 안으로 깊이 들어갈수록 빠르게 (1 ~ MAX_SCROLL_STEP_PX) */
function scrollStep(depth: number, zone: number) {
  return Math.ceil(MAX_SCROLL_STEP_PX * Math.min(Math.max(depth / zone, 0), 1));
}

export interface DragSource<T> {
  dayNo: number;
  index: number;
  payload: T;
}

export type DropTarget =
  /** 지금 보이는 날의 목록. gap은 0(첫 항목 앞)~n(마지막 뒤) */
  | { kind: "list"; dayNo: number; gap: number }
  /** 날짜 탭. 그날 끝으로 */
  | { kind: "day"; dayNo: number }
  /** 날짜 탭·일정 목록 밖. 놓으면 취소 */
  | { kind: "none" };

export interface DragState<T> {
  source: DragSource<T>;
  target: DropTarget;
  /** 머물러 여는 중인 날짜 탭의 day_no. 없으면 null */
  openingDayNo: number | null;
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
  /** 날짜 탭 위에 머문 시간 재기 */
  dwellTimer: ReturnType<typeof setTimeout> | null;
  dwellDayNo: number | null;
  /** 자동 스크롤 */
  frame: number | null;
  lastX: number;
  lastY: number;
  /** 끌기 시작 후 값. mids는 보이는 날이 바뀌거나 화면이 스크롤되면 다시 잰다. */
  active: null | { mids: number[]; offsetY: number; left: number; width: number };
}

interface Options<T> {
  /** 지금 보이는 날 */
  dayNo: number;
  /** 지금 보이는 날의 항목 수 */
  count: number;
  disabled: boolean;
  onDrop: (source: DragSource<T>, target: DropTarget) => void;
  /** Esc·pointercancel로 끌기를 취소했을 때 */
  onCancel: (source: DragSource<T>) => void;
  /** 포인터 아래 날짜 탭의 day_no. 없으면 null */
  findDayTarget: (x: number, y: number) => number | null;
  /** 포인터가 일정 목록 영역 안인지. 밖에서 놓으면 취소한다. */
  isInsideList: (x: number, y: number) => boolean;
  /** 끄는 중 날짜 탭 위에 머물렀을 때 그 날 열기 */
  onOpenDay: (dayNo: number) => void;
  /** 날짜 탭 줄 요소. 자동 스크롤 기준(화면 위쪽 경계, 탭 줄 가로 스크롤)에 쓴다. */
  getTabList: () => HTMLElement | null;
}

/** 포인터 위치의 놓을 곳: 날짜 탭 → 목록 안의 틈 → 그 밖은 취소 */
function targetAt<T>(options: Options<T>, x: number, y: number, mids: number[]): DropTarget {
  const tabDay = options.findDayTarget(x, y);
  if (tabDay !== null) return { kind: "day", dayNo: tabDay };
  if (!options.isInsideList(x, y)) return { kind: "none" };
  return { kind: "list", dayNo: options.dayNo, gap: mids.filter((mid) => mid < y + window.scrollY).length };
}

export function useReorderDrag<T>(options: Options<T>) {
  const { dayNo, count, disabled } = options;
  const [drag, setDrag] = useState<DragState<T> | null>(null);
  const itemsRef = useRef<(HTMLElement | null)[]>([]);
  const pressRef = useRef<Press<T> | null>(null);
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const end = useCallback(() => {
    const press = pressRef.current;
    if (press) {
      clearTimeout(press.timer);
      if (press.dwellTimer) clearTimeout(press.dwellTimer);
      if (press.frame !== null) cancelAnimationFrame(press.frame);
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

  /** 날짜 탭 위에 머무는지 본다. 지금 보이지 않는 날의 탭이면 TAB_DWELL_MS 뒤 그 날을 연다. */
  const trackDwell = useCallback((target: DropTarget) => {
    const press = pressRef.current;
    if (!press) return;
    const dwellDayNo = target.kind === "day" && target.dayNo !== latest.current.dayNo ? target.dayNo : null;
    if (press.dwellDayNo === dwellDayNo) return;
    if (press.dwellTimer) clearTimeout(press.dwellTimer);
    press.dwellTimer = null;
    press.dwellDayNo = dwellDayNo;
    if (dwellDayNo === null) return;
    press.dwellTimer = setTimeout(() => {
      if (pressRef.current !== press || press.dwellDayNo !== dwellDayNo) return;
      press.dwellTimer = null;
      press.dwellDayNo = null;
      latest.current.onOpenDay(dwellDayNo);
    }, TAB_DWELL_MS);
  }, []);

  /** 마지막 포인터 위치로 놓을 곳·사본 위치를 다시 정한다. */
  const update = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const { mids, offsetY, left, width } = press.active;
    const target = targetAt(latest.current, press.lastX, press.lastY, mids);
    trackDwell(target);
    setDrag({
      source: press.source,
      target,
      openingDayNo: press.dwellDayNo,
      ghost: { left, top: press.lastY - offsetY, width },
    });
  }, [trackDwell]);

  /** 끄는 동안 매 프레임: 포인터가 끝 근처면 화면·탭 줄을 스크롤하고 놓을 위치를 다시 잰다. */
  const autoScroll = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const x = press.lastX;
    const y = press.lastY;
    const tabList = latest.current.getTabList();
    const bar = tabList?.getBoundingClientRect();
    // 위쪽 경계: 고정된 날짜 탭 줄의 아래. 탭 줄 위에서는 탭에 놓을 수 있어야 하므로 스크롤하지 않는다.
    const topLine = bar && bar.bottom > 0 && bar.bottom < window.innerHeight / 2 ? bar.bottom : 0;
    const bottomLine = window.innerHeight;
    let dy = 0;
    if (y > topLine && y < topLine + SCROLL_ZONE_PX) dy = -scrollStep(topLine + SCROLL_ZONE_PX - y, SCROLL_ZONE_PX);
    else if (y > bottomLine - SCROLL_ZONE_PX) dy = scrollStep(y - (bottomLine - SCROLL_ZONE_PX), SCROLL_ZONE_PX);

    let scrolled = false;
    if (dy !== 0) {
      const before = window.scrollY;
      window.scrollBy(0, dy);
      scrolled = window.scrollY !== before;
    }
    if (tabList && bar && y >= bar.top && y <= bar.bottom) {
      let dx = 0;
      if (x < bar.left + TAB_SCROLL_ZONE_PX) dx = -scrollStep(bar.left + TAB_SCROLL_ZONE_PX - x, TAB_SCROLL_ZONE_PX);
      else if (x > bar.right - TAB_SCROLL_ZONE_PX) dx = scrollStep(x - (bar.right - TAB_SCROLL_ZONE_PX), TAB_SCROLL_ZONE_PX);
      if (dx !== 0) {
        const before = tabList.scrollLeft;
        tabList.scrollLeft += dx;
        scrolled ||= tabList.scrollLeft !== before;
      }
    }
    if (scrolled) {
      press.active.mids = measureMids();
      update();
    }
    press.frame = requestAnimationFrame(autoScroll);
  }, [measureMids, update]);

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
    press.frame = requestAnimationFrame(autoScroll);
  }, [autoScroll, end, measureMids, update]);

  // 끄는 중 보이는 날이 바뀌면 새 목록을 다시 잰다.
  useLayoutEffect(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    press.active.mids = measureMids();
    update();
  }, [dayNo, count, measureMids, update]);

  useEffect(() => {
    /** 진행 중인 끌기를 취소하고 부르는 쪽에 알린다. */
    function cancel() {
      const press = pressRef.current;
      const source = press?.active ? press.source : null;
      end();
      if (source) latest.current.onCancel(source);
    }
    function onMove(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      if (!press.active) {
        if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > MOVE_TOLERANCE_PX) end();
        return;
      }
      update();
    }
    function onUp(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.active) {
        press.lastX = event.clientX;
        press.lastY = event.clientY;
        const target = targetAt(latest.current, event.clientX, event.clientY, press.active.mids);
        const { source } = press;
        end();
        latest.current.onDrop(source, target);
        return;
      }
      end();
    }
    function onPointerCancel(event: PointerEvent) {
      if (pressRef.current && event.pointerId === pressRef.current.pointerId) cancel();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && pressRef.current) cancel();
    }
    // 끄는 중에는 터치 스크롤을 막는다 (passive: false여야 preventDefault가 듣는다). 스크롤은 autoScroll이 맡는다.
    function onTouchMove(event: TouchEvent) {
      if (pressRef.current?.active) event.preventDefault();
    }
    // 길게 누를 때 뜨는 모바일 메뉴를 막는다.
    function onContextMenu(event: Event) {
      if (pressRef.current) event.preventDefault();
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onContextMenu);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onContextMenu);
    };
  }, [end, update]);

  // 편집이 막히거나 화면을 떠나면 진행 중인 끌기를 정리한다.
  useEffect(() => {
    if (disabled) end();
  }, [disabled, end]);
  useEffect(() => end, [end]);

  /** 항목 요소에 붙일 ref. 놓을 틈을 재는 데 쓴다. */
  function itemRef(index: number) {
    return (el: HTMLElement | null) => {
      itemsRef.current[index] = el;
    };
  }

  /** 드래그 손잡이에 붙일 props. payload는 떠 있는 사본 표시와 onDrop에 그대로 돌려준다. */
  function handleProps(index: number, payload: T) {
    return {
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (disabled || pressRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
        // 마우스로 누를 때 글자 선택이 시작되지 않게 한다.
        if (event.pointerType === "mouse") event.preventDefault();
        pressRef.current = {
          pointerId: event.pointerId,
          source: { dayNo: latest.current.dayNo, index, payload },
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          timer: setTimeout(activate, LONG_PRESS_MS),
          element: event.currentTarget,
          dwellTimer: null,
          dwellDayNo: null,
          frame: null,
          active: null,
        };
      },
    };
  }

  return { drag, itemRef, handleProps, cancel: end };
}
