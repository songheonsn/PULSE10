/**
 * F-05 자동 동선 계산. 담은 장소를 날짜별로 배분하고 방문 순서·도착 시각·체류시간과
 * 구간별 교통수단·이동시간을 계산한다. 최초 생성(S2)과 재구성(F-14)이 같은 계산을 쓴다.
 *
 * 지키는 규칙 (docs/contracts.md "자동 생성과 수동 편집")
 * - 담은 장소만 쓴다. 핀 장소는 모두 포함한다(날짜·순서·시각은 자유롭게 정한다). 핀이 아닌 장소는 빠질 수 있다.
 * - 그날의 하루 범위 안에서 이동과 체류를 끝낸다. 전날 구간은 다음 날로 이어지지 않는다.
 *   하루 범위는 DAY_WINDOWS(10:00~18:00부터 09:00~21:00까지)에서 고른다. 담은 장소가 가장 많이 들어가는 범위 중 가장 좁은 것을 쓴다.
 *   첫날 시작·마지막 날 종료는 사용자가 넣은 시각이 있으면 그 값을 쓴다.
 * - 알려진 운영시간 안에서 머물고, 알려진 휴무일([])에는 배치하지 않는다. 문을 열기 전이면 여는 시각까지 기다린다.
 *   운영시간 정보가 없는 요일·장소는 배치를 막지 않되, 10:00~20:00(박물관·궁·공원·시장 등은 10:00~18:00) 안에만 넣는다.
 *   이 어림 시간 때문에 핀을 넣지 못하면 핀에는 적용하지 않는다(모르는 정보를 이유로 핀을 빼거나 실패하지 않는다).
 *
 * 알고리즘 (시간 제약이 있는 다중 경로 오리엔티어링 문제를 휴리스틱으로 푼다. 난수를 쓰지 않아 같은 입력이면 같은 결과)
 * 1. 장소별 체류 분(분류 기본값, 운영시간이 짧으면 줄임)과 배치 가능한 날짜를 구한다. 갈 수 있는 날이 없는 핀은 즉시 실패.
 * 2. 장소 사이 이동 분 행렬을 만든다. 실제 API 호출을 줄이기 위해 장소마다 가까운 4곳(후보 구간)만 일괄 조회하고
 *    (getTravelLegs, 방향 없이 한 번), 나머지는 조회 값으로 맞춘 "분 = a + b × 직선 km"로 순서 비교에만 쓴다
 *    (@/lib/routing/planning-matrix). 일괄 조회 함수가 없으면 예전처럼 모든 방향을 getTravelLeg로 조회한다.
 * 3. 핀 배치: 서로 먼 핀부터 빈 날에 하나씩 씨앗으로 놓고(k-center), 남은 핀은 regret 삽입으로 넣는다.
 *    실패하면 제약이 큰 핀부터 최소 비용 삽입으로 다시 시도한다. 그래도 남는 핀이 있으면 NO_FEASIBLE_ROUTE.
 * 4. 나머지 장소를 regret 삽입으로 넣는다(갈 수 있는 날이 적은 장소를 먼저, 동선이 가장 적게 늘어나는 날·위치에).
 *    빈 날에 기존 배치와 먼 장소를 씨앗으로 먼저 놓는 배치와 씨앗 없는 배치를 함께 만들어 5단계 후 더 나은 쪽을 고른다.
 * 5. 개선: 날짜 안 순서 바꾸기(or-opt·2-opt), 날짜 사이 옮기기·맞바꾸기로 이동·대기 시간을 줄이고,
 *    줄어든 시간에 빠진 장소를 다시 넣는다. 핀이 아닌 장소 하나를 빼서 빠진 장소 둘 이상을 넣을 수 있으면 바꾼다.
 * 5-1. 검증: 고른 순서에 실제로 조회하지 않은 방향의 구간이 있으면 그 구간만 조회해 행렬을 고치고 3~5단계를 다시 한다
 *    (최대 MAX_VERIFY_ROUNDS번). 같은 입력이면 같은 결과가 나오므로 고른 순서의 모든 구간이 실제 값으로 비교된다.
 * 6. 확정: 날짜별로 실제 출발 시각을 넣어 getTravelLeg를 다시 부르고 도착 시각을 계산한다.
 *    시간 안에 못 넣게 되거나 구간에 경로가 없으면 비핀 장소를 빼고 그날을 다시 계산한다. 핀 장소는 빼지 않는다
 *    (핀끼리 이어지는 구간에 경로가 없거나 핀을 시간 안에 못 넣으면 NO_FEASIBLE_ROUTE, 호출한 화면은 이전 일정을 유지한다).
 *    확정 단계의 조회는 한 번의 계산 안에서만 쓰는 세션(createLegSession)으로 해, 다시 계산할 때 출발지·도착지·
 *    출발 시각이 같은 구간은 다시 조회하지 않고, 한 조회가 실패하면 다른 날짜의 새 조회도 시작하지 않는다.
 *    (실제 제공자는 출발 시각에 따라 값이 달라질 수 있다) 맞지 않게 된 핀이 아닌 장소는 뺀다.
 *
 * 비용 = 이동 분 + 대기 분 × 0.3 + 0.5 × (하루 사용 분)² ÷ 하루 길이(날짜 균형).
 * 장소 수를 늘리는 것이 먼저이고, 같은 장소 수에서 비용을 줄인다.
 */
