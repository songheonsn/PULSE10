/**
 * GET /api/cities/resolve?id=Google장소ID&session=세션토큰 (F-01, S1)
 * Google 자동완성으로 고른 해외 여행지의 이름·좌표(CitySelection)를 돌려준다. 응답: CityResolveResponse
 */
import type { NextRequest } from "next/server";
import { RateLimiter } from "@/lib/places/server/request-guard";
import { handleSearchRequest, jsonFailure, jsonOk, readSessionToken } from "@/lib/places/server/route-helpers";
import { resolveCityOnServer } from "@/lib/places/server/search-service";

const limiter = new RateLimiter({ windowMs: 60_000, perClient: 20, total: 200 });

export async function GET(request: NextRequest) {
  return handleSearchRequest(request, limiter, "city-resolve", async () => {
    const params = request.nextUrl.searchParams;
    const id = params.get("id")?.trim() ?? "";
    // Google 장소 ID는 URL에 안전한 문자로만 이뤄진다.
    if (!/^[A-Za-z0-9_-]{1,300}$/.test(id)) return jsonFailure("BAD_REQUEST", "여행지 ID가 올바르지 않습니다.");
    const city = await resolveCityOnServer(id, readSessionToken(params.get("session")));
    return jsonOk({ city });
  });
}
