/**
 * 신뢰할 프록시 규칙에 따른 클라이언트 IP (F-06 장소 수 판단, F-01·F-02 장소·여행지 검색 공통). 서버 전용.
 *
 * X-Forwarded-For는 "클라이언트, 프록시1, 프록시2…" 순서로 쌓이고, 클라이언트가 앞쪽에 아무 값이나 넣을 수 있다.
 * 그래서 배포 환경의 신뢰할 프록시 수(PLACE_COUNT_TRUSTED_PROXY_HOPS)만큼만 뒤에서 읽는다.
 * 0(기본)이면 IP를 알 수 없다고 보고 null을 돌려준다. 호출하는 쪽은 이때 IP별 제한을 건너뛰고 전체 상한만 쓴다.
 */
import "server-only";

/** 신뢰할 프록시가 기록한 클라이언트 IP. 알 수 없으면 null */
export function clientIp(request: Request, trustedProxyHops = 0): string | null {
  if (trustedProxyHops < 1) return null;
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (chain.length < trustedProxyHops) return null;
  return chain[chain.length - trustedProxyHops] || null;
}

/** PLACE_COUNT_TRUSTED_PROXY_HOPS. 비었거나 0 이상의 정수가 아니면 0 (F-06 server.ts와 같은 해석) */
export function trustedProxyHopsFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const value = env.PLACE_COUNT_TRUSTED_PROXY_HOPS;
  if (value === undefined || value.trim() === "") return 0;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}
