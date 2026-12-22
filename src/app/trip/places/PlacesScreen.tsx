"use client";

/**
 * S2 장소 정하기 진입부. S1이 만든 초안(초안 저장소)을 읽어 PlacePicker에 넘긴다.
 * 초안이 없으면 S1로, 저장소를 읽지 못했거나 초안이 손상됐으면 원인과 다음 행동을 안내한다.
 */
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { DraftProblemNotice } from "@/components/trip/DraftProblemNotice";
import { getDraftSnapshot, getServerDraftSnapshot } from "@/lib/draft-store";
import { formatDateShort, formatTripLength, getDayCount } from "@/lib/trip";
import PlacePicker from "./PlacePicker";

// 구독은 비워 둔다. 화면을 열 때 한 번 읽고, 이후 편집은 PlacePicker의 상태로 관리하며 바뀔 때마다 저장소에 다시 쓴다.
// 스냅샷은 저장소 원문이 같으면 같은 객체라 다시 그려도 PlacePicker의 편집 상태가 유지된다.
const subscribe = () => () => {};

export default function PlacesScreen() {
  // 서버 렌더링 중에는 null(읽는 중)
  const snapshot = useSyncExternalStore(subscribe, getDraftSnapshot, getServerDraftSnapshot);

  if (snapshot === null) return <p className="empty">초안을 불러오는 중…</p>;
  if (snapshot.status === "unavailable" || snapshot.status === "invalid") {
    return <DraftProblemNotice problem={snapshot} page={false} />;
  }

  if (snapshot.status === "empty") {
    return (
      <div className="notice">
        <p>아직 만든 여행 초안이 없습니다.</p>
        <Link href="/trip/new" className="primary-button">
          여행 정보 입력하기
        </Link>
      </div>
    );
  }

  const { draft } = snapshot;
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
