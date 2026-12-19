/**
 * 구간 이동 조회 getTravelLeg (docs/contracts.md "TravelLeg", 제공: F-01~F-06).
 * F-05 자동 생성, F-14 재구성(generateItinerary 경유), F-13 수동 재계산(applyManualEdit)이 모두 이 파일을 쓴다.
 *
 * 구조
 * - 실제 이동 계산은 TravelLegProvider가 맡는다. 화면·계산 로직은 getTravelLeg / getTravelLegs만 부른다.
 * - 연결된 제공자는 remoteTravelLegProvider다. 서버 /api/travel/legs가 카카오모빌리티(국내 자동차)·
 *   Google Routes(해외)를 부른다. 비밀 키는 서버 환경 변수에만 있다.
 * - getTravelLeg(구간 하나, 실제 출발 시각): 확정 일정과 F-13 수동 재계산. quality "exact"
 * - getTravelLegs(여러 구간 한 번에): F-05·F-14 계획 단계. quality "plan"(시각에 덜 민감한 값으로 호출 수·비용을 줄인다)
 * - 서버 응답이 개발용 어림값(source: dev_estimate)인데 화면이 개발용 안내를 하지 않는 빌드라면 받지 않고 실패시킨다.
 *   개발용 값이 실제 경로처럼 보이지 않게 하기 위해서다.
 * - 응답이 규격(travel_mode 4종, 0 이상의 정수 분)과 다르거나 오류가 나면 TravelLegError를 던진다.
 *   호출부는 이를 ROUTING_UNAVAILABLE로 바꾸고 기존 일정과 입력을 그대로 둔다.
 */
import type { LatLng, TravelLeg, TravelMode } from "@/types";
import { estimateDevLeg } from "./dev-estimate";
import { LOCAL_DATE_TIME } from "./local-date-time";
import { MAX_PAIRS, MAX_POINTS, type TravelErrorCode, type TravelLegsResponse, type TravelQuality } from "./types";

export { distanceKm } from "./dev-estimate";

/**
 * 연동 규격의 getTravelLeg 형태.
 * departureLocalDateTime은 여행지 현지 출발 일시 "YYYY-MM-DDTHH:MM"이다.
 */
export type GetTravelLeg = (
  from: LatLng,
  to: LatLng,
  departureLocalDateTime: string,
) => TravelLeg | Promise<TravelLeg>;

/**
 * 여러 구간을 한 번에 조회한다(계획용). 결과는 pairs 순서이며, 경로가 없다고 확인된 구간은 null이다.
 * 같은 출발 일시를 모든 구간에 쓴다.
 */
export type GetTravelLegs = (
  points: LatLng[],
  pairs: [number, number][],
  departureLocalDateTime: string,
) => Promise<(TravelLeg | null)[]>;

/** 이동 정보 제공자 */
export interface TravelLegProvider {
  /** 개발용 여부. 실제 제공자는 false */
  readonly isDevelopment: boolean;
  getLeg(from: LatLng, to: LatLng, departureLocalDateTime: string): Promise<TravelLeg>;
  /** 일괄 조회. 없으면 getLeg를 구간마다 부른다. */
  getLegs?(points: LatLng[], pairs: [number, number][], departureLocalDateTime: string): Promise<(TravelLeg | null)[]>;
}

/** 이동 조회 실패. 호출부(F-05·F-13·F-14)가 ROUTING_UNAVAILABLE로 바꾼다. */
export class TravelLegError extends Error {
  /** 서버 오류 코드 또는 ROUTE_NOT_FOUND(제공자가 경로를 찾지 못함) */
  readonly code: TravelErrorCode | "ROUTE_NOT_FOUND" | null;

  constructor(message: string, options?: { cause?: unknown; code?: TravelLegError["code"] }) {
    super(message, options);
    this.name = "TravelLegError";
    this.code = options?.code ?? null;
  }
}

const TRAVEL_MODES: readonly TravelMode[] = ["walk", "subway", "bus", "car"];

/** 규격에 맞는 구간인지 확인하고 필요한 두 값만 돌려준다. */
export function assertTravelLeg(leg: unknown): TravelLeg {
  const value = leg as Partial<TravelLeg> | null | undefined;
  const valid =
    !!value &&
    TRAVEL_MODES.includes(value.travel_mode as TravelMode) &&
    Number.isInteger(value.travel_minutes) &&
    (value.travel_minutes as number) >= 0;
  if (!valid) throw new TravelLegError("이동 정보가 규격과 다릅니다.");
  return { travel_mode: value.travel_mode as TravelMode, travel_minutes: value.travel_minutes as number };
}

