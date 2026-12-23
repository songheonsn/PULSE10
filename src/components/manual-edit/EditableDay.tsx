/**
 * S5 하루 타임라인 편집 (F-12). 표시는 S3 타임라인(DayTimeline)과 같은 규칙을 따른다.
 *
 * - 장소 카드 어디든(방문 시각 버튼·입력칸 제외) 길게 눌러 끌어 같은 날 안에서 순서를 바꾼다.
 *   손잡이(⠿)는 끌 수 있다는 표시다. 끄는 동안 원래 자리를 표시한다.
 * - 다른 날로: 끌어서 날짜 탭에 놓으면 그날 끝으로, 화면 좌우 넘기기 영역에 머물면 앞·뒤 날이 한 번 열려 그 안에 놓는다.
 * - 날짜 탭과 일정 목록 밖·넘기기 영역에서 놓거나 Esc로 취소하면 순서·시각을 그대로 두고 끌기를 시작한 날로 돌아간다.
 * - 방문 시각 버튼으로 도착 시각을 직접 정한다.
 * 수정은 onMove·onTime으로 부모에 넘기고, 부모가 applyManualEdit 결과로 초안과 보이는 날을 바꾼다.
 * 끄는 중 보이는 날이 바뀌어도 끌기가 이어지도록, 부모는 이 컴포넌트를 날짜마다 새로 만들지 않는다.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DayTabItem } from "@/components/trip/DayTabs";
import { getDayWindow } from "@/lib/day-hours";
import type { DaySchedule, TimelineEntry } from "@/lib/trip";
import { TRAVEL_MODE_LABEL } from "@/lib/trip";
import { DOMESTIC_TRANSIT_NOTICE, hasDomesticTransitLeg } from "@/lib/routing/transit-notice";
import type { LocalTime, Trip, Uuid } from "@/types";
import { useReorderDrag, type DragState, type EdgeDirection } from "./use-reorder-drag";
import styles from "./ManualEdit.module.css";

interface EditableDayProps {
  trip: Trip;
  day: DaySchedule;
  /** 여행 전체 날짜 (그쪽에 앞·뒤 날이 있을 때만 넘기기 영역으로 쓴다) */
  days: DayTabItem[];
  /** 계산 중이면 모든 편집을 막는다. */
  pending: boolean;
  /** toSeq는 옮긴 뒤 그날 목록에서 1부터 시작하는 위치, null이면 그날 끝. 성공하면 true */
  onMove: (tripPlaceId: Uuid, toDayNo: number, toSeq: number | null) => Promise<boolean>;
  onTime: (tripPlaceId: Uuid, arriveTime: LocalTime) => Promise<boolean>;
  /** 포인터 아래 날짜 탭의 day_no */
  findDayTarget: (x: number, y: number) => number | null;
  /** 포인터가 일정 목록 영역 안인지 (밖에서 놓으면 취소) */
  isInsideList: (x: number, y: number) => boolean;
  /** 앞·뒤 날로 넘기는 영역의 경계: 이 left보다 왼쪽, right보다 오른쪽 (viewport 기준) */
  getEdgeBounds: () => EdgeBounds;
  /** 끄는 중 가장자리에 머물렀을 때 앞·뒤 날 열기 */
  onEdge: (direction: EdgeDirection) => void;
  /** 끌기를 취소했을 때 시작한 날 다시 보여주기 */
  onShowDay: (dayNo: number) => void;
  /** 날짜 탭 줄 요소 (끄는 중 가로 자동 스크롤) */
  getTabList: () => HTMLElement | null;
  /** 끄는 중 날짜 탭 위에 있으면 그 day_no (탭 강조용) */
  onDropDayChange: (dayNo: number | null) => void;
}

export interface EdgeBounds {
  left: number;
  right: number;
}

