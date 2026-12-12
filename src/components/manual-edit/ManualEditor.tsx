/**
 * S5 동선 직접 수정 (F-12·F-13).
 *
 * 편집할 초안은 화면 사이 초안 저장소(sessionStorage)에서 읽고, 일정이 없으면 부산 샘플을 쓴다.
 * 수정할 때마다 applyManualEdit를 부르고, 성공하면 결과 초안으로 바꾼다.
 * 실패하면 이전 초안을 그대로 두고 오류 문구만 보여준다. 계산 중에는 다음 수정을 막는다.
 *
 * 지금 범위: 같은 날 안 순서 바꾸기, 방문 시각 수정. 다른 날로 옮기기와 '수정 완료 → S6'은 다음 단계에서 붙인다.
 */
"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DayTabs, dayPanelId, dayTabId } from "@/components/trip/DayTabs";
import { DRAFT_KEY, parseDraft } from "@/lib/draft-store";
import { applyManualEdit } from "@/lib/manual-edit/apply-manual-edit";
import { busanSample } from "@/lib/sample";
import { formatDateShort, formatTripLength, groupByDay } from "@/lib/trip";
import type { LocalTime, ManualEdit, TripDraft, Uuid } from "@/types";
import { EditableDay } from "./EditableDay";
import styles from "./ManualEdit.module.css";

function loadEditingDraft(): { draft: TripDraft; isSample: boolean } {
  const stored = parseDraft(sessionStorage.getItem(DRAFT_KEY));
  if (stored && stored.itinerary_items.length > 0) return { draft: stored, isSample: false };
  return { draft: busanSample.generatedDraft, isSample: true };
}

export function ManualEditor() {
  const [loaded, setLoaded] = useState<{ draft: TripDraft; isSample: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const idPrefix = useId();
  const [selectedDayNo, setSelectedDayNo] = useState(1);

  // sessionStorage는 브라우저에서만 읽을 수 있어 마운트 뒤에 불러온다.
  useEffect(() => setLoaded(loadEditingDraft()), []);

  const draft = loaded?.draft ?? null;
  const days = useMemo(() => (draft ? groupByDay(draft) : []), [draft]);
  const selectedDay = days.find((day) => day.day_no === selectedDayNo) ?? days[0];

  async function runEdit(edit: ManualEdit, done: string): Promise<boolean> {
    if (!loaded || pendingRef.current) return false;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setStatus("다시 계산하는 중…");
    try {
      const result = await applyManualEdit(loaded.draft, edit);
      if (!result.ok) {
        setError(result.message);
        setStatus("");
        return false;
      }
      setLoaded({ ...loaded, draft: result.draft });
      setStatus(`${done} 이후 방문 시각과 이동시간을 다시 계산했어요.`);
      return true;
    } catch {
      setError("수정을 반영하지 못했어요. 다시 시도해 주세요.");
      setStatus("");
      return false;
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function placeName(tripPlaceId: Uuid) {
    return selectedDay?.entries.find((e) => e.tripPlace.id === tripPlaceId)?.place.name ?? "장소";
  }

  if (!draft || !selectedDay) {
    return (
      <main className="page">
        <p className="muted">일정을 불러오는 중…</p>
      </main>
    );
  }

  const { trip } = draft;
  return (
    <main className="page">
      {loaded?.isSample && <p className="sample-note">샘플 데이터 · docs/examples/busan-trip.json</p>}
      <header className="trip-header">
        <p className="step-label">S5 · 동선 직접 수정</p>
        <h1>{trip.city_name}</h1>
        <p className="trip-period">
          {formatDateShort(trip.start_date)} – {formatDateShort(trip.end_date)} · {formatTripLength(days.length)}
        </p>
      </header>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>

      <section aria-label="일차별 일정 수정" className="day-schedule">
        <DayTabs days={days} selectedDayNo={selectedDay.day_no} onSelect={setSelectedDayNo} idPrefix={idPrefix} />
        <div
          role="tabpanel"
          id={dayPanelId(idPrefix, selectedDay.day_no)}
          aria-labelledby={dayTabId(idPrefix, selectedDay.day_no)}
          className="day"
        >
          <EditableDay
            key={selectedDay.day_no}
            trip={trip}
            day={selectedDay}
            pending={pending}
            onMove={(tripPlaceId, toSeq) =>
              runEdit(
                { kind: "move", trip_place_id: tripPlaceId, to_day_no: selectedDay.day_no, to_seq: toSeq },
                `${placeName(tripPlaceId)}을(를) ${toSeq}번째로 옮겼어요.`,
              )
            }
            onTime={(tripPlaceId, arriveTime: LocalTime) =>
              runEdit(
                { kind: "time", trip_place_id: tripPlaceId, arrive_time: arriveTime },
                `${placeName(tripPlaceId)} 방문 시각을 ${arriveTime}로 정했어요.`,
              )
            }
          />
        </div>
      </section>
    </main>
  );
}