export function isLatLng(point: LatLng): boolean {
  return (
    Number.isFinite(point?.lat) &&
    Number.isFinite(point?.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
  );
}

/**
 * 서버가 개발용 어림값을 돌려주도록 설정된 개발 빌드인지(TRAVEL_TIME_PROVIDER=dev, next.config.ts가 전달).
 * 화면의 "이동시간은 개발용 어림값입니다" 안내에 쓴다. 운영 빌드에서는 항상 false다.
 */
export const isDevelopmentTravelProvider =
  process.env.NODE_ENV !== "production" && process.env.PULSE10_TRAVEL_TIME_DEV === "1";

/**
 * 개발 중 이동 조회 실패(ROUTING_UNAVAILABLE) 흐름을 브라우저에서 확인하는 스위치.
 * 개발 서버에서만 동작한다. 브라우저 콘솔에서 sessionStorage.setItem("pulse10:dev:routing-fail", "1")로 켠다.
 */
export const DEV_ROUTING_FAIL_KEY = "pulse10:dev:routing-fail";

function devRoutingFailureRequested(): boolean {
  if (process.env.NODE_ENV === "production" || typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(DEV_ROUTING_FAIL_KEY) === "1";
  } catch {
    return false;
  }
}

// ── 서버 API 제공자 ──────────────────────────────────────────

export const TRAVEL_LEGS_PATH = "/api/travel/legs";

/**
 * 구간 목록을 서버 한 요청의 상한(좌표 25개, 구간 160개)에 맞게 나눈다.
 * 각 묶음은 그 묶음에서 쓰는 좌표만 보내고 번호를 다시 매긴다.
 */
export function splitLegRequests(
  points: LatLng[],
  pairs: [number, number][],
): { points: LatLng[]; pairs: [number, number][]; indexes: number[] }[] {
  const chunks: { points: LatLng[]; pairs: [number, number][]; indexes: number[]; local: Map<number, number> }[] = [];
  pairs.forEach(([a, b], k) => {
    let chunk = chunks.find((c) => {
      const extra = [a, b].filter((i) => !c.local.has(i)).length;
      return c.local.size + extra <= MAX_POINTS && c.pairs.length < MAX_PAIRS;
    });
    if (!chunk) {
      chunk = { points: [], pairs: [], indexes: [], local: new Map() };
      chunks.push(chunk);
    }
    const map = (i: number) => {
      if (!chunk!.local.has(i)) {
        chunk!.local.set(i, chunk!.points.length);
        chunk!.points.push(points[i]);
      }
      return chunk!.local.get(i)!;
    };
    chunk.pairs.push([map(a), map(b)]);
    chunk.indexes.push(k);
  });
  return chunks.map(({ points: p, pairs: q, indexes }) => ({ points: p, pairs: q, indexes }));
}

async function postLegs(
  points: LatLng[],
  pairs: [number, number][],
  departure: string,
  quality: TravelQuality,
  fetcher: typeof fetch,
  acceptDevEstimates: boolean,
): Promise<(TravelLeg | null)[]> {
  let body: TravelLegsResponse;
  try {
    const response = await fetcher(TRAVEL_LEGS_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points, pairs, departure, quality }),
    });
    body = (await response.json()) as TravelLegsResponse;
  } catch (error) {
    throw new TravelLegError("이동 정보를 불러오지 못했습니다.", { cause: error });
  }
  if (!body || body.ok !== true) {
    const failed = body as { code?: TravelErrorCode; message?: string } | null;
    throw new TravelLegError(failed?.message ?? "이동 정보를 불러오지 못했습니다.", { code: failed?.code ?? null });
  }
  if (body.source !== "live" && !(body.source === "dev_estimate" && acceptDevEstimates)) {
    throw new TravelLegError("개발용 이동 어림값은 실제 경로로 표시할 수 없습니다.");
  }
  if (!Array.isArray(body.legs) || body.legs.length !== pairs.length) {
    throw new TravelLegError("이동 정보 응답 형식이 다릅니다.");
  }
  return body.legs.map((leg) => (leg === null ? null : assertTravelLeg(leg)));
}

