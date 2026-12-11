/** S1 여행 정보 (F-01). 유효한 입력으로 초안을 만들고 S2(/trip/places)로 이동한다. */
import type { Metadata } from "next";
import TripSetupForm from "./TripSetupForm";

export const metadata: Metadata = {
  title: "여행 정보 · PULSE10",
};

export default function NewTripPage() {
  return (
    <main className="page">
      <header>
        <p className="step-label">S1 · 여행 정보</p>
        <h1 className="page-title">어디로 떠나시나요?</h1>
      </header>
      <TripSetupForm />
    </main>
  );
}
