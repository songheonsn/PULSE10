import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { coordinateLayoutCaption, projectToViewport } from "./map";

const VIEWPORT = { width: 360, height: 220, paddingX: 64, paddingY: 32 };

describe("좌표 배치도 설명 (S2, 지도 대체 표시)", () => {
  test("개발 중 표현 없이 지금 표시 방식을 알린다", () => {
    const layout = coordinateLayoutCaption("layout", 3);
    const fallback = coordinateLayoutCaption("fallback", 3);
    assert.match(layout ?? "", /거리 비율.*위쪽이 북쪽.*도로와 지명은 표시하지 않아요/);
    assert.match(fallback ?? "", /지도를 불러오지 못해/);
    for (const caption of [layout, fallback]) assert.doesNotMatch(caption ?? "", /연동|개발|임시|배치도/);
  });

  test("마커가 없으면 위치 설명을 빼고, 대체 표시는 지도를 불러오지 못했다는 사실만 알린다", () => {
    assert.equal(coordinateLayoutCaption("layout", 0), null);
    assert.equal(coordinateLayoutCaption("fallback", 0), "지도를 불러오지 못했어요.");
  });

  test("설명대로 위쪽이 북쪽이고 동서·남북 거리 비율을 유지한다", () => {
    const center = { lat: 35.16, lng: 129.16 };
    const north = { lat: 35.17, lng: 129.16 };
    const east = { lat: 35.16, lng: 129.17 };
    const [c, n, e] = projectToViewport([center, north, east], center, VIEWPORT);
    assert.ok(n.y < c.y, "북쪽 장소가 위에 있다");
    assert.ok(e.x > c.x, "동쪽 장소가 오른쪽에 있다");
    // 같은 0.01도라도 경도 쪽 실제 거리는 cos(위도)배다.
    const ratio = (e.x - c.x) / (c.y - n.y);
    assert.ok(Math.abs(ratio - Math.cos((35.165 * Math.PI) / 180)) < 0.01, `비율 ${ratio}`);
  });
});
