"use client";

/**
 * S1 여행 정보 입력 (F-01).
 * 여행지 검색·선택, 시작일·종료일, 인원 증감을 받고, 입력이 유효할 때만 초안을 만들어 S2로 넘어간다.
 * 여행지는 국내 지명(카카오)과 해외 도시(Google)를 입력하는 동안 검색하고, 목록에서 고른 것만 쓴다.
 * 고른 여행지의 좌표로 S2·S4 장소 검색 제공자가 정해진다(국내 카카오, 해외 Google).
 * 브라우저 저장소가 막혀 있거나 공간이 부족해 사용자 ID·초안을 기록하지 못하면 S2로 넘어가지 않고,
 * 입력을 그대로 둔 채 원인과 고치는 방법을 보여준다. 버튼은 다시 누를 수 있게 둔다.
 *
 * '다음: 장소 정하기'는 빈 칸이 있어도 누를 수 있다. 누르면 빠지거나 맞지 않는 칸 아래에 이유를 보여 주고 첫 칸으로 초점을 옮긴다.
 * 선택 입력인 관광 시간은 접어 두고, 다시 입력에서 넣어 둔 값이 있거나 그 칸에 오류가 있으면 펼친다.
 *
 * 다시 입력(baseDraft가 있음, S2 '← 여행 정보 다시 입력'): 지금 초안의 여행지·기간·인원을 채운다.
 * - 같은 여행지에서 기간·관광 시간·인원만 바꾸면 여행 ID·담은 목록과 순서·핀을 그대로 둔다.
 *   기간이나 관광 시간이 바뀌면 이전 동선과 장소 수 판단만 초안에서 비운다(planTripInfoChange). 내 일정의 저장본은 그대로다.
 * - 여행지를 바꿔 담은 장소가 비워지면 먼저 확인 창으로 설명한다. 취소하면 초안을 바꾸지 않는다.
 */
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useDebouncedSearch } from "@/components/places/use-debounced-search";
import { createCitySearchSession, resolveCity, searchCities, type CitySearchItem } from "@/lib/cities";
import { tripInfoSubmitted } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";
import { createLatestRequest } from "@/lib/latest-request";
import { readDeviceUserId, saveCurrentDraft } from "@/lib/draft-store";
import { formatTripLength, getDayCount } from "@/lib/trip";
import {
  createTripDraft,
  planTripInfoChange,
  scheduleInputChanged,
  validateTripInput,
  type TripInfoChange,
  type TripInputErrors,
} from "@/lib/trip-draft";
import type { CitySelection, TripDraft, TripInput } from "@/types";

type Field = keyof TripInputErrors;

const FIELD_LABEL: Record<Field, string> = {
  city: "여행지",
  start_date: "시작일",
  end_date: "종료일",
  party_size: "인원",
  first_day_start_time: "첫날 시작 시간",
  last_day_end_time: "마지막 날 종료 시간",
};

/** 여행지를 바꿔 담은 장소를 비우기 전에 확인받는 변경 */
type PendingCityChange = Extract<TripInfoChange, { kind: "new-trip" }>;

