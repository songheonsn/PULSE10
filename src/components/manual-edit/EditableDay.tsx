/**
 * S5 하루 타임라인 편집 (F-12). 표시는 S3 타임라인(DayTimeline)과 같은 규칙을 따른다.
 *
 * - 길게 눌러 끌어 같은 날 안에서 순서를 바꾼다. 끄는 동안 원래 자리를 표시한다.
 * - 다른 날로: 끌어서 날짜 탭에 놓으면 그날 끝으로, 화면 가장자리에 머물면 앞·뒤 날이 열려 그 안에 놓는다.
 * - 끌기를 쓸 수 없는 경우를 위해 위·아래 버튼과 '다른 날로' 버튼을 둔다(키보드·보조기기).
 * - 방문 시각 버튼으로 도착 시각을 직접 정한다.
 * 수정은 onMove·onTime으로 부모에 넘기고, 부모가 applyManualEdit 결과로 초안과 보이는 날을 바꾼다.
 * 끄는 중 보이는 날이 바뀌어도 끌기가 이어지도록, 부모는 이 컴포넌트를 날짜마다 새로 만들지 않는다.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DayTabItem } from "@/components/trip/DayTabs";
import type { DaySchedule, TimelineEntry } from "@/lib/trip";
import { TRAVEL_MODE_LABEL, formatDateShort } from "@/lib/trip";
import type { LocalTime, Trip, Uuid } from "@/types";
import { useReorderDrag, type DragState, type EdgeDirection } from "./use-reorder-drag";
import styles from "./ManualEdit.module.css";

interface EditableDayProps {
  trip: Trip;
  day: DaySchedule;
  /** 여행 전체 날짜 (다른 날로 옮기기 대상) */
  days: DayTabItem[];
  /** 계산 중이면 모든 편집을 막는다. */
  pending: boolean;
  /** toSeq는 옮긴 뒤 그날 목록에서 1부터 시작하는 위치, null이면 그날 끝. 성공하면 true */
  onMove: (tripPlaceId: Uuid, toDayNo: number, toSeq: number | null) => Promise<boolean>;
  onTime: (tripPlaceId: Uuid, arriveTime: LocalTime) => Promise<boolean>;
  /** 포인터 아래 날짜 탭의 day_no */
  findDayTarget: (x: number, y: number) => number | null;
  /** 끄는 중 가장자리에 머물렀을 때 앞·뒤 날 열기 */
  onEdge: (direction: EdgeDirection) => void;
  /** 끄는 중 날짜 탭 위에 있으면 그 day_no (탭 강조용) */
  onDropDayChange: (dayNo: number | null) => void;
}

type Control = "up" | "down" | "time" | "day";
type FocusRequest = { tripPlaceId: Uuid; control: Control };
type Panel = { tripPlaceId: Uuid; kind: "time" | "day" } | null;

