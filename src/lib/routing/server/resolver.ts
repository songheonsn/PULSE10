/**
 * 이동시간 요청 해석. 서버 전용.
 *
 * 1. 같은 요청 안의 같은 구간(좌표 기준)을 하나로 합친다. 5m 이내 같은 위치는 0분 도보로 채운다(외부 호출 없음).
 * 2. 구간마다 policy.planAttempts로 시도할 제공자 순서를 정한다. 지원하지 않는 수단이면 UNSUPPORTED_MODE.
 * 3. 수단 순서(도보 → 대중교통 → 자동차) 단위로 실행한다. 각 단계에서는 지금 시도할 수단이 그 단계 수단인 구간만 조회하고,
 *    경로가 없던 구간만 다음 수단으로 넘어간다. 시도 횟수가 아니라 수단으로 나누므로, 근거리(도보부터)와 원거리(대중교통부터)가
 *    섞여도 자동차 조회는 한 단계에 모여 다중 목적지(Google 행렬) 묶음이 나뉘지 않는다.
 *    - 국내 auto: (직선 1km 이하면 카카오맵 도보 →) 카카오맵 대중교통 → 카카오 자동차. 도보·대중교통은 구간마다 1건이고
 *      출발 시각을 보내지 않는다(대중교통은 조회 시점 기준).
 *    - 계획(plan) 단계의 카카오 자동차: 같은 출발지에서 반경 10km 안 목적지가 3곳 이상이면 다중 목적지 1건으로 묶는다.
 *    - 계획 단계의 Google: GOOGLE_ROUTE_MATRIX_ENABLED=1이면 같은 출발지·수단을 행렬 한 줄로 묶는다(과금 요소 수는 같고 요청 수가 준다).
 *    - 확정(exact) 단계: 실제 출발 시각으로 단건 조회한다(카카오 미래 운행 정보, Google 대중교통·교통 반영 자동차).
 * 4. 모든 수단에서 경로가 없으면 그 구간은 null이다. 추정값으로 채우지 않는다.
 * 외부 API 오류(권한·한도·응답 없음)는 요청 전체를 실패시킨다. 호출부는 기존 일정과 입력을 그대로 둔다.
 * 한 호출이 실패하면 요청 안의 중단 신호를 켜서, 아직 시작하지 않은 호출은 예산을 쓰지 않고 보내지도 않는다.
 */
import type { LatLng } from "@/types";
import { distanceKm } from "../dev-estimate";
import type { DepartureBasis, ResolvedLeg, TravelLegsRequest } from "../types";
import type { TravelConfig } from "./config";
import {
  fitsKakaoMultiRadius,
  KAKAO_MULTI_MAX_DESTINATIONS,
  KAKAO_MULTI_MIN_DESTINATIONS,
  kakaoCarLeg,
  kakaoCarRow,
} from "./kakao";
import { kakaoTransitLeg } from "./kakao-transit";
import { kakaoWalkLeg } from "./kakao-walk";
import { GOOGLE_MATRIX_MAX_ELEMENTS, googleMatrixRow, googleRoute, type GoogleMode, type GoogleRouteOptions } from "./google";
import { planAttempts, type Attempt } from "./policy";
import { localToUtc, timeZoneAt, toRfc3339, transitDeparture } from "./timezone";
import { SkippedCallError, TravelServiceError, type UpstreamContext } from "./upstream";

export interface ResolveDeps {
  config: TravelConfig;
  ctx: UpstreamContext;
  now: Date;
}

/** 같은 위치로 보는 거리(km). 카카오는 5m 이내 구간을 탐색하지 않는다(result_code 104). */
const SAME_POINT_KM = 0.005;

interface Unique {
  from: LatLng;
  to: LatLng;
  attempts: Attempt[];
  /** 지금 시도할 attempts 번호 */
  step: number;
  result: ResolvedLeg | null;
  done: boolean;
}

/** 수단 단계: 도보 0, 대중교통 1, 자동차 2. 한 구간의 attempts는 이 값이 커지는 순서다(policy.ts). */
export function attemptRank(attempt: Attempt): number {
  switch (attempt.provider) {
    case "kakao_walk":
      return 0;
    case "kakao_transit":
      return 1;
    case "kakao":
      return 2;
    default:
      return attempt.mode === "WALK" ? 0 : attempt.mode === "TRANSIT" ? 1 : 2;
  }
}

