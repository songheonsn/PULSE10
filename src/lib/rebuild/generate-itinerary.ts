/**
 * F-05 연결 지점. F-14(rebuildItinerary)는 이 파일의 generateItinerary만 호출한다.
 *
 * 지금은 F-01~F-06의 generateItinerary가 아직 없어 부산 샘플 임시 계산을 연결해 두었다.
 * F-05가 머지되면 아래 임시 계산(generateSampleItinerary)만 실제 계산 함수로 바꾼다.
 * 실제 함수가 동기(ScheduleResult)든 비동기(Promise<ScheduleResult>)든 rebuildItinerary는 그대로 동작한다.
 *
 * F-04: 최초 생성(S2)과 재구성(F-14) 모두 이 함수를 거치므로, 호출 시점의 핀 장소가 결과에 모두
 * 들어 있는지 여기서 확인한다. 빠진 핀이 있으면 NO_FEASIBLE_ROUTE로 돌려준다.
 */
import { ensurePinnedPlacesIncluded } from "@/lib/trip-places";
import type { ScheduleResult, TripDraft } from "@/types";
import { generateSampleItinerary } from "./sample-generator";

/** 연동 규격의 generateItinerary(draft) 형태 */
export type GenerateItinerary = (draft: TripDraft) => ScheduleResult | Promise<ScheduleResult>;

// [임시 연결] F-05 머지 후 실제 계산 함수로 교체한다.
const computeItinerary: GenerateItinerary = generateSampleItinerary;

export async function generateItinerary(draft: TripDraft): Promise<ScheduleResult> {
  // 계산 쪽이 입력을 바꿔도 핀 확인은 호출 시점의 핀 상태로 한다.
  const input = structuredClone(draft);
  return ensurePinnedPlacesIncluded(input, await computeItinerary(structuredClone(input)));
}
