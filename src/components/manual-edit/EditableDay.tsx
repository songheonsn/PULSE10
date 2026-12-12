/**
 * S5 하루 타임라인 편집 (F-12). 표시는 S3 타임라인(DayTimeline)과 같은 규칙을 따른다.
 *
 * - 항목의 드래그 손잡이를 길게 눌러 끌어 같은 날 안에서 순서를 바꾼다. 끄는 동안 원래 자리를 표시한다.
 * - 다른 날로 옮기는 기본 방법은 항목의 '옮기기' 버튼이다. 선택 창(MoveSheet)에서 날짜와 넣을 위치를 고른다.
 * - 끌어서도 옮길 수 있다: 날짜 탭에 바로 놓으면 그날 끝으로, 탭 위에 잠시 머물면 그 날이 열려 원하는 자리에 놓는다.
 * - 날짜 탭과 일정 목록 밖에서 놓거나 Esc로 취소하면 순서·시각을 그대로 두고 끌기를 시작한 날로 돌아간다.
 * - 방문 시각 버튼으로 도착 시각을 직접 정한다.
 * 수정은 onMove·onTime으로 부모에 넘기고, 부모가 applyManualEdit 결과로 초안과 보이는 날을 바꾼다.
 * 끄는 중 보이는 날이 바뀌어도 끌기가 이어지도록, 부모는 이 컴포넌트를 날짜마다 새로 만들지 않는다.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DaySchedule, TimelineEntry } from "@/lib/trip";
import { TRAVEL_MODE_LABEL } from "@/lib/trip";
import type { LocalTime, Trip, Uuid } from "@/types";
import { MoveSheet } from "./MoveSheet";
import { useReorderDrag, type DragState } from "./use-reorder-drag";
import styles from "./ManualEdit.module.css";

interface EditableDayProps {
  trip: Trip;
  day: DaySchedule;
  /** 여행 전체 날짜별 일정 ('옮기기' 선택 창에 쓴다) */
  days: DaySchedule[];
  /** 계산 중이면 모든 편집을 막는다. */
  pending: boolean;
  /** toSeq는 옮긴 뒤 그날 목록에서 1부터 시작하는 위치, null이면 그날 끝. 성공하면 true */
  onMove: (tripPlaceId: Uuid, toDayNo: number, toSeq: number | null) => Promise<boolean>;
  onTime: (tripPlaceId: Uuid, arriveTime: LocalTime) => Promise<boolean>;
  /** 포인터 아래 날짜 탭의 day_no */
  findDayTarget: (x: number, y: number) => number | null;
  /** 포인터가 일정 목록 영역 안인지 (밖에서 놓으면 취소) */
  isInsideList: (x: number, y: number) => boolean;
  /** 날짜 탭 줄 요소 (끄는 중 자동 스크롤 기준) */
  getTabList: () => HTMLElement | null;
  /** 보이는 날 바꾸기: 끄는 중 탭 위에 머물렀을 때, 취소해서 시작한 날로 돌아갈 때 */
  onShowDay: (dayNo: number) => void;
  /** 끄는 중 날짜 탭 위에 있으면 그 day_no와 여는 중인지 (탭 강조용) */
  onDropDayChange: (dropDayNo: number | null, openingDayNo: number | null) => void;
  /** 방금 다른 날로 옮겨져 잠시 강조할 장소 */
  highlightId: Uuid | null;
}

