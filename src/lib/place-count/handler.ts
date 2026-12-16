/**
 * F-06 POST /api/place-count 처리 (Web Request/Response, 의존성 주입).
 *
 * 브라우저는 요약(PlaceCountSummary)만 보낸다. 프롬프트·모델·출력 형식은 서버에 고정되어 있어
 * 요청으로 바꿀 수 없다. 처리 순서:
 * 1. 같은 출처 요청인지, JSON인지, 본문 크기가 상한 안인지 확인한다.
 * 2. IP별 호출 제한을 확인한다.
 * 3. 요약을 엄격하게 검증·정규화한다.
 * 4. 같은 요약의 결과가 캐시에 있으면 돌려주고, 처리 중이면 그 결과를 기다린다.
 * 5. 하루 호출 상한 안이면 Claude를 부른다.
 *
 * 성공 응답: 200 { assessment: { status, message }, source: "ai" | "cache" | "disabled" }
 * 실패 응답: 4xx/5xx { error: 코드 }. 브라우저는 성공이 아니면 ok/null로 처리해 배너를 숨긴다.
 */
import { createHash } from "node:crypto";
import type { PlaceCountAssessment } from "@/types";
import { PlaceCountAiError } from "./claude";
import type { DailyBudget, RateLimiter, ResultCache } from "./guard";
import { MAX_BODY_BYTES, type PlaceCountSummary } from "./types";
import { parseSummary } from "./validate";

export type PlaceCountSource = "ai" | "cache" | "disabled";

export interface PlaceCountResponseBody {
  assessment: PlaceCountAssessment;
  source: PlaceCountSource;
}

export interface PlaceCountLogEvent {
  outcome: string;
  ms: number;
  input_tokens?: number;
  output_tokens?: number;
}

export interface PlaceCountHandlerDeps {
  /** Claude 판단 함수. API 키가 없으면 null(판단 생략 → ok/null) */
  assess:
    | ((summary: PlaceCountSummary) => Promise<{
        assessment: PlaceCountAssessment;
        usage?: { input_tokens: number; output_tokens: number };
      }>)
    | null;
  rateLimiter: RateLimiter;
  dailyBudget: DailyBudget;
  cache: ResultCache;
  /** 추가로 허용할 출처 (예: https://pulse10.example) */
  allowedOrigins?: readonly string[];
  /** 키·본문·IP를 담지 않는 요약 로그 */
  log?: (event: PlaceCountLogEvent) => void;
  now?: () => number;
}

const NONE: PlaceCountAssessment = { status: "ok", message: null };

class BudgetExceededError extends Error {
  constructor() {
    super("daily budget exceeded");
    this.name = "BudgetExceededError";
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function fail(error: string, status: number): Response {
  return json({ error }, status);
}

/** 브라우저가 같은 사이트에서 보낸 요청인지. Origin이 없으면 거절한다. */
export function isSameOrigin(request: Request, allowedOrigins: readonly string[] = []): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (allowedOrigins.includes(origin)) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [request.headers.get("x-forwarded-host"), request.headers.get("host")]
    .flatMap((h) => (h ? h.split(",").map((s) => s.trim()) : []))
    .filter(Boolean);
  return hosts.includes(originHost);
}

/** 호출 제한 키. 신뢰할 수 있는 프록시 뒤에 있을 때만 X-Forwarded-For가 의미 있다. */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return null;
  const text = await request.text();
  return new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES ? null : text;
}

export function summaryKey(summary: PlaceCountSummary): string {
  return createHash("sha256").update(JSON.stringify(summary)).digest("hex");
}

export async function handlePlaceCountRequest(request: Request, deps: PlaceCountHandlerDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  const log = (outcome: string, extra: Omit<PlaceCountLogEvent, "outcome" | "ms"> = {}) =>
    deps.log?.({ outcome, ms: now() - started, ...extra });

  if (!isSameOrigin(request, deps.allowedOrigins)) {
    log("forbidden_origin");
    return fail("FORBIDDEN", 403);
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return fail("UNSUPPORTED_MEDIA_TYPE", 415);
  }
  if (!deps.rateLimiter.take(clientKey(request))) {
    log("rate_limited_client");
    return fail("RATE_LIMITED", 429);
  }

  const body = await readBody(request);
  if (body === null) return fail("PAYLOAD_TOO_LARGE", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return fail("INVALID_JSON", 400);
  }
  const summary = parseSummary(raw);
  if (!summary) {
    log("invalid_summary");
    return fail("INVALID_SUMMARY", 400);
  }

  const assess = deps.assess;
  if (!assess) {
    log("disabled");
    return json({ assessment: NONE, source: "disabled" } satisfies PlaceCountResponseBody);
  }

  const key = summaryKey(summary);
  const cached = deps.cache.get(key);
  if (cached) {
    log("cache");
    return json({ assessment: cached, source: "cache" } satisfies PlaceCountResponseBody);
  }

  try {
    const assessment = await deps.cache.getOrLoad(key, async () => {
      if (!deps.dailyBudget.take()) throw new BudgetExceededError();
      const result = await assess(summary);
      log("ai", result.usage ?? {});
      return result.assessment;
    });
    return json({ assessment, source: "ai" } satisfies PlaceCountResponseBody);
  } catch (error) {
    if (error instanceof BudgetExceededError) {
      log("daily_budget_exceeded");
      return fail("DAILY_LIMIT", 429);
    }
    const code = error instanceof PlaceCountAiError ? error.code : "unknown";
    log(`ai_error:${code}`);
    return fail("AI_UNAVAILABLE", 503);
  }
}
