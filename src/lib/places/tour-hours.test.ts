/** 관광공사 운영시간 변환·장소 연결·채우기 테스트 (F-02·F-05·F-14). 원문은 실제 응답에서 가져왔다. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import busan from "@docs/examples/busan-trip.json";
import type { OpeningHours, TripDraft } from "@/types";
import { fillOpeningHours } from "./fill-opening-hours";
import { hasOpeningHoursOn } from "./hours-notice";
import { isChuseok, isKoreanHoliday, isSeollal, shiftDate } from "./korean-holidays";
import { fromTourHours } from "./tour-hours";
import { matchTourPlace, type TourCandidate } from "./tour-match";

/** 2027-01-04(월)부터 7일. 공휴일이 없는 한 주 */
const week = (start = "2027-01-04") => Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
const parse = (time: string, rest = "연중무휴", dates = week()) => fromTourHours({ time, rest }, dates);
const show = (hours: OpeningHours | null, day: keyof OpeningHours) =>
  hours?.[day]?.map((r) => `${r.opens_at}-${r.closes_at}`).join("+") ?? null;

describe("공휴일", () => {
  it("설·추석과 대체공휴일", () => {
    assert.ok(isSeollal("2027-02-07") && isChuseok("2027-09-15") && isSeollal("2026-02-17") && isChuseok("2026-09-25"));
    const holidays = ["2027-01-01", "2027-02-06", "2027-02-08", "2027-02-09", "2027-05-13", "2027-08-16", "2026-05-01", "2026-07-17", "2027-05-01", "2027-05-03", "2027-07-19", "2027-10-04", "2027-10-11", "2027-12-27"];
    for (const date of holidays) assert.equal(isKoreanHoliday(date), true, date);
    for (const date of ["2025-05-01", "2025-07-17", "2027-01-04", "2027-02-10", "2027-06-07", "2027-08-17"]) assert.equal(isKoreanHoliday(date), false, date);
  });
});