export function EditableDay(props: EditableDayProps) {
  const { trip, day, days, pending, onMove, onTime, findDayTarget, onEdge, onDropDayChange } = props;
  const [panel, setPanel] = useState<Panel>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { entries } = day;

  // 다른 날을 열면 열려 있던 시각·날짜 입력을 닫는다.
  useEffect(() => setPanel(null), [day.day_no]);

  const { drag, itemProps } = useReorderDrag<TimelineEntry>({
    dayNo: day.day_no,
    count: entries.length,
    disabled: pending || panel !== null,
    findDayTarget,
    onEdge,
    onDrop: (source, target) => {
      const id = source.payload.tripPlace.id;
      if (target.kind === "day") {
        if (target.dayNo !== source.dayNo) void onMove(id, target.dayNo, null);
        return;
      }
      const sameDay = target.dayNo === source.dayNo;
      const toIndex = sameDay && target.gap > source.index ? target.gap - 1 : target.gap;
      if (sameDay && toIndex === source.index) return;
      void onMove(id, target.dayNo, toIndex + 1);
    },
  });

  const dropDayNo = drag?.target.kind === "day" ? drag.target.dayNo : null;
  useEffect(() => onDropDayChange(dropDayNo), [dropDayNo, onDropDayChange]);

  // 순서가 바뀌면 DOM이 다시 놓이면서 포커스를 잃을 수 있어, 누른 버튼으로 되돌린다.
  useEffect(() => {
    if (!focusRequest || pending) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-trip-place-id="${focusRequest.tripPlaceId}"]`);
    // 끝에 닿아 누른 버튼이 꺼졌으면 반대 방향 버튼으로 옮긴다.
    const fallback: Control = { up: "down", down: "up", time: "time", day: "day" }[focusRequest.control] as Control;
    const target =
      row?.querySelector<HTMLButtonElement>(`[data-control="${focusRequest.control}"]:not(:disabled)`) ??
      row?.querySelector<HTMLButtonElement>(`[data-control="${fallback}"]:not(:disabled)`);
    target?.focus();
    setFocusRequest(null);
  }, [focusRequest, pending, entries]);

  async function moveBy(tripPlaceId: Uuid, index: number, delta: -1 | 1) {
    await onMove(tripPlaceId, day.day_no, index + delta + 1);
    setFocusRequest({ tripPlaceId, control: delta < 0 ? "up" : "down" });
  }

  async function moveToDay(tripPlaceId: Uuid, dayNo: number) {
    if (await onMove(tripPlaceId, dayNo, null)) {
      setPanel(null);
      setFocusRequest({ tripPlaceId, control: "day" });
    }
  }

  async function submitTime(event: FormEvent<HTMLFormElement>, tripPlaceId: Uuid) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("arrive_time");
    if (typeof value !== "string" || !value) return;
    if (await onTime(tripPlaceId, value)) {
      setPanel(null);
      setFocusRequest({ tripPlaceId, control: "time" });
    }
  }

  const togglePanel = (tripPlaceId: Uuid, kind: "time" | "day") =>
    setPanel(panel?.tripPlaceId === tripPlaceId && panel.kind === kind ? null : { tripPlaceId, kind });

  const listGap = drag?.target.kind === "list" ? drag.target.gap : null;
  /** 원래 자리가 이 목록에 있고 놓을 틈이 원래 자리 바로 앞뒤면 제자리 */
  const originIndex = drag && drag.source.dayNo === day.day_no ? drag.source.index : null;
  const isNoopGap = (gap: number) => originIndex !== null && (gap === originIndex || gap === originIndex + 1);
  const otherDays = days.filter((d) => d.day_no !== day.day_no);

  return (
    <>
      <p className={styles.hint}>
        항목을 길게 눌러 끌면 순서를 바꿀 수 있어요. 날짜 탭이나 화면 가장자리로 끌면 다른 날로 옮겨요.
      </p>
      {entries.length === 0 ? (
        <p className={`empty ${drag && listGap !== null ? styles.emptyDrop : ""}`}>
          {drag ? "여기에 놓으면 이 날로 옮겨요." : "이 날은 배치된 장소가 없습니다."}
        </p>
      ) : (
        <ol ref={listRef} className={`timeline ${styles.list}`} aria-busy={pending}>
          {entries.map((entry, index) => {
            const { item, tripPlace, place, leave_time } = entry;
            const isOrigin = originIndex === index;
            const dropBefore = listGap === index && !isNoopGap(index);
            const dropAfter = index === entries.length - 1 && listGap === entries.length && !isNoopGap(listGap);
            const open = panel?.tripPlaceId === tripPlace.id ? panel.kind : null;
            return (
              <li
                key={item.id}
                {...itemProps(index, entry)}
                data-trip-place-id={tripPlace.id}
                className={[
                  "timeline-item",
                  styles.item,
                  isOrigin ? styles.origin : "",
                  dropBefore ? styles.dropBefore : "",
                  dropAfter ? styles.dropAfter : "",
                ].join(" ")}
              >
                {item.travel_mode && item.travel_minutes !== null && (
                  <p className="leg">
                    {TRAVEL_MODE_LABEL[item.travel_mode]} {item.travel_minutes}분
                  </p>
                )}
                <div className={`stop ${styles.stop}`}>
                  <span
                    className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`}
                    aria-label={`방문 순서 ${item.seq}${tripPlace.is_pinned ? ", 핀" : ""}`}
                  >
                    {item.seq}
                  </span>
                  <div className="stop-body">
                    <p className="stop-time">
                      <button
                        type="button"
                        className={styles.timeButton}
                        data-control="time"
                        disabled={pending}
                        aria-expanded={open === "time"}
                        aria-label={`${place.name} 방문 시각 ${item.arrive_time}, 수정`}
                        onClick={() => togglePanel(tripPlace.id, "time")}
                      >
                        {item.arrive_time}
                      </button>
                      –{leave_time} · {item.stay_minutes}분 체류
                      {item.recalculated && <span className="recalc-badge">다시 계산됨</span>}
                    </p>
                    <p className="stop-name">
                      {place.name}
                      {tripPlace.is_pinned && <span className="pin-badge">핀</span>}
                    </p>
                    <p className="stop-category">{place.category}</p>
                    {otherDays.length > 0 && (
                      <button
                        type="button"
                        className={styles.dayButton}
                        data-control="day"
                        disabled={pending}
                        aria-expanded={open === "day"}
                        aria-label={`${place.name} 다른 날로 옮기기`}
                        onClick={() => togglePanel(tripPlace.id, "day")}
                      >
                        다른 날로
                      </button>
                    )}
                    {isOrigin && <p className={styles.originLabel}>원래 자리</p>}
                  </div>
                  <div className={styles.moveButtons}>
                    <button
                      type="button"
                      data-control="up"
                      disabled={pending || index === 0}
                      aria-label={`${place.name} 위로 옮기기`}
                      onClick={() => moveBy(tripPlace.id, index, -1)}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      data-control="down"
                      disabled={pending || index === entries.length - 1}
                      aria-label={`${place.name} 아래로 옮기기`}
                      onClick={() => moveBy(tripPlace.id, index, 1)}
                    >
                      ▼
                    </button>
                  </div>
                </div>
                {open === "time" && (
                  <form className={styles.panel} onSubmit={(event) => submitTime(event, tripPlace.id)}>
                    <label>
                      도착 시각
                      <input
                        type="time"
                        name="arrive_time"
                        className="text-input"
                        defaultValue={item.arrive_time}
                        min={trip.day_start_time}
                        max={trip.day_end_time}
                        required
                        autoFocus
                      />
                    </label>
                    <button type="submit" className={styles.applyButton} disabled={pending}>
                      적용
                    </button>
                    <button type="button" className={styles.cancelButton} onClick={() => setPanel(null)}>
                      취소
                    </button>
                  </form>
                )}
                {open === "day" && (
                  <div className={styles.panel} role="group" aria-label={`${place.name}을(를) 옮길 날짜`}>
                    {otherDays.map((d, i) => (
                      <button
                        key={d.day_no}
                        type="button"
                        className={styles.applyButton}
                        disabled={pending}
                        autoFocus={i === 0}
                        onClick={() => moveToDay(tripPlace.id, d.day_no)}
                      >
                        {d.day_no}일차 <span className={styles.panelDate}>{formatDateShort(d.date)}</span>
                      </button>
                    ))}
                    <button type="button" className={styles.cancelButton} onClick={() => setPanel(null)}>
                      취소
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>

      {drag && <DragOverlay drag={drag} days={days} dayNo={day.day_no} />}
    </>
  );
}

/** 떠 있는 사본과, 앞·뒤 날이 있으면 화면 가장자리 안내 */
function DragOverlay({ drag, days, dayNo }: { drag: DragState<TimelineEntry>; days: DayTabItem[]; dayNo: number }) {
  const { tripPlace, place, item } = drag.source.payload;
  const prev = days.find((d) => d.day_no === dayNo - 1);
  const next = days.find((d) => d.day_no === dayNo + 1);
  return (
    <div aria-hidden="true">
      {prev && (
        <div className={`${styles.edge} ${styles.edgePrev} ${drag.edge === "prev" ? styles.edgeActive : ""}`}>
          ◀ {prev.day_no}일차
        </div>
      )}
      {next && (
        <div className={`${styles.edge} ${styles.edgeNext} ${drag.edge === "next" ? styles.edgeActive : ""}`}>
          {next.day_no}일차 ▶
        </div>
      )}
      <div className={styles.ghost} style={{ left: drag.ghost.left, top: drag.ghost.top, width: drag.ghost.width }}>
        <span className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`}>{item.seq}</span>
        <span className="stop-name">{place.name}</span>
        {drag.target.kind === "day" && drag.target.dayNo !== drag.source.dayNo && (
          <span className={styles.ghostHint}>{drag.target.dayNo}일차 끝으로</span>
        )}
      </div>
    </div>
  );
}
