/**
 * 검색 API 보호 장치. 서버 전용, 프로세스 메모리에 둔다(서버를 여러 대 띄우면 서버마다 따로 센다).
 * - 출처 확인: 다른 사이트에서 이 서버의 지도 API 할당량을 쓰지 못하게 한다.
 * - 호출량 제한: 클라이언트 IP별 고정 창(fixed window) + 전체 상한. IP는 F-06과 같은 신뢰 프록시 규칙으로만 읽는다
 *   (@/lib/server/client-ip, PLACE_COUNT_TRUSTED_PROXY_HOPS). X-Forwarded-For 첫 값은 위조할 수 있어 믿지 않는다.
 * - 응답 캐시와 진행 중 요청 합치기: 같은 검색을 짧은 시간에 여러 번 해도 지도 API는 한 번만 부른다.
 */
import "server-only";

/** 다른 사이트에서 온 요청이면 true. 같은 출처 fetch와 주소창·curl 직접 호출은 허용한다. */
export function isCrossSiteRequest(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  try {
    const host = request.headers.get("host") ?? new URL(request.url).host;
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export interface RateLimitRule {
  /** 창 하나의 길이(ms) */
  windowMs: number;
  /** 창 하나에서 클라이언트별 최대 요청 수 */
  perClient: number;
  /** 창 하나에서 전체 최대 요청 수 (지도 API 할당량 보호) */
  total: number;
}

export class RateLimiter {
  private windowStart = 0;
  private totalCount = 0;
  private counts = new Map<string, number>();
  private readonly rule: RateLimitRule;
  private readonly now: () => number;

  constructor(rule: RateLimitRule, now: () => number = Date.now) {
    this.rule = rule;
    this.now = now;
  }

  /**
   * 요청을 허용하면 true를 돌려주고 센다. 넘었으면 false와 다시 시도까지 남은 초.
   * key가 null(클라이언트 IP를 알 수 없음)이면 클라이언트별 제한은 건너뛰고 전체 상한만 센다(F-06과 같은 규칙).
   */
  take(key: string | null): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const t = this.now();
    if (t - this.windowStart >= this.rule.windowMs) {
      this.windowStart = t;
      this.totalCount = 0;
      this.counts.clear();
    }
    const used = key === null ? 0 : (this.counts.get(key) ?? 0);
    if ((key !== null && used >= this.rule.perClient) || this.totalCount >= this.rule.total) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((this.windowStart + this.rule.windowMs - t) / 1000)) };
    }
    if (key !== null) this.counts.set(key, used + 1);
    this.totalCount += 1;
    return { ok: true };
  }
}

/**
 * 짧은 기간 응답 캐시. 같은 키로 진행 중인 요청이 있으면 새로 부르지 않고 그 결과를 함께 기다린다.
 * 실패한 결과는 캐시하지 않는다. shouldStore가 false를 돌려준 결과도 기다리던 요청에는 넘기되 캐시에 남기지 않는다.
 */
export class TtlCache<T> {
  private entries = new Map<string, { value: T; expiresAt: number }>();
  private inFlight = new Map<string, Promise<T>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(ttlMs: number, maxEntries: number, now: () => number = Date.now) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  async getOrLoad(key: string, load: () => Promise<T>, shouldStore: (value: T) => boolean = () => true): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > this.now()) return hit.value;
    if (hit) this.entries.delete(key);

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = load()
      .then((value) => {
        if (!shouldStore(value)) return value;
        if (this.entries.size >= this.maxEntries) {
          // 가장 오래 넣은 항목부터 버린다(Map은 넣은 순서를 유지한다).
          const oldest = this.entries.keys().next().value;
          if (oldest !== undefined) this.entries.delete(oldest);
        }
        this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
        return value;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }
}
