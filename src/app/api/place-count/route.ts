/**
 * F-06 AI 장소 수 판단 API. 브라우저는 장소 수 요약만 보내고, Claude 호출은 서버에서만 한다.
 * 처리 내용은 @/lib/place-count/handler 참고.
 */
import { handlePlaceCountRequest } from "@/lib/place-count/handler";
import { getPlaceCountDeps } from "@/lib/place-count/server";

export async function POST(request: Request): Promise<Response> {
  return handlePlaceCountRequest(request, getPlaceCountDeps());
}
