/**
 * 카카오 장소와 한국관광공사 장소가 같은 곳인지 판정한다 (F-02·F-05).
 * 틀린 운영시간은 없는 것보다 나쁘므로, 이름이 사실상 같고 위치도 가까울 때만 잇는다.
 * 예: '모모스커피 마린시티점'을 근처 관광지 '마린시티'에, '명동교자'를 '명동'에 잇지 않는다.
 */

/** 이름이 완전히 같을 때 허용하는 거리(m). 해수욕장·공원처럼 넓은 곳은 대표 좌표가 서로 다르다. */
export const TOUR_SEARCH_RADIUS_M = 500;
/** 지점 이름·'카페' 같은 말이 다를 때 허용하는 거리(m). 지역 이름만 다르면('부산 송도해수욕장') 완전히 같을 때와 같다. */
const LOOSE_DISTANCE_M = 100;
/** 지역·지점 이름을 뺀 공통 이름의 최소 글자 수 */
const MIN_CORE_LENGTH = 2;

export interface TourCandidate {
  contentId: string;
  contentTypeId: string;
  title: string;
  address: string;
  distanceM: number;
}

/** 이용시간이 있는 유형: 관광지·문화시설·레포츠·쇼핑·음식점 (행사·코스·숙박 제외) */
const TYPES = new Set(["12", "14", "28", "38", "39"]);

export function normalizeName(name: string): string {
  return name
    .replace(/<[^>]*>|\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

/** 주소에서 이름 앞뒤에 붙는 지역 이름을 뽑는다. "부산 해운대구 우동" → 부산, 해운대구, 해운대, 우동 … */
export function regionWords(...addresses: string[]): string[] {
  const words = new Set<string>();
  for (const part of addresses.join(" ").split(/[\s()]+/)) {
    if (!/^[가-힣]{2,}$/.test(part)) continue;
    words.add(part);
    const short = part.replace(/(특별자치도|특별자치시|특별시|광역시|시|군|구|읍|면|동|리)$/, "");
    if (short.length >= 2) words.add(short);
  }
  return [...words].sort((a, b) => b.length - a.length);
}

/** 남는 글자가 지역 이름·'본점'·'카페' 같은 말뿐인지 */
function isOnlyDecoration(extra: string, regions: string[], distanceM: number, branchAllowed: boolean): boolean {
  let rest = extra;
  for (const word of regions) rest = rest.replaceAll(word, "");
  if (rest === "") return true;
  if (distanceM > LOOSE_DISTANCE_M) return false;
  for (const word of ["본점", "카페", "cafe"]) rest = rest.replaceAll(word, "");
  if (rest === "" || (rest === "점" && extra.length > 1)) return true;
  // '아덴 보문호수점'처럼 주소에 없는 지명이 붙은 지점. 같은 자리일 때만 부른다.
  return branchAllowed && /^[가-힣]{2,6}점$/.test(extra);
}

/** 후보 중 같은 장소. 확실한 것이 없으면 null */
export function matchTourPlace(place: { name: string; address: string }, candidates: TourCandidate[]): TourCandidate | null {
  const name = normalizeName(place.name);
  if (!name) return null;
  const usable = candidates
    .filter((c) => TYPES.has(c.contentTypeId) && Number.isFinite(c.distanceM))
    .sort((a, b) => a.distanceM - b.distanceM);

  const exact = usable.find((c) => c.distanceM <= TOUR_SEARCH_RADIUS_M && normalizeName(c.title) === name);
  if (exact) return exact;

  return (
    usable.find((c) => {
      const title = normalizeName(c.title);
      const [long, short] = title.length > name.length ? [title, name] : [name, title];
      if (c.distanceM > TOUR_SEARCH_RADIUS_M || short.length < MIN_CORE_LENGTH || !long.includes(short)) return false;
      const regions = regionWords(place.address, c.address);
      // 공통 이름이 지명뿐이면('명동') 장소를 가리키지 않는다.
      if (regions.includes(short)) return false;
      const at = long.indexOf(short);
      const extra = long.slice(0, at) + long.slice(at + short.length);
      // 음식점·상점의 지점 이름은 우리 쪽 이름 뒤에만 허용한다('한쿡 N서울타워'를 'N서울타워'로 보지 않는다).
      const branch = short === title && at === 0 && c.distanceM <= 50 && (c.contentTypeId === "39" || c.contentTypeId === "38");
      return isOnlyDecoration(extra, regions, c.distanceM, branch);
    }) ?? null
  );
}
