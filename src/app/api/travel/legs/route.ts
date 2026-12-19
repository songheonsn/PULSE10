/**
 * POST /api/travel/legs — F-05·F-13·F-14 공통 실제 이동시간 조회 (getTravelLeg의 서버 쪽).
 * 국내 자동차는 카카오모빌리티, 해외는 Google Routes를 서버에서만 부른다(비밀 키는 서버 환경 변수).
 * 요청·응답: @/lib/routing/types (TravelLegsRequest / TravelLegsResponse)
 */
import { createTravelHandlerState, handleTravelLegs } from "@/lib/routing/server/handler";

// 호출 제한 상태는 서버 프로세스 동안 유지한다(인스턴스별).
const state = createTravelHandlerState();

export async function POST(request: Request) {
  return handleTravelLegs(request, state);
}