const pointKey = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    map.set(k, [...(map.get(k) ?? []), item]);
  }
  return map;
}

export async function resolveLegs(
  request: TravelLegsRequest,
  deps: ResolveDeps,
): Promise<{ legs: (ResolvedLeg | null)[]; deduplicated: number }> {
  const { config } = deps;
  const mode = request.mode ?? "auto";

  // 1. 중복 합치기
  const uniqueByKey = new Map<string, Unique>();
  const order: Unique[] = request.pairs.map(([i, j]) => {
    const from = request.points[i];
    const to = request.points[j];
    const key = `${pointKey(from)}>${pointKey(to)}`;
    let unique = uniqueByKey.get(key);
    if (!unique) {
      unique = { from, to, attempts: [], step: 0, result: null, done: false };
      uniqueByKey.set(key, unique);
    }
    return unique;
  });
  const uniques = [...uniqueByKey.values()];
  let local = 0;

  // 2. 제공자 순서 정하기
  for (const u of uniques) {
    if (distanceKm(u.from, u.to) < SAME_POINT_KM) {
      u.result = { travel_mode: "walk", travel_minutes: 0, provider: "local", basis: "time_independent" };
      u.done = true;
      local += 1;
      continue;
    }
    const plan = planAttempts(u.from, u.to, mode, config);
    if (!plan.ok) throw new TravelServiceError("UNSUPPORTED_MODE", plan.message);
    u.attempts = plan.attempts;
  }
  const needs = (provider: Attempt["provider"]) => uniques.some((u) => u.attempts.some((a) => a.provider === provider));
  if ((needs("kakao") || needs("kakao_transit") || needs("kakao_walk")) && !config.kakaoKey) {
    throw new TravelServiceError("NOT_CONFIGURED", "국내 이동시간 조회에 필요한 KAKAO_REST_API_KEY가 서버에 설정되지 않았어요.");
  }
  if (needs("google") && !config.googleKey) {
    throw new TravelServiceError("NOT_CONFIGURED", "해외 이동시간 조회에 필요한 GOOGLE_MAPS_API_KEY가 서버에 설정되지 않았어요.");
  }

  // 3. 단계별 실행. 한 호출이 실패하면 abort로 남은 호출(대기 중·다음 단계)을 멈춘다.
  const abort = new AbortController();
  const failure: { error: unknown } = { error: null };
  const fail = (error: unknown) => {
    if (failure.error !== null || error instanceof SkippedCallError) return;
    failure.error = error;
    abort.abort();
  };
  const signal = deps.ctx.signal ? AbortSignal.any([deps.ctx.signal, abort.signal]) : abort.signal;
  const run: ResolveDeps = { ...deps, ctx: { ...deps.ctx, signal, onFailure: fail } };
  const current = (u: Unique) => u.attempts[u.step];
  for (;;) {
    const waiting = uniques.filter((u) => !u.done && current(u));
    if (waiting.length === 0) break;
    const rank = Math.min(...waiting.map((u) => attemptRank(current(u))));
    const pending = waiting.filter((u) => attemptRank(current(u)) === rank);
    const of = (provider: Attempt["provider"]) => pending.filter((u) => current(u).provider === provider);
    await settleAll(
      [
        ...kakaoWalkTasks(of("kakao_walk"), run),
        ...kakaoTransitTasks(of("kakao_transit"), run),
        ...kakaoTasks(of("kakao"), request, run),
        ...googleTasks(of("google"), request, run),
      ],
      fail,
    );
    if (failure.error !== null) throw failure.error;
    for (const u of pending) if (!u.done) u.step += 1;
  }

  const legs = order.map((u) => u.result);
  return { legs, deduplicated: request.pairs.length - uniques.length + local };
}

/**
 * 작업을 모두 끝까지 기다린다(응답 뒤에 외부 호출이 남지 않게). 실패는 fail로 넘긴다.
 * 외부 호출의 실패는 requestJson이 자리를 내놓기 전에 이미 fail을 불러 두고, 응답 해석 단계의 실패는 여기서 넘긴다.
 */
