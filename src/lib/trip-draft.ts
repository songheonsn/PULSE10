/**
 * F-01 여행 초안 생성 (docs/contracts.md의 createTripDraft).
 * S1 입력을 검증하고, 유효하면 S2가 이어 받을 새 TripDraft를 만든다.
 * 브라우저 저장소를 쓰지 않는 순수 함수라 서버·클라이언트 어디서나 호출할 수 있다.
 */
import { DEFAULT_DAY_HOURS } from "./day-hours";
import type { IsoTimestamp, LocalDate, TripDraft, TripInput, Uuid } from "@/types";
import { isInSouthKorea } from "./places/region";

/** 입력 칸별 오류 문구. 키가 없으면 그 칸은 유효하다. */
export type TripInputErrors = Partial<Record<"city" | "start_date" | "end_date" | "party_size" | "first_day_start_time" | "last_day_end_time", string>>;

export type CreateTripDraftResult =
  | { ok: true; draft: TripDraft }
  | { ok: false; errors: TripInputErrors };

export interface CreateTripDraftOptions {
  /** 여행 소유자 (기기 단위 익명 사용자 등) */
  userId: Uuid;
  /** 생성 시각. 생략하면 현재 시각 */
  now?: Date;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 실제 존재하는 YYYY-MM-DD인지 확인한다. (2026-02-30 같은 값 거부) */
function isValidLocalDate(value: LocalDate): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** S1 입력 검증. 비어 있는 객체면 다음 단계로 진행할 수 있다. */
export function validateTripInput(input: TripInput): TripInputErrors {
  const errors: TripInputErrors = {};

  if (!input.city) {
    errors.city = "여행지를 검색해 목록에서 선택해 주세요.";
  }

  const startOk = isValidLocalDate(input.start_date);
  const endOk = isValidLocalDate(input.end_date);
  if (!input.start_date) errors.start_date = "시작일을 선택해 주세요.";
  else if (!startOk) errors.start_date = "시작일 형식이 올바르지 않습니다.";
  if (!input.end_date) errors.end_date = "종료일을 선택해 주세요.";
  else if (!endOk) errors.end_date = "종료일 형식이 올바르지 않습니다.";
  // YYYY-MM-DD는 문자열 비교가 날짜 비교와 같다.
  else if (startOk && input.end_date < input.start_date) {
    errors.end_date = "종료일은 시작일과 같거나 이후여야 합니다.";
  }

  if (!Number.isInteger(input.party_size) || input.party_size < 1) {
    errors.party_size = "인원은 1명 이상이어야 합니다.";
  }

  const { first_day_start_time: first, last_day_end_time: last } = input;
  if (first && !TIME_PATTERN.test(first)) errors.first_day_start_time = "첫날 시작 시각 형식이 올바르지 않습니다.";
  if (last && !TIME_PATTERN.test(last)) errors.last_day_end_time = "마지막 날 종료 시각 형식이 올바르지 않습니다.";
  // 당일 여행은 두 시각이 같은 날이다. HH:MM은 문자열 비교가 시각 비교와 같다.
  else if (first && last && startOk && input.start_date === input.end_date && last <= first) {
    errors.last_day_end_time = "당일 여행은 종료 시각이 시작 시각보다 늦어야 합니다.";
  }

  return errors;
}

/** UTC ISO 8601, 초 단위 (예: "2026-12-10T08:00:00Z") */
export function toIsoTimestamp(date: Date): IsoTimestamp {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * UUID v4. crypto.randomUUID는 HTTPS·localhost에서만 있으므로,
 * 휴대폰에서 http://192.168.x.x 로 열 때를 위해 getRandomValues로 대신 만든다.
 */
export function createUuid(): Uuid {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * 유효한 S1 입력으로 새 여행 초안을 만든다.
 * 장소·일정은 비어 있고, 장소 수 상태는 기본값 ok, 생성·저장 시각은 null이다.
 */
export function createTripDraft(input: TripInput, options: CreateTripDraftOptions): CreateTripDraftResult {
  const errors = validateTripInput(input);
  if (Object.keys(errors).length > 0 || !input.city) return { ok: false, errors };

  const now = toIsoTimestamp(options.now ?? new Date());
  return {
    ok: true,
    draft: {
      trip: {
        id: createUuid(),
        user_id: options.userId,
        city_name: input.city.name,
        city_lat: input.city.lat,
        city_lng: input.city.lng,
        start_date: input.start_date,
        end_date: input.end_date,
        party_size: input.party_size,
        ...DEFAULT_DAY_HOURS,
        first_day_start_time: input.first_day_start_time || null,
        last_day_end_time: input.last_day_end_time || null,
        place_count_status: "ok",
        place_count_message: null,
        last_routed_at: null,
        saved_at: null,
        created_at: now,
        updated_at: now,
      },
      places: [],
      trip_places: [],
      itinerary_items: [],
    },
  };
}

// ---------------------------------------------------------------------------
// S2 '← 여행 정보 다시 입력' → S1 → S2: 지금 초안의 여행 정보 바꾸기
// ---------------------------------------------------------------------------

/**
 * 같은 여행지로 보는 좌표 차이(도). 같은 도시를 다시 검색해 골라도 제공자에 따라 중심 좌표가 조금 다를 수 있다.
 * 0.05도는 약 5km라 이름이 같은 다른 지역(예: 경기 광주와 광주광역시)은 구분된다.
 */
const SAME_CITY_TOLERANCE_DEG = 0.05;

/** 지금 초안의 여행지와 새로 고른 여행지가 같은 곳인지. 이름이 같고 중심 좌표가 가까우면 같다. */
export function isSameCity(
  trip: Pick<TripDraft["trip"], "city_name" | "city_lat" | "city_lng">,
  city: TripInput["city"],
): boolean {
  if (!city) return false;
  return (
    city.name.trim() === trip.city_name.trim() &&
    Math.abs(city.lat - trip.city_lat) <= SAME_CITY_TOLERANCE_DEG &&
    Math.abs(city.lng - trip.city_lng) <= SAME_CITY_TOLERANCE_DEG
  );
}

/** S1을 다시 열 때 채울 값: 지금 초안의 여행지·기간·인원·첫날 시작·마지막 날 종료 시각 */
export function tripInputFromDraft(draft: TripDraft): TripInput {
  const { trip } = draft;
  return {
    city: { name: trip.city_name, lat: trip.city_lat, lng: trip.city_lng },
    start_date: trip.start_date,
    end_date: trip.end_date,
    party_size: trip.party_size,
    first_day_start_time: trip.first_day_start_time ?? "",
    last_day_end_time: trip.last_day_end_time ?? "",
  };
}

/**
 * 여행 정보를 다시 입력했을 때 초안을 어떻게 바꿀지.
 * - unchanged: 바뀐 것이 없다. 초안을 그대로 쓴다.
 * - same-trip: 같은 여행지에서 기간·인원만 바꿨다. 여행 ID·담은 목록·순서·핀을 그대로 둔다.
 *   routeCleared면 기간이나 첫날·마지막 날 시각이 바뀌어 이전 동선과 장소 수 판단을 초안에서 비웠다.
 * - new-trip: 여행지를 바꿨다. 담은 장소를 비운 새 여행을 만든다.
 *   clearedPlaces·clearedPins가 1 이상이면 화면이 먼저 설명하고 확인을 받아야 한다.
 * - invalid: 입력이 유효하지 않다.
 * 어느 경우든 내 일정의 저장본(F-16)은 건드리지 않는다. 저장본은 저장 버튼을 누를 때만 바뀐다.
 */
export type TripInfoChange =
  | { kind: "unchanged"; draft: TripDraft }
  | { kind: "same-trip"; draft: TripDraft; routeCleared: boolean }
  | { kind: "new-trip"; draft: TripDraft; clearedPlaces: number; clearedPins: number }
  | { kind: "invalid"; errors: TripInputErrors };

/**
 * 기간이나 첫날 시작·마지막 날 종료 시각이 바뀌면 이전 동선이 새 조건에 맞지 않는다.
 * 일차(day_no)가 가리키는 날짜와 요일별 운영시간이 달라지고, 장소 수 판단(F-06)도 일수를 기준으로 했기 때문이다.
 * 인원은 동선 계산과 장소 수 판단에 쓰지 않으므로 바꿔도 결과를 그대로 둔다.
 */
export function scheduleInputChanged({ trip }: TripDraft, input: TripInput): boolean {
  return (
    trip.start_date !== input.start_date ||
    trip.end_date !== input.end_date ||
    (trip.first_day_start_time || null) !== (input.first_day_start_time || null) ||
    (trip.last_day_end_time || null) !== (input.last_day_end_time || null)
  );
}

export function planTripInfoChange(
  draft: TripDraft,
  input: TripInput,
  options: CreateTripDraftOptions,
): TripInfoChange {
  const errors = validateTripInput(input);
  if (Object.keys(errors).length > 0 || !input.city) return { kind: "invalid", errors };

  if (!isSameCity(draft.trip, input.city)) {
    const created = createTripDraft(input, options);
    if (!created.ok) return { kind: "invalid", errors: created.errors };
    return {
      kind: "new-trip",
      draft: created.draft,
      clearedPlaces: draft.trip_places.length,
      clearedPins: draft.trip_places.filter((tp) => tp.is_pinned).length,
    };
  }

  const routeCleared = scheduleInputChanged(draft, input);
  if (!routeCleared && draft.trip.party_size === input.party_size) return { kind: "unchanged", draft };

  const now = toIsoTimestamp(options.now ?? new Date());
  const trip = {
    ...draft.trip,
    // 여행지는 같으므로 지금 초안의 이름·좌표를 그대로 둔다(지도 중심·장소 검색 제공자가 바뀌지 않게).
    start_date: input.start_date,
    end_date: input.end_date,
    party_size: input.party_size,
    first_day_start_time: input.first_day_start_time || null,
    last_day_end_time: input.last_day_end_time || null,
    updated_at: now,
  };
  if (!routeCleared) return { kind: "same-trip", draft: { ...draft, trip }, routeCleared: false };

  return {
    kind: "same-trip",
    routeCleared: true,
    draft: {
      ...draft,
      trip: {
        ...trip,
        ...DEFAULT_DAY_HOURS,
        // 동선을 만들기 전 상태로 되돌린다. S3는 '동선 만들기 전' 안내를 보여 주고, 늦게 온 장소 수 판단은 반영되지 않는다.
        last_routed_at: null,
        place_count_status: "ok",
        place_count_message: null,
      },
      // 국내 운영시간은 이전 날짜의 계절·공휴일로 계산한 값이다. 새 날짜로 조회하지 못했을 때 쓰이지 않게 비운다.
      places: draft.places.map((place) => (isInSouthKorea(place) ? { ...place, opening_hours: null } : place)),
      itinerary_items: [],
    },
  };
}
