/**
 * S5 동선 직접 수정 (F-12·F-13).
 *
 * 편집할 초안은 화면 사이 초안 저장소(sessionStorage)에서 읽고, 일정이 없으면 부산 샘플을 쓴다.
 * 수정할 때마다 applyManualEdit를 부르고, 성공하면 결과 초안으로 바꾼다.
 * 성공하면 바뀐 순서·시각을 일정에 바로 반영하고 화면에 따로 안내 문구를 띄우지 않는다(화면 낭독기용 안내만 둔다).
 * 실패하면 이전 초안을 그대로 두고 오류 문구를 보여준다. 계산 중에는 다음 수정을 막는다.
 * 다른 날로 옮기면 도착한 날을 열고 옮겨진 장소를 잠시 강조한다(출발한 날도 다시 계산된다). 실패하면 출발한 날로 돌아간다.
 * 끄는 동안 날짜 탭이 늘 보이도록 이 화면에서만 탭 줄을 화면 위에 고정한다.
 *
 * '수정 완료 → S6'은 S6 단계에서 붙인다.
 */
"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { DayTabs, dayPanelId, dayTabId } from "@/components/trip/DayTabs";
import { DRAFT_KEY, parseDraft } from "@/lib/draft-store";
import { applyManualEdit } from "@/lib/manual-edit/apply-manual-edit";
import { busanSample } from "@/lib/sample";
import { formatDateShort, formatTripLength, groupByDay } from "@/lib/trip";
import type { LocalTime, ManualEdit, TripDraft, Uuid } from "@/types";
import { EditableDay } from "./EditableDay";
import styles from "./ManualEdit.module.css";

/** 다른 날로 옮긴 장소를 강조하는 시간 */
const HIGHLIGHT_MS = 1200;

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
  const [dropTab, setDropTab] = useState<{ dropDayNo: number | null; openingDayNo: number | null }>({
    dropDayNo: null,
    openingDayNo: null,
  });
  const [highlightId, setHighlightId] = useState<Uuid | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const tabListRef = useRef<HTMLDivElement>(null);

  // 강조는 잠시 뒤 지운다.
  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightId]);

  // sessionStorage는 브라우저에서만 읽을 수 있어 마운트 뒤에 불러온다.
  useEffect(() => setLoaded(loadEditingDraft()), []);

  const draft = loaded?.draft ?? null;
  const days = useMemo(() => (draft ? groupByDay(draft) : []), [draft]);
  const selectedDay = days.find((day) => day.day_no === selectedDayNo) ?? days[0];

  /** 끄는 중 포인터 아래 날짜 탭 */
  const findDayTarget = useCallback(
    (x: number, y: number) => {
      const tab = document.elementFromPoint(x, y)?.closest<HTMLElement>('[role="tab"]');
      return tab ? (days.find((d) => tab.id === dayTabId(idPrefix, d.day_no))?.day_no ?? null) : null;
    },
    [days, idPrefix],
  );

  /**
   * 끄는 중 포인터가 일정 목록(날짜별 일정 패널) 안인지. 밖에서 놓으면 취소한다.
   * 고정된 탭 줄이 패널 위를 덮고 있을 때 탭 사이 빈칸은 목록이 아니다.
   */
  const isInsideList = useCallback((x: number, y: number) => {
    const inside = (rect: DOMRect | undefined) =>
      !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    return inside(panelRef.current?.getBoundingClientRect()) && !inside(tabListRef.current?.getBoundingClientRect());
  }, []);

  const getTabList = useCallback(() => tabListRef.current, []);
  const onDropDayChange = useCallback(
    (dropDayNo: number | null, openingDayNo: number | null) => setDropTab({ dropDayNo, openingDayNo }),
    [],
  );

  /** 성공하면 showDayNo를 열고 highlight 장소를 잠시 강조한다. */
  async function runEdit(edit: ManualEdit, done: string, showDayNo?: number, highlight?: Uuid): Promise<boolean> {
    if (!loaded || pendingRef.current) return false;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setStatus("");
    try {
      const result = await applyManualEdit(loaded.draft, edit);
      if (!result.ok) {
        setError(result.message);
        setStatus("");
        return false;
      }
      setLoaded({ ...loaded, draft: result.draft });
      if (showDayNo !== undefined) setSelectedDayNo(showDayNo);
      if (highlight) setHighlightId(highlight);
      setStatus(done);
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

  function moveItem(tripPlaceId: Uuid, toDayNo: number, toSeq: number | null) {
    if (!draft) return Promise.resolve(false);
    const item = draft.itinerary_items.find((i) => i.trip_place_id === tripPlaceId);
    const name = days.flatMap((d) => d.entries).find((e) => e.tripPlace.id === tripPlaceId)?.place.name ?? "장소";
    if (!item) return Promise.resolve(false);
    const seq = toSeq ?? draft.itinerary_items.filter((i) => i.day_no === toDayNo).length + 1;
    const edit: ManualEdit = { kind: "move", trip_place_id: tripPlaceId, to_day_no: toDayNo, to_seq: seq };
    if (toDayNo === item.day_no) {
      return runEdit(edit, `${name}을(를) ${seq}번째로 옮겼어요. 이후 방문 시각과 이동시간을 다시 계산했어요.`);
    }
    const fromDayNo = item.day_no;
    return runEdit(
      edit,
      `${name}을(를) ${fromDayNo}일차에서 ${toDayNo}일차 ${seq}번째로 옮겼어요. ` +
        `${fromDayNo}일차와 ${toDayNo}일차의 방문 시각과 이동시간을 다시 계산했어요.`,
      toDayNo,
      tripPlaceId,
    ).then((ok) => {
      // 옮기지 못했으면(끌기 중 다른 날을 열었더라도) 출발한 날을 보여준다.
      if (!ok) setSelectedDayNo(fromDayNo);
      return ok;
    });
  }

  function editTime(tripPlaceId: Uuid, arriveTime: LocalTime) {
    const name = days.flatMap((d) => d.entries).find((e) => e.tripPlace.id === tripPlaceId)?.place.name ?? "장소";
    return runEdit(
      { kind: "time", trip_place_id: tripPlaceId, arrive_time: arriveTime },
      `${name} 방문 시각을 ${arriveTime}로 정했어요. 이후 방문 시각과 이동시간을 다시 계산했어요.`,
    );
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
      <p className={styles.srOnly} role="status">
        {status}
      </p>

      <section aria-label="일차별 일정 수정" className="day-schedule">
        <DayTabs
          days={days}
          selectedDayNo={selectedDay.day_no}
          onSelect={setSelectedDayNo}
          idPrefix={idPrefix}
          dropTargetDayNo={dropTab.dropDayNo}
          openingDayNo={dropTab.openingDayNo}
          sticky
          tabListRef={tabListRef}
        />
        <div
          ref={panelRef}
          role="tabpanel"
          id={dayPanelId(idPrefix, selectedDay.day_no)}
          aria-labelledby={dayTabId(idPrefix, selectedDay.day_no)}
          className="day"
        >
          <EditableDay
            trip={trip}
            day={selectedDay}
            days={days}
            pending={pending}
            onMove={moveItem}
            onTime={editTime}
            findDayTarget={findDayTarget}
            isInsideList={isInsideList}
            getTabList={getTabList}
            onShowDay={setSelectedDayNo}
            onDropDayChange={onDropDayChange}
            highlightId={highlightId}
          />
        </div>
      </section>
    </main>
  );
}
