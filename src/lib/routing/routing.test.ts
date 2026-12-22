/**
 * 브라우저 쪽 getTravelLeg·getTravelLegs와 계획용 행렬 시험. 외부 API를 부르지 않는다.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { distanceKm } from "./dev-estimate";
import { buildPlanningMatrix, legKey, selectCandidatePairs, type MeasuredLegs } from "./planning-matrix";
import { transitTravelMode } from "./server/google";
import { BUSAN, fakeUpstream, PARIS, providerThroughHandler, scatteredPlaces, testConfig } from "./test-fixtures";
import {
  createRemoteTravelLegProvider,
  getTravelLeg,
  getTravelLegs,
  splitLegRequests,
  TravelLegError,
} from "./travel-leg";
import type { TravelLegsResponse } from "./types";
import { DOMESTIC_TRANSIT_NOTICE, hasDomesticTransitLeg } from "./transit-notice";
import type { DaySchedule } from "@/lib/trip";
import type { TravelMode } from "@/types";

const respond = (body: TravelLegsResponse) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
const okLeg = { travel_mode: "car", travel_minutes: 12, provider: "kakao", basis: "scheduled" } as const;
const usage = { upstream_requests: 1, billable_units: 1, deduplicated: 0 };

describe("후보 구간 선택", () => {
  test("장소가 적으면 모든 쌍, 많으면 이웃 k곳만 (방향 없이 한 번)", () => {
    const five = scatteredPlaces(5, BUSAN, 5);
    assert.equal(selectCandidatePairs(five).length, 10);
    const twenty = scatteredPlaces(20, BUSAN, 8);
    const pairs = selectCandidatePairs(twenty);
    assert.ok(pairs.length <= 20 * 4 && pairs.length >= 40, `${pairs.length}`);
    assert.ok(pairs.every(([i, j]) => i < j));
    assert.equal(new Set(pairs.map((p) => p.join())).size, pairs.length);
    // 각 장소의 가장 가까운 장소는 반드시 후보에 있다
    twenty.forEach((p, i) => {
      const nearest = twenty
        .map((q, j) => ({ j, d: distanceKm(p, q) }))
        .filter(({ j }) => j !== i)
        .sort((a, b) => a.d - b.d)[0].j;
      assert.ok(pairs.some(([a, b]) => (a === i && b === nearest) || (a === nearest && b === i)));
    });
  });

  test("같은 입력이면 같은 결과", () => {
    const pts = scatteredPlaces(12, PARIS, 6);
    assert.deepEqual(selectCandidatePairs(pts), selectCandidatePairs(pts));
  });
});

describe("계획용 행렬", () => {
  const pts = scatteredPlaces(6, BUSAN, 5);
  test("조회한 방향은 그대로·측정 표시, 반대 방향은 같은 값, 나머지는 조회 값으로 맞춘 직선 관계", () => {
    const measured: MeasuredLegs = new Map();
    for (const [i, j] of [[0, 1], [0, 2], [1, 3], [2, 4]] as const) {
      measured.set(legKey(i, j), Math.round(5 + 2 * distanceKm(pts[i], pts[j])));
    }
    measured.set(legKey(3, 5), null);
    const m = buildPlanningMatrix(pts, measured);
    assert.equal(m.measured[0][1], true);
    assert.equal(m.measured[1][0], false);
    assert.equal(m.minutes[1][0], m.minutes[0][1]);
    assert.equal(m.minutes[3][5], Infinity);
    assert.equal(m.minutes[5][3], Infinity);
    const km = distanceKm(pts[4], pts[5]);
    assert.ok(Math.abs(m.minutes[4][5] - (5 + 2 * km)) <= 1.5, `${m.minutes[4][5]} vs ${5 + 2 * km}`);
  });
});

describe("대중교통 표시 수단", () => {
  test("가장 오래 타는 차량이 철도면 지하철, 버스면 버스, 걷기만 하면 도보", () => {
    const ride = (type: string, s: number) => ({ travelMode: "TRANSIT", staticDuration: `${s}s`, transitDetails: { transitLine: { vehicle: { type } } } });
    assert.equal(transitTravelMode([ride("BUS", 300), ride("SUBWAY", 900)]), "subway");
    assert.equal(transitTravelMode([ride("BUS", 1200), ride("SUBWAY", 300)]), "bus");
    assert.equal(transitTravelMode([{ travelMode: "WALK" }]), "walk");
  });
});

describe("브라우저 제공자 (서버 응답 처리)", () => {
  test("요청 상한(좌표 25·구간 160)에 맞게 나누고 번호를 다시 매긴다", () => {
    const points = scatteredPlaces(40, BUSAN, 10);
    const pairs = selectCandidatePairs(points);
    const chunks = splitLegRequests(points, pairs);
    assert.ok(chunks.length >= 2);
    assert.equal(chunks.flatMap((c) => c.indexes).sort((a, b) => a - b).join(), pairs.map((_, k) => k).join());
    for (const c of chunks) {
      assert.ok(c.points.length <= 25 && c.pairs.length <= 160);
      c.pairs.forEach(([a, b], n) => {
        const [oa, ob] = pairs[c.indexes[n]];
        assert.deepEqual([c.points[a], c.points[b]], [points[oa], points[ob]]);
      });
    }
  });

  test("서버 오류 코드와 문구를 TravelLegError로 전달한다", async () => {
    const provider = createRemoteTravelLegProvider(respond({ ok: false, code: "RATE_LIMITED", message: "한도" }), false);
    await assert.rejects(getTravelLeg(BUSAN, PARIS, "2026-12-21T11:00", provider), (e: unknown) => {
      return e instanceof TravelLegError && e.code === "RATE_LIMITED" && e.message === "한도";
    });
  });

  test("개발용 어림값 응답은 개발용 안내를 하지 않는 빌드에서 받지 않는다", async () => {
    const body: TravelLegsResponse = { ok: true, source: "dev_estimate", legs: [okLeg], usage };
    await assert.rejects(getTravelLeg(BUSAN, PARIS, "2026-12-21T11:00", createRemoteTravelLegProvider(respond(body), false)), TravelLegError);
    const accepted = await getTravelLeg(BUSAN, PARIS, "2026-12-21T11:00", createRemoteTravelLegProvider(respond(body), true));
    assert.deepEqual(accepted, { travel_mode: "car", travel_minutes: 12 });
  });

  test("구간 하나가 경로 없음이면 ROUTE_NOT_FOUND, 일괄 조회에서는 null", async () => {
    const body: TravelLegsResponse = { ok: true, source: "live", legs: [null], usage };
    await assert.rejects(getTravelLeg(BUSAN, PARIS, "2026-12-21T11:00", createRemoteTravelLegProvider(respond(body), false)), (e: unknown) => {
      return e instanceof TravelLegError && e.code === "ROUTE_NOT_FOUND";
    });
    assert.deepEqual(await getTravelLegs([BUSAN, PARIS], [[0, 1]], "2026-12-21T11:00", createRemoteTravelLegProvider(respond(body), false)), [null]);
  });

  test("규격과 다른 응답(분이 소수, 개수 불일치)은 실패", async () => {
    const bad: TravelLegsResponse = { ok: true, source: "live", legs: [{ ...okLeg, travel_minutes: 1.5 }], usage };
    await assert.rejects(getTravelLeg(BUSAN, PARIS, "2026-12-21T11:00", createRemoteTravelLegProvider(respond(bad), false)), TravelLegError);
    const short: TravelLegsResponse = { ok: true, source: "live", legs: [], usage };
    await assert.rejects(getTravelLegs([BUSAN, PARIS], [[0, 1]], "2026-12-21T11:00", createRemoteTravelLegProvider(respond(short), false)), TravelLegError);
  });

  test("입력 검증: 좌표·출발 일시 형식", async () => {
    const provider = createRemoteTravelLegProvider(respond({ ok: true, source: "live", legs: [okLeg], usage }), false);
    await assert.rejects(getTravelLeg({ lat: 100, lng: 0 }, PARIS, "2026-12-21T11:00", provider), TravelLegError);
    await assert.rejects(getTravelLeg(BUSAN, PARIS, "2026-12-21", provider), TravelLegError);
  });

  test("서버까지 이어서: 일괄 조회는 plan, 단건은 exact로 보낸다", async () => {
    // 대중교통 경로가 없는 지역으로 두면 자동차 단계로 넘어간다: 계획은 다중 목적지, 확정은 미래 운행 정보
    const upstream = fakeUpstream({ noTransit: () => true });
    const { provider } = providerThroughHandler(upstream.fetch, { config: testConfig() });
    const points = scatteredPlaces(4, BUSAN, 3);
    const legs = await getTravelLegs(points, [[0, 1], [0, 2], [0, 3]], "2026-12-21T11:00", provider);
    assert.ok(legs.every((l) => l?.travel_mode === "car"));
    assert.equal(upstream.log.requests["/v1/destinations/directions"], 1);
    await getTravelLeg(points[0], points[1], "2026-12-21T12:10", provider);
    assert.equal(upstream.log.requests["/v1/future/directions"], 1);
  });
});

describe("기본 제공자", () => {
  test("브라우저 밖(Node 시험)에서는 서버 API 대신 개발용 제공자로 계산된다(화면 표시 없음)", async () => {
    assert.equal(typeof window, "undefined");
    const leg = await getTravelLeg(BUSAN, { lat: 35.17, lng: 129.13 }, "2026-12-21T11:00");
    assert.ok(leg.travel_minutes > 0);
    assert.deepEqual(await getTravelLegs([BUSAN, PARIS], [[0, 1]], "2026-12-21T11:00").then((l) => l.length), 1);
  });
});


describe("국내 버스·지하철 안내 (S3·S5·S6 타임라인)", () => {
  const day = (stops: { lat: number; lng: number; mode: TravelMode | null }[]): DaySchedule =>
    ({
      day_no: 1,
      date: "2026-12-21",
      total_travel_minutes: 0,
      entries: stops.map((s, k) => ({
        item: { seq: k + 1, travel_mode: s.mode, travel_minutes: s.mode ? 10 : null },
        place: { lat: s.lat, lng: s.lng },
      })),
    }) as unknown as DaySchedule;
  const near = (p: { lat: number; lng: number }, d: number) => ({ lat: p.lat + d, lng: p.lng + d });

  test("국내 버스·지하철 구간이 있는 날만 안내한다", () => {
    assert.equal(hasDomesticTransitLeg(day([{ ...BUSAN, mode: null }, { ...near(BUSAN, 0.01), mode: "bus" }])), true);
    assert.equal(hasDomesticTransitLeg(day([{ ...BUSAN, mode: null }, { ...near(BUSAN, 0.01), mode: "subway" }])), true);
    assert.equal(hasDomesticTransitLeg(day([{ ...BUSAN, mode: null }, { ...near(BUSAN, 0.01), mode: "car" }])), false);
    assert.equal(hasDomesticTransitLeg(day([{ ...BUSAN, mode: null }])), false);
    assert.equal(hasDomesticTransitLeg(day([])), false);
  });

  test("해외 대중교통(여행 당일 출발 시각으로 조회)은 안내하지 않는다", () => {
    assert.equal(hasDomesticTransitLeg(day([{ ...PARIS, mode: null }, { ...near(PARIS, 0.01), mode: "subway" }])), false);
  });

  test("문구는 조회 시점 기준이며 당일 시간표와 다를 수 있음을 알린다", () => {
    assert.match(DOMESTIC_TRANSIT_NOTICE, /조회한 때/);
    assert.match(DOMESTIC_TRANSIT_NOTICE, /여행 당일 시간표/);
  });
});
