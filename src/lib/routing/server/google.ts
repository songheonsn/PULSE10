/**
 * Google Routes API (해외 자동차·도보·대중교통, 설정 시 국내 대중교통). 서버 전용.
 * 문서: https://developers.google.com/maps/documentation/routes
 *
 * - computeRoutes: 성공 요청 1건 = 과금 1건. TRAFFIC_AWARE면 Pro, 아니면 Essentials SKU
 * - computeRouteMatrix: 반환 요소(출발지×목적지) 1개 = 과금 1건. 요소에 교통수단 정보가 없어 계획 단계에서만 쓴다.
 * - 대중교통 출발 시각은 과거 7일~미래 100일만 가능하다(timezone.ts transitDeparture).
 * - 자동차에 출발 시각을 주려면 TRAFFIC_AWARE가 필요하다(TRAFFIC_UNAWARE에 시각을 주면 400).
 * - 한국은 자동차·도보 길찾기를 제공하지 않는다(coverage 표 "---"). 실제 요청에서도 빈 응답이었다.
 * Google Routes 결과는 Google 지도와 함께 표시해야 한다(Maps Service Specific Terms 20.2).
 */
import type { LatLng, TravelMode } from "@/types";
import { requestJson, secondsToMinutes, TravelServiceError, type UpstreamContext } from "./upstream";

export type GoogleMode = "WALK" | "TRANSIT" | "DRIVE";

const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
/** 행렬 한 요청의 요소 상한 (일반 625, TRANSIT 100) */
export const GOOGLE_MATRIX_MAX_ELEMENTS: Record<GoogleMode, number> = { WALK: 625, DRIVE: 625, TRANSIT: 100 };

export interface GoogleRouteOptions {
  /** RFC 3339 UTC. TRANSIT·교통 반영 DRIVE에서만 보낸다 */
  departureTime?: string;
  /** DRIVE에서 TRAFFIC_AWARE(Pro 요금)로 조회 */
  trafficAware?: boolean;
}

const waypoint = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

const headers = (key: string, fieldMask: string) => ({
  "Content-Type": "application/json",
  "X-Goog-Api-Key": key,
  "X-Goog-FieldMask": fieldMask,
});

function parseSeconds(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(value);
  return m ? Number(m[1]) : null;
}

function modeBody(mode: GoogleMode, options: GoogleRouteOptions): Record<string, unknown> {
  const body: Record<string, unknown> = { travelMode: mode };
  if (mode === "DRIVE") {
    const aware = options.trafficAware && options.departureTime;
    body.routingPreference = aware ? "TRAFFIC_AWARE" : "TRAFFIC_UNAWARE";
    if (aware) body.departureTime = options.departureTime;
  } else if (mode === "TRANSIT" && options.departureTime) {
    body.departureTime = options.departureTime;
  }
  return body;
}

/** 대중교통 차량 종류 중 철도 계열 → 지하철 표시 */
const RAIL = new Set([
  "SUBWAY",
  "METRO_RAIL",
  "HEAVY_RAIL",
  "COMMUTER_TRAIN",
  "HIGH_SPEED_TRAIN",
  "LONG_DISTANCE_TRAIN",
  "RAIL",
  "MONORAIL",
  "TRAM",
]);

interface Step {
  travelMode?: string;
  staticDuration?: string;
  transitDetails?: { transitLine?: { vehicle?: { type?: string } } };
}

/**
 * 대중교통 경로의 표시 교통수단. 가장 오래 타는 대중교통 구간이 철도 계열이면 subway, 아니면 bus.
 * 대중교통 구간 없이 걷기만 하면 walk.
 */
export function transitTravelMode(steps: Step[]): TravelMode {
  const rides = steps.filter((s) => s.travelMode === "TRANSIT");
  if (rides.length === 0) return "walk";
  const longest = rides.reduce((a, b) => ((parseSeconds(b.staticDuration) ?? 0) > (parseSeconds(a.staticDuration) ?? 0) ? b : a));
  return RAIL.has(longest.transitDetails?.transitLine?.vehicle?.type ?? "") ? "subway" : "bus";
}

const MODE_OF: Record<Exclude<GoogleMode, "TRANSIT">, TravelMode> = { WALK: "walk", DRIVE: "car" };

/** 경로 하나. 경로가 없으면(빈 응답) null */
export async function googleRoute(
  ctx: UpstreamContext,
  key: string,
  from: LatLng,
  to: LatLng,
  mode: GoogleMode,
  options: GoogleRouteOptions = {},
): Promise<{ minutes: number; travel_mode: TravelMode } | null> {
  const fieldMask =
    mode === "TRANSIT"
      ? "routes.duration,routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.transitDetails.transitLine.vehicle.type"
      : "routes.duration";
  const body = (await requestJson(ctx, "google", 1, ROUTES_URL, {
    method: "POST",
    headers: headers(key, fieldMask),
    body: JSON.stringify({ origin: waypoint(from), destination: waypoint(to), ...modeBody(mode, options) }),
  })) as { routes?: { duration?: string; legs?: { steps?: Step[] }[] }[] } | null;
  const route = body?.routes?.[0];
  const seconds = parseSeconds(route?.duration);
  if (!route || seconds === null) return null;
  const travel_mode =
    mode === "TRANSIT" ? transitTravelMode((route.legs ?? []).flatMap((leg) => leg.steps ?? [])) : MODE_OF[mode];
  return { minutes: secondsToMinutes(seconds), travel_mode };
}

