/**
 * 외부 이동 API 호출 공통 부분. 서버 전용.
 * - 호출 전에 과금 단위를 예산에서 뺀다(넘으면 RATE_LIMITED, 외부 API를 부르지 않는다).
 * - 동시 요청 수를 제한하고, 시간 초과를 건다.
 * - HTTP 오류를 TravelServiceError로 바꾼다. 키 값은 오류 메시지에 넣지 않는다.
 */
import type { TravelErrorCode } from "../types";
import type { Semaphore } from "./limits";

export class TravelServiceError extends Error {
  readonly code: TravelErrorCode;

  constructor(code: TravelErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TravelServiceError";
    this.code = code;
  }
}

export interface UpstreamContext {
  fetch: typeof fetch;
  semaphore: Semaphore;
  /** units만큼 예산을 쓴다. 못 쓰면 false */
  charge(units: number): boolean;
  /** 실제로 보낸 HTTP 요청을 센다 */
  countRequest(): void;
  timeoutMs: number;
}

export const LIMIT_MESSAGE = "이동시간 조회 사용량 한도에 도달했어요. 잠시 후 다시 시도해 주세요.";

/** 예산을 쓰고 요청을 보낸 뒤 JSON을 돌려준다. HTTP 오류는 TravelServiceError */
export async function requestJson(
  ctx: UpstreamContext,
  provider: "kakao" | "google",
  units: number,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  if (!ctx.charge(units)) throw new TravelServiceError("RATE_LIMITED", LIMIT_MESSAGE);
  return ctx.semaphore.run(async () => {
    ctx.countRequest();
    let response: Response;
    try {
      response = await ctx.fetch(url, { ...init, signal: AbortSignal.timeout(ctx.timeoutMs), cache: "no-store" });
    } catch (error) {
      throw new TravelServiceError("PROVIDER_ERROR", `${label(provider)} 응답이 없어요.`, { cause: error });
    }
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) return body;
    if (response.status === 401 || response.status === 403) {
      throw new TravelServiceError(
        "NOT_CONFIGURED",
        `${label(provider)} 키에 이 API 사용 권한이 없어요(HTTP ${response.status}). 콘솔에서 API 사용 설정과 키 제한을 확인해 주세요.`,
      );
    }
    if (response.status === 429) throw new TravelServiceError("RATE_LIMITED", `${label(provider)} 호출 한도를 넘었어요.`);
    throw new TravelServiceError("PROVIDER_ERROR", `${label(provider)} 오류(HTTP ${response.status})`, { cause: body });
  });
}

const label = (provider: "kakao" | "google") => (provider === "kakao" ? "카카오모빌리티" : "Google Routes");

/** 초 → 분(올림). 0초면 0분 */
export const secondsToMinutes = (seconds: number) => Math.ceil(seconds / 60);
