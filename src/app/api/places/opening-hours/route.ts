/**
 * POST /api/places/opening-hours (F-05·F-14)
 * 담은 국내 장소의 여행 날짜별 운영시간을 한국관광공사 정보에서 찾는다. 비밀 키는 이 서버에서만 쓴다.
 * 요청: OpeningHoursRequest, 응답: OpeningHoursResponse (@/lib/places/opening-hours-types)
 */
import { unstable_cache } from "next/cache";
import type { OpeningHoursPlace } from "@/lib/places/opening-hours-types";
import { getOpeningHours, readOpeningHoursRequest } from "@/lib/places/server/opening-hours-service";
import { SearchError } from "@/lib/places/server/providers";
import { RateLimiter } from "@/lib/places/server/request-guard";
import { handleSearchRequest, jsonFailure, jsonOk } from "@/lib/places/server/route-helpers";
import { isDevSearchMode } from "@/lib/places/server/search-service";
import { fetchTourHoursText } from "@/lib/places/server/tour-api";
import { clientIp, trustedProxyHopsFromEnv } from "@/lib/server/client-ip";

/** 동선 만들기 한 번에 한 번 부른다. */
const limiter = new RateLimiter({ windowMs: 60_000, perClient: 20, total: 200 });

/**
 * 관광공사를 실제로 부르는 장소 수(캐시에 있는 곳은 세지 않는다). 한 곳에 1~2건을 쓰므로 요청 수만으로는 하루 한도를 지키지 못한다.
 * 넘으면 그 장소만 조회하지 않고 나머지는 돌려준다. 전체 호출 상한은 tour-api가 센다.
 */
const lookups = new RateLimiter({ windowMs: 60 * 60_000, perClient: 120, total: 400 });

/** 관광공사 하루 한도(1,000건)를 아끼려고 원문을 서버 인스턴스끼리도 하루 동안 나눠 쓴다. 실패(예외)는 저장되지 않는다. */
function loadHoursText(place: OpeningHoursPlace, client: string | null) {
  const key = [place.name, place.lat.toFixed(5), place.lng.toFixed(5)];
  return unstable_cache(
    async () => {
      if (!lookups.take(client).ok) throw new SearchError("RATE_LIMITED", "운영시간을 조회하지 못했습니다.", "장소 조회 상한");
      return fetchTourHoursText(place);
    },
    ["tour-hours-v2", ...key],
    { revalidate: 24 * 60 * 60 },
  )();
}

export async function POST(request: Request) {
  return handleSearchRequest(request, limiter, "opening-hours", async () => {
    const input = readOpeningHoursRequest(await request.json().catch(() => null));
    if (!input) return jsonFailure("BAD_REQUEST", "장소나 여행 날짜가 올바르지 않습니다.");
    // 개발용 목록의 장소는 실제 장소가 아니므로 조회하지 않고 원래 값을 쓴다.
    if (isDevSearchMode()) return jsonOk({ hours: {} });
    const client = clientIp(request, trustedProxyHopsFromEnv());
    return jsonOk({ hours: await getOpeningHours(input, (place) => loadHoursText(place, client)) });
  });
}