export default function TripSetupForm({ baseDraft }: { baseDraft: TripDraft | null }) {
  const router = useRouter();
  const ids = useId();
  const base = baseDraft?.trip ?? null;

  const [cityQuery, setCityQuery] = useState(base?.city_name ?? "");
  const [city, setCity] = useState<CitySelection | null>(
    base ? { name: base.city_name, lat: base.city_lat, lng: base.city_lng } : null,
  );
  /** 고른 여행지의 구분용 설명 (예: 프랑스, 대한민국 강원특별자치도 강릉시) */
  const [cityDescription, setCityDescription] = useState("");
  /** Google 결과를 고른 뒤 좌표를 받는 중이거나 실패한 상태 */
  const [resolving, setResolving] = useState<{ id: string } | { error: string } | null>(null);
  // Google 자동완성 세션: 여행지 하나를 고를 때까지 같은 토큰을 쓴다.
  const sessionToken = useRef<string | null>(null);
  const getSession = () => (sessionToken.current ??= createCitySearchSession());
  // 좌표 조회 요청 번호. 검색어를 바꾸거나 다른 여행지를 고르면 바뀌어, 늦게 온 이전 응답을 버린다.
  const [citySelection] = useState(createLatestRequest);
  const [startDate, setStartDate] = useState(base?.start_date ?? "");
  const [endDate, setEndDate] = useState(base?.end_date ?? "");
  const [firstDayStart, setFirstDayStart] = useState(base?.first_day_start_time ?? "");
  const [lastDayEnd, setLastDayEnd] = useState(base?.last_day_end_time ?? "");
  /** 관광 시간(선택)을 펼쳤는지 */
  const [hoursOpen, setHoursOpen] = useState(Boolean(base?.first_day_start_time || base?.last_day_end_time));
  // 빈 칸·0 입력도 그대로 받아 오류를 보여주기 위해 문자열로 둔다.
  const [partyText, setPartyText] = useState(base ? String(base.party_size) : "2");
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  /** 브라우저 저장소에 기록하지 못한 이유. 다시 누르면 지운다. */
  const [storageError, setStorageError] = useState<string | null>(null);
  /** 여행지를 바꿔 담은 장소를 비우기 전 확인 창에 보여 줄 변경 */
  const [pendingCityChange, setPendingCityChange] = useState<PendingCityChange | null>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  // 확인 창은 내용을 그린 뒤에 연다(빈 창이 잠깐 보이거나, 열리는 순간 제목·본문을 읽지 못하는 일이 없게).
  useEffect(() => {
    const dialog = confirmRef.current;
    if (pendingCityChange && dialog && !dialog.open) dialog.showModal();
  }, [pendingCityChange]);

  const partySize = partyText.trim() === "" ? Number.NaN : Number(partyText);
  const input: TripInput = {
    city,
    start_date: startDate,
    end_date: endDate,
    party_size: partySize,
    first_day_start_time: firstDayStart,
    last_day_end_time: lastDayEnd,
  };
  const errors = validateTripInput(input);
  const invalidFields = (Object.keys(FIELD_LABEL) as Field[]).filter((f) => errors[f]);
  const isValid = invalidFields.length === 0;

  const citySearch = useDebouncedSearch(cityQuery, (q) => searchCities(q, getSession()), { enabled: city === null });
  const cityResults = citySearch.state.status === "done" ? citySearch.state.result : [];
  const isResolving = resolving !== null && "id" in resolving;
  const touch = (field: Field) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const shownError = (field: Field) => (touched[field] ? errors[field] : undefined);

  async function selectCity(item: CitySearchItem) {
    if (isResolving) return;
    const ticket = citySelection.begin();
    setResolving({ id: item.id });
    try {
      const next = await resolveCity(item, getSession());
      // 기다리는 동안 검색어를 바꾸거나 다른 여행지를 골랐으면 이 응답은 버린다.
      if (!citySelection.isCurrent(ticket)) return;
      setCity(next);
      setCityQuery(next.name);
      setCityDescription(item.description);
      setResolving(null);
      sessionToken.current = null; // 고른 뒤에는 새 세션
      touch("city");
    } catch (error) {
      if (!citySelection.isCurrent(ticket)) return;
      setResolving({ error: error instanceof Error ? error.message : "여행지를 불러오지 못했습니다. 다시 골라 주세요." });
    }
  }

  function changeParty(delta: number) {
    const base = Number.isInteger(partySize) ? partySize : 1;
    setPartyText(String(Math.max(1, base + delta)));
    touch("party_size");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    // 오류 표시와 펼친 관광 시간을 먼저 그려야 그 칸으로 초점을 옮길 수 있다.
    flushSync(() => {
      setTouched({
        city: true,
        start_date: true,
        end_date: true,
        party_size: true,
        first_day_start_time: true,
        last_day_end_time: true,
      });
      setStorageError(null);
      if (errors.first_day_start_time || errors.last_day_end_time) setHoursOpen(true);
    });
    if (!isValid) {
      form.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
      return;
    }

    const user = readDeviceUserId();
    if (!user.ok) {
      setStorageError(`여행을 시작하지 못했어요. ${user.message} 입력한 내용은 그대로 두었어요.`);
      return;
    }

    if (!baseDraft) {
      const result = createTripDraft(input, { userId: user.id });
      if (result.ok) moveOn(result.draft);
      return;
    }

    const change = planTripInfoChange(baseDraft, input, { userId: user.id });
    if (change.kind === "invalid") return;
    if (change.kind === "new-trip" && change.clearedPlaces > 0) {
      // 담은 장소를 비우기 전에 설명한다. 취소하면 초안을 그대로 둔다.
      setPendingCityChange(change);
      return;
    }
    moveOn(change.draft);
  }

  /** 초안을 기록하고 S2로 간다. 기록하지 못하면 S2에 이전 초안이 보이거나 빈 화면이 되므로 넘어가지 않는다. */
  function moveOn(draft: TripDraft) {
    const saved = saveCurrentDraft(draft);
    if (!saved.ok) {
      setStorageError(`여행 정보를 장소 정하기로 넘기지 못했어요. ${saved.message} 입력한 내용은 그대로 두었어요.`);
      return;
    }
    track("trip_info_submitted", tripInfoSubmitted(draft));
    setSubmitting(true);
    router.push("/trip/places");
  }

  function closeConfirm() {
    confirmRef.current?.close();
  }

  function confirmCityChange() {
    const change = pendingCityChange;
    closeConfirm();
    if (change) moveOn(change.draft);
  }

  const dayCount = isValid ? getDayCount(startDate, endDate) : null;
  // 다시 입력에서 같은 여행지의 기간이나 관광 시간을 바꾸면 만든 동선을 비운다는 것을 미리 알린다.
  const routeWillClear =
    baseDraft !== null &&
    baseDraft.itinerary_items.length > 0 &&
    isValid &&
    scheduleInputChanged(baseDraft, input);
  // 접혀 있어도 넣은 값과, 비워 두면 어떻게 되는지 알 수 있게 제목 아래에 보여 준다.
  const hoursSummary =
    [firstDayStart && `첫날 ${firstDayStart}부터`, lastDayEnd && `마지막 날 ${lastDayEnd}까지`].filter(Boolean).join(" · ") ||
    "비워 두면 자동으로 정해요.";
  const hasListedPlaces = baseDraft !== null && baseDraft.trip_places.length > 0;

  return (
    <form className="setup-form" onSubmit={handleSubmit} noValidate>
      {/* 여행지 */}
      <div className="field">
        <label htmlFor={`${ids}-city`} className="field-label">
          여행지
        </label>
        <input
          id={`${ids}-city`}
          className="text-input"
          type="search"
          placeholder="국내외 도시 이름으로 검색 (예: 부산, 도쿄)"
          autoComplete="off"
          maxLength={60}
          value={cityQuery}
          aria-invalid={Boolean(shownError("city"))}
          aria-describedby={`${ids}-city-msg`}
          onChange={(e) => {
            citySelection.invalidate();
            setCityQuery(e.target.value);
            setCity(null);
            setCityDescription("");
            setResolving(null);
          }}
          onBlur={() => cityQuery && touch("city")}
        />
        {city && (
          <p className="field-ok">
            선택됨: <strong>{city.name}</strong>
            {cityDescription && ` · ${cityDescription}`}
          </p>
        )}
        <div aria-live="polite" aria-busy={citySearch.state.status === "loading" || isResolving || undefined}>
          {!city && citySearch.state.status === "loading" && <p className="field-hint">여행지 검색 중…</p>}
          {!city && citySearch.state.status === "error" && (
            <div className="search-error" role="alert">
              <p className="field-error">{citySearch.state.message}</p>
              <button type="button" className="add-button" onClick={citySearch.retry}>
                다시 시도
              </button>
            </div>
          )}
          {!city && citySearch.state.status === "done" && cityResults.length === 0 && (
            <p className="field-hint">검색 결과가 없습니다. 도시 이름을 다시 확인해 주세요.</p>
          )}
          {isResolving && <p className="field-hint">여행지 위치를 불러오는 중…</p>}
          {resolving && "error" in resolving && (
            <p className="field-error" role="alert">
              {resolving.error}
            </p>
          )}
        </div>
        {!city && cityResults.length > 0 && (
          <ul className="search-results" aria-label="여행지 검색 결과">
            {cityResults.map((result) => (
              <li key={`${result.source}:${result.id}`}>
                {/* onMouseDown: 입력창 blur보다 먼저 선택되도록 */}
                <button
                  type="button"
                  disabled={isResolving}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectCity(result)}
                >
                  <span className="city-name">{result.name}</span>
                  {result.description && <span className="city-description">{result.description}</span>}
                  {result.source === "dev" && <span className="city-description">개발용 데이터</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p id={`${ids}-city-msg`} className="field-error" role="alert">
          {shownError("city")}
        </p>
      </div>

      {/* 날짜 범위 */}
      <fieldset className="field">
        <legend className="field-label">여행 기간</legend>
        <div className="date-range">
          <label>
            <span>시작일</span>
            <input
              className="text-input"
              type="date"
              value={startDate}
              aria-invalid={Boolean(shownError("start_date"))}
              aria-describedby={`${ids}-dates-msg`}
              onChange={(e) => {
                setStartDate(e.target.value);
                touch("start_date");
              }}
            />
          </label>
          <span aria-hidden="true">–</span>
          <label>
            <span>종료일</span>
            <input
              className="text-input"
              type="date"
              value={endDate}
              min={startDate || undefined}
              aria-invalid={Boolean(shownError("end_date"))}
              aria-describedby={`${ids}-dates-msg`}
              onChange={(e) => {
                setEndDate(e.target.value);
                touch("end_date");
              }}
            />
          </label>
        </div>
        {dayCount !== null && <p className="field-ok">{formatTripLength(dayCount)}</p>}
        <p id={`${ids}-dates-msg`} className="field-error" role="alert">
          {shownError("start_date") ?? shownError("end_date")}
        </p>
      </fieldset>

      {/* 첫날 시작·마지막 날 종료 (선택). 비우면 하루 시간을 자동으로 정한다. */}
      <details className="optional-field" open={hoursOpen} onToggle={(e) => setHoursOpen(e.currentTarget.open)}>
        <summary>
          <span className="field-label">관광 시간 (선택)</span>
          <span className="field-hint">{hoursSummary}</span>
        </summary>
        <fieldset className="field" aria-label="관광 시간">
          <div className="date-range">
            <label>
              <span>첫날 시작 시간</span>
              <input
                className="text-input"
                type="time"
                value={firstDayStart}
                aria-invalid={Boolean(shownError("first_day_start_time"))}
                aria-describedby={`${ids}-hours-note`}
                onChange={(e) => {
                  setFirstDayStart(e.target.value);
                  touch("first_day_start_time");
                }}
              />
            </label>
            <span aria-hidden="true">–</span>
            <label>
              <span>마지막 날 종료 시간</span>
              <input
                className="text-input"
                type="time"
                value={lastDayEnd}
                aria-invalid={Boolean(shownError("last_day_end_time"))}
                aria-describedby={`${ids}-hours-note`}
                onChange={(e) => {
                  setLastDayEnd(e.target.value);
                  touch("last_day_end_time");
                }}
              />
            </label>
          </div>
          <div id={`${ids}-hours-note`} className="field-hint">
            <p>
              <strong>비행기나 기차 시각이 아니라, 실제로 관광할 수 있는 시각을 넣어 주세요.</strong>
            </p>
            <p>첫날은 도착한 뒤 짐을 찾고 시내로 이동하는 시간을 더하고, 마지막 날은 공항이나 역으로 출발할 시각을 넣으면 돼요.</p>
          </div>
          <p className="field-error" role="alert">
            {shownError("first_day_start_time") ?? shownError("last_day_end_time")}
          </p>
        </fieldset>
      </details>

      {/* 인원 */}
      <div className="field">
        <label htmlFor={`${ids}-party`} className="field-label">
          인원
        </label>
        <div className="stepper">
          <button
            type="button"
            aria-label="인원 줄이기"
            disabled={Number.isInteger(partySize) && partySize <= 1}
            onClick={() => changeParty(-1)}
          >
            −
          </button>
          <input
            id={`${ids}-party`}
            className="text-input"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={partyText}
            aria-invalid={Boolean(shownError("party_size"))}
            onChange={(e) => {
              setPartyText(e.target.value);
              touch("party_size");
            }}
          />
          <span>명</span>
          <button type="button" aria-label="인원 늘리기" onClick={() => changeParty(1)}>
            +
          </button>
        </div>
        <p className="field-error" role="alert">
          {shownError("party_size")}
        </p>
      </div>

      {storageError && (
        <p className="field-error" role="alert">
          {storageError}
        </p>
      )}
      {/* 다시 입력에서만: 담은 장소가 있을 때 무엇이 남고 무엇이 비워지는지 미리 알린다. */}
      <div aria-live="polite">
        {hasListedPlaces && (
          <p className="field-hint">
            {routeWillClear
              ? "기간이나 관광 시간이 바뀌어 만든 동선은 비워져요. 담은 장소와 핀은 그대로라 장소 정하기에서 동선을 다시 만들면 돼요."
              : "여행지가 같으면 담은 장소와 핀은 그대로 두어요."}
          </p>
        )}
      </div>
      <button type="submit" className="primary-button" disabled={submitting}>
        다음: 장소 정하기
      </button>

      {/* 여행지를 바꿔 담은 장소를 비우기 전 확인 창. 버튼은 모두 type="button"이라 폼을 제출하지 않는다. */}
      <dialog
        ref={confirmRef}
        className="confirm-dialog"
        aria-labelledby={`${ids}-confirm-title`}
        aria-describedby={`${ids}-confirm-body`}
        onClose={() => setPendingCityChange(null)}
      >
        {pendingCityChange && baseDraft && (
          <div className="confirm-dialog-body">
            <h2 id={`${ids}-confirm-title`}>여행지를 바꿀까요?</h2>
            <p id={`${ids}-confirm-body`}>
              {baseDraft.trip.city_name}에 담은 장소 {pendingCityChange.clearedPlaces}곳
              {pendingCityChange.clearedPins > 0 && `(핀 ${pendingCityChange.clearedPins}곳 포함)`}이 비워지고{" "}
              {pendingCityChange.draft.trip.city_name} 새 여행으로 시작해요.
              {baseDraft.trip.saved_at && " 내 일정에 저장한 일정은 그대로예요."}
            </p>
            <div className="confirm-actions">
              <button type="button" className="outline-button" onClick={closeConfirm} autoFocus>
                취소
              </button>
              <button type="button" className="destructive-button" onClick={confirmCityChange}>
                여행지 바꾸기
              </button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}
