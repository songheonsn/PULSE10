/**
 * 카카오 장소 검색 결과를 여행지 안의 장소부터 보여 주도록 순서만 바꾼다 (F-02). 서버 전용.
 * 검색 범위(여행지 중심에서 45km)에는 옆 지역도 들어간다. 예: 서울에서 '경복'을 찾으면 경기도의 경복대학교가 맨 앞에 온다.
 * 결과를 빼지는 않는다. 같은 묶음 안에서는 카카오가 준 정확도 순서를 지킨다.
 */
import type { KakaoKeywordDocument } from "./normalize";

/** "서울특별시"·"서울", "강릉시"·"강릉"처럼 표기가 달라도 같은 지역으로 본다. '중구' 같은 두 글자 이름은 그대로 둔다. */
function regionKey(token: string): string {
  const short = token.replace(/(특별자치도|특별자치시|특별시|광역시)$/, "");
  if (short !== token) return short;
  return token.length > 2 ? token.replace(/[도시군]$/, "") : token;
}

const words = (value: string | undefined): string[] => (value ?? "").trim().split(/\s+/).filter(Boolean);
const compact = (value: string | undefined): string => (value ?? "").replace(/\s+/g, "").toLowerCase();

/** 주소의 시·도, 시·군·구, 읍·면·동에 여행지 이름이 있는지. 지번 주소에만 '동'이 있어 address_name을 먼저 쓴다. */
function isInCity(doc: KakaoKeywordDocument, cityName: string): boolean {
  const city = words(cityName).map(regionKey);
  const address = new Set(words(doc.address_name || doc.road_address_name).slice(0, 4).map(regionKey));
  return city.length > 0 && city.every((token) => address.has(token));
}

/**
 * 여행지 안의 장소를 앞으로 옮긴다.
 * 카카오의 첫 결과가 검색어와 이름이 똑같으면 그곳을 찾은 것이므로 다른 지역이어도 맨 앞에 둔다(예: 서울에서 '에버랜드').
 */
export function localFirst<T extends KakaoKeywordDocument>(docs: T[], query: string, cityName: string): T[] {
  const exact = docs.length > 0 && compact(docs[0].place_name) === compact(query) ? docs.slice(0, 1) : [];
  const rest = docs.slice(exact.length);
  const local = rest.filter((doc) => isInCity(doc, cityName));
  return [...exact, ...local, ...rest.filter((doc) => !local.includes(doc))];
}
