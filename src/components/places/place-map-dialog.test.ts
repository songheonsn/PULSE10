import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isBackdropClick, openMapDialog, type MapDialogElement } from "./place-map-dialog";

/** showModal·close 호출 순서와 열린 상태를 기록하는 모의 dialog */
function fakeDialog(log: string[], { refuseOpen = false } = {}): MapDialogElement {
  let open = false;
  return {
    get open() {
      return open;
    },
    showModal() {
      log.push("showModal");
      if (!refuseOpen) open = true;
    },
    close() {
      log.push("close");
      open = false;
    },
  };
}

describe("S2 지도 크게 보기 대화상자 (F-03)", () => {
  test("대화상자를 먼저 보이게 한 뒤 큰 지도를 그리게 한다", () => {
    const log: string[] = [];
    const dialog = fakeDialog(log);
    openMapDialog(dialog, (open) => log.push(`setOpen:${open}`));
    assert.deepEqual(log, ["showModal", "setOpen:true"]);
  });

  test("이미 열려 있으면 다시 열거나 큰 지도를 또 그리지 않는다", () => {
    const log: string[] = [];
    const dialog = fakeDialog(log);
    const setOpen = (open: boolean) => log.push(`setOpen:${open}`);
    openMapDialog(dialog, setOpen);
    openMapDialog(dialog, setOpen);
    assert.deepEqual(log, ["showModal", "setOpen:true"]);
  });

  test("반복해서 열고 닫아도 열 때마다 한 번씩 큰 지도를 그린다", () => {
    const log: string[] = [];
    const dialog = fakeDialog(log);
    const setOpen = (open: boolean) => log.push(`setOpen:${open}`);
    for (let i = 0; i < 3; i += 1) {
      openMapDialog(dialog, setOpen);
      dialog.close();
    }
    assert.deepEqual(log, Array(3).fill(["showModal", "setOpen:true", "close"]).flat());
  });

  test("대화상자가 없거나 열리지 않았으면 큰 지도를 그리지 않는다", () => {
    const log: string[] = [];
    const setOpen = (open: boolean) => log.push(`setOpen:${open}`);
    openMapDialog(null, setOpen);
    openMapDialog(fakeDialog(log, { refuseOpen: true }), setOpen);
    assert.deepEqual(log, ["showModal"]);
  });

  test("배경을 누른 경우에만 닫는다", () => {
    const dialog = {} as EventTarget;
    const inside = {} as EventTarget;
    assert.equal(isBackdropClick(dialog, dialog), true);
    assert.equal(isBackdropClick(inside, dialog), false);
    assert.equal(isBackdropClick(null, dialog), false);
  });
});
