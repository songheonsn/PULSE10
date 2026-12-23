/**
 * 사용 기록 보내기 (PostHog). 화면은 track(이벤트, 값)만 부른다.
 *
 * - 자동 수집·화면 녹화·설문·기능 플래그는 모두 끄고 events.ts의 이벤트만 보낸다.
 * - 사용자는 저장본과 같은 기기별 익명 ID로 구분한다.
 * - NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN이 없으면 아무것도 보내지 않는다.
 * - 라이브러리는 첫 이벤트 때 따로 내려받는다. 차단되거나 실패해도 화면 동작에 영향을 주지 않는다.
 * - 팀원 시험 기록에는 is_team: true가 붙는다. 배포 주소에 ?team=1로 한 번 들어오면 그 브라우저에 계속 적용되고
 *   ?team=0이면 풀린다. 내 컴퓨터(localhost)는 늘 팀원 기록이다. 집계할 때 is_team = false로 거른다.
 */
import type { PostHog } from "posthog-js";
import { readDeviceUserId } from "@/lib/draft-store";
import type { AnalyticsEventName, AnalyticsEvents } from "./events";

const TOKEN = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim() ?? "";
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";
const TEAM_KEY = "pulse10:team";

/** 기록을 보내는 빌드인지. 첫 화면의 수집 안내도 이 값으로 보인다. */
export const isAnalyticsEnabled = TOKEN !== "";

/** 팀원의 시험 기록인지. 저장소가 막혀 있으면 주소로만 판단한다. */
export function isTeamVisit(hostname: string, search: string, storage: () => Storage): boolean {
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return true;
  const flag = new URLSearchParams(search).get("team");
  try {
    if (flag === "1") storage().setItem(TEAM_KEY, "1");
    if (flag === "0") storage().removeItem(TEAM_KEY);
    return storage().getItem(TEAM_KEY) === "1";
  } catch {
    return flag === "1";
  }
}

let client: Promise<PostHog> | null = null;

async function start(): Promise<PostHog> {
  // 내려받는 동안 화면을 옮겨도 처음 들어온 주소로 판단한다.
  const isTeam = isTeamVisit(window.location.hostname, window.location.search, () => window.localStorage);
  const user = readDeviceUserId();
  const { default: posthog } = await import("posthog-js");
  posthog.init(TOKEN, {
    api_host: HOST,
    bootstrap: user.ok ? { distinctID: user.id } : undefined,
    persistence: user.ok ? "localStorage" : "memory",
    person_profiles: "identified_only",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_product_tours: true,
    disable_conversations: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    // 광고 클릭 식별자(fbclid·gclid 등)는 가린다. utm은 유입 경로로 쓴다.
    mask_personal_data_properties: true,
  });
  posthog.register({ is_team: isTeam });
  return posthog;
}

/** 이벤트를 보낸다. 기다리지 않고, 예외를 던지지 않는다. 이벤트 순서와 일어난 시각은 부른 때를 따른다. */
export function track<Name extends AnalyticsEventName>(name: Name, properties: AnalyticsEvents[Name]): void {
  if (!isAnalyticsEnabled || typeof window === "undefined") return;
  const timestamp = new Date();
  client ??= start();
  client.then((posthog) => posthog.capture(name, properties, { timestamp })).catch(() => {});
}
