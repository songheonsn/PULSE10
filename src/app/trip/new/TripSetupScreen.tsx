"use client";

/**
 * S1 진입부. 새 여행이면 빈 입력으로, 다시 입력이면 초안 저장소의 지금 초안을 읽어 그 값을 채운 폼을 보여 준다.
 * 다시 입력인데 이어 고칠 초안이 없거나 읽지 못하면 빈 입력으로 새 여행을 만든다.
 * 새로 고쳐도 초안 저장소에서 다시 읽으므로 같은 값이 채워진다(S1은 다음 버튼을 누를 때까지 초안을 바꾸지 않는다).
 */
import { useSyncExternalStore } from "react";
import { getDraftSnapshot, getServerDraftSnapshot } from "@/lib/draft-store";
import TripSetupForm from "./TripSetupForm";

// 화면을 열 때 한 번 읽는다. 이후 입력은 폼 상태로 관리한다.
const subscribe = () => () => {};

export default function TripSetupScreen({ mode }: { mode: "new" | "edit" }) {
  const snapshot = useSyncExternalStore(subscribe, getDraftSnapshot, getServerDraftSnapshot);
  if (mode === "new") return <TripSetupForm baseDraft={null} />;
  if (snapshot === null) return <p className="empty">여행 정보를 불러오는 중…</p>;
  const base = snapshot.status === "ready" ? snapshot.draft : null;
  return <TripSetupForm key={base?.trip.id ?? "new"} baseDraft={base} />;
}
