"use client";

/**
 * S2 장소 검색·담기·삭제 (F-02), 담은 장소 지도 (F-03), 장소별 핀 켜기·끄기 (F-04), 동선 생성 (F-05).
 * 목록과 지도는 같은 초안 상태에서 함께 만들어 담기·삭제·핀 변경 때 한 번에 갱신된다.
 * 편집한 초안은 바뀔 때마다 초안 저장소에 다시 써서 새로고침·다음 화면에서도 이어진다.
 * 브라우저 저장소에 쓰지 못하면 화면의 편집 내용은 그대로 두고, 새로 고치면 사라질 수 있다고 원인과 함께 알린다.
 *
 * '동선 만들기'는 generateItinerary(F-05 계산 + F-04 핀 포함 확인)를 부른다.
 * - 담은 장소가 없으면 누를 수 없다. 계산 중에는 다시 누르거나 담기·삭제·핀 변경을 할 수 없다.
 * - 성공하면 결과 초안을 초안 저장소에 쓰고 S3(/trip/review)로 간다. S3는 저장소의 이 초안을 보여준다.
 * - 실패하면 담은 목록과 핀을 그대로 두고 오류와 다시 시도 방법을 보여준다.
 *   결과를 초안 저장소에 쓰지 못한 경우도 실패로 보고 S3로 넘어가지 않는다(S3가 이전 초안을 보여주지 않게).
 */
