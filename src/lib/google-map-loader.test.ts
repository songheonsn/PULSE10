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

/** SDK가 다 받아진 것처럼 콜백을 부른다. */
function completeSdk(libraries = { core: fakeCore, maps: fakeMaps }) {
  win.google = { maps: { importLibrary: async (name) => libraries[name as "core" | "maps"] } };
  const callback = new URL(scripts[0].src).searchParams.get("callback")!;
  (win[callback] as () => void)();
}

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
});