interface MatrixElement {
  originIndex?: number;
  destinationIndex?: number;
  duration?: string;
  condition?: string;
  /** 요소별 오류(google.rpc.Status). 정상이면 비어 있거나 code 0 (proto3 기본값 생략) */
  status?: { code?: number; message?: string };
}

/** google.rpc.Code 중 따로 다루는 값 */
const RPC_NOT_FOUND = 5;
const RPC_PERMISSION_DENIED = 7;
const RPC_RESOURCE_EXHAUSTED = 8;
const RPC_UNAUTHENTICATED = 16;

/**
 * 행렬 요소 하나를 해석한다.
 * - 경로 있음(condition ROUTE_EXISTS, status 정상): 분
 * - 경로 없음(condition ROUTE_NOT_FOUND, status 정상 또는 NOT_FOUND): null
 * - 그 밖의 요소 status 오류(인자 오류·권한·할당량·내부 오류)와 형식이 맞지 않는 요소: TravelServiceError.
 *   제공자 오류를 경로 없음으로 바꾸면 장소가 조용히 빠지거나 '핀을 넣을 수 없음'으로 잘못 안내되기 때문이다.
 */
export function matrixElementMinutes(element: MatrixElement): number | null {
  const code = element.status?.code ?? 0;
  if (element.condition === "ROUTE_NOT_FOUND" && (code === 0 || code === RPC_NOT_FOUND)) return null;
  if (code !== 0) {
    const detail = `Google Routes 행렬 요소 오류(code ${code})`;
    if (code === RPC_PERMISSION_DENIED || code === RPC_UNAUTHENTICATED) {
      throw new TravelServiceError("NOT_CONFIGURED", `${detail}: 키에 Route Matrix 사용 권한이 없어요.`);
    }
    if (code === RPC_RESOURCE_EXHAUSTED) throw new TravelServiceError("RATE_LIMITED", `${detail}: 호출 한도를 넘었어요.`);
    throw new TravelServiceError("PROVIDER_ERROR", `${detail}`, { cause: element.status });
  }
  const seconds = parseSeconds(element.duration);
  if (element.condition === "ROUTE_EXISTS" && seconds !== null) return secondsToMinutes(seconds);
  throw new TravelServiceError("PROVIDER_ERROR", "Google Routes 행렬 요소 형식이 달라요.", {
    cause: { condition: element.condition },
  });
}

/** 출발지 1곳 → 목적지 여러 곳 행렬(계획용). 목적지 순서대로 분 또는 null. 과금은 목적지 수만큼 */
export async function googleMatrixRow(
  ctx: UpstreamContext,
  key: string,
  origin: LatLng,
  destinations: LatLng[],
  mode: GoogleMode,
  options: GoogleRouteOptions = {},
): Promise<(number | null)[]> {
  if (destinations.length > GOOGLE_MATRIX_MAX_ELEMENTS[mode]) throw new RangeError("행렬 요소 상한을 넘었습니다.");
  const body = (await requestJson(ctx, "google", destinations.length, MATRIX_URL, {
    method: "POST",
    headers: headers(key, "originIndex,destinationIndex,duration,condition,status"),
    body: JSON.stringify({
      origins: [{ waypoint: waypoint(origin) }],
      destinations: destinations.map((d) => ({ waypoint: waypoint(d) })),
      ...modeBody(mode, options),
    }),
  })) as MatrixElement[] | null;
  if (!Array.isArray(body)) throw new TravelServiceError("PROVIDER_ERROR", "Google Routes 행렬 응답 형식이 달라요.");
  const result: (number | null)[] = destinations.map(() => null);
  const seen = destinations.map(() => false);
  for (const element of body) {
    // proto3 기본값(0)은 JSON에서 생략되므로 originIndex·destinationIndex가 없으면 0이다.
    const index = element.destinationIndex ?? 0;
    if (!Number.isInteger(index) || index < 0 || index >= result.length || seen[index]) {
      throw new TravelServiceError("PROVIDER_ERROR", "Google Routes 행렬 응답의 목적지 번호가 맞지 않아요.");
    }
    seen[index] = true;
    result[index] = matrixElementMinutes(element);
  }
  // 요소가 빠진 목적지를 경로 없음으로 두면 제공자 오류를 숨기게 된다.
  if (seen.some((s) => !s)) throw new TravelServiceError("PROVIDER_ERROR", "Google Routes 행렬 응답에 빠진 요소가 있어요.");
  return result;
}
