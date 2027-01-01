/** F-02 사진으로 장소 찾기 모의 테스트. 실제 Claude·지도 API를 부르지 않는다. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { PlaceCountAiError, type MessagesClient } from "@/lib/place-count/claude";
import { DailyBudget, RateLimiter } from "@/lib/place-count/guard";
import { createTripDraft } from "@/lib/trip-draft";
import { addPlaces } from "@/lib/trip-places";
import type { Place } from "@/types";
import { handlePlacePhotoRequest, type PlacePhotoDeps } from "./handler";
import { findSamePlace, isOtherRegion } from "./match";
import { parsePhotoPlaces, readPhotoWithClaude } from "./read-photo";
import { summarizePhotos, type PhotoMatch, type PhotoOutcome } from "./summary";
import { MAX_PHOTO_BYTES, MAX_PHOTO_PLACES, type PlacePhotoResponse } from "./types";

const place = (name: string, address: string): Place => ({
  id: `id-${name}-${address}`,
  provider_place_id: `p-${name}-${address}`,
  name,
  category: "장소",
  address,
  lat: 35.1,
  lng: 129.1,
  opening_hours: null,
  fetched_at: "2027-01-01T00:00:00Z",
});

describe("findSamePlace: 바로 담아도 되는 한 곳만 고른다", () => {
  const temple = place("해동용궁사", "부산 기장군 기장읍 용궁길 86");

  test("이름과 도로명 주소가 같으면 시·도 표기가 달라도 같은 곳", () => {
    assert.equal(findSamePlace({ name: "해동 용궁사", address: "부산광역시 기장군 기장읍 용궁길 86" }, [place("용궁사", "부산 중구 대청로 1"), temple]), temple);
  });
  test("주소를 읽지 못했으면 이름이 같은 결과가 하나일 때만", () => {
    const other = place("해동용궁사", "부산 중구 대청로 1");
    assert.equal(findSamePlace({ name: "해동용궁사", address: null }, [temple]), temple);
    assert.equal(findSamePlace({ name: "해동용궁사", address: null }, [temple, other]), null);
  });
  test("이름이 같아도 주소가 다르면 고르지 않는다", () => {
    assert.equal(findSamePlace({ name: "해동용궁사", address: "부산 기장군 기장읍 용궁길 90" }, [temple]), null);
    assert.equal(findSamePlace({ name: "해동용궁사", address: "부산 수영구 광안동 192-20" }, [temple]), null);
  });
  test("사진에 주소가 있는데 결과 주소와 견줄 수 없으면 이름이 같아도 고르지 않는다", () => {
    const cases = [
      ["Blue Bottle Coffee", "1-4-8 Shinjuku, Shinjuku City, Tokyo", "3-13-14 Minamiaoyama, Minato City, Tokyo 107-0062, Japan"],
      ["一蘭", "東京都渋谷区神南1-22-7", "東京都中央区銀座７丁目"],
      ["모모스커피", "부산 영도구 봉래나루로", "부산 영도구 대교동 123"],
      ["모모스커피", "부산 금정구 오시게로 20", "부산 금정구 장전동 419-1"],
      ["모모스커피", "부산 해운대구 우동 1", "부산 금정구 오시게로 20"],
    ];
    for (const [name, read, found] of cases) assert.equal(findSamePlace({ name, address: read }, [place(name, found)]), null, read);
  });
  test("지번 주소는 동과 번지가 모두 같아야 같은 곳", () => {
    const cafe = place("모모스커피", "부산 금정구 장전동 419-1");
    assert.equal(findSamePlace({ name: "모모스커피", address: "부산광역시 금정구 장전동 419-1 1층" }, [cafe]), cafe);
    assert.equal(findSamePlace({ name: "모모스커피", address: "부산 금정구 장전동 419-10" }, [cafe]), null);
    assert.equal(findSamePlace({ name: "모모스커피", address: "부산 금정구 장전동" }, [cafe]), null);
  });
  test("이름이 일부만 같으면 주소까지 같아야 한다", () => {
    const cafe = place("모모스커피 본점", "부산 금정구 오시게로 20");
    assert.equal(findSamePlace({ name: "모모스커피", address: "부산 금정구 오시게로 20 1층" }, [cafe]), cafe);
    assert.equal(findSamePlace({ name: "모모스커피", address: null }, [cafe]), null);
    assert.equal(findSamePlace({ name: "모모스커피", address: "부산 금정구 부곡동 1" }, [cafe]), null);
  });
  test("주소가 같으면 지점 이름에 지역이 붙어도 같은 곳으로 본다", () => {
    const cafe = place("모모스커피 부산본점", "부산 금정구 오시게로 20");
    assert.equal(findSamePlace({ name: "모모스커피 본점", address: "부산광역시 금정구 오시게로 20 모모스커..." }, [cafe]), cafe);
    assert.equal(findSamePlace({ name: "다른카페 본점", address: "부산 금정구 오시게로 20" }, [cafe]), null);
  });
  test("같은 이름의 구라도 시·도가 다르면 다른 곳", () => {
    const busan = place("국제식당", "부산 중구 신창동4가 56-4");
    assert.equal(findSamePlace({ name: "국제식당", address: "서울특별시 중구 명동2가 1" }, [busan]), null);
    assert.equal(findSamePlace({ name: "국제식당", address: "부산광역시 중구 신창동4가 56-4" }, [busan]), busan);
    assert.equal(isOtherRegion("경상남도 창원시 성산구 1", "경남 창원시 성산구 2"), false);
    assert.equal(isOtherRegion("서울 종로구 사직로 161", "울산 남구 산업로 595"), true);
    assert.equal(isOtherRegion(null, "울산 남구 산업로 595"), false);
  });
  test("결과가 없거나 이름이 기호뿐이면 null", () => {
    assert.equal(findSamePlace({ name: "해동용궁사", address: null }, []), null);
    assert.equal(findSamePlace({ name: "★", address: null }, [temple]), null);
  });
});

describe("summarizePhotos: 사진 여러 장의 결과를 한 번에 정리한다", () => {
  const [a, b, c] = ["가", "나", "다"].map((name) => place(name, `부산 중구 ${name}로 1`));
  const sure = (found: Place): PhotoMatch => ({ read: { name: found.name, address: null }, same: found, candidates: [found], source: null });
  const unsure = (name: string): PhotoMatch => ({ read: { name, address: null }, same: null, candidates: [c], source: null });
  const photo = (...matches: PhotoMatch[]): PhotoOutcome => ({ ok: true, matches });
  const nothing = () => false;

  test("확실한 한 곳씩은 사진 순서대로 담고, 같은 장소는 한 번만 담는다", () => {
    const summary = summarizePhotos([photo(sure(b)), photo(sure(a)), photo(sure(b))], nothing, true);
    assert.deepEqual(summary.toAdd, [b, a]);
    assert.deepEqual([summary.matches, summary.already, summary.failures], [[], [], []]);
  });
  test("이미 담긴 장소는 다시 담지 않는다", () => {
    const summary = summarizePhotos([photo(sure(a)), photo(sure(b))], (found) => found === a, true);
    assert.deepEqual([summary.toAdd, summary.already], [[b], [a]]);
  });
  test("목록 사진과 애매한 사진은 고르게 하고, 겹치거나 이미 담는 장소는 뺀다", () => {
    const summary = summarizePhotos([photo(sure(a), sure(b)), photo(sure(a)), photo(unsure("라")), photo(unsure("라"))], nothing, true);
    assert.deepEqual(summary.toAdd, [a]);
    assert.deepEqual(summary.matches.map(({ read }) => read.name), ["나", "라"]);
  });
  test("실패한 사진은 같은 이유끼리 묶고 나머지 사진은 그대로 담는다", () => {
    const failed: PhotoOutcome = { ok: false, message: "몰렸어요" };
    const summary = summarizePhotos([failed, photo(sure(a)), photo(), failed], nothing, true);
    assert.deepEqual(summary.toAdd, [a]);
    assert.deepEqual(summary.failures, [{ photos: [1, 4], message: "몰렸어요" }, { photos: [3], message: null }]);
  });
  test("목록을 바꿀 수 없을 때는 담지 않고 고를 수 있게 남긴다", () => {
    const summary = summarizePhotos([photo(sure(a))], nothing, false);
    assert.deepEqual([summary.toAdd, summary.matches.length], [[], 1]);
  });
});

test("addPlaces: 여러 곳을 순서대로 모두 담고, 새 장소가 없으면 같은 초안을 돌려준다", () => {
  const created = createTripDraft(
    { city: { name: "부산", lat: 35.18, lng: 129.07 }, start_date: "2027-01-22", end_date: "2027-01-24", party_size: 2 },
    { userId: "00000000-0000-4000-8000-000000000001" },
  );
  assert.ok(created.ok);
  const places = ["가", "나", "가"].map((name) => place(name, `부산 중구 ${name}로 1`));
  const next = addPlaces(created.draft, places);
  assert.deepEqual(next.trip_places.map((row) => [row.list_no, row.place_id]), [[1, places[0].id], [2, places[1].id]]);
  assert.equal(addPlaces(next, places), next);
});

describe("parsePhotoPlaces", () => {
  test("공백을 정리하고 이름 없는 항목과 겹친 항목을 뺀다", () => {
    const row = { name: " 국제  시장 ", address: " " };
    assert.deepEqual(parsePhotoPlaces(JSON.stringify({ places: [row, row, { name: "", address: "부산" }, null] })), [
      { name: "국제 시장", address: null },
    ]);
  });
  test(`최대 ${MAX_PHOTO_PLACES}곳, 형식이 다르면 null`, () => {
    const places = Array.from({ length: 9 }, (_, i) => ({ name: `장소${i}`, address: null }));
    assert.equal(parsePhotoPlaces(JSON.stringify({ places }))?.length, MAX_PHOTO_PLACES);
    assert.equal(parsePhotoPlaces("{"), null);
    assert.equal(parsePhotoPlaces("null"), null);
    assert.equal(parsePhotoPlaces('{"places":"x"}'), null);
  });
});

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function fakeClient(reply: { text?: string; stop_reason?: string } | Error) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const create = async (body: Anthropic.MessageCreateParamsNonStreaming) => {
    calls.push(body);
    if (reply instanceof Error) throw reply;
    return { stop_reason: reply.stop_reason ?? "end_turn", content: [{ type: "text", text: reply.text ?? "" }], usage: { input_tokens: 1, output_tokens: 1 } };
  };
  return { client: { messages: { create } } as unknown as MessagesClient, calls };
}

describe("readPhotoWithClaude", () => {
  test("사진을 base64 JPEG로 보내고 읽은 장소를 돌려준다", async () => {
    const { client, calls } = fakeClient({ text: '{"places":[{"name":"해동용궁사","address":null}]}' });
    assert.deepEqual((await readPhotoWithClaude(client, "claude-haiku-5-5", JPEG)).places, [{ name: "해동용궁사", address: null }]);
    const [image] = calls[0].messages[0].content as Anthropic.ImageBlockParam[];
    assert.deepEqual(image.source, { type: "base64", media_type: "image/jpeg", data: Buffer.from(JPEG).toString("base64") });
  });
  test("거절·중단·형식 오류·연결 실패를 구분한 오류로 던진다", async () => {
    const codeOf = async (reply: Parameters<typeof fakeClient>[0]) =>
      readPhotoWithClaude(fakeClient(reply).client, "m", JPEG).then(
        () => "ok",
        (error: unknown) => (error instanceof PlaceCountAiError ? error.code : "other"),
      );
    assert.equal(await codeOf({ stop_reason: "refusal" }), "refusal");
    assert.equal(await codeOf({ stop_reason: "max_tokens" }), "incomplete");
    assert.equal(await codeOf({ text: "장소 없음" }), "invalid_output");
    assert.equal(await codeOf(new Anthropic.APIConnectionError({ message: "x" })), "network");
  });
});

describe("handlePlacePhotoRequest", () => {
  function setup(overrides: Partial<PlacePhotoDeps> = {}) {
    let reads = 0;
    const logs: object[] = [];
    const deps: PlacePhotoDeps = {
      read: async () => {
        reads += 1;
        return { places: [{ name: "비밀식당", address: null }], usage: { input_tokens: 1, output_tokens: 1 } };
      },
      ipMinuteLimiter: new RateLimiter(100, 60_000),
      ipDailyLimiter: new RateLimiter(100, 60_000),
      globalMinuteLimiter: new RateLimiter(100, 60_000),
      dailyBudget: new DailyBudget(100),
      trustedProxyHops: 1,
      log: (event) => logs.push(event),
      ...overrides,
    };
    const send = async (body: Uint8Array<ArrayBuffer> = JPEG, origin = "https://app.test") => {
      const response = await handlePlacePhotoRequest(
        new Request("https://app.test/api/places/photo", {
          method: "POST",
          body,
          headers: { origin, host: "app.test", "content-type": "image/jpeg", "x-forwarded-for": "203.0.113.7" },
        }),
        deps,
      );
      return { status: response.status, body: (await response.json()) as PlacePhotoResponse };
    };
    return { send, logs, reads: () => reads };
  }

  test("읽은 장소를 돌려주고, 로그에는 장소 이름과 IP를 남기지 않는다", async () => {
    const { send, logs } = setup();
    assert.deepEqual(await send(), { status: 200, body: { ok: true, places: [{ name: "비밀식당", address: null }] } });
    assert.equal(logs.length, 1);
    assert.doesNotMatch(JSON.stringify(logs), /비밀식당|203\.0\.113/);
  });
  test("다른 출처, 너무 큰 사진, JPEG가 아닌 파일은 AI를 부르지 않는다", async () => {
    const { send, reads } = setup();
    assert.equal((await send(JPEG, "https://evil.test")).status, 403);
    assert.equal((await send(new Uint8Array(MAX_PHOTO_BYTES + 1))).status, 413);
    assert.equal((await send(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).status, 400);
    assert.equal((await send(new Uint8Array())).status, 400);
    assert.equal(reads(), 0);
  });
  test("분당·하루 상한을 넘으면 429이고 AI를 부르지 않는다", async () => {
    for (const limit of [
      { ipMinuteLimiter: new RateLimiter(1, 60_000) },
      { ipDailyLimiter: new RateLimiter(1, 60_000) },
      { globalMinuteLimiter: new RateLimiter(1, 60_000) },
      { dailyBudget: new DailyBudget(1) },
    ]) {
      const { send, reads } = setup(limit);
      assert.equal((await send()).status, 200);
      assert.equal((await send()).status, 429);
      assert.equal(reads(), 1);
    }
  });
  test("키가 없거나 AI가 실패하면 이름으로 검색하도록 안내한다", async () => {
    const off = await setup({ read: null }).send();
    const failed = await setup({ read: async () => Promise.reject(new PlaceCountAiError("timeout")) }).send();
    assert.deepEqual([off.status, failed.status], [503, 502]);
    for (const { body } of [off, failed]) assert.match(body.ok ? "" : body.message, /이름으로 검색해 주세요/);
  });
});
