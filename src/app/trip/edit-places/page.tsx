/**
 * S4 장소 추가·삭제 (F-09).
 * S3와 같은 현재 일정(초안 저장소)에서 편집을 시작한다.
 * '동선 다시 짜기'에 성공하면 결과를 초안 저장소에 써서 S3에서도 바뀐 일정이 보인다.
 */
import type { Metadata } from "next";
import { CurrentPlaceEditor } from "@/components/trip/CurrentTrip";
import { TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";

export const metadata: Metadata = {
  title: "장소 추가·삭제 · PULSE10",
};

export default function EditPlacesPage() {
  return <CurrentPlaceEditor backHref={TRIP_REVIEW_PATH} />;
}
