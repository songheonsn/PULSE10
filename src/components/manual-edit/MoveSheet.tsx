/**
 * S5 '옮기기' 선택 창 (F-12). 끌기 없이 장소를 다른 날(또는 같은 날 다른 자리)로 옮긴다.
 *
 * 아래에서 올라오는 모달(<dialog>)로, 날짜를 먼저 고르고 넣을 위치("맨 앞", "○○ 다음", "맨 끝")를 고른다.
 * 고른 위치는 옮긴 뒤 그날 목록에서 1부터 시작하는 순서(toSeq)로 onPick에 넘긴다. 계산은 부르는 쪽이 한다.
 * Esc·바깥 누르기·닫기 버튼으로 닫으면 아무것도 바꾸지 않는다.
 */
"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { DaySchedule, TimelineEntry } from "@/lib/trip";
import { formatDateShort } from "@/lib/trip";
import styles from "./ManualEdit.module.css";

interface MoveSheetProps {
  entry: TimelineEntry;
  /** 지금 장소가 있는 날 */
  fromDayNo: number;
  days: DaySchedule[];
  onPick: (toDayNo: number, toSeq: number) => void;
  onClose: () => void;
}

interface PositionOption {
  label: string;
  seq: number;
}

/** 옮길 장소를 뺀 그날 목록 기준으로 넣을 수 있는 자리 */
function positionOptions(day: DaySchedule, movingId: string): PositionOption[] {
  const others = day.entries.filter((e) => e.tripPlace.id !== movingId);
  if (others.length === 0) return [{ label: "이 날에 넣기", seq: 1 }];
  const last = others[others.length - 1];
  return [
    { label: `맨 앞 (${others[0].place.name} 앞)`, seq: 1 },
    ...others.slice(0, -1).map((e, index) => ({ label: `${e.place.name} 다음`, seq: index + 2 })),
    { label: `맨 끝 (${last.place.name} 다음)`, seq: others.length + 1 },
  ];
}

export function MoveSheet({ entry, fromDayNo, days, onPick, onClose }: MoveSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [dayNo, setDayNo] = useState<number | null>(null);
  const movingId = entry.tripPlace.id;
  const currentSeq = entry.item.seq;
  const name = entry.place.name;

  useEffect(() => {
    const dialog = dialogRef.current;
    // 닫을 때 정리는 하지 않는다: 요소가 빠지면 모달도 끝난다. (close()는 close 이벤트를 늦게 보내
    // 개발 모드의 effect 두 번 실행에서 막 연 창을 닫아 버린다)
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // 단계가 바뀌면 첫 선택지로 포커스를 옮긴다.
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLButtonElement>("[data-option]:not(:disabled)")?.focus();
  }, [dayNo]);

  const day = dayNo === null ? null : days.find((d) => d.day_no === dayNo) ?? null;

  function pick(seq: number) {
    if (dayNo === null) return;
    onPick(dayNo, seq);
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby={titleId}
      onClose={onClose}
      // 바깥(배경)을 누르면 닫는다.
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close();
      }}
    >
      <div className={styles.sheetHeader}>
        {day && (
          <button type="button" className={styles.sheetBack} onClick={() => setDayNo(null)}>
            ← 날짜
          </button>
        )}
        <h2 id={titleId} className={styles.sheetTitle}>
          {day ? `${day.day_no}일차 어디에 넣을까요?` : `${name}을(를) 어느 날로 옮길까요?`}
        </h2>
        <button type="button" className={styles.sheetClose} onClick={() => dialogRef.current?.close()}>
          닫기
        </button>
      </div>

      {day === null ? (
        <ul className={styles.sheetOptions}>
          {days.map((d) => {
            const count = d.entries.filter((e) => e.tripPlace.id !== movingId).length;
            return (
              <li key={d.day_no}>
                <button
                  type="button"
                  className={styles.sheetOption}
                  data-option
                  onClick={() => setDayNo(d.day_no)}
                >
                  <span className={styles.sheetOptionMain}>
                    {d.day_no}일차 · {formatDateShort(d.date)}
                  </span>
                  <span className={styles.sheetOptionSub}>
                    {d.day_no === fromDayNo ? "지금 날짜 · " : ""}
                    {count === 0 ? "장소 없음" : `${count}곳`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className={styles.sheetOptions}>
          {positionOptions(day, movingId).map((option) => {
            const isCurrent = day.day_no === fromDayNo && option.seq === currentSeq;
            return (
              <li key={option.seq}>
                <button
                  type="button"
                  className={styles.sheetOption}
                  data-option
                  disabled={isCurrent}
                  onClick={() => pick(option.seq)}
                >
                  <span className={styles.sheetOptionMain}>{option.label}</span>
                  {isCurrent && <span className={styles.sheetOptionSub}>지금 자리</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </dialog>
  );
}
