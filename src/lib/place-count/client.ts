/**
 * F-06 브라우저 쪽 장소 수 판단 요청. place-count.ts의 연결 지점에 들어간다.
 *
 * 계산이 끝난 초안에서 요약(buildPlaceCountSummary)만 만들어 서버 /api/place-count로 보낸다.
 * API 키는 서버에만 있고 브라우저는 Claude를 직접 부르지 않는다.
 * - 같은 요약을 처리 중이면 요청을 다시 보내지 않고 그 결과를 함께 쓴다(중복 호출 방지).
 * - 시간 제한을 넘기거나, 응답이 성공이 아니거나, 형식이 다르면 ok/null을 돌려준다(배너 생략).
 */
import type { PlaceCountAssessment, TripDraft } from "@/types";
import type { AssessPlaceCount } from "@/lib/itinerary/place-count";
import { buildPlaceCountSummary } from "./summary";

export const PLACE_COUNT_ENDPOINT = "/api/place-count";
/** 서버 시간 제한(요청 8초 × 재시도 포함)보다 조금 길게 둔다. */
export const CLIENT_TIMEOUT_MS = 20_000;

const NONE: PlaceCountAssessment = { status: "ok", message: null };

export interface PlaceCountRequesterOptions {
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

function readAssessment(body: unknown): PlaceCountAssessment {
  const assessment = (body as { assessment?: unknown } | null)?.assessment as
    | Partial<PlaceCountAssessment>
    | undefined;
  if (!assessment) return NONE;
  if (assessment.status === "too_few" || assessment.status === "too_many") {
    return typeof assessment.message === "string" && assessment.message.trim()
      ? { status: assessment.status, message: assessment.message.trim() }
      : NONE;
  }
  return NONE;
}

export function createPlaceCountRequester(options: PlaceCountRequesterOptions = {}): AssessPlaceCount {
  const endpoint = options.endpoint ?? PLACE_COUNT_ENDPOINT;
  const timeoutMs = options.timeoutMs ?? CLIENT_TIMEOUT_MS;
  const inFlight = new Map<string, Promise<PlaceCountAssessment>>();

  return async (draft: TripDraft) => {
    const doFetch = options.fetch ?? (typeof fetch === "function" ? fetch : null);
    // 서버 렌더링·테스트처럼 브라우저가 아닌 곳에서는 판단하지 않는다.
    if (!doFetch || (!options.fetch && typeof window === "undefined")) return NONE;

    const body = JSON.stringify(buildPlaceCountSummary(draft));
    const pending = inFlight.get(body);
    if (pending) return pending;

    const request = (async () => {
      try {
        const response = await doFetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return NONE;
        return readAssessment(await response.json());
      } catch {
        return NONE;
      }
    })().finally(() => inFlight.delete(body));
    inFlight.set(body, request);
    return request;
  };
}

/** 화면 연동에서 쓰는 기본 요청 함수 */
export const requestPlaceCountAssessment: AssessPlaceCount = createPlaceCountRequester();
