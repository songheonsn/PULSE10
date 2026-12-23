import type { Metadata, Viewport } from "next";
import { PageViewTracker } from "@/components/analytics/PageViewTracker";
import "./globals.css";

export const metadata: Metadata = {
  title: "PULSE10",
  description: "선택한 장소의 방문 순서와 시간을 계산하는 모바일 우선 여행 플래너",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <PageViewTracker />
        {children}
      </body>
    </html>
  );
}
