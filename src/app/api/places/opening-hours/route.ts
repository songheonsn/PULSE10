/**
 * POST /api/places/opening-hours (F-05·F-14)
 * 담은 국내 장소의 여행 날짜별 운영시간을 한국관광공사 정보에서 찾는다. 비밀 키는 이 서버에서만 쓴다.
 * 요청: OpeningHoursRequest, 응답: OpeningHoursResponse (@/lib/places/opening-hours-types)
 */
import { unstable_cache } from "next/cache";
import type { OpeningHoursPlace } from "@/lib/places/opening-hours-types";
import { getOpeningHours, readOpeningHoursRequest } from "@/lib/places/server/opening-hours-service";
import { RateLimiter } from "@/lib/places/server/request-guard";
import { handleSearchRequest, jsonFailure, jsonOk } from "@/lib/places/server/route-helpers";
import { isDevSearchMode } from "@/lib/places/server/search-service";
import { fetchTourHoursText } from "@/lib/places/server/tour-api";

/** 동선 만들기 한 번에 한 번 부른다. */
const limiter = new RateLimiter({ windowMs: 60_000, perClient: 20, total: 200 });

/** 관광공사 하루 한도(1,000건)를 아끼려고 원문을 서버 인스턴스끼리도 하루 동안 나눠 쓴다. 실패(예외)는 저장되지 않는다. */
function loadHoursText(place: OpeningHoursPlace) {
  const key = [place.name, place.lat.toFixed(5), place.lng.toFixed(5)];
  return unstable_cache(() => fetchTourHoursText(place), ["tour-hours", ...key], { revalidate: 24 * 60 * 60 })();
}

export async function POST(request: Request) {
  return handleSearchRequest(request, limiter, "opening-hours", async () => {
    const input = readOpeningHoursRequest(await request.json().catch(() => null));
    if (!input) return jsonFailure("BAD_REQUEST", "장소나 여행 날짜가 올바르지 않습니다.");
    // 개발용 목록의 장소는 실제 장소가 아니므로 조회하지 않고 원래 값을 쓴다.
    if (isDevSearchMode()) return jsonOk({ hours: {} });
    return jsonOk({ hours: await getOpeningHours(input, loadHoursText) });
  });
}
