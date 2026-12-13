/**
 * 첫 화면: S3 일정 확인(F-07).
 * 화면 사이 초안 저장소의 현재 일정(S4 '동선 다시 짜기' 성공 결과 등)을 보여 주고,
 * 없으면 부산 샘플의 generated.draft를 보여 준다. F-05 연동 후에는 generateItinerary 성공 결과가
 * 같은 저장소에 쓰여 그대로 열린다(입력 형태는 같은 TripDraft).
 */
import { CurrentTripReview } from "@/components/trip/CurrentTrip";

export default function HomePage() {
  return <CurrentTripReview editPlacesHref="/trip/edit-places" editOrderHref="/trip/edit" />;
}
