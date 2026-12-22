/**
 * 이동시간 API 보호 장치. 서버 전용, 프로세스 메모리에 둔다(서버를 여러 대 띄우면 서버마다 따로 센다).
 * - 출처 확인: 다른 사이트가 이 서버의 지도 API 할당량을 쓰지 못하게 한다.
 * - 분당 요청 수 제한(클라이언트별·전체), 하루 과금 단위 예산(클라이언트별·전체)
 * - 외부 API 동시 요청 수 제한
 *
 * 응답 캐시는 두지 않는다. Google Maps Platform 약관(3.2.3(b), Routes 20.3)은 이동시간 캐시를 허용하지 않고,
 * 카카오모빌리티도 길찾기 결과 저장을 금지한다고 안내한다. 한 요청 안의 같은 구간만 합친다(resolver).
 */

/**
 * 다른 사이트에서 온 요청이면 true. 같은 출처 fetch와 curl 직접 호출은 허용한다.
 *
 * 1. 브라우저가 붙이는 Sec-Fetch-Site를 먼저 본다. 페이지 스크립트가 바꿀 수 없는 헤더라
 *    same-origin(같은 출처)·none(주소창 등 사용자 직접)이면 바로 허용하고, 그 밖(same-site·cross-site)은 막는다.
 *    리버스 프록시가 Host를 내부 주소(예: 127.0.0.1:3000)로 바꿔 Origin과 달라져도 같은 출처 요청이 막히지 않는다.
 * 2. Sec-Fetch-Site가 없는 오래된 브라우저만 Origin 호스트를 요청 호스트와 비교한다. 요청 호스트는 Host이고,
 *    신뢰할 프록시가 있으면(trustedProxyHops ≥ 1) 프록시가 기록한 X-Forwarded-Host도 받는다.
 * 3. Origin이 없으면(curl·서버 간 호출) 허용한다. 이런 클라이언트는 어떤 헤더든 꾸밀 수 있어 막아도 의미가 없고,
 *    대신 호출량·예산 제한이 적용된다.
 */
export function isCrossSiteRequest(request: Request, trustedProxyHops = 0): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite) return fetchSite !== "same-origin" && fetchSite !== "none";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return true;
  }
  const hosts = [request.headers.get("host") ?? new URL(request.url).host];
  const forwarded = forwardedHost(request, trustedProxyHops);
  if (forwarded) hosts.push(forwarded);
  return !hosts.includes(originHost);
}

/** 신뢰할 프록시가 기록한 X-Forwarded-Host (X-Forwarded-For와 같이 오른쪽에서 hops번째). 없으면 null */
function forwardedHost(request: Request, hops: number): string | null {
  if (hops <= 0) return null;
  const chain = (request.headers.get("x-forwarded-host") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain.length >= hops ? chain[chain.length - hops] : null;
}

/**
 * 본문을 최대 maxBytes 바이트까지만 읽어 UTF-8 문자열로 돌려준다. 넘으면 그 자리에서 읽기를 멈추고 null.
 * Content-Length가 상한을 넘으면 읽지 않는다. 길이 헤더가 없거나 틀려도 스트림을 읽으며 바이트를 센다.
 */
export async function readBodyLimited(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * 클라이언트 IP. 신뢰할 프록시 수(hops)만큼 X-Forwarded-For의 오른쪽에서 센 주소를 쓴다.
 * hops가 0이면 위조할 수 있는 헤더를 믿지 않고 null(IP별 제한 생략, 전체 제한만 적용)을 돌려준다.
 */
export function clientIp(request: Request, hops: number): string | null {
  if (hops <= 0) return null;
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain.length >= hops ? chain[chain.length - hops] : null;
}

/** 고정 창 요청 수 제한 */
export class WindowLimiter {
  private windowStart = 0;
  private total = 0;
  private counts = new Map<string, number>();
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(windowMs: number, now: () => number = Date.now) {
    this.windowMs = windowMs;
    this.now = now;
  }

  /** 허용하면 센다. client가 null이면 전체 한도만 본다. */
  take(client: string | null, perClient: number, total: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const t = this.now();
    if (t - this.windowStart >= this.windowMs) {
      this.windowStart = t;
      this.total = 0;
      this.counts.clear();
    }
    const used = client === null ? 0 : (this.counts.get(client) ?? 0);
    if (used >= perClient || this.total >= total) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((this.windowStart + this.windowMs - t) / 1000)) };
    }
    if (client !== null) this.counts.set(client, used + 1);
    this.total += 1;
    return { ok: true };
  }
}

/** 하루(UTC 날짜) 과금 단위 예산 */
export class DailyBudget {
  private day = "";
  private total = 0;
  private counts = new Map<string, number>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private roll(): void {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.total = 0;
      this.counts.clear();
    }
  }

  /** units만큼 쓸 수 있으면 쓰고 true */
  take(client: string | null, units: number, perClient: number, total: number): boolean {
    this.roll();
    const used = client === null ? 0 : (this.counts.get(client) ?? 0);
    if (this.total + units > total || used + units > perClient) return false;
    this.total += units;
    if (client !== null) this.counts.set(client, used + units);
    return true;
  }

  remaining(client: string | null, perClient: number, total: number): number {
    this.roll();
    const used = client === null ? 0 : (this.counts.get(client) ?? 0);
    return Math.max(0, Math.min(total - this.total, perClient - used));
  }
}

/** API별 하루 상한을 따로 세는 외부 API (카카오맵 REST는 API마다 일 무료 쿼터가 따로 있다) */
export type QuotaApi = "kakao_transit" | "kakao_walk";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * API별 하루 호출 수. 카카오 쿼터에 맞춰 한국 시간(KST) 날짜로 초기화한다.
 * 서버 인스턴스 메모리에만 세므로, 인스턴스가 여러 개면 각자 센다.
 */
export class ApiDailyQuota {
  private day = "";
  private counts = new Map<QuotaApi, number>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private roll(): void {
    const day = new Date(this.now() + KST_OFFSET_MS).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.counts.clear();
    }
  }

  /** limit 안에서 units만큼 더 쓸 수 있는지 */
  canTake(api: QuotaApi, units: number, limit: number): boolean {
    this.roll();
    return (this.counts.get(api) ?? 0) + units <= limit;
  }

  take(api: QuotaApi, units: number): void {
    this.roll();
    this.counts.set(api, (this.counts.get(api) ?? 0) + units);
  }

  used(api: QuotaApi): number {
    this.roll();
    return this.counts.get(api) ?? 0;
  }
}

/** 동시 실행 수 제한 */
export class Semaphore {
  private active = 0;
  private queue: (() => void)[] = [];
  private readonly limit: () => number;

  constructor(limit: number | (() => number)) {
    this.limit = typeof limit === "number" ? () => limit : limit;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit()) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      this.queue.shift()?.();
    }
  }

  /** 지금 실행 중인 수 */
  get running(): number {
    return this.active;
  }
}
