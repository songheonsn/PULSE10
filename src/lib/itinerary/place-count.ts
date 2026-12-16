/**
 * F-06 장소 수 판단 연결 지점.
 *
 * generateItinerary가 동선 계산에 성공한 뒤 이 함수를 부른다. 최초 생성(S2)과 F-14 재구성이 같은 판단을 쓴다.
 * ACTIVE_ASSESSOR는 계산 결과 요약을 서버 /api/place-count로 보내고, 서버가 Claude로 판단한다
 * (@/lib/place-count/client, 비밀 키는 서버 환경 변수).
 *
 * - 판단 함수가 없거나, 실패하거나, 응답이 { status, message } 규격과 다르면 ok/null로 둔다
 *   (docs/contracts.md: AI 호출 실패 시 동선은 보여주고 배너는 생략한다).
 * - 이전 결과의 배너를 새 결과에 이어 붙이지 않는다. 판단 결과가 없으면 항상 ok/null이다.
 */
import { requestPlaceCountAssessment } from "@/lib/place-count/client";
import type { PlaceCountAssessment, TripDraft } from "@/types";

/** 장소 수 판단 함수 형태. 동선 계산이 끝난 초안을 받는다. */
export type AssessPlaceCount = (draft: TripDraft) => PlaceCountAssessment | Promise<PlaceCountAssessment>;

// F-06: 서버 경유 Claude 판단. 브라우저가 아닌 곳(서버 렌더링·테스트)에서는 ok/null을 돌려준다.
const ACTIVE_ASSESSOR: AssessPlaceCount | null = requestPlaceCountAssessment;

const STATUSES = ["ok", "too_few", "too_many"];
const NONE: PlaceCountAssessment = { status: "ok", message: null };

function normalize(value: unknown): PlaceCountAssessment {
  const v = value as Partial<PlaceCountAssessment> | null | undefined;
  if (!v || !STATUSES.includes(v.status as string)) return NONE;
  if (v.message !== null && typeof v.message !== "string") return NONE;
  if (v.status === "ok") return NONE;
  const message = v.message?.trim() || null;
  return { status: v.status as PlaceCountAssessment["status"], message };
}

/** 계산이 끝난 초안에 장소 수 상태를 넣는다. 판단이 없거나 실패하면 ok/null. */
export async function withPlaceCountAssessment(
  draft: TripDraft,
  assess: AssessPlaceCount | null = ACTIVE_ASSESSOR,
): Promise<TripDraft> {
  let assessment = NONE;
  if (assess) {
    try {
      assessment = normalize(await assess(draft));
    } catch {
      assessment = NONE;
    }
  }
  return {
    ...draft,
    trip: { ...draft.trip, place_count_status: assessment.status, place_count_message: assessment.message },
  };
}
