/**
 * GET /api/cities/search?q=검색어&session=세션토큰 (F-01, S1)
 * 국내 지명(카카오)과 해외 도시(Google 자동완성) 후보를 돌려준다. 응답: CitySearchResponse (@/lib/places/types)
 * session은 Google 자동완성 세션 토큰이다. 고른 뒤 /api/cities/resolve에 같은 값을 넘기면 한 세션으로 청구된다.
 */
import type { NextRequest } from "next/server";
import { RateLimiter } from "@/lib/places/server/request-guard";
import { handleSearchRequest, jsonFailure, jsonOk, readQuery, readSessionToken } from "@/lib/places/server/route-helpers";
import { searchCitiesOnServer } from "@/lib/places/server/search-service";
import { MAX_QUERY_LENGTH } from "@/lib/places/types";

const limiter = new RateLimiter({ windowMs: 60_000, perClient: 30, total: 300 });

export async function GET(request: NextRequest) {
  return handleSearchRequest(request, limiter, "city-search", async () => {
    const params = request.nextUrl.searchParams;
    const query = readQuery(params.get("q"), MAX_QUERY_LENGTH);
    if (!query) return jsonFailure("BAD_REQUEST", `검색어를 1~${MAX_QUERY_LENGTH}자로 입력해 주세요.`);
    const items = await searchCitiesOnServer(query, readSessionToken(params.get("session")));
    return jsonOk({ items });
  });
}
