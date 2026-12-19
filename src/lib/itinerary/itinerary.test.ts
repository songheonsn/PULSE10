/**
 * F-05 최초 생성·F-14 재구성·F-13 수동 재계산이 같은 실제 이동시간 서비스(getTravelLeg·getTravelLegs →
 * /api/travel/legs 처리기)를 쓰는지, 제약과 실패 시 보존이 유지되는지 시험한다.
 * 외부 API 대신 가짜 응답(fakeUpstream)을 쓰므로 비용이 들지 않는다.
 */
import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { applyManualEditWith } from "@/lib/manual-edit/apply-manual-edit";
import { findRebuildProblem, rebuildItineraryWith } from "@/lib/rebuild/rebuild-itinerary";
import { ensurePinnedPlacesIncluded } from "@/lib/trip-places";
import { toMinutes } from "@/lib/rebuild/schedule-rules";
import { distanceKm } from "@/lib/routing/dev-estimate";
import {
  BUSAN,
  fakeMinutes,
  fakeUpstream,
  makeDraft,
  PARIS,
  providerThroughHandler,
  scatteredPlaces,
  testConfig,
  type FakeUpstreamOptions,
  type FixturePlace,
} from "@/lib/routing/test-fixtures";
import { getTravelLeg, getTravelLegs, type GetTravelLeg, type TravelLegProvider } from "@/lib/routing/travel-leg";
import type { TravelConfig } from "@/lib/routing/server/config";
import type { ScheduleResult, TripDraft } from "@/types";
import { computeAutoItinerary, type AutoItineraryDeps } from "./auto-itinerary";

const NOW = new Date("2026-12-19T00:00:00Z");
const BUSAN_TRIP = { city: "부산", ...BUSAN, start: "2026-12-21", end: "2026-12-22" }; // 월·화
const PARIS_TRIP = { city: "파리", ...PARIS, start: "2027-01-11", end: "2027-01-12" };

function service(options: FakeUpstreamOptions & { config?: TravelConfig } = {}) {
  const upstream = fakeUpstream(options);
  const { provider, requests } = providerThroughHandler(upstream.fetch, { config: options.config, now: NOW.getTime() });
  const deps: AutoItineraryDeps = {
    travelLeg: (f, t, d) => getTravelLeg(f, t, d, provider),
    travelLegs: (p, q, d) => getTravelLegs(p, q, d, provider),
    assessPlaceCount: null,
    now: NOW,
  };
  return { upstream, provider, deps, appRequests: requests };
}

const placeOf = (draft: TripDraft, tripPlaceId: string) => {
  const tp = draft.trip_places.find((t) => t.id === tripPlaceId)!;
  return draft.places.find((p) => p.id === tp.place_id)!;
};

/** 같은 날 앞뒤 항목 사이 구간이 가짜 외부 API의 실제 값과 같은지(추정값이 섞이지 않았는지) */
function assertLegsAreProviderValues(draft: TripDraft, expected: (km: number) => number) {
  for (const item of draft.itinerary_items) {
    if (item.seq === 1) continue;
    const prev = draft.itinerary_items.find((i) => i.day_no === item.day_no && i.seq === item.seq - 1)!;
    const km = distanceKm(placeOf(draft, prev.trip_place_id), placeOf(draft, item.trip_place_id));
    assert.equal(item.travel_minutes, expected(km), `${item.day_no}일차 ${item.seq}번째 구간`);
  }
}

function assertValid(input: TripDraft, result: ScheduleResult): TripDraft {
  assert.equal(result.ok, true, result.ok ? "" : `${result.code}: ${result.message}`);
  if (!result.ok) throw new Error("unreachable");
  // F-14의 마지막 방어선(핀 포함·11:00~17:00·운영시간·앞 방문 종료+이동시간)을 그대로 통과해야 한다.
  assert.equal(findRebuildProblem(input, result.draft), null);
  assert.equal(ensurePinnedPlacesIncluded(input, result).ok, true);
  return result.draft;
}

