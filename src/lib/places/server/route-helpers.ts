/**
 * 검색 API 라우트 공통 처리. 서버 전용.
 * 출처 확인 → 호출량 제한 → 처리 → 오류를 SearchFailure로 바꿔 응답한다. 응답은 브라우저·중간 캐시에 남기지 않는다.
 */
import "server-only";
import type { SearchErrorCode, SearchFailure } from "../types";
import { CITY_COORDINATES_MISSING_MESSAGE, SearchError } from "./providers";
import { clientIp, trustedProxyHopsFromEnv } from "@/lib/server/client-ip";
import { isCrossSiteRequest, RateLimiter } from "./request-guard";
import { describeError } from "./search-service";

const STATUS: Record<SearchErrorCode, number> = {
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  RATE_LIMITED: 429,
  PROVIDER_ERROR: 502,
  NOT_CONFIGURED: 503,
};

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonOk<T extends object>(body: T): Response {
  return Response.json({ ok: true, ...body }, { headers: NO_STORE });
}

export function jsonFailure(code: SearchErrorCode, message: string, headers: Record<string, string> = {}): Response {
  const body: SearchFailure = { ok: false, code, message };
  return Response.json(body, { status: STATUS[code], headers: { ...NO_STORE, ...headers } });
}

/** 제공자 실패여도 이 서버가 직접 정해 다음 행동이 다른 안내 */
const PUBLIC_MESSAGES: ReadonlySet<string> = new Set([CITY_COORDINATES_MISSING_MESSAGE]);

/**
 * 검색 중 실패(SearchError)를 응답에 보낼 문구로 바꾼다. 코드는 그대로 둔다.
 * 키 설정·제공자 실패의 원문은 제공자 이름·HTTP 상태·환경 변수명을 담을 수 있어 서버 로그에만 남긴다.
 * 입력 오류(BAD_REQUEST)와 출처 차단, 이 서버가 정한 안내(PUBLIC_MESSAGES)는 그대로 보낸다.
 */
export function publicSearchMessage(error: SearchError): string {
  if (PUBLIC_MESSAGES.has(error.message)) return error.message;
  switch (error.code) {
    case "NOT_CONFIGURED":
    case "PROVIDER_ERROR":
      return "검색 서비스가 잠시 응답하지 않아요. 잠시 후 다시 검색해 주세요.";
    case "RATE_LIMITED":
      return "검색 요청이 잠시 몰렸어요. 잠시 후 다시 검색해 주세요.";
    default:
      return error.message;
  }
}

/**
 * 라우트 본문을 감싼다. 다른 사이트 요청과 한도를 넘은 요청은 지도 API를 부르기 전에 막는다.
 * 예상하지 못한 오류는 서버 로그에만 자세히 남기고 화면에는 일반 문구를 보낸다.
 */
export async function handleSearchRequest(
  request: Request,
  limiter: RateLimiter,
  label: string,
  run: () => Promise<Response>,
): Promise<Response> {
  if (isCrossSiteRequest(request)) return jsonFailure("FORBIDDEN", "허용되지 않은 출처의 요청입니다.");
  // 신뢰할 프록시가 기록한 IP만 쓴다. 알 수 없으면(기본) IP별 제한 없이 전체 상한만 적용한다.
  const allowed = limiter.take(clientIp(request, trustedProxyHopsFromEnv()));
  if (!allowed.ok) {
    return jsonFailure("RATE_LIMITED", "검색 요청이 너무 많습니다. 잠시 후 다시 검색해 주세요.", {
      "Retry-After": String(allowed.retryAfterSeconds),
    });
  }
  try {
    return await run();
  } catch (error) {
    console.warn(`[${label}]`, describeError(error));
    if (error instanceof SearchError) return jsonFailure(error.code, publicSearchMessage(error));
    return jsonFailure("PROVIDER_ERROR", "검색 중 오류가 났습니다. 잠시 후 다시 시도해 주세요.");
  }
}

/** 검색어 검사: 앞뒤 공백을 뺀 1~maxLength자 */
export function readQuery(value: string | null, maxLength: number): string | null {
  const query = value?.trim() ?? "";
  return query.length >= 1 && query.length <= maxLength ? query : null;
}

/** Google 세션 토큰: URL·파일명에 안전한 base64 문자(UUID 포함), 최대 64자. 형식이 다르면 쓰지 않는다. */
export function readSessionToken(value: string | null): string | null {
  return value && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}
