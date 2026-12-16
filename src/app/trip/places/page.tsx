/** S2 장소 정하기. S1에서 넘어온 초안에 장소를 검색해 담고 삭제하며(F-02), 담은 장소를 번호 지도로 보여주며(F-03), 장소별 핀을 켜고 끈다(F-04). 담은 장소로 동선을 만들어 S3로 간다(F-05). */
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
