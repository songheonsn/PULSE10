/**
 * 이동시간 서버(/api/travel/legs) 시험. 외부 API 대신 가짜 응답(test-fixtures fakeUpstream)을 쓴다.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BUSAN, fakeUpstream, PARIS, testConfig, TOKYO } from "../test-fixtures";
import type { TravelLegsFailure, TravelLegsRequest, TravelLegsSuccess } from "../types";
import { readTravelConfig, type TravelConfig } from "./config";
import { createTravelHandlerState, handleTravelLegs, parseTravelLegsRequest } from "./handler";
import { isCrossSiteRequest, readBodyLimited, Semaphore } from "./limits";
import { matrixElementMinutes } from "./google";
import { resetGoogleMatrixState } from "./resolver";
import { errorReason } from "./upstream";
import { planAttempts } from "./policy";
import { isDomestic, localToUtc, timeZoneAt, toRfc3339, transitDeparture, utcToLocal } from "./timezone";

const NOW = Date.parse("2026-12-19T00:00:00Z");
const near = (p: { lat: number; lng: number }, dLat: number, dLng: number) => ({ lat: p.lat + dLat, lng: p.lng + dLng });

async function call(
  body: Partial<TravelLegsRequest> | string,
  options: {
    config?: TravelConfig;
    upstream?: ReturnType<typeof fakeUpstream>;
    state?: ReturnType<typeof createTravelHandlerState>;
    headers?: Record<string, string>;
    now?: number;
  } = {},
) {
  const upstream = options.upstream ?? fakeUpstream();
  const now = () => options.now ?? NOW;
  const state = options.state ?? createTravelHandlerState(now);
  const response = await handleTravelLegs(
    new Request("http://localhost/api/travel/legs", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { ...state, config: options.config ?? testConfig(), fetch: upstream.fetch, now },
  );
  return { status: response.status, body: (await response.json()) as TravelLegsSuccess | TravelLegsFailure, upstream };
}

const busanPoints = [BUSAN, near(BUSAN, -0.005, -0.04), near(BUSAN, 0, -0.1), near(BUSAN, 0.02, 0.01)];

describe("시간대", () => {
  test("독도·울릉도·마라도는 국내(시간대 Asia/Seoul), 국내 자동차는 카카오", () => {
    const busan = { lat: 35.1587, lng: 129.1604 };
    for (const p of [
      { lat: 37.2415, lng: 131.8643 }, // 독도 (tz-lookup은 Asia/Tokyo)
      { lat: 37.4844, lng: 130.9057 }, // 울릉도
      { lat: 33.1167, lng: 126.2669 }, // 마라도
    ]) {
      assert.equal(isDomestic(p), true, JSON.stringify(p));
      assert.equal(timeZoneAt(p), "Asia/Seoul");
      const plan = planAttempts(busan, p, "auto", testConfig());
      assert.ok(plan.ok && plan.attempts.every((a) => a.provider === "kakao"));
    }
  });
  test("국내 판별은 Asia/Seoul 좌표만 (북한·쓰시마 제외)", () => {
    assert.equal(isDomestic(BUSAN), true);
    assert.equal(isDomestic({ lat: 33.25, lng: 126.56 }), true); // 서귀포
    assert.equal(isDomestic({ lat: 39.03, lng: 125.75 }), false); // 평양
    assert.equal(isDomestic(TOKYO), false);
  });

  test("현지 일시 → UTC (서머타임 반영)", () => {
    assert.equal(toRfc3339(localToUtc("2026-12-21T11:00", "Asia/Seoul")), "2026-12-21T02:00:00Z");
    assert.equal(toRfc3339(localToUtc("2027-01-12T11:00", "Europe/Paris")), "2027-01-12T10:00:00Z"); // CET
    assert.equal(toRfc3339(localToUtc("2027-07-12T11:00", "Europe/Paris")), "2027-07-12T09:00:00Z"); // CEST
    assert.equal(toRfc3339(localToUtc("2027-03-14T11:00", "America/New_York")), "2027-03-14T15:00:00Z"); // 전환 당일 EDT
    assert.equal(utcToLocal(new Date("2026-12-21T02:00:00Z"), "Asia/Seoul"), "2026-12-21T11:00");
  });

  test("대중교통 출발: 100일 안이면 그 날짜, 더 멀면 같은 요일·같은 현지 시각의 가까운 날짜", () => {
    const now = new Date(NOW);
    const soon = transitDeparture("2027-01-12T11:00", "Asia/Tokyo", now);
    assert.equal(soon.basis, "scheduled");
    assert.equal(toRfc3339(soon.instant), "2027-01-12T02:00:00Z");
    const far = transitDeparture("2027-08-03T14:30", "Asia/Tokyo", now); // 화요일
    assert.equal(far.basis, "same_weekday");
    const local = utcToLocal(far.instant, "Asia/Tokyo");
    assert.equal(local.slice(11), "14:30");
    assert.equal(new Date(`${local.slice(0, 10)}T00:00:00Z`).getUTCDay(), 2);
    assert.ok(far.instant.getTime() > NOW && far.instant.getTime() < NOW + 8 * 86_400_000);
  });
});

describe("이동수단 선택 규칙", () => {
  const config = testConfig();
  test("국내 auto는 카카오 자동차만, 도보·대중교통은 미지원으로 알린다", () => {
    assert.deepEqual(planAttempts(BUSAN, busanPoints[1], "auto", config), {
      ok: true,
      domestic: true,
      attempts: [{ provider: "kakao" }],
    });
    const walk = planAttempts(BUSAN, busanPoints[1], "walk", config);
    assert.equal(walk.ok, false);
    assert.match(!walk.ok ? walk.message : "", /TMAP/);
    assert.equal(planAttempts(BUSAN, busanPoints[1], "transit", config).ok, false);
  });

  test("국내 Google 대중교통은 설정했을 때만 먼저 시도한다", () => {
    const plan = planAttempts(BUSAN, busanPoints[1], "auto", { ...config, googleTransitInKorea: true });
    assert.deepEqual(plan.ok && plan.attempts, [{ provider: "google", mode: "TRANSIT" }, { provider: "kakao" }]);
  });

  test("해외 auto: 1km 이하는 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차", () => {
    const close = planAttempts(PARIS, near(PARIS, 0.005, 0), "auto", config);
    assert.deepEqual(close.ok && close.attempts.map((a) => (a.provider === "google" ? a.mode : a.provider)), ["WALK", "TRANSIT", "DRIVE"]);
    const far = planAttempts(PARIS, near(PARIS, 0.05, 0), "auto", config);
    assert.deepEqual(far.ok && far.attempts.map((a) => (a.provider === "google" ? a.mode : a.provider)), ["TRANSIT", "DRIVE"]);
  });
});

describe("요청 검증", () => {
  const base: TravelLegsRequest = { points: busanPoints, pairs: [[0, 1]], departure: "2026-12-21T11:00", quality: "plan" };
  test("올바른 요청은 통과하고 mode 기본값은 auto", () => {
    const parsed = parseTravelLegsRequest(base);
    assert.equal(typeof parsed, "object");
    assert.equal(typeof parsed === "object" && parsed.mode, "auto");
  });
  for (const [name, bad] of [
    ["좌표 1개", { ...base, points: [BUSAN] }],
    ["좌표 26개", { ...base, points: Array.from({ length: 26 }, () => BUSAN) }],
    ["위도 범위 밖", { ...base, points: [{ lat: 91, lng: 0 }, BUSAN] }],
    ["같은 번호 구간", { ...base, pairs: [[1, 1]] }],
    ["없는 번호", { ...base, pairs: [[0, 9]] }],
    ["출발 일시 형식", { ...base, departure: "2026-12-21 11:00" }],
    ["13월", { ...base, departure: "2026-13-01T11:00" }],
    ["quality", { ...base, quality: "fast" }],
    ["mode", { ...base, mode: "bike" }],
  ] as const) {
    test(`거절: ${name}`, async () => {
      const { status, body, upstream } = await call(bad as never);
      assert.equal(status, 400);
      assert.equal(body.ok, false);
      assert.equal(upstream.log.calls.length, 0);
    });
  }
  test("JSON이 아니면 400", async () => {
    assert.equal((await call("not json")).status, 400);
  });
  test("다른 사이트 요청은 403, 외부 API를 부르지 않는다", async () => {
    const { status, upstream } = await call(base, { headers: { origin: "https://evil.example", host: "localhost" } });
    assert.equal(status, 403);
    assert.equal(upstream.log.calls.length, 0);
  });

  test("리버스 프록시가 Host를 내부 주소로 바꿔도 브라우저가 same-origin으로 표시한 요청은 통과한다", async () => {
    const behindProxy = { origin: "https://pulse10.example", host: "127.0.0.1:3000", "sec-fetch-site": "same-origin" };
    const { status } = await call(base, { headers: behindProxy });
    assert.equal(status, 200);
    // 같은 프록시 뒤라도 브라우저가 다른 사이트로 표시하면 막는다.
    for (const site of ["cross-site", "same-site"]) {
      const blocked = await call(base, { headers: { ...behindProxy, "sec-fetch-site": site } });
      assert.equal(blocked.status, 403, site);
      assert.equal(blocked.upstream.log.calls.length, 0);
    }
  });

  test("Sec-Fetch-Site가 없는 브라우저: 신뢰할 프록시가 있을 때만 X-Forwarded-Host를 요청 호스트로 본다", () => {
    const req = (headers: Record<string, string>) => new Request("http://127.0.0.1:3000/api/travel/legs", { method: "POST", headers });
    const proxied = { origin: "https://pulse10.example", host: "127.0.0.1:3000", "x-forwarded-host": "pulse10.example" };
    assert.equal(isCrossSiteRequest(req(proxied), 1), false);
    assert.equal(isCrossSiteRequest(req(proxied), 0), true, "프록시를 믿지 않으면 꾸밀 수 있는 X-Forwarded-Host를 보지 않는다");
    assert.equal(isCrossSiteRequest(req({ ...proxied, origin: "https://evil.example" }), 1), true);
    assert.equal(isCrossSiteRequest(req({ origin: "null", host: "127.0.0.1:3000" }), 1), true);
    assert.equal(isCrossSiteRequest(req({ host: "127.0.0.1:3000" }), 0), false, "Origin 없는 서버 간 호출은 허용");
  });

  test("본문은 바이트 단위로 상한을 둔다 (UTF-16 길이로는 통과하는 한글 본문도 막는다)", async () => {
    const korean = JSON.stringify({ ...base, note: "가".repeat(11_000) }); // 약 11,000자, 33,000바이트 이상
    assert.ok(korean.length < 32_000 && new TextEncoder().encode(korean).byteLength > 32_000);
    const { status, upstream } = await call(korean);
    assert.equal(status, 400);
    assert.equal(upstream.log.calls.length, 0);
  });

  test("길이 헤더 없이 흘려 보내는 본문도 상한을 넘는 순간 읽기를 멈춘다", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(8_000).fill(0x20);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1_000) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request("http://localhost/api/travel/legs", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    assert.equal(request.headers.get("content-length"), null);
    assert.equal(await readBodyLimited(request, 32_000), null);
    assert.ok(pulled <= 6, `상한 근처에서 멈춰야 한다 (읽은 조각 ${pulled})`);
    // 상한 안이면 그대로 읽는다(여러 바이트 문자가 조각 경계에서 잘려도 깨지지 않는다).
    const text = "부산 " + "가".repeat(100);
    assert.equal(await readBodyLimited(new Request("http://localhost/", { method: "POST", body: text }), 32_000), text);
  });

  test("Content-Length가 상한을 넘으면 본문을 읽지 않는다", async () => {
    let started = false;
    const stream = new ReadableStream<Uint8Array>({
      start() {
        started = true;
      },
      pull(controller) {
        throw new Error("읽으면 안 된다");
        controller.close();
      },
    });
    const request = new Request("http://localhost/", {
      method: "POST",
      body: stream,
      duplex: "half",
      headers: { "content-length": "999999" },
    } as RequestInit);
    assert.equal(await readBodyLimited(request, 32_000), null);
    assert.ok(started);
  });
});

describe("국내 자동차 (카카오모빌리티)", () => {
  test("계획: 같은 출발지 목적지 3곳 이상은 다중 목적지 1건으로 묶는다", async () => {
    const pairs: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2]];
    const { body, upstream } = await call({ points: busanPoints, pairs, departure: "2026-12-21T11:00", quality: "plan" });
    assert.equal(body.ok, true);
    if (!body.ok) return;
    assert.equal(body.source, "live");
    assert.equal(upstream.log.requests["/v1/destinations/directions"], 1);
    assert.equal(upstream.log.requests["/v1/directions"], 1);
    assert.ok(body.legs.every((leg) => leg?.travel_mode === "car" && leg.provider === "kakao"));
    assert.deepEqual(body.usage, { upstream_requests: 2, billable_units: 2, deduplicated: 0 });
    // 키는 Authorization 헤더로만 보낸다(본문·URL에 없음)
    assert.ok(upstream.log.calls.every((c) => !c.url.includes("test-kakao") && !JSON.stringify(c.body).includes("test-kakao")));
  });

  test("확정: 미래 출발이면 미래 운행 정보 길찾기에 현지(KST) 시각을 보낸다", async () => {
    const { body, upstream } = await call({ points: busanPoints, pairs: [[0, 1]], departure: "2026-12-21T13:25", quality: "exact" });
    assert.equal(body.ok && body.legs[0]?.basis, "scheduled");
    const url = new URL(upstream.log.calls[0].url);
    assert.equal(url.pathname, "/v1/future/directions");
    assert.equal(url.searchParams.get("departure_time"), "202612211325");
    assert.equal(url.searchParams.get("origin"), `${BUSAN.lng},${BUSAN.lat}`);
  });

  test("확정: 이미 지난 출발 시각이면 현재 교통 기준 길찾기", async () => {
    const { body, upstream } = await call({ points: busanPoints, pairs: [[0, 1]], departure: "2026-12-01T11:00", quality: "exact" });
    assert.equal(body.ok && body.legs[0]?.basis, "current_traffic");
    assert.equal(upstream.log.calls[0].endpoint, "/v1/directions");
  });

  test("같은 구간은 한 번만, 5m 이내 같은 위치는 조회 없이 0분", async () => {
    const points = [BUSAN, busanPoints[1], { lat: BUSAN.lat + 0.00001, lng: BUSAN.lng }];
    const { body, upstream } = await call({ points, pairs: [[0, 1], [0, 1], [0, 2]], departure: "2026-12-21T11:00", quality: "exact" });
    assert.equal(body.ok, true);
    if (!body.ok) return;
    assert.equal(upstream.log.calls.length, 1);
    assert.deepEqual(body.legs[0], body.legs[1]);
    assert.deepEqual(body.legs[2], { travel_mode: "walk", travel_minutes: 0, provider: "local", basis: "time_independent" });
    assert.equal(body.usage.deduplicated, 2);
  });

  test("경로가 없으면 null (추정하지 않음)", async () => {
    const upstream = fakeUpstream({ noRoute: () => true });
    const { body } = await call({ points: busanPoints, pairs: [[0, 1]], departure: "2026-12-21T11:00", quality: "plan" }, { upstream });
    assert.deepEqual(body.ok && body.legs, [null]);
  });

  test("국내 도보 요청은 422 UNSUPPORTED_MODE, 외부 API를 부르지 않는다", async () => {
    const { status, body, upstream } = await call({ points: busanPoints, pairs: [[0, 1]], departure: "2026-12-21T11:00", quality: "plan", mode: "walk" });
    assert.equal(status, 422);
    assert.equal(!body.ok && body.code, "UNSUPPORTED_MODE");
    assert.equal(upstream.log.calls.length, 0);
  });
});

describe("해외 (Google Routes)", () => {
  const parisPoints = [PARIS, near(PARIS, 0.004, 0.003), near(PARIS, 0.04, 0.05)];

  test("가까우면 도보, 멀면 대중교통(차량 종류로 지하철·버스)", async () => {
    const { body, upstream } = await call({ points: parisPoints, pairs: [[0, 1], [0, 2]], departure: "2027-01-12T11:00", quality: "exact" });
    assert.equal(body.ok, true);
    if (!body.ok) return;
    assert.equal(body.legs[0]?.travel_mode, "walk");
    assert.equal(body.legs[1]?.travel_mode, "subway");
    const transit = upstream.log.calls.find((c) => c.body?.travelMode === "TRANSIT")!;
    assert.equal(transit.body!.departureTime, "2027-01-12T10:00:00Z"); // 파리 11:00 CET
    const walk = upstream.log.calls.find((c) => c.body?.travelMode === "WALK")!;
    assert.equal(walk.body!.departureTime, undefined);
  });

  test("대중교통이 없는 지역(도쿄)은 자동차로 넘어가고, 확정 단계는 교통 반영 + 현지 출발 시각", async () => {
    const tokyo = [TOKYO, near(TOKYO, 0.03, 0.03)];
    const upstream = fakeUpstream({ noTransit: (p) => p.lng > 135 });
    const { body } = await call({ points: tokyo, pairs: [[0, 1]], departure: "2027-01-12T11:00", quality: "exact" }, { upstream });
    assert.equal(body.ok && body.legs[0]?.travel_mode, "car");
    const drive = upstream.log.calls.find((c) => c.body?.travelMode === "DRIVE")!;
    assert.equal(drive.body!.routingPreference, "TRAFFIC_AWARE");
    assert.equal(drive.body!.departureTime, "2027-01-12T02:00:00Z");
    assert.equal(body.ok && body.usage.billable_units, 2); // 대중교통 시도 1 + 자동차 1
  });

  test("계획 단계 자동차는 교통 미반영(시각 없음, Essentials)", async () => {
    const upstream = fakeUpstream({ noTransit: () => true });
    await call({ points: parisPoints, pairs: [[0, 2]], departure: "2027-01-12T11:00", quality: "plan" }, { upstream });
    const drive = upstream.log.calls.find((c) => c.body?.travelMode === "DRIVE")!;
    assert.equal(drive.body!.routingPreference, "TRAFFIC_UNAWARE");
    assert.equal(drive.body!.departureTime, undefined);
  });

  test("행렬 사용 설정 시 같은 출발지를 한 줄로 묶는다(요소 수만큼 과금)", async () => {
    const points = [PARIS, near(PARIS, 0.03, 0.02), near(PARIS, -0.03, 0.02), near(PARIS, 0.03, -0.04)];
    const upstream = fakeUpstream();
    const { body } = await call(
      { points, pairs: [[0, 1], [0, 2], [0, 3]], departure: "2027-01-12T11:00", quality: "plan" },
      { upstream, config: testConfig({ googleRouteMatrix: true }) },
    );
    assert.equal(body.ok, true);
    assert.equal(upstream.log.requests["/distanceMatrix/v2:computeRouteMatrix"], 1);
    assert.equal(upstream.log.units, 3);
  });
});

describe("Google Route Matrix 요소별 status", () => {
  const points = [PARIS, near(PARIS, 0.03, 0.02), near(PARIS, -0.03, 0.02), near(PARIS, 0.03, -0.04)];
  const req: TravelLegsRequest = { points, pairs: [[0, 1], [0, 2], [0, 3]], departure: "2027-01-12T11:00", quality: "plan" };
  const matrixConfig = () => testConfig({ googleRouteMatrix: true });

  test("요소 해석: 경로 있음은 분, ROUTE_NOT_FOUND는 null, 그 밖의 status 오류는 제공자 오류", () => {
    assert.equal(matrixElementMinutes({ condition: "ROUTE_EXISTS", duration: "600s", status: {} }), 10);
    assert.equal(matrixElementMinutes({ condition: "ROUTE_EXISTS", duration: "600s" }), 10, "status 생략은 정상(proto3 기본값)");
    assert.equal(matrixElementMinutes({ condition: "ROUTE_NOT_FOUND", status: {} }), null);
    assert.equal(matrixElementMinutes({ condition: "ROUTE_NOT_FOUND", status: { code: 5 } }), null);
    const codeOf = (element: Parameters<typeof matrixElementMinutes>[0]) => {
      try {
        matrixElementMinutes(element);
        return "no error";
      } catch (error) {
        return (error as { code?: string }).code;
      }
    };
    assert.equal(codeOf({ status: { code: 3, message: "invalid waypoint" } }), "PROVIDER_ERROR");
    assert.equal(codeOf({ condition: "ROUTE_NOT_FOUND", status: { code: 13 } }), "PROVIDER_ERROR", "경로 없음 표시여도 내부 오류면 오류");
    assert.equal(codeOf({ status: { code: 7 } }), "NOT_CONFIGURED");
    assert.equal(codeOf({ status: { code: 8 } }), "RATE_LIMITED");
    assert.equal(codeOf({ condition: "ROUTE_EXISTS" }), "PROVIDER_ERROR", "시간 없는 '경로 있음'은 형식 오류");
  });

  test("field mask에 status를 요청한다", async () => {
    const upstream = fakeUpstream();
    const capture: string[] = [];
    const spy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capture.push(String(new Headers(init?.headers).get("x-goog-fieldmask")));
      return upstream.fetch(input, init);
    }) as typeof fetch;
    await call(req, { config: matrixConfig(), upstream: { fetch: spy, log: upstream.log } });
    assert.match(capture[0], /\bstatus\b/);
    assert.match(capture[0], /\bcondition\b/);
  });

  test("요소 하나가 오류 status면 경로 없음(null)으로 숨기지 않고 요청 전체를 제공자 오류로 끝낸다", async () => {
    const target = points[2];
    const upstream = fakeUpstream({
      matrixStatus: (_o, d) => (d.lat === target.lat && d.lng === target.lng ? { code: 3, message: "bad" } : null),
    });
    const { status, body } = await call(req, { config: matrixConfig(), upstream });
    assert.equal(status, 502);
    assert.equal(!body.ok && body.code, "PROVIDER_ERROR");
  });

  test("요소 할당량 초과(RESOURCE_EXHAUSTED)는 사용량 한도로 알린다", async () => {
    const { status, body } = await call(req, { config: matrixConfig(), upstream: fakeUpstream({ matrixStatus: () => ({ code: 8 }) }) });
    assert.equal(status, 429);
    assert.equal(!body.ok && body.code, "RATE_LIMITED");
  });

  test("경로 없음 요소는 그 구간만 null이다", async () => {
    const target = points[3];
    const upstream = fakeUpstream({ noRoute: (_o, d) => d.lat === target.lat && d.lng === target.lng });
    const { body } = await call(req, { config: matrixConfig(), upstream });
    assert.equal(body.ok, true);
    // 대중교통 행렬에서 없던 구간은 다음 수단(자동차)으로 다시 찾고, 그래도 없으면 null
    assert.equal(body.ok && body.legs[2], null);
    assert.ok(body.ok && body.legs[0] && body.legs[1]);
  });

  test("키에 행렬 권한이 없으면(실제 키: 403 ACCESS_DENIED) 단건 경로로 바꿔 성공하고, 이후 요청은 행렬을 건너뛴다", async () => {
    resetGoogleMatrixState();
    try {
      const upstream = fakeUpstream({ failWith: { "/distanceMatrix/v2:computeRouteMatrix": 403 } });
      const state = createTravelHandlerState(() => NOW);
      const first = await call(req, { config: matrixConfig(), upstream, state });
      assert.equal(first.status, 200);
      assert.ok(first.body.ok && first.body.legs.every(Boolean));
      assert.equal(upstream.log.requests["/distanceMatrix/v2:computeRouteMatrix"], 1);
      assert.equal(upstream.log.requests["/directions/v2:computeRoutes"], 3);
      const second = await call(req, { config: matrixConfig(), upstream, state });
      assert.equal(second.status, 200);
      assert.equal(upstream.log.requests["/distanceMatrix/v2:computeRouteMatrix"], 1, "다시 시도하지 않는다");
    } finally {
      resetGoogleMatrixState();
    }
  });

  test("요소가 빠진 응답은 제공자 오류", async () => {
    const { status } = await call(req, { config: matrixConfig(), upstream: fakeUpstream({ matrixDropDestination: 1 }) });
    assert.equal(status, 502);
  });
});

describe("병렬 조회 실패 시 남은 호출 중단", () => {
  test("첫 호출이 권한 오류면 대기 중인 호출은 보내지도, 예산을 쓰지도 않는다", async () => {
    // 해외 20구간(서로 다른 출발지) → Google 단건 조회 20건을 동시 2개로 보낸다.
    const points = Array.from({ length: 21 }, (_, k) => near(PARIS, k * 0.01, k * 0.007));
    const pairs = Array.from({ length: 20 }, (_, k) => [k, k + 1] as [number, number]);
    const upstream = fakeUpstream({ latencyMs: 5, failWith: { "/directions/v2:computeRoutes": 403 } });
    const state = { ...createTravelHandlerState(() => NOW), semaphore: new Semaphore(2) };
    const config = testConfig();
    const { status, body } = await call({ points, pairs, departure: "2027-01-12T11:00", quality: "plan" }, { upstream, state, config });
    assert.equal(status, 503);
    assert.equal(!body.ok && body.code, "NOT_CONFIGURED");
    assert.ok(upstream.log.calls.length <= 2, `보낸 요청 ${upstream.log.calls.length}건 (동시 실행 수 이하여야 함)`);
    const used = config.limits.dailyUnits - state.budget.remaining(null, Infinity, config.limits.dailyUnits);
    assert.ok(used <= 2, `예산 차감 ${used}단위 (실제로 보낸 요청만큼만)`);
  });

  test("대기열에서 기다리는 호출은 예산을 미리 쓰지 않는다", async () => {
    const points = Array.from({ length: 9 }, (_, k) => near(PARIS, k * 0.01, k * 0.007));
    const pairs = Array.from({ length: 8 }, (_, k) => [k, k + 1] as [number, number]);
    const state = { ...createTravelHandlerState(() => NOW), semaphore: new Semaphore(1) };
    const config = testConfig();
    const { body } = await call({ points, pairs, departure: "2027-01-12T11:00", quality: "plan" }, { state, config });
    assert.equal(body.ok, true);
    // 성공 시 차감 = 실제 보낸 요청 수와 같다
    assert.equal(body.ok && body.usage.billable_units, body.ok && body.usage.upstream_requests);
  });
});

describe("키·오류·사용량 제한", () => {
  const base: TravelLegsRequest = { points: busanPoints, pairs: [[0, 1]], departure: "2026-12-21T11:00", quality: "plan" };

  test("카카오 키가 없으면 503 NOT_CONFIGURED", async () => {
    const { status, body } = await call(base, { config: readTravelConfig({ GOOGLE_MAPS_API_KEY: "g" }) });
    assert.equal(status, 503);
    assert.equal(!body.ok && body.code, "NOT_CONFIGURED");
    assert.match(!body.ok ? body.message : "", /KAKAO_REST_API_KEY/);
  });

  test("Google 키가 없으면 해외 요청은 503", async () => {
    const { status, body } = await call(
      { ...base, points: [PARIS, near(PARIS, 0.05, 0)] },
      { config: readTravelConfig({ KAKAO_REST_API_KEY: "k" }) },
    );
    assert.equal(status, 503);
    assert.match(!body.ok ? body.message : "", /GOOGLE_MAPS_API_KEY/);
  });

  test("Google 잘못된 키(HTTP 400, reason API_KEY_INVALID)는 키 설정 문제(NOT_CONFIGURED)로 알린다", () => {
    const body = { error: { code: 400, status: "INVALID_ARGUMENT", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "API_KEY_INVALID" }] } };
    assert.equal(errorReason(body), "API_KEY_INVALID");
    assert.equal(errorReason({ error: { code: 400 } }), null);
    assert.equal(errorReason(null), null);
  });

  test("외부 API 권한 오류(403)는 NOT_CONFIGURED, 서버 오류는 PROVIDER_ERROR", async () => {
    const denied = await call(base, { upstream: fakeUpstream({ failWith: { "/v1/directions": 403 } }) });
    assert.equal(!denied.body.ok && denied.body.code, "NOT_CONFIGURED");
    const broken = await call(base, { upstream: fakeUpstream({ failWith: { "/v1/directions": 500 } }) });
    assert.equal(broken.status, 502);
    assert.equal(!broken.body.ok && broken.body.code, "PROVIDER_ERROR");
  });

  test("분당 요청 한도를 넘으면 429와 Retry-After", async () => {
    const config = testConfig({}, { TRAVEL_TIME_GLOBAL_PER_MINUTE: "2" });
    const state = createTravelHandlerState(() => NOW);
    assert.equal((await call(base, { config, state })).status, 200);
    assert.equal((await call(base, { config, state })).status, 200);
    const third = await call(base, { config, state });
    assert.equal(third.status, 429);
    assert.equal(third.upstream.log.calls.length, 0);
  });

  test("IP별 한도는 신뢰할 프록시 수가 설정됐을 때만 X-Forwarded-For로 센다", async () => {
    const config = testConfig({}, { TRAVEL_TIME_RATE_LIMIT_PER_MINUTE: "1", TRAVEL_TIME_TRUSTED_PROXY_HOPS: "1" });
    const state = createTravelHandlerState(() => NOW);
    const as = (ip: string) => call(base, { config, state, headers: { "x-forwarded-for": `9.9.9.9, ${ip}` } });
    assert.equal((await as("1.1.1.1")).status, 200);
    assert.equal((await as("1.1.1.1")).status, 429);
    assert.equal((await as("2.2.2.2")).status, 200);
  });

  test("하루 과금 단위 예산을 넘으면 외부 API를 부르지 않고 429", async () => {
    const config = testConfig({}, { TRAVEL_TIME_DAILY_UNITS: "3" });
    const state = createTravelHandlerState(() => NOW);
    const pairs: [number, number][] = [[0, 1], [1, 2]];
    assert.equal((await call({ ...base, pairs }, { config, state })).status, 200); // 2 사용
    const over = await call({ ...base, pairs }, { config, state }); // 남은 1 < 요청 2
    assert.equal(over.status, 429);
    assert.equal(over.upstream.log.calls.length, 0);
    // 다음 날(UTC)에는 다시 쓸 수 있다
    assert.equal((await call({ ...base, pairs }, { config, state: createTravelHandlerState(() => NOW + 86_400_000) })).status, 200);
  });

  test("TRAVEL_TIME_DAILY_UNITS=0이면 실제 조회를 하지 않는다", async () => {
    const { status, upstream } = await call(base, { config: testConfig({}, { TRAVEL_TIME_DAILY_UNITS: "0" }) });
    assert.equal(status, 429);
    assert.equal(upstream.log.calls.length, 0);
  });

  test("동시 외부 요청 수를 제한한다", async () => {
    const points = Array.from({ length: 12 }, (_, i) => near(PARIS, 0.02 * Math.sin(i), 0.03 * Math.cos(i)));
    const pairs = points.slice(1).map((_, i): [number, number] => [i, i + 1]);
    const upstream = fakeUpstream({ latencyMs: 5 });
    const state = { ...createTravelHandlerState(() => NOW), semaphore: new Semaphore(3) };
    const { body } = await call({ points, pairs, departure: "2027-01-12T11:00", quality: "plan" }, { upstream, state });
    assert.equal(body.ok, true);
    assert.ok(upstream.log.maxConcurrent <= 3, `동시 ${upstream.log.maxConcurrent}`);
  });

  test("개발용 모드(TRAVEL_TIME_PROVIDER=dev)는 dev_estimate로 표시하고, 운영 빌드에서는 꺼진다", async () => {
    const dev = readTravelConfig({ TRAVEL_TIME_PROVIDER: "dev", NODE_ENV: "development" });
    const { body, upstream } = await call(base, { config: dev });
    assert.equal(body.ok && body.source, "dev_estimate");
    assert.equal(upstream.log.calls.length, 0);
    assert.equal(readTravelConfig({ TRAVEL_TIME_PROVIDER: "dev", NODE_ENV: "production" }).devEstimates, false);
  });
});
