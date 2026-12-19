/**
 * 장소·여행지 검색 변환 로직 테스트 (F-01·F-02). `npm test`
 * 외부 API를 부르지 않는다. 실제 응답 형태(2026-12 확인)를 줄인 값으로 변환 결과를 확인한다.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromGoogleOpeningHours } from "./opening-hours";
import { isInSouthKorea, searchBoundsAround, selectPlaceProvider } from "./region";
import {
  fromGoogleCityDetails,
  fromGooglePlace,
  fromGoogleSuggestion,
  fromKakaoPlace,
  fromKakaoRegion,
  stablePlaceUuid,
  uniqueByProviderId,
} from "./server/normalize";

const FETCHED_AT = "2026-12-19T09:00:00Z";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("제공자 선택 (여행지 좌표)", () => {
  const domestic: Array<[string, number, number]> = [
    ["부산", 35.1796, 129.0756],
    ["서울", 37.5665, 126.978],
    ["제주 성산", 33.4581, 126.9426],
    ["마라도", 33.1176, 126.2669],
    ["강릉", 37.7519, 128.8761],
    ["속초", 38.207, 128.5918],
    ["울릉도", 37.4844, 130.9057],
    ["독도", 37.2426, 131.8669],
    ["백령도", 37.9696, 124.7158],
    ["연평도", 37.6627, 125.6968],
    ["파주 임진각", 37.889, 126.74],
    ["철원", 38.146, 127.313],
  ];
  for (const [name, lat, lng] of domestic) {
    it(`${name} → 카카오`, () => assert.equal(selectPlaceProvider({ lat, lng }), "kakao"));
  }

  const overseas: Array<[string, number, number]> = [
    ["도쿄", 35.6764, 139.65],
    ["후쿠오카", 33.5902, 130.4017],
    ["쓰시마", 34.4, 129.3],
    ["평양", 39.0392, 125.7625],
    ["개성", 37.97, 126.55],
    ["상하이", 31.2304, 121.4737],
    ["파리", 48.8575, 2.3514],
    ["뉴욕", 40.7128, -74.006],
  ];
  for (const [name, lat, lng] of overseas) {
    it(`${name} → Google`, () => assert.equal(selectPlaceProvider({ lat, lng }), "google"));
  }

  it("좌표가 숫자가 아니면 국내로 보지 않는다", () => {
    assert.equal(isInSouthKorea({ lat: Number.NaN, lng: 129 }), false);
  });
});

describe("검색 범위", () => {
  it("중심을 감싸고 남북 약 90km", () => {
    const b = searchBoundsAround({ lat: 33.4997, lng: 126.5312 });
    assert.ok(b.low.lat < 33.4997 && 33.4997 < b.high.lat);
    assert.ok(b.low.lng < 126.5312 && 126.5312 < b.high.lng);
    assert.ok(Math.abs((b.high.lat - b.low.lat) * 111.32 - 90) < 1);
    // 제주 섬 양 끝(성산, 협재·모슬포)을 덮는다.
    assert.ok(b.high.lng > 126.95 && b.low.lng < 126.24);
  });
  it("좌표 범위를 넘지 않는다", () => {
    const b = searchBoundsAround({ lat: 89.9, lng: 179.9 });
    assert.ok(b.high.lat <= 90 && b.high.lng <= 180);
  });
});

describe("Google 운영시간 변환", () => {
  it("필드가 없으면 null (정보 없음, 임의 생성하지 않음)", () => {
    assert.equal(fromGoogleOpeningHours(undefined), null);
    assert.equal(fromGoogleOpeningHours({}), null);
  });

  it("요일 번호 0=일요일, 기간이 없는 요일은 휴무 []", () => {
    const hours = fromGoogleOpeningHours({
      periods: [
        { open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 18, minute: 30 } },
        { open: { day: 0, hour: 10, minute: 0 }, close: { day: 0, hour: 16, minute: 0 } },
      ],
    });
    assert.deepEqual(hours, {
      sun: [{ opens_at: "10:00", closes_at: "16:00" }],
      mon: [{ opens_at: "09:00", closes_at: "18:30" }],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
    });
  });

  it("자정을 넘는 범위는 자정에서 나눈다 (토→일은 주를 넘김)", () => {
    const hours = fromGoogleOpeningHours({
      periods: [
        { open: { day: 5, hour: 18, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } },
        { open: { day: 6, hour: 20, minute: 0 }, close: { day: 0, hour: 1, minute: 0 } },
      ],
    });
    assert.deepEqual(hours?.fri, [{ opens_at: "18:00", closes_at: "24:00" }]);
    assert.deepEqual(hours?.sat, [
      { opens_at: "00:00", closes_at: "02:00" },
      { opens_at: "20:00", closes_at: "24:00" },
    ]);
    assert.deepEqual(hours?.sun, [{ opens_at: "00:00", closes_at: "01:00" }]);
  });

  it("다음 날 00:00에 닫으면 그날 24:00까지 (에펠탑 형태)", () => {
    const hours = fromGoogleOpeningHours({
      periods: [{ open: { day: 2, hour: 9, minute: 0 }, close: { day: 3, hour: 0, minute: 0 } }],
    });
    assert.deepEqual(hours?.tue, [{ opens_at: "09:00", closes_at: "24:00" }]);
    assert.deepEqual(hours?.wed, []);
  });

  it("점심 휴식처럼 하루 두 범위를 유지한다", () => {
    const hours = fromGoogleOpeningHours({
      periods: [
        { open: { day: 3, hour: 14, minute: 0 }, close: { day: 3, hour: 20, minute: 0 } },
        { open: { day: 3, hour: 9, minute: 0 }, close: { day: 3, hour: 12, minute: 0 } },
      ],
    });
    assert.deepEqual(hours?.wed, [
      { opens_at: "09:00", closes_at: "12:00" },
      { opens_at: "14:00", closes_at: "20:00" },
    ]);
  });

  it("항상 여는 장소(close 없음)는 매일 00:00~24:00", () => {
    const hours = fromGoogleOpeningHours({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] });
    assert.ok(hours);
    for (const ranges of Object.values(hours)) assert.deepEqual(ranges, [{ opens_at: "00:00", closes_at: "24:00" }]);
    assert.equal(Object.keys(hours).length, 7);
  });

  it("해석할 수 없는 기간이 있으면 null", () => {
    assert.equal(fromGoogleOpeningHours({ periods: [{ open: { day: 2, hour: 9 } }, { open: { day: 3, hour: 9 } }] }), null);
    assert.equal(fromGoogleOpeningHours({ periods: [{ open: { day: 9, hour: 9 }, close: { day: 9, hour: 10 } }] }), null);
  });
});

describe("카카오 응답 변환", () => {
  const haeundae = {
    id: "7913306",
    place_name: "해운대해수욕장",
    category_name: "여행 > 관광,명소 > 해수욕장,해변",
    category_group_name: "관광명소",
    address_name: "부산 해운대구 우동",
    road_address_name: "",
    x: "129.159854668484",
    y: "35.1585232170784",
  };

  it("공통 Place 형태: 이름·주소·좌표·분류·식별자, 운영시간 null", () => {
    const place = fromKakaoPlace(haeundae, FETCHED_AT);
    assert.ok(place);
    assert.match(place.id, UUID_PATTERN);
    assert.equal(place.provider_place_id, "7913306");
    assert.equal(place.name, "해운대해수욕장");
    assert.equal(place.category, "해수욕장,해변");
    assert.equal(place.address, "부산 해운대구 우동"); // 도로명이 없으면 지번
    assert.equal(place.lat, 35.1585232170784);
    assert.equal(place.lng, 129.159854668484);
    assert.equal(place.opening_hours, null);
    assert.equal(place.fetched_at, FETCHED_AT);
  });

  it("도로명 주소가 있으면 도로명을 쓴다", () => {
    const place = fromKakaoPlace({ ...haeundae, road_address_name: "부산 해운대구 달맞이길62번길 13" }, FETCHED_AT);
    assert.equal(place?.address, "부산 해운대구 달맞이길62번길 13");
  });

  it("같은 장소는 언제 검색해도 같은 id (중복 담기 방지)", () => {
    assert.equal(fromKakaoPlace(haeundae, FETCHED_AT)?.id, fromKakaoPlace(haeundae, "2027-01-01T00:00:00Z")?.id);
    assert.notEqual(stablePlaceUuid("kakao", "1"), stablePlaceUuid("google", "1"));
  });

  it("식별자·좌표가 없으면 버린다", () => {
    assert.equal(fromKakaoPlace({ ...haeundae, id: "" }, FETCHED_AT), null);
    assert.equal(fromKakaoPlace({ ...haeundae, x: "abc" }, FETCHED_AT), null);
  });

  it("지명(REGION)만 여행지 후보로 바꾼다", () => {
    const item = fromKakaoRegion({
      address_name: "강원특별자치도 강릉시",
      address_type: "REGION",
      x: "128.875906235799",
      y: "37.7521116823526",
      address: { region_1depth_name: "강원특별자치도", region_2depth_name: "강릉시", region_3depth_name: "" },
    });
    assert.deepEqual(item, {
      source: "kakao",
      id: "kakao-region:강원특별자치도 강릉시",
      name: "강릉시",
      description: "대한민국 강원특별자치도 강릉시",
      city: { name: "강릉시", lat: 37.7521116823526, lng: 128.875906235799 },
    });
    assert.equal(fromKakaoRegion({ address_name: "부산 해운대구 우동 1", address_type: "REGION_ADDR", x: "1", y: "1" }), null);
  });
});

describe("Google 응답 변환", () => {
  it("공통 Place 형태와 운영시간", () => {
    const place = fromGooglePlace(
      {
        id: "ChIJLU7jZClu5kcR4PcOOO6p3I0",
        displayName: { text: "에펠탑" },
        formattedAddress: "Av. Gustave Eiffel, 75007 Paris, 프랑스",
        location: { latitude: 48.8583701, longitude: 2.2944813 },
        primaryTypeDisplayName: { text: "역사적 명소" },
        regularOpeningHours: {
          periods: [{ open: { day: 0, hour: 9, minute: 0 }, close: { day: 1, hour: 0, minute: 0 } }],
        },
      },
      FETCHED_AT,
    );
    assert.ok(place);
    assert.match(place.id, UUID_PATTERN);
    assert.equal(place.provider_place_id, "ChIJLU7jZClu5kcR4PcOOO6p3I0");
    assert.equal(place.category, "역사적 명소");
    assert.deepEqual(place.opening_hours?.sun, [{ opens_at: "09:00", closes_at: "24:00" }]);
    assert.deepEqual(place.opening_hours?.mon, []);
  });

  it("운영시간 필드가 없으면 null (센소지 형태)", () => {
    const place = fromGooglePlace(
      { id: "x", displayName: { text: "센소지" }, location: { latitude: 35.71, longitude: 139.79 } },
      FETCHED_AT,
    );
    assert.equal(place?.opening_hours, null);
    assert.equal(place?.category, "장소");
  });

  it("자동완성·상세 → 여행지", () => {
    assert.deepEqual(
      fromGoogleSuggestion({
        placePrediction: {
          placeId: "ChIJD7fiBh9u5kcRYJSMaMOCCwQ",
          text: { text: "프랑스 파리" },
          structuredFormat: { mainText: { text: "파리" }, secondaryText: { text: "프랑스" } },
        },
      }),
      { source: "google", id: "ChIJD7fiBh9u5kcRYJSMaMOCCwQ", name: "파리", description: "프랑스", city: null },
    );
    assert.deepEqual(
      fromGoogleCityDetails({ displayName: { text: "파리" }, location: { latitude: 48.8575, longitude: 2.3514 } }),
      { name: "파리", lat: 48.8575, lng: 2.3514 },
    );
    assert.equal(fromGoogleCityDetails({ displayName: { text: "파리" } }), null);
  });

  it("같은 장소가 여러 번 오면 하나만 남긴다", () => {
    const a = fromGooglePlace({ id: "a", displayName: { text: "A" }, location: { latitude: 1, longitude: 1 } }, FETCHED_AT)!;
    assert.equal(uniqueByProviderId([a, { ...a }]).length, 1);
  });
});
