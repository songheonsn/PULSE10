/**
 * F-06 서버 설정. 환경 변수를 읽어 Claude 클라이언트와 호출 제한을 만든다.
 * 브라우저 번들에 들어가면 빌드가 실패하도록 server-only를 가져온다.
 *
 * 환경 변수 (.env.example 참고)
 * - ANTHROPIC_API_KEY: 없으면 AI 판단을 생략한다(ok/null, 배너 없음).
 * - ANTHROPIC_MODEL: 기본 claude-haiku-5-5. 형식이 올바르지 않으면 기본값을 쓴다.
 * - PLACE_COUNT_RATE_LIMIT_PER_MINUTE: IP당 분당 요청 수, 기본 10
 * - PLACE_COUNT_DAILY_LIMIT: 서버 인스턴스당 하루 Claude 호출 상한, 기본 300 (0이면 AI 판단 끔)
 * - PLACE_COUNT_ALLOWED_ORIGINS: 같은 호스트 외에 허용할 출처(쉼표 구분). 보통 비워 둔다.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { assessWithClaude, resolveModel } from "./claude";
import { DailyBudget, RateLimiter, ResultCache } from "./guard";
import type { PlaceCountHandlerDeps } from "./handler";

const CACHE_TTL_MS = 30 * 60_000;

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

let deps: PlaceCountHandlerDeps | null = null;

/** 서버 인스턴스마다 한 번 만든다(호출 제한·캐시를 요청 사이에 유지). */
export function getPlaceCountDeps(): PlaceCountHandlerDeps {
  if (deps) return deps;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const model = resolveModel(process.env.ANTHROPIC_MODEL);
  const dailyLimit = positiveInt(process.env.PLACE_COUNT_DAILY_LIMIT, 300);
  const client = apiKey ? new Anthropic({ apiKey }) : null;

  deps = {
    assess: client && dailyLimit > 0 ? (summary) => assessWithClaude(client, model, summary) : null,
    rateLimiter: new RateLimiter(positiveInt(process.env.PLACE_COUNT_RATE_LIMIT_PER_MINUTE, 10), 60_000),
    dailyBudget: new DailyBudget(dailyLimit),
    cache: new ResultCache(CACHE_TTL_MS),
    allowedOrigins: (process.env.PLACE_COUNT_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    // 키·요청 본문·IP는 남기지 않는다.
    log: (event) => console.info(JSON.stringify({ scope: "place-count", model, ...event })),
  };
  return deps;
}
