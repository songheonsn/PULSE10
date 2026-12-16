/**
 * 구간 이동 조회 getTravelLeg (docs/contracts.md "TravelLeg", 제공: F-01~F-06).
 * F-05 자동 생성, F-14 재구성(generateItinerary 경유), F-13 수동 재계산(applyManualEdit)이 모두 이 함수를 쓴다.
 *
 * 구조
 * - 실제 이동 계산은 TravelLegProvider가 맡는다. 화면·계산 로직은 getTravelLeg만 부르므로
 *   제공자를 바꿔도 호출부는 그대로다.
 * - 지금 연결된 제공자는 개발용(devTravelLegProvider)이다. 좌표 사이 직선거리로 교통수단과 이동 분을 어림한다.
 *   실제 이동 정보가 아니므로 화면에서 실제 소요시간처럼 안내하지 않는다.
 * - 실제 이동 서비스를 붙일 때는 비밀 키를 서버 환경 변수로 두고 서버(Route Handler 등)에서 호출하는 제공자를 만든 뒤,
 *   아래 ACTIVE_PROVIDER 한 줄만 바꾼다. 응답은 TravelLeg 형태로 변환해 돌려준다.
 * - 제공자 응답이 규격(travel_mode 4종, 0 이상의 정수 분)과 다르거나 오류가 나면 TravelLegError를 던진다.
 *   호출부는 이를 ROUTING_UNAVAILABLE로 바꾼다.
 */
import type { LatLng, TravelLeg, TravelMode } from "@/types";

/**
 * 연동 규격의 getTravelLeg 형태.
 * departureLocalDateTime은 여행지 현지 출발 일시 "YYYY-MM-DDTHH:MM"이다.
 */
export type GetTravelLeg = (
  from: LatLng,
  to: LatLng,
  departureLocalDateTime: string,
) => TravelLeg | Promise<TravelLeg>;

/** 이동 정보 제공자. 실제 API 제공자도 같은 형태로 만든다. */
export interface TravelLegProvider {
  /** 개발용 여부. 실제 제공자는 false */
  readonly isDevelopment: boolean;
  getLeg(from: LatLng, to: LatLng, departureLocalDateTime: string): Promise<TravelLeg>;
}

/** 이동 조회 실패. 호출부(F-05·F-13·F-14)가 ROUTING_UNAVAILABLE로 바꾼다. */
export class TravelLegError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TravelLegError";
  }
}

const TRAVEL_MODES: readonly TravelMode[] = ["walk", "subway", "bus", "car"];
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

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

function isLatLng(point: LatLng): boolean {
  return (
    Number.isFinite(point?.lat) &&
    Number.isFinite(point?.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
  );
}

// ── 개발용 제공자 ──────────────────────────────────────────────

/** 두 좌표 사이 직선거리(km) */
export function distanceKm(from: LatLng, to: LatLng): number {
  const R = 6371;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 직선거리를 실제 길 거리로 어림하는 배수 */
const ROAD_FACTOR = 1.3;

/**
 * 개발용 어림 규칙 (실제 이동 정보 아님). 같은 입력이면 항상 같은 값을 돌려준다.
 * - 길 거리 1.5km 이하: 도보 4.5km/h
 * - 8km 이하: 버스 18km/h + 대기·환승 10분
 * - 25km 이하: 지하철 30km/h + 대기·환승 12분
 * - 그보다 멀면: 자동차 40km/h + 주차 등 5분
 * 분은 5분 단위로 올리고, 도보는 최소 5분이다.
 */
function estimateDevLeg(from: LatLng, to: LatLng): TravelLeg {
  const roadKm = distanceKm(from, to) * ROAD_FACTOR;
  const roundUp5 = (minutes: number) => Math.max(5, Math.ceil(minutes / 5) * 5);
  if (roadKm <= 1.5) return { travel_mode: "walk", travel_minutes: roundUp5((roadKm / 4.5) * 60) };
  if (roadKm <= 8) return { travel_mode: "bus", travel_minutes: roundUp5(10 + (roadKm / 18) * 60) };
  if (roadKm <= 25) return { travel_mode: "subway", travel_minutes: roundUp5(12 + (roadKm / 30) * 60) };
  return { travel_mode: "car", travel_minutes: roundUp5(5 + (roadKm / 40) * 60) };
}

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

export const devTravelLegProvider: TravelLegProvider = {
  isDevelopment: true,
  async getLeg(from, to) {
    if (devRoutingFailureRequested()) throw new TravelLegError("개발용 이동 조회 실패 스위치가 켜져 있습니다.");
    return estimateDevLeg(from, to);
  },
};

// [교체 지점] 실제 이동 서비스 제공자가 준비되면 이 한 줄만 바꾼다.
const ACTIVE_PROVIDER: TravelLegProvider = devTravelLegProvider;

/** 지금 연결된 제공자가 개발용인지. 화면에서 "개발용 이동시간" 안내에 쓴다. */
export const isDevelopmentTravelProvider = ACTIVE_PROVIDER.isDevelopment;

/**
 * 연동 규격의 getTravelLeg(from, to, departureLocalDateTime).
 * 입력·응답이 규격과 다르거나 제공자가 실패하면 TravelLegError를 던진다.
 */
export async function getTravelLeg(from: LatLng, to: LatLng, departureLocalDateTime: string): Promise<TravelLeg> {
  if (!isLatLng(from) || !isLatLng(to)) throw new TravelLegError("출발지나 목적지 좌표가 올바르지 않습니다.");
  if (!LOCAL_DATE_TIME.test(departureLocalDateTime)) {
    throw new TravelLegError("출발 일시는 YYYY-MM-DDTHH:MM 형식이어야 합니다.");
  }
  let leg: unknown;
  try {
    leg = await ACTIVE_PROVIDER.getLeg(from, to, departureLocalDateTime);
  } catch (error) {
    if (error instanceof TravelLegError) throw error;
    throw new TravelLegError("이동 정보를 불러오지 못했습니다.", { cause: error });
  }
  return assertTravelLeg(leg);
}
