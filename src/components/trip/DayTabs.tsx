/**
 * 날짜 탭 (S3·S5·S6 공통). 표시 규칙은 docs/design.md "날짜 탭"을 따른다.
 * 선택 상태는 부모가 가진다. 같은 selectedDayNo로 타임라인·지도를 함께 바꾼다.
 * 패널은 선택한 날짜 하나만 그리므로 aria-controls는 선택된 탭에만 붙인다.
 */
"use client";

import { useRef } from "react";
import type { KeyboardEvent, Ref } from "react";
import type { LocalDate } from "@/types";
import { formatDateShort } from "@/lib/trip";

export interface DayTabItem {
  day_no: number;
  date: LocalDate;
}

interface DayTabsProps {
  days: DayTabItem[];
  selectedDayNo: number;
  onSelect: (dayNo: number) => void;
  /** 탭 패널 id 접두사. 패널 id는 `${idPrefix}-panel-${day_no}` */
  idPrefix: string;
  label?: string;
  /** S5에서 항목을 끌어 이 날짜 탭 위에 있을 때 강조한다. 없으면 표시하지 않는다. */
  dropTargetDayNo?: number | null;
  /** S5에서 끄는 중 이 날짜 탭 위에 머물러 여는 중일 때 표시한다. */
  openingDayNo?: number | null;
  /** S5에서만: 탭 줄을 화면 위에 고정한다(끄는 동안 탭이 늘 보이게). S3·S6는 쓰지 않는다. */
  sticky?: boolean;
  /** 탭 줄(tablist) 요소. S5가 끄는 중 자동 스크롤에 쓴다. */
  tabListRef?: Ref<HTMLDivElement>;
}

export function dayTabId(idPrefix: string, dayNo: number) {
  return `${idPrefix}-tab-${dayNo}`;
}

export function dayPanelId(idPrefix: string, dayNo: number) {
  return `${idPrefix}-panel-${dayNo}`;
}

export function DayTabs({
  days,
  selectedDayNo,
  onSelect,
  idPrefix,
  label = "날짜 선택",
  dropTargetDayNo = null,
  openingDayNo = null,
  sticky = false,
  tabListRef,
}: DayTabsProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 좌우 화살표·Home·End로 탭 이동 (WAI-ARIA tabs 패턴)
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = days.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    onSelect(days[next].day_no);
    tabRefs.current[next]?.focus();
  }

  return (
    <div ref={tabListRef} className={sticky ? "day-tabs day-tabs-sticky" : "day-tabs"} role="tablist" aria-label={label}>
      {days.map((day, index) => {
        const selected = day.day_no === selectedDayNo;
        return (
          <button
            key={day.day_no}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={dayTabId(idPrefix, day.day_no)}
            aria-selected={selected}
            aria-controls={selected ? dayPanelId(idPrefix, day.day_no) : undefined}
            tabIndex={selected ? 0 : -1}
            className="day-tab"
            data-drop-target={day.day_no === dropTargetDayNo || undefined}
            data-opening={day.day_no === openingDayNo || undefined}
            onClick={() => onSelect(day.day_no)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="day-tab-no">{day.day_no}일차</span>
            <span className="day-tab-date">{formatDateShort(day.date)}</span>
          </button>
        );
      })}
    </div>
  );
}