/** 서버 /api/travel/legs를 부르는 제공자를 만든다. fetcher는 시험용 */
export function createRemoteTravelLegProvider(
  fetcher: typeof fetch = (...args) => fetch(...args),
  acceptDevEstimates = isDevelopmentTravelProvider,
): TravelLegProvider {
  return {
    isDevelopment: acceptDevEstimates,
    async getLeg(from, to, departure) {
      if (devRoutingFailureRequested()) throw new TravelLegError("개발용 이동 조회 실패 스위치가 켜져 있습니다.");
      const [leg] = await postLegs([from, to], [[0, 1]], departure, "exact", fetcher, acceptDevEstimates);
      if (!leg) throw new TravelLegError("두 장소 사이 경로를 찾지 못했습니다.", { code: "ROUTE_NOT_FOUND" });
      return leg;
    },
    async getLegs(points, pairs, departure) {
      if (devRoutingFailureRequested()) throw new TravelLegError("개발용 이동 조회 실패 스위치가 켜져 있습니다.");
      const result: (TravelLeg | null)[] = pairs.map(() => null);
      await Promise.all(
        splitLegRequests(points, pairs).map(async (chunk) => {
          const legs = await postLegs(chunk.points, chunk.pairs, departure, "plan", fetcher, acceptDevEstimates);
          chunk.indexes.forEach((k, n) => (result[k] = legs[n]));
        }),
      );
      return result;
    },
  };
}

export const remoteTravelLegProvider: TravelLegProvider = createRemoteTravelLegProvider();

// ── 개발·시험용 제공자 (서버 없이 계산 로직을 시험할 때) ────────────

export const devTravelLegProvider: TravelLegProvider = {
  isDevelopment: true,
  async getLeg(from, to) {
    if (devRoutingFailureRequested()) throw new TravelLegError("개발용 이동 조회 실패 스위치가 켜져 있습니다.");
    return estimateDevLeg(from, to);
  },
};

/**
 * 지금 쓸 제공자. 화면(브라우저)은 항상 서버 API다.
 * 브라우저 밖(Node 단위 시험·서버 렌더링)에서는 상대 주소 /api/travel/legs를 부를 수 없으므로, 운영 빌드가 아니면
 * 예전처럼 개발용 제공자를 쓴다. 이 경로의 값은 화면에 표시되지 않는다(동선 생성·수정은 브라우저에서만 호출된다).
 */
function activeProvider(): TravelLegProvider {
  const outsideBrowser = typeof window === "undefined";
  return outsideBrowser && process.env.NODE_ENV !== "production" ? devTravelLegProvider : remoteTravelLegProvider;
}

function checkDeparture(departure: string): void {
  if (!LOCAL_DATE_TIME.test(departure)) throw new TravelLegError("출발 일시는 YYYY-MM-DDTHH:MM 형식이어야 합니다.");
}

async function callProvider<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TravelLegError) throw error;
    throw new TravelLegError("이동 정보를 불러오지 못했습니다.", { cause: error });
  }
}

/**
 * 연동 규격의 getTravelLeg(from, to, departureLocalDateTime).
 * 입력·응답이 규격과 다르거나 제공자가 실패하면 TravelLegError를 던진다.
 */
export async function getTravelLeg(
  from: LatLng,
  to: LatLng,
  departureLocalDateTime: string,
  provider: TravelLegProvider = activeProvider(),
): Promise<TravelLeg> {
  if (!isLatLng(from) || !isLatLng(to)) throw new TravelLegError("출발지나 목적지 좌표가 올바르지 않습니다.");
  checkDeparture(departureLocalDateTime);
  return assertTravelLeg(await callProvider(() => provider.getLeg(from, to, departureLocalDateTime)));
}

/** 여러 구간 일괄 조회(계획용). 제공자에 일괄 조회가 없으면 구간마다 getLeg를 부른다. */
export async function getTravelLegs(
  points: LatLng[],
  pairs: [number, number][],
  departureLocalDateTime: string,
  provider: TravelLegProvider = activeProvider(),
): Promise<(TravelLeg | null)[]> {
  if (!points.every(isLatLng)) throw new TravelLegError("좌표가 올바르지 않습니다.");
  checkDeparture(departureLocalDateTime);
  if (pairs.length === 0) return [];
  const legs = await callProvider(async () => {
    if (provider.getLegs) return provider.getLegs(points, pairs, departureLocalDateTime);
    return Promise.all(
      pairs.map(([i, j]) =>
        provider.getLeg(points[i], points[j], departureLocalDateTime).catch((error: unknown) => {
          if (error instanceof TravelLegError && error.code === "ROUTE_NOT_FOUND") return null;
          throw error;
        }),
      ),
    );
  });
  if (!Array.isArray(legs) || legs.length !== pairs.length) throw new TravelLegError("이동 정보 응답 형식이 다릅니다.");
  return legs.map((leg) => (leg === null ? null : assertTravelLeg(leg)));
}
