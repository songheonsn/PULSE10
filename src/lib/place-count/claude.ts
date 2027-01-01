/**
 * F-06 Claude 호출 (서버 전용). 공식 SDK @anthropic-ai/sdk의 Messages API와 Structured Outputs를 쓴다.
 *
 * 클라이언트는 호출부(server.ts)가 만들어 넘긴다. 테스트는 같은 형태의 가짜 클라이언트를 넘긴다.
 * 실패는 모두 PlaceCountAiError(code)로 바꿔 던지고, 핸들러가 ok/null로 처리한다.
 * 오류 메시지·응답 본문·키는 로그나 응답에 그대로 싣지 않는다.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { PlaceCountAssessment } from "@/types";
import { OUTPUT_SCHEMA, SYSTEM_PROMPT, buildUserMessage } from "./prompt";
import type { PlaceCountSummary } from "./types";
import { parseAssessmentOutput } from "./validate";

export const DEFAULT_MODEL = "claude-haiku-5-5";
/** 응답 상한. 적응형 사고 토큰도 여기에 포함된다. */
export const MAX_OUTPUT_TOKENS = 2048;
/** 한 번의 요청 시간 제한 (밀리초) */
export const REQUEST_TIMEOUT_MS = 8_000;
/** SDK 자동 재시도 횟수 (429·5xx·연결 오류만 재시도한다) */
export const MAX_RETRIES = 1;

export type PlaceCountAiErrorCode =
  | "refusal"
  | "incomplete"
  | "invalid_output"
  | "auth"
  | "rate_limited"
  | "timeout"
  | "network"
  | "server"
  | "bad_request"
  | "unknown";

export class PlaceCountAiError extends Error {
  readonly code: PlaceCountAiErrorCode;

  constructor(code: PlaceCountAiErrorCode) {
    super(`place-count AI failed: ${code}`);
    this.code = code;
    this.name = "PlaceCountAiError";
  }
}

/** 호출에 필요한 SDK 클라이언트 부분 */
export type MessagesClient = Pick<Anthropic, "messages">;

/** 환경 변수 모델 값을 확인한다. 형식이 이상하면 기본 모델을 쓴다. */
export function resolveModel(value: string | undefined): string {
  const model = value?.trim();
  return model && /^claude-[a-z0-9][a-z0-9.-]{0,63}$/.test(model) ? model : DEFAULT_MODEL;
}

export function toAiError(error: unknown): PlaceCountAiError {
  if (error instanceof PlaceCountAiError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new PlaceCountAiError("auth");
  }
  if (error instanceof Anthropic.RateLimitError) return new PlaceCountAiError("rate_limited");
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new PlaceCountAiError("timeout");
  if (error instanceof Anthropic.APIConnectionError) return new PlaceCountAiError("network");
  if (error instanceof Anthropic.InternalServerError) return new PlaceCountAiError("server");
  if (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError) {
    return new PlaceCountAiError("bad_request");
  }
  if (error instanceof Anthropic.APIError && error.status === 529) return new PlaceCountAiError("server");
  return new PlaceCountAiError("unknown");
}

export interface ClaudeAssessResult {
  assessment: PlaceCountAssessment;
  usage: { input_tokens: number; output_tokens: number };
}

/** 검증된 요약 하나로 Claude에 장소 수 판단을 요청한다. */
export async function assessWithClaude(
  client: MessagesClient,
  model: string,
  summary: PlaceCountSummary,
  signal?: AbortSignal,
): Promise<ClaudeAssessResult> {
  let response: Anthropic.Message;
  try {
    response = await client.messages.create(
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: buildUserMessage(summary) }],
        output_config: {
          // 단순 분류라 낮은 노력으로 충분하다(비용·지연 절감).
          effort: "low",
          format: { type: "json_schema", schema: OUTPUT_SCHEMA },
        },
      },
      { timeout: REQUEST_TIMEOUT_MS, maxRetries: MAX_RETRIES, signal },
    );
  } catch (error) {
    throw toAiError(error);
  }

  if (response.stop_reason === "refusal") throw new PlaceCountAiError("refusal");
  if (response.stop_reason !== "end_turn") throw new PlaceCountAiError("incomplete");

  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  const assessment = parseAssessmentOutput(text);
  if (!assessment) throw new PlaceCountAiError("invalid_output");

  return {
    assessment,
    usage: { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens },
  };
}
