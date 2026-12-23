/**
 * S5 동선 직접 수정 (F-12·F-13).
 *
 * 편집할 초안은 화면 사이 초안 저장소(@/lib/draft-store)에서 읽고, 일정이 없으면 S3로 안내한다.
 * 저장소를 읽지 못했거나 초안이 손상됐으면 원인을 알린다(DraftProblemNotice).
 * 수정할 때마다 applyManualEdit를 부르고, 성공하면 결과 초안으로 바꾼다.
 * 성공하면 바뀐 순서·시각을 일정에 바로 반영하고 화면에 따로 안내 문구를 띄우지 않는다(화면 낭독기용 안내만 둔다).
 * 실패하면 이전 초안을 그대로 두고 오류 문구를 보여준다. 계산 중에는 다음 수정을 막는다.
 * 다른 날로 옮기면 도착한 날을 열어 결과를 보여준다(출발한 날도 다시 계산된다).
 *
 * '수정 완료'는 현재 초안을 초안 저장소에 쓰고 S6(/trip/result?from=manual)으로 간다.
 * 저장소에 쓰지 못하면 S6로 가지 않고, 바꾼 순서·시각을 그대로 둔 채 원인을 보여주고 다시 누를 수 있게 한다.
 * '← 일정 확인'은 S3(/trip/review)로 돌아간다. '수정 완료' 전의 변경은 저장소에 쓰지 않으므로, 바꾼 것이 있으면
 * 버리고 갈지 확인한다(S4와 같은 방식). 바꿨다가 원래대로 되돌렸으면 묻지 않는다.
 * 계산 중이거나 '수정 완료'로 S6에 가는 중에는 '← 일정 확인'·'수정 완료'·수정을 모두 막는다.
 */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { DayTabs, dayPanelId, dayTabId } from "@/components/trip/DayTabs";
