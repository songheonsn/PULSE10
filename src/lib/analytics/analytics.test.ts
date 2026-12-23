import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readFileSync } from "node:fs";
import type { TripDraft } from "@/types";
import { itinerarySaved, routeGenerated, savedTripOpened, screenOf, tripInfoSubmitted } from "./events";
import { isTeamVisit, track } from "./track";

const sample = JSON.parse(readFileSync(new URL("../../../docs/examples/busan-trip.json", import.meta.url), "utf8"));
const before = sample.before_generation as TripDraft;

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  } as Storage;
}

describe("퍼널 이벤트 값", () => {
  test("여행 정보: 도시·박 수·인원·국내 여부", () => {
    const p = tripInfoSubmitted(before);
    assert.equal(p.city, before.trip.city_name);
    assert.equal(p.is_domestic, true);
    assert.equal(p.party_size, before.trip.party_size);
    assert.equal(itinerarySaved(before).day_count, p.nights + 1);
  });

  test("해외 여행지는 is_domestic이 false", () => {
    const paris = { ...before, trip: { ...before.trip, city_lat: 48.8566, city_lng: 2.3522 } };
    assert.equal(tripInfoSubmitted(paris).is_domestic, false);
  });

  test("동선 만들기: 성공은 빠진 장소 수, 실패는 이유만 남긴다", () => {
    const ok = routeGenerated(before);
    assert.equal(ok.success, true);
    assert.equal(ok.failure_reason, null);
    assert.equal(ok.excluded_count, before.trip_places.length - before.itinerary_items.length);
    const failed = routeGenerated(before, "ROUTING_UNAVAILABLE");
    assert.equal(failed.success, false);
    assert.equal(failed.excluded_count, null);
    assert.equal(failed.failure_reason, "ROUTING_UNAVAILABLE");
  });

  test("장소 이름과 여행 날짜는 어떤 값에도 들어가지 않는다", () => {
    const sent = JSON.stringify([tripInfoSubmitted(before), routeGenerated(before), itinerarySaved(before)]);
    for (const place of before.places) assert.ok(!sent.includes(place.name));
    assert.ok(!sent.includes(before.trip.start_date));
    assert.ok(!sent.includes(before.trip.user_id));
  });

  test("다시 열기: 저장 뒤 지난 분. 시각이 거꾸로거나 깨졌으면 0", () => {
    const at = (saved_at: string) =>
      savedTripOpened({ trip_id: "t", saved_at }, new Date("2026-12-24T12:00:30Z")).minutes_since_saved;
    assert.equal(at("2026-12-24T11:00:00Z"), 60);
    assert.equal(at("2026-12-24T12:00:00Z"), 0);
    assert.equal(at("2026-12-24T13:00:00Z"), 0);
    assert.equal(at("깨진 값"), 0);
  });

  test("화면 이름", () => {
    assert.equal(screenOf("/"), "home");
    assert.equal(screenOf("/trip/edit-places"), "S4");
    assert.equal(screenOf("/없는-화면"), "other");
  });
});

describe("팀원 시험 기록", () => {
  test("?team=1로 한 번 들어오면 유지되고 ?team=0으로 풀린다", () => {
    const storage = memoryStorage();
    const visit = (search: string) => isTeamVisit("pulse10.example", search, () => storage);
    assert.equal(visit(""), false);
    assert.equal(visit("?team=1"), true);
    assert.equal(visit(""), true);
    assert.equal(visit("?team=0"), false);
    assert.equal(visit(""), false);
  });

  test("localhost는 늘 팀원 기록이고, 저장소가 막혀도 예외를 던지지 않는다", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    assert.equal(isTeamVisit("localhost", "", blocked), true);
    assert.equal(isTeamVisit("pulse10.example", "", blocked), false);
    assert.equal(isTeamVisit("pulse10.example", "?team=1", blocked), true);
  });
});

test("브라우저가 아니거나 토큰이 없으면 아무 일도 하지 않는다", () => {
  assert.doesNotThrow(() => track("page_viewed", { screen: "home" }));
});
