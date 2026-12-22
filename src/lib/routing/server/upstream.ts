/**
 * 외부 이동 API 호출 공통 부분. 서버 전용.
 * - 동시 요청 수 자리를 얻은 뒤, 보내기 직전에 과금 단위를 예산에서 뺀다(넘으면 RATE_LIMITED, 외부 API를 부르지 않는다).
 *   대기열에서 기다리는 호출은 아직 예산을 쓰지 않는다.
 * - ctx.signal이 중단되면(같은 요청의 다른 호출이 실패) 아직 시작하지 않은 호출은 예산을 쓰지도, 보내지도 않는다.
 *   보내는 중인 호출도 함께 끊는다.
 * - 시간 초과를 건다.
 * - HTTP 오류를 TravelServiceError로 바꾼다. 키 값은 오류 메시지에 넣지 않는다.
 *   카카오 공통 오류는 HTTP 상태만으로 구분되지 않아(한도 초과 -10이 HTTP 400) 본문 code를 먼저 본다(kakaoErrorCode).
 */
import type { TravelErrorCode } from "../types";
import type { QuotaApi, Semaphore } from "./limits";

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
  /**
   * units만큼 예산을 쓴다. quota가 있으면 그 API의 하루 상한도 함께 확인한다.
   * 쓸 수 있으면 null, 못 쓰면 사용자에게 보여 줄 한도 문구
   */
  charge(units: number, quota?: QuotaApi): string | null;
  /** 실제로 보낸 HTTP 요청을 센다 */
  countRequest(): void;
  timeoutMs: number;
  /** 중단되면 아직 시작하지 않은 호출을 건너뛴다 (resolveLegs가 요청 하나마다 만든다) */
  signal?: AbortSignal;
  /**
   * 호출이 실패하면 동시 실행 자리를 내놓기 전에 부른다. resolveLegs는 여기서 signal을 중단해,
   * 실패한 호출이 비운 자리로 대기 중인 호출이 시작되지 않게 한다.
   */
  onFailure?: (error: unknown) => void;
}

/** 같은 요청의 다른 호출이 실패해 건너뛴 호출. 요청 전체 오류는 처음 실패한 호출의 것이다 */
export class SkippedCallError extends Error {
  constructor() {
    super("같은 요청의 다른 이동 조회가 실패해 이 조회는 보내지 않았어요.");
    this.name = "SkippedCallError";
  }
}

/** kakao: 카카오모빌리티(자동차), kakaomap: 카카오맵 REST(대중교통·도보), google: Google Routes */
export type Provider = "kakao" | "kakaomap" | "google";

export const LIMIT_MESSAGE = "이동시간 조회 사용량 한도에 도달했어요. 잠시 후 다시 시도해 주세요.";

/** 동시 실행 자리를 얻고, 예산을 쓰고, 요청을 보낸 뒤 JSON을 돌려준다. HTTP 오류는 TravelServiceError */
export async function requestJson(
  ctx: UpstreamContext,
  provider: Provider,
  units: number,
  url: string,
  init: RequestInit,
  quota?: QuotaApi,
): Promise<unknown> {
  if (ctx.signal?.aborted) throw new SkippedCallError();
  return ctx.semaphore.run(async () => {
    try {
      return await send(ctx, provider, units, url, init, quota);
    } catch (error) {
      if (!(error instanceof SkippedCallError)) ctx.onFailure?.(error);
      throw error;
    }
  });
}