describe("F-05 자동 생성 (국내, 카카오 자동차)", () => {
  const places = scatteredPlaces(10, BUSAN, 6, 4); // 핀 3곳(0·4·8번)
  const input = makeDraft(places, BUSAN_TRIP);

  test("핀 포함·하루 범위·실제 구간 값, 모든 구간이 카카오 자동차", async () => {
    const { deps, upstream } = service();
    const snapshot = structuredClone(input);
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    assert.deepEqual(input, snapshot, "입력 초안을 바꾸지 않는다");
    assertLegsAreProviderValues(draft, fakeMinutes.car);
    assert.ok(draft.itinerary_items.every((i) => i.travel_mode === null || i.travel_mode === "car"));
    for (const item of draft.itinerary_items) {
      assert.ok(toMinutes(item.arrive_time) >= 660 && toMinutes(item.arrive_time) + item.stay_minutes <= 1020);
    }
    // 확정 구간은 실제 출발 시각(현지 KST)으로 미래 운행 정보를 조회했다
    const future = upstream.log.calls.filter((c) => c.endpoint === "/v1/future/directions");
    assert.ok(future.length > 0);
    for (const c of future) assert.match(new URL(c.url).searchParams.get("departure_time")!, /^2026122[12](1[1-6])\d{2}$/);
  });

  test("총 이동시간 = 그날 travel_minutes 합, 도착 = 앞 종료 + 이동(대기 제외)", async () => {
    const { deps } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    for (const item of draft.itinerary_items.filter((i) => i.seq > 1)) {
      const prev = draft.itinerary_items.find((i) => i.day_no === item.day_no && i.seq === item.seq - 1)!;
      // 운영시간 정보가 없으므로 기다리지 않는다
      assert.equal(toMinutes(item.arrive_time), toMinutes(prev.arrive_time) + prev.stay_minutes + item.travel_minutes!);
    }
  });

  test("날짜 변경: 월요일 휴무 장소는 월요일에 배치하지 않는다", async () => {
    const closedMonday: FixturePlace[] = places.map((p, i) =>
      i === 1 ? { ...p, opening_hours: { mon: [], tue: [{ opens_at: "10:00", closes_at: "20:00" }] } } : p,
    );
    const { deps } = service();
    for (const trip of [BUSAN_TRIP, { ...BUSAN_TRIP, start: "2026-12-22", end: "2026-12-23" }]) {
      const draft = assertValid(makeDraft(closedMonday, trip), await computeAutoItinerary(makeDraft(closedMonday, trip), deps));
      const item = draft.itinerary_items.find((i) => i.trip_place_id === "tp-1");
      if (item && trip.start === "2026-12-21") assert.notEqual(item.day_no, 1, "12-21은 월요일");
    }
  });

  test("운영시간이 맞지 않는 핀은 NO_FEASIBLE_ROUTE, 외부 API를 부르지 않는다", async () => {
    const { deps, upstream } = service();
    const closed = places.map((p, i) => (i === 0 ? { ...p, opening_hours: { mon: [], tue: [] } } : p));
    const result = await computeAutoItinerary(makeDraft(closed, BUSAN_TRIP), deps);
    assert.equal(!result.ok && result.code, "NO_FEASIBLE_ROUTE");
    assert.equal(upstream.log.calls.length, 0);
  });
});

describe("F-05 자동 생성 (해외, Google)", () => {
  test("가까운 구간은 도보, 먼 구간은 대중교통, 확정 출발 시각은 파리 현지 → UTC", async () => {
    const places = scatteredPlaces(8, PARIS, 4, 3);
    const input = makeDraft(places, PARIS_TRIP);
    const { deps, upstream } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    const modes = new Set(draft.itinerary_items.flatMap((i) => (i.travel_mode ? [i.travel_mode] : [])));
    assert.ok([...modes].every((m) => m === "walk" || m === "bus" || m === "subway"), [...modes].join());
    const transit = upstream.log.calls.filter((c) => c.body?.travelMode === "TRANSIT");
    // 파리 1월(CET, UTC+1) 11:00~17:00 → UTC 10:00~16:00
    for (const c of transit) assert.match(String(c.body!.departureTime), /^2027-01-1[12]T1[0-5]:\d{2}:00Z$/);
  });
});

