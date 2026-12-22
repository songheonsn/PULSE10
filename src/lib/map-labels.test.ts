/** 지도 마커 이름표 겹침 정리 (F-08·F-11·F-15). `npm test` */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickVisibleLabels, type LabelLayoutItem } from "./map-labels";

/** 마커 중심(x, y)에 28px 원, 그 아래 16px 지점부터 너비 width·높이 16 이름표를 둔다(globals.css와 같은 배치). */
function marker(x: number, y: number, width = 60): LabelLayoutItem {
  return {
    dot: { left: x - 14, top: y - 14, width: 28, height: 28 },
    label: { left: x - width / 2, top: y + 16, width, height: 16 },
  };
}

describe("pickVisibleLabels", () => {
  it("멀리 떨어진 마커는 이름표를 모두 보인다", () => {
    assert.deepEqual(pickVisibleLabels([marker(50, 50), marker(200, 50), marker(50, 200)]), [true, true, true]);
  });

  it("이름표가 겹치면 앞 번호만 보이고 뒤 번호는 숨긴다", () => {
    assert.deepEqual(pickVisibleLabels([marker(100, 100), marker(150, 100)]), [true, false]);
  });

  it("이름표가 다른 마커의 번호 원을 가리면 숨긴다", () => {
    // 2번 마커가 1번 이름표 바로 위에 있다. 1번 이름표는 2번 원을 가리므로 숨기고, 2번은 보인다.
    assert.deepEqual(pickVisibleLabels([marker(100, 100), marker(100, 130)]), [false, true]);
  });

  it("숨긴 이름표는 다음 이름표를 막지 않는다", () => {
    // 1번과 2번 이름표가 겹쳐 2번이 숨는다. 3번은 2번 이름표와만 겹치므로 보인다.
    const items = [marker(100, 100, 40), marker(140, 100, 40), marker(180, 100, 40)];
    assert.deepEqual(pickVisibleLabels(items), [true, false, true]);
  });

  it("마커가 없으면 빈 배열", () => {
    assert.deepEqual(pickVisibleLabels([]), []);
  });
});
