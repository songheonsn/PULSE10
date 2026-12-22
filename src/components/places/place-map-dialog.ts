/**
 * S2 '지도 크게 보기'(F-03) 대화상자 열기·닫기 규칙. PlaceMap이 쓴다.
 * React 밖에 두어 모의 dialog로 시험한다(place-map-dialog.test.ts).
 *
 * - 큰 지도는 대화상자가 열려 있을 때만 그린다. 닫힌 대화상자 안에서 두 번째 지도를 미리 만들지 않는다.
 * - 열 때는 showModal로 대화상자를 먼저 보이게 한 뒤 큰 지도를 그리게 한다. 지도는 보이는 크기에 맞춰
 *   만들어지고 범위를 맞춘다(숨은 상자에서 만든 지도는 크기가 0이라 범위가 어긋난다).
 * - 닫기 버튼·Esc·배경 누르기 모두 dialog의 close 이벤트로 모여 큰 지도를 지운다.
 */

/** HTMLDialogElement에서 쓰는 부분 */
export interface MapDialogElement {
  readonly open: boolean;
  showModal(): void;
  close(): void;
}

/** 대화상자를 열고, 열렸으면 큰 지도를 그리게 한다. 이미 열려 있으면 아무것도 하지 않는다. */
export function openMapDialog(dialog: MapDialogElement | null, setOpen: (open: boolean) => void): void {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  if (dialog.open) setOpen(true);
}

/**
 * 대화상자 바깥(배경) 클릭인지. dialog 자체에는 padding이 없고 내용은 모두 .map-dialog-body 안에 있으므로,
 * target이 dialog인 클릭은 배경(::backdrop) 클릭뿐이다.
 */
export function isBackdropClick(target: EventTarget | null, dialog: EventTarget): boolean {
  return target === dialog;
}