describe("관광공사 이용시간 변환", () => {
  it("한 구간과 마지막 주문·입장마감", () => {
    assert.equal(show(parse("10:00~20:00 (마지막 주문 19:30)"), "mon"), "10:00-20:00");
    assert.equal(show(parse("- 11:30~22:00<br>- 마지막 주문 13:30 / 20:30"), "sun"), "11:30-22:00");
    assert.equal(show(parse("- 11:00~21:00 - 16:00~17:00 휴게시간 - 20:00 주문마감"), "mon"), "11:00-16:00+17:00-21:00");
    assert.equal(show(parse("09:00~21:00 (입장마감 20:00)<br>※ 자세한 사항은 홈페이지 참조"), "tue"), "09:00-21:00");
  });
  it("준비시간은 여는 시간에서 뺀다", () => {
    assert.equal(show(parse("- 09:00~18:00<br>- 준비시간 14:30~16:10<br>- 마지막 주문 17:50"), "mon"), "09:00-14:30+16:10-18:00");
    const split = parse("- 11:00~20:30<br>- 평일 준비시간 15:30~17:00<br>- 주말 준비시간 15:30~16:00");
    assert.equal(show(split, "mon"), "11:00-15:30+17:00-20:30");
    assert.equal(show(split, "sat"), "11:00-15:30+16:00-20:30");
  });
  it("평일·주말·요일별, 겹치면 좁은 규칙", () => {
    const hours = parse("[평일]<br>- 11:00~21:50<br>[토요일]<br>- 15:00~21:00", "매주 일요일");
    assert.deepEqual([show(hours, "fri"), show(hours, "sat"), hours?.sun], ["11:00-21:50", "15:00-21:00", []]);
    const overlap = parse("[월요일~일요일] 11:00~20:00<br>[토요일] 11:00~20:30");
    assert.deepEqual([show(overlap, "fri"), show(overlap, "sat")], ["11:00-20:00", "11:00-20:30"]);
  });
  it("여행 달에 맞는 계절 시간", () => {
    const text = "[하절기(3월~10월)]<br>- 09:30~18:00 (입장 마감 17:30)<br>[동절기(11월~2월)]<br>- 09:30~17:00 (입장 마감 16:30)";
    assert.equal(show(parse(text), "mon"), "09:30-17:00");
    assert.equal(show(parse(text, "연중무휴", week("2027-07-05")), "mon"), "09:30-18:00");
    // 달이 적히지 않은 계절은 경계 달이면 확정하지 않는다.
    const bare = "- 하절기 09:00~19:00<br>- 동절기 09:00~18:00";
    assert.equal(show(parse(bare), "mon"), "09:00-18:00");
    assert.equal(parse(bare, "연중무휴", week("2027-03-08")), null);
  });
  it("상시 개방과 자정을 넘는 영업", () => {
    assert.equal(show(parse("상시 개방"), "mon"), "00:00-24:00");
    assert.equal(show(parse("08:00~04:00 (마지막 주문 03:00)"), "wed"), "00:00-04:00+08:00-24:00");
  });
  it("뒤에 붙은 조건은 바로 앞 시간에 적용한다", () => {
    for (const text of ["10:00~19:00 (평일)<br>10:00~21:00 (주말)", "10:00~19:00 (평일) / 10:00~21:00 (주말)"]) {
      assert.deepEqual([show(parse(text), "mon"), show(parse(text), "sat")], ["10:00-19:00", "10:00-21:00"], text);
    }
    const season = "09:00~18:00 (하절기)<br>09:00~17:00 (동절기)";
    assert.equal(show(parse(season), "mon"), "09:00-17:00");
    assert.equal(show(parse(season, "연중무휴", week("2027-07-05")), "mon"), "09:00-18:00");
    const both = "평일 10:00~18:00 (3월~10월), 10:00~17:00 (11월~2월)";
    assert.equal(show(parse(both), "mon"), "10:00-17:00");
    assert.equal(parse(both)?.sat, undefined);
  });
  it("시간에 함께 적힌 휴무와 브레이크타임", () => {
    const closed = parse("10:00~18:00 (월요일 휴무)");
    assert.deepEqual([closed?.mon, show(closed, "tue")], [[], "10:00-18:00"]);
    for (const text of ["11:00~21:00 브레이크타임 15:00~17:00", "11:00~21:00 브레이크타임: 15:00~17:00", "11:00~21:00 (15:00~17:00 브레이크타임)"]) {
      assert.equal(show(parse(text), "mon"), "11:00-15:00+17:00-21:00", text);
    }
  });
  it("장날과 운영 기간이 아니면 휴무", () => {
    const fair = fromTourHours({ time: "08:00~18:00", rest: "", fair_days: "4일 / 9일 / 14일" }, week());
    assert.deepEqual([show(fair, "mon"), fair?.tue, show(fair, "sat")], ["08:00-18:00", [], "08:00-18:00"]);
    const season = (text: string, start?: string) => fromTourHours({ time: "10:00~18:00", rest: "연중무휴", season: text }, week(start));
    assert.deepEqual([show(season("12월~3월"), "mon"), season("12월~3월", "2027-07-05")?.mon], ["10:00-18:00", []]);
    assert.deepEqual([season("7.12~8.25")?.mon, show(season("7.12~8.25", "2027-07-12"), "mon")], [[], "10:00-18:00"]);
    assert.equal(season("봄,여름,가을"), null);
    assert.equal(show(fromTourHours({ time: "10:00~18:00", rest: "", fair_days: "월-토요일" }, week()), "mon"), "10:00-18:00");
  });
  it("시설·점포마다 다르거나 모르는 표현이면 정보 없음", () => {
    for (const time of [
      "점포별로 상이함",
      "10:00~18:00 / 매장 별로 상이함",
      "[공원]<br>상시 개방<br>[물놀이장]<br>10:00~17:00",
      "- 식당 11:00~21:00<br>- 정육점 09:30~21:00",
      "이른새벽~18:00",
      "11:30~21:00<br>15:00~17:30<br>마지막 주문 20:30",
      "10:00~18:00 평일",
      "10:00~18:00 (일몰 시까지)",
      "11:00~21:00 (준비시간 15:30~16:30)<br>※ 주말에는 준비시간 없이 운영",
      "09:00~18:00※ 강좌마다 상이하므로 홈페이지 참조",
      "상시 개방<br>※ 직거래장터 13:00~18:00",
      "",
    ]) {
      assert.equal(parse(time), null, time);
    }
    assert.equal(parse("10:00~18:00", "[쇼핑몰] 매주 월요일<br>[식당가] 연중무휴"), null);
  });
});

