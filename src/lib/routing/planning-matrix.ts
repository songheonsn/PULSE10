/**
 * 동선 계획용 이동 분 행렬 (F-05·F-14). 실제 API 호출량을 줄이기 위한 순수 함수 모음.
 *
 * 장소 N곳의 모든 방향 구간은 N×(N-1)개다(20곳이면 380개). 대신 이렇게 한다.
 * 1. 후보 구간: 장소마다 직선거리로 가까운 k곳만 고르고, 방향 없이 한 번만 조회한다(A→B를 B→A에도 쓴다).
 *    하루 동선은 가까운 장소끼리 이어지므로 먼 구간을 모두 조회할 필요가 없다.
 * 2. 조회하지 않은 구간: 조회한 후보 구간으로 "분 = a + b × 직선 km"를 맞춰 순서 비교용으로만 채운다.
 *    이 값은 일정에 저장되지 않는다.
 * 3. 계획이 고른 순서에 측정하지 않은 구간이 있으면 그 방향 구간을 조회해 행렬을 고치고 다시 계획한다
 *    (plan-itinerary의 verify 단계). 마지막으로 확정 단계가 실제 출발 시각으로 모든 구간을 다시 조회한다.
 */
import type { LatLng } from "@/types";
import { distanceKm, estimateDevLeg } from "./dev-estimate";

/** 장소마다 조회할 가까운 이웃 수 */
export const DEFAULT_NEIGHBORS = 4;

/** 방향 없는 후보 구간 [i, j] (i < j). 같은 입력이면 같은 순서로 돌려준다. */
export function selectCandidatePairs(points: LatLng[], neighbors = DEFAULT_NEIGHBORS): [number, number][] {
  const n = points.length;
  const keys = new Set<string>();
  const pairs: [number, number][] = [];
  const add = (a: number, b: number) => {
    const [i, j] = a < b ? [a, b] : [b, a];
    const key = `${i},${j}`;
    if (keys.has(key)) return;
    keys.add(key);
    pairs.push([i, j]);
  };
  for (let i = 0; i < n; i++) {
    const nearest = points
      .map((p, j) => ({ j, d: distanceKm(points[i], p) }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.d - b.d || a.j - b.j)
      .slice(0, neighbors);
    for (const { j } of nearest) add(i, j);
  }
  return pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** 조회 결과. 분, 경로 없음(null) */
export type MeasuredLegs = Map<string, number | null>;

export const legKey = (i: number, j: number) => `${i}>${j}`;

export interface PlanningMatrix {
  /** 이동 분. 경로가 없다고 확인된 구간은 Infinity */
  minutes: number[][];
  /** i→j 방향을 실제로 조회했는지 */
  measured: boolean[][];
}

/** 조회한 구간으로 "분 = a + b × km"를 맞춘다. 맞출 자료가 부족하면 null */
function fitLine(samples: { km: number; minutes: number }[]): { a: number; b: number } | null {
  if (samples.length === 0) return null;
  const meanKm = samples.reduce((s, x) => s + x.km, 0) / samples.length;
  const meanMin = samples.reduce((s, x) => s + x.minutes, 0) / samples.length;
  const sxx = samples.reduce((s, x) => s + (x.km - meanKm) ** 2, 0);
  const sxy = samples.reduce((s, x) => s + (x.km - meanKm) * (x.minutes - meanMin), 0);
  if (samples.length >= 3 && sxx > 1e-9) {
    const b = sxy / sxx;
    const a = meanMin - b * meanKm;
    if (b > 0 && a >= 0) return { a, b };
  }
  // 자료가 적거나 기울기가 맞지 않으면 원점을 지나는 비율로 맞춘다.
  return meanKm > 1e-9 ? { a: 0, b: meanMin / meanKm } : null;
}

/**
 * 계획용 행렬을 만든다.
 * - i→j를 조회했으면 그 값, 없고 j→i를 조회했으면 그 값을 쓴다(같은 두 장소의 왕복은 비슷하다고 본다).
 * - 둘 다 없으면 조회 결과로 맞춘 직선 관계로 채운다. 조회 결과가 하나도 없으면 개발용 어림 규칙의 분을 쓴다.
 */
export function buildPlanningMatrix(points: LatLng[], measuredLegs: MeasuredLegs): PlanningMatrix {
  const n = points.length;
  const samples: { km: number; minutes: number }[] = [];
  for (const [key, value] of measuredLegs) {
    if (value === null) continue;
    const [i, j] = key.split(">").map(Number);
    samples.push({ km: distanceKm(points[i], points[j]), minutes: value });
  }
  const line = fitLine(samples);
  const estimate = (i: number, j: number) => {
    const km = distanceKm(points[i], points[j]);
    return line ? Math.round(line.a + line.b * km) : estimateDevLeg(points[i], points[j]).travel_minutes;
  };

  const minutes = points.map(() => points.map(() => 0));
  const measured = points.map(() => points.map(() => false));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const direct = measuredLegs.get(legKey(i, j));
      const reverse = measuredLegs.get(legKey(j, i));
      if (direct !== undefined) {
        minutes[i][j] = direct ?? Infinity;
        measured[i][j] = true;
      } else if (reverse !== undefined) {
        minutes[i][j] = reverse ?? Infinity;
      } else {
        minutes[i][j] = estimate(i, j);
      }
    }
  }
  return { minutes, measured };
}
