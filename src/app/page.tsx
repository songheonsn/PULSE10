/**
 * 첫 화면: S3 일정 확인(F-07).
 * 지금은 부산 샘플의 generated.draft를 넣는다. F-05 연동 후에는 generateItinerary 성공 결과의
 * draft를 TripReview에 넘기면 된다(입력 형태는 같은 TripDraft).
 * key에 trip.id를 넣어 다른 여행으로 바뀌면 선택한 날짜 등 화면 상태를 처음부터 시작한다.
 */
import { TripReview } from "@/components/trip/TripReview";
import { busanSample } from "@/lib/sample";

export default function HomePage() {
  return (
    <>
      <p className="sample-note page-note">샘플 데이터 · docs/examples/busan-trip.json</p>
      <TripReview
        key={busanSample.generatedDraft.trip.id}
        draft={busanSample.generatedDraft}
        editPlacesHref="/trip/edit-places"
      />
    </>
  );
}