async function settleAll(tasks: Promise<void>[], fail: (error: unknown) => void): Promise<void> {
  await Promise.all(tasks.map((task) => task.catch(fail)));
}

const settle = (u: Unique, leg: Omit<ResolvedLeg, "provider" | "basis"> | null, provider: ResolvedLeg["provider"], basis: DepartureBasis) => {
  if (leg) {
    u.result = { ...leg, provider, basis };
    u.done = true;
  }
};

/**
 * 카카오맵 대중교통 작업 목록. 계획·확정 단계 모두 구간마다 1건이다(다중 목적지·출발 시각 인자가 없다).
 * 결과는 조회 시점 기준이라 반영 방식은 current_traffic이다.
 */
function kakaoTransitTasks(units: Unique[], deps: ResolveDeps): Promise<void>[] {
  const key = deps.config.kakaoKey!;
  return units.map((u) =>
    kakaoTransitLeg(deps.ctx, key, u.from, u.to).then((route) =>
      settle(u, route && { travel_mode: route.travel_mode, travel_minutes: route.minutes }, "kakao", "current_traffic"),
    ),
  );
}

/** 카카오맵 도보 작업 목록. 구간마다 1건, 시각과 무관(time_independent) */
function kakaoWalkTasks(units: Unique[], deps: ResolveDeps): Promise<void>[] {
  const key = deps.config.kakaoKey!;
  return units.map((u) =>
    kakaoWalkLeg(deps.ctx, key, u.from, u.to).then((minutes) =>
      settle(u, minutes === null ? null : { travel_mode: "walk", travel_minutes: minutes }, "kakao", "time_independent"),
    ),
  );
}

/** 카카오 자동차 작업 목록 */
function kakaoTasks(units: Unique[], request: TravelLegsRequest, deps: ResolveDeps): Promise<void>[] {
  const key = deps.config.kakaoKey!;
  const { ctx } = deps;
  const tasks: Promise<void>[] = [];

  if (request.quality === "exact") {
    // 국내는 Asia/Seoul이므로 현지 일시가 곧 KST다. 미래 운행 정보는 현재 이후 시각만 받는다.
    const future = localToUtc(request.departure, "Asia/Seoul").getTime() > deps.now.getTime() + 60_000;
    const departureKst = future ? request.departure.replace(/[-T:]/g, "") : null;
    for (const u of units) {
      tasks.push(
        kakaoCarLeg(ctx, key, u.from, u.to, departureKst).then((minutes) =>
          settle(u, minutes === null ? null : { travel_mode: "car", travel_minutes: minutes }, "kakao", future ? "scheduled" : "current_traffic"),
        ),
      );
    }
    return tasks;
  }

  for (const group of groupBy(units, (u) => pointKey(u.from)).values()) {
    const inRadius = group.filter((u) => fitsKakaoMultiRadius(u.from, u.to));
    const multi = inRadius.length >= KAKAO_MULTI_MIN_DESTINATIONS ? inRadius : [];
    for (const row of chunk(multi, KAKAO_MULTI_MAX_DESTINATIONS)) {
      tasks.push(
        kakaoCarRow(ctx, key, row[0].from, row.map((u) => u.to)).then((minutes) =>
          row.forEach((u, k) => {
            const m = minutes[k];
            settle(u, m === null ? null : { travel_mode: "car", travel_minutes: m }, "kakao", "current_traffic");
          }),
        ),
      );
    }
    for (const u of group.filter((u) => !multi.includes(u))) {
      tasks.push(
        kakaoCarLeg(ctx, key, u.from, u.to, null).then((minutes) =>
          settle(u, minutes === null ? null : { travel_mode: "car", travel_minutes: minutes }, "kakao", "current_traffic"),
        ),
      );
    }
  }
  return tasks;
}

