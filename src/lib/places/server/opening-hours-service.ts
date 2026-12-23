/**
 * 국내 장소의 여행 날짜별 운영시간 조회 (F-05·F-14). 서버 전용.
 * 원문은 장소마다 하루 동안 기억하고(정보 없음 포함), 요일별 변환은 여행 날짜에 맞춰 요청마다 한다.
 * 일부 장소를 조회하지 못해도 나머지는 돌려준다. 전체 제한 시간이 지나면 끝난 것만 돌려준다.
 */
import "server-only";
import type { LocalDate, OpeningHours, Uuid } from "@/types";
import { MAX_OPENING_HOURS_DAYS, MAX_OPENING_HOURS_PLACES, type OpeningHoursPlace, type OpeningHoursRequest } from "../opening-hours-types";
import { shiftDate } from "../korean-holidays";
import { isInSouthKorea } from "../region";
import { fromTourHours, type TourHoursText } from "../tour-hours";
import { TtlCache } from "./request-guard";
import { describeError } from "./search-service";

const CONCURRENCY = 4;
const TOTAL_BUDGET_MS = 8000;

const cache = new TtlCache<TourHoursText | null>(24 * 60 * 60 * 1000, 5000);

type LoadHoursText = (place: OpeningHoursPlace) => Promise<TourHoursText | null>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: unknown): value is LocalDate =>
  typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(value)) && shiftDate(value, 0) === value;

/** 요청 본문 검사. 형식이 다르면 null */
export function readOpeningHoursRequest(body: unknown): OpeningHoursRequest | null {
  const { start_date, end_date, places } = (body ?? {}) as Partial<Record<keyof OpeningHoursRequest, unknown>>;
  if (!isDate(start_date) || !isDate(end_date) || end_date < start_date) return null;
  if (end_date > shiftDate(start_date, MAX_OPENING_HOURS_DAYS - 1)) return null;
  if (!Array.isArray(places) || places.length > MAX_OPENING_HOURS_PLACES) return null;
  const parsed: OpeningHoursPlace[] = [];
  for (const place of places as Array<Partial<Record<keyof OpeningHoursPlace, unknown>> | null>) {
    if (!place) return null;
    const { id, name, address, lat, lng } = place;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    if (typeof name !== "string" || typeof address !== "string" || typeof lat !== "number" || typeof lng !== "number") return null;
    if (!isInSouthKorea({ lat, lng })) return null;
    parsed.push({ id, name: name.slice(0, 200), address: address.slice(0, 300), lat, lng });
  }
  return { start_date, end_date, places: parsed };
}

export async function getOpeningHours(
  { start_date, end_date, places }: OpeningHoursRequest,
  load: LoadHoursText,
  budgetMs = TOTAL_BUDGET_MS,
): Promise<Record<Uuid, OpeningHours | null>> {
  const dates: LocalDate[] = [];
  for (let date = start_date; date <= end_date; date = shiftDate(date, 1)) dates.push(date);

  const hours: Record<Uuid, OpeningHours | null> = {};
  const failures: unknown[] = [];
  const queue = [...places];
  let expired = false;

  const worker = async () => {
    for (let place = queue.shift(); place && !expired; place = queue.shift()) {
      const target = place;
      try {
        const key = `${target.name}|${target.lat.toFixed(5)},${target.lng.toFixed(5)}`;
        const text = await cache.getOrLoad(key, () => load(target));
        if (!expired) hours[target.id] = text && fromTourHours(text, dates);
      } catch (error) {
        failures.push(error);
      }
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: CONCURRENCY }, worker)),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        expired = true;
        resolve();
      }, budgetMs);
    }),
  ]);
  clearTimeout(timer);

  if (failures.length > 0 || expired) {
    console.warn(`[opening-hours] ${places.length}곳 중 ${Object.keys(hours).length}곳 조회`, expired ? "시간 초과" : describeError(failures[0]));
  }
  if (failures.length > 0 && Object.keys(hours).length === 0) throw failures[0];
  return hours;
}