import { addMinutes, getDateForDay, getDayCount } from "@/lib/trip";
import { DAY_WINDOWS, type DayHours } from "@/lib/day-hours";
import { dayWindowMinutes, earliestFittingArrive, toMinutes, weekdayOfDay } from "@/lib/rebuild/schedule-rules";
import { createUuid, toIsoTimestamp } from "@/lib/trip-draft";
import {
  assertTravelLeg,
  createLegSession,
  TravelLegError,
  type GetTravelLeg,
  type GetTravelLegs,
  type LegSession,
} from "@/lib/routing/travel-leg";
import { buildPlanningMatrix, legKey, selectCandidatePairs, type MeasuredLegs } from "@/lib/routing/planning-matrix";
import type { ItineraryItem, Place, ScheduleResult, TravelLeg, Trip, TripDraft, TripPlace, Weekday } from "@/types";

const RETRY_HINT = "핀이나 장소를 바꾼 뒤 다시 시도해 주세요.";
const WAIT_WEIGHT = 0.3;
/**
 * 날짜 균형 가중치. 하루 사용 시간(첫 도착~마지막 체류 종료)의 제곱에 비례하는 벌점을 더해
 * 한 날에 몰고 다른 날을 비우는 배치보다 고르게 나눈 배치를 고른다. (60분짜리 장소 하나를 꽉 찬 날에서
 * 한가한 날로 옮길 때 이동이 30분 안팎 늘어나는 정도까지는 균형을 택한다)
 */
const BALANCE_WEIGHT = 0.5;
const EPS = 1e-6;
/** 운영시간이 짧아 기본 체류를 다 못 채울 때 줄일 수 있는 최소 체류 분 */
export const MIN_STAY_MINUTES = 30;
/** 개선 단계 반복 상한. 장소가 많아도 계산이 길어지지 않게 한다. */
const MAX_IMPROVE_ROUNDS = 6;
/** 고른 순서를 실제 조회 값으로 검증하며 다시 계획하는 최대 횟수 */
export const MAX_VERIFY_ROUNDS = 3;

/** 분류별 기본 체류 분. 지도 API에 체류 정보가 없어 분류 이름의 키워드로 정한다. */
const STAY_RULES: { pattern: RegExp; minutes: number }[] = [
  { pattern: /카페|디저트|베이커리/, minutes: 60 },
  { pattern: /시장|쇼핑|거리|상점/, minutes: 60 },
  { pattern: /식당|음식|맛집|레스토랑/, minutes: 60 },
  { pattern: /미술관|박물관|전시|갤러리|테마파크|놀이/, minutes: 90 },
  { pattern: /관광|명소|해수욕|해변|공원|마을|사찰|궁/, minutes: 90 },
];
const DEFAULT_STAY_MINUTES = 75;

export function defaultStayMinutes(category: string): number {
  return STAY_RULES.find((rule) => rule.pattern.test(category))?.minutes ?? DEFAULT_STAY_MINUTES;
}

export interface PlanItineraryOptions {
  /** 구간 이동 조회 (화면 연동에서는 공통 getTravelLeg). 확정 단계에서 실제 출발 시각으로 부른다. */
  travelLeg: GetTravelLeg;
  /** 여러 구간 일괄 조회(계획 단계, 화면 연동에서는 공통 getTravelLegs). 없으면 모든 방향을 travelLeg로 조회한다. */
  travelLegs?: GetTravelLegs;
  /** 계산 시각(last_routed_at). 생략하면 현재 시각 */
  now?: Date;
  /** 시도할 하루 범위(좁은 것부터). 생략하면 DAY_WINDOWS */
  dayWindows?: readonly DayHours[];
}

/** 배치 후보 장소 */
interface Node {
  tripPlace: TripPlace;
  place: Place;
  pinned: boolean;
  stay: number;
  /** 배치할 수 있는 날짜 (0부터 시작하는 일차 인덱스) */
  days: number[];
}

interface DaySim {
  arrives: number[];
  travel: number;
  wait: number;
  /** 하루 시작부터 마지막 체류 종료까지 분 */
  busy: number;
}

class PlanningError extends Error {}

const describe = (nodes: Node[]) => {
  const names = nodes.slice(0, 3).map((n) => `'${n.place.name}'`).join(", ");
  return nodes.length > 3 ? `${names} 외 ${nodes.length - 3}곳` : names;
};

/** 그날 하루 범위와 운영시간이 겹치는 가장 긴 연속 시간(분) */
function longestOpenWindow(trip: Trip, place: Place, dayNo: number): number {
  const { start: dayStart, end: dayEnd } = dayWindowMinutes(trip, dayNo);
  const ranges = place.opening_hours?.[weekdayOfDay(trip, dayNo)];
  if (ranges === undefined) return dayEnd - dayStart;
  return ranges.reduce(
    (max, r) => Math.max(max, Math.min(toMinutes(r.closes_at), dayEnd) - Math.max(toMinutes(r.opens_at), dayStart)),
    0,
  );
}

/**
 * 운영시간을 모르는 요일에 자동으로 넣는 시간. 하루가 09:00~21:00까지 늘어나도 닫았을 수 있는 시각에는 넣지 않는다.
 * 박물관·궁·시장처럼 일찍 닫는 곳이 많은 분류는 저녁을 더 일찍 막는다. 분류는 지도 제공자의 세부 이름이라("국밥", "고궁,궁") 키워드로 본다.
 */
const EARLY_CLOSING =
  /박물관|미술관|전시|갤러리|기념관|과학관|문화|궁|유적|사적|성곽|사찰|절|성당|교회|관광|명소|공원|수목원|식물원|동물원|아쿠아리움|테마|전망|체험|마을|시장|도서관|museum|gallery|palace|temple|shrine|church|cathedral|castle|park|garden|zoo|aquarium|attraction|landmark|market|library/i;
