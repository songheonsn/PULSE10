/**
 * 초안 저장소를 읽지 못했거나(브라우저 저장소 차단) 초안이 손상됐을 때의 안내(첫 화면·S2·S3·S4·S5·S6 공통).
 * 손상된 초안은 이 탭의 편집 중인 여행만이고, 내 일정(F-17)에 저장한 여행과는 별개라는 점을 함께 알린다.
 */
"use client";

import Link from "next/link";
import type { DraftSnapshot } from "@/lib/draft-store";
import { NEW_TRIP_PATH, SAVED_TRIPS_PATH } from "@/lib/saved-trips/routes";

type Problem = Extract<DraftSnapshot, { status: "invalid" | "unavailable" }>;

export function draftProblemText(problem: Problem): string {
  return problem.status === "unavailable"
    ? `이 탭에서 만들던 여행을 불러오지 못했어요. ${problem.message}`
    : "이 탭에 남은 여행 정보가 손상돼 열 수 없어요. 새 여행을 만들거나 내 일정에서 저장한 여행을 열어 주세요. 내 일정에 저장한 여행은 그대로 있어요.";
}

/** 안내 문구와 [새 여행 만들기]·[내 일정]. page가 true면 화면 전체(<main>)로 그린다. */
export function DraftProblemNotice({ problem, page = true }: { problem: Problem; page?: boolean }) {
  const notice = (
    <div className="notice" role="alert">
      <p>{draftProblemText(problem)}</p>
      <Link href={NEW_TRIP_PATH} className="primary-button">
        새 여행 만들기
      </Link>
      <Link href={SAVED_TRIPS_PATH} className="outline-button">
        내 일정
      </Link>
    </div>
  );
  return page ? <main className="page">{notice}</main> : notice;
}
