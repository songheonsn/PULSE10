/**
 * POST /api/travel/legs 처리. 서버 전용.
 * 출처 확인 → 분당 요청 제한 → 본문 검증 → 하루 과금 단위 예산 확인 → 조회 → TravelLegsResponse.
 * 응답은 브라우저·중간 캐시에 남기지 않는다(no-store).
 */
import { LOCAL_DATE_TIME } from "../local-date-time";
import { estimateDevLeg } from "../dev-estimate";
import {
  MAX_PAIRS,
  MAX_POINTS,
  TRAVEL_MODE_REQUESTS,
  type TravelErrorCode,
  type TravelLegsFailure,
  type TravelLegsRequest,
  type TravelLegsSuccess,
  type TravelModeRequest,
} from "../types";
import { readTravelConfig, type TravelConfig } from "./config";
import { ApiDailyQuota, clientIp, DailyBudget, isCrossSiteRequest, readBodyLimited, Semaphore, WindowLimiter, type QuotaApi } from "./limits";
import { resolveLegs } from "./resolver";
import { LIMIT_MESSAGE, TravelServiceError } from "./upstream";

const STATUS: Record<TravelErrorCode, number> = {
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  RATE_LIMITED: 429,
  UNSUPPORTED_MODE: 422,
  NOT_CONFIGURED: 503,
  PROVIDER_ERROR: 502,
};

const NO_STORE = { "Cache-Control": "no-store" };
/** 본문 크기 상한(바이트). 좌표 25개·구간 160개면 10KB 안쪽이다. */
const MAX_BODY_BYTES = 32_000;

const QUOTA_MESSAGE: Record<QuotaApi, string> = {
  kakao_transit: "오늘 쓸 수 있는 대중교통 이동시간 조회 횟수를 모두 썼어요. 내일 다시 시도해 주세요.",
  kakao_walk: "오늘 쓸 수 있는 도보 이동시간 조회 횟수를 모두 썼어요. 내일 다시 시도해 주세요.",
};

const quotaLimit = (limits: TravelConfig["limits"], quota: QuotaApi) =>
  quota === "kakao_transit" ? limits.kakaoTransitDaily : limits.kakaoWalkDaily;

/** 이 서버가 직접 정한 한도 안내. 응답에 그대로 보내도 되는 문구다. */
const OWN_LIMIT_MESSAGES: ReadonlySet<string> = new Set([LIMIT_MESSAGE, ...Object.values(QUOTA_MESSAGE)]);

/** 키 설정·제공자 응답 문제처럼 사용자가 고칠 수 없는 실패의 응답 문구 */
const UNAVAILABLE_MESSAGE = "이동시간을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";

/**
 * 조회 중 실패(TravelServiceError)를 응답에 보낼 문구로 바꾼다. 코드는 그대로 둔다.
 * 원문은 제공자 이름·HTTP 상태·제공자 오류 코드·환경 변수명을 담을 수 있어 서버 로그에만 남긴다.
 */
export function publicFailureMessage(error: TravelServiceError): string {
  if (error.code === "RATE_LIMITED") {
    return OWN_LIMIT_MESSAGES.has(error.message)
      ? error.message
      : "이동시간 조회가 잠시 몰렸어요. 잠시 후 다시 시도해 주세요.";
  }
  return UNAVAILABLE_MESSAGE;
}

export function failure(code: TravelErrorCode, message: string, headers: Record<string, string> = {}): Response {
  const body: TravelLegsFailure = { ok: false, code, message };
  return Response.json(body, { status: STATUS[code], headers: { ...NO_STORE, ...headers } });
}

/** 본문을 검사해 요청으로 바꾼다. 잘못되면 오류 문구 */
export function parseTravelLegsRequest(value: unknown): TravelLegsRequest | string {
  const v = value as Partial<TravelLegsRequest> | null;
  if (!v || typeof v !== "object") return "요청 본문이 JSON 객체가 아니에요.";
  const { points, pairs, departure, quality, mode } = v;
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_POINTS) {
    return `좌표는 2~${MAX_POINTS}개여야 해요.`;
  }
  const validPoint = (p: unknown) => {
    const q = p as { lat?: unknown; lng?: unknown } | null;
    return (
      !!q &&
      typeof q.lat === "number" &&
      typeof q.lng === "number" &&
      Number.isFinite(q.lat) &&
      Number.isFinite(q.lng) &&
      Math.abs(q.lat) <= 90 &&
      Math.abs(q.lng) <= 180
    );
  };
  if (!points.every(validPoint)) return "좌표 형식이 올바르지 않아요.";
  if (!Array.isArray(pairs) || pairs.length < 1 || pairs.length > MAX_PAIRS) return `구간은 1~${MAX_PAIRS}개여야 해요.`;
  const validPair = (pair: unknown) =>
    Array.isArray(pair) &&
    pair.length === 2 &&
    pair.every((i) => Number.isInteger(i) && i >= 0 && i < points.length) &&
    pair[0] !== pair[1];
  if (!pairs.every(validPair)) return "구간 번호가 올바르지 않아요.";
  if (typeof departure !== "string" || !LOCAL_DATE_TIME.test(departure)) return "출발 일시는 YYYY-MM-DDTHH:MM 형식이어야 해요.";
  if (quality !== "plan" && quality !== "exact") return "quality는 plan 또는 exact여야 해요.";
  if (mode !== undefined && !TRAVEL_MODE_REQUESTS.includes(mode as TravelModeRequest)) {
    return "mode는 auto, walk, transit, car 중 하나여야 해요.";
  }
  return {
    points: points.map((p) => ({ lat: p.lat, lng: p.lng })),
    pairs: pairs.map(([a, b]) => [a, b] as [number, number]),
    departure,
    quality,
    mode: mode ?? "auto",
  };
}

