/**
 * F-05 자동 동선 생성 계산 (docs/contracts.md의 generateItinerary 계산부).
 *
 * 화면과 F-14는 @/lib/rebuild/generate-itinerary의 generateItinerary(draft)를 부른다.
 * 그 함수가 이 계산을 호출한 뒤 F-04 핀 포함 확인(ensurePinnedPlacesIncluded)을 거쳐 결과를 돌려준다.
 *
 * - 입력 초안은 바꾸지 않는다. 실패하면 호출한 화면이 이전 초안과 입력을 그대로 유지하면 된다.
 * - 이동 조회 실패(TravelLegError)는 ROUTING_UNAVAILABLE, 배치 불가·핀 누락은 NO_FEASIBLE_ROUTE.
 * - 성공하면 itinerary_items 전체를 교체하고 last_routed_at을 갱신한다. 장소 수 상태는 F-06 연결 지점에서 정한다.
 */
import { getTravelLeg, TravelLegError, type GetTravelLeg } from "@/lib/routing/travel-leg";
import type { ScheduleResult, TripDraft } from "@/types";
import { withPlaceCountAssessment, type AssessPlaceCount } from "./place-count";
import { planItinerary } from "./plan-itinerary";

export interface AutoItineraryDeps {
  /** 구간 이동 조회. 생략하면 공통 getTravelLeg */
  travelLeg?: GetTravelLeg;
  /** F-06 장소 수 판단. 생략하면 place-count.ts의 연결 값, null이면 판단하지 않음 */
  assessPlaceCount?: AssessPlaceCount | null;
  /** 계산 시각. 생략하면 현재 시각 */
  now?: Date;
}

export const ROUTING_UNAVAILABLE_MESSAGE = "이동 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";

export async function computeAutoItinerary(draft: TripDraft, deps: AutoItineraryDeps = {}): Promise<ScheduleResult> {
  const input = structuredClone(draft);
  let result: ScheduleResult;
  try {
    result = await planItinerary(input, { travelLeg: deps.travelLeg ?? getTravelLeg, now: deps.now });
  } catch (error) {
    if (error instanceof TravelLegError) {
      return { ok: false, code: "ROUTING_UNAVAILABLE", message: ROUTING_UNAVAILABLE_MESSAGE };
    }
    throw error;
  }
  if (!result.ok) return result;
  return { ok: true, draft: await withPlaceCountAssessment(result.draft, deps.assessPlaceCount) };
}
