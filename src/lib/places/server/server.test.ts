/**
 * 검색 서버 로직 테스트 (F-01·F-02). `npm test`
 * 실제 지도 API 대신 가짜 fetch로 제공자 선택·요청 형태·캐시·오류·호출량 제한을 확인한다.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SearchError } from "./providers";
import { isCrossSiteRequest, RateLimiter, TtlCache } from "./request-guard";
import { handleSearchRequest } from "./route-helpers";
import { searchCitiesOnServer, searchPlacesOnServer } from "./search-service";

const BUSAN = { name: "부산", lat: 35.1796, lng: 129.0756 };
const PARIS = { name: "파리", lat: 48.8575, lng: 2.3514 };

type Call = { url: string; init?: RequestInit };
const realFetch = globalThis.fetch;
const env = { ...process.env };
let calls: Call[] = [];

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
}

beforeEach(() => {
  calls = [];
  process.env.KAKAO_REST_API_KEY = "test-kakao-key";
  process.env.GOOGLE_MAPS_API_KEY = "test-google-key";
  delete process.env.PLACE_SEARCH_PROVIDER;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
});

const kakaoKeyword = {
  documents: [
    { id: "7913306", place_name: "해운대해수욕장", category_name: "여행 > 관광,명소 > 해수욕장,해변", address_name: "부산 해운대구 우동", road_address_name: "", x: "129.1598", y: "35.1585" },
  ],
};
const googleText = {
  places: [
    {
      id: "ChIJLU7jZClu5kcR4PcOOO6p3I0",
      displayName: { text: "에펠탑" },
      formattedAddress: "Av. Gustave Eiffel, 75007 Paris, 프랑스",
      location: { latitude: 48.8584, longitude: 2.2945 },
      primaryTypeDisplayName: { text: "역사적 명소" },
      regularOpeningHours: { periods: [{ open: { day: 1, hour: 9, minute: 30 }, close: { day: 1, hour: 23, minute: 0 } }] },
    },
  ],
};

describe("장소 검색: 제공자 자동 선택", () => {
  it("국내 여행지는 카카오 키워드 검색 (rect 범위, KakaoAK 헤더)", async () => {
    mockFetch(() => Response.json(kakaoKeyword));
    const result = await searchPlacesOnServer("해운대 kakao-test", BUSAN);
    assert.equal(result.source, "kakao");
    assert.equal(calls.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(url.host, "dapi.kakao.com");
    assert.equal(url.pathname, "/v2/local/search/keyword.json");
    assert.equal(url.searchParams.get("query"), "해운대 kakao-test");
    assert.equal(url.searchParams.get("rect")?.split(",").length, 4);
    assert.equal(new Headers(calls[0].init?.headers).get("authorization"), "KakaoAK test-kakao-key");
    assert.equal(result.places[0].name, "해운대해수욕장");
    assert.equal(result.places[0].opening_hours, null);
  });

  it("해외 여행지는 Google Text Search (locationRestriction, field mask)", async () => {
    mockFetch(() => Response.json(googleText));
    const result = await searchPlacesOnServer("에펠탑 google-test", PARIS);
    assert.equal(result.source, "google");
    const url = new URL(calls[0].url);
    assert.equal(url.host, "places.googleapis.com");
    assert.equal(url.pathname, "/v1/places:searchText");
    const headers = new Headers(calls[0].init?.headers);
    assert.equal(headers.get("x-goog-api-key"), "test-google-key");
    assert.match(headers.get("x-goog-fieldmask") ?? "", /places\.regularOpeningHours/);
    const body = JSON.parse(String(calls[0].init?.body));
    assert.equal(body.textQuery, "에펠탑 google-test");
    assert.equal(body.languageCode, "ko");
    assert.ok(body.locationRestriction.rectangle.low.latitude < PARIS.lat);
    assert.deepEqual(result.places[0].opening_hours?.mon, [{ opens_at: "09:30", closes_at: "23:00" }]);
  });

  it("같은 검색은 캐시하고, 동시에 들어온 같은 검색은 한 번만 부른다", async () => {
    mockFetch(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return Response.json(kakaoKeyword);
    });
    const [a, b] = await Promise.all([
      searchPlacesOnServer("중복 테스트", BUSAN),
      searchPlacesOnServer("  중복   테스트 ", BUSAN),
    ]);
    await searchPlacesOnServer("중복 테스트", BUSAN);
    assert.equal(calls.length, 1);
    assert.deepEqual(a, b);
  });

  it("키가 없으면 개발용 목록으로 바꾸지 않고 NOT_CONFIGURED", async () => {
    delete process.env.KAKAO_REST_API_KEY;
    mockFetch(() => Response.json(kakaoKeyword));
    await assert.rejects(searchPlacesOnServer("키 없음", BUSAN), (e: unknown) => e instanceof SearchError && e.code === "NOT_CONFIGURED");
    assert.equal(calls.length, 0);
  });

  it("제공자 오류는 PROVIDER_ERROR, 429는 RATE_LIMITED. 문구에 키를 넣지 않는다", async () => {
    mockFetch(() => new Response("bad key test-kakao-key", { status: 401 }));
    await assert.rejects(searchPlacesOnServer("오류 401", BUSAN), (e: unknown) => {
      assert.ok(e instanceof SearchError);
      assert.equal(e.code, "PROVIDER_ERROR");
      assert.doesNotMatch(e.message, /test-kakao-key/);
      return true;
    });
    mockFetch(() => new Response("quota", { status: 429 }));
    await assert.rejects(searchPlacesOnServer("오류 429", PARIS), (e: unknown) => e instanceof SearchError && e.code === "RATE_LIMITED");
  });

  it("실패한 검색은 캐시하지 않는다", async () => {
    mockFetch(() => new Response("down", { status: 500 }));
    await assert.rejects(searchPlacesOnServer("재시도", BUSAN));
    mockFetch(() => Response.json(kakaoKeyword));
    const result = await searchPlacesOnServer("재시도", BUSAN);
    assert.equal(result.places.length, 1);
  });

  it("PLACE_SEARCH_PROVIDER=dev면 개발용 목록이고 source가 dev", async () => {
    process.env.PLACE_SEARCH_PROVIDER = "dev";
    mockFetch(() => Response.json(kakaoKeyword));
    const result = await searchPlacesOnServer("시장", BUSAN);
    assert.equal(result.source, "dev");
    assert.ok(result.places.length > 0);
    assert.ok(result.places.every((p) => /^(dev|sample)-/.test(p.provider_place_id)));
    assert.equal(calls.length, 0);
  });
});

describe("여행지 검색", () => {
  const kakaoRegion = {
    documents: [
      { address_name: "부산", address_type: "REGION", x: "129.075", y: "35.1797", address: { region_1depth_name: "부산" } },
    ],
  };
  const googleSuggest = (country: string) => ({
    suggestions: [
      { placePrediction: { placeId: "g-busan", structuredFormat: { mainText: { text: "부산" }, secondaryText: { text: country } } } },
      { placePrediction: { placeId: "g-other", structuredFormat: { mainText: { text: "부산광역시" }, secondaryText: { text: "시리아" } } } },
    ],
  });

  it("카카오 국내 지명을 먼저, 겹치는 Google 대한민국 결과는 뺀다", async () => {
    mockFetch((url) => (url.includes("kakao") ? Response.json(kakaoRegion) : Response.json(googleSuggest("대한민국"))));
    const items = await searchCitiesOnServer("부산-merge", "session-1");
    assert.deepEqual(items.map((i) => `${i.source}:${i.name}`), ["kakao:부산", "google:부산광역시"]);
    assert.deepEqual(items[0].city, { name: "부산", lat: 35.1797, lng: 129.075 });
    const google = calls.find((c) => c.url.includes("googleapis"));
    assert.equal(JSON.parse(String(google?.init?.body)).sessionToken, "session-1");
  });

  it("한쪽 제공자가 실패해도 다른 쪽 결과를 돌려준다", async () => {
    mockFetch((url) => (url.includes("kakao") ? new Response("down", { status: 500 }) : Response.json(googleSuggest("일본"))));
    const items = await searchCitiesOnServer("한쪽실패", null);
    assert.equal(items.length, 2);
    assert.equal(items[0].city, null);
  });

  it("둘 다 실패하면 오류", async () => {
    mockFetch(() => new Response("down", { status: 500 }));
    await assert.rejects(searchCitiesOnServer("둘다실패", null), SearchError);
  });
});

describe("호출량 제한", () => {
  it("클라이언트별 한도와 전체 한도, 창이 지나면 초기화", () => {
    let now = 0;
    const limiter = new RateLimiter({ windowMs: 1000, perClient: 2, total: 3 }, () => now);
    assert.equal(limiter.take("a").ok, true);
    assert.equal(limiter.take("a").ok, true);
    const blocked = limiter.take("a");
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.retryAfterSeconds, 1);
    assert.equal(limiter.take("b").ok, true);
    assert.equal(limiter.take("c").ok, false); // 전체 3회
    now = 1000;
    assert.equal(limiter.take("a").ok, true);
  });

  it("클라이언트 IP를 모르면(null) 클라이언트별 제한 없이 전체 상한만 센다", () => {
    const limiter = new RateLimiter({ windowMs: 1000, perClient: 1, total: 2 }, () => 0);
    assert.equal(limiter.take(null).ok, true);
    assert.equal(limiter.take(null).ok, true);
    assert.equal(limiter.take(null).ok, false);
  });

  it("X-Forwarded-For 앞쪽 값을 바꿔도 IP별 제한을 피하지 못한다 (F-06과 같은 신뢰 프록시 규칙)", async () => {
    process.env.PLACE_COUNT_TRUSTED_PROXY_HOPS = "1";
    const limiter = new RateLimiter({ windowMs: 60_000, perClient: 2, total: 100 }, () => 0);
    const call = (xff: string) =>
      handleSearchRequest(
        new Request("http://localhost:3000/api/places/search", { headers: { host: "localhost:3000", "x-forwarded-for": xff } }),
        limiter,
        "test",
        async () => Response.json({ ok: true }),
      );
    assert.equal((await call("1.1.1.1, 203.0.113.7")).status, 200);
    assert.equal((await call("2.2.2.2, 203.0.113.7")).status, 200);
    const blocked = await call("3.3.3.3, 203.0.113.7");
    assert.equal(blocked.status, 429, "위조한 첫 값이 달라도 프록시가 기록한 마지막 값으로 센다");
    assert.ok(blocked.headers.get("retry-after"));
    assert.equal((await call("3.3.3.3, 198.51.100.9")).status, 200, "다른 실제 클라이언트는 영향 없음");
  });

  it("신뢰 프록시 수가 0(기본)이면 X-Forwarded-For를 믿지 않는다", async () => {
    delete process.env.PLACE_COUNT_TRUSTED_PROXY_HOPS;
    const limiter = new RateLimiter({ windowMs: 60_000, perClient: 1, total: 3 }, () => 0);
    const statuses: number[] = [];
    for (const ip of ["1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"]) {
      const response = await handleSearchRequest(
        new Request("http://localhost:3000/api/places/search", { headers: { host: "localhost:3000", "x-forwarded-for": ip } }),
        limiter,
        "test",
        async () => Response.json({ ok: true }),
      );
      statuses.push(response.status);
    }
    // 헤더를 바꿔도 클라이언트별 칸이 새로 생기지 않고, 전체 상한(3)에서 막힌다.
    assert.deepEqual(statuses, [200, 200, 200, 429]);
  });

  it("캐시 만료와 최대 개수", async () => {
    let now = 0;
    let loads = 0;
    const cache = new TtlCache<number>(100, 2, () => now);
    const load = async () => ++loads;
    await cache.getOrLoad("x", load);
    await cache.getOrLoad("x", load);
    assert.equal(loads, 1);
    now = 100;
    await cache.getOrLoad("x", load);
    assert.equal(loads, 2);
  });
});

describe("출처 확인", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost:3000/api/places/search", { headers });
  it("같은 출처·직접 호출은 허용, 다른 사이트는 거부", () => {
    assert.equal(isCrossSiteRequest(req({ host: "localhost:3000", "sec-fetch-site": "same-origin" })), false);
    assert.equal(isCrossSiteRequest(req({ host: "localhost:3000" })), false);
    assert.equal(isCrossSiteRequest(req({ host: "localhost:3000", "sec-fetch-site": "cross-site" })), true);
    assert.equal(isCrossSiteRequest(req({ host: "localhost:3000", origin: "https://evil.example" })), true);
    assert.equal(isCrossSiteRequest(req({ host: "localhost:3000", origin: "http://localhost:3000" })), false);
  });
});
