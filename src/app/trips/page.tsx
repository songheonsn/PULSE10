/**
 * S7 내 일정 — 자리 화면. 저장(F-16) 성공 후 도착하는 경로만 먼저 연다.
 * 카드 목록·빈 목록·새 여행·카드 선택(F-17)은 다음 단계에서 이 화면을 바꿔 만든다.
 */
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "내 일정 · PULSE10",
};

export default function SavedTripsPage() {
  return (
    <main className="page">
      <header>
        <p className="step-label">S7 · 내 일정 (준비 중)</p>
        <h1 className="page-title">내 일정</h1>
      </header>
      <div className="notice">
        <p>저장한 여행 카드 목록은 준비 중입니다.</p>
        <Link href="/trip/new" className="primary-button">
          새 여행 만들기
        </Link>
      </div>
    </main>
  );
}
