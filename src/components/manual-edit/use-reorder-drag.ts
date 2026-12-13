/**
 * F-12 길게 눌러 끌기 (Pointer Events, 라이브러리 없음).
 *
 * - 장소 카드(itemProps) 어디든 LONG_PRESS_MS 동안 누르면 끌기가 시작된다. 카드 안 버튼·입력칸에서는 시작하지 않는다.
 *   그 전에 MOVE_TOLERANCE_PX 넘게 움직이면(=스크롤하려는 것) 끌기를 시작하지 않으므로 카드 위에서도 스크롤은 그대로 된다.
 *   스크롤은 끌기가 시작된 뒤에만 막는다.
 * - 끄는 동안 원래 항목은 제자리에 남아 '원래 자리'를 표시하고, 떠 있는 사본이 손가락을 따라온다.
 *   놓을 틈(gap)은 지금 보이는 목록의 항목 중앙선과 포인터 위치로 정한다.
 * - 다른 날로 옮기기
 *   - 날짜 탭 위에 놓으면 그날 끝으로 옮긴다(findDayTarget이 탭을 찾는다).
 *   - 화면 좌우 넘기기 영역(findEdge가 판정)에 EDGE_DWELL_MS 머물면 onEdge로 앞·뒤 날을 한 번 연다.
 *     휴대폰에서는 넘기기 영역이 카드 안쪽(손잡이 포함)과 겹치므로, 위치만으로 판단하지 않고 그쪽으로
 *     EDGE_SWIPE_PX 넘게 옆으로 움직였을 때만 넘기기 영역으로 본다. 위아래로만 끌면 목록에 놓인다.
 *     거리는 끄는 동안 가장 오른쪽(앞 날)·왼쪽(뒤 날)까지 간 x에서 잰다. 그래서 왼쪽 끝을 잡았어도
 *     오른쪽으로 갔다가 돌아오면 앞 날로 넘길 수 있다.
 *     영역을 벗어났다가 다시 들어와야 다음 날로 넘어간다. 끌기는 이어지고, 새로 보이는 날의 목록 안에 놓을 수 있다.
 *   - 넘기기 영역에서 놓으면 취소한다.
 * - 끄는 동안 포인터가 화면 위·아래 끝 근처면 화면을, 날짜 탭 줄의 좌우 끝 근처면 탭 줄을 자동으로 스크롤한다.
 *   스크롤되면 놓을 위치를 다시 잰다.
 * - 날짜 탭과 일정 목록(isInsideList) 밖에서 놓으면 취소한다(target.kind "none").
 * - 놓으면 onDrop(source, target)을 부른다. 제자리·취소 여부는 부르는 쪽이 판단한다.
 *   Esc·pointercancel로 취소하면 onCancel(source)을 부른다.
 */
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 250;
const MOVE_TOLERANCE_PX = 8;
const EDGE_DWELL_MS = 600;
/** 넘기기 영역으로 보려면 그쪽으로 옆으로 움직여야 하는 최소 거리 */
const EDGE_SWIPE_PX = 40;
/** 이 거리 안으로 화면 위·아래 끝에 다가가면 화면을 스크롤한다. */
const SCROLL_ZONE_PX = 56;
/** 이 거리 안으로 탭 줄 좌우 끝에 다가가면 탭 줄을 가로로 스크롤한다. */
const TAB_SCROLL_ZONE_PX = 40;
/** 한 프레임에 스크롤하는 최대 거리 */
const MAX_SCROLL_STEP_PX = 14;
/** 카드 안에서 누르면 끌기를 시작하지 않는 요소 (방문 시각 버튼, 시각 입력칸 등) */
const NO_DRAG_SELECTOR = "button, input, a, select, textarea, label";

function preventTouchScroll(event: TouchEvent) {
  event.preventDefault();
}

