/**
 * 사진에서 읽은 장소와 검색 결과가 같은 곳인지 판정한다 (F-02). 순수 함수.
 * 사용자가 확인하지 않고 바로 담는 기준이므로, 이름과 주소가 모두 어긋나지 않는 한 곳만 고른다.
 * 확실하지 않으면 null을 돌려주고 화면이 후보를 보여 사용자가 고르게 한다.
 */
import { normalizeName, regionWords } from "@/lib/places/tour-match";
import type { Place } from "@/types";
import type { PhotoPlace } from "./types";

/** '부산 기장군 기장읍 용궁길 86' → '용궁길86'. 도로명 주소가 아니면 null */
function roadKey(address: string): string | null {
  const match = /([가-힣A-Za-z0-9·]+(?:로|길))\s*(\d+(?:-\d+)?)(?![\d가-힣])/.exec(address);
  return match ? `${match[1]}${match[2]}` : null;
}

const LONG_PROVINCES: Record<string, string> = { 충청북: "충북", 충청남: "충남", 전라북: "전북", 전라남: "전남", 경상북: "경북", 경상남: "경남" };

/** '부산광역시 …'와 '부산 …'을 모두 '부산'으로. 시·도로 시작하지 않으면 null */
function province(address: string): string | null {
  const match = /^(?:대한민국\s*)?(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|제주|[충전경][북남]|충청[북남]|전라[북남]|경상[북남])(?:특별|광역|자치|도|시|\s)/.exec(address);
  return match ? (LONG_PROVINCES[match[1]] ?? match[1]) : null;
}

/** 구·군과 도 안의 시 이름 */
function districts(address: string): string[] {
  return address.split(/[\s(),]+/).filter((word) => /^[가-힣]{1,5}[시군구]$/.test(word) && !/(특별시|광역시|자치시)$/.test(word));
}

/** 두 주소가 서로 다른 시·도나 시·군·구면 true. 어느 한쪽을 읽지 못하면 false */
export function isOtherRegion(read: string | null, found: string): boolean {
  if (!read || !found) return false;
  const [pa, pb] = [province(read), province(found)];
  if (pa && pb && pa !== pb) return true;
  const [da, db] = [districts(read), districts(found)];
  return da.length > 0 && db.length > 0 && !da.some((word) => db.includes(word));
}

/** 지역 이름과 '본점'을 뺀 이름. '모모스커피 부산본점'과 '모모스커피 본점'을 같게 본다. 주소가 같을 때만 쓴다. */
function coreName(name: string, address: string): string {
  let core = name.replace(/본점$/, "");
  for (const word of regionWords(address)) core = core.replaceAll(word, "");
  return core;
}

type AddressCheck = "same" | "different" | "unknown";

function compareAddress(read: string | null, found: string): AddressCheck {
  if (!read || !found) return "unknown";
  if (isOtherRegion(read, found)) return "different";
  const [a, b] = [roadKey(read), roadKey(found)];
  return a && b ? (a === b ? "same" : "different") : "unknown";
}

export function findSamePlace(read: PhotoPlace, candidates: readonly Place[]): Place | null {
  const name = normalizeName(read.name);
  if (!name) return null;
  const rows = candidates.map((place) => {
    const other = normalizeName(place.name);
    const [a, b] = [coreName(name, place.address), coreName(other, place.address)];
    return {
      place,
      exact: other === name,
      similar: a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a)),
      address: compareAddress(read.address, place.address),
    };
  });
  const onlyOne = (matches: typeof rows) => (matches.length === 1 ? matches[0].place : null);

  const exactHere = rows.filter((row) => row.exact && row.address === "same");
  if (exactHere.length > 0) return onlyOne(exactHere);
  const exact = rows.filter((row) => row.exact && row.address === "unknown");
  if (exact.length > 0) return onlyOne(exact);
  return onlyOne(rows.filter((row) => row.similar && row.address === "same"));
}
