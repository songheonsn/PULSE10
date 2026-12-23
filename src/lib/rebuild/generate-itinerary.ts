/**
 * F-05 연결 지점. F-14(rebuildItinerary)는 이 파일의 generateItinerary만 호출한다.
 *
 * S2의 최초 동선 생성(F-05)도 같은 함수를 부른다. 계산은 F-05의 computeAutoItinerary
 * (@/lib/itinerary/auto-itinerary)가 맡고, 구간 이동은 공통 getTravelLeg(@/lib/routing/travel-leg)를 쓴다.
 *
 * F-04: 최초 생성(S2)과 재구성(F-14) 모두 이 함수를 거치므로, 호출 시점의 핀 장소가 결과에 모두
 * 들어 있는지 여기서 확인한다. 빠진 핀이 있으면 NO_FEASIBLE_ROUTE로 돌려준다.
 *
 * 국내 장소의 운영시간은 계산 직전에 채운다(@/lib/places/fill-opening-hours).
 *
 * F-06: 성공 결과는 장소 수 상태가 ok/null인 채로 바로 돌려주고, AI 판단은 뒤에서 시작한다(기다리지 않는다).
 * 판단은 도착했을 때 화면 사이 초안 저장소의 초안이 같은 생성 결과일 때만 반영된다.
 */
import { fillOpeningHours } from "@/lib/places/fill-opening-hours";
import { ensurePinnedPlacesIncluded } from "@/lib/trip-places";
import type { ScheduleResult, TripDraft } from "@/types";
import { computeAutoItinerary } from "@/lib/itinerary/auto-itinerary";
import { startPlaceCountAssessment } from "@/lib/itinerary/place-count";

/** 연동 규격의 generateItinerary(draft) 형태 */
export type GenerateItinerary = (draft: TripDraft) => ScheduleResult | Promise<ScheduleResult>;

// F-05 자동 동선 계산
const computeItinerary: GenerateItinerary = (draft) => computeAutoItinerary(draft);

export async function generateItinerary(draft: TripDraft): Promise<ScheduleResult> {
  return generateWithKnownHours(await fillOpeningHours(draft));
}

/** 운영시간을 이미 채운 초안으로 계산한다. F-14는 결과 검사에 같은 운영시간을 쓰려고 먼저 채운 뒤 이 함수를 부른다. */
export async function generateWithKnownHours(draft: TripDraft): Promise<ScheduleResult> {
  // 계산 쪽이 입력을 바꿔도 핀 확인은 호출 시점의 핀 상태로 한다.
  const input = structuredClone(draft);
  const result = ensurePinnedPlacesIncluded(input, await computeItinerary(structuredClone(input)));
  if (result.ok) startPlaceCountAssessment(result.draft);
  return result;
}