describe("실패 시 보존", () => {
  const input = makeDraft(scatteredPlaces(6, BUSAN, 5, 3), BUSAN_TRIP);

  for (const [name, options, pattern] of [
    ["외부 API 오류", { failWith: { "/v1/destinations/directions": 500, "/v1/directions": 500 } }, /이동 정보를 불러오지 못했어요/],
    ["API 키 누락", { config: testConfig({ kakaoKey: null }) }, /KAKAO_REST_API_KEY/],
    ["사용량 한도", { config: testConfig({}, { TRAVEL_TIME_DAILY_UNITS: "2" }) }, /사용량 한도/],
  ] as const) {
    test(`${name}: ROUTING_UNAVAILABLE, 입력 초안은 그대로`, async () => {
      const { deps } = service(options as never);
      const snapshot = structuredClone(input);
      const result = await computeAutoItinerary(input, deps);
      assert.equal(!result.ok && result.code, "ROUTING_UNAVAILABLE");
      assert.match(!result.ok ? result.message : "", pattern);
      assert.deepEqual(input, snapshot);
    });
  }

  test("경로가 없는 구간은 잇지 않는다: 모든 구간이 경로 없음이면 하루에 한 곳씩만(구간 없이) 배치", async () => {
    const { deps } = service({ noRoute: () => true });
    const result = await computeAutoItinerary(input, deps);
    const draft = assertValid(input, result);
    assert.ok(draft.itinerary_items.every((i) => i.seq === 1 && i.travel_minutes === null));
  });
});

describe("F-14 재구성·F-13 수동 재계산도 같은 서비스", () => {
  const input = makeDraft(scatteredPlaces(8, BUSAN, 5, 4), BUSAN_TRIP);

  test("F-14: 핀 상태를 바꿔 재구성하면 새 핀이 모두 포함된다", async () => {
    const { deps, appRequests } = service();
    const first = assertValid(input, await computeAutoItinerary(input, deps));
    const edited: TripDraft = {
      ...first,
      trip_places: first.trip_places.map((tp) => (tp.id === "tp-5" ? { ...tp, is_pinned: true } : tp)),
    };
    const before = appRequests();
    const result = await rebuildItineraryWith(edited, (d) => computeAutoItinerary(d, deps));
    const rebuilt = assertValid(edited, result);
    assert.ok(rebuilt.itinerary_items.some((i) => i.trip_place_id === "tp-5"));
    assert.ok(appRequests() > before, "재구성도 같은 이동 서비스를 부른다");
    assertLegsAreProviderValues(rebuilt, fakeMinutes.car);
  });

  test("F-13: 다른 날로 옮기면 두 날 모두 실제 구간으로 다시 계산, 실패하면 이전 초안 유지", async () => {
    const { deps, provider } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    const day1 = draft.itinerary_items.filter((i) => i.day_no === 1).sort((a, b) => a.seq - b.seq);
    const target = day1[day1.length - 1];
    const leg = (p: TravelLegProvider): GetTravelLeg => (f, t, d) => getTravelLeg(f, t, d, p);
    const moved = await applyManualEditWith(draft, { kind: "move", trip_place_id: target.trip_place_id, to_day_no: 2, to_seq: 1 }, leg(provider));
    if (moved.ok) {
      const day2 = moved.draft.itinerary_items.filter((i) => i.day_no === 2);
      assert.ok(day2.every((i) => i.recalculated));
      assertLegsAreProviderValues(moved.draft, fakeMinutes.car);
    } else {
      assert.equal(moved.code, "INVALID_EDIT"); // 시간 안에 못 넣으면 수정 거절(이동 조회 오류 아님)
    }
    // 이동 서비스 오류: ROUTING_UNAVAILABLE, 입력 초안 그대로
    const broken = service({ failWith: { "/v1/future/directions": 500, "/v1/directions": 500 } });
    const snapshot = structuredClone(draft);
    const second = day1[1] ?? day1[0];
    const failed = await applyManualEditWith(
      draft,
      { kind: "move", trip_place_id: second.trip_place_id, to_day_no: 1, to_seq: 1 },
      leg(broken.provider),
    );
    if (second.seq !== 1) assert.equal(!failed.ok && failed.code, "ROUTING_UNAVAILABLE");
    assert.deepEqual(draft, snapshot);
  });

  test("F-13: 시각 지정은 그 시각을 유지하고 뒤 항목만 실제 구간으로 다시 계산", async () => {
    const { deps, provider } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    const day = draft.itinerary_items.filter((i) => i.day_no === 1).sort((a, b) => a.seq - b.seq);
    const first = day[0];
    const result = await applyManualEditWith(draft, { kind: "time", trip_place_id: first.trip_place_id, arrive_time: "11:10" }, (f, t, d) =>
      getTravelLeg(f, t, d, provider),
    );
    if (!result.ok) {
      assert.equal(result.code, "INVALID_EDIT");
      return;
    }
    const updated = result.draft.itinerary_items.find((i) => i.trip_place_id === first.trip_place_id)!;
    assert.equal(updated.arrive_time, "11:10");
    assertLegsAreProviderValues(result.draft, fakeMinutes.car);
  });
});

