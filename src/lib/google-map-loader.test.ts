/** Google 지도 SDK 로더: 성공·실패·키 거부·시간 초과 (F-08·F-15 해외 지도). `npm test` */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  hasGoogleMapsAuthFailed,
  loadGoogleMaps,
  onGoogleMapsAuthFailure,
  resetGoogleMapsLoaderForTest,
} from "./google-map-loader";

/** document.head에 붙인 script를 흉내 낸다. */
interface FakeScript {
  src: string;
  async: boolean;
  onerror: (() => void) | null;
  removed: boolean;
  remove(): void;
}

type FakeWindow = Record<string, unknown> & {
  google?: { maps?: { importLibrary?: (name: string) => Promise<Record<string, unknown>> } };
  gm_authFailure?: () => void;
};

let scripts: FakeScript[] = [];
let win: FakeWindow;

const fn = function () {};
const fakeCore = { LatLng: fn, LatLngBounds: fn, event: { addListener: fn } };
const fakeMaps = { Map: fn, OverlayView: fn, Polyline: fn };

beforeEach(() => {
  resetGoogleMapsLoaderForTest();
  scripts = [];
  win = {
    setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  };
  Object.assign(globalThis, {
    window: win,
    document: {
      createElement: () => {
        const script: FakeScript = {
          src: "",
          async: false,
          onerror: null,
          removed: false,
          remove() {
            this.removed = true;
          },
        };
        return script;
      },
      head: { appendChild: (script: FakeScript) => scripts.push(script) },
    },
  });
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
  delete (globalThis as Record<string, unknown>).document;
});

/** SDK가 다 받아진 것처럼 콜백을 부른다. index번째 script의 응답이다(기본은 마지막 script). */
function completeSdk(libraries = { core: fakeCore, maps: fakeMaps }, index = scripts.length - 1) {
  win.google = { maps: { importLibrary: async (name) => libraries[name as "core" | "maps"] } };
  const callback = new URL(scripts[index].src).searchParams.get("callback")!;
  const ready = win[callback];
  // 실제 SDK는 콜백이 없으면 "is not a function" 오류를 낸다.
  if (typeof ready !== "function") throw new TypeError(`${callback} is not a function`);
  (ready as () => void)();
}

