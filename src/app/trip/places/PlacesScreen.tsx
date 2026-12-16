"use client";

/**
 * S2 장소 정하기 진입부. S1이 만든 초안(sessionStorage)을 읽어 PlacePicker에 넘긴다.
 * 초안이 없으면 S1로 안내한다.
 */
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { DRAFT_KEY, parseDraft } from "@/lib/draft-store";
import { formatDateShort, formatTripLength, getDayCount } from "@/lib/trip";
import PlacePicker from "./PlacePicker";

// sessionStorage는 탭 안에서 변경 이벤트가 없으므로 구독은 비워 둔다. 화면을 열 때 한 번 읽고,
// 이후 편집은 PlacePicker의 상태로 관리하며 바뀔 때마다 저장소에 다시 쓴다.
const subscribe = () => () => {};
const readDraftRaw = () => sessionStorage.getItem(DRAFT_KEY);
const readOnServer = () => undefined;

export default function PlacesScreen() {
  // 서버 렌더링 중에는 undefined(읽는 중), 브라우저에서는 문자열 또는 null(없음)
  const raw = useSyncExternalStore(subscribe, readDraftRaw, readOnServer);
  const draft = useMemo(() => (raw === undefined ? null : parseDraft(raw)), [raw]);

  if (raw === undefined) return <p className="empty">초안을 불러오는 중…</p>;

  if (!draft) {
    return (
      <div className="notice">
        <p>아직 만든 여행 초안이 없습니다.</p>
        <Link href="/trip/new" className="primary-button">
          여행 정보 입력하기
        </Link>
      </div>
    );
  }

  const { trip } = draft;
  const dayCount = getDayCount(trip.start_date, trip.end_date);

  return (
    <>
      <p className="trip-period">
        {trip.city_name} · {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} ·{" "}
        {formatTripLength(dayCount)} · {trip.party_size}명
      </p>
      {/* '← 여행 정보 다시 입력'은 동선을 만드는 중 막을 수 있도록 PlacePicker가 그린다. */}
      <PlacePicker key={trip.id} initialDraft={draft} />
    </>
  );
}