const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** 계산에만 쓰는 장소. 운영시간을 모르는 요일만 어림 시간으로 채운다. 초안의 값은 바꾸지 않는다. */
function withAssumedHours(place: Place): Place {
  const range = [{ opens_at: "10:00", closes_at: EARLY_CLOSING.test(place.category) ? "18:00" : "20:00" }];
  return { ...place, opening_hours: { ...Object.fromEntries(WEEKDAYS.map((day) => [day, range])), ...place.opening_hours } };
}

/** relaxPins: 핀에는 어림 운영시간을 쓰지 않는다. 아니어도 어림 시간으로 갈 수 있는 날이 없는 핀에는 쓰지 않는다. */
function buildNodes(draft: TripDraft, dayCount: number, relaxPins: boolean): Node[] {
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  return [...draft.trip_places]
    .sort((a, b) => a.list_no - b.list_no)
    .flatMap((tripPlace): Node[] => {
      const original = placeById.get(tripPlace.place_id);
      if (!original) return [];
      const pinned = tripPlace.is_pinned;
      const nodeFor = (place: Place): Node => {
        const windows = Array.from({ length: dayCount }, (_, d) => longestOpenWindow(draft.trip, place, d + 1));
        const stay = Math.min(defaultStayMinutes(place.category), Math.max(...windows));
        const days = stay >= MIN_STAY_MINUTES ? windows.flatMap((w, d) => (w >= stay ? [d] : [])) : [];
        return { tripPlace, place, pinned, stay, days };
      };
      if (pinned && relaxPins) return [nodeFor(original)];
      const node = nodeFor(withAssumedHours(original));
      return [pinned && node.days.length === 0 ? nodeFor(original) : node];
    });
}

/** 계획용 이동 분 행렬과, 고른 순서를 검증할 때 쓸 조회 상태 */
interface TravelMatrix {
  minutes: number[][];
  /** i→j 방향을 실제로 조회했는지. 모든 방향 조회(예전 방식)면 모두 true */
  measured: boolean[][];
  /** 측정하지 않은 방향 구간을 조회해 행렬을 고친다. 고친 구간이 있으면 true */
  refine(pairs: [number, number][]): Promise<boolean>;
}

const pointOf = (node: Node) => ({ lat: node.place.lat, lng: node.place.lng });

/** 일괄 조회가 있으면 후보 구간만 조회한 행렬, 없으면 모든 방향을 조회한 행렬 */
async function buildTravelMatrix(
  nodes: Node[],
  departure: string,
  session: LegSession,
  travelLegs: GetTravelLegs | undefined,
): Promise<TravelMatrix> {
  const points = nodes.map(pointOf);
  if (!travelLegs) return buildFullMatrix(nodes, departure, session);

  const measuredLegs: MeasuredLegs = new Map();
  const fetchPairs = async (pairs: [number, number][]) => {
    const legs = await travelLegs(points, pairs, departure);
    if (!Array.isArray(legs) || legs.length !== pairs.length) throw new TravelLegError("이동 정보 응답 형식이 다릅니다.");
    pairs.forEach(([i, j], k) => {
      const leg = legs[k];
      measuredLegs.set(legKey(i, j), leg === null ? null : assertTravelLeg(leg).travel_minutes);
    });
  };
  await fetchPairs(selectCandidatePairs(points));
  const matrix: TravelMatrix = {
    ...buildPlanningMatrix(points, measuredLegs),
    async refine(pairs) {
      const missing = pairs.filter(([i, j]) => !measuredLegs.has(legKey(i, j)));
      if (missing.length === 0) return false;
      await fetchPairs(missing);
      Object.assign(matrix, buildPlanningMatrix(points, measuredLegs));
      return true;
    },
  };
  return matrix;
}

/** 예전 방식: 모든 방향 N×(N-1) 구간을 travelLeg로 조회한다(일괄 조회가 없는 시험·개발용). 경로 없음은 Infinity */
async function buildFullMatrix(nodes: Node[], departure: string, session: LegSession): Promise<TravelMatrix> {
  const minutes = nodes.map(() => nodes.map(() => 0));
  const jobs: Promise<void>[] = [];
  nodes.forEach((from, i) =>
    nodes.forEach((to, j) => {
      if (i === j) return;
      jobs.push(
        session.get(pointOf(from), pointOf(to), departure).then((leg) => {
          minutes[i][j] = leg ? leg.travel_minutes : Infinity;
        }),
      );
    }),
  );
  await Promise.all(jobs);
  return { minutes, measured: nodes.map(() => nodes.map(() => true)), refine: async () => false };
}

/** 날짜별 경로를 만들고 고치는 계산기. 경로는 노드 인덱스 배열이다. */
class RoutePlanner {
  readonly routes: number[][];
  private readonly costs: number[];
  private readonly windows: { start: number; end: number }[];
  private readonly trip: Trip;
  private readonly nodes: Node[];
  private readonly matrix: number[][];

  constructor(trip: Trip, nodes: Node[], matrix: number[][], dayCount: number) {
    this.trip = trip;
    this.nodes = nodes;
    this.matrix = matrix;
    this.routes = Array.from({ length: dayCount }, () => []);
    this.costs = Array.from({ length: dayCount }, () => 0);
    this.windows = this.routes.map((_, day) => dayWindowMinutes(trip, day + 1));
  }

