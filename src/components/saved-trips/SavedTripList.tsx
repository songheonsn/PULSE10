/**
 * S7 내 일정 (F-17).
 *
 * - 현재 사용자의 저장본을 최근 저장 순 카드로 보여준다(listSavedTrips).
 * - 카드에는 여행지·기간·날짜·인원·담은 장소 수·핀 수·최종 저장 시각을 넣는다.
 * - 저장본이 없으면 빈 목록 안내를 보여준다. '새 여행 만들기'는 S1로 간다.
 * - 저장 값이 깨져 읽지 못했으면 빈 목록 안내 대신 읽지 못했다고 알린다(저장이 사라진 것처럼 보이지 않게).
 * - 카드를 고르면 저장본을 새 편집 초안으로 만들어(loadSavedTrip) 초안 저장소에 쓰고 S3로 간다.
 *   S3는 초안 저장소의 일정을 읽어 보여준다(@/components/trip/CurrentTrip).
 *   초안 저장소에 쓰지 못하면 S3로 가지 않고(이전 초안이 열리지 않게) 원인을 알린 뒤 다시 고를 수 있게 한다.
 * - 브라우저가 저장소를 막고 있어 목록을 읽지 못하면 새로 고치라는 안내 대신 원인과 고치는 방법을 알린다.
 */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { savedTripOpened } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";
import { classifyStorageError, saveCurrentDraft, storageFailureMessage } from "@/lib/draft-store";
import { listSavedTrips, loadSavedTrip } from "@/lib/saved-trips/list-saved-trips";
import { NEW_TRIP_PATH, TRIP_REVIEW_PATH } from "@/lib/saved-trips/routes";
import { formatDateShort, formatTripLength } from "@/lib/trip";
import type { IsoTimestamp, SavedTripCard, Uuid } from "@/types";
import styles from "./SavedTrips.module.css";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** 저장 시각은 이 기기의 시각으로 "12.13 (일) 14:05" 형태로 보여준다. */
function formatSavedAt(savedAt: IsoTimestamp): string {
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return savedAt;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${WEEKDAY_KO[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; cards: SavedTripCard[]; unreadable: boolean };

export function SavedTripList() {
  const router = useRouter();
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [openError, setOpenError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<Uuid | null>(null);
  const opening = useRef(false);

  // 저장본은 브라우저 저장소에 있어 마운트 뒤에 읽는다.
  useEffect(() => {
    let cancelled = false;
    listSavedTrips()
      .then(({ cards, unreadable }) => !cancelled && setState({ status: "ready", cards, unreadable }))
      .catch((error: unknown) => {
        if (cancelled) return;
        const reason = classifyStorageError(error);
        setState({
          status: "error",
          message:
            reason === "unknown"
              ? "저장한 일정을 불러오지 못했어요. 페이지를 새로 고쳐 다시 시도해 주세요."
              : `저장한 일정을 불러오지 못했어요. ${storageFailureMessage(reason, "localStorage")}`,
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function openTrip({ trip_id: tripId, saved_at: savedAt }: SavedTripCard) {
    if (opening.current) return;
    opening.current = true;
    setOpeningId(tripId);
    setOpenError(null);
    const draft = await loadSavedTrip(tripId).catch(() => null);
    if (draft) {
      const written = saveCurrentDraft(draft);
      if (written.ok) {
        track("saved_trip_opened", savedTripOpened({ trip_id: tripId, saved_at: savedAt }));
        // 이동하는 동안에도 다른 카드를 막아 둔다.
        router.push(TRIP_REVIEW_PATH);
        return;
      }
      setOpenError(`저장한 일정을 열지 못했어요. ${written.message}`);
    } else {
      setOpenError("저장한 일정을 열지 못했어요. 다시 시도해 주세요.");
    }
    opening.current = false;
    setOpeningId(null);
  }

  return (
    <main className="page">
      <header>
        <p className="step-label">S7 · 내 일정</p>
        <h1 className="page-title">내 일정</h1>
      </header>

      {state.status === "loading" && <p className="muted">저장한 일정을 불러오는 중…</p>}

      {state.status === "error" && (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      )}

      {state.status === "ready" && state.unreadable && (
        <p className={styles.error} role="alert">
          저장한 일정을 읽지 못했어요. 다시 저장하면 새로 시작합니다.
        </p>
      )}

      {state.status === "ready" && !state.unreadable && state.cards.length === 0 && (
        <div className={styles.empty}>
          <p>아직 저장한 여행이 없어요.</p>
          <p className="muted">새 여행을 만들고 일정을 저장하면 여기에 모여요.</p>
        </div>
      )}

      {state.status === "ready" && state.cards.length > 0 && (
        <ul className={styles.list} aria-label="저장한 여행 (최근 저장 순)">
          {state.cards.map((card) => (
            <li key={card.trip_id}>
              <button
                type="button"
                className={styles.card}
                disabled={openingId !== null}
                aria-busy={openingId === card.trip_id}
                onClick={() => openTrip(card)}
              >
                <span className={styles.cardHead}>
                  <span className={styles.city}>{card.city_name}</span>
                  <span className={styles.length}>{formatTripLength(card.day_count)}</span>
                </span>
                <span className={styles.dates}>
                  {formatDateShort(card.start_date)} – {formatDateShort(card.end_date)}
                </span>
                <span className={styles.stats}>
                  <span>{card.party_size}명</span>
                  <span>장소 {card.place_count}곳</span>
                  <span>핀 {card.pin_count}곳</span>
                </span>
                <span className={styles.savedAt}>
                  <time dateTime={card.saved_at}>{formatSavedAt(card.saved_at)}</time> 저장
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {openError && (
        <p className={styles.error} role="alert">
          {openError}
        </p>
      )}

      <Link href={NEW_TRIP_PATH} className="primary-button">
        새 여행 만들기
      </Link>
    </main>
  );
}
