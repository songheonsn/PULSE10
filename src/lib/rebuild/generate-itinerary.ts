/**
 * F-05 연결 지점. F-14(rebuildItinerary)는 이 파일의 generateItinerary만 호출한다.
 *
 * 지금은 F-01~F-06의 generateItinerary가 아직 없어 부산 샘플 임시 계산을 연결해 두었다.
 * F-05가 머지되면 아래 임시 연결을 지우고 실제 함수를 다시 내보내면 된다. 예:
 *
 *   export { generateItinerary } from "@/lib/<F-05 모듈 경로>";
 *
 * 실제 함수가 동기(ScheduleResult)든 비동기(Promise<ScheduleResult>)든 rebuildItinerary는 그대로 동작한다.
 */
import type { ScheduleResult, TripDraft } from "@/types";
import { generateSampleItinerary } from "./sample-generator";

/** 연동 규격의 generateItinerary(draft) 형태 */
export type GenerateItinerary = (draft: TripDraft) => ScheduleResult | Promise<ScheduleResult>;

// [임시 연결] F-05 머지 후 실제 generateItinerary로 교체한다.
export const generateItinerary: GenerateItinerary = generateSampleItinerary;
