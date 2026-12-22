/**
 * 이동시간 시험용 도구 (npm test 전용, 화면에서 쓰지 않는다). 외부 API를 부르지 않는다.
 * - fakeUpstream: 카카오모빌리티·카카오맵 대중교통·카카오맵 도보·Google Routes 응답을 흉내 내는 fetch. 엔드포인트별 호출 수·과금 단위를 센다.
 * - providerThroughHandler: 브라우저 제공자 → 서버 처리기 → 가짜 외부 API까지 실제 경로 그대로 잇는다.
 * - makeDraft: 좌표 목록으로 TripDraft를 만든다.
 */
import type { LatLng, OpeningHours, TripDraft } from "@/types";
import { distanceKm } from "./dev-estimate";
import { readTravelConfig, type TravelConfig } from "./server/config";
import { createTravelHandlerState, handleTravelLegs } from "./server/handler";
import { createRemoteTravelLegProvider, type TravelLegProvider } from "./travel-leg";

export interface UpstreamLog {
  /** 엔드포인트별 HTTP 요청 수 */
  requests: Record<string, number>;
  /** 과금 단위 합 (Google: 경로 1·행렬 요소 수, 카카오: 요청 1) */
  units: number;
  /** 받은 요청 본문·URL (검증용) */
  calls: { endpoint: string; url: string; body: Record<string, unknown> | null }[];
  maxConcurrent: number;
}

export interface FakeUpstreamOptions {
  /** 응답 지연(ms) */
  latencyMs?: number;
  /** 대중교통이 나오지 않는 출발 좌표인지 (예: 일본). 카카오맵 대중교통은 NO_RESULTS로 답한다 */
  noTransit?: (p: LatLng) => boolean;
  /** 이 엔드포인트는 HTTP 상태로 실패 */
  failWith?: Partial<Record<string, number>>;
  /** 이 엔드포인트는 HTTP 상태와 본문으로 실패 (카카오 공통 오류 { code, msg } 재현) */
  failWithBody?: Partial<Record<string, { status: number; body: unknown }>>;
  /**
   * 카카오맵 대중교통 응답을 구간별로 정한다. 없으면 거리 기반 기본 응답(3km 초과 지하철, 이하 버스).
   * 반환값이 status 문자열이면 경로 없이 그 status만 돌려준다.
   */
  kakaoTransit?: (from: LatLng, to: LatLng) => KakaoTransitFake | string | null;
  /**
   * 카카오맵 도보 응답을 구간별로 정한다. 숫자는 totalTime(초), 문자열은 경로 없이 그 status만 돌려준다.
   * 없으면 거리 기반 기본 응답(fakeMinutes.walk).
   */
  kakaoWalk?: (from: LatLng, to: LatLng) => number | string | null;
  /** 경로가 없는 구간인지 */
  noRoute?: (from: LatLng, to: LatLng) => boolean;
  /** Route Matrix 요소별 오류 status(google.rpc.Status). null이면 정상 */
  matrixStatus?: (from: LatLng, to: LatLng) => { code: number; message?: string } | null;
  /** Route Matrix 응답에서 이 목적지 번호의 요소를 뺀다 */
  matrixDropDestination?: number;
}

/** 카카오맵 대중교통 가짜 경로 하나. steps는 [종류, 초] 목록 */
export interface KakaoTransitFake {
  type: "BUS" | "SUBWAY" | "BUS_AND_SUBWAY";
  totalTime: number;
  steps?: ["BUS" | "SUBWAY" | "WALKING", number][];
}

export const KAKAO_TRANSIT_PATH = "/v2/routing/publictraffic";
export const KAKAO_WALK_PATH = "/v2/routing/walk";

/** 가짜 소요 분 (거리 기반, 결정적) */
export const fakeMinutes = {
  car: (km: number) => Math.round(3 + ((km * 1.3) / 30) * 60),
  walk: (km: number) => Math.round(((km * 1.3) / 4.8) * 60),
  transit: (km: number) => Math.round(8 + ((km * 1.3) / 20) * 60),
};

