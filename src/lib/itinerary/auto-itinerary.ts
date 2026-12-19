/**
 * F-05 자동 동선 생성 계산 (docs/contracts.md의 generateItinerary 계산부).
 *
 * 화면과 F-14는 @/lib/rebuild/generate-itinerary의 generateItinerary(draft)를 부른다.
 * 그 함수가 이 계산을 호출한 뒤 F-04 핀 포함 확인(ensurePinnedPlacesIncluded)을 거쳐 결과를 돌려준다.
 *
 * - 입력 초안은 바꾸지 않는다. 실패하면 호출한 화면이 이전 초안과 입력을 그대로 유지하면 된다.
 * - 이동 조회 실패(TravelLegError: 서버 오류·키 누락·사용량 한도·경로 없음)는 ROUTING_UNAVAILABLE, 배치 불가·핀 누락은 NO_FEASIBLE_ROUTE.
 *   실패 사유가 분명하면(키 누락, 사용량 한도, 지원하지 않는 수단, 경로 없음) 메시지에 덧붙인다.
 * - 성공하면 itinerary_items 전체를 교체하고 last_routed_at을 갱신한다. 장소 수 상태는 F-06 연결 지점에서 정한다.
 */
import { getTravelLeg, getTravelLegs, TravelLegError, type GetTravelLeg, type GetTravelLegs } from "@/lib/routing/travel-leg";
import type { ScheduleResult, TripDraft } from "@/types";
import { withPlaceCountAssessment, type AssessPlaceCount } from "./place-count";
import { planItinerary } from "./plan-itinerary";

export interface AutoItineraryDeps {
  /** 구간 이동 조회(확정 단계). 생략하면 공통 getTravelLeg */
  travelLeg?: GetTravelLeg;
  /**
   * 여러 구간 일괄 조회(계획 단계). travelLeg와 함께 생략하면 공통 getTravelLegs.
   * travelLeg만 넘기면 예전처럼 모든 방향을 travelLeg로 조회한다(시험용).
   */
  travelLegs?: GetTravelLegs;
  /** F-06 장소 수 판단. 생략하면 place-count.ts의 연결 값, null이면 판단하지 않음 */
  assessPlaceCount?: AssessPlaceCount | null;
  /** 계산 시각. 생략하면 현재 시각 */
  now?: Date;
}

export const ROUTING_UNAVAILABLE_MESSAGE = "이동 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";

/** 이동 조회 실패 안내. 원인이 사용자·운영자가 조치할 수 있는 것이면 덧붙인다. */
export function routingUnavailableMessage(error: TravelLegError): string {
  switch (error.code) {
    case "RATE_LIMITED":
    case "NOT_CONFIGURED":
    case "UNSUPPORTED_MODE":
      return `${ROUTING_UNAVAILABLE_MESSAGE} (${error.message})`;
    case "ROUTE_NOT_FOUND":
      return "두 장소 사이의 이동 경로를 찾지 못했어요. 장소를 바꾸거나 잠시 후 다시 시도해 주세요.";
    default:
      return ROUTING_UNAVAILABLE_MESSAGE;
  }
}

export async function computeAutoItinerary(draft: TripDraft, deps: AutoItineraryDeps = {}): Promise<ScheduleResult> {
  const input = structuredClone(draft);
  let result: ScheduleResult;
  try {
    result = await planItinerary(input, {
      travelLeg: deps.travelLeg ?? getTravelLeg,
      travelLegs: deps.travelLegs ?? (deps.travelLeg ? undefined : getTravelLegs),
      now: deps.now,
    });
  } catch (error) {
    if (error instanceof TravelLegError) {
      return { ok: false, code: "ROUTING_UNAVAILABLE", message: routingUnavailableMessage(error) };
    }
    throw error;
  }
  if (!result.ok) return result;
  return { ok: true, draft: await withPlaceCountAssessment(result.draft, deps.assessPlaceCount) };
}
