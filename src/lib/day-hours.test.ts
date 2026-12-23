/** 하루 시간 자동 결정과 첫날 시작·마지막 날 종료 (F-01·F-05·F-06·F-13·F-14) */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";
import { applyManualEditWith } from "@/lib/manual-edit/apply-manual-edit";
import { buildPlaceCountSummary } from "@/lib/place-count/summary";
import { findRebuildProblem } from "@/lib/rebuild/rebuild-itinerary";
import { BUSAN, makeDraft, scatteredPlaces, type FixturePlace } from "@/lib/routing/test-fixtures";
import type { GetTravelLeg } from "@/lib/routing/travel-leg";
import type { Trip, TripDraft, TripInput } from "@/types";
import { describeDayHours, getDayWindow } from "./day-hours";
import { isTripDraft } from "./draft-store";
import { addMinutes } from "./trip";
import { createTripDraft, planTripInfoChange, tripInputFromDraft, validateTripInput } from "./trip-draft";

const TRIP = { city: "부산", ...BUSAN, start: "2026-12-21", end: "2026-12-22" };
const ONE_DAY = { ...TRIP, end: TRIP.start };
const tenMinutes: GetTravelLeg = async () => ({ travel_mode: "bus", travel_minutes: 10 });

/** 60분씩 머무는 카페 n곳 */
const cafes = (n: number, pinnedEvery = 0): FixturePlace[] =>
  scatteredPlaces(n, BUSAN, 3, pinnedEvery).map((p) => ({ ...p, category: "카페" }));

/** 요일과 관계없이 늘 여는 곳 */
const alwaysOpen = (places: FixturePlace[]): FixturePlace[] =>
  places.map((p) => ({ ...p, opening_hours: { mon: [{ opens_at: "00:00", closes_at: "24:00" }] } }));

const withHours = (draft: TripDraft, hours: Partial<Trip>): TripDraft => ({ ...draft, trip: { ...draft.trip, ...hours } });

async function generate(draft: TripDraft): Promise<TripDraft> {
  const result = await computeAutoItinerary(draft, { travelLeg: tenMinutes, assessPlaceCount: null });
  assert.ok(result.ok, result.ok ? "" : result.message);
  assert.equal(findRebuildProblem(draft, result.draft), null);
  return result.draft;
}
const windowOf = ({ trip }: TripDraft) => `${trip.day_start_time}-${trip.day_end_time}`;

describe("하루 시간 자동 결정", () => {
  test("담은 장소가 들어가는 가장 좁은 범위를 쓴다", async () => {
    // n곳: 60n + 10(n-1)분. 7곳 480분, 8곳 550분, 9곳 620분, 10곳 690분
    for (const [n, expected] of [[1, "10:00-18:00"], [7, "10:00-18:00"], [8, "09:00-19:00"], [9, "09:00-20:00"], [10, "09:00-21:00"]] as const) {
      const draft = await generate(makeDraft(alwaysOpen(cafes(n)), ONE_DAY));
      assert.equal(windowOf(draft), expected, `${n}곳`);
      assert.equal(draft.itinerary_items.length, n);
    }
  });
  test("가장 넓혀도 다 안 들어가면 넣을 수 있는 만큼 넣는다", async () => {
    const draft = await generate(makeDraft(alwaysOpen(cafes(13)), ONE_DAY));
    assert.equal(windowOf(draft), "09:00-21:00");
    assert.equal(draft.itinerary_items.length, 10);
  });
  test("넓혀도 못 가는 휴무 장소 때문에 하루를 늘리지 않는다", async () => {
    const places = cafes(3);
    places[1] = { ...places[1], opening_hours: { mon: [] } };
    const draft = await generate(makeDraft(places, ONE_DAY));
    assert.equal(windowOf(draft), "10:00-18:00");
    assert.equal(draft.itinerary_items.length, 2);
  });
  test("저녁에만 여는 장소는 하루를 늘려 넣는다", async () => {
    const places = cafes(2);
    places[1] = { ...places[1], opening_hours: { mon: [{ opens_at: "18:00", closes_at: "23:00" }] } };
    const draft = await generate(makeDraft(places, ONE_DAY));
    assert.equal(windowOf(draft), "10:00-19:00");
    assert.equal(draft.itinerary_items.length, 2);
  });
  test("운영시간을 모르는 곳은 하루가 늘어나도 이른 아침·저녁에 넣지 않는다", async () => {
    const places = [...alwaysOpen(cafes(10)).slice(0, 6), ...cafes(10).slice(6)];
    places[8] = { ...places[8], category: "박물관" };
    places[9] = { ...places[9], category: "고궁,궁" };
    const draft = await generate(makeDraft(places, ONE_DAY));
    assert.equal(windowOf(draft), "09:00-20:00"); // 750분이 필요해 더 늘려도 9곳까지만 들어간다
    const ends = new Map(draft.itinerary_items.map((i) => [i.trip_place_id, [i.arrive_time, addMinutes(i.arrive_time, i.stay_minutes)]]));
    for (const [n, close] of [[6, "20:00"], [7, "20:00"], [8, "18:00"], [9, "18:00"]] as const) {
      const visit = ends.get(`tp-${n}`);
      if (visit) assert.ok(visit[0] >= "10:00" && visit[1] <= close, `${n}번 ${visit}`);
    }
    assert.ok([8, 9].some((n) => ends.has(`tp-${n}`)));
    assert.equal(draft.places[9].opening_hours, null, "초안의 운영시간은 그대로 모름");

    const late = await generate(makeDraft([...alwaysOpen(cafes(10)).slice(0, 9), cafes(10)[9]], ONE_DAY));
    assert.equal(windowOf(late), "09:00-21:00");
    const cafe = late.itinerary_items.find((i) => i.trip_place_id === "tp-9")!;
    assert.ok(cafe.arrive_time >= "10:00" && addMinutes(cafe.arrive_time, cafe.stay_minutes) <= "20:00");
  });
  test("핀이 많으면 넓혀서 모두 넣고, 장소를 빼고 다시 짜면 좁아진다", async () => {
    const full = await generate(makeDraft(alwaysOpen(cafes(8, 1)), ONE_DAY));
    assert.equal(windowOf(full), "09:00-19:00");
    const trip_places = full.trip_places.slice(0, 3);
    assert.equal(windowOf(await generate({ ...full, trip_places, itinerary_items: [] })), "10:00-18:00");
  });
});

