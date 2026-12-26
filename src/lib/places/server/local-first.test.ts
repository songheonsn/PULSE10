/** 여행지 안의 장소를 먼저 보여 주는 순서 (F-02) */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localFirst } from "./local-first";

const doc = (place_name: string, address_name: string) => ({ place_name, address_name });
const order = (docs: ReturnType<typeof doc>[], query: string, city: string) =>
  localFirst(docs, query, city).map((d) => d.place_name);

describe("localFirst", () => {
  it("서울에서 '경복': 경기도의 경복대학교보다 서울 장소가 먼저 나오고, 묶음 안의 순서와 개수는 그대로다", () => {
    const docs = [
      doc("경복대학교 남양주캠퍼스", "경기 남양주시 진접읍"),
      doc("경복식당", "서울 노원구 공릉동"),
      doc("경복볼링장", "인천 남동구 간석동"),
      doc("경복고등학교", "서울 종로구 청운동"),
      doc("경복", "경기 용인시 처인구"),
    ];
    assert.deepEqual(order(docs, "경복", "서울"), [
      "경복식당",
      "경복고등학교",
      "경복대학교 남양주캠퍼스",
      "경복볼링장",
      "경복",
    ]);
  });

  it("첫 결과의 이름이 검색어와 똑같으면 다른 지역이어도 맨 앞에 둔다", () => {
    const docs = [doc("에버랜드", "경기 용인시 처인구"), doc("에버랜드 기념품점", "경기 용인시"), doc("에버랜드약국", "서울 중구")];
    assert.deepEqual(order(docs, "에버 랜드", "서울"), ["에버랜드", "에버랜드약국", "에버랜드 기념품점"]);
  });

  it("지역 이름의 표기가 달라도 알아본다", () => {
    const pair = (address: string) => [doc("밖", "경기 가평군"), doc("안", address)];
    assert.deepEqual(order(pair("서울 종로구"), "x", "서울특별시"), ["안", "밖"]);
    assert.deepEqual(order(pair("강원특별자치도 강릉시 안현동"), "x", "강릉"), ["안", "밖"]);
    assert.deepEqual(order(pair("제주특별자치도 서귀포시"), "x", "제주시"), ["안", "밖"]);
    assert.deepEqual(order(pair("경기 수원시 팔달구 매향동"), "x", "수원시 팔달구"), ["안", "밖"]);
  });

  it("비슷한 이름의 다른 지역은 같은 곳으로 보지 않고, 여행지 안의 장소가 없으면 순서를 바꾸지 않는다", () => {
    const docs = [doc("가", "인천 남동구"), doc("나", "인천 동구"), doc("다", "경기 광주시")];
    assert.deepEqual(order(docs, "x", "동구"), ["나", "가", "다"]);
    assert.deepEqual(order(docs, "x", "부산"), ["가", "나", "다"]);
    assert.deepEqual(order(docs, "x", ""), ["가", "나", "다"]);
    assert.deepEqual(order([], "x", "부산"), []);
  });
});