describe("호출량·처리 속도 (가짜 외부 API, 비용 없음)", () => {
  const LATENCY = 15;

  async function measure(n: number, region: "kr" | "paris", mode: "optimized" | "full") {
    const center = region === "kr" ? BUSAN : PARIS;
    const trip = region === "kr" ? { ...BUSAN_TRIP, end: "2026-12-23" } : { ...PARIS_TRIP, end: "2027-01-13" };
    const input = makeDraft(scatteredPlaces(n, center, 7, 5), trip);
    const { deps, upstream, appRequests } = service({ latencyMs: LATENCY });
    const started = performance.now();
    const result = await computeAutoItinerary(input, mode === "full" ? { ...deps, travelLegs: undefined } : deps);
    const ms = performance.now() - started;
    const draft = assertValid(input, result);
    const totalTravel = draft.itinerary_items.reduce((s, i) => s + (i.travel_minutes ?? 0), 0);
    const upstreamRequests = Object.values(upstream.log.requests).reduce((a, b) => a + b, 0);
    return { n, upstreamRequests, units: upstream.log.units, appRequests: appRequests(), ms, placed: draft.itinerary_items.length, totalTravel };
  }

  for (const region of ["kr", "paris"] as const) {
    test(`${region === "kr" ? "부산(카카오)" : "파리(Google)"} 장소 5·10·20곳: 최적화 vs 모든 방향 조회`, async (t: TestContext) => {
      for (const n of [5, 10, 20]) {
        const opt = await measure(n, region, "optimized");
        const full = await measure(n, region, "full");
        t.diagnostic(
          `${n}곳 | 최적화: 외부 요청 ${opt.upstreamRequests}, 과금 ${opt.units}, 앱→서버 ${opt.appRequests}, ${Math.round(opt.ms)}ms, ` +
            `배치 ${opt.placed}곳·총 이동 ${opt.totalTravel}분 | 모든 방향: 외부 요청 ${full.upstreamRequests}, 과금 ${full.units}, ` +
            `앱→서버 ${full.appRequests}, ${Math.round(full.ms)}ms, 배치 ${full.placed}곳·총 이동 ${full.totalTravel}분`,
        );
        if (n >= 10) assert.ok(opt.units < full.units * 0.6, `과금 단위 ${opt.units} vs ${full.units}`);
        assert.ok(opt.placed >= full.placed - 1, `배치 수 ${opt.placed} vs ${full.placed}`);
      }
    });
  }
});
