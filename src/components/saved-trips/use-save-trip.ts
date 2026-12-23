/**
 * S3·S6 공통 저장 버튼 동작 (F-16).
 *
 * - 저장하는 동안 다시 누르지 못하게 막는다(중복 클릭 방지).
 * - 성공하면 저장된 초안(saved_at 포함)을 화면 사이 초안 저장소에 쓰고 S7로 이동한다.
 * - 실패하면 오류 문구를 돌려주고, 화면의 초안과 이전 저장본은 그대로 둔다.
 * - 저장에 성공했지만 저장된 초안을 이 탭의 초안 저장소에 쓰지 못해도 저장 자체는 끝났으므로 S7로 간다.
 *   (S7 카드는 저장본에서 그린다. 이 탭의 초안은 저장 전 그대로 남는다.)
 *
 * S3에서는 `const { save, pending, error } = useSaveTrip(draft)`로 같은 동작을 붙인다.
 */
"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { itinerarySaved } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";
import { saveCurrentDraft } from "@/lib/draft-store";
import { saveTrip } from "@/lib/saved-trips/save-trip";
import { SAVED_TRIPS_PATH } from "@/lib/saved-trips/routes";
import type { TripDraft } from "@/types";

export function useSaveTrip(draft: TripDraft) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    const result = await saveTrip(draft).catch(() => null);
    if (result?.ok) {
      track("itinerary_saved", itinerarySaved(result.draft));
      // 실패해도 저장본은 이미 기록됐다. 결과를 무시하고 S7로 간다.
      saveCurrentDraft(result.draft);
      // 이동하는 동안에도 버튼을 막아 둔다.
      router.push(SAVED_TRIPS_PATH);
      return;
    }
    setError(result?.message ?? "일정을 저장하지 못했어요. 다시 시도해 주세요.");
    inFlight.current = false;
    setPending(false);
  }

  return { save, pending, error };
}
