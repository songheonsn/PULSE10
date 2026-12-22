/**
 * S2 '지도 크게 보기'(F-03) 대화상자 열기 규칙. PlaceMap이 쓴다.
 * React 밖에 두어 모의 dialog로 시험한다(place-map-dialog.test.ts).
 *
 * - 큰 지도는 처음 열 때 만든다. 한 번도 열지 않은 대화상자 안에 두 번째 지도를 미리 만들지 않는다.
 * - 열 때는 showModal로 대화상자를 먼저 보이게 한 뒤 큰 지도를 만들게 한다. 지도는 보이는 크기에 맞춰
 *   만들어지고 범위를 맞춘다(숨은 상자에서 만든 지도는 크기가 0이라 범위가 어긋난다).
 * - 닫아도 큰 지도는 지우지 않고 다시 열 때 쓴다. 카카오·Google 지도 SDK에는 지도를 해제하는 함수가 없어
 *   열 때마다 새로 만들면 지도가 계속 쌓인다. 다시 열면 지도가 크기 변화를 감지해 범위와 이름표를 다시 맞춘다
 *   (KakaoTripMap, google-trip-map-view.ts).
 * - 닫히면(닫기 버튼·Esc·배경) '크게 보기' 버튼으로 초점을 돌려준다. Safari는 마우스로 누른 버튼에 초점을 주지 않아
 *   브라우저가 스스로 돌려줄 곳이 없고, 그러면 초점이 문서 처음으로 가서 키보드·화면 읽기 사용자가 위치를 잃는다.
 */

/** HTMLDialogElement에서 쓰는 부분 */
export interface MapDialogElement {
  readonly open: boolean;
  showModal(): void;
  close(): void;
}

/** 대화상자를 열고, 열렸으면 onOpened를 부른다(큰 지도 만들기). 이미 열려 있으면 아무것도 하지 않는다. */
export function openMapDialog(dialog: MapDialogElement | null, onOpened: () => void): void {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  if (dialog.open) onOpened();
}

/**
 * 배경(::backdrop)을 눌러 닫기. dialog 자체에는 padding이 없고 내용은 모두 .map-dialog-body 안에 있으므로,
 * target이 dialog인 포인터 이벤트는 배경에서 일어난 것뿐이다.
 * 누른 곳과 뗀 곳이 다르면 click의 target은 둘의 공통 조상인 dialog가 된다. 그래서 지도를 끌다가 대화상자 밖에서
 * 놓아도 click만 보면 배경 클릭처럼 보인다. 누를 때(pointerdown)와 클릭(click)이 모두 배경일 때만 닫는다.
 */
export function createBackdropCloser(): {
  onPointerDown(target: EventTarget | null, dialog: EventTarget): void;
  /** 배경을 누르고 배경에서 뗀 클릭이면 true */
  shouldClose(target: EventTarget | null, dialog: EventTarget): boolean;
} {
  let pressedOnBackdrop = false;
  return {
    onPointerDown(target, dialog) {
      pressedOnBackdrop = target === dialog;
    },
    shouldClose(target, dialog) {
      const close = pressedOnBackdrop && target === dialog;
      pressedOnBackdrop = false;
      return close;
    },
  };
}

/** 초점을 받을 수 있는 요소에서 쓰는 부분 */
export interface Focusable {
  focus(options?: FocusOptions): void;
}

/** 대화상자가 닫힌 뒤 연 버튼으로 초점을 돌려준다. 화면은 움직이지 않는다. */
export function returnFocusToOpener(opener: Focusable | null): void {
  opener?.focus({ preventScroll: true });
}