describe("관광공사 쉬는날 변환", () => {
  it("매주·매월 몇째·격주", () => {
    assert.deepEqual(parse("10:00~18:00", "매주 월요일~화요일")?.tue, []);
    const nth = parse("10:00~18:00", "매월 둘째 주, 넷째 주 화요일", week("2027-01-11"));
    assert.deepEqual([nth?.tue, show(nth, "wed")], [[], "10:00-18:00"]);
    assert.equal(show(parse("10:00~18:00", "매월 둘째 주, 넷째 주 화요일"), "tue"), "10:00-18:00");
    assert.equal(parse("10:00~18:00", "격주 월요일")?.mon, undefined);
    // 국립경주박물관. 매주 월요일 휴무로 읽으면 안 된다.
    const museum = "3월, 11월 2번째 월요일 (단, 정원 및 옥외전시장 등은 정상 운영) / 1월 1일 / 설날·추석";
    assert.equal(show(parse("10:00~18:00", museum, week("2027-01-11")), "mon"), "10:00-18:00");
    assert.deepEqual(parse("10:00~18:00", museum, week("2027-03-08"))?.mon, []);
  });
  it("휴무일을 좁히는 말을 읽지 못하면 휴무로 단정하지 않는다", () => {
    for (const rest of ["동절기 매주 월요일", "매주 월요일 (7~8월 제외)", "방학 중 매주 월요일", "매월 홀수 주 월요일", "매월 둘째 주 화요일, 수요일",
      "월 2회 휴무", "명절, 월 1회", "홈페이지 참조", "연중무휴 (단, 매주 월요일 민속관 등 일부시설 휴관)", "매주 월요일 / 기관이 정한 날", "법정공휴일 다음날", "설날 / 1월 29일~30일"]) {
      assert.equal(parse("10:00~18:00", rest), null, rest);
    }
  });
  it("줄여 쓴 요일", () => {
    for (const rest of ["매주 월·화요일", "매주 월, 화 휴무", "월·화요일 휴무", "매주 월~화요일"]) {
      const hours = parse("10:00~18:00", rest);
      assert.deepEqual([hours?.mon, hours?.tue, show(hours, "wed")], [[], [], "10:00-18:00"], rest);
    }
    assert.deepEqual(parse("10:00~18:00", "매주 월")?.mon, []);
    assert.equal(show(parse("10:00~18:00", "1월, 2월 첫째 월요일", week("2027-03-01")), "tue"), "10:00-18:00");
  });
  it("'시설'은 설날이 아니다. 명절만 적으면 앞뒤 날은 확정하지 않는다", () => {
    assert.equal(parse("10:00~18:00", "시설 점검 시 휴관", week("2027-02-04")), null);
    const hours = parse("10:00~18:00", "명절", week("2027-02-04"));
    assert.deepEqual([show(hours, "fri"), hours?.sat, hours?.sun, hours?.mon, show(hours, "tue")], ["10:00-18:00", undefined, [], undefined, "10:00-18:00"]);
  });
  it("1월 1일·설 연휴", () => {
    const newYear = parse("10:00~18:00", "매주 월요일 / 1월 1일 / 설·추석 당일", week("2026-12-28"));
    assert.deepEqual([newYear?.mon, newYear?.fri, show(newYear, "thu")], [[], [], "10:00-18:00"]);
    const seollal = parse("10:00~18:00", "설·추석 연휴", week("2027-02-04"));
    assert.deepEqual([show(seollal, "fri"), seollal?.sat, seollal?.sun, seollal?.mon, show(seollal, "tue")], ["10:00-18:00", [], [], [], "10:00-18:00"]);
  });
  it("공휴일과 겹치면 옮기는 휴무는 그날과 다음 날을 확정하지 않는다", () => {
    const hours = parse("10:00~18:00", "매주 월요일 (단, 월요일이 공휴일인 경우 그 다음날 휴관)", week("2027-03-01"));
    assert.deepEqual([hours?.mon, hours?.tue, show(hours, "wed")], [undefined, undefined, "10:00-18:00"]);
    // 괄호가 없어도 같다. 휴무 요일이 아닌 평일 공휴일은 휴무가 아니다.
    for (const rest of ["매주 월요일 / 월요일이 공휴일인 경우 다음날 휴관", "매주 월요일, 월요일이 공휴일이면 다음 평일 휴관", "매주 월요일※ 단, 정기휴일이 공휴일과 겹칠 경우 개방하며 다음날 휴관"]) {
      const moved = parse("10:00~18:00", rest, week("2027-05-10")); // 5/13(목) 부처님오신날
      assert.deepEqual([moved?.mon, show(moved, "thu"), show(moved, "fri")], [[], "10:00-18:00", "10:00-18:00"], rest);
    }
    // 설 연휴(토~화 대체공휴일)와 겹친 월요일 휴무는 연휴가 끝난 수요일로 옮길 수 있다. 1월 1일 휴무는 옮기지 않는다.
    const long = parse("10:00~18:00", "매주 월요일 (공휴일인 경우 다음의 첫번째 평일) / 1월 1일", week("2027-02-08"));
    assert.deepEqual([long?.mon, long?.wed, show(long, "thu")], [undefined, undefined, "10:00-18:00"]);
    assert.deepEqual(parse("10:00~18:00", "매주 월요일 (공휴일인 경우 다음날) / 1월 1일", week("2026-12-28"))?.fri, []);
  });
  it("시간은 몰라도 휴무일은 안다. 여행에 없는 요일은 생략", () => {
    assert.deepEqual(parse("시설별로 상이함", "매주 월요일"), { mon: [] });
    assert.deepEqual(Object.keys(parse("10:00~18:00", "연중무휴", ["2027-01-08", "2027-01-09"])!), ["fri", "sat"]);
  });
  it("같은 요일의 시간이 날짜마다 다르면 그 요일은 정보 없음", () => {
    const hours = parse("10:00~18:00", "매월 첫째 월요일", [...week("2027-01-04"), ...week("2027-01-11")]);
    assert.deepEqual([hours?.mon, show(hours, "tue")], [undefined, "10:00-18:00"]);
  });
});

