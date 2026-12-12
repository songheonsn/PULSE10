/**
 * F-01 여행 초안 생성 (docs/contracts.md의 createTripDraft).
 * S1 입력을 검증하고, 유효하면 S2가 이어 받을 새 TripDraft를 만든다.
 * 브라우저 저장소를 쓰지 않는 순수 함수라 서버·클라이언트 어디서나 호출할 수 있다.
 */
import type { IsoTimestamp, LocalDate, TripDraft, TripInput, Uuid } from "@/types";

/** MVP 하루 범위 (docs/schema.md: 11:00, 17:00 고정) */
export const DAY_START_TIME = "11:00";
export const DAY_END_TIME = "17:00";

/** 입력 칸별 오류 문구. 키가 없으면 그 칸은 유효하다. */
export type TripInputErrors = Partial<Record<"city" | "start_date" | "end_date" | "party_size", string>>;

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
        day_start_time: DAY_START_TIME,
        day_end_time: DAY_END_TIME,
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
