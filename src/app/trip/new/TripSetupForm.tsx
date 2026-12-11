"use client";

/**
 * S1 여행 정보 입력 (F-01).
 * 여행지 검색·선택, 시작일·종료일, 인원 증감을 받고, 입력이 유효할 때만 초안을 만들어 S2로 넘어간다.
 */
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { searchCities } from "@/lib/cities";
import { getDeviceUserId, saveCurrentDraft } from "@/lib/draft-store";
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
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // 빈 칸·0 입력도 그대로 받아 오류를 보여주기 위해 문자열로 둔다.
  const [partyText, setPartyText] = useState("2");
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);

  const partySize = partyText.trim() === "" ? Number.NaN : Number(partyText);
  const input: TripInput = { city, start_date: startDate, end_date: endDate, party_size: partySize };
  const errors = validateTripInput(input);
  const invalidFields = (Object.keys(FIELD_LABEL) as Field[]).filter((f) => errors[f]);
  const isValid = invalidFields.length === 0;

  const cityResults = city ? [] : searchCities(cityQuery);
  const touch = (field: Field) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const shownError = (field: Field) => (touched[field] ? errors[field] : undefined);

  function selectCity(next: CitySelection) {
    setCity(next);
    setCityQuery(next.name);
    touch("city");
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

    const result = createTripDraft(input, { userId: getDeviceUserId() });
    if (!result.ok) return;

    setSubmitting(true);
    saveCurrentDraft(result.draft);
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
          placeholder="도시 이름으로 검색 (예: 부산)"
          autoComplete="off"
          value={cityQuery}
          aria-invalid={Boolean(shownError("city"))}
          aria-describedby={`${ids}-city-msg`}
          onChange={(e) => {
            setCityQuery(e.target.value);
            setCity(null);
          }}
          onBlur={() => cityQuery && touch("city")}
        />
        {city && (
          <p className="field-ok">
            선택됨: <strong>{city.name}</strong>
          </p>
        )}
        {cityResults.length > 0 && (
          <ul className="search-results" aria-label="여행지 검색 결과">
            {cityResults.map((result) => (
              <li key={result.name}>
                {/* onMouseDown: 입력창 blur보다 먼저 선택되도록 */}
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => selectCity(result)}>
                  {result.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!city && cityQuery.trim() && cityResults.length === 0 && (
          <p className="field-hint">검색 결과가 없습니다.</p>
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

      <button type="submit" className="primary-button" disabled={!isValid || submitting}>
        다음: 장소 정하기
      </button>
      {!isValid && (
        <p className="field-hint" aria-live="polite">
          입력이 필요한 항목: {invalidFields.map((f) => FIELD_LABEL[f]).join(", ")}
        </p>
      )}
    </form>
  );
}
