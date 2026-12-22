"use client";

/**
 * S1 여행 정보 입력 (F-01).
 * 여행지 검색·선택, 시작일·종료일, 인원 증감을 받고, 입력이 유효할 때만 초안을 만들어 S2로 넘어간다.
 * 여행지는 국내 지명(카카오)과 해외 도시(Google)를 입력하는 동안 검색하고, 목록에서 고른 것만 쓴다.
 * 고른 여행지의 좌표로 S2·S4 장소 검색 제공자가 정해진다(국내 카카오, 해외 Google).
 * 브라우저 저장소가 막혀 있거나 공간이 부족해 사용자 ID·초안을 기록하지 못하면 S2로 넘어가지 않고,
 * 입력을 그대로 둔 채 원인과 고치는 방법을 보여준다. 버튼은 다시 누를 수 있게 둔다.
 */
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { useDebouncedSearch } from "@/components/places/use-debounced-search";
import { createCitySearchSession, resolveCity, searchCities, type CitySearchItem } from "@/lib/cities";
import { createLatestRequest } from "@/lib/latest-request";
import { readDeviceUserId, saveCurrentDraft } from "@/lib/draft-store";
import { formatTripLength, getDayCount } from "@/lib/trip";
import { createTripDraft, validateTripInput, type TripInputErrors } from "@/lib/trip-draft";
import type { CitySelection, TripInput } from "@/types";

type Field = keyof TripInputErrors;

const FIELD_LABEL: Record<Field, string> = {
  city: "여행지",
  start_date: "시작일",
  end_date: "종료일",
  party_size: "인원",
};

export default function TripSetupForm() {
  const router = useRouter();
  const ids = useId();

  const [cityQuery, setCityQuery] = useState("");
  const [city, setCity] = useState<CitySelection | null>(null);
  /** 고른 여행지의 구분용 설명 (예: 프랑스, 대한민국 강원특별자치도 강릉시) */
  const [cityDescription, setCityDescription] = useState("");
  /** Google 결과를 고른 뒤 좌표를 받는 중이거나 실패한 상태 */
  const [resolving, setResolving] = useState<{ id: string } | { error: string } | null>(null);
  // Google 자동완성 세션: 여행지 하나를 고를 때까지 같은 토큰을 쓴다.
  const sessionToken = useRef<string | null>(null);
  const getSession = () => (sessionToken.current ??= createCitySearchSession());
  // 좌표 조회 요청 번호. 검색어를 바꾸거나 다른 여행지를 고르면 바뀌어, 늦게 온 이전 응답을 버린다.
  const [citySelection] = useState(createLatestRequest);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // 빈 칸·0 입력도 그대로 받아 오류를 보여주기 위해 문자열로 둔다.
  const [partyText, setPartyText] = useState("2");
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  /** 브라우저 저장소에 기록하지 못한 이유. 다시 누르면 지운다. */
  const [storageError, setStorageError] = useState<string | null>(null);

  const partySize = partyText.trim() === "" ? Number.NaN : Number(partyText);
  const input: TripInput = { city, start_date: startDate, end_date: endDate, party_size: partySize };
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
    setTouched({ city: true, start_date: true, end_date: true, party_size: true });

    setStorageError(null);
    if (!isValid) return;

    const user = readDeviceUserId();
    if (!user.ok) {
      setStorageError(`여행을 시작하지 못했어요. ${user.message} 입력한 내용은 그대로 두었어요.`);
      return;
    }
    const result = createTripDraft(input, { userId: user.id });
    if (!result.ok) return;

    // 초안을 기록하지 못하면 S2에 이전 초안이 보이거나 빈 화면이 되므로 넘어가지 않는다.
    const saved = saveCurrentDraft(result.draft);
    if (!saved.ok) {
      setStorageError(`여행 정보를 장소 정하기로 넘기지 못했어요. ${saved.message} 입력한 내용은 그대로 두었어요.`);
      return;
    }
    setSubmitting(true);
    router.push("/trip/places");
  }

  const dayCount = isValid ? getDayCount(startDate, endDate) : null;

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
              onChange={(e) => {
                setEndDate(e.target.value);
                touch("end_date");
              }}
            />
          </label>
        </div>
        {dayCount !== null && <p className="field-ok">{formatTripLength(dayCount)}</p>}
        <p className="field-error" role="alert">
          {shownError("start_date") ?? shownError("end_date")}
        </p>
      </fieldset>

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
      <button type="submit" className="primary-button" disabled={!isValid || submitting}>
        다음: 장소 정하기
      </button>
    </form>
  );
}