export function EditableDay(props: EditableDayProps) {
  const { trip, day, days, pending, onMove, onTime, findDayTarget, isInsideList, getTabList, onShowDay, onDropDayChange } =
    props;
  const { highlightId } = props;
  const [editingTimeId, setEditingTimeId] = useState<Uuid | null>(null);
  /** 옮기기 선택 창을 연 장소 */
  const [movingId, setMovingId] = useState<Uuid | null>(null);
  /** 수정 뒤 포커스를 되돌릴 버튼 */
  const [focusAfter, setFocusAfter] = useState<{ id: Uuid; control: "time" | "move" } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { entries } = day;

  // 다른 날을 열면 열려 있던 시각 입력을 닫는다.
  useEffect(() => setEditingTimeId(null), [day.day_no]);

  const { drag, itemRef, handleProps } = useReorderDrag<TimelineEntry>({
    dayNo: day.day_no,
    count: entries.length,
    disabled: pending || editingTimeId !== null || movingId !== null,
    findDayTarget,
    isInsideList,
    getTabList,
    onOpenDay: onShowDay,
    onCancel: (source) => onShowDay(source.dayNo),
    onDrop: (source, target) => {
      const id = source.payload.tripPlace.id;
      // 취소·제자리면 끌기를 시작한 날로 돌아간다.
      if (target.kind === "none" || (target.kind === "day" && target.dayNo === source.dayNo)) {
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
  const openingDayNo = drag?.openingDayNo ?? null;
  useEffect(() => onDropDayChange(dropDayNo, openingDayNo), [dropDayNo, openingDayNo, onDropDayChange]);

  // 수정하면 항목이 다시 그려지므로(다른 날로 옮기면 그 날에서) 누른 버튼으로 포커스를 되돌린다.
  useEffect(() => {
    if (!focusAfter || pending) return;
    listRef.current
      ?.querySelector<HTMLButtonElement>(`[data-trip-place-id="${focusAfter.id}"] [data-control="${focusAfter.control}"]`)
      ?.focus();
    setFocusAfter(null);
  }, [focusAfter, pending, entries]);

  // 방금 다른 날로 옮긴 장소가 화면 밖이면 보이게 한다.
  useEffect(() => {
    if (!highlightId) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current
      ?.querySelector(`[data-trip-place-id="${highlightId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [highlightId]);

  const movingEntry = movingId ? entries.find((e) => e.tripPlace.id === movingId) : undefined;

  async function pickMove(tripPlaceId: Uuid, toDayNo: number, toSeq: number) {
    if (await onMove(tripPlaceId, toDayNo, toSeq)) setFocusAfter({ id: tripPlaceId, control: "move" });
  }

  async function submitTime(event: FormEvent<HTMLFormElement>, tripPlaceId: Uuid) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("arrive_time");
    if (typeof value !== "string" || !value) return;
    if (await onTime(tripPlaceId, value)) {
      setEditingTimeId(null);
      setFocusAfter({ id: tripPlaceId, control: "time" });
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
        손잡이를 길게 눌러 끌면 순서를 바꿀 수 있어요. 다른 날로 옮길 때는 ‘옮기기’를 누르세요. 끄는 중 날짜 탭 위에
        잠시 머물면 그 날이 열려요.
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
                ref={itemRef(index)}
                data-trip-place-id={tripPlace.id}
                className={[
                  "timeline-item",
                  styles.item,
                  isOrigin ? styles.origin : "",
                  dropBefore ? styles.dropBefore : "",
                  dropAfter ? styles.dropAfter : "",
                  highlightId === tripPlace.id ? styles.highlight : "",
                ].join(" ")}
              >
                {item.travel_mode && item.travel_minutes !== null && (
                  <p className="leg">
                    {TRAVEL_MODE_LABEL[item.travel_mode]} {item.travel_minutes}분
                  </p>
                )}
                <div className={`stop ${styles.stop}`}>
                  <span
                    {...handleProps(index, entry)}
                    className={styles.handle}
                    role="img"
                    aria-label={`${place.name} 드래그 손잡이: 길게 눌러 끌기`}
                    title="길게 눌러 끌기"
                  >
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
                  <button
                    type="button"
                    className={styles.moveButton}
                    data-control="move"
                    disabled={pending}
                    aria-haspopup="dialog"
                    aria-label={`${place.name} 옮기기`}
                    onClick={() => {
                      setEditingTimeId(null);
                      setMovingId(tripPlace.id);
                    }}
                  >
                    옮기기
                  </button>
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
      )}
      <p className="day-total">총 이동 {day.total_travel_minutes}분</p>

      {drag && <DragGhost drag={drag} dayNo={day.day_no} />}
      {movingEntry && (
        <MoveSheet
          key={movingEntry.tripPlace.id}
          entry={movingEntry}
          fromDayNo={day.day_no}
          days={days}
          onPick={(toDayNo, toSeq) => void pickMove(movingEntry.tripPlace.id, toDayNo, toSeq)}
          onClose={() => setMovingId(null)}
        />
      )}
    </>
  );
}

interface DragGhostProps {
  drag: DragState<TimelineEntry>;
  /** 지금 보이는 날 */
  dayNo: number;
}

/** 놓으면 어떻게 되는지 한 가지만 알려 주는 안내 */
function ghostLabel({ source, target, openingDayNo }: DragState<TimelineEntry>, dayNo: number) {
  if (target.kind === "none") return { text: "놓으면 취소", cancel: true };
  if (target.kind === "day") {
    if (target.dayNo === source.dayNo) return { text: "놓으면 취소", cancel: true };
    if (openingDayNo === target.dayNo && target.dayNo !== dayNo) return { text: `${target.dayNo}일차 여는 중…`, cancel: false };
    return { text: `${target.dayNo}일차 끝으로`, cancel: false };
  }
  if (target.dayNo !== source.dayNo) return { text: `${target.dayNo}일차 ${target.gap + 1}번째로`, cancel: false };
  return null;
}

/** 손가락을 따라오는 사본 */
function DragGhost({ drag, dayNo }: DragGhostProps) {
  const { tripPlace, place, item } = drag.source.payload;
  const label = ghostLabel(drag, dayNo);
  return (
    <div aria-hidden="true" className={styles.ghost} style={{ left: drag.ghost.left, top: drag.ghost.top, width: drag.ghost.width }}>
      <span className={`marker${tripPlace.is_pinned ? " marker-pinned" : ""}`}>{item.seq}</span>
      <span className="stop-name">{place.name}</span>
      {label && <span className={label.cancel ? styles.ghostCancel : styles.ghostHint}>{label.text}</span>}
    </div>
  );
}