import Link from "next/link";
import { DEFAULT_DAY_HOURS, WIDEST_DAY_HOURS } from "@/lib/day-hours";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PlaceList } from "@/components/places/PlaceList";
import { PlaceMap } from "@/components/places/PlaceMap";
import { PlaceSearch } from "@/components/places/PlaceSearch";
import { routeGenerated } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";
import { saveCurrentDraft } from "@/lib/draft-store";
import { ROUTING_UNAVAILABLE_MESSAGE } from "@/lib/itinerary/auto-itinerary";
import { getListedMarkers } from "@/lib/map";
import { generateItinerary } from "@/lib/rebuild/generate-itinerary";
import { isDevelopmentTravelProvider } from "@/lib/routing/travel-leg";
import { EDIT_TRIP_INFO_PATH, TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";
import { getListedPlaces } from "@/lib/trip";
import { addPlaces, findTripPlaceFor, removePlace, setPlacePinned } from "@/lib/trip-places";
import type { Place, ScheduleErrorCode, ScheduleResult, TripDraft, Uuid } from "@/types";

/** 무엇을 검색할지 막막할 때 눌러 시작하는 분류 (docs/design.md 고정 문구) */
const PLACE_CATEGORIES = ["관광지", "맛집", "카페", "시장"] as const;

type GenerateState =
  | { status: "idle" }
  | { status: "pending" }
  /** 성공해서 S3로 이동하는 중 */
  | { status: "leaving" }
  | { status: "error"; code: ScheduleErrorCode; message: string }
  /** 동선은 만들었지만 결과를 초안 저장소에 쓰지 못함 */
  | { status: "storage-error"; message: string };

export default function PlacePicker({ initialDraft }: { initialDraft: TripDraft }) {
  const [draft, setDraft] = useState(initialDraft);
  const [generate, setGenerate] = useState<GenerateState>({ status: "idle" });
  /** 편집 내용을 초안 저장소에 쓰지 못한 이유 */
  const [editStorageError, setEditStorageError] = useState<string | null>(null);
  const router = useRouter();
  // 상태 갱신 전에 연달아 눌러도 한 번만 요청한다.
  const inFlight = useRef(false);
  // 계산 중 화면을 떠나면 늦게 온 결과로 저장·이동하지 않는다.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const busy = generate.status === "pending" || generate.status === "leaving";
  const listed = getListedPlaces(draft);

  function update(next: TripDraft) {
    if (busy || next === draft) return; // 계산 중 편집 금지, 중복 담기·없는 장소 삭제는 변경 없음
    setDraft(next);
    const saved = saveCurrentDraft(next);
    setEditStorageError(
      saved.ok ? null : `바꾼 장소 목록을 이 탭에 기록하지 못해 새로 고치면 사라질 수 있어요. ${saved.message}`,
    );
    // 목록이 바뀌면 이전 실패 안내는 더 이상 맞지 않는다.
    if (generate.status === "error" || generate.status === "storage-error") setGenerate({ status: "idle" });
  }

  function handleAdd(places: Place[]) {
    const next = addPlaces(draft, places);
    if (busy || next === draft) return;
    update(next);
    // 여러 곳을 한 번에 담아도 장소마다 한 번씩 기록해 하나씩 담은 기록과 같게 센다.
    for (let count = draft.trip_places.length + 1; count <= next.trip_places.length; count++) {
      track("place_added", { trip_id: next.trip.id, place_count: count });
    }
  }

  async function handleGenerate() {
    if (inFlight.current || busy || draft.trip_places.length === 0) return;
    inFlight.current = true;
    setGenerate({ status: "pending" });

    let result: ScheduleResult;
    try {
      result = await generateItinerary(draft);
    } catch {
      result = { ok: false, code: "ROUTING_UNAVAILABLE", message: ROUTING_UNAVAILABLE_MESSAGE };
    }
    if (!mounted.current) return;

    if (result.ok) {
      // 실제 결과 초안을 화면 사이 초안 저장소에 두고 S3에서 연다. 이동하는 동안에도 버튼과 편집을 막아 둔다.
      const saved = saveCurrentDraft(result.draft);
      if (!saved.ok) {
        // 담은 목록·핀(draft)은 그대로 두고, 다시 누를 수 있게 한다.
        inFlight.current = false;
        track("route_generated", routeGenerated(draft, "STORAGE"));
        setGenerate({
          status: "storage-error",
          message: `동선을 만들었지만 일정 확인으로 넘기지 못했어요. ${saved.message}`,
        });
        return;
      }
      track("route_generated", routeGenerated(result.draft));
      setEditStorageError(null);
      setGenerate({ status: "leaving" });
      router.push(TRIP_REVIEW_PATH);
      return;
    }
    // 실패: 담은 목록·핀(draft)은 그대로 둔다.
    inFlight.current = false;
    track("route_generated", routeGenerated(draft, result.code));
    setGenerate({ status: "error", code: result.code, message: result.message });
  }

  const { trip } = draft;
  const city = { name: trip.city_name, lat: trip.city_lat, lng: trip.city_lng };

  return (
    <>
      <PlaceSearch
        city={city}
        isAdded={(place: Place) => findTripPlaceFor(draft, place) !== undefined}
        onAdd={handleAdd}
        categories={PLACE_CATEGORIES}
        disabled={busy}
      />
      <PlaceMap markers={getListedMarkers(draft)} center={{ lat: trip.city_lat, lng: trip.city_lng }} />
      <PlaceList
        items={listed}
        onRemove={(tripPlaceId: Uuid) => update(removePlace(draft, tripPlaceId))}
        onTogglePin={(tripPlaceId: Uuid, pinned: boolean) => update(setPlacePinned(draft, tripPlaceId, pinned))}
        disabled={busy}
      />
      {/* 같은 여행을 고치는 경로: S1이 지금 여행 정보를 채우고, 여행지가 같으면 담은 장소·핀을 그대로 둔다. */}
      <Link
        href={EDIT_TRIP_INFO_PATH}
        aria-disabled={busy || undefined}
        onClick={(event) => busy && event.preventDefault()}
      >
        ← 여행 정보 다시 입력
      </Link>

      <section className="bottom-bar" aria-label="동선 만들기" aria-live="polite">
        {editStorageError && generate.status !== "storage-error" && (
          <div className="bottom-bar-error" role="alert">
            <p>{editStorageError}</p>
          </div>
        )}
        {generate.status === "storage-error" && (
          <div className="bottom-bar-error" role="alert">
            <p>{generate.message}</p>
            <p>담은 장소와 핀은 그대로 두었어요.</p>
          </div>
        )}
        {generate.status === "error" && (
          // 실패 코드는 화면에 쓰지 않는다(docs/design.md "문구 금지"). 이유와 다시 시도 방법은 message에 한 번만 들어 있다.
          // NO_FEASIBLE_ROUTE는 담은 목록(핀·장소)을 바꾸라고, ROUTING_UNAVAILABLE은 잠시 후 다시 시도하라고 안내한다.
          <div className="bottom-bar-error" role="alert">
            <p>
              <strong>동선을 만들지 못했어요.</strong> {generate.message}
            </p>
            <p>담은 장소와 핀은 그대로 두었어요.</p>
          </div>
        )}
        {listed.length === 0 ? (
          <p className="generate-hint">장소를 하나 이상 담으면 동선을 만들 수 있어요.</p>
        ) : (
          <p className="generate-hint">
            하루 시간은 {DEFAULT_DAY_HOURS.day_start_time}~{DEFAULT_DAY_HOURS.day_end_time}을 기본으로, 장소가 많으면{" "}
            {WIDEST_DAY_HOURS.day_start_time}~{WIDEST_DAY_HOURS.day_end_time}까지 자동으로 늘려요. 운영시간을 지키고 핀 장소는 꼭
            포함돼요.
            {trip.first_day_start_time && ` 첫날은 ${trip.first_day_start_time}부터 시작해요.`}
            {trip.last_day_end_time && ` 마지막 날은 ${trip.last_day_end_time}까지 끝내요.`}
            {isDevelopmentTravelProvider && " 이동시간은 개발용 어림값이에요."}
          </p>
        )}
        <button
          type="button"
          className="bottom-bar-button"
          disabled={listed.length === 0 || busy}
          aria-busy={busy || undefined}
          onClick={handleGenerate}
        >
          {generate.status === "pending"
            ? "동선을 만드는 중…"
            : generate.status === "leaving"
              ? "일정 화면으로 이동하는 중…"
              : generate.status === "error" || generate.status === "storage-error"
                ? "다시 시도"
                : `동선 만들기 (${listed.length}곳)`}
        </button>
      </section>
    </>
  );
}