export interface TravelHandlerDeps {
  config?: TravelConfig;
  fetch?: typeof fetch;
  now?: () => number;
  minuteLimiter: WindowLimiter;
  budget: DailyBudget;
  /** 카카오맵 API별 하루 상한 */
  apiQuota: ApiDailyQuota;
  semaphore: Semaphore;
  timeoutMs?: number;
}

/** 라우트가 프로세스 동안 함께 쓰는 제한 상태 */
export function createTravelHandlerState(now: () => number = Date.now) {
  return {
    minuteLimiter: new WindowLimiter(60_000, now),
    budget: new DailyBudget(now),
    apiQuota: new ApiDailyQuota(now),
    semaphore: new Semaphore(() => readTravelConfig().limits.concurrency),
  };
}

export async function handleTravelLegs(request: Request, deps: TravelHandlerDeps): Promise<Response> {
  const config = deps.config ?? readTravelConfig();
  const { limits } = config;
  const now = deps.now ?? Date.now;

  if (isCrossSiteRequest(request, limits.trustedProxyHops)) return failure("FORBIDDEN", "허용되지 않은 출처의 요청이에요.");
  const ip = clientIp(request, limits.trustedProxyHops);
  const allowed = deps.minuteLimiter.take(ip, limits.clientPerMinute, limits.globalPerMinute);
  if (!allowed.ok) {
    return failure("RATE_LIMITED", "이동시간 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.", {
      "Retry-After": String(allowed.retryAfterSeconds),
    });
  }

  // 바이트 단위 상한을 두고 읽는다. 넘으면 나머지는 읽지 않는다.
  const text = await readBodyLimited(request, MAX_BODY_BYTES).catch(() => "");
  if (text === null) return failure("BAD_REQUEST", "요청 본문이 너무 커요.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return failure("BAD_REQUEST", "요청 본문이 JSON이 아니에요.");
  }
  const parsed = parseTravelLegsRequest(json);
  if (typeof parsed === "string") return failure("BAD_REQUEST", parsed);

  if (config.devEstimates) {
    // 개발 서버 전용. 실제 경로가 아니므로 source를 dev_estimate로 표시한다.
    const body: TravelLegsSuccess = {
      ok: true,
      source: "dev_estimate",
      legs: parsed.pairs.map(([i, j]) => ({
        ...estimateDevLeg(parsed.points[i], parsed.points[j]),
        provider: "dev",
        basis: "time_independent",
      })),
      usage: { upstream_requests: 0, billable_units: 0, deduplicated: 0 },
    };
    return Response.json(body, { headers: NO_STORE });
  }

  // 예산이 요청 구간 수보다 적으면 외부 API를 부르기 전에 막는다(대체 수단 조회로 조금 더 쓸 수 있다).
  if (deps.budget.remaining(ip, limits.clientDailyUnits, limits.dailyUnits) < parsed.pairs.length) {
    return failure("RATE_LIMITED", LIMIT_MESSAGE);
  }

  const usage = { upstream_requests: 0, billable_units: 0, deduplicated: 0 };
  try {
    const { legs, deduplicated } = await resolveLegs(parsed, {
      config,
      now: new Date(now()),
      ctx: {
        fetch: deps.fetch ?? fetch,
        semaphore: deps.semaphore,
        timeoutMs: deps.timeoutMs ?? 10_000,
        countRequest: () => {
          usage.upstream_requests += 1;
        },
        charge: (units, quota) => {
          if (quota && !deps.apiQuota.canTake(quota, units, quotaLimit(limits, quota))) return QUOTA_MESSAGE[quota];
          if (!deps.budget.take(ip, units, limits.clientDailyUnits, limits.dailyUnits)) return LIMIT_MESSAGE;
          if (quota) deps.apiQuota.take(quota, units);
          usage.billable_units += units;
          return null;
        },
      },
    });
    usage.deduplicated = deduplicated;
    const body: TravelLegsSuccess = { ok: true, source: "live", legs, usage };
    return Response.json(body, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof TravelServiceError) {
      // 운영자가 원인(키 이름·제공자 응답)을 알 수 있게 원문은 서버 로그에 남긴다.
      if (!OWN_LIMIT_MESSAGES.has(error.message)) console.warn("[travel-legs]", error.code, error.message);
      return failure(error.code, publicFailureMessage(error));
    }
    console.warn("[travel-legs] 예상하지 못한 오류", error instanceof Error ? error.message : error);
    return failure("PROVIDER_ERROR", UNAVAILABLE_MESSAGE);
  }
}