function parseXY(value: string | null): LatLng {
  const [lng, lat] = (value ?? "").split(",").map(Number);
  return { lat, lng };
}

export function fakeUpstream(options: FakeUpstreamOptions = {}): { fetch: typeof fetch; log: UpstreamLog } {
  const log: UpstreamLog = { requests: {}, units: 0, calls: [], maxConcurrent: 0 };
  let active = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    const endpoint = url.pathname;
    log.requests[endpoint] = (log.requests[endpoint] ?? 0) + 1;
    log.calls.push({ endpoint, url: url.toString(), body });
    active += 1;
    log.maxConcurrent = Math.max(log.maxConcurrent, active);
    try {
      if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));
      const fail = options.failWith?.[endpoint];
      if (fail) return json({ error: { code: fail, message: "fake failure" } }, fail);
      const failBody = options.failWithBody?.[endpoint];
      if (failBody) return json(failBody.body, failBody.status);
      const noRoute = options.noRoute ?? (() => false);

      if (endpoint === KAKAO_WALK_PATH) {
        log.units += 1;
        const q = url.searchParams;
        const from = { lat: Number(q.get("start_y")), lng: Number(q.get("start_x")) };
        const to = { lat: Number(q.get("end_y")), lng: Number(q.get("end_x")) };
        if (noRoute(from, to)) return json({ status: "ROUTE_RESULT_NOT_FOUND" });
        const custom = options.kakaoWalk?.(from, to);
        if (typeof custom === "string") return json({ status: custom });
        const seconds = custom ?? fakeMinutes.walk(distanceKm(from, to)) * 60;
        return json({ route: { properties: { totalDistance: Math.round(distanceKm(from, to) * 1300), totalTime: seconds }, legs: [] }, status: "OK" });
      }
      if (endpoint === KAKAO_TRANSIT_PATH) {
        log.units += 1;
        const q = url.searchParams;
        const from = { lat: Number(q.get("start_y")), lng: Number(q.get("start_x")) };
        const to = { lat: Number(q.get("end_y")), lng: Number(q.get("end_x")) };
        if (noRoute(from, to) || options.noTransit?.(from)) return json({ status: "NO_RESULTS", properties: { total: 0 } });
        const km = distanceKm(from, to);
        const custom = options.kakaoTransit?.(from, to);
        if (typeof custom === "string") return json({ status: custom });
        const route: KakaoTransitFake = custom ?? {
          type: km > 3 ? "SUBWAY" : "BUS",
          totalTime: fakeMinutes.transit(km) * 60,
          steps: [["WALKING", 300], [km > 3 ? "SUBWAY" : "BUS", fakeMinutes.transit(km) * 40]],
        };
        const toRoute = (r: KakaoTransitFake) => ({
          properties: { type: r.type, totalTime: r.totalTime, totalDistance: Math.round(km * 1300), transfers: 0, fare: { value: 1550 } },
          steps: (r.steps ?? []).map(([type, time]) => ({ properties: { type, time, distance: 0 }, path: { points: [] } })),
        });
        // 실제 응답처럼 더 느린 다른 경로도 함께 준다(가장 빠른 경로를 골라야 한다)
        const slower: KakaoTransitFake = { type: "BUS", totalTime: route.totalTime + 600, steps: [["BUS", route.totalTime]] };
        return json({ status: "OK", properties: { total: 2 }, routes: [toRoute(slower), toRoute(route)] });
      }

      if (endpoint === "/v1/directions" || endpoint === "/v1/future/directions") {
        log.units += 1;
        const from = parseXY(url.searchParams.get("origin"));
        const to = parseXY(url.searchParams.get("destination"));
        if (noRoute(from, to)) return json({ routes: [{ result_code: 1 }] });
        return json({ routes: [{ result_code: 0, summary: { duration: fakeMinutes.car(distanceKm(from, to)) * 60 } }] });
      }
      if (endpoint === "/v1/destinations/directions") {
        log.units += 1;
        const o = body!.origin as { x: string; y: string };
        const from = { lat: Number(o.y), lng: Number(o.x) };
        const routes = (body!.destinations as { key: string; x: string; y: string }[]).map((d) => {
          const to = { lat: Number(d.y), lng: Number(d.x) };
          return noRoute(from, to)
            ? { key: d.key, result_code: 1 }
            : { key: d.key, result_code: 0, summary: { duration: fakeMinutes.car(distanceKm(from, to)) * 60 } };
        });
        return json({ routes });
      }
      const ll = (w: { location: { latLng: { latitude: number; longitude: number } } }) => ({
        lat: w.location.latLng.latitude,
        lng: w.location.latLng.longitude,
      });
      const googleMinutes = (from: LatLng, to: LatLng, mode: string) => {
        if (noRoute(from, to)) return null;
        const km = distanceKm(from, to);
        // 한국은 Google 자동차·도보가 비어 있다(실제 응답과 같게)
        const korea = from.lat > 33 && from.lat < 38.7 && from.lng > 124.5 && from.lng < 132;
        if ((mode === "DRIVE" || mode === "WALK") && korea) return null;
        if (mode === "TRANSIT" && options.noTransit?.(from)) return null;
        return mode === "DRIVE" ? fakeMinutes.car(km) : mode === "WALK" ? fakeMinutes.walk(km) : fakeMinutes.transit(km);
      };
      if (endpoint === "/directions/v2:computeRoutes") {
        const from = ll(body!.origin as never);
        const to = ll(body!.destination as never);
        const mode = String(body!.travelMode);
        const minutes = googleMinutes(from, to, mode);
        log.units += 1; // 빈 응답도 과금될 수 있다고 보고 센다(보수적)
        if (minutes === null) return json({});
        const km = distanceKm(from, to);
        const steps =
          mode === "TRANSIT"
            ? [
                { travelMode: "WALK", staticDuration: "300s" },
                {
                  travelMode: "TRANSIT",
                  staticDuration: `${minutes * 40}s`,
                  transitDetails: { transitLine: { vehicle: { type: km > 3 ? "SUBWAY" : "BUS" } } },
                },
              ]
            : undefined;
        return json({ routes: [{ duration: `${minutes * 60}s`, legs: steps ? [{ steps }] : undefined }] });
      }
      if (endpoint === "/distanceMatrix/v2:computeRouteMatrix") {
        const origins = (body!.origins as { waypoint: never }[]).map((o) => ll(o.waypoint));
        const dests = (body!.destinations as { waypoint: never }[]).map((d) => ll(d.waypoint));
        const mode = String(body!.travelMode);
        log.units += origins.length * dests.length;
        const elements = origins.flatMap((o, oi) =>
          dests.map((d, di) => {
            const status = options.matrixStatus?.(o, d);
            // 실제 응답처럼 요소 오류에는 condition이 ROUTE_MATRIX_ELEMENT_CONDITION_UNSPECIFIED다.
            if (status) return { originIndex: oi, destinationIndex: di, status, condition: "ROUTE_MATRIX_ELEMENT_CONDITION_UNSPECIFIED" };
            const m = googleMinutes(o, d, mode);
            return m === null
              ? { originIndex: oi, destinationIndex: di, status: {}, condition: "ROUTE_NOT_FOUND" }
              : { originIndex: oi, destinationIndex: di, status: {}, condition: "ROUTE_EXISTS", duration: `${m * 60}s` };
          }),
        );
        return json(elements.filter((e) => e.destinationIndex !== options.matrixDropDestination));
      }
      return json({ error: "unknown endpoint" }, 404);
    } finally {
      active -= 1;
    }
  }) as typeof fetch;
  return { fetch: fetcher, log };
}

