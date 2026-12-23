"use client";

/** 화면에 들어올 때마다 page_viewed를 한 번 보낸다. 루트 레이아웃에 하나만 둔다. */
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { screenOf } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";

export function PageViewTracker() {
  const pathname = usePathname();
  // 개발 모드에서 effect가 두 번 실행돼도 한 번만 보낸다.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current === pathname) return;
    sent.current = pathname;
    track("page_viewed", { screen: screenOf(pathname) });
  }, [pathname]);
  return null;
}
