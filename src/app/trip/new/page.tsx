/**
 * S1 여행 정보 (F-01). 유효한 입력으로 초안을 만들고 S2(/trip/places)로 이동한다.
 * - 첫 화면·내 일정의 '새 여행 만들기'(/trip/new): 빈 입력으로 시작해 새 여행을 만든다.
 * - S2 '← 여행 정보 다시 입력'(/trip/new?from=places): 지금 초안의 여행 정보를 채우고 같은 여행을 고친다.
 */
import type { Metadata } from "next";
import { TRIP_INFO_EDIT_FROM } from "@/lib/saved-trips/routes";
import TripSetupScreen from "./TripSetupScreen";

export const metadata: Metadata = {
  title: "여행 정보 · PULSE10",
};

export default async function NewTripPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { from } = await searchParams;
  const editing = from === TRIP_INFO_EDIT_FROM;
  return (
    <main className="page">
      <header>
        <p className="step-label">S1 · 여행 정보</p>
        <h1 className="page-title">어디로 떠나시나요?</h1>
      </header>
      <TripSetupScreen mode={editing ? "edit" : "new"} />
    </main>
  );
}