/** 키가 있는 기본 시험 설정 (값은 가짜) */
export function testConfig(overrides: Partial<TravelConfig> = {}, env: Record<string, string> = {}): TravelConfig {
  return {
    ...readTravelConfig({ KAKAO_REST_API_KEY: "test-kakao", GOOGLE_MAPS_API_KEY: "test-google", ...env }),
    ...overrides,
  };
}

/**
 * 브라우저 제공자 → 서버 처리기 → 가짜 외부 API. 화면이 쓰는 경로와 같다.
 * now: 서버 기준 현재 시각(출발 시각이 미래인지 판단)
 */
export function providerThroughHandler(
  upstream: typeof fetch,
  options: { config?: TravelConfig; now?: number; acceptDevEstimates?: boolean } = {},
): { provider: TravelLegProvider; requests: () => number } {
  const now = () => options.now ?? Date.parse("2026-12-19T00:00:00Z");
  const state = createTravelHandlerState(now);
  let count = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    count += 1;
    const request = new Request(new URL(String(input), "http://localhost"), init);
    return handleTravelLegs(request, { ...state, config: options.config ?? testConfig(), fetch: upstream, now });
  }) as typeof fetch;
  return { provider: createRemoteTravelLegProvider(fetcher, options.acceptDevEstimates ?? false), requests: () => count };
}

