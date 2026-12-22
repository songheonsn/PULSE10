/**
 * 초안 저장소를 읽지 못했거나(브라우저 저장소 차단) 초안이 손상됐을 때의 안내(S2·S3·S4·S5·S6 공통).
 * - 읽지 못함: 새 여행 만들기·내 일정도 같은 저장소를 써서 실패하므로, 설정을 고친 뒤 [다시 시도](새로 고침)만 둔다.
 * - 손상: 이 탭의 편집 중인 여행만 열 수 없고 내 일정(F-17)에 저장한 여행은 그대로라는 점을 알리고,
 *   [새 여행 만들기]·[내 일정]으로 안내한다.
 */
"use client";

import Link from "next/link";
import type { DraftProblem } from "@/lib/draft-store";
import { NEW_TRIP_PATH, SAVED_TRIPS_PATH } from "@/lib/saved-trips/routes";

export function draftProblemText(problem: DraftProblem): string {
  return problem.status === "unavailable"
    ? `이 탭에서 만들던 여행을 불러오지 못했어요. ${problem.message}`
    : "이 탭에 남은 여행 정보가 손상돼 열 수 없어요. 새 여행을 만들거나 내 일정에서 저장한 여행을 열어 주세요. 내 일정에 저장한 여행은 그대로 있어요.";
}

/** 안내 문구와 다음 행동. page가 true면 화면 전체(<main>)로 그린다. */
export function DraftProblemNotice({ problem, page = true }: { problem: DraftProblem; page?: boolean }) {
  const notice = (
    <div className="notice" role="alert">
      <p>{draftProblemText(problem)}</p>
      {problem.status === "unavailable" ? (
        <button type="button" className="primary-button" onClick={() => window.location.reload()}>
          다시 시도
        </button>
      ) : (
        <>
          <Link href={NEW_TRIP_PATH} className="primary-button">
            새 여행 만들기
          </Link>
          <Link href={SAVED_TRIPS_PATH} className="outline-button">
            내 일정
          </Link>
        </>
      )}
    </div>
  );
  return page ? <main className="page">{notice}</main> : notice;
}
