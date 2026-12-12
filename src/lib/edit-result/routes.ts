/**
 * S6 수정 결과 확인으로 들어오는 경로와 '다시 수정'으로 돌아갈 경로.
 *
 * S6은 S4(F-14 자동 재구성)와 S5(F-12·F-13 직접 수정) 두 곳에서 들어온다. 어디서 왔는지는
 * `?from=` 쿼리로 넘겨 새로 고쳐도 유지한다. 결과 초안은 화면 사이 초안 저장소(sessionStorage)에 둔다.
 */

export type EditSource = "rebuild" | "manual";

/**
 * '다시 수정' 시 돌아갈 직전 편집 화면.
 * rebuild: 실제 S4(F-09)가 머지되면 S4 경로로 바꾼다. 그 전까지는 확인용 /dev/rebuild를 쓴다.
 */
export const EDIT_RETURN_PATH: Record<EditSource, string> = {
  rebuild: "/dev/rebuild",
  manual: "/trip/edit",
};

export const RESULT_PATH = "/trip/result";

export function resultPath(source: EditSource): string {
  return `${RESULT_PATH}?from=${source}`;
}

export function parseEditSource(value: string | string[] | undefined): EditSource | null {
  return value === "rebuild" || value === "manual" ? value : null;
}