import { DraftProblemNotice } from "@/components/trip/DraftProblemNotice";
import { track } from "@/lib/analytics/track";
import { getDraftSnapshot, saveCurrentDraft, type DraftProblem } from "@/lib/draft-store";
import { resultPath } from "@/lib/edit-result/routes";
import { applyManualEdit } from "@/lib/manual-edit/apply-manual-edit";
import { TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";
import { formatDateShort, formatTripLength, groupByDay } from "@/lib/trip";
import type { LocalTime, ManualEdit, TripDraft, Uuid } from "@/types";
import { EditableDay, type EdgeBounds } from "./EditableDay";
import type { EdgeDirection } from "./use-reorder-drag";
import styles from "./ManualEdit.module.css";

/**
 * 앞·뒤 날 넘기기 영역의 최소 폭. 휴대폰에서는 일정 패널이 화면을 거의 다 차지하므로 패널 안쪽까지 넓혀,
 * 손가락으로 맞추기 쉽고 화면 맨 끝(iOS 뒤로 가기 스와이프 자리)까지 가지 않아도 되게 한다.
 */
const MIN_EDGE_PX = 64;
/** 넓은 화면에서 넘기기 영역이 차지하는 화면 폭 비율의 최소값 */
const MIN_EDGE_RATIO = 0.16;

/** 고칠 일정. 초안이 없거나 배치된 장소가 없으면 draft가 null. 저장소를 읽지 못했거나 초안이 손상됐으면 problem. */
function loadEditingDraft(): { draft: TripDraft | null; problem: DraftProblem | null } {
  const snapshot = getDraftSnapshot();
  if (snapshot.status === "unavailable" || snapshot.status === "invalid") return { draft: null, problem: snapshot };
  const stored = snapshot.status === "ready" ? snapshot.draft : null;
  return { draft: stored && stored.itinerary_items.length > 0 ? stored : null, problem: null };
}

/**
 * 두 초안의 일정(itinerary_items)이 장소마다 같은 날짜·순서·도착 시각·체류·이동인지.
 * 같은 시각으로 '적용'만 눌렀거나 바꿨다가 되돌려 일정이 그대로면 변경이 없는 것으로 본다.
 */
function sameSchedule(a: TripDraft, b: TripDraft): boolean {
  if (a.itinerary_items.length !== b.itinerary_items.length) return false;
  const before = new Map(b.itinerary_items.map((item) => [item.trip_place_id, item]));
  return a.itinerary_items.every((item) => {
    const other = before.get(item.trip_place_id);
    return (
      other !== undefined &&
      other.day_no === item.day_no &&
      other.seq === item.seq &&
      other.arrive_time === item.arrive_time &&
      other.stay_minutes === item.stay_minutes &&
      other.travel_mode === item.travel_mode &&
      other.travel_minutes === item.travel_minutes
    );
  });
}

export function ManualEditor() {
  const [loaded, setLoaded] = useState<{ draft: TripDraft | null; problem: DraftProblem | null } | null>(null);
  // 이 화면에 들어올 때의 초안. 현재 초안과 날짜·순서·시각이 다르면 '수정 완료' 전의 변경이 있다.
  const [openedDraft, setOpenedDraft] = useState<TripDraft | null>(null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  // '수정 완료'로 초안 저장소에 쓰고 S6로 가는 중. 이때 돌아가거나 다시 수정하면 저장된 초안과 화면이 어긋난다.
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const busy = pending || leaving;
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const idPrefix = useId();
  const [selectedDayNo, setSelectedDayNo] = useState(1);
  const [dropDayNo, setDropDayNo] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const tabListRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // 브라우저 저장소는 브라우저에서만 읽을 수 있어 마운트 뒤에 불러온다.
  useEffect(() => {
    const initial = loadEditingDraft();
    setLoaded(initial);
    setOpenedDraft(initial.draft);
  }, []);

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

  /** 끄는 중 포인터가 일정 목록(날짜별 일정 패널) 안인지. 밖에서 놓으면 취소한다. */
  const isInsideList = useCallback((x: number, y: number) => {
    const rect = panelRef.current?.getBoundingClientRect();
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }, []);

  /** 일정 패널 바깥 좌우를 앞·뒤 날로 넘기는 영역으로 쓴다. */
  const getEdgeBounds = useCallback((): EdgeBounds => {
    const rect = panelRef.current?.getBoundingClientRect();
    const width = window.innerWidth;
    const zone = Math.max(MIN_EDGE_PX, Math.round(width * MIN_EDGE_RATIO));
    return {
      left: Math.max(rect?.left ?? 0, zone),
      right: Math.min(rect?.right ?? width, width - zone),
    };
  }, []);

  const getTabList = useCallback(() => tabListRef.current, []);

  const onEdge = useCallback(
    (direction: EdgeDirection) =>
      setSelectedDayNo((current) => Math.min(Math.max(current + (direction === "prev" ? -1 : 1), 1), days.length)),
    [days.length],
  );

  async function runEdit(edit: ManualEdit, done: string, showDayNo?: number): Promise<boolean> {
    if (!loaded?.draft || pendingRef.current || leavingRef.current) return false;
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
      setLoaded({ draft: result.draft, problem: null });
      if (showDayNo !== undefined) setSelectedDayNo(showDayNo);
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
    return runEdit(
      edit,
      `${name}을(를) ${item.day_no}일차에서 ${toDayNo}일차 ${seq}번째로 옮겼어요. ` +
        `${item.day_no}일차와 ${toDayNo}일차의 방문 시각과 이동시간을 다시 계산했어요.`,
      toDayNo,
    );
  }

  function editTime(tripPlaceId: Uuid, arriveTime: LocalTime) {
    const name = days.flatMap((d) => d.entries).find((e) => e.tripPlace.id === tripPlaceId)?.place.name ?? "장소";
    return runEdit(
      { kind: "time", trip_place_id: tripPlaceId, arrive_time: arriveTime },
      `${name} 방문 시각을 ${arriveTime}로 정했어요. 이후 방문 시각과 이동시간을 다시 계산했어요.`,
    );
  }

  function handleBack(event: React.MouseEvent<HTMLAnchorElement>) {
    if (pendingRef.current || leavingRef.current) {
      event.preventDefault();
      return;
    }
    const edited = draft !== null && openedDraft !== null && !sameSchedule(draft, openedDraft);
    if (
      edited &&
      !window.confirm("'수정 완료'를 누르지 않은 변경은 일정에 반영되지 않습니다. 변경을 버리고 일정 확인으로 돌아갈까요?")
    ) {
      event.preventDefault();
    }
  }

  function finishEditing() {
    if (!draft || pendingRef.current || leavingRef.current) return;
    const saved = saveCurrentDraft(draft);
    if (!saved.ok) {
      // S6는 저장소의 초안을 보여주므로, 쓰지 못한 채 가면 바꾸기 전 일정이 보인다. 머무르며 다시 누를 수 있게 한다.
      setError(`수정한 일정을 결과 화면으로 넘기지 못했어요. 바꾼 순서와 시각은 그대로 두었어요. ${saved.message}`);
      return;
    }
    // 바꾼 것 없이 '수정 완료'만 누른 것은 수정으로 세지 않는다.
    if (openedDraft && !sameSchedule(draft, openedDraft)) {
      track("itinerary_edited", { trip_id: draft.trip.id, edit_type: "manual" });
    }
    setError(null);
    leavingRef.current = true;
    setLeaving(true);
    router.push(resultPath("manual"));
  }

  if (loaded?.problem) return <DraftProblemNotice problem={loaded.problem} />;

  if (loaded && !loaded.draft) {
    return (
      <main className="page">
        <div className="notice" role="status">
          <p>순서와 시간을 고칠 일정이 없어요. 일정 확인에서 여행을 먼저 확인해 주세요.</p>
          <Link href={TRIP_REVIEW_PATH} className="primary-button">
            일정 확인으로 가기
          </Link>
        </div>
      </main>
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
      <header className="trip-header">
        <Link href={TRIP_REVIEW_PATH} className="back-link" aria-disabled={busy || undefined} onClick={handleBack}>
          ← 일정 확인
        </Link>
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
          dropTargetDayNo={dropDayNo}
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
            pending={busy}
            onMove={moveItem}
            onTime={editTime}
            findDayTarget={findDayTarget}
            isInsideList={isInsideList}
            getEdgeBounds={getEdgeBounds}
            onEdge={onEdge}
            onShowDay={setSelectedDayNo}
            getTabList={getTabList}
            onDropDayChange={setDropDayNo}
          />
        </div>
      </section>

      <button type="button" className={`primary-button ${styles.finish}`} disabled={busy} onClick={finishEditing}>
        수정 완료
      </button>
    </main>
  );
}