/** 지금까지 쌓인 Promise 후속 작업을 모두 처리한다. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("loadGoogleMaps", () => {
  it("키를 주소에 넣어 SDK를 한 번만 요청하고 필요한 클래스를 돌려준다", async () => {
    const first = loadGoogleMaps("test-key");
    const second = loadGoogleMaps("test-key");
    assert.equal(first, second);
    assert.equal(scripts.length, 1);
    const url = new URL(scripts[0].src);
    assert.equal(url.origin + url.pathname, "https://maps.googleapis.com/maps/api/js");
    assert.equal(url.searchParams.get("key"), "test-key");
    assert.equal(url.searchParams.get("loading"), "async");
    completeSdk();
    const maps = await first;
    assert.equal(maps.Map, fakeMaps.Map);
    assert.equal(maps.LatLng, fakeCore.LatLng);
  });

  it("키가 없으면 SDK를 요청하지 않고 실패한다", async () => {
    await assert.rejects(loadGoogleMaps(""));
    assert.equal(scripts.length, 0);
  });

  it("SDK를 받지 못하면 실패하고, 다음 호출에서 다시 요청한다", async () => {
    const first = loadGoogleMaps("test-key");
    scripts[0].onerror!();
    await assert.rejects(first);
    assert.equal(scripts[0].removed, true);
    const retry = loadGoogleMaps("test-key");
    assert.equal(scripts.length, 2);
    completeSdk();
    // 재시도의 콜백 이름은 같으므로 completeSdk가 두 번째 요청을 마친다.
    await retry;
  });

  it("응답이 없으면 시간 제한으로 실패한다", async () => {
    await assert.rejects(loadGoogleMaps("test-key", 5), /시간/);
  });

  it("SDK 형식이 다르면 실패한다", async () => {
    const pending = loadGoogleMaps("test-key");
    completeSdk({ core: fakeCore, maps: { Map: fn } as typeof fakeMaps });
    await assert.rejects(pending, /형식/);
  });

  it("불러온 뒤 키가 거부되면(gm_authFailure) 구독자에게 알리고 이후 호출은 바로 실패한다", async () => {
    const pending = loadGoogleMaps("test-key");
    completeSdk();
    await pending;
    let notified = 0;
    const unsubscribe = onGoogleMapsAuthFailure(() => notified++);
    win.gm_authFailure!();
    assert.equal(notified, 1);
    assert.equal(hasGoogleMapsAuthFailed(), true);
    await assert.rejects(loadGoogleMaps("test-key"), /거부/);
    assert.equal(scripts.length, 1);
    unsubscribe();
  });

  it("불러오는 중에 키가 거부되면 바로 실패한다", async () => {
    const pending = loadGoogleMaps("test-key");
    win.gm_authFailure!();
    await assert.rejects(pending, /거부/);
  });

  describe("시간 초과 뒤 늦게 도착한 SDK와 재시도 (PR #34 리뷰 1)", () => {
    it("시간 초과 뒤 늦게 도착한 SDK 콜백이 오류 없이 받아지고, 다음 호출은 SDK를 다시 요청하지 않는다", async () => {
      await assert.rejects(loadGoogleMaps("test-key", 5), /시간/);
      // 이미 보낸 요청은 멈추지 않으므로 script를 지우지 않는다.
      assert.equal(scripts[0].removed, false);
      completeSdk();
      await settle();
      const maps = await loadGoogleMaps("test-key", 5);
      assert.equal(maps.Map, fakeMaps.Map);
      assert.equal(scripts.length, 1);
    });

    it("시간 초과 뒤 SDK가 도착하기 전에 다시 시도하면 새 script 없이 같은 요청의 결과를 받는다", async () => {
      await assert.rejects(loadGoogleMaps("test-key", 5), /시간/);
      const retry = loadGoogleMaps("test-key", 1_000);
      assert.equal(scripts.length, 1);
      completeSdk();
      const maps = await retry;
      assert.equal(maps.Map, fakeMaps.Map);
    });

    it("SDK 콜백이 두 번 와도 라이브러리를 한 번만 가져온다", async () => {
      let imports = 0;
      const pending = loadGoogleMaps("test-key");
      win.google = {
        maps: {
          importLibrary: async (name) => {
            imports++;
            return name === "core" ? fakeCore : fakeMaps;
          },
        },
      };
      const callback = new URL(scripts[0].src).searchParams.get("callback")!;
      (win[callback] as () => void)();
      (win[callback] as () => void)();
      await pending;
      assert.equal(imports, 2); // core·maps 한 번씩
    });

    it("시간 초과로 버려진 요청의 다운로드 오류가 새 요청을 실패시키지 않는다", async () => {
      await assert.rejects(loadGoogleMaps("test-key", 5), /시간/);
      const retry = loadGoogleMaps("test-key", 1_000);
      // 재시도가 같은 script를 기다리는 중에 그 script가 실패하면 재시도도 실패하고, 그다음 호출은 새로 요청한다.
      scripts[0].onerror!();
      await assert.rejects(retry, /받지 못했/);
      assert.equal(scripts[0].removed, true);
      const next = loadGoogleMaps("test-key", 1_000);
      assert.equal(scripts.length, 2);
      // 앞선 script의 오류 처리기가 늦게 다시 불려도 새 요청에 영향을 주지 않는다.
      scripts[0].onerror!();
      completeSdk();
      const maps = await next;
      assert.equal(maps.Map, fakeMaps.Map);
    });

    it("다운로드 오류 뒤에는 새 script로 다시 시도할 수 있고, 앞선 script의 늦은 콜백이 새 요청을 가로채지 않는다", async () => {
      const first = loadGoogleMaps("test-key");
      scripts[0].onerror!();
      await assert.rejects(first);
      const retry = loadGoogleMaps("test-key");
      assert.equal(scripts.length, 2);
      let resolved = false;
      retry.then(() => (resolved = true));
      // 같은 이름의 전역 콜백이지만, 두 번째 script가 준비되기 전 window.google이 없으면 형식 오류로 끝내지 않는다.
      completeSdk(undefined, 1);
      await retry;
      assert.equal(resolved, true);
      assert.equal(scripts.filter((s) => !s.removed).length, 1);
    });

    it("재시도해도 키 거부 알림은 구독자마다 한 번만 간다", async () => {
      await assert.rejects(loadGoogleMaps("test-key", 5), /시간/);
      const retry = loadGoogleMaps("test-key", 1_000);
      let notified = 0;
      const unsubscribe = onGoogleMapsAuthFailure(() => notified++);
      win.gm_authFailure!();
      await assert.rejects(retry, /거부/);
      assert.equal(notified, 1);
      unsubscribe();
    });

    it("페이지에 이미 SDK가 있으면 script를 더 붙이지 않고 그것을 쓴다", async () => {
      win.google = { maps: { importLibrary: async (name) => (name === "core" ? fakeCore : fakeMaps) } };
      const maps = await loadGoogleMaps("test-key");
      assert.equal(maps.Map, fakeMaps.Map);
      assert.equal(scripts.length, 0);
    });
  });
});
