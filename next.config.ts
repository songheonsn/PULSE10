import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    // 서버가 개발용 이동 어림값을 쓰는 개발 빌드인지 화면에 알린다(값은 "1" 또는 "", 비밀 아님).
    // 서버 판단(TRAVEL_TIME_PROVIDER=dev, 운영 빌드에서는 무시)과 같은 변수에서 만든다.
    PULSE10_TRAVEL_TIME_DEV:
      process.env.TRAVEL_TIME_PROVIDER?.trim() === "dev" && process.env.NODE_ENV !== "production" ? "1" : "",
  },
};

export default nextConfig;
