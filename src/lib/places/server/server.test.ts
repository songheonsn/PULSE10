/**
 * 검색 서버 로직 테스트 (F-01·F-02). `npm test`
 * 실제 지도 API 대신 가짜 fetch로 제공자 선택·요청 형태·캐시·오류·호출량 제한을 확인한다.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CITY_COORDINATES_MISSING_MESSAGE, SearchError } from "./providers";
import { isCrossSiteRequest, RateLimiter, TtlCache } from "./request-guard";
import { handleSearchRequest, publicSearchMessage } from "./route-helpers";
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

  it("국내 결과는 여행지 안의 장소를 먼저 준다", async () => {
    const [local] = kakaoKeyword.documents;
    const outside = { ...local, id: "1", place_name: "양산 해수풀", address_name: "경남 양산시 물금읍" };
    mockFetch(() => Response.json({ documents: [outside, local] }));
    const result = await searchPlacesOnServer("해수 local-first", BUSAN);
    assert.deepEqual(result.places.map((p) => p.name), ["해운대해수욕장", "양산 해수풀"]);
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

  describe("부분 실패와 캐시 (파리 재현)", () => {
    const emptyKakao = { documents: [] };
    const parisSuggest = {
      suggestions: [{ placePrediction: { placeId: "g-paris", structuredFormat: { mainText: { text: "파리" }, secondaryText: { text: "프랑스" } } } }],
    };
    const countBy = (host: string) => calls.filter((c) => c.url.includes(host)).length;
    const isRetryError = (code: string) => (error: unknown) =>
      error instanceof SearchError && error.code === code && /다시 검색해 주세요/.test(error.message);

    it("카카오 정상 0건 + Google 503: 빈 배열 대신 재시도 오류, 회복 직후 같은 검색어는 바로 결과", async () => {
      let googleDown = true;
      mockFetch((url) => {
        if (url.includes("kakao")) return Response.json(emptyKakao);
        return googleDown ? new Response("unavailable", { status: 503 }) : Response.json(parisSuggest);
      });
      await assert.rejects(searchCitiesOnServer("파리-재현", null), isRetryError("PROVIDER_ERROR"));
      await assert.rejects(searchCitiesOnServer("파리-재현", null), isRetryError("PROVIDER_ERROR"), "실패 결과는 캐시되지 않아 재시도 때 다시 조회");
      assert.equal(countBy("googleapis"), 2);

      googleDown = false;
      const items = await searchCitiesOnServer("파리-재현", null);
      assert.deepEqual(items.map((i) => `${i.source}:${i.name}`), ["google:파리"]);
      assert.equal(countBy("googleapis"), 3, "회복 직후 재호출은 캐시가 아니라 Google을 다시 부른다");
    });

    it("라우트 응답: 기존 오류 규격(ok:false, PROVIDER_ERROR, 502)", async () => {
      mockFetch((url) => (url.includes("kakao") ? Response.json(emptyKakao) : new Response("unavailable", { status: 503 })));
      const response = await handleSearchRequest(
        new Request("http://localhost:3000/api/cities/search?q=파리", { headers: { host: "localhost:3000" } }),
        new RateLimiter({ windowMs: 60_000, perClient: 100, total: 100 }),
        "test",
        async () => Response.json({ ok: true, items: await searchCitiesOnServer("파리-라우트", null) }),
      );
      assert.equal(response.status, 502);
      const body = await response.json();
      assert.equal(body.ok, false);
      assert.equal(body.code, "PROVIDER_ERROR");
      assert.doesNotMatch(JSON.stringify(body), /test-google-key|unavailable/, "키·원본 응답은 화면에 보내지 않는다");
    });

    it("라우트 응답: 키가 없으면 NOT_CONFIGURED(503)이지만 환경 변수명·제공자 이름은 응답에 넣지 않는다", async (t) => {
      const warn = t.mock.method(console, "warn", () => {});
      delete process.env.KAKAO_REST_API_KEY;
      const response = await handleSearchRequest(
        new Request("http://localhost:3000/api/places/search?q=해운대", { headers: { host: "localhost:3000" } }),
        new RateLimiter({ windowMs: 60_000, perClient: 100, total: 100 }),
        "test",
        async () => Response.json({ ok: true, places: await searchPlacesOnServer("키 없음-라우트", BUSAN) }),
      );
      assert.equal(response.status, 503);
      const body = await response.json();
      assert.equal(body.code, "NOT_CONFIGURED");
      assert.doesNotMatch(body.message, /KAKAO_REST_API_KEY|GOOGLE_MAPS_API_KEY|환경 변수|카카오|Google|HTTP/);
      assert.match(warn.mock.calls.map((c) => c.arguments.join(" ")).join("\n"), /KAKAO_REST_API_KEY/, "원인은 서버 로그에 남긴다");
    });

    it("응답 문구: 제공자 실패는 고정 문구, 여행지 좌표 없음은 다른 여행지를 고르라는 안내를 그대로 보낸다", () => {
      assert.equal(publicSearchMessage(new SearchError("PROVIDER_ERROR", CITY_COORDINATES_MISSING_MESSAGE)), CITY_COORDINATES_MISSING_MESSAGE);
      assert.match(CITY_COORDINATES_MISSING_MESSAGE, /다른 여행지를 골라 주세요/);
      const raw = publicSearchMessage(new SearchError("PROVIDER_ERROR", "Google 여행지 검색에 실패했습니다. (HTTP 500)"));
      assert.doesNotMatch(raw, /Google|HTTP|500/);
      assert.doesNotMatch(publicSearchMessage(new SearchError("RATE_LIMITED", "카카오 호출 한도를 넘었습니다.")), /카카오/);
      assert.equal(publicSearchMessage(new SearchError("BAD_REQUEST", "검색어를 1~50자로 입력해 주세요.")), "검색어를 1~50자로 입력해 주세요.");
    });

    it("Google 실패 + 카카오 후보 있음: 카카오 후보를 보여 주되 캐시하지 않고, 회복 후 전체 결과", async () => {
      let googleDown = true;
      const kakaoBusan = { documents: [{ address_name: "부산", address_type: "REGION", x: "129.075", y: "35.1797", address: {} }] };
      const googleOsaka = {
        suggestions: [{ placePrediction: { placeId: "g-x", structuredFormat: { mainText: { text: "부산진" }, secondaryText: { text: "일본" } } } }],
      };
      mockFetch((url) => {
        if (url.includes("kakao")) return Response.json(kakaoBusan);
        return googleDown ? new Response("unavailable", { status: 503 }) : Response.json(googleOsaka);
      });
      assert.deepEqual((await searchCitiesOnServer("부산-부분", null)).map((i) => i.source), ["kakao"]);
      googleDown = false;
      assert.deepEqual((await searchCitiesOnServer("부산-부분", null)).map((i) => i.source), ["kakao", "google"]);
      assert.equal(countBy("kakao"), 2, "불완전한 결과는 캐시에 남지 않았다");
      await searchCitiesOnServer("부산-부분", null);
      assert.equal(countBy("kakao"), 2, "완전한 결과는 정상 캐시");
    });

    it("반대 경우: 카카오 실패 + Google 후보 있음 → Google 후보, 캐시 안 함 / 카카오 실패 + Google 0건 → 오류", async () => {
      let kakaoDown = true;
      mockFetch((url) => {
        if (url.includes("kakao")) return kakaoDown ? new Response("down", { status: 503 }) : Response.json(emptyKakao);
        return Response.json(url.includes("autocomplete") ? parisSuggest : {});
      });
      assert.deepEqual((await searchCitiesOnServer("파리-카카오실패", null)).map((i) => i.name), ["파리"]);
      kakaoDown = false;
      await searchCitiesOnServer("파리-카카오실패", null);
      assert.equal(countBy("kakao"), 2, "카카오 실패가 섞인 결과는 캐시하지 않는다");

      mockFetch((url) => (url.includes("kakao") ? new Response("down", { status: 503 }) : Response.json({ suggestions: [] })));
      await assert.rejects(searchCitiesOnServer("없는곳-카카오실패", null), isRetryError("PROVIDER_ERROR"));
    });

    it("제공자 호출 한도 초과(429)로 후보가 없으면 RATE_LIMITED 안내를 그대로 쓴다", async () => {
      mockFetch((url) => (url.includes("kakao") ? Response.json(emptyKakao) : new Response("quota", { status: 429 })));
      await assert.rejects(searchCitiesOnServer("파리-한도", null), isRetryError("RATE_LIMITED"));
    });

    it("Google만 설정: 키 없는 카카오를 성공으로 세지 않아 Google 실패는 오류, 정상 0건은 빈 결과", async () => {
      delete process.env.KAKAO_REST_API_KEY;
      mockFetch(() => new Response("unavailable", { status: 503 }));
      await assert.rejects(searchCitiesOnServer("파리-구글만", null), isRetryError("PROVIDER_ERROR"));
      assert.equal(countBy("kakao"), 0);

      mockFetch(() => Response.json({ suggestions: [] }));
      assert.deepEqual(await searchCitiesOnServer("없는곳-구글만", null), []);
    });

    it("카카오만 설정: 카카오 실패는 오류, 회복 후 결과", async () => {
      delete process.env.GOOGLE_MAPS_API_KEY;
      let kakaoDown = true;
      const kakaoBusan = { documents: [{ address_name: "부산", address_type: "REGION", x: "129.075", y: "35.1797", address: {} }] };
      mockFetch(() => (kakaoDown ? new Response("down", { status: 500 }) : Response.json(kakaoBusan)));
      await assert.rejects(searchCitiesOnServer("부산-카카오만", null), isRetryError("PROVIDER_ERROR"));
      kakaoDown = false;
      assert.deepEqual((await searchCitiesOnServer("부산-카카오만", null)).map((i) => i.name), ["부산"]);
      assert.equal(countBy("googleapis"), 0);
    });

    it("모두 정상 0건이면 빈 결과를 돌려주고 정상 캐시한다", async () => {
      mockFetch((url) => Response.json(url.includes("kakao") ? emptyKakao : { suggestions: [] }));
      assert.deepEqual(await searchCitiesOnServer("정말없는곳", null), []);
      assert.deepEqual(await searchCitiesOnServer("  정말없는곳 ", null), []);
      assert.equal(calls.length, 2, "두 번째는 캐시(제공자 2곳 × 1회)");
    });

    it("동시에 들어온 같은 검색은 부분 실패여도 한 번만 부르고 같은 결과를 나눠 받는다", async () => {
      mockFetch((url) => (url.includes("kakao") ? new Response("down", { status: 503 }) : Response.json(parisSuggest)));
      const [a, b] = await Promise.all([searchCitiesOnServer("파리-동시", null), searchCitiesOnServer("파리-동시", null)]);
      assert.deepEqual(a, b);
      assert.equal(countBy("kakao"), 1);
      assert.equal(countBy("googleapis"), 1);

      mockFetch((url) => (url.includes("kakao") ? Response.json(emptyKakao) : new Response("x", { status: 503 })));
      const results = await Promise.allSettled([searchCitiesOnServer("파리-동시실패", null), searchCitiesOnServer("파리-동시실패", null)]);
      assert.deepEqual(results.map((r) => r.status), ["rejected", "rejected"]);
      assert.equal(countBy("kakao"), 2, "동시 실패 요청도 제공자를 한 번만 불렀다");
    });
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

  it("shouldStore가 false면 기다리던 요청에는 넘기되 캐시하지 않는다", async () => {
    let loads = 0;
    const cache = new TtlCache<number>(1000, 10, () => 0);
    const load = async () => ++loads;
    const [a, b] = await Promise.all([cache.getOrLoad("y", load, () => false), cache.getOrLoad("y", load, () => false)]);
    assert.deepEqual([a, b, loads], [1, 1, 1]);
    assert.equal(await cache.getOrLoad("y", load), 2, "저장하지 않았으므로 다시 부른다");
    assert.equal(await cache.getOrLoad("y", load), 2);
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