describe("카카오 장소와 관광공사 장소 연결", () => {
  const candidate = (title: string, distanceM: number, contentTypeId = "39", address = ""): TourCandidate => ({
    contentId: title, contentTypeId, title, address, distanceM,
  });
  const match = (name: string, address: string, ...list: TourCandidate[]) => matchTourPlace({ name, address }, list)?.title ?? null;

  it("띄어쓰기·지역·지점 이름만 다른 같은 장소", () => {
    assert.equal(match("해운대가야밀면", "", candidate("해운대 가야밀면", 3)), "해운대 가야밀면");
    assert.equal(match("송도해수욕장", "부산 서구 암남동", candidate("부산 송도해수욕장", 230, "12")), "부산 송도해수욕장");
    assert.equal(match("아덴 보문호수점", "경북 경주시 신평동", candidate("아덴", 24)), "아덴");
    assert.equal(match("야생화일기", "제주특별자치도 제주시", candidate("카페 야생화일기", 0)), "카페 야생화일기");
  });
  it("이름 일부만 겹치는 다른 장소는 잇지 않는다", () => {
    assert.equal(match("모모스커피 마린시티점", "부산 해운대구 우동", candidate("마린시티", 40, "12")), null);
    assert.equal(match("명동교자 분점", "서울 중구 명동2가", candidate("명동", 40, "12")), null);
    assert.equal(match("N서울타워", "서울 용산구 용산동2가", candidate("한쿡 N서울타워", 40)), null);
    assert.equal(match("산방산", "제주특별자치도 서귀포시 안덕면", candidate("산방산유채꽃밭", 90, "12")), null);
    assert.equal(match("결", "서울 종로구", candidate("민영환 자결터", 30, "12")), null);
  });
  it("멀거나 숙박·행사면 잇지 않고, 이름이 같은 곳을 먼저 고른다", () => {
    assert.equal(match("비자림", "", candidate("비자림", 520, "12")), null);
    assert.equal(match("한옥", "", candidate("한옥", 5, "32")), null);
    assert.equal(match("황남빵", "경북 경주시", candidate("황남빵 본점", 2), candidate("황남빵", 30)), "황남빵");
  });
});

describe("초안에 운영시간 채우기", () => {
  const draft = busan.before_generation as unknown as TripDraft;
  const first = draft.places[0];

  it("조회한 장소만 바꾸고 원래 초안은 그대로 둔다", async () => {
    const before = structuredClone(draft);
    const hours = { fri: [{ opens_at: "12:00", closes_at: "13:00" }] };
    const filled = await fillOpeningHours(draft, async (body) => {
      assert.equal(body.start_date, draft.trip.start_date);
      assert.equal(body.places.length, draft.places.length);
      return { ok: true, hours: { [first.id]: hours } };
    });
    assert.deepEqual(filled.places[0].opening_hours, hours);
    assert.deepEqual(filled.places.slice(1), before.places.slice(1));
    assert.deepEqual(draft, before);
  });
  it("실패하면 원래 초안으로 계산을 계속한다", async () => {
    assert.equal(await fillOpeningHours(draft, async () => ({ ok: false, code: "NOT_CONFIGURED", message: "" })), draft);
    assert.equal(await fillOpeningHours(draft, async () => { throw new Error("network"); }), draft);
  });
  it("해외 장소는 조회하지 않는다", async () => {
    const overseas = { ...draft, places: draft.places.map((p) => ({ ...p, lat: 35.68, lng: 139.76 })) };
    assert.equal(await fillOpeningHours(overseas, async () => assert.fail("부르면 안 된다")), overseas);
  });
  it("안내는 방문 요일의 정보가 없을 때만", () => {
    const place = { opening_hours: { mon: [] } };
    assert.equal(hasOpeningHoursOn(place, "2027-01-04"), true);
    assert.equal(hasOpeningHoursOn(place, "2027-01-05"), false);
    assert.equal(hasOpeningHoursOn({ opening_hours: null }, "2027-01-04"), false);
  });
});