  /** 행렬 이동 분으로 그날 경로의 시각을 계산한다. 하루 범위·운영시간을 못 지키면 null */
  simulate(day: number, route: number[]): DaySim | null {
    const arrives: number[] = [];
    let travel = 0;
    let wait = 0;
    const dayStart = this.windows[day].start;
    let leave = dayStart;
    for (const [k, i] of route.entries()) {
      const leg = k === 0 ? 0 : this.matrix[route[k - 1]][i];
      const earliest = k === 0 ? dayStart : leave + leg;
      const node = this.nodes[i];
      const arrive = earliestFittingArrive(this.trip, node.place, day + 1, earliest, node.stay);
      if (arrive === null) return null;
      travel += leg;
      wait += arrive - earliest;
      arrives.push(arrive);
      leave = arrive + node.stay;
    }
    return { arrives, travel, wait, busy: leave - dayStart };
  }

  cost(day: number, route: number[]): number {
    if (route.length === 0) return 0;
    const sim = this.simulate(day, route);
    if (!sim) return Infinity;
    const { start, end } = this.windows[day];
    const dayLength = Math.max(1, end - start);
    return sim.travel + WAIT_WEIGHT * sim.wait + (BALANCE_WEIGHT * sim.busy * sim.busy) / dayLength;
  }

  setRoute(day: number, route: number[]): void {
    this.routes[day] = route;
    this.costs[day] = this.cost(day, route);
  }

  clone(): RoutePlanner {
    const copy = new RoutePlanner(this.trip, this.nodes, this.matrix, this.routes.length);
    this.routes.forEach((route, day) => copy.setRoute(day, [...route]));
    return copy;
  }

  /** 전체 비용(이동 + 대기 가중) */
  totalCost(): number {
    return this.costs.reduce((sum, c) => sum + c, 0);
  }

  placed(): Set<number> {
    return new Set(this.routes.flat());
  }

  isEmpty(day: number): boolean {
    return this.routes[day].length === 0;
  }

  /** 날짜별 가장 싼 삽입. 비용이 작은 순 */
  insertions(i: number): { day: number; pos: number; delta: number }[] {
    const options: { day: number; pos: number; delta: number }[] = [];
    for (const day of this.nodes[i].days) {
      const route = this.routes[day];
      let best: { day: number; pos: number; delta: number } | null = null;
      for (let pos = 0; pos <= route.length; pos++) {
        const delta = this.cost(day, [...route.slice(0, pos), i, ...route.slice(pos)]) - this.costs[day];
        if (delta < (best?.delta ?? Infinity)) best = { day, pos, delta };
      }
      if (best) options.push(best);
    }
    return options.sort((a, b) => a.delta - b.delta || a.day - b.day);
  }

  insertAt(i: number, day: number, pos: number): void {
    const route = this.routes[day];
    this.setRoute(day, [...route.slice(0, pos), i, ...route.slice(pos)]);
  }

  /** 두 장소 사이 거리(왕복 평균 이동 분) */
  private gap(i: number, j: number): number {
    return (this.matrix[i][j] + this.matrix[j][i]) / 2;
  }

  /**
   * 빈 날마다 이미 놓인 장소와 가장 먼 후보를 하나씩 놓는다(k-center). 서로 먼 장소가 다른 날로 나뉜다.
   * 놓을 날은 다른 후보가 덜 필요로 하는 빈 날을 고른다.
   */
  seedEmptyDays(candidates: number[]): void {
    const pending = new Set(candidates.filter((i) => !this.placed().has(i)));
    for (;;) {
      const placed = [...this.placed()];
      const options = [...pending].filter((i) => this.nodes[i].days.some((d) => this.isEmpty(d)));
      if (options.length === 0) return;
      const spread = (i: number) => (placed.length === 0 ? 0 : Math.min(...placed.map((p) => this.gap(i, p))));
      const pick = options.reduce((best, i) => {
        const a = this.nodes[i].days.length;
        const b = this.nodes[best].days.length;
        // 처음에는 갈 수 있는 날이 적은 장소, 그다음은 기존 배치에서 가장 먼 장소
        if (placed.length === 0) return a < b ? i : best;
        const diff = spread(i) - spread(best);
        return diff > EPS || (Math.abs(diff) <= EPS && a < b) ? i : best;
      });
      const demand = (day: number) =>
        [...pending]
          .filter((i) => i !== pick && this.nodes[i].days.includes(day))
          .reduce((sum, i) => sum + 1 / this.nodes[i].days.length, 0);
      const day = this.nodes[pick].days
        .filter((d) => this.isEmpty(d))
        .reduce((best, d) => (demand(d) < demand(best) - EPS ? d : best));
      pending.delete(pick);
      if (this.cost(day, [pick]) < Infinity) this.insertAt(pick, day, 0);
    }
  }

