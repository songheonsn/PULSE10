import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createBackdropCloser, openMapDialog, returnFocusToOpener, type MapDialogElement } from "./place-map-dialog";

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
  test("대화상자를 먼저 보이게 한 뒤 큰 지도를 만들게 한다", () => {
    const log: string[] = [];
    openMapDialog(fakeDialog(log), () => log.push("opened"));
    assert.deepEqual(log, ["showModal", "opened"]);
  });

  test("이미 열려 있으면 다시 열지 않는다", () => {
    const log: string[] = [];
    const dialog = fakeDialog(log);
    const onOpened = () => log.push("opened");
    openMapDialog(dialog, onOpened);
    openMapDialog(dialog, onOpened);
    assert.deepEqual(log, ["showModal", "opened"]);
  });

  test("닫았다가 다시 열 수 있다", () => {
    const log: string[] = [];
    const dialog = fakeDialog(log);
    const onOpened = () => log.push("opened");
    for (let i = 0; i < 3; i += 1) {
      openMapDialog(dialog, onOpened);
      dialog.close();
    }
    assert.deepEqual(log, Array(3).fill(["showModal", "opened", "close"]).flat());
    assert.equal(dialog.open, false);
  });

  test("대화상자가 없거나 열리지 않았으면 큰 지도를 만들지 않는다", () => {
    const log: string[] = [];
    const onOpened = () => log.push("opened");
    openMapDialog(null, onOpened);
    openMapDialog(fakeDialog(log, { refuseOpen: true }), onOpened);
    assert.deepEqual(log, ["showModal"]);
  });

  test("배경을 누르고 배경에서 뗀 경우에만 닫는다", () => {
    const dialog = {} as EventTarget;
    const map = {} as EventTarget;
    const closer = createBackdropCloser();

    closer.onPointerDown(dialog, dialog);
    assert.equal(closer.shouldClose(dialog, dialog), true, "배경 클릭");

    closer.onPointerDown(map, dialog);
    assert.equal(closer.shouldClose(map, dialog), false, "지도 안 클릭");

    // 지도를 끌다가 대화상자 밖에서 놓으면 click의 target은 공통 조상인 dialog다.
    closer.onPointerDown(map, dialog);
    assert.equal(closer.shouldClose(dialog, dialog), false, "지도를 끌어 밖에서 놓기");

    // 배경에서 눌러 안쪽에서 놓은 경우도 닫지 않는다.
    closer.onPointerDown(dialog, dialog);
    assert.equal(closer.shouldClose(map, dialog), false, "배경에서 눌러 안에서 놓기");

    // 누름 없이 온 click(키보드 등)으로는 배경 닫기가 일어나지 않는다. 앞 상태가 남지 않는다.
    assert.equal(closer.shouldClose(dialog, dialog), false, "앞 누름 상태가 남지 않는다");
  });

  test("닫히면 '크게 보기' 버튼으로 초점을 돌려주고 화면은 움직이지 않는다 (Safari 포함)", () => {
    const calls: (FocusOptions | undefined)[] = [];
    returnFocusToOpener({ focus: (options) => calls.push(options) });
    assert.deepEqual(calls, [{ preventScroll: true }]);
    assert.doesNotThrow(() => returnFocusToOpener(null));
  });
});
