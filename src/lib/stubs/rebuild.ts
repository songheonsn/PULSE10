/**
 * 임시 연결: rebuildItinerary(draft) (docs/contracts.md — F-12~F-17의 F-14 제공)
 *
 * S4 '동선 다시 짜기'(F-09)가 수정한 초안을 넘기는 지점이다. F-14가 들어오면
 * S4는 import 경로만 바꾸고, 이 파일은 지운다.
 * 지금은 재구성을 하지 않고 ROUTING_UNAVAILABLE을 돌려준다. S4가 실패 응답에서
 * 편집 중인 목록을 유지하고 다시 시도할 수 있는지 확인하는 용도다.
 */
import type { ScheduleResult, TripDraft } from "@/types";

export async function rebuildItinerary(draft: TripDraft): Promise<ScheduleResult> {
  await new Promise((resolve) => setTimeout(resolve, 400));
  const pinCount = draft.trip_places.filter((tp) => tp.is_pinned).length;
  return {
    ok: false,
    code: "ROUTING_UNAVAILABLE",
    message: `F-14(rebuildItinerary) 연결 전 임시 응답입니다. 장소 ${draft.trip_places.length}곳·핀 ${pinCount}곳이 담긴 초안을 받았습니다.`,
  };
}