describe("첫날 시작·마지막 날 종료", () => {
  const hours = { first_day_start_time: "15:00", last_day_end_time: "13:00" };

  test("늦게 시작하는 첫날은 종료를 늦춰 비지 않게 한다", async () => {
    const draft = await generate(withHours(makeDraft(cafes(3).map((p) => ({ ...p, category: "한식" })), TRIP), { first_day_start_time: "18:30" }));
    assert.equal(windowOf(draft), "10:00-18:00");
    assert.equal(draft.itinerary_items.length, 3);
    assert.ok(draft.itinerary_items.some((i) => i.day_no === 1));
    assert.deepEqual(describeDayHours(draft.trip), ["하루 10:00–18:00", "첫날 18:30부터 21:30까지"]);
    // S5에서 2일차 장소를 첫날 저녁으로 옮길 수 있다.
    const second = draft.itinerary_items.find((i) => i.day_no === 2)!;
    const moved = await applyManualEditWith(draft, { kind: "move", trip_place_id: second.trip_place_id, to_day_no: 1, to_seq: 2 }, tenMinutes);
    assert.equal(moved.ok, true);
  });
  test("늦춘 종료는 22:00까지, 사용자가 넣은 종료는 그대로", () => {
    const end = (hours: Partial<Trip>, trip = TRIP) => getDayWindow(withHours(makeDraft([], trip), { day_end_time: "18:00", ...hours }).trip, 1).end;
    assert.deepEqual(["14:00", "15:00", "16:00", "20:00", "21:30", "22:00"].map((t) => end({ first_day_start_time: t })), ["18:00", "18:00", "19:00", "22:00", "22:00", "18:00"]);
    assert.equal(end({ first_day_start_time: "18:30", last_day_end_time: "20:00" }, ONE_DAY), "20:00");
  });
  test("운영시간을 모르는 저녁 핀은 넣고, 휴무라고 안내하지 않는다", async () => {
    const [pin] = cafes(1, 1);
    for (const category of ["전망대", "야시장"]) {
      const draft = await generate(withHours(makeDraft([{ ...pin, category }], ONE_DAY), { first_day_start_time: "18:30" }));
      assert.equal(draft.itinerary_items[0].arrive_time, "18:30", category);
    }
    // 어림 시간(18시) 안에 핀을 다 넣지 못해도 저녁까지 쓴다.
    const many = cafes(7, 1).map((p) => ({ ...p, category: "전망대" }));
    assert.equal((await generate(makeDraft(many, ONE_DAY))).itinerary_items.length, 7);
    const short = withHours(makeDraft([{ ...pin, category: "전망대" }], ONE_DAY), { first_day_start_time: "18:30", last_day_end_time: "18:45" });
    const result = await computeAutoItinerary(short, { travelLeg: tenMinutes, assessPlaceCount: null });
    assert.ok(!result.ok && !result.message.includes("휴무") && result.message.includes("여행 시간이 짧아"));
    // 휴무를 아는 핀은 지금처럼 휴무로 안내한다.
    const closed = await computeAutoItinerary(makeDraft([{ ...pin, opening_hours: { mon: [] } }], ONE_DAY), { travelLeg: tenMinutes, assessPlaceCount: null });
    assert.ok(!closed.ok && closed.message.includes("휴무"));
  });
  test("그날만 사용자가 넣은 시각을 쓴다", async () => {
    const draft = await generate(withHours(makeDraft(cafes(8), { ...TRIP, end: "2026-12-23" }), hours));
    assert.equal(draft.itinerary_items.length, 8);
    assert.deepEqual(getDayWindow(draft.trip, 1).start, "15:00");
    assert.deepEqual(getDayWindow(draft.trip, 3).end, "13:00");
    assert.ok(draft.itinerary_items.filter((i) => i.day_no === 1).every((i) => i.arrive_time >= "15:00"));
    assert.ok(draft.itinerary_items.filter((i) => i.day_no === 3).every((i) => i.arrive_time <= "12:00"));
  });
  test("시간이 없는 날은 비우고 나머지 날로 짠다. 장소 수 판단에서도 빈 날로 세지 않는다", async () => {
    const draft = await generate(withHours(makeDraft(cafes(4), TRIP), { first_day_start_time: "22:00" }));
    assert.ok(draft.itinerary_items.length === 4 && draft.itinerary_items.every((i) => i.day_no === 2));
    const summary = buildPlaceCountSummary(draft);
    assert.equal(summary.totals.empty_days, 0);
    assert.equal(summary.days[0].free_minutes, 0);
    assert.equal(summary.day_window_minutes, 480);
  });
  test("모든 날에 시간이 없으면 만들지 않는다", async () => {
    const draft = withHours(makeDraft(cafes(2), ONE_DAY), { first_day_start_time: "22:00" });
    const result = await computeAutoItinerary(draft, { travelLeg: tenMinutes, assessPlaceCount: null });
    assert.equal(!result.ok && result.code, "NO_FEASIBLE_ROUTE");
  });
  test("직접 수정도 그날의 시각을 지킨다", async () => {
    const draft = await generate(withHours(makeDraft(cafes(1), ONE_DAY), { first_day_start_time: "14:00" }));
    const trip_place_id = draft.itinerary_items[0].trip_place_id;
    const early = await applyManualEditWith(draft, { kind: "time", trip_place_id, arrive_time: "13:00" }, tenMinutes);
    assert.equal(!early.ok && early.code, "INVALID_EDIT");
    const ok = await applyManualEditWith(draft, { kind: "time", trip_place_id, arrive_time: "15:00" }, tenMinutes);
    assert.equal(ok.ok, true);
  });
  test("다른 시각이나 정해지지 않은 하루 범위로 돌아온 결과는 받지 않는다", async () => {
    const input = withHours(makeDraft(cafes(2), TRIP), hours);
    const output = await generate(input);
    assert.ok(findRebuildProblem(input, withHours(output, { first_day_start_time: null })));
    assert.ok(findRebuildProblem(input, withHours(output, { day_end_time: "23:00" })));
  });
  test("표시 문구", () => {
    const { trip } = withHours(makeDraft([], TRIP), { ...hours, first_day_start_time: "14:00" });
    assert.deepEqual(describeDayHours(trip), ["하루 11:00–17:00", "첫날 14:00부터", "마지막 날 13:00까지"]);
    assert.deepEqual(describeDayHours(makeDraft([], TRIP).trip), ["하루 11:00–17:00"]);
  });
});