  /**
   * regret 삽입: 가장 좋은 날과 두 번째 날의 비용 차이가 큰 장소(놓칠 위험이 큰 장소)부터 넣는다.
   * 넣지 못한 장소를 돌려준다.
   */
  regretInsert(candidates: number[]): number[] {
    const pending = new Set(candidates.filter((i) => !this.placed().has(i)));
    for (;;) {
      let choice: { i: number; day: number; pos: number; delta: number; regret: number } | null = null;
      for (const i of pending) {
        const [best, second] = this.insertions(i);
        if (!best) continue;
        const regret = second ? second.delta - best.delta : Infinity;
        if (!choice) {
          choice = { i, ...best, regret };
          continue;
        }
        // 같은 regret이면 동선이 덜 늘어나는 장소, 그것도 같으면 짧게 머무는 장소(더 많이 넣기 위해)
        const sameRegret = regret === choice.regret || Math.abs(regret - choice.regret) <= EPS;
        const sameDelta = Math.abs(best.delta - choice.delta) <= EPS;
        const better =
          regret > choice.regret + EPS ||
          (sameRegret &&
            (best.delta < choice.delta - EPS || (sameDelta && this.nodes[i].stay < this.nodes[choice.i].stay)));
        if (better) choice = { i, ...best, regret };
      }
      if (!choice) return [...pending];
      this.insertAt(choice.i, choice.day, choice.pos);
      pending.delete(choice.i);
    }
  }

  /** 넣을 수 있는 장소를 비용이 가장 적게 느는 것부터 넣는다. 넣은 수를 돌려준다. */
  cheapestInsert(candidates: number[]): number {
    let count = 0;
    const pending = new Set(candidates.filter((i) => !this.placed().has(i)));
    for (;;) {
      let choice: { i: number; day: number; pos: number; delta: number } | null = null;
      for (const i of pending) {
        const [best] = this.insertions(i);
        if (best && (!choice || best.delta < choice.delta - EPS)) choice = { i, ...best };
      }
      if (!choice) return count;
      this.insertAt(choice.i, choice.day, choice.pos);
      pending.delete(choice.i);
      count++;
    }
  }

  /** 날짜 안에서 한 곳 옮기기(or-opt)와 구간 뒤집기(2-opt)로 비용을 줄인다. */
  improveWithinDays(): boolean {
    let changed = false;
    this.routes.forEach((_, day) => {
      for (let guard = 0; guard < 200; guard++) {
        const route = this.routes[day];
        const base = this.costs[day];
        let next: number[] | null = null;
        for (let a = 0; a < route.length && !next; a++) {
          for (let b = 0; b < route.length && !next; b++) {
            if (a === b) continue;
            const moved = route.filter((_, k) => k !== a);
            moved.splice(b, 0, route[a]);
            if (this.cost(day, moved) < base - EPS) next = moved;
          }
        }
        for (let a = 0; a < route.length - 1 && !next; a++) {
          for (let b = a + 1; b < route.length && !next; b++) {
            const reversed = [...route.slice(0, a), ...route.slice(a, b + 1).reverse(), ...route.slice(b + 1)];
            if (this.cost(day, reversed) < base - EPS) next = reversed;
          }
        }
        if (!next) break;
        this.setRoute(day, next);
        changed = true;
      }
    });
    return changed;
  }

  /** 날짜 사이 옮기기·맞바꾸기로 전체 비용을 줄인다. */
  improveAcrossDays(): boolean {
    let changed = false;
    const dayCount = this.routes.length;
    for (let from = 0; from < dayCount; from++) {
      for (let k = 0; k < this.routes[from].length; k++) {
        const i = this.routes[from][k];
        const rest = this.routes[from].filter((_, x) => x !== k);
        const restCost = this.cost(from, rest);
        if (restCost === Infinity) continue;
        for (const to of this.nodes[i].days) {
          if (to === from) continue;
          const target = this.routes[to];
          for (let pos = 0; pos <= target.length; pos++) {
            const moved = [...target.slice(0, pos), i, ...target.slice(pos)];
            const after = restCost + this.cost(to, moved);
            if (after < this.costs[from] + this.costs[to] - EPS) {
              this.setRoute(from, rest);
              this.setRoute(to, moved);
              changed = true;
              k = -1; // 바뀐 날을 처음부터 다시 본다
              break;
            }
          }
          if (k === -1) break;
        }
      }
    }
    for (let a = 0; a < dayCount; a++) {
      for (let b = a + 1; b < dayCount; b++) {
        for (let x = 0; x < this.routes[a].length; x++) {
          for (let y = 0; y < this.routes[b].length; y++) {
            const i = this.routes[a][x];
            const j = this.routes[b][y];
            if (!this.nodes[i].days.includes(b) || !this.nodes[j].days.includes(a)) continue;
            const ra = this.routes[a].map((v, z) => (z === x ? j : v));
            const rb = this.routes[b].map((v, z) => (z === y ? i : v));
            if (this.cost(a, ra) + this.cost(b, rb) < this.costs[a] + this.costs[b] - EPS) {
              this.setRoute(a, ra);
              this.setRoute(b, rb);
              changed = true;
            }
          }
        }
      }
    }
    return changed;
  }

  /** 핀이 아닌 장소 하나를 빼고 빠진 장소를 둘 이상 넣을 수 있으면 바꾼다. 장소 수를 늘린다. */
  exchangeForMore(unplaced: () => number[]): boolean {
    let changed = false;
    for (let day = 0; day < this.routes.length; day++) {
      for (let k = 0; k < this.routes[day].length; k++) {
        const removed = this.routes[day][k];
        if (this.nodes[removed].pinned) continue;
        const waiting = unplaced();
        if (waiting.length < 2) return changed;
        const snapshot = this.routes.map((r) => [...r]);
        this.setRoute(day, this.routes[day].filter((_, x) => x !== k));
        const gained = this.cheapestInsert(waiting);
        if (gained >= 2) {
          changed = true;
          k = -1;
          continue;
        }
        snapshot.forEach((route, d) => this.setRoute(d, route));
      }
    }
    return changed;
  }
}

