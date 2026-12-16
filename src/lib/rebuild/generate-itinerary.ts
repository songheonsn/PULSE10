/**
 * F-05 연결 지점. F-14(rebuildItinerary)는 이 파일의 generateItinerary만 호출한다.
 *
 * S2의 최초 동선 생성(F-05)도 같은 함수를 부른다. 계산은 F-05의 computeAutoItinerary
 * (@/lib/itinerary/auto-itinerary)가 맡고, 구간 이동은 공통 getTravelLeg(@/lib/routing/travel-leg)를 쓴다.
 *
 * F-04: 최초 생성(S2)과 재구성(F-14) 모두 이 함수를 거치므로, 호출 시점의 핀 장소가 결과에 모두
 * 들어 있는지 여기서 확인한다. 빠진 핀이 있으면 NO_FEASIBLE_ROUTE로 돌려준다.
 */
import { ensurePinnedPlacesIncluded } from "@/lib/trip-places";
import type { ScheduleResult, TripDraft } from "@/types";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";

/** 연동 규격의 generateItinerary(draft) 형태 */
export type GenerateItinerary = (draft: TripDraft) => ScheduleResult | Promise<ScheduleResult>;

// F-05 자동 동선 계산
const computeItinerary: GenerateItinerary = (draft) => computeAutoItinerary(draft);

export async function generateItinerary(draft: TripDraft): Promise<ScheduleResult> {
  // 계산 쪽이 입력을 바꿔도 핀 확인은 호출 시점의 핀 상태로 한다.
  const input = structuredClone(draft);
  return ensurePinnedPlacesIncluded(input, await computeItinerary(structuredClone(input)));
}