describe("S1 입력", () => {
  const input: TripInput = { city: { name: "부산", ...BUSAN }, start_date: "2026-12-21", end_date: "2026-12-22", party_size: 2 };
  const options = { userId: "00000000-0000-4000-8000-000000000001" };

  test("비워도 되고, 당일 여행에서는 종료가 시작보다 늦어야 한다", () => {
    assert.deepEqual(validateTripInput(input), {});
    assert.deepEqual(validateTripInput({ ...input, first_day_start_time: "", last_day_end_time: "" }), {});
    const crossed = { ...input, first_day_start_time: "15:00", last_day_end_time: "12:00" };
    assert.deepEqual(validateTripInput(crossed), {});
    assert.ok(validateTripInput({ ...crossed, end_date: input.start_date }).last_day_end_time);
    assert.ok(validateTripInput({ ...input, first_day_start_time: "25:00" }).first_day_start_time);
  });
  test("초안에 담기고, 다시 열면 채워지고, 바꾸면 동선만 비운다", async () => {
    const created = createTripDraft({ ...input, first_day_start_time: "15:00" }, options);
    assert.ok(created.ok);
    assert.equal(created.draft.trip.first_day_start_time, "15:00");
    assert.equal(created.draft.trip.last_day_end_time, null);
    assert.equal(tripInputFromDraft(created.draft).first_day_start_time, "15:00");

    const routed = await generate(makeDraft(cafes(8), { ...TRIP, end: TRIP.start }));
    const same = tripInputFromDraft(routed);
    assert.equal(planTripInfoChange(routed, same, options).kind, "unchanged");
    const change = planTripInfoChange(routed, { ...same, last_day_end_time: "16:00" }, options);
    assert.ok(change.kind === "same-trip" && change.routeCleared);
    assert.equal(change.draft.trip_places.length, 8);
    assert.equal(change.draft.itinerary_items.length, 0);
    assert.equal(windowOf(change.draft), "10:00-18:00");
  });
  test("이 필드가 없던 저장본도 열린다", () => {
    const created = createTripDraft(input, options);
    assert.ok(created.ok);
    const old = structuredClone(created.draft);
    delete old.trip.first_day_start_time;
    delete old.trip.last_day_end_time;
    assert.equal(isTripDraft(old), true);
    assert.equal(isTripDraft(withHours(created.draft, { first_day_start_time: "3시" })), false);
  });
});
