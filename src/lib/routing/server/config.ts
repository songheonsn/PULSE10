/**
 * 이동시간 조회 서버 설정. 서버 전용(비밀 키를 읽는다). 값은 요청마다 환경 변수에서 읽는다.
 * 각 변수의 뜻과 기본값은 .env.example "이동시간 조회"에 적는다.
 */

export interface TravelConfig {
  /** 카카오모빌리티 자동차 길찾기와 카카오맵 대중교통 경로 조회에 함께 쓰는 REST API 키 */
  kakaoKey: string | null;
  googleKey: string | null;
  /** 개발 서버에서 TRAVEL_TIME_PROVIDER=dev면 키 없이 개발용 어림값을 돌려준다(운영 빌드에서는 무시). */
  devEstimates: boolean;
  /** Google Compute Route Matrix 사용. 키에 권한이 있을 때만 켠다(기본 꺼짐: 경로 단건 조회). */
  googleRouteMatrix: boolean;
  /** 해외 자동차 확정 구간에 실시간·예측 교통 반영(TRAFFIC_AWARE, Pro 요금). 기본 켜짐 */
  googleTrafficAware: boolean;
  limits: TravelLimits;
}

export interface TravelLimits {
  /** 클라이언트(IP)별 분당 요청 수 */
  clientPerMinute: number;
  /** 서버 인스턴스 전체 분당 요청 수 */
  globalPerMinute: number;
  /** 클라이언트(IP)별 하루 과금 단위 수 */
  clientDailyUnits: number;
  /** 서버 인스턴스 전체 하루 과금 단위 수. 0이면 실제 조회를 하지 않는다. */
  dailyUnits: number;
  /** X-Forwarded-For에 주소를 덧붙이는 신뢰할 프록시 수. 0이면 IP별 제한을 건너뛴다(위조 방지). */
  trustedProxyHops: number;
  /** 외부 API 동시 요청 수(서버 인스턴스 전체) */
  concurrency: number;
  /**
   * 카카오맵 API별 하루 호출 상한(서버 인스턴스 전체, KST 날짜). 카카오 무료 쿼터(대중교통·도보 각 일 1,000건)에 맞춘 기본값이다.
   * 넘으면 카카오를 부르지 않고 RATE_LIMITED. 유료 쿼터를 켜면 사용 한도 금액에 맞춰 올린다. 0이면 그 API를 부르지 않는다.
   */
  kakaoTransitDaily: number;
  kakaoWalkDaily: number;
}

type Env = Record<string, string | undefined>;

function readInt(env: Env, name: string, fallback: number, min = 0, max = 1_000_000): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

const readKey = (env: Env, name: string) => env[name]?.trim() || null;

export function readTravelConfig(env: Env = process.env): TravelConfig {
  return {
    kakaoKey: readKey(env, "KAKAO_REST_API_KEY"),
    googleKey: readKey(env, "GOOGLE_MAPS_API_KEY"),
    devEstimates: env.TRAVEL_TIME_PROVIDER?.trim() === "dev" && env.NODE_ENV !== "production",
    googleRouteMatrix: env.GOOGLE_ROUTE_MATRIX_ENABLED?.trim() === "1",
    googleTrafficAware: env.GOOGLE_ROUTES_TRAFFIC_AWARE?.trim() !== "0",
    limits: {
      clientPerMinute: readInt(env, "TRAVEL_TIME_RATE_LIMIT_PER_MINUTE", 60, 1),
      globalPerMinute: readInt(env, "TRAVEL_TIME_GLOBAL_PER_MINUTE", 600, 1),
      clientDailyUnits: readInt(env, "TRAVEL_TIME_CLIENT_DAILY_UNITS", 1500, 0),
      dailyUnits: readInt(env, "TRAVEL_TIME_DAILY_UNITS", 5000, 0),
      trustedProxyHops: readInt(env, "TRAVEL_TIME_TRUSTED_PROXY_HOPS", 0, 0, 10),
      concurrency: readInt(env, "TRAVEL_TIME_CONCURRENCY", 8, 1, 50),
      kakaoTransitDaily: readInt(env, "TRAVEL_TIME_KAKAO_TRANSIT_DAILY", 1000, 0),
      kakaoWalkDaily: readInt(env, "TRAVEL_TIME_KAKAO_WALK_DAILY", 1000, 0),
    },
  };
}
