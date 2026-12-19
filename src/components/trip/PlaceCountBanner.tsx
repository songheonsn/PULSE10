/**
 * F-06 장소 수 배너. S3 일정 확인과 S6 수정 결과 확인(동선 다시 짜기 직후)이 함께 쓴다.
 *
 * 상태·문구는 동선 생성·재구성 때 계산된 trip.place_count_status·place_count_message를 그대로 보여준다.
 * too_few·too_many이고 문구가 있을 때만 표시한다(docs/design.md). ok면 아무것도 그리지 않는다.
 * 장소가 적으면 '장소 더 담기', 많으면 '장소 빼기'로 안내하고, 둘 다 S4 장소 추가·삭제로 간다.
 */
import Link from "next/link";
import type { Trip } from "@/types";

interface PlaceCountBannerProps {
  trip: Pick<Trip, "place_count_status" | "place_count_message">;
  /** S4 장소 추가·삭제 주소 */
  editPlacesHref: string;
}

export function PlaceCountBanner({ trip, editPlacesHref }: PlaceCountBannerProps) {
  if (trip.place_count_status === "ok" || !trip.place_count_message) return null;
  return (
    <div className="banner" role="status">
      <p>{trip.place_count_message}</p>
      <Link href={editPlacesHref} className="banner-link">
        {trip.place_count_status === "too_many" ? "장소 빼기" : "장소 더 담기"}
      </Link>
    </div>
  );
}
