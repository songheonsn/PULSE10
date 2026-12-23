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
import { dayWindowMinutes, toMinutes } from "@/lib/rebuild/schedule-rules";
import { distanceKm } from "@/lib/routing/dev-estimate";
import {
  BUSAN,
  KAKAO_TRANSIT_PATH,
  KAKAO_WALK_PATH,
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
import { getTravelLeg, getTravelLegs, TravelLegError, type GetTravelLeg, type TravelLegProvider } from "@/lib/routing/travel-leg";
import type { LatLng } from "@/types";
import type { TravelConfig } from "@/lib/routing/server/config";
import type { ScheduleResult, TripDraft } from "@/types";
import { computeAutoItinerary, ROUTING_UNAVAILABLE_MESSAGE, routingUnavailableMessage, type AutoItineraryDeps } from "./auto-itinerary";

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
  // F-14의 마지막 방어선(핀 포함·하루 범위·운영시간·앞 방문 종료+이동시간)을 그대로 통과해야 한다.
  assert.equal(findRebuildProblem(input, result.draft), null);
  assert.equal(ensurePinnedPlacesIncluded(input, result).ok, true);
  return result.draft;
}

describe("F-05 자동 생성 (국내, 카카오맵 대중교통 → 경로 없으면 카카오 자동차)", () => {
  const places = scatteredPlaces(10, BUSAN, 6, 4); // 핀 3곳(0·4·8번)
  const input = makeDraft(places, BUSAN_TRIP);

  test("핀 포함·하루 범위·실제 구간 값, 모든 구간이 카카오맵 대중교통(버스·지하철), 자동차는 부르지 않는다", async () => {
    const { deps, upstream } = service();
    const snapshot = structuredClone(input);
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    assert.deepEqual(input, snapshot, "입력 초안을 바꾸지 않는다");
    assertLegsAreProviderValues(draft, fakeMinutes.transit);
    assert.ok(draft.itinerary_items.every((i) => i.travel_mode === null || i.travel_mode === "bus" || i.travel_mode === "subway"));
    assert.ok(upstream.log.requests[KAKAO_TRANSIT_PATH] > 0);
    assert.ok(upstream.log.calls.every((c) => c.endpoint === KAKAO_TRANSIT_PATH), "대중교통 경로가 있으면 자동차를 조회하지 않는다");
    // 카카오맵 대중교통은 출발 시각 인자가 없다(조회 시점 기준)
    for (const c of upstream.log.calls) {
      assert.deepEqual([...new URL(c.url).searchParams.keys()].sort(), ["end_x", "end_y", "start_x", "start_y"]);
    }
    for (const item of draft.itinerary_items) {
      const { start, end } = dayWindowMinutes(draft.trip, item.day_no);
      assert.ok(start >= 540 && end <= 1260, "가장 넓은 하루 범위 09:00~21:00을 넘지 않는다");
      assert.ok(toMinutes(item.arrive_time) >= start && toMinutes(item.arrive_time) + item.stay_minutes <= end);
    }
  });

  test("대중교통 경로가 없는 구간(NO_RESULTS)만 카카오 자동차로 넘어가고, 확정 구간은 미래 운행 정보로 조회", async () => {
    const { deps, upstream } = service({ noTransit: () => true });
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    assertLegsAreProviderValues(draft, fakeMinutes.car);
    assert.ok(draft.itinerary_items.every((i) => i.travel_mode === null || i.travel_mode === "car"));
    for (const item of draft.itinerary_items) {
      const { start, end } = dayWindowMinutes(draft.trip, item.day_no);
      assert.ok(start >= 540 && end <= 1260, "가장 넓은 하루 범위 09:00~21:00을 넘지 않는다");
      assert.ok(toMinutes(item.arrive_time) >= start && toMinutes(item.arrive_time) + item.stay_minutes <= end);
    }
    // 확정 구간은 실제 출발 시각(현지 KST)으로 미래 운행 정보를 조회했다
    const future = upstream.log.calls.filter((c) => c.endpoint === "/v1/future/directions");
    assert.ok(future.length > 0);
    for (const c of future) assert.match(new URL(c.url).searchParams.get("departure_time")!, /^2026122[12](09|1\d|20)\d{2}$/);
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

describe("F-05 자동 생성 (국내, 가까운 구간은 카카오맵 도보)", () => {
  test("직선 1km 이하 구간은 도보, 그 밖은 대중교통 값으로 배치한다", async () => {
    const input = makeDraft(scatteredPlaces(6, BUSAN, 1.2, 3), { ...BUSAN_TRIP, end: BUSAN_TRIP.start });
    const { deps, upstream } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    assertLegsAreProviderValues(draft, (km) => (km <= 1 ? fakeMinutes.walk(km) : fakeMinutes.transit(km)));
    assert.ok(draft.itinerary_items.some((i) => i.travel_mode === "walk"), "가까운 구간은 도보");
    assert.ok(upstream.log.requests[KAKAO_WALK_PATH] > 0);
    assert.equal(upstream.log.requests["/v1/directions"], undefined, "도보·대중교통 경로가 있으면 자동차를 부르지 않는다");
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
    // 파리 1월(CET, UTC+1) 09:00~21:00 → UTC 08:00~20:00
    for (const c of transit) assert.match(String(c.body!.departureTime), /^2027-01-1[12]T(0[89]|1\d):\d{2}:00Z$/);
  });
});

describe("이동 조회 실패 문구 (S2·S4·S5 공통)", () => {
  // 서버가 예전처럼 원문을 보내거나 브라우저가 직접 만든 실패여도 화면 문구에는 넣지 않는다.
  const RAW = "국내 이동시간 조회에 필요한 KAKAO_REST_API_KEY가 서버에 설정되지 않았어요. (HTTP 401 code -401)";

  for (const code of ["NOT_CONFIGURED", "PROVIDER_ERROR", "UNSUPPORTED_MODE", "BAD_REQUEST", "FORBIDDEN", null] as const) {
    test(`${code ?? "코드 없음(네트워크·형식 오류)"}: 원문 없이 잠시 후 다시 시도 안내`, () => {
      assert.equal(routingUnavailableMessage(new TravelLegError(RAW, { code })), ROUTING_UNAVAILABLE_MESSAGE);
    });
  }

  test("경로 없음은 장소를 바꾸거나 다시 시도하라고 안내", () => {
    const message = routingUnavailableMessage(new TravelLegError(RAW, { code: "ROUTE_NOT_FOUND" }));
    assert.match(message, /경로를 찾지 못했어요. 장소를 바꾸거나 잠시 후 다시 시도해 주세요/);
  });

  test("한도는 서버가 보낸 안내(이미 화면용 문구)를 쓰고, 비어 있으면 기본 문구", () => {
    const daily = "오늘 쓸 수 있는 대중교통 이동시간 조회 횟수를 모두 썼어요. 내일 다시 시도해 주세요.";
    assert.equal(routingUnavailableMessage(new TravelLegError(daily, { code: "RATE_LIMITED" })), daily);
    assert.match(routingUnavailableMessage(new TravelLegError("", { code: "RATE_LIMITED" })), /잠시 후 다시 시도해 주세요/);
  });
});

describe("실패 시 보존", () => {
  const input = makeDraft(scatteredPlaces(6, BUSAN, 5, 3), BUSAN_TRIP);

  for (const [name, options, pattern] of [
    ["외부 API 오류", { failWith: { [KAKAO_TRANSIT_PATH]: 500 } }, /이동 정보를 불러오지 못했어요/],
    [
      "카카오맵 대중교통 권한 없음(403, code -3)",
      { failWithBody: { [KAKAO_TRANSIT_PATH]: { status: 403, body: { code: -3, msg: "disabled" } } } },
      /이동 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요./,
    ],
    [
      "카카오맵 대중교통 호출 한도(400, code -10)",
      { failWithBody: { [KAKAO_TRANSIT_PATH]: { status: 400, body: { code: -10, msg: "API limit has been exceeded." } } } },
      /이동시간 조회가 잠시 몰렸어요. 잠시 후 다시 시도해 주세요./,
    ],
    ["API 키 누락", { config: testConfig({ kakaoKey: null }) }, /이동 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요./],
    ["사용량 한도", { config: testConfig({}, { TRAVEL_TIME_DAILY_UNITS: "2" }) }, /사용량 한도/],
    ["대중교통 하루 상한", { config: testConfig({}, { TRAVEL_TIME_KAKAO_TRANSIT_DAILY: "3" }) }, /대중교통 이동시간 조회 횟수를 모두 썼어요/],
  ] as const) {
    test(`${name}: ROUTING_UNAVAILABLE, 입력 초안은 그대로`, async () => {
      const { deps } = service(options as never);
      const snapshot = structuredClone(input);
      const result = await computeAutoItinerary(input, deps);
      assert.equal(!result.ok && result.code, "ROUTING_UNAVAILABLE");
      assert.match(!result.ok ? result.message : "", pattern);
      // 화면 문구에는 오류 코드·제공자 원문·환경 변수명을 넣지 않는다(docs/design.md 문구 금지).
      assert.doesNotMatch(!result.ok ? result.message : "", /[A-Z][A-Z_]{4,}|code|HTTP|카카오|Google|\(/);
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
    assertLegsAreProviderValues(rebuilt, fakeMinutes.transit);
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
      assertLegsAreProviderValues(moved.draft, fakeMinutes.transit);
    } else {
      assert.equal(moved.code, "INVALID_EDIT"); // 시간 안에 못 넣으면 수정 거절(이동 조회 오류 아님)
    }
    // 이동 서비스 오류: ROUTING_UNAVAILABLE, 입력 초안 그대로
    const broken = service({ failWith: { [KAKAO_TRANSIT_PATH]: 500 } });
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
    assertLegsAreProviderValues(result.draft, fakeMinutes.transit);
  });
});

/**
 * 확정 단계(구간별 travelLeg)만 가로챈다. 계획 단계(travelLegs 일괄 조회)는 그대로 통과하므로
 * '계획 땐 있었는데 실제 출발 시각으로 다시 조회하니 경로가 없다'를 재현할 수 있다.
 */
function exactStage(
  base: GetTravelLeg,
  options: { noRoute?: (from: LatLng, to: LatLng) => boolean; failFirst?: boolean; latencyMs?: number } = {},
) {
  const keys: string[] = [];
  const leg: GetTravelLeg = async (from, to, departure) => {
    const index = keys.push(`${from.lat},${from.lng}>${to.lat},${to.lng}@${departure}`) - 1;
    if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));
    if (options.failFirst && index === 0) {
      throw new TravelLegError("Google Routes 오류(HTTP 500)", { code: "PROVIDER_ERROR" });
    }
    if (options.noRoute?.(from, to)) throw new TravelLegError("경로 없음", { code: "ROUTE_NOT_FOUND" });
    return base(from, to, departure);
  };
  return { leg, keys, duplicates: () => keys.filter((k, i) => keys.indexOf(k) !== i) };
}

const samePoint = (a: LatLng, b: { lat: number; lng: number }) => a.lat === b.lat && a.lng === b.lng;

describe("최종 확정 단계의 경로 없음 (리뷰 1·5)", () => {
  const places = scatteredPlaces(8, BUSAN, 5, 4); // 핀: 장소1·장소5
  const input = makeDraft(places, BUSAN_TRIP);

  for (const [flow, run] of [
    ["F-05 최초 생성", (d: TripDraft, deps: AutoItineraryDeps) => computeAutoItinerary(d, deps)],
    ["F-14 동선 재구성", (d: TripDraft, deps: AutoItineraryDeps) => rebuildItineraryWith(d, (x) => computeAutoItinerary(x, deps))],
  ] as const) {
    test(`${flow}: 비핀 장소로 가는 경로가 확정 단계에서 없으면 그 장소만 빼고 유효한 일정을 만든다`, async () => {
      const { deps } = service();
      const first = assertValid(input, await computeAutoItinerary(input, deps));
      // 실제로 배치된 비핀 장소 하나를 고른다. 그 장소에 닿는 모든 구간이 확정 단계에서 경로 없음.
      const victimItem = first.itinerary_items.find((i) => {
        const tp = first.trip_places.find((t) => t.id === i.trip_place_id)!;
        return !tp.is_pinned && i.seq > 1;
      })!;
      const victim = placeOf(first, victimItem.trip_place_id);
      const exact = exactStage(deps.travelLeg!, { noRoute: (f, t) => samePoint(f, victim) || samePoint(t, victim) });
      const snapshot = structuredClone(input);
      const result = await run(input, { ...deps, travelLeg: exact.leg });
      const draft = assertValid(input, result);
      assert.deepEqual(input, snapshot);
      assert.ok(!draft.itinerary_items.some((i) => i.trip_place_id === victimItem.trip_place_id), "경로 없는 비핀은 뺀다");
      for (const tp of input.trip_places.filter((t) => t.is_pinned)) {
        assert.ok(draft.itinerary_items.some((i) => i.trip_place_id === tp.id), `핀 ${tp.id} 유지`);
      }
      assertLegsAreProviderValues(draft, fakeMinutes.transit);
      // 다시 계산하는 동안 출발지·도착지·출발 시각이 같은 조회는 한 번만 보냈다.
      assert.deepEqual(exact.duplicates(), []);
    });
  }

  test("핀 두 곳 사이 경로가 없어 함께 넣을 수 없으면 NO_FEASIBLE_ROUTE, 핀을 빼지 않고 이전 일정은 그대로", async () => {
    const pins: FixturePlace[] = [
      { name: "핀A", lat: BUSAN.lat, lng: BUSAN.lng, pinned: true },
      { name: "핀B", lat: BUSAN.lat + 0.02, lng: BUSAN.lng + 0.02, pinned: true },
    ];
    const oneDay = { ...BUSAN_TRIP, end: BUSAN_TRIP.start };
    const previous = makeDraft(pins, oneDay);
    const { deps } = service();
    const valid = assertValid(previous, await computeAutoItinerary(previous, deps)); // 마지막 유효 일정
    const exact = exactStage(deps.travelLeg!, { noRoute: () => true });
    const snapshot = structuredClone(valid);
    for (const result of [
      await computeAutoItinerary(valid, { ...deps, travelLeg: exact.leg }),
      await rebuildItineraryWith(valid, (x) => computeAutoItinerary(x, { ...deps, travelLeg: exact.leg })),
    ]) {
      assert.equal(!result.ok && result.code, "NO_FEASIBLE_ROUTE");
      assert.match(!result.ok ? result.message : "", /핀 장소/);
    }
    assert.deepEqual(valid, snapshot, "마지막 유효 일정을 바꾸지 않는다");
  });

  for (const position of ["첫", "가운데", "마지막"] as const) {
    test(`비핀 5곳 하루: ${position} 장소에서만 확정 경로가 없으면 그 장소만 빼고 4곳 (PR #29 리뷰 의견 1)`, async () => {
      const cafes = scatteredPlaces(5, BUSAN, 1, 0).map((p) => ({ ...p, category: "카페" })); // 60분씩, 하루에 5곳
      const five = makeDraft(cafes, { ...BUSAN_TRIP, end: BUSAN_TRIP.start });
      const { deps } = service();
      const normal = assertValid(five, await computeAutoItinerary(five, deps));
      const order = normal.itinerary_items.sort((a, b) => a.seq - b.seq);
      assert.equal(order.length, 5, "시험 전제: 정상이면 5곳 모두 들어간다");
      const victimItem = position === "첫" ? order[0] : position === "가운데" ? order[2] : order[4];
      const victim = placeOf(normal, victimItem.trip_place_id);
      const exact = exactStage(deps.travelLeg!, { noRoute: (f, t) => samePoint(f, victim) || samePoint(t, victim) });
      const draft = assertValid(five, await computeAutoItinerary(five, { ...deps, travelLeg: exact.leg }));
      assert.equal(draft.itinerary_items.length, 4);
      assert.ok(!draft.itinerary_items.some((i) => i.trip_place_id === victimItem.trip_place_id));
      assert.deepEqual(exact.duplicates(), []);
    });
  }

  test("핀과 비핀 사이 경로가 없으면 비핀을 뺀다 (핀이 출발지여도)", async () => {
    const places: FixturePlace[] = [
      { name: "핀", lat: BUSAN.lat, lng: BUSAN.lng, pinned: true },
      { name: "비핀", lat: BUSAN.lat + 0.01, lng: BUSAN.lng, pinned: false },
    ];
    const input = makeDraft(places, { ...BUSAN_TRIP, end: BUSAN_TRIP.start });
    const { deps } = service();
    const exact = exactStage(deps.travelLeg!, { noRoute: () => true });
    const draft = assertValid(input, await computeAutoItinerary(input, { ...deps, travelLeg: exact.leg }));
    assert.deepEqual(draft.itinerary_items.map((i) => i.trip_place_id), ["tp-0"]);
  });

  test("확정 조회가 경로 없음이 아닌 오류로 실패하면 다른 날짜의 새 조회를 시작하지 않는다", async () => {
    const input = makeDraft(scatteredPlaces(10, BUSAN, 5, 0), BUSAN_TRIP); // 2일
    const { deps } = service();
    const exact = exactStage(deps.travelLeg!, { failFirst: true, latencyMs: 5 });
    const result = await computeAutoItinerary(input, { ...deps, travelLeg: exact.leg });
    assert.equal(!result.ok && result.code, "ROUTING_UNAVAILABLE");
    await new Promise((r) => setTimeout(r, 40)); // 남은 작업이 있다면 이 사이에 더 부른다
    // 두 날짜가 동시에 첫 구간을 조회한 뒤에는 더 부르지 않는다.
    assert.ok(exact.keys.length <= 2, `확정 조회 ${exact.keys.length}건`);
  });

  test("F-13: 사용자가 바꾼 순서에서 경로가 없으면 장소를 빼지 않고 실패 안내, 이전 초안 유지", async () => {
    const { deps } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    const day1 = draft.itinerary_items.filter((i) => i.day_no === 1).sort((a, b) => a.seq - b.seq);
    const last = day1[day1.length - 1];
    const exact = exactStage(deps.travelLeg!, { noRoute: () => true });
    const snapshot = structuredClone(draft);
    const result = await applyManualEditWith(draft, { kind: "move", trip_place_id: last.trip_place_id, to_day_no: 1, to_seq: 1 }, exact.leg);
    assert.equal(!result.ok && result.code, "ROUTING_UNAVAILABLE");
    assert.match(!result.ok ? result.message : "", /경로를 찾지 못했어요/);
    assert.deepEqual(draft, snapshot);
  });

  test("F-13: 한 번의 수정 안에서 같은 조회는 한 번만 보낸다", async () => {
    const { deps } = service();
    const draft = assertValid(input, await computeAutoItinerary(input, deps));
    const day1 = draft.itinerary_items.filter((i) => i.day_no === 1).sort((a, b) => a.seq - b.seq);
    const exact = exactStage(deps.travelLeg!);
    await applyManualEditWith(draft, { kind: "move", trip_place_id: day1[day1.length - 1].trip_place_id, to_day_no: 2, to_seq: 1 }, exact.leg);
    assert.deepEqual(exact.duplicates(), []);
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