async function send(
  ctx: UpstreamContext,
  provider: Provider,
  units: number,
  url: string,
  init: RequestInit,
  quota?: QuotaApi,
): Promise<unknown> {
  if (ctx.signal?.aborted) throw new SkippedCallError();
  const limited = ctx.charge(units, quota);
  if (limited !== null) throw new TravelServiceError("RATE_LIMITED", limited);
  ctx.countRequest();
  const timeout = AbortSignal.timeout(ctx.timeoutMs);
  let response: Response;
  try {
    response = await ctx.fetch(url, {
      ...init,
      signal: ctx.signal ? AbortSignal.any([timeout, ctx.signal]) : timeout,
      cache: "no-store",
    });
  } catch (error) {
    if (ctx.signal?.aborted) throw new SkippedCallError();
    throw new TravelServiceError("PROVIDER_ERROR", `${label(provider)} 응답이 없어요.`, { cause: error });
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  if (provider === "kakaomap") {
    const mapped = kakaoMapError(body);
    if (mapped) throw mapped;
  }
  // Google은 잘못된 키를 HTTP 400(reason API_KEY_INVALID)으로 돌려준다. 키 설정 문제이므로 403과 같이 안내한다.
  if (errorReason(body) === "API_KEY_INVALID") {
    throw new TravelServiceError("NOT_CONFIGURED", `${label(provider)} 키가 올바르지 않아요. 서버 환경 변수의 키 값을 확인해 주세요.`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new TravelServiceError(
      "NOT_CONFIGURED",
      `${label(provider)} 키에 이 API 사용 권한이 없어요(HTTP ${response.status}). 콘솔에서 API 사용 설정과 키 제한을 확인해 주세요.`,
    );
  }
  if (response.status === 429) throw new TravelServiceError("RATE_LIMITED", `${label(provider)} 호출 한도를 넘었어요.`);
  throw new TravelServiceError("PROVIDER_ERROR", `${label(provider)} 오류(HTTP ${response.status})`, { cause: body });
}

/** Google 오류 응답의 ErrorInfo.reason (예: API_KEY_INVALID, SERVICE_DISABLED). 없으면 null */
export function errorReason(body: unknown): string | null {
  const details = (body as { error?: { details?: { reason?: unknown }[] } } | null)?.error?.details;
  if (!Array.isArray(details)) return null;
  const reason = details.find((d) => typeof d?.reason === "string")?.reason;
  return typeof reason === "string" ? reason : null;
}

const LABEL: Record<Provider, string> = { kakao: "카카오모빌리티", kakaomap: "카카오맵", google: "Google Routes" };
const label = (provider: Provider) => LABEL[provider];

/** 카카오 공통 오류 본문의 code (예: -3, -10, -401). 없으면 null */
export function kakaoErrorCode(body: unknown): number | null {
  const code = (body as { code?: unknown } | null)?.code;
  return typeof code === "number" && Number.isInteger(code) ? code : null;
}

/**
 * 카카오 공통 오류 코드(https://developers.kakao.com/docs/ko/rest-api/error-code) 중 따로 알리는 것.
 * - 한도: -10 허용 요청 횟수 초과(HTTP 400), -11 유료 API 한도 금액 초과(HTTP 400) → RATE_LIMITED
 * - 키·권한: -401 잘못된 앱 키(401), -3 기능 미활성·호출 미허용(403), -4·-12 제재, -5 권한 없음, -6 허용하지 않는 동작,
 *   -13 장기 미이용 앱, -903 등록되지 않은 개발자 앱 키 → NOT_CONFIGURED
 * - 그 밖(-1 내부 오류, -7·-9798 점검 등)은 null을 돌려 HTTP 상태로 판단한다(PROVIDER_ERROR).
 */
const KAKAO_LIMIT_CODES = new Set([-10, -11]);
const KAKAO_DENIED_CODES = new Set([-401, -3, -4, -5, -6, -12, -13, -903]);

function kakaoMapError(body: unknown): TravelServiceError | null {
  const code = kakaoErrorCode(body);
  if (code === null) return null;
  if (KAKAO_LIMIT_CODES.has(code)) {
    return new TravelServiceError("RATE_LIMITED", `카카오맵 길찾기 호출 한도를 넘었어요(code ${code}). 잠시 후 다시 시도해 주세요.`);
  }
  if (KAKAO_DENIED_CODES.has(code)) {
    return new TravelServiceError(
      "NOT_CONFIGURED",
      `카카오맵 키로 길찾기(대중교통·도보)를 조회할 수 없어요(code ${code}). 카카오 디벨로퍼스에서 카카오맵 사용 설정과 키 값을 확인해 주세요.`,
    );
  }
  return null;
}

/** 초 → 분(올림). 0초면 0분 */
export const secondsToMinutes = (seconds: number) => Math.ceil(seconds / 60);
