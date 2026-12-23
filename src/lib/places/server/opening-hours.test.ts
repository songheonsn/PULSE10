/** 관광공사 조회 서버 테스트 (F-05·F-14). 실제 API 대신 가짜 fetch를 쓴다. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getOpeningHours, readOpeningHoursRequest } from "./opening-hours-service";
import { SearchError } from "./providers";
import { fetchTourHoursText, resetTourGuard } from "./tour-api";

const realFetch = globalThis.fetch;
const env = { ...process.env };
let urls: URL[] = [];
const ID = "11111111-1111-4111-8111-111111111111";
const place = (name: string, id = ID) => ({ id, name, address: "부산 해운대구 우동", lat: 35.1587, lng: 129.1604 });
const body = (item: unknown, resultCode = "0000") => Response.json({ response: { header: { resultCode }, body: { items: item ? { item } : "" } } });

function mockFetch(handler: (url: URL) => Response) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    urls.push(url);
    return handler(url);
  }) as typeof fetch;
}
beforeEach(() => {
  urls = [];
  resetTourGuard();
  process.env.TOUR_API_KEY = "test+key/==";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
});

describe("관광공사 원문 조회", () => {
  it("좌표 주변에서 찾은 장소의 유형별 필드를 읽는다", async () => {
    mockFetch((url) =>
      url.pathname.endsWith("locationBasedList2")
        ? body([{ contentid: "7", contenttypeid: "39", title: "가야밀면", addr1: "", dist: "3.2" }])
        : body([{ opentimefood: "10:00~20:00", restdatefood: "연중무휴" }]),
    );
    assert.deepEqual(await fetchTourHoursText(place("가야밀면")), { time: "10:00~20:00", rest: "연중무휴" });
    assert.equal(urls[0].searchParams.get("serviceKey"), "test+key/==");
    assert.equal(urls[1].searchParams.get("contentId"), "7");
  });
  it("주변에 없으면 null이고 상세를 부르지 않는다", async () => {
    mockFetch(() => body(null));
    assert.equal(await fetchTourHoursText(place("없는 곳")), null);
    assert.equal(urls.length, 1);
  });
  it("장날과 운영 기간 필드도 읽는다", async () => {
    const reply = (type: string, detail: object) =>
      mockFetch((url) => (url.pathname.endsWith("locationBasedList2") ? body([{ contentid: "7", contenttypeid: type, title: "오일장", addr1: "", dist: "3" }]) : body([detail])));
    reply("38", { opentime: "", restdateshopping: "", fairday: "4일 / 9일" });
    assert.deepEqual(await fetchTourHoursText(place("오일장")), { time: "", rest: "", fair_days: "4일 / 9일" });
    reply("28", { usetimeleports: "10:00~18:00", restdateleports: "", openperiod: "12월~3월" });
    assert.deepEqual(await fetchTourHoursText(place("오일장")), { time: "10:00~18:00", rest: "", season: "12월~3월" });
  });
  it("하루 한도를 넘으면 다시 시도하지 않고, 그 뒤로는 부르지 않는다", async () => {
    for (const reply of [() => body(null, "22"), () => new Response("<cmmMsgHeader>LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR</cmmMsgHeader>"), () => new Response("API token quota exceeded", { status: 429 })]) {
      resetTourGuard();
      urls = [];
      mockFetch(reply);
      for (let i = 0; i < 3; i++) await assert.rejects(fetchTourHoursText(place("한도")), { code: "RATE_LIMITED" });
      assert.equal(urls.length, 1);
    }
  });
  it("계속 거절당하면 잠시 부르지 않는다", async () => {
    mockFetch(() => body(null, "23"));
    for (let i = 0; i < 6; i++) await assert.rejects(fetchTourHoursText(place("거절")), { code: "RATE_LIMITED" });
    assert.equal(urls.length, 8);
  });
  it("HTTP 200 오류 응답은 한 번 더 시도한 뒤 예외. 문구에 키가 없다", async () => {
    mockFetch(() => body(null, "23"));
    await assert.rejects(fetchTourHoursText(place("한도")), (error: unknown) => {
      assert.ok(error instanceof SearchError && error.code === "RATE_LIMITED");
      assert.ok(!`${error.message}${error.detail}`.includes("test+key"));
      return true;
    });
    assert.equal(urls.length, 2);
  });
  it("키가 없으면 부르지 않는다", async () => {
    delete process.env.TOUR_API_KEY;
    mockFetch(() => assert.fail("부르면 안 된다"));
    await assert.rejects(fetchTourHoursText(place("키 없음")), { code: "NOT_CONFIGURED" });
  });
});

describe("운영시간 서비스", () => {
  const dates = { start_date: "2027-01-04", end_date: "2027-01-05" };
  const other = "22222222-2222-4222-8222-222222222222";

  it("일부만 실패하면 나머지를 돌려주고, 원문은 기억한다", async () => {
    let loads = 0;
    const load = async (p: { name: string }) => {
      loads++;
      if (p.name === "실패") throw new SearchError("PROVIDER_ERROR", "x");
      return p.name === "정보 없음" ? null : { time: "10:00~18:00", rest: "매주 월요일" };
    };
    const input = { ...dates, places: [place("서비스 가"), place("실패", other)] };
    const expected = { [ID]: { mon: [], tue: [{ opens_at: "10:00", closes_at: "18:00" }] } };
    assert.deepEqual(await getOpeningHours(input, load), expected);
    assert.deepEqual(await getOpeningHours(input, load), expected);
    assert.equal(loads, 3); // 성공은 1번, 실패는 다시 시도
    assert.deepEqual(await getOpeningHours({ ...dates, places: [place("정보 없음")] }, load), { [ID]: null });
    await assert.rejects(getOpeningHours({ ...dates, places: [place("실패")] }, load), SearchError);
  });
  it("제한 시간이 지나면 끝난 것만 돌려준다", async () => {
    const load = (p: { name: string }) =>
      p.name === "느림" ? new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)) : Promise.resolve(null);
    assert.deepEqual(await getOpeningHours({ ...dates, places: [place("느림"), place("빠름", other)] }, load, 50), { [other]: null });
  });
  it("요청 형식 검사", () => {
    assert.ok(readOpeningHoursRequest({ ...dates, places: [place("가")] }));
    for (const bad of [
      null,
      { ...dates, places: "x" },
      { start_date: "2027-01-05", end_date: "2027-01-04", places: [] },
      { start_date: "2027-02-30", end_date: "2027-03-01", places: [] },
      { start_date: "2027-01-01", end_date: "2028-01-01", places: [] },
      { ...dates, places: [{ ...place("도쿄"), lat: 35.68, lng: 139.76 }] },
      { ...dates, places: Array.from({ length: 61 }, () => place("가")) },
    ]) {
      assert.equal(readOpeningHoursRequest(bad), null);
    }
  });
});
