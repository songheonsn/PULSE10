/**
 * F-06 POST /api/place-count 처리 (Web Request/Response, 의존성 주입).
 *
 * 브라우저는 요약(PlaceCountSummary)만 보낸다. 프롬프트·모델·출력 형식은 서버에 고정되어 있어
 * 요청으로 바꿀 수 없다. 처리 순서:
 * 1. 같은 출처(이 앱 페이지)에서 보낸 JSON 요청인지 확인한다. 판단 API는 앱 페이지만 부르므로 다른 출처는 받지 않는다.
 * 2. 클라이언트 IP를 알 수 있으면 IP별 요청 수를 제한한다.
 * 3. 본문을 읽으며 크기 상한을 넘는 순간 멈추고, 요약을 엄격하게 검증·정규화한다.
 * 4. 같은 요약의 결과가 캐시에 있으면 돌려주고, 처리 중이면 그 결과를 기다린다.
 * 5. 실제로 Claude를 부를 때만 IP별 하루 상한, 서버 전체 분당 상한, 서버 전체 하루 상한을 차례로 쓴다.
 *
 * 클라이언트 IP: X-Forwarded-For는 클라이언트가 임의로 넣을 수 있으므로, 신뢰할 프록시 수(trustedProxyHops)가
 * 설정된 경우에만 그 프록시가 붙인 값을 쓴다. 알 수 없으면 IP별 제한을 건너뛰고(모든 사용자를 한 버킷에 넣지 않는다)
 * 서버 전체 상한으로 비용을 막는다.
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
  /** IP별 요청 수 제한 (IP를 알 수 있을 때만) */
  ipRateLimiter: RateLimiter;
  /** IP별 하루 Claude 호출 제한 (IP를 알 수 있을 때만, 캐시 적중은 세지 않음) */
  ipDailyLimiter: RateLimiter;
  /** 서버 전체 분당 Claude 호출 제한 (캐시 적중은 세지 않음) */
  globalMinuteLimiter: RateLimiter;
  /** 서버 전체 하루 Claude 호출 상한 */
  dailyBudget: DailyBudget;
  cache: ResultCache;
  /**
   * 앞단에서 X-Forwarded-For에 주소를 덧붙이는 신뢰할 프록시 수. 0이면 X-Forwarded-For를 쓰지 않는다.
   * 예: Vercel·로드밸런서 하나 뒤면 1
   */
  trustedProxyHops?: number;
  /** 키·본문·IP를 담지 않는 요약 로그 */
  log?: (event: PlaceCountLogEvent) => void;
  now?: () => number;
}

const NONE: PlaceCountAssessment = { status: "ok", message: null };
const GLOBAL_KEY = "*";

class LimitExceededError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "LimitExceededError";
    this.code = code;
  }
}

class BodyTooLargeError extends Error {}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function fail(error: string, status: number): Response {
  return json({ error }, status);
}

/**
 * 이 앱 페이지에서 보낸 요청인지. Origin이 없거나 다른 호스트면 거절한다.
 * 브라우저가 Sec-Fetch-Site를 보내면 same-origin이어야 한다.
 */
export function isSameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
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

/**
 * 신뢰할 프록시가 기록한 클라이언트 IP. 알 수 없으면 null.
 * X-Forwarded-For는 "클라이언트, 프록시1, 프록시2…" 순서로 쌓인다. 클라이언트가 앞쪽에 임의 값을 넣을 수 있으므로
 * 뒤에서 trustedProxyHops번째 값(가장 바깥 신뢰 프록시가 본 주소)만 쓴다.
 */
export function clientIp(request: Request, trustedProxyHops = 0): string | null {
  if (trustedProxyHops < 1) return null;
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (chain.length < trustedProxyHops) return null;
  return chain[chain.length - trustedProxyHops] || null;
}

/** 본문을 읽으며 상한을 넘는 순간 멈춘다. Content-Length가 크면 읽지 않는다. */
async function readBody(request: Request, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new BodyTooLargeError();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function summaryKey(summary: PlaceCountSummary): string {
  return createHash("sha256").update(JSON.stringify(summary)).digest("hex");
}

export async function handlePlaceCountRequest(request: Request, deps: PlaceCountHandlerDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  const log = (outcome: string, extra: Omit<PlaceCountLogEvent, "outcome" | "ms"> = {}) =>
    deps.log?.({ outcome, ms: now() - started, ...extra });

  if (!isSameOrigin(request)) {
    log("forbidden_origin");
    return fail("FORBIDDEN", 403);
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return fail("UNSUPPORTED_MEDIA_TYPE", 415);
  }
  const ip = clientIp(request, deps.trustedProxyHops);
  if (ip !== null && !deps.ipRateLimiter.take(ip)) {
    log("rate_limited_client");
    return fail("RATE_LIMITED", 429);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(await readBody(request));
  } catch (error) {
    if (error instanceof BodyTooLargeError) return fail("PAYLOAD_TOO_LARGE", 413);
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
      // 실제 호출 직전에만 센다. 같은 요약이 처리 중이면 여기까지 오지 않는다.
      if (ip !== null && !deps.ipDailyLimiter.take(ip)) throw new LimitExceededError("CLIENT_DAILY_LIMIT");
      if (!deps.globalMinuteLimiter.take(GLOBAL_KEY)) throw new LimitExceededError("GLOBAL_RATE_LIMITED");
      if (!deps.dailyBudget.take()) throw new LimitExceededError("DAILY_LIMIT");
      const result = await assess(summary);
      log("ai", result.usage ?? {});
      return result.assessment;
    });
    return json({ assessment, source: "ai" } satisfies PlaceCountResponseBody);
  } catch (error) {
    if (error instanceof LimitExceededError) {
      log(`limit:${error.code}`);
      return fail(error.code, 429);
    }
    const code = error instanceof PlaceCountAiError ? error.code : "unknown";
    log(`ai_error:${code}`);
    return fail("AI_UNAVAILABLE", 503);
  }
}
