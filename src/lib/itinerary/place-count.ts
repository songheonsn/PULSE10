/**
 * F-06 장소 수 판단 연결 지점.
 *
 * 동선 계산(F-05)은 AI 판단을 기다리지 않는다. 최초 생성(S2)과 F-14 재구성이 같은 흐름을 쓴다.
 * 1. computeAutoItinerary가 withPlaceCountAssessment로 장소 수 상태를 ok/null로 초기화한다(ACTIVE_ASSESSOR = null).
 *    이전 결과의 배너가 새 일정에 남지 않는다.
 * 2. generateItinerary가 핀 확인(F-04)까지 통과한 결과로 startPlaceCountAssessment를 부른다.
 *    서버 /api/place-count가 Claude로 판단하고(비밀 키는 서버 환경 변수), 도착하면 같은 동선 생성 결과일 때만
 *    화면 사이 초안 저장소에 반영된다(@/lib/place-count/background). S3·S6은 저장소를 구독해 배너를 갱신한다.
 *
 * - 판단 함수가 없거나, 실패하거나, 응답이 { status, message } 규격과 다르면 ok/null로 둔다
 *   (docs/contracts.md: AI 호출 실패 시 동선은 보여주고 배너는 생략한다).
 * - 이전 결과의 배너를 새 결과에 이어 붙이지 않는다. 판단 결과가 없으면 항상 ok/null이다.
 */
import { readCurrentDraft, saveCurrentDraft, subscribeCurrentDraft } from "@/lib/draft-store";
import { createPlaceCountUpdater, type PlaceCountUpdater } from "@/lib/place-count/background";
import { requestPlaceCountAssessment } from "@/lib/place-count/client";
import type { PlaceCountAssessment, TripDraft } from "@/types";

/** 장소 수 판단 함수 형태. 동선 계산이 끝난 초안을 받는다. */
export type AssessPlaceCount = (draft: TripDraft) => PlaceCountAssessment | Promise<PlaceCountAssessment>;

// 동선 계산 중에는 판단하지 않고 ok/null로 초기화한다. 판단은 startPlaceCountAssessment가 뒤에서 받아 온다.
const ACTIVE_ASSESSOR: AssessPlaceCount | null = null;

let browserUpdater: PlaceCountUpdater | null = null;

/**
 * 동선 생성·재구성 성공 결과의 장소 수 판단을 뒤에서 시작한다. 기다리지 않는다.
 * 브라우저가 아닌 곳(서버 렌더링·테스트)에서는 아무것도 하지 않는다.
 */
export function startPlaceCountAssessment(draft: TripDraft): void {
  if (typeof window === "undefined") return;
  browserUpdater ??= createPlaceCountUpdater({
    assess: requestPlaceCountAssessment,
    store: { read: readCurrentDraft, write: saveCurrentDraft, subscribe: subscribeCurrentDraft },
  });
  void browserUpdater.start(draft);
}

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
