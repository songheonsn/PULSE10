/**
 * getTravelLeg 연결 지점. F-13(applyManualEdit)은 이 파일의 getTravelLeg만 호출한다.
 *
 * 연동 규격상 getTravelLeg(from, to, departureLocalDateTime)는 F-01~F-06이 제공하고
 * F-05·F-14·F-13이 함께 쓴다. 아직 main에 없어 연동 규격이 정한 "개발용 고정값"을 연결해 두었다.
 * 실제 함수가 머지되면 아래 임시 연결을 지우고 다시 내보내면 된다. 예:
 *
 *   export { getTravelLeg } from "@/lib/<F-05 모듈 경로>";
 *
 * 실제 함수가 동기든 비동기든 applyManualEdit는 그대로 동작한다. 오류를 던지면 ROUTING_UNAVAILABLE로 바꾼다.
 */
import type { LatLng, TravelLeg } from "@/types";

/**
 * 연동 규격의 getTravelLeg 형태.
 * departureLocalDateTime은 여행지 현지 출발 일시 "YYYY-MM-DDTHH:MM"이다.
 */
export type GetTravelLeg = (
  from: LatLng,
  to: LatLng,
  departureLocalDateTime: string,
) => TravelLeg | Promise<TravelLeg>;

/** 개발용 고정 구간. 임시 F-05(sample-generator)도 같은 값을 쓴다. */
export const DEV_FIXED_LEG: TravelLeg = { travel_mode: "bus", travel_minutes: 30 };

// [임시 연결] F-01~F-06의 실제 getTravelLeg가 머지되면 교체한다.
export const getTravelLeg: GetTravelLeg = () => ({ ...DEV_FIXED_LEG });
