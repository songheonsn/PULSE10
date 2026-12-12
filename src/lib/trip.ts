/**
 * 화면 표시용 계산 함수. docs/schema.md에서 "조회할 때 계산한다"고 정한 값들을 여기서 만든다.
 * 동선 생성·재계산 같은 기능 로직은 각 담당 범위에서 구현한다.
 */
import type {
  IsoTimestamp,
  ItineraryItem,
  LocalDate,
  LocalTime,
  Place,
  TravelMode,
  TripDraft,
  TripPlace,
} from "@/types";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

export const TRAVEL_MODE_LABEL: Record<TravelMode, string> = {
  walk: "도보",
  subway: "지하철",
  bus: "버스",
  car: "자동차",
};

/** "YYYY-MM-DD"를 시간대 영향 없이 다루기 위해 UTC 자정 Date로 바꾼다. */
function parseLocalDate(date: LocalDate): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** 여행 일수. 출발일과 마지막 날을 모두 포함한다. */
export function getDayCount(startDate: LocalDate, endDate: LocalDate): number {
  const ms = parseLocalDate(endDate).getTime() - parseLocalDate(startDate).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/** n일차의 현지 날짜 (1일차 = start_date) */
export function getDateForDay(startDate: LocalDate, dayNo: number): LocalDate {
  const date = parseLocalDate(startDate);
  date.setUTCDate(date.getUTCDate() + dayNo - 1);
  return date.toISOString().slice(0, 10);
}

/** "12.18 (금)" 형태 */
export function formatDateShort(date: LocalDate): string {
  const d = parseLocalDate(date);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}.${dd} (${WEEKDAY_KO[d.getUTCDay()]})`;
}

/** "N박 M일" 형태. 당일 여행은 "당일" */
export function formatTripLength(dayCount: number): string {
  return dayCount <= 1 ? "당일" : `${dayCount - 1}박 ${dayCount}일`;
}

/** HH:MM + 분 → HH:MM */
export function addMinutes(time: LocalTime, minutes: number): LocalTime {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** 타임라인 한 줄에 필요한 값을 묶은 형태 */
export interface TimelineEntry {
  item: ItineraryItem;
  tripPlace: TripPlace;
  place: Place;
  /** 체류 종료 시각 */
  leave_time: LocalTime;
}

export interface DaySchedule {
  day_no: number;
  date: LocalDate;
  entries: TimelineEntry[];
  /** 당일 총 이동시간 = 그날 travel_minutes 합 */
  total_travel_minutes: number;
}

/** 초안을 1일차부터 마지막 날까지 일차별 타임라인으로 묶는다. 방문이 없는 날도 포함한다. */
export function groupByDay(draft: TripDraft): DaySchedule[] {
  const { trip } = draft;
  const tripPlaceById = new Map(draft.trip_places.map((tp) => [tp.id, tp]));
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  const dayCount = getDayCount(trip.start_date, trip.end_date);

  return Array.from({ length: dayCount }, (_, i) => {
    const dayNo = i + 1;
    const entries = draft.itinerary_items
      .filter((item) => item.day_no === dayNo)
      .sort((a, b) => a.seq - b.seq)
      .flatMap((item): TimelineEntry[] => {
        const tripPlace = tripPlaceById.get(item.trip_place_id);
        const place = tripPlace && placeById.get(tripPlace.place_id);
        if (!tripPlace || !place) return [];
        return [{ item, tripPlace, place, leave_time: addMinutes(item.arrive_time, item.stay_minutes) }];
      });

    return {
      day_no: dayNo,
      date: getDateForDay(trip.start_date, dayNo),
      entries,
      total_travel_minutes: entries.reduce((sum, e) => sum + (e.item.travel_minutes ?? 0), 0),
    };
  });
}

/** 담은 목록 (list_no 순) */
export function getListedPlaces(draft: TripDraft): { tripPlace: TripPlace; place: Place }[] {
  const placeById = new Map(draft.places.map((p) => [p.id, p]));
  return [...draft.trip_places]
    .sort((a, b) => a.list_no - b.list_no)
    .flatMap((tripPlace) => {
      const place = placeById.get(tripPlace.place_id);
      return place ? [{ tripPlace, place }] : [];
    });
}

/** '새로 추가': 직전 자동 생성·재구성(last_routed_at) 이후에 담은 장소. 생성 전이면 false */
export function isNewlyAdded(tripPlace: TripPlace, lastRoutedAt: IsoTimestamp | null): boolean {
  if (!lastRoutedAt) return false;
  return Date.parse(tripPlace.added_at) > Date.parse(lastRoutedAt);
}

/** 담았지만 일정에 배치되지 않은 장소 (핀이 아닌 장소는 배치에서 빠질 수 있다) */
export function getUnscheduledPlaces(draft: TripDraft) {
  const scheduled = new Set(draft.itinerary_items.map((item) => item.trip_place_id));
  return getListedPlaces(draft).filter(({ tripPlace }) => !scheduled.has(tripPlace.id));
}
