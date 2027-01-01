/**
 * 사진 여러 장의 결과를 한 번에 정리한다 (F-02). 순수 함수.
 * 한 곳만 읽은 사진에서 확실히 같은 장소를 찾았으면 바로 담고, 나머지는 사용자가 고를 후보로 남긴다.
 * 같은 장소가 여러 사진에 나와도 한 번만 담고 한 번만 보여 준다.
 */
import type { PlaceSearchSource } from "@/lib/place-search";
import type { Place } from "@/types";
import type { PhotoPlace } from "./types";

export interface PhotoMatch {
  read: PhotoPlace;
  /** 확실히 같은 장소. 없으면 null */
  same: Place | null;
  /** 사용자가 고를 후보. same이 있으면 그 한 곳이다. */
  candidates: Place[];
  source: PlaceSearchSource | null;
}

/** 사진 한 장의 결과. 읽은 장소가 없으면 matches가 비어 있다. */
export type PhotoOutcome = { ok: true; matches: PhotoMatch[] } | { ok: false; message: string };

export interface PhotoSummary {
  /** 읽은 사진 수 */
  total: number;
  /** 바로 담을 장소 (사진 순서) */
  toAdd: Place[];
  /** 이미 담겨 있던 장소 */
  already: Place[];
  /** 사용자가 고를 결과 */
  matches: PhotoMatch[];
  /** 장소를 찾지 못한 사진과 이유. photos는 1부터 센 사진 번호이고, message가 null이면 장소 이름이 없는 사진이다. */
  failures: { photos: number[]; message: string | null }[];
}

export function summarizePhotos(
  outcomes: readonly PhotoOutcome[],
  isAdded: (place: Place) => boolean,
  canAdd: boolean,
): PhotoSummary {
  const summary: PhotoSummary = { total: outcomes.length, toAdd: [], already: [], matches: [], failures: [] };
  const settled = new Set<string>();
  const waiting: PhotoMatch[] = [];

  outcomes.forEach((outcome, index) => {
    if (!outcome.ok || outcome.matches.length === 0) {
      const message = outcome.ok ? null : outcome.message;
      const group = summary.failures.find((failure) => failure.message === message);
      if (group) group.photos.push(index + 1);
      else summary.failures.push({ photos: [index + 1], message });
      return;
    }
    const same = outcome.matches.length === 1 ? outcome.matches[0].same : null;
    if (!same || (!canAdd && !isAdded(same))) {
      waiting.push(...outcome.matches);
      return;
    }
    if (settled.has(same.provider_place_id)) return;
    settled.add(same.provider_place_id);
    (isAdded(same) ? summary.already : summary.toAdd).push(same);
  });

  const shown = new Set<string>();
  for (const match of waiting) {
    const key = match.same?.provider_place_id ?? `${match.read.name}|${match.read.address}`;
    if (shown.has(key) || settled.has(key)) continue;
    shown.add(key);
    summary.matches.push(match);
  }
  return summary;
}