/** 핀 장소를 먼저 배치한다. 모두 넣으면 planner, 못 넣으면 빠진 핀 */
function placePins(trip: Trip, nodes: Node[], matrix: number[][], dayCount: number): RoutePlanner | Node[] {
  const pins = nodes.flatMap((n, i) => (n.pinned ? [i] : []));

  // 1차: 서로 먼 핀을 다른 날의 씨앗으로 두고 regret 삽입
  const first = new RoutePlanner(trip, nodes, matrix, dayCount);
  first.seedEmptyDays(pins);
  const missedFirst = first.regretInsert(pins);
  if (missedFirst.length === 0) return first;

  // 2차: 씨앗 없이 갈 수 있는 날이 적고 오래 머무는 핀부터 최소 비용 위치에 넣는다
  const second = new RoutePlanner(trip, nodes, matrix, dayCount);
  const ordered = [...pins].sort((a, b) => nodes[a].days.length - nodes[b].days.length || nodes[b].stay - nodes[a].stay);
  const missedSecond: number[] = [];
  for (const i of ordered) {
    const [best] = second.insertions(i);
    if (best) second.insertAt(i, best.day, best.pos);
    else missedSecond.push(i);
  }
  if (missedSecond.length === 0) return second;

  const missed = missedSecond.length < missedFirst.length ? missedSecond : missedFirst;
  return missed.map((i) => nodes[i]);
}

/** 개선 단계: 순서·날짜를 바꿔 비용을 줄이고, 줄어든 시간에 빠진 장소를 넣는다. */
function improve(planner: RoutePlanner, others: number[]): void {
  const unplaced = () => {
    const placed = planner.placed();
    return others.filter((i) => !placed.has(i));
  };
  for (let round = 0; round < MAX_IMPROVE_ROUNDS; round++) {
    let changed = planner.improveWithinDays();
    changed = planner.improveAcrossDays() || changed;
    changed = planner.cheapestInsert(unplaced()) > 0 || changed;
    changed = planner.exchangeForMore(unplaced) || changed;
    if (!changed) break;
  }
}

/** 확정: 실제 출발 시각으로 구간을 다시 조회해 그날 일정 항목을 만든다. 맞지 않는 핀이 아닌 장소는 뺀다. */
async function finalizeDay(
  draft: TripDraft,
  nodes: Node[],
  day: number,
  initial: number[],
  session: LegSession,
): Promise<ItineraryItem[]> {
  const { trip } = draft;
  const dayNo = day + 1;
  const date = getDateForDay(trip.start_date, dayNo);
  let route = [...initial];

  for (;;) {
    const items: ItineraryItem[] = [];
    let leave = dayWindowMinutes(trip, dayNo).start;
    let failedAt = -1;
    let noRouteAt = -1;
    for (const [k, i] of route.entries()) {
      const node = nodes[i];
      const leg =
        k === 0 ? null : await session.get(pointOf(nodes[route[k - 1]]), pointOf(node), `${date}T${addMinutes("00:00", leave)}`);
      if (k > 0 && leg === null) {
        noRouteAt = k;
        break;
      }
      const earliest = leave + (leg?.travel_minutes ?? 0);
      const arrive = earliestFittingArrive(trip, node.place, dayNo, earliest, node.stay);
      if (arrive === null) {
        failedAt = k;
        break;
      }
      items.push({
        id: createUuid(),
        trip_id: trip.id,
        trip_place_id: node.tripPlace.id,
        day_no: dayNo,
        seq: k + 1,
        arrive_time: addMinutes("00:00", arrive),
        stay_minutes: node.stay,
        travel_mode: leg?.travel_mode ?? null,
        travel_minutes: leg?.travel_minutes ?? null,
        recalculated: false,
      });
      leave = arrive + node.stay;
    }
    if (noRouteAt !== -1) {
      // 앞 장소 → 이 장소 경로가 없다. 원인인 쪽을 골라 빼고 다시 계산한다. 둘 다 핀이면 실패.
      const from = route[noRouteAt - 1];
      const to = route[noRouteAt];
      const drop = await chooseNoRouteDrop(nodes, route, noRouteAt, `${date}T${addMinutes("00:00", leave)}`, session);
      if (drop === null) {
        throw new PlanningError(
          `핀 장소 ${describe([nodes[from], nodes[to]])} 사이의 이동 경로를 찾지 못해 ${dayNo}일차에 함께 넣지 못했어요.`,
        );
      }
      route = route.filter((i) => i !== drop);
      continue;
    }
    if (failedAt === -1) return items;

    // 맞지 않게 된 지점까지에서 핀이 아닌 장소를 하나 뺀다(실패 지점 우선, 없으면 그 앞에서 가장 오래 머무는 곳).
    const candidates = route.slice(0, failedAt + 1).filter((i) => !nodes[i].pinned);
    if (candidates.length === 0) {
      throw new PlanningError(`핀 장소 ${describe([nodes[route[failedAt]]])}을(를) ${dayNo}일차 시간 안에 넣지 못했어요.`);
    }
    const drop = !nodes[route[failedAt]].pinned
      ? route[failedAt]
      : candidates.reduce((a, b) => (nodes[b].stay > nodes[a].stay ? b : a));
    route = route.filter((i) => i !== drop);
  }
}

/**
 * 확정 단계에서 route[k-1] → route[k] 경로가 없을 때 뺄 장소. 핀은 빼지 않는다(둘 다 핀이면 null).
 * 둘 다 비핀이면 어느 쪽이 원인인지 본다. 출발지에서 그다음 장소(route[k+1])로 가는 경로도 없으면 출발지가 원인
 * (예: 그날 첫 장소에서만 나가는 길이 없음)이므로 출발지를 빼고, 있으면 도착지를 뺀다. 확인 조회는 같은 출발 시각이라
 * 다시 계산할 때 세션에서 그대로 재사용된다. 다음 장소가 없으면 도착지를 뺀다.
 */
