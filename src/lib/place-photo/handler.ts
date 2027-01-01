/**
 * POST /api/places/photo 처리 (F-02, 의존성 주입). 본문은 브라우저가 줄인 JPEG 한 장이다.
 * 이 앱 페이지의 요청인지 → 분당 제한 → 크기·형식 → 하루 상한 → AI 순으로 확인한다.
 * 사진은 저장하지 않고, 사진·읽은 장소·IP를 로그에 남기지 않는다.
 */
import { PlaceCountAiError } from "@/lib/place-count/claude";
import type { DailyBudget, RateLimiter } from "@/lib/place-count/guard";
import { isSameOrigin } from "@/lib/place-count/handler";
import type { SearchErrorCode } from "@/lib/places/types";
import { clientIp } from "@/lib/server/client-ip";
import type { ReadPhotoResult } from "./read-photo";
import { MAX_PHOTO_BYTES, type PlacePhotoResponse } from "./types";

export interface PlacePhotoDeps {
  /** 사진 읽기. API 키가 없거나 꺼 두었으면 null */
  read: ((jpeg: Uint8Array) => Promise<ReadPhotoResult>) | null;
  /** IP별 분당·하루 제한 (IP를 알 수 있을 때만) */
  ipMinuteLimiter: RateLimiter;
  ipDailyLimiter: RateLimiter;
  /** 서버 전체 분당 제한과 하루 상한 */
  globalMinuteLimiter: RateLimiter;
  dailyBudget: DailyBudget;
  trustedProxyHops: number;
  log?: (event: { outcome: string; ms: number; places?: number; input_tokens?: number; output_tokens?: number }) => void;
}

const USE_SEARCH = "장소 이름으로 검색해 주세요.";

function respond(body: PlacePhotoResponse, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
const fail = (code: SearchErrorCode, message: string, status: number) => respond({ ok: false, code, message }, status);

/** 상한을 넘는 순간 읽기를 멈춘다. 넘으면 null */
async function readBytes(request: Request): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? "0") > MAX_PHOTO_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PHOTO_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

export async function handlePlacePhotoRequest(request: Request, deps: PlacePhotoDeps): Promise<Response> {
  const started = Date.now();
  const log = (outcome: string, extra: object = {}) => deps.log?.({ outcome, ms: Date.now() - started, ...extra });

  if (!isSameOrigin(request)) return fail("FORBIDDEN", "허용되지 않은 출처의 요청입니다.", 403);
  if (!deps.read) {
    log("disabled");
    return fail("NOT_CONFIGURED", `지금은 사진으로 장소를 찾을 수 없어요. ${USE_SEARCH}`, 503);
  }
  const ip = clientIp(request, deps.trustedProxyHops);
  if ((ip !== null && !deps.ipMinuteLimiter.take(ip)) || !deps.globalMinuteLimiter.take("*")) {
    log("limit:minute");
    return fail("RATE_LIMITED", "사진 요청이 잠시 몰렸어요. 잠시 후 다시 시도해 주세요.", 429);
  }

  let bytes: Uint8Array | null;
  try {
    bytes = await readBytes(request);
  } catch {
    return fail("BAD_REQUEST", "사진을 받지 못했어요. 다시 시도해 주세요.", 400);
  }
  if (!bytes) return fail("BAD_REQUEST", "사진이 너무 커요. 장소가 나온 부분만 잘라서 넣어 주세요.", 413);
  if (!isJpeg(bytes)) return fail("BAD_REQUEST", "읽을 수 없는 사진이에요. 다른 사진을 넣어 주세요.", 400);

  if ((ip !== null && !deps.ipDailyLimiter.take(ip)) || !deps.dailyBudget.take()) {
    log("limit:day");
    return fail("RATE_LIMITED", `오늘은 사진으로 더 찾을 수 없어요. ${USE_SEARCH}`, 429);
  }
  try {
    const { places, usage } = await deps.read(bytes);
    log("ai", { places: places.length, ...usage });
    return respond({ ok: true, places });
  } catch (error) {
    log(`ai_error:${error instanceof PlaceCountAiError ? error.code : "unknown"}`);
    return fail("PROVIDER_ERROR", `사진을 읽지 못했어요. 잠시 후 다시 시도하거나 ${USE_SEARCH}`, 502);
  }
}
