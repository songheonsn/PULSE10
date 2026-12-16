/**
 * getTravelLeg 연결 지점. F-13(applyManualEdit)은 이 파일의 getTravelLeg만 호출한다.
 *
 * 연동 규격상 getTravelLeg(from, to, departureLocalDateTime)는 F-01~F-06이 제공하고
 * F-05·F-14·F-13이 함께 쓴다. 실제 구현은 @/lib/routing/travel-leg에 있고 여기서는 다시 내보낸다.
 * (지금 연결된 이동 제공자는 개발용 어림값이다. 제공자 교체는 그 파일에서 한다.)
 *
 * 실제 함수가 동기든 비동기든 applyManualEdit는 그대로 동작한다. 오류를 던지면 ROUTING_UNAVAILABLE로 바꾼다.
 */
export { getTravelLeg, type GetTravelLeg } from "@/lib/routing/travel-leg";
