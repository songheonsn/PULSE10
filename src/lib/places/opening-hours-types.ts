/** 국내 운영시간 조회(/api/places/opening-hours)가 브라우저와 주고받는 형태 (F-05·F-14) */
import type { LocalDate, OpeningHours, Uuid } from "@/types";
import type { SearchFailure } from "./types";

export interface OpeningHoursPlace {
  id: Uuid;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

export interface OpeningHoursRequest {
  start_date: LocalDate;
  end_date: LocalDate;
  places: OpeningHoursPlace[];
}

/**
 * hours에는 조회를 마친 장소만 들어 있다. null은 관광공사에 정보가 없거나 읽을 수 없다는 뜻이다.
 * 조회하지 못한 장소(시간 초과·제공자 오류)는 키가 없고, 호출부는 원래 값을 유지한다.
 */
export type OpeningHoursResponse = { ok: true; hours: Record<Uuid, OpeningHours | null> } | SearchFailure;

/** 한 번에 조회하는 최대 장소 수 */
export const MAX_OPENING_HOURS_PLACES = 60;
/** 한 번에 조회하는 최대 여행 일수 */
export const MAX_OPENING_HOURS_DAYS = 60;