async function chooseNoRouteDrop(
  nodes: Node[],
  route: number[],
  k: number,
  departure: string,
  session: LegSession,
): Promise<number | null> {
  const from = route[k - 1];
  const to = route[k];
  if (nodes[from].pinned && nodes[to].pinned) return null;
  if (nodes[from].pinned) return to;
  if (nodes[to].pinned) return from;
  const next = route[k + 1];
  if (next === undefined) return to;
  const probe = await session.get(pointOf(nodes[from]), pointOf(nodes[next]), departure);
  return probe === null ? from : to;
}

/** 개선 단계를 뺀 빠른 배치. 하루 범위를 고를 때 몇 곳이 들어가는지만 본다. */
function quickPlan(trip: Trip, nodes: Node[], matrix: number[][], dayCount: number): RoutePlanner | Node[] {
  const planner = placePins(trip, nodes, matrix, dayCount);
  if (!Array.isArray(planner)) planner.regretInsert(nodes.flatMap((n, i) => (!n.pinned && n.days.length > 0 ? [i] : [])));
  return planner;
}

/**
 * 3~5단계: 핀 배치 → 나머지 장소 배치 → 개선. 같은 행렬이면 항상 같은 결과다.
 * 핀을 모두 넣지 못하면 빠진 핀 목록을 돌려준다.
 */
function planRoutes(trip: Trip, nodes: Node[], matrix: number[][], dayCount: number): RoutePlanner | Node[] {
  const pinned = placePins(trip, nodes, matrix, dayCount);
  if (Array.isArray(pinned)) return pinned;
  const others = nodes.flatMap((n, i) => (!n.pinned && n.days.length > 0 ? [i] : []));
  // 빈 날에 씨앗을 두고 시작하는 배치(날짜를 고르게 씀)와 씨앗 없이 regret 삽입만 하는 배치(가까운 곳을 모음)를
  // 모두 만들어 개선한 뒤, 장소가 더 많고 비용이 더 적은 쪽을 쓴다.
  return [true, false]
    .map((seed) => {
      const candidate = pinned.clone();
      if (seed) candidate.seedEmptyDays(others);
      candidate.regretInsert(others);
      improve(candidate, others);
      return candidate;
    })
    .reduce((best, c) => {
      const diff = c.placed().size - best.placed().size;
      return diff > 0 || (diff === 0 && c.totalCost() < best.totalCost() - EPS) ? c : best;
    });
}

/**
 * 동선 계산 본체. 성공하면 itinerary_items 전체와 last_routed_at을 바꾼 초안을 돌려준다.
 * 장소 수 상태(F-06)는 여기서 정하지 않고 ok/null로 초기화한다(이전 배너를 이어 붙이지 않는다).
 * 이동 조회 실패는 TravelLegError를 그대로 던진다. 호출부가 ROUTING_UNAVAILABLE로 바꾼다.
 */
export async function planItinerary(draft: TripDraft, options: PlanItineraryOptions): Promise<ScheduleResult> {
  const result = await planWithHours(draft, options, false);
  if (result.ok) return result;
  // 핀의 운영시간을 모를 때 쓴 어림 시간 때문에 실패했을 수 있으므로, 핀에는 쓰지 않고 한 번 더 계산한다.
  const pins = new Set(draft.trip_places.filter((tp) => tp.is_pinned).map((tp) => tp.place_id));
  const guessed = draft.places.some((p) => pins.has(p.id) && WEEKDAYS.some((day) => p.opening_hours?.[day] === undefined));
  return guessed ? planWithHours(draft, options, true) : result;
}

