/** S2 장소 정하기 (F-02~F-04 예정). 지금은 S1에서 넘어온 초안을 확인하는 자리 화면이다. */
import type { Metadata } from "next";
import DraftPreview from "./DraftPreview";

export const metadata: Metadata = {
  title: "장소 정하기 · PULSE10",
};

export default function PlacesPage() {
  return (
    <main className="page">
      <header>
        <p className="step-label">S2 · 장소 정하기 (준비 중)</p>
        <h1 className="page-title">장소 정하기</h1>
      </header>
      <DraftPreview />
    </main>
  );
}
