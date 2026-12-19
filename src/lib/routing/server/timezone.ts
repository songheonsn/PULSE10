/**
 * 여행지 현지 시각 처리. 서버 전용.
 * 일정의 날짜·시각은 여행지 현지 기준("YYYY-MM-DDTHH:MM")이므로, 외부 API에 보낼 때
 * 좌표의 IANA 시간대(@photostructure/tz-lookup)로 UTC 시각을 구한다. 서머타임도 Intl이 반영한다.
 */
import tzlookup from "@photostructure/tz-lookup";
import type { LatLng } from "@/types";

export function timeZoneAt(point: LatLng): string {
  return tzlookup(point.lat, point.lng);
}

/** 대한민국 좌표인지 (시간대 Asia/Seoul. 북한은 Asia/Pyongyang이라 제외된다) */
export function isDomestic(point: LatLng): boolean {
  return timeZoneAt(point) === "Asia/Seoul";
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function parseLocal(local: string): [number, number, number, number, number] {
  const m = LOCAL.exec(local);
  if (!m) throw new RangeError(`현지 일시 형식이 아닙니다: ${local}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
}

/** 그 순간 timeZone의 UTC 오프셋(ms) */
function offsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** 현지 일시 → UTC Date. 서머타임 전환으로 없는 시각은 전환 뒤 시각으로 맞춰진다. */
export function localToUtc(local: string, timeZone: string): Date {
  const [y, mo, d, h, mi] = parseLocal(local);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMs(guess, timeZone);
  const second = guess - offsetMs(first, timeZone);
  return new Date(second);
}

/** UTC Date → 그 시간대의 현지 일시 "YYYY-MM-DDTHH:MM" */
export function utcToLocal(instant: Date, timeZone: string): string {
  const shifted = new Date(instant.getTime() + offsetMs(instant.getTime(), timeZone));
  return shifted.toISOString().slice(0, 16);
}

/** RFC 3339 UTC 문자열(초 단위). Google Routes departureTime 형식 */
export function toRfc3339(instant: Date): string {
  return `${instant.toISOString().slice(0, 19)}Z`;
}

const DAY_MS = 86_400_000;

/**
 * Google 대중교통 출발 시각. 시간표는 과거 7일~미래 100일만 조회된다.
 * 범위 안이면 요청한 시각, 밖이면 내일부터 7일 안에서 같은 요일·같은 현지 시각을 쓴다.
 */
export function transitDeparture(
  local: string,
  timeZone: string,
  now: Date,
): { instant: Date; basis: "scheduled" | "same_weekday" } {
  const instant = localToUtc(local, timeZone);
  const diff = instant.getTime() - now.getTime();
  if (diff > -6 * DAY_MS && diff < 99 * DAY_MS) return { instant, basis: "scheduled" };

  const [y, mo, d] = parseLocal(local);
  const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const today = utcToLocal(now, timeZone).slice(0, 10);
  const [ty, tm, td] = today.split("-").map(Number);
  for (let add = 1; add <= 7; add++) {
    const candidate = new Date(Date.UTC(ty, tm - 1, td + add));
    if (candidate.getUTCDay() !== weekday) continue;
    const proxy = `${candidate.toISOString().slice(0, 10)}${local.slice(10)}`;
    return { instant: localToUtc(proxy, timeZone), basis: "same_weekday" };
  }
  /* c8 ignore next */
  return { instant, basis: "scheduled" };
}