/** Google 수단별 출발 시각 옵션과 기록할 반영 방식 */
function googleOptions(
  mode: GoogleMode,
  from: LatLng,
  request: TravelLegsRequest,
  deps: ResolveDeps,
): { options: GoogleRouteOptions; basis: DepartureBasis } {
  if (mode === "WALK") return { options: {}, basis: "time_independent" };
  const timeZone = timeZoneAt(from);
  if (mode === "TRANSIT") {
    const { instant, basis } = transitDeparture(request.departure, timeZone, deps.now);
    return { options: { departureTime: toRfc3339(instant) }, basis };
  }
  // DRIVE: 확정 단계이고 출발 시각이 미래면 교통 반영(Pro), 아니면 교통 미반영(Essentials, 시각 없음)
  const instant = localToUtc(request.departure, timeZone);
  if (request.quality === "exact" && deps.config.googleTrafficAware && instant.getTime() > deps.now.getTime() + 60_000) {
    return { options: { departureTime: toRfc3339(instant), trafficAware: true }, basis: "scheduled" };
  }
  return { options: {}, basis: "time_independent" };
}

/**
 * 키에 Route Matrix 권한이 없다고 확인된 서버 프로세스에서는 행렬을 다시 시도하지 않는다.
 * (실제 키에서 computeRoutes는 되지만 computeRouteMatrix만 403 ACCESS_DENIED가 나는 경우가 있다.)
 */
let googleMatrixDenied = false;

/** 시험용: 행렬 권한 기억을 지운다 */
export function resetGoogleMatrixState(): void {
  googleMatrixDenied = false;
}

function googleTasks(units: Unique[], request: TravelLegsRequest, deps: ResolveDeps): Promise<void>[] {
  const key = deps.config.googleKey!;
  const { ctx } = deps;
  const tasks: Promise<void>[] = [];
  const modeOf = (u: Unique) => (u.attempts[u.step] as { mode: GoogleMode }).mode;
  const useMatrix = request.quality === "plan" && deps.config.googleRouteMatrix && !googleMatrixDenied;
  // 행렬 호출의 권한 오류는 요청 전체를 멈추지 않고 단건 조회로 바꾼다. 그래서 행렬 호출에는 onFailure를 주지 않고,
  // 권한 오류가 아닌 실패만 직접 넘긴다.
  const matrixCtx: UpstreamContext = { ...ctx, onFailure: undefined };
  const single = (u: Unique, mode: GoogleMode, options: GoogleRouteOptions, basis: DepartureBasis) =>
    googleRoute(ctx, key, u.from, u.to, mode, options).then((route) =>
      settle(u, route && { travel_mode: route.travel_mode, travel_minutes: route.minutes }, "google", basis),
    );

  for (const group of groupBy(units, (u) => `${modeOf(u)}|${pointKey(u.from)}`).values()) {
    const mode = modeOf(group[0]);
    const { options, basis } = googleOptions(mode, group[0].from, request, deps);
    if (useMatrix && group.length >= 2) {
      for (const row of chunk(group, GOOGLE_MATRIX_MAX_ELEMENTS[mode])) {
        tasks.push(
          googleMatrixRow(matrixCtx, key, row[0].from, row.map((u) => u.to), mode, options).then(
            (minutes) =>
              row.forEach((u, k) => {
                const m = minutes[k];
                // 행렬 요소에는 차량 종류가 없다. 계획 단계는 분만 쓰므로 대중교통은 bus로 두고, 확정 단계에서 실제 수단을 받는다.
                const travel_mode = mode === "WALK" ? "walk" : mode === "DRIVE" ? "car" : "bus";
                settle(u, m === null ? null : { travel_mode, travel_minutes: m }, "google", basis);
              }),
            async (error: unknown) => {
              const httpDenied =
                error instanceof TravelServiceError && error.code === "NOT_CONFIGURED" && /HTTP 40[13]/.test(error.message);
              if (!httpDenied) {
                ctx.onFailure?.(error);
                throw error;
              }
              if (!googleMatrixDenied) {
                googleMatrixDenied = true;
                console.warn("[travel-legs] Route Matrix 권한이 없어 이 서버 프로세스에서는 단건 경로 조회(computeRoutes)를 씁니다.");
              }
              await Promise.all(row.map((u) => single(u, mode, options, basis)));
            },
          ),
        );
      }
      continue;
    }
    for (const u of group) tasks.push(single(u, mode, options, basis));
  }
  return tasks;
}
