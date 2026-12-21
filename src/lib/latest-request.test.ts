/** S1 여행지 좌표 조회처럼 늦게 온 응답을 버리는 규칙 (F-01). `npm test` */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLatestRequest } from "./latest-request";

describe("createLatestRequest", () => {
  it("새 요청을 시작하면 이전 번호는 더 이상 현재가 아니다", () => {
    const latest = createLatestRequest();
    const first = latest.begin();
    const second = latest.begin();
    assert.equal(latest.isCurrent(first), false);
    assert.equal(latest.isCurrent(second), true);
  });

  it("입력이 바뀌면(invalidate) 진행 중인 요청의 응답을 반영하지 않는다", () => {
    const latest = createLatestRequest();
    const ticket = latest.begin();
    latest.invalidate();
    assert.equal(latest.isCurrent(ticket), false);
  });

  it("늦게 도착한 이전 응답이 새 선택을 덮어쓰지 않는다", async () => {
    const latest = createLatestRequest();
    let selected: string | null = null;
    const resolveAfter = (name: string, ms: number) => new Promise<string>((r) => setTimeout(() => r(name), ms));
    const select = async (name: string, ms: number) => {
      const ticket = latest.begin();
      const result = await resolveAfter(name, ms);
      if (latest.isCurrent(ticket)) selected = result;
    };
    await Promise.all([select("파리(느림)", 30), select("도쿄(빠름)", 5)]);
    assert.equal(selected, "도쿄(빠름)");
  });
});
