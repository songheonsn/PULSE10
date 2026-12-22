/** 일정 지도 제공자 선택과 날짜별 마커·연결선 순서 (F-08·F-15). `npm test` */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getMapProvider } from "./map-provider";
import { getDayMarkers, getListedMarkers } from "./map";
import { getListedPlaces, groupByDay } from "./trip";
import { busanSample } from "./sample";
import type { TripDraft } from "@/types";

describe("getMapProvider", () => {
  it("국내 여행지는 카카오 지도", () => {
    assert.equal(getMapProvider({ lat: 35.1796, lng: 129.0756 }), "kakao"); // 부산
    assert.equal(getMapProvider({ lat: 37.5665, lng: 126.978 }), "kakao"); // 서울
    assert.equal(getMapProvider({ lat: 33.4996, lng: 126.5312 }), "kakao"); // 제주
  });

  it("해외 여행지는 Google 지도", () => {
    assert.equal(getMapProvider({ lat: 35.6762, lng: 139.6503 }), "google"); // 도쿄
    assert.equal(getMapProvider({ lat: 33.5902, lng: 130.4017 }), "google"); // 후쿠오카(부산과 가깝다)
    assert.equal(getMapProvider({ lat: 48.8566, lng: 2.3522 }), "google"); // 파리
  });
});

/** 부산 샘플을 해외(도쿄) 여행으로 옮긴 초안. 장소 좌표만 바꾸고 일정은 그대로 둔다. */
function overseasDraft(): TripDraft {
  const draft = structuredClone(busanSample.generatedDraft);
  const dLat = 35.6762 - draft.trip.city_lat;
  const dLng = 139.6503 - draft.trip.city_lng;
  draft.trip.city_lat += dLat;
  draft.trip.city_lng += dLng;
  draft.places = draft.places.map((p) => ({ ...p, lat: p.lat + dLat, lng: p.lng + dLng }));
  return draft;
}

/** 지도에 넘기는 마커(번호·순서 = 연결선 순서)가 그날 타임라인과 같은지 확인한다. */
function assertMapMatchesTimeline(draft: TripDraft) {
  for (const day of groupByDay(draft)) {
    const markers = getDayMarkers(day);
    const timeline = day.entries.map(({ item, tripPlace }) => ({ id: tripPlace.id, seq: item.seq }));
    assert.deepEqual(
      markers.map((m) => ({ id: m.id, seq: m.label })),
      timeline,
      `${day.day_no}일차 마커가 타임라인 순서와 다르다`,
    );
    // 연결선은 마커 배열 순서로 잇는다. 번호가 1부터 빠짐없이 오름차순이어야 선이 방문 순서를 따른다.
    assert.deepEqual(
      markers.map((m) => m.label),
      markers.map((_, i) => i + 1),
    );
    const otherDayIds = new Set(
      draft.itinerary_items.filter((i) => i.day_no !== day.day_no).map((i) => i.trip_place_id),
    );
    assert.ok(markers.every((m) => !otherDayIds.has(m.id)), `${day.day_no}일차 지도에 다른 날 장소가 있다`);
  }
}

describe("날짜별 지도 마커와 연결선 순서", () => {
  it("해외 일정의 각 날짜 마커 번호·연결선 순서가 타임라인과 같다", () => {
    const draft = overseasDraft();
    assert.equal(getMapProvider({ lat: draft.trip.city_lat, lng: draft.trip.city_lng }), "google");
    assertMapMatchesTimeline(draft);
  });

  it("장소의 날짜를 바꾼 뒤(수정 결과)에도 두 날짜 모두 타임라인 순서를 따른다", () => {
    const draft = overseasDraft();
    const day1 = draft.itinerary_items.filter((i) => i.day_no === 1).sort((a, b) => a.seq - b.seq);
    assert.ok(day1.length >= 2, "샘플 1일차에 장소가 2곳 이상 있어야 한다");
    // 1일차 마지막 장소를 2일차 맨 앞으로 옮기고 두 날짜의 seq를 다시 매긴다.
    const moved = day1[day1.length - 1];
    moved.day_no = 2;
    moved.seq = 0;
    for (const dayNo of [1, 2]) {
      draft.itinerary_items
        .filter((i) => i.day_no === dayNo)
        .sort((a, b) => a.seq - b.seq)
        .forEach((item, index) => (item.seq = index + 1));
    }
    // 배열 순서가 seq 순서와 달라도 지도는 seq 순으로 그려야 한다.
    draft.itinerary_items.reverse();

    assertMapMatchesTimeline(draft);
    const day2 = groupByDay(draft).find((d) => d.day_no === 2)!;
    assert.equal(getDayMarkers(day2)[0].id, moved.trip_place_id);
    assert.equal(getDayMarkers(day2)[0].label, 1);
  });
});

describe("S4 담은 장소 지도 (해외)", () => {
  it("마커 번호와 순서가 담은 목록의 list_no와 같다", () => {
    const draft = overseasDraft();
    const markers = getListedMarkers(draft);
    const listed = getListedPlaces(draft);
    assert.deepEqual(
      markers.map((m) => ({ id: m.id, label: m.label })),
      listed.map(({ tripPlace }) => ({ id: tripPlace.id, label: tripPlace.list_no })),
    );
    assert.equal(getMapProvider({ lat: draft.trip.city_lat, lng: draft.trip.city_lng }), "google");
  });
});