export function EditableDay(props: EditableDayProps) {
  const { trip, day, days, pending, onMove, onTime, findDayTarget, isInsideList, getEdgeBounds, onEdge, onDropDayChange } =
    props;
  const { onShowDay, getTabList } = props;
  const [editingTimeId, setEditingTimeId] = useState<Uuid | null>(null);
  const [focusTimeId, setFocusTimeId] = useState<Uuid | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { entries } = day;

  // 다른 날을 열면 열려 있던 시각 입력을 닫는다.
  useEffect(() => setEditingTimeId(null), [day.day_no]);

  const { drag, itemProps } = useReorderDrag<TimelineEntry>({
    dayNo: day.day_no,
    count: entries.length,
    disabled: pending || editingTimeId !== null,
    findDayTarget,
    isInsideList,
    getTabList,
    // 그쪽에 앞·뒤 날이 없으면 넘기기 영역이 아니다(목록에 그대로 놓을 수 있다).
    findEdge: (x) => {
      const bounds = getEdgeBounds();
      if (x < bounds.left && days.some((d) => d.day_no === day.day_no - 1)) return "prev";
      if (x > bounds.right && days.some((d) => d.day_no === day.day_no + 1)) return "next";
      return null;
    },
    onEdge,
    onCancel: (source) => onShowDay(source.dayNo),
    onDrop: (source, target) => {
      const id = source.payload.tripPlace.id;
      // 취소(넘기기 영역·목록 밖)이거나 시작한 날의 탭이면 바꾸지 않고 시작한 날로 돌아간다.
      if (target.kind === "none" || target.kind === "edge" || (target.kind === "day" && target.dayNo === source.dayNo)) {
        onShowDay(source.dayNo);
        return;
      }
      if (target.kind === "day") {
        void onMove(id, target.dayNo, null);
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

  // 시각을 바꾸면 항목이 다시 그려지므로, 누른 시각 버튼으로 포커스를 되돌린다.
  useEffect(() => {
    if (!focusTimeId || pending) return;
    listRef.current
      ?.querySelector<HTMLButtonElement>(`[data-trip-place-id="${focusTimeId}"] [data-control="time"]`)
      ?.focus();
    setFocusTimeId(null);
  }, [focusTimeId, pending, entries]);

  async function submitTime(event: FormEvent<HTMLFormElement>, tripPlaceId: Uuid) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("arrive_time");
    if (typeof value !== "string" || !value) return;
    if (await onTime(tripPlaceId, value)) {
      setEditingTimeId(null);
      setFocusTimeId(tripPlaceId);
    }
  }

  const listGap = drag?.target.kind === "list" ? drag.target.gap : null;
  /** 원래 자리가 이 목록에 있고 놓을 틈이 원래 자리 바로 앞뒤면 제자리 */
  const originIndex = drag && drag.source.dayNo === day.day_no ? drag.source.index : null;
  const isNoopGap = (gap: number) => originIndex !== null && (gap === originIndex || gap === originIndex + 1);

  return (
    <>
      <p className={styles.hint}>
        <span className={styles.hintHandle} aria-hidden="true">
          ⠿
        </span>{" "}
        장소를 길게 눌러 끌면 순서를 바꿀 수 있어요. 날짜 탭에 놓거나 화면 좌우 끝으로 끌어 잠시 머물면 다른 날로
        옮겨요. 그 밖에 놓으면 취소돼요.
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
            const editingTime = editingTimeId === tripPlace.id;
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
                  <span className={styles.handle} aria-hidden="true" title="길게 눌러 끌기">
                    ⠿
                  </span>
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
                </div>
                {editingTime && (
                  <form className={styles.panel} onSubmit={(event) => submitTime(event, tripPlace.id)}>
                    <label>
                      도착 시각
                      <input
                        type="time"
                        name="arrive_time"
                        className="text-input"
                        defaultValue={item.arrive_time}
                        min={getDayWindow(trip, day.day_no).start}
                        max={getDayWindow(trip, day.day_no).end}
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
      )}
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>
      {hasDomesticTransitLeg(day) && <p className="day-note">{DOMESTIC_TRANSIT_NOTICE}</p>}

      {drag && <DragOverlay drag={drag} dayNo={day.day_no} bounds={getEdgeBounds()} />}
    </>
  );
}

interface DragOverlayProps {
  drag: DragState<TimelineEntry>;
  /** 지금 보이는 날 */
  dayNo: number;
  bounds: EdgeBounds;
}

/** 사본에 붙는 안내. 놓으면 어떻게 되는지 하나만 보여준다. 넘기기 영역에서는 넘기기 안내만 보이므로 없다. */
function ghostLabel({ source, target }: DragState<TimelineEntry>): { text: string; cancel: boolean } | null {
  if (target.kind === "none") return { text: "놓으면 취소", cancel: true };
  if (target.kind === "day") {
    return target.dayNo === source.dayNo
      ? { text: "놓으면 취소", cancel: true }
      : { text: `${target.dayNo}일차 끝으로`, cancel: false };
  }
  return null;
}

/** 떠 있는 사본과, 넘기기 영역에 있을 때 그쪽 앞·뒤 날 안내 */
function DragOverlay({ drag, dayNo, bounds }: DragOverlayProps) {
  const { tripPlace, place, item } = drag.source.payload;
  const { target } = drag;
  const edge = target.kind === "edge" ? target : null;
  const label = ghostLabel(drag);
  // 머물러 한 날 넘긴 뒤에는 지금 연 날을, 넘기기 전에는 넘어갈 날을 보여준다.
  const edgeText = edge
    ? edge.flipped
      ? `${dayNo}일차 열림`
      : edge.direction === "prev"
        ? `◀ ${dayNo - 1}일차`
        : `${dayNo + 1}일차 ▶`
    : null;
  return (
    <div aria-hidden="true">
      {edge && (
        <div
          className={`${styles.edge} ${edge.direction === "next" ? styles.edgeNext : ""}`}
          style={edge.direction === "prev" ? { left: 0, width: bounds.left } : { left: bounds.right, right: 0 }}
        >
          <span className={styles.edgeTag}>{edgeText}</span>
        </div>
      )}
      <div className={styles.ghost} style={{ left: drag.ghost.left, top: drag.ghost.top, width: drag.ghost.width }}>
        <span className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`}>{item.seq}</span>
        <span className="stop-name">{place.name}</span>
        {label && <span className={label.cancel ? styles.ghostCancel : styles.ghostHint}>{label.text}</span>}
      </div>
    </div>
  );
}
