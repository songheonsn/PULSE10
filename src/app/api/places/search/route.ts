/**
 * GET /api/places/search?q=검색어&name=여행지&lat=위도&lng=경도 (F-02, S2·S4 공통)
 * 여행지 좌표로 제공자를 골라(국내 카카오, 해외 Google) 장소를 찾고 공통 Place 형태로 돌려준다.
 * 비밀 키는 이 서버에서만 쓴다. 응답: PlaceSearchResponse (@/lib/places/types)
 */
import type { NextRequest } from "next/server";
import { RateLimiter } from "@/lib/places/server/request-guard";
import { handleSearchRequest, jsonFailure, jsonOk, readQuery } from "@/lib/places/server/route-helpers";
import { searchPlacesOnServer } from "@/lib/places/server/search-service";
import { MAX_QUERY_LENGTH } from "@/lib/places/types";

/** 클라이언트별 1분 30회, 전체 1분 300회 (입력 디바운스 후 기준으로 넉넉한 값) */
const limiter = new RateLimiter({ windowMs: 60_000, perClient: 30, total: 300 });

function readCoordinate(value: string | null, limit: number): number | null {
  if (value === null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

export async function GET(request: NextRequest) {
  return handleSearchRequest(request, limiter, "place-search", async () => {
    const params = request.nextUrl.searchParams;
    const query = readQuery(params.get("q"), MAX_QUERY_LENGTH);
    const lat = readCoordinate(params.get("lat"), 90);
    const lng = readCoordinate(params.get("lng"), 180);
    const name = params.get("name")?.trim().slice(0, 100) ?? "";
    if (!query) return jsonFailure("BAD_REQUEST", `검색어를 1~${MAX_QUERY_LENGTH}자로 입력해 주세요.`);
    if (lat === null || lng === null) return jsonFailure("BAD_REQUEST", "여행지 좌표가 올바르지 않습니다.");

    const { source, places } = await searchPlacesOnServer(query, { name, lat, lng });
    return jsonOk({ source, places });
  });
}
