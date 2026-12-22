/**
 * S3 일정 확인 (F-07).
 * 화면 사이 초안 저장소의 현재 일정(S2 '동선 만들기', S4 '동선 다시 짜기' 결과, S7에서 연 저장 여행)을 보여 준다.
 * 일정이 없으면 샘플 대신 새 여행 만들기·내 일정으로 안내한다.
 */
import type { Metadata } from "next";
import { CurrentTripReview } from "@/components/trip/CurrentTrip";

export const metadata: Metadata = {
  title: "일정 확인 · PULSE10",
};

export default function TripReviewPage() {
  return <CurrentTripReview editPlacesHref="/trip/edit-places" editOrderHref="/trip/edit" />;
}