export interface FixturePlace {
  name: string;
  lat: number;
  lng: number;
  category?: string;
  pinned?: boolean;
  opening_hours?: OpeningHours | null;
}

export function makeDraft(
  places: FixturePlace[],
  trip: { city: string; lat: number; lng: number; start: string; end: string },
): TripDraft {
  const ts = "2026-12-19T00:00:00Z";
  const tripId = "00000000-0000-4000-8000-000000000001";
  return {
    trip: {
      id: tripId,
      user_id: "00000000-0000-4000-8000-0000000000aa",
      city_name: trip.city,
      city_lat: trip.lat,
      city_lng: trip.lng,
      start_date: trip.start,
      end_date: trip.end,
      party_size: 2,
      day_start_time: "11:00",
      day_end_time: "17:00",
      place_count_status: "ok",
      place_count_message: null,
      last_routed_at: null,
      saved_at: null,
      created_at: ts,
      updated_at: ts,
    },
    places: places.map((p, i) => ({
      id: `p-${i}`,
      provider_place_id: `provider-${i}`,
      name: p.name,
      category: p.category ?? "카페",
      address: "",
      lat: p.lat,
      lng: p.lng,
      opening_hours: p.opening_hours ?? null,
      fetched_at: ts,
    })),
    trip_places: places.map((p, i) => ({
      id: `tp-${i}`,
      trip_id: tripId,
      place_id: `p-${i}`,
      list_no: i + 1,
      is_pinned: p.pinned ?? false,
      added_at: ts,
    })),
    itinerary_items: [],
  };
}

/** 중심 좌표 주변에 결정적으로 흩어진 장소 n곳 (반경 약 radiusKm) */
export function scatteredPlaces(n: number, center: LatLng, radiusKm: number, pinnedEvery = 0): FixturePlace[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = (i * 137.508 * Math.PI) / 180; // 황금각
    const r = radiusKm * Math.sqrt((i + 0.5) / n);
    return {
      name: `장소${i + 1}`,
      lat: center.lat + (r / 111) * Math.sin(angle),
      lng: center.lng + (r / (111 * Math.cos((center.lat * Math.PI) / 180))) * Math.cos(angle),
      category: i % 3 === 0 ? "관광명소" : "카페",
      pinned: pinnedEvery > 0 && i % pinnedEvery === 0,
    };
  });
}

export const BUSAN = { lat: 35.1587, lng: 129.1604 };
export const PARIS = { lat: 48.8566, lng: 2.3522 };
export const TOKYO = { lat: 35.6812, lng: 139.7671 };
