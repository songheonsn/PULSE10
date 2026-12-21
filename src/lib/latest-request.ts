/**
 * 가장 최근 요청의 응답만 반영하기 위한 요청 번호표 (화면 공통).
 * begin()으로 번호를 받고, 응답이 왔을 때 isCurrent(번호)가 true일 때만 화면 상태를 바꾼다.
 * 입력이 바뀌어 진행 중인 요청을 무효로 할 때는 invalidate()를 부른다.
 */
export interface LatestRequest {
  begin(): number;
  isCurrent(ticket: number): boolean;
  invalidate(): void;
}

export function createLatestRequest(): LatestRequest {
  let current = 0;
  return {
    begin: () => ++current,
    isCurrent: (ticket) => ticket === current,
    invalidate: () => {
      current += 1;
    },
  };
}
