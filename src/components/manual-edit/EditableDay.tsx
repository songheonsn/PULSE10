/**
 * S5 하루 타임라인 편집 (F-12). 표시는 S3 타임라인(DayTimeline)과 같은 규칙을 따른다.
 *
 * - 길게 눌러 끌어 같은 날 안에서 순서를 바꾼다. 끄는 동안 원래 자리를 표시한다.
 * - 끌기를 쓸 수 없는 경우를 위해 항목마다 위·아래 버튼을 둔다(키보드·보조기기).
 * - 방문 시각 버튼으로 도착 시각을 직접 정한다.
 * 수정은 onMove·onTime으로 부모에 넘기고, 부모가 applyManualEdit 결과로 초안을 바꾼다.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DaySchedule } from "@/lib/trip";
import { TRAVEL_MODE_LABEL } from "@/lib/trip";
import type { LocalTime, Trip, Uuid } from "@/types";
import { useReorderDrag } from "./use-reorder-drag";
import styles from "./ManualEdit.module.css";

interface EditableDayProps {
  trip: Trip;
  day: DaySchedule;
  /** 계산 중이면 모든 편집을 막는다. */
  pending: boolean;
  /** to_seq는 옮긴 뒤 그날 목록에서 1부터 시작하는 위치. 성공하면 true */
  onMove: (tripPlaceId: Uuid, toSeq: number) => Promise<boolean>;
  onTime: (tripPlaceId: Uuid, arriveTime: LocalTime) => Promise<boolean>;
}

type FocusRequest = { tripPlaceId: Uuid; control: "up" | "down" | "time" };

export function EditableDay({ trip, day, pending, onMove, onTime }: EditableDayProps) {
  const [editingTimeId, setEditingTimeId] = useState<Uuid | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { entries } = day;

  const { drag, itemProps } = useReorderDrag({
    disabled: pending || editingTimeId !== null,
    onDrop: (fromIndex, toIndex) => {
      void onMove(entries[fromIndex].tripPlace.id, toIndex + 1);
    },
  });

  // 순서가 바뀌면 DOM이 다시 놓이면서 포커스를 잃을 수 있어, 누른 버튼으로 되돌린다.
  useEffect(() => {
    if (!focusRequest || pending) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-trip-place-id="${focusRequest.tripPlaceId}"]`);
    // 끝에 닿아 누른 버튼이 꺼졌으면 반대 방향 버튼으로 옮긴다.
    const fallback = { up: "down", down: "up", time: "time" }[focusRequest.control];
    const target =
      row?.querySelector<HTMLButtonElement>(`[data-control="${focusRequest.control}"]:not(:disabled)`) ??
      row?.querySelector<HTMLButtonElement>(`[data-control="${fallback}"]:not(:disabled)`);
    target?.focus();
    setFocusRequest(null);
  }, [focusRequest, pending, entries]);

  async function moveBy(tripPlaceId: Uuid, index: number, delta: -1 | 1) {
    await onMove(tripPlaceId, index + delta + 1);
    setFocusRequest({ tripPlaceId, control: delta < 0 ? "up" : "down" });
  }

  async function submitTime(event: FormEvent<HTMLFormElement>, tripPlaceId: Uuid) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("arrive_time");
    if (typeof value !== "string" || !value) return;
    if (await onTime(tripPlaceId, value)) {
      setEditingTimeId(null);
      setFocusRequest({ tripPlaceId, control: "time" });
    }
  }

  if (entries.length === 0) {
    return <p className="empty">이 날은 배치된 장소가 없습니다.</p>;
  }

  const dragged = drag ? entries[drag.fromIndex] : null;

  return (
    <>
      <p className={styles.hint}>항목을 길게 눌러 끌면 순서를 바꿀 수 있어요.</p>
      <ol ref={listRef} className={`timeline ${styles.list}`} aria-busy={pending}>
        {entries.map(({ item, tripPlace, place, leave_time }, index) => {
          const isOrigin = drag?.fromIndex === index;
          const dropBefore = drag !== null && drag.gap === index && !isOrigin && drag.gap !== drag.fromIndex + 1;
          const dropAfter =
            drag !== null && index === entries.length - 1 && drag.gap === entries.length && drag.fromIndex !== index;
          const editingTime = editingTimeId === tripPlace.id;
          return (
            <li
              key={item.id}
              {...itemProps(index)}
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
                      aria-expanded={editingTime}
                      aria-label={`${place.name} 방문 시각 ${item.arrive_time}, 수정`}
                      onClick={() => setEditingTimeId(editingTime ? null : tripPlace.id)}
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
              {editingTime && (
                <form className={styles.timeForm} onSubmit={(event) => submitTime(event, tripPlace.id)}>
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
                  <button type="button" className={styles.cancelButton} onClick={() => setEditingTimeId(null)}>
                    취소
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ol>
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>

      {drag && dragged && (
        <div
          className={styles.ghost}
          style={{ left: drag.ghost.left, top: drag.ghost.top, width: drag.ghost.width }}
          aria-hidden="true"
        >
          <span className={`marker${dragged.tripPlace.is_pinned ? " marker-pinned" : ""}`}>{dragged.item.seq}</span>
          <span className="stop-name">{dragged.place.name}</span>
        </div>
      )}
    </>
  );
}
