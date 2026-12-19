/**
 * F-06 서버 호출 제한·캐시 (순수 메모리 구현, 시계 주입 가능).
 *
 * - RateLimiter: 키(IP)별 고정 창 횟수 제한
 * - DailyBudget: 서버 인스턴스 하나의 하루(UTC) Claude 호출 상한. 캐시 적중은 세지 않는다.
 * - ResultCache: 같은 요약의 판단 결과를 TTL 동안 재사용하고, 처리 중인 같은 요청은 하나로 합친다.
 *
 * 메모리 기반이라 서버 인스턴스마다 따로 센다. 여러 인스턴스로 공개 배포하면
 * 공유 저장소(Redis 등) 기반 제한이나 플랫폼의 WAF·속도 제한을 함께 둔다.
 */
import type { PlaceCountAssessment } from "@/types";

export type Clock = () => number;

export class RateLimiter {
  private readonly hits = new Map<string, { windowStart: number; count: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: Clock;
  private readonly maxKeys: number;

  constructor(limit: number, windowMs: number, now: Clock = Date.now, maxKeys = 10_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.maxKeys = maxKeys;
  }

  /** 허용하면 true. 허용할 때만 센다. */
  take(key: string): boolean {
    const t = this.now();
    const entry = this.hits.get(key);
    if (!entry || t - entry.windowStart >= this.windowMs) {
      if (this.hits.size >= this.maxKeys) this.prune(t);
      this.hits.set(key, { windowStart: t, count: 1 });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count += 1;
    return true;
  }

  private prune(t: number) {
    for (const [key, entry] of this.hits) {
      if (t - entry.windowStart >= this.windowMs) this.hits.delete(key);
    }
    // 그래도 가득 차 있으면 가장 오래된 키부터 지운다.
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }
}

export class DailyBudget {
  private day = "";
  private used = 0;
  private readonly limit: number;
  private readonly now: Clock;

  constructor(limit: number, now: Clock = Date.now) {
    this.limit = limit;
    this.now = now;
  }

  /** 남아 있으면 하나 쓰고 true */
  take(): boolean {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
    if (this.used >= this.limit) return false;
    this.used += 1;
    return true;
  }
}

export class ResultCache {
  private readonly done = new Map<string, { value: PlaceCountAssessment; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<PlaceCountAssessment>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: Clock;

  constructor(ttlMs: number, maxEntries = 500, now: Clock = Date.now) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): PlaceCountAssessment | undefined {
    const hit = this.done.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= this.now()) {
      this.done.delete(key);
      return undefined;
    }
    return hit.value;
  }

  /**
   * 캐시에 있으면 그 값, 같은 키가 처리 중이면 그 결과를 기다린다. 없으면 load를 한 번만 부른다.
   * 실패한 결과는 캐시에 남기지 않는다.
   */
  async getOrLoad(key: string, load: () => Promise<PlaceCountAssessment>): Promise<PlaceCountAssessment> {
    const cached = this.get(key);
    if (cached) return cached;
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const promise = load()
      .then((value) => {
        if (this.done.size >= this.maxEntries) {
          const oldest = this.done.keys().next().value;
          if (oldest !== undefined) this.done.delete(oldest);
        }
        this.done.set(key, { value, expiresAt: this.now() + this.ttlMs });
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}