async function planWithHours(draft: TripDraft, options: PlanItineraryOptions, relaxPins: boolean): Promise<ScheduleResult> {
  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);
  const noRoute = (message: string): ScheduleResult => ({ ok: false, code: "NO_FEASIBLE_ROUTE", message });

  if (draft.trip_places.length === 0) {
    return noRoute("담은 장소가 없어 동선을 짤 수 없어요. 장소를 담은 뒤 다시 시도해 주세요.");
  }
  if (!Number.isInteger(dayCount) || dayCount < 1) return noRoute("여행 날짜가 올바르지 않아요. 여행 정보를 확인해 주세요.");

  // 하루 범위마다 체류 분과 갈 수 있는 날이 달라진다. 장소의 순서(인덱스)는 모든 범위에서 같다.
  const levels = (options.dayWindows ?? DAY_WINDOWS).map((window) => {
    const levelDraft: TripDraft = { ...draft, trip: { ...trip, ...window } };
    return { draft: levelDraft, nodes: buildNodes(levelDraft, dayCount, relaxPins) };
  });
  const widest = levels[levels.length - 1];
  if (widest.nodes.length !== draft.trip_places.length) {
    return noRoute(`담은 장소의 정보를 찾지 못했어요. ${RETRY_HINT}`);
  }

  const closedPins = widest.nodes.filter((n) => n.pinned && n.days.length === 0);
  // 운영시간을 모르는 핀은 휴무라고 말하지 않는다. 남은 이유는 여행의 하루 시간이 짧은 것뿐이다.
  const unknownPins = closedPins.filter((n) => !n.place.opening_hours);
  if (unknownPins.length > 0) {
    return noRoute(`여행 시간이 짧아 핀 장소 ${describe(unknownPins)}을(를) 넣을 수 없어요. ${RETRY_HINT}`);
  }
  if (closedPins.length > 0) {
    return noRoute(
      `핀 장소 ${describe(closedPins)}은(는) 여행 기간 동안 휴무이거나 하루 시간과 운영시간이 맞지 않아 넣을 수 없어요. ${RETRY_HINT}`,
    );
  }

  // 이번 계산에서만 쓰는 구간 조회 세션(같은 조회 재사용, 실패 뒤 새 조회 중단). 계산이 끝나면 버린다.
  const session = createLegSession(options.travelLeg);
  const matrix = await buildTravelMatrix(
    widest.nodes,
    `${trip.start_date}T${levels[0].draft.trip.day_start_time}`,
    session,
    options.travelLegs,
  );
  const plan = ({ draft: { trip: levelTrip }, nodes }: (typeof levels)[number]) =>
    planRoutes(levelTrip, nodes, matrix.minutes, dayCount);

  // 하루 범위 고르기: 새 조회 없이 좁은 범위부터 개선 단계를 뺀 빠른 배치로 몇 곳이 들어가는지 세고,
  // 가장 많이 들어가는 범위 중 가장 좁은 것에서 시작한다. 개선하면 더 들어갈 수 있으므로 한 단계 좁은 범위도 제대로 계획해 본다.
  const countOf = (planned: RoutePlanner | Node[]) => (Array.isArray(planned) ? -1 : planned.placed().size);
  let startLevel = 0;
  let quickBest = -1;
  for (const [index, { draft: levelDraft, nodes }] of levels.entries()) {
    const count = countOf(quickPlan(levelDraft.trip, nodes, matrix.minutes, dayCount));
    if (count > quickBest) [startLevel, quickBest] = [index, count];
    if (quickBest === draft.trip_places.length) break;
  }
  let startPlan = plan(levels[startLevel]);
  if (startLevel > 0) {
    const narrower = plan(levels[startLevel - 1]);
    if (countOf(narrower) >= countOf(startPlan)) [startLevel, startPlan] = [startLevel - 1, narrower];
  }
  const reachable = countOf(startPlan);

  let best: { trip: Trip; items: ItineraryItem[] } | null = null;
  let failure: ScheduleResult | null = null;
  // 실제 이동시간으로 확정하면 덜 들어갈 수 있다. 그때는 한 단계 넓혀 한 번 더 확정한다(조회 횟수를 줄이려고 한 번만).
  // 핀을 넣지 못했으면 가장 넓은 범위까지 시도한다.
  for (let index = startLevel; index < levels.length; index++) {
    const level = levels[index];
    const { nodes } = level;
    // 계획 → 고른 순서에 측정하지 않은 구간이 있으면 조회해 행렬을 고치고 다시 계획한다.
    let planned = index === startLevel ? startPlan : plan(level);
    for (let round = 0; round < MAX_VERIFY_ROUNDS && !Array.isArray(planned); round++) {
      const unmeasured = planned.routes.flatMap((route) =>
        route.slice(1).flatMap((j, k): [number, number][] => (matrix.measured[route[k]][j] ? [] : [[route[k], j]])),
      );
      if (!(await matrix.refine(unmeasured))) break;
      planned = plan(level);
    }
    if (Array.isArray(planned)) {
      // 핀을 못 넣은 이유가 조회하지 않은 구간의 어림값일 수 있으므로, 핀 사이 모든 방향을 조회해 한 번 더 계획한다.
      const pins = nodes.flatMap((n, i) => (n.pinned ? [i] : []));
      const pinPairs = pins.flatMap((i) => pins.flatMap((j): [number, number][] => (i !== j && !matrix.measured[i][j] ? [[i, j]] : [])));
      if (await matrix.refine(pinPairs)) planned = plan(level);
    }
    if (Array.isArray(planned)) {
      failure = noRoute(
        `핀 장소 ${planned.length}곳(${describe(planned)})을 하루 시간(${level.draft.trip.day_start_time}~${level.draft.trip.day_end_time})과 운영시간 안에 모두 넣을 수 없어요. ${RETRY_HINT}`,
      );
      if (best) break;
      continue;
    }

    try {
      const perDay = await Promise.all(planned.routes.map((route, day) => finalizeDay(level.draft, nodes, day, route, session)));
      const items = perDay.flat();
      const isRetry = best !== null;
      if (!best || items.length > best.items.length) best = { trip: level.draft.trip, items };
      if (isRetry || items.length >= reachable) break;
    } catch (error) {
      if (!(error instanceof PlanningError)) throw error;
      failure = noRoute(`${error.message} ${RETRY_HINT}`);
      if (best) break;
    }
  }
  if (!best) return failure ?? noRoute(`여행 기간의 하루 시간 안에 넣을 수 있는 장소가 없어요. ${RETRY_HINT}`);
  const { items: itinerary_items } = best;

  if (itinerary_items.length === 0) {
    return noRoute(`여행 기간의 휴무일·운영시간이나 첫날·마지막 날 시간 때문에 일정에 넣을 수 있는 장소가 없어요. ${RETRY_HINT}`);
  }

  const now = toIsoTimestamp(options.now ?? new Date());
  return {
    ok: true,
    draft: {
      ...draft,
      trip: {
        ...best.trip,
        place_count_status: "ok",
        place_count_message: null,
        last_routed_at: now,
        updated_at: now,
      },
      itinerary_items,
    },
  };
}
