/**
 * 부산 샘플(docs/examples/busan-trip.json)을 공통 타입으로 불러온다.
 * API 키·DB 없이 화면과 계산 로직을 맞춰 볼 때 사용한다.
 *
 * JSON을 직접 import하면 TypeScript가 "walk" 같은 값을 그냥 string으로 읽기 때문에,
 * 아래 검사로 값이 연동 규격에 맞는지 확인한 뒤 공통 타입으로 내보낸다.
 * 샘플이 규격과 어긋나면 개발 서버·빌드에서 바로 오류가 난다.
 */
import busanTripJson from "@docs/examples/busan-trip.json";
import type {
  ManualEdit,
  SavedTripCard,
  ScheduleResult,
  TripDraft,
  User,
} from "@/types";

const TRAVEL_MODES = ["walk", "subway", "bus", "car"];
const PLACE_COUNT_STATUSES = ["ok", "too_few", "too_many"];

function assertTripDraft(draft: TripDraft, label: string): TripDraft {
  const fail = (reason: string): never => {
    throw new Error(`부산 샘플 ${label}이(가) 연동 규격과 다릅니다: ${reason}`);
  };

  if (!PLACE_COUNT_STATUSES.includes(draft.trip.place_count_status)) {
    fail(`place_count_status "${draft.trip.place_count_status}"`);
  }

  const placeIds = new Set(draft.places.map((p) => p.id));
  for (const tp of draft.trip_places) {
    if (tp.trip_id !== draft.trip.id) fail(`trip_places ${tp.id}의 trip_id`);
    if (!placeIds.has(tp.place_id)) fail(`trip_places ${tp.id}의 place_id`);
  }

  const tripPlaceIds = new Set(draft.trip_places.map((tp) => tp.id));
  for (const item of draft.itinerary_items) {
    if (!tripPlaceIds.has(item.trip_place_id)) fail(`itinerary_items ${item.id}의 trip_place_id`);
    if (item.travel_mode !== null && !TRAVEL_MODES.includes(item.travel_mode)) {
      fail(`itinerary_items ${item.id}의 travel_mode "${item.travel_mode}"`);
    }
  }
  return draft;
}

// JSON의 string 값을 공통 타입으로 보기 위한 변환. 실제 값은 위 assertTripDraft로 검사한다.
const raw = busanTripJson as unknown as {
  description: string;
  user: User;
  before_generation: TripDraft;
  generated: ScheduleResult & { ok: true };
  manual_edit_example: ManualEdit;
  saved_card: SavedTripCard;
};

export const busanSample = {
  description: raw.description,
  user: raw.user,
  /** S2에서 장소를 담은 뒤, 동선 생성 전 초안 */
  beforeGeneration: assertTripDraft(raw.before_generation, "before_generation"),
  /** generateItinerary 성공 결과 (S3에서 표시할 초안) */
  generatedDraft: assertTripDraft(raw.generated.draft, "generated.draft"),
  manualEditExample: raw.manual_edit_example,
  savedCard: raw.saved_card,
};
