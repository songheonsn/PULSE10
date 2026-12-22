/**
 * Google 지도 마커·연결선·이름표 수명 주기 (F-03 S2, F-08 S3, F-11 S4, F-15 S6 해외 지도). `npm test`
 * 모의 SDK는 실제 SDK처럼 오버레이를 비동기로 붙이고(onAdd → draw), idle은 테스트가 직접 보낸다.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { MapMarker } from "@/lib/map";
import {
  loadGoogleMaps,
  resetGoogleMapsLoaderForTest,
  type GoogleMaps,
} from "@/lib/google-map-loader";
import { createGoogleTripMapView, type GoogleTripMapView } from "./google-trip-map-view";

const CLASS_NAMES = { marker: "marker", dot: "dot", pinned: "pinned", dashed: "dashed", name: "name", hidden: "hidden" };
/** 간이 DOM에서 이름표 크기(px) */
const NAME_WIDTH = 60;
const NAME_HEIGHT = 14;

/* ---------- 간이 DOM ---------- */

class FakeElement {
  tagName: string;
  className = "";
  textContent = "";
  style: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  /** 문서에 붙은 뿌리 */
  root = false;

  constructor(tagName: string) {
    this.tagName = tagName;
  }
  get isConnected(): boolean {
    return this.root || (this.parent?.isConnected ?? false);
  }
  get offsetWidth() {
    return this.isConnected && this.className.split(" ").includes("name") ? NAME_WIDTH : 0;
  }
  get offsetHeight() {
    return this.isConnected && this.className.split(" ").includes("name") ? NAME_HEIGHT : 0;
  }
  get classList() {
    return {
      toggle: (name: string, force: boolean) => {
        const set = new Set(this.className.split(" ").filter(Boolean));
        if (force) set.add(name);
        else set.delete(name);
        this.className = [...set].join(" ");
      },
      contains: (name: string) => this.className.split(" ").includes(name),
    };
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  appendChild(child: FakeElement) {
    child.remove();
    child.parent = this;
    this.children.push(child);
    return child;
  }
  append(...nodes: FakeElement[]) {
    nodes.forEach((node) => this.appendChild(node));
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  replaceChildren() {
    [...this.children].forEach((c) => c.remove());
  }
}

/* ---------- 모의 Google 지도 SDK ---------- */

class FakeLatLng {
  la: number;
  ln: number;
  constructor(la: number, ln: number) {
    this.la = la;
    this.ln = ln;
  }
  lat() {
    return this.la;
  }
  lng() {
    return this.ln;
  }
}

/** 화면 좌표: 경도 0.001도 = 10px, 위도 0.001도 = -10px */
const toPixel = (p: FakeLatLng) => ({ x: p.lng() * 10_000, y: -p.lat() * 10_000 });
const projection = { fromLatLngToContainerPixel: toPixel, fromLatLngToDivPixel: toPixel };

interface SdkState {
  maps: FakeMap[];
  /** 붙이기·떼기 대기열. 실제 SDK도 setMap 뒤 비동기로 onAdd·draw를 부른다. */
  queue: (() => void)[];
  listeners: { type: string; handler: () => void; removed: boolean }[];
  polylines: FakePolyline[];
  overlays: FakeOverlayView[];
}
let sdk: SdkState;

class FakeMap {
  overlayLayer = Object.assign(new FakeElement("div"), { root: true });
  fits: unknown[] = [];
  constructor(container: FakeElement) {
    container.appendChild(new FakeElement("div")); // 지도 캔버스
    sdk.maps.push(this);
  }
  setCenter(c: FakeLatLng) {
    this.fits.push({ center: [c.lat(), c.lng()] });
  }
  setZoom(z: number) {
    this.fits.push({ zoom: z });
  }
  fitBounds(b: FakeBounds) {
    this.fits.push({ bounds: b.points.length });
  }
}

class FakeBounds {
  points: FakeLatLng[] = [];
  extend(p: FakeLatLng) {
    this.points.push(p);
    return this;
  }
}

/** 하위 클래스가 정의하는 메서드. 필드로 선언하면 실행 시 하위 클래스 메서드를 가리므로 형태만 둔다. */
interface OverlayHooks {
  draw?: () => void;
  onAdd?: () => void;
  onRemove?: () => void;
}

class FakeOverlayView {
  map: FakeMap | null = null;
  added = false;
  constructor() {
    sdk.overlays.push(this);
  }
  setMap(map: FakeMap | null) {
    if (map === this.map) return;
    const previous = this.map;
    this.map = map;
    const hooks = this as OverlayHooks;
    if (previous && this.added) {
      this.added = false;
      hooks.onRemove?.();
    }
    if (map) {
      sdk.queue.push(() => {
        if (this.map !== map || this.added) return;
        this.added = true;
        hooks.onAdd?.();
        hooks.draw?.();
      });
    }
  }
  getPanes() {
    return this.added && this.map ? { overlayLayer: this.map.overlayLayer } : null;
  }
  getProjection() {
    return this.added ? projection : null;
  }
}

class FakePolyline {
  map: FakeMap | null = null;
  options: { path: FakeLatLng[]; strokeColor: string };
  constructor(options: { path: FakeLatLng[]; strokeColor: string }) {
    this.options = options;
    sdk.polylines.push(this);
  }
  setMap(map: FakeMap | null) {
    this.map = map;
  }
}

const fakeMaps = {
  Map: FakeMap,
  LatLng: FakeLatLng,
  LatLngBounds: FakeBounds,
  OverlayView: FakeOverlayView,
  Polyline: FakePolyline,
  event: {
    addListener(_target: unknown, type: string, handler: () => void) {
      const entry = { type, handler, removed: false };
      sdk.listeners.push(entry);
      return { remove: () => (entry.removed = true) };
    },
  },
} as unknown as GoogleMaps;

/** 대기 중인 오버레이 붙이기를 처리한다(SDK가 다음 틱에 하는 일). */
function flushSdk() {
  while (sdk.queue.length) sdk.queue.shift()!();
}

/* ---------- 프레임 ---------- */

let frames: Map<number, () => void>;
let nextFrame = 1;
const frameScheduler = {
  request(cb: () => void) {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  },
  cancel(id: number) {
    frames.delete(id);
  },
};
function runFrames() {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((cb) => cb());
}

/* ---------- 준비 ---------- */

let win: Record<string, unknown>;
let container: FakeElement;

beforeEach(() => {
  resetGoogleMapsLoaderForTest();
  sdk = { maps: [], queue: [], listeners: [], polylines: [], overlays: [] };
  frames = new Map();
  win = {
    setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    // 페이지에 SDK가 이미 있는 상태: 로더는 script 없이 바로 쓴다.
    google: { maps: { importLibrary: async (name: string) => (name === "core" ? fakeMaps : fakeMaps) } },
  };
  Object.assign(globalThis, {
    window: win,
    document: { createElement: (tag: string) => new FakeElement(tag), head: new FakeElement("head") },
  });
  container = Object.assign(new FakeElement("div"), { root: true });
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
  delete (globalThis as Record<string, unknown>).document;
});

async function createView(): Promise<{ view: GoogleTripMapView; maps: GoogleMaps }> {
  const maps = await loadGoogleMaps("test-key");
  const view = createGoogleTripMapView(maps, container as unknown as HTMLElement, {
    center: { lat: 35.68, lng: 139.76 },
    classNames: CLASS_NAMES,
    frames: frameScheduler,
  });
  flushSdk(); // 좌표 계산용 오버레이가 지도에 붙는다.
  runFrames();
  return { view, maps };
}

function marker(label: number, name: string, lat: number, lng: number, extra: Partial<MapMarker> = {}): MapMarker {
  return { id: `p${label}-${name}`, label, name, lat, lng, pinned: false, ...extra };
}

/** 이름표가 서로 겹칠 만큼 가까운 두 장소 (화면에서 x 20px 차이) */
const CLOSE = [marker(1, "센소지", 35.7, 139.7), marker(2, "나카미세", 35.7, 139.702)];

function draw(view: GoogleTripMapView, markers: MapMarker[], showRoute = false) {
  view.setMarkers({ markers, showRoute, center: { lat: 35.68, lng: 139.76 }, routeColor: "#2563eb" });
}

const markerRoots = () => sdk.maps[0].overlayLayer.children;
const nameOf = (root: FakeElement) => root.children[1];
const dotOf = (root: FakeElement) => root.children[0];
const hiddenNames = () => markerRoots().filter((r) => nameOf(r).classList.contains("hidden")).map((r) => nameOf(r).textContent);
const activeListeners = () => sdk.listeners.filter((l) => !l.removed);
const activePolylines = () => sdk.polylines.filter((p) => p.map);

/* ---------- 시험 ---------- */

describe("createGoogleTripMapView 이름표 겹침 정리 (PR #34 리뷰 3)", () => {
  it("idle이 오지 않아도 마커가 DOM에 붙고 투영이 가능해지면 겹친 이름표를 숨긴다", async () => {
    const { view } = await createView();
    draw(view, CLOSE);
    // 붙기 전의 프레임은 너비를 잴 수 없어 아무것도 하지 않는다.
    runFrames();
    assert.deepEqual(hiddenNames(), []);
    flushSdk(); // onAdd → draw
    runFrames();
    assert.deepEqual(hiddenNames(), ["나카미세"]);
  });

  it("S4에서 핀만 토글해 같은 범위로 다시 그려도(idle 없음) 새 마커의 이름표 겹침을 정리한다", async () => {
    const { view } = await createView();
    draw(view, CLOSE);
    flushSdk();
    runFrames();
    draw(view, [CLOSE[0], { ...CLOSE[1], pinned: true }]);
    flushSdk();
    runFrames();
    assert.equal(markerRoots().length, 2);
    assert.deepEqual(hiddenNames(), ["나카미세"]);
    assert.equal(dotOf(markerRoots()[1]).className, "dot pinned");
  });

  it("범위가 같은 다른 날짜로 바꿔도(idle 없음) 이름표 겹침을 정리한다", async () => {
    const { view } = await createView();
    draw(view, CLOSE, true);
    flushSdk();
    runFrames();
    draw(view, [marker(1, "우에노", 35.7, 139.7), marker(2, "아메요코", 35.7, 139.702)], true);
    flushSdk();
    runFrames();
    assert.deepEqual(hiddenNames(), ["아메요코"]);
  });

  it("여러 마커의 draw는 한 프레임으로 모으고, idle에서도 다시 정리한다", async () => {
    const { view } = await createView();
    draw(view, CLOSE);
    flushSdk();
    assert.equal(frames.size, 1);
    runFrames();
    nameOf(markerRoots()[1]).classList.toggle("hidden", false);
    activeListeners().find((l) => l.type === "idle")!.handler();
    runFrames();
    assert.deepEqual(hiddenNames(), ["나카미세"]);
  });
});

describe("createGoogleTripMapView 키 거부 뒤 정리 (PR #34 리뷰 2)", () => {
  it("지도를 그린 뒤 gm_authFailure가 오면 마커·연결선·좌표 오버레이·idle 리스너·예약한 프레임을 바로 정리한다", async () => {
    const { view } = await createView();
    draw(view, CLOSE, true);
    flushSdk();
    // draw가 예약한 이름표 정리가 아직 남아 있다.
    assert.equal(frames.size, 1);
    assert.equal(markerRoots().length, 2);
    assert.equal(activePolylines().length, 1);
    assert.equal(activeListeners().length, 1);

    (win.gm_authFailure as () => void)();

    assert.equal(view.disposed, true);
    assert.equal(markerRoots().length, 0);
    assert.equal(activePolylines().length, 0);
    assert.equal(sdk.overlays.every((o) => o.map === null), true);
    assert.equal(activeListeners().length, 0);
    assert.equal(frames.size, 0);
    assert.equal(container.children.length, 0);

    // 정리 뒤 늦게 온 SDK 작업·React cleanup이 다시 그리거나 오류를 내지 않는다.
    flushSdk();
    runFrames();
    draw(view, CLOSE, true);
    view.clearMarkers();
    view.dispose();
    flushSdk();
    assert.equal(markerRoots().length, 0);
    assert.equal(activePolylines().length, 0);
  });

  it("마커를 붙이는 중(onAdd 전)에 키가 거부되어도 늦게 붙지 않는다", async () => {
    const { view } = await createView();
    draw(view, CLOSE, true);
    (win.gm_authFailure as () => void)();
    flushSdk();
    runFrames();
    assert.equal(markerRoots().length, 0);
    assert.equal(view.disposed, true);
  });
});

describe("createGoogleTripMapView 날짜별 순번·연결선 (F-08·F-15)", () => {
  const day1 = [marker(1, "센소지", 35.71, 139.79, { pinned: true }), marker(2, "도쿄타워", 35.65, 139.74), marker(3, "시부야", 35.66, 139.7)];
  const day2 = [marker(1, "신주쿠교엔", 35.68, 139.71), marker(2, "메이지신궁", 35.67, 139.69)];

  it("선택한 날의 마커만 seq 번호로 그리고, 연결선은 seq 순서로 잇는다. 날짜를 바꾸면 앞 날짜의 것은 남지 않는다", async () => {
    const { view } = await createView();
    draw(view, day1, true);
    flushSdk();
    assert.deepEqual(markerRoots().map((r) => dotOf(r).textContent), ["1", "2", "3"]);
    assert.deepEqual(
      activePolylines()[0].options.path.map((p) => [p.lat(), p.lng()]),
      day1.map((m) => [m.lat, m.lng]),
    );
    assert.equal(activePolylines()[0].options.strokeColor, "#2563eb");
    assert.equal(dotOf(markerRoots()[0]).className, "dot pinned");
    // 앞 번호가 위에 온다.
    assert.deepEqual(markerRoots().map((r) => r.style.zIndex), ["4", "3", "2"]);

    draw(view, day2, true);
    flushSdk();
    assert.deepEqual(markerRoots().map((r) => `${dotOf(r).textContent} ${nameOf(r).textContent}`), ["1 신주쿠교엔", "2 메이지신궁"]);
    assert.equal(activePolylines().length, 1);
    assert.deepEqual(
      activePolylines()[0].options.path.map((p) => [p.lat(), p.lng()]),
      day2.map((m) => [m.lat, m.lng]),
    );
    assert.deepEqual(sdk.maps[0].fits.at(-1), { bounds: 2 });
  });

  it("S4(연결선 없음)는 선을 그리지 않고 '새로 추가'는 점선 마커로 그린다", async () => {
    const { view } = await createView();
    draw(view, [marker(1, "A", 35.6, 139.6), marker(2, "B", 35.7, 139.8, { dashed: true })], false);
    flushSdk();
    assert.equal(activePolylines().length, 0);
    assert.equal(dotOf(markerRoots()[1]).className, "dot dashed");
  });

  it("마커가 없으면 여행지 중심, 하나면 그 장소로 맞춘다", async () => {
    const { view } = await createView();
    draw(view, []);
    assert.deepEqual(sdk.maps[0].fits.slice(-2), [{ zoom: 12 }, { center: [35.68, 139.76] }]);
    draw(view, [marker(1, "A", 35.6, 139.6)], true);
    assert.deepEqual(sdk.maps[0].fits.slice(-2), [{ zoom: 15 }, { center: [35.6, 139.6] }]);
    assert.equal(activePolylines().length, 0);
  });
});

describe("createGoogleTripMapView 숨었다가 다시 보이는 지도 (S2 크게 보기, F-03)", () => {
  /** 크기 감시 콜백. 실제 ResizeObserver처럼 크기가 바뀔 때 테스트가 직접 부른다. */
  let resized: (() => void) | null;
  /** 대화상자를 열고 닫는 것처럼 지도 상자 크기를 바꾸고 크기 감시를 알린다. */
  const setSize = (width: number, height: number) => {
    Object.assign(container, { clientWidth: width, clientHeight: height });
    resized?.();
  };

  beforeEach(() => {
    resized = null;
    Object.assign(globalThis, {
      ResizeObserver: class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {
          resized = null;
        }
      },
    });
  });
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).ResizeObserver;
  });

  it("닫혀 있는(크기 0) 동안 바뀐 마커는 다시 열 때 그 마커로 범위와 이름표를 맞춘다", async () => {
    Object.assign(container, { clientWidth: 430, clientHeight: 551 });
    const { view } = await createView();
    draw(view, [marker(1, "A", 35.6, 139.6), marker(2, "B", 35.7, 139.8)]);
    flushSdk();
    runFrames();
    assert.deepEqual(sdk.maps[0].fits, [{ bounds: 2 }]);

    // 닫기: 크기 0. 범위를 맞추지 않는다.
    setSize(0, 0);
    // 닫혀 있는 동안 목록에서 장소를 지우고 담는다(겹치는 두 곳).
    draw(view, CLOSE);
    flushSdk();
    runFrames();
    assert.deepEqual(sdk.maps[0].fits, [{ bounds: 2 }], "숨은 지도는 범위를 맞추지 않는다");
    assert.deepEqual(hiddenNames(), [], "숨은 지도는 이름표를 정리하지 않는다");

    // 다시 열기: SDK가 새 크기를 반영한 다음 프레임에, 지금 마커로 범위와 이름표를 맞춘다.
    setSize(430, 551);
    assert.equal(sdk.maps[0].fits.length, 1, "크기 감시 콜백에서 바로 맞추지 않는다");
    runFrames();
    assert.deepEqual(sdk.maps[0].fits.at(-1), { bounds: 2 });
    assert.equal(sdk.maps[0].fits.length, 2);
    runFrames();
    assert.deepEqual(hiddenNames(), ["나카미세"]);
  });

  it("숨은 상자에서 처음 만든 지도도 보이면 범위를 맞춘다", async () => {
    Object.assign(container, { clientWidth: 0, clientHeight: 0 });
    const { view } = await createView();
    draw(view, [marker(1, "A", 35.6, 139.6)]);
    assert.deepEqual(sdk.maps[0].fits, []);
    setSize(430, 551);
    setSize(430, 552); // 한 프레임 안의 여러 크기 변화는 한 번만 맞춘다.
    runFrames();
    assert.deepEqual(sdk.maps[0].fits, [{ zoom: 15 }, { center: [35.6, 139.6] }]);
  });

  it("정리한 뒤에는 크기 감시와 예약한 맞추기를 멈춘다", async () => {
    Object.assign(container, { clientWidth: 430, clientHeight: 551 });
    const { view } = await createView();
    draw(view, [marker(1, "A", 35.6, 139.6)]);
    const before = sdk.maps[0].fits.length;
    // 크기 변화로 맞추기를 예약한 직후 정리해도 예약한 맞추기는 실행되지 않는다.
    setSize(431, 551);
    view.dispose();
    runFrames();
    assert.equal(resized, null);
    assert.equal(sdk.maps[0].fits.length, before);
  });
});