/** zone 안으로 깊이 들어갈수록 빠르게 (1 ~ MAX_SCROLL_STEP_PX) */
function scrollStep(depth: number, zone: number) {
  return Math.ceil(MAX_SCROLL_STEP_PX * Math.min(Math.max(depth / zone, 0), 1));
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
  | { kind: "day"; dayNo: number }
  /** 앞·뒤 날 넘기기 영역. 놓으면 취소. flipped는 이번에 머물러 이미 한 날 넘겼는지 */
  | { kind: "edge"; direction: EdgeDirection; flipped: boolean }
  /** 날짜 탭·일정 목록 밖. 놓으면 취소 */
  | { kind: "none" };

export interface DragState<T> {
  source: DragSource<T>;
  target: DropTarget;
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
  /** 지금 머무는 넘기기 영역과 그 영역에서 이미 넘겼는지 */
  edge: EdgeDirection | null;
  edgeFlipped: boolean;
  edgeTimer: ReturnType<typeof setTimeout> | null;
  /** 자동 스크롤 */
  frame: number | null;
  lastX: number;
  lastY: number;
  /** 누른 뒤 포인터가 간 가장 왼쪽·오른쪽 x. 옆으로 움직인 거리를 잰다. */
  minX: number;
  maxX: number;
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
  /** 포인터가 앞·뒤 날로 넘기는 영역에 있으면 그 방향. 그쪽에 날이 없으면 null */
  findEdge: (x: number) => EdgeDirection | null;
  onEdge: (direction: EdgeDirection) => void;
  /** 날짜 탭 줄 요소. 가로로 넘치면 끄는 중 자동 스크롤한다. */
  getTabList: () => HTMLElement | null;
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
      if (press.edgeTimer) clearTimeout(press.edgeTimer);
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

  /** 포인터 위치의 놓을 곳: 날짜 탭 → 넘기기 영역 → 목록 안의 틈 → 그 밖은 취소 */
  const targetAt = useCallback((press: Press<T>, x: number, y: number, mids: number[]): DropTarget => {
    const options = latest.current;
    const tabDay = options.findDayTarget(x, y);
    if (tabDay !== null) return { kind: "day", dayNo: tabDay };
    if (press.edge) return { kind: "edge", direction: press.edge, flipped: press.edgeFlipped };
    if (!options.isInsideList(x, y)) return { kind: "none" };
    return { kind: "list", dayNo: options.dayNo, gap: mids.filter((mid) => mid < y + window.scrollY).length };
  }, []);

  /** 마지막 포인터 위치로 놓을 곳·사본 위치를 다시 정한다. */
  const update = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const { mids, offsetY, left, width } = press.active;
    const target = targetAt(press, press.lastX, press.lastY, mids);
    setDrag({ source: press.source, target, ghost: { left, top: press.lastY - offsetY, width } });
  }, [targetAt]);

  /** 넘기기 영역에 들어오면 EDGE_DWELL_MS 뒤 한 날만 넘긴다. 벗어나야 다시 넘길 수 있다. */
  const setEdge = useCallback(
    (edge: EdgeDirection | null) => {
      const press = pressRef.current;
      if (!press || press.edge === edge) return;
      if (press.edgeTimer) clearTimeout(press.edgeTimer);
      press.edge = edge;
      press.edgeFlipped = false;
      press.edgeTimer = null;
      if (!edge) return;
      press.edgeTimer = setTimeout(() => {
        if (pressRef.current !== press || press.edge !== edge) return;
        press.edgeTimer = null;
        press.edgeFlipped = true;
        latest.current.onEdge(edge);
        update();
      }, EDGE_DWELL_MS);
    },
    [update],
  );

  /**
   * 포인터 위치가 넘기기 영역인지 본다. 날짜 탭 위는 넘기기 영역이 아니다.
   * 영역 안이어도 그쪽으로 EDGE_SWIPE_PX 넘게 옆으로 움직이지 않았으면(위아래로만 끈 경우) 넘기기 영역이 아니다.
   */
  const trackEdge = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const x = press.lastX;
    if (latest.current.findDayTarget(x, press.lastY) !== null) return setEdge(null);
    const edge = latest.current.findEdge(x);
    const swiped = edge === "prev" ? press.maxX - x >= EDGE_SWIPE_PX : edge === "next" ? x - press.minX >= EDGE_SWIPE_PX : false;
    setEdge(swiped ? edge : null);
  }, [setEdge]);

  /** 끄는 동안 매 프레임: 포인터가 끝 근처면 화면·탭 줄을 스크롤하고 놓을 위치를 다시 잰다. */
  const autoScroll = useCallback(() => {
    const press = pressRef.current;
    if (!press?.active) return;
    const x = press.lastX;
    const y = press.lastY;
    let dy = 0;
    if (y < SCROLL_ZONE_PX) dy = -scrollStep(SCROLL_ZONE_PX - y, SCROLL_ZONE_PX);
    else if (y > window.innerHeight - SCROLL_ZONE_PX) dy = scrollStep(y - (window.innerHeight - SCROLL_ZONE_PX), SCROLL_ZONE_PX);

    let scrolled = false;
    if (dy !== 0) {
      const before = window.scrollY;
      window.scrollBy(0, dy);
      scrolled = window.scrollY !== before;
    }
    const tabList = latest.current.getTabList();
    const bar = tabList?.getBoundingClientRect();
    if (tabList && bar && y >= bar.top && y <= bar.bottom && tabList.scrollWidth > tabList.clientWidth) {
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
      trackEdge();
      update();
    }
    press.frame = requestAnimationFrame(autoScroll);
  }, [measureMids, trackEdge, update]);

  const activate = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    const own = itemsRef.current[press.source.index]?.getBoundingClientRect();
    if (!own) return end();
    press.active = { mids: measureMids(), offsetY: press.startY - own.top, left: own.left, width: own.width };
    // 다른 날을 열면 누른 카드가 화면에서 빠진다. 터치 이벤트는 계속 그 요소로 가므로 거기서도 스크롤을 막는다.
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
    /** 진행 중인 끌기를 취소하고, 끌기가 시작됐었다면 부르는 쪽에 알린다. */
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
      press.minX = Math.min(press.minX, event.clientX);
      press.maxX = Math.max(press.maxX, event.clientX);
      if (!press.active) {
        if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > MOVE_TOLERANCE_PX) end();
        return;
      }
      trackEdge();
      update();
    }
    function onUp(event: PointerEvent) {
      const press = pressRef.current;
      if (!press || event.pointerId !== press.pointerId) return;
      if (press.active) {
        press.lastX = event.clientX;
        press.lastY = event.clientY;
        const target = targetAt(press, event.clientX, event.clientY, press.active.mids);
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
    // 끌기가 시작된 뒤에만 터치 스크롤을 막는다 (passive: false여야 preventDefault가 듣는다). 스크롤은 autoScroll이 맡는다.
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
  }, [end, targetAt, trackEdge, update]);

  // 편집이 막히거나 화면을 떠나면 진행 중인 끌기를 정리한다.
  useEffect(() => {
    if (disabled) end();
  }, [disabled, end]);
  useEffect(() => end, [end]);

  /** 장소 카드에 붙일 props. 카드 어디를 길게 눌러도 끌기가 시작된다. payload는 사본 표시와 onDrop에 돌려준다. */
  function itemProps(index: number, payload: T) {
    return {
      ref: (el: HTMLElement | null) => {
        itemsRef.current[index] = el;
      },
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (disabled || pressRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
        if ((event.target as HTMLElement).closest(NO_DRAG_SELECTOR)) return;
        // 마우스로 누를 때 글자 선택이 시작되지 않게 한다.
        if (event.pointerType === "mouse") event.preventDefault();
        pressRef.current = {
          pointerId: event.pointerId,
          source: { dayNo: latest.current.dayNo, index, payload },
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          minX: event.clientX,
          maxX: event.clientX,
          timer: setTimeout(activate, LONG_PRESS_MS),
          element: event.currentTarget,
          edge: null,
          edgeFlipped: false,
          edgeTimer: null,
          frame: null,
          active: null,
        };
      },
    };
  }

  return { drag, itemProps, cancel: end };
}
