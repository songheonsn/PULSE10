/**
 * 지도 마커 이름표 겹침 정리 (F-08 S3, F-11 S4, F-15 S6 카카오 지도 공통).
 *
 * 장소가 가까이 모이면 마커 아래 이름표가 서로 겹쳐 읽을 수 없다. 화면 좌표로 바꾼 마커와 이름표를 받아
 * 앞 번호부터 차례로 이름표를 놓고, 이미 놓은 이름표나 다른 마커의 원을 가리는 이름표는 숨긴다.
 * 마커(번호 원)는 숨기지 않는다. 숨긴 이름은 지도 설명(figcaption)과 목록·타임라인에 그대로 남는다.
 */

/** 화면(px) 위의 사각형 */
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LabelLayoutItem {
  /** 마커 번호 원 */
  dot: ScreenRect;
  /** 마커 아래 이름표 */
  label: ScreenRect;
}

/** 이름표끼리 이만큼(px)은 떨어져야 보이게 둔다. */
export const LABEL_GAP = 2;

function overlaps(a: ScreenRect, b: ScreenRect, gap = 0): boolean {
  return (
    a.left < b.left + b.width + gap &&
    b.left < a.left + a.width + gap &&
    a.top < b.top + b.height + gap &&
    b.top < a.top + a.height + gap
  );
}

/**
 * 보일 이름표를 고른다. items는 번호 순서(앞이 우선)이고, 결과는 같은 순서의 표시 여부다.
 * - 앞에서 이미 보이기로 한 이름표와 겹치면 숨긴다.
 * - 자기 마커가 아닌 다른 마커의 원을 가리면 숨긴다(번호가 가려지면 목록과 맞춰 볼 수 없다).
 */
export function pickVisibleLabels(items: readonly LabelLayoutItem[], gap = LABEL_GAP): boolean[] {
  const placed: ScreenRect[] = [];
  return items.map((item, i) => {
    const hitsDot = items.some((other, j) => j !== i && overlaps(item.label, other.dot));
    const hitsLabel = placed.some((rect) => overlaps(item.label, rect, gap));
    if (hitsDot || hitsLabel) return false;
    placed.push(item.label);
    return true;
  });
}
