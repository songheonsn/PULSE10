/** S2 장소 정하기. S1에서 넘어온 초안에 장소를 검색해 담고 삭제한다(F-02). 핀(F-04)·지도(F-03)는 이후 작업에서 붙인다. */
import type { Metadata } from "next";
import PlacesScreen from "./PlacesScreen";

export const metadata: Metadata = {
  title: "장소 정하기 · PULSE10",
};

export default function PlacesPage() {
  return (
    <main className="page">
      <header>
        <p className="step-label">S2 · 장소 정하기</p>
        <h1 className="page-title">장소 정하기</h1>
      </header>
      <PlacesScreen />
    </main>
  );
}
