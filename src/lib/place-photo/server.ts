/**
 * 사진에서 장소 읽기의 서버 설정 (F-02). 키·모델·프록시 설정은 F-06과 같은 환경 변수를 쓴다.
 * - ANTHROPIC_API_KEY: 없으면 사진으로 찾을 수 없다고 안내한다.
 * - PLACE_PHOTO_DAILY_LIMIT: 서버 인스턴스당 하루 상한, 기본 500 (0이면 끔)
 * - PLACE_PHOTO_CLIENT_DAILY_LIMIT: IP당 하루 상한, 기본 60 (IP를 알 때만)
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { resolveModel } from "@/lib/place-count/claude";
import { DailyBudget, RateLimiter } from "@/lib/place-count/guard";
import { nonNegativeInt } from "@/lib/place-count/server";
import { trustedProxyHopsFromEnv } from "@/lib/server/client-ip";
import type { PlacePhotoDeps } from "./handler";
import { readPhotoWithClaude } from "./read-photo";
import { MAX_PHOTOS } from "./types";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let deps: PlacePhotoDeps | null = null;

/** 서버 인스턴스마다 한 번 만든다(호출 제한을 요청 사이에 유지). */
export function getPlacePhotoDeps(): PlacePhotoDeps {
  if (deps) return deps;
  const env = process.env;
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  const model = resolveModel(env.ANTHROPIC_MODEL);
  const dailyLimit = nonNegativeInt(env.PLACE_PHOTO_DAILY_LIMIT, 500);
  const client = apiKey && dailyLimit > 0 ? new Anthropic({ apiKey }) : null;
  deps = {
    read: client ? (jpeg) => readPhotoWithClaude(client, model, jpeg) : null,
    ipMinuteLimiter: new RateLimiter(2 * MAX_PHOTOS, MINUTE),
    ipDailyLimiter: new RateLimiter(nonNegativeInt(env.PLACE_PHOTO_CLIENT_DAILY_LIMIT, 60), DAY),
    globalMinuteLimiter: new RateLimiter(60, MINUTE),
    dailyBudget: new DailyBudget(dailyLimit),
    trustedProxyHops: trustedProxyHopsFromEnv(),
    log: (event) => console.info(JSON.stringify({ scope: "place-photo", model, ...event })),
  };
  return deps;
}
