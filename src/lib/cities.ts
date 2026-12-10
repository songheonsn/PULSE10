/**
 * S1 여행지 검색 (F-01).
 * 지도 제공자 연동 전까지 개발용 고정 목록에서 찾는다. 좌표는 지도 중심(trips.city_lat·city_lng)으로 쓰는 대략값이다.
 * 제공자를 붙일 때도 결과는 CitySelection 형태로 변환해 돌려준다.
 */
import type { CitySelection } from "@/types";

interface CityEntry extends CitySelection {
  /** 검색용 다른 이름 (영문 등) */
  aliases: string[];
}

const CITIES: CityEntry[] = [
  // 부산 좌표는 docs/examples/busan-trip.json과 같다.
  { name: "부산", lat: 35.1796, lng: 129.0756, aliases: ["busan", "pusan"] },
  { name: "서울", lat: 37.5665, lng: 126.978, aliases: ["seoul"] },
  { name: "제주", lat: 33.4996, lng: 126.5312, aliases: ["jeju", "제주도"] },
  { name: "강릉", lat: 37.7519, lng: 128.8761, aliases: ["gangneung"] },
  { name: "경주", lat: 35.8562, lng: 129.2247, aliases: ["gyeongju"] },
  { name: "여수", lat: 34.7604, lng: 127.6622, aliases: ["yeosu"] },
  { name: "전주", lat: 35.8242, lng: 127.148, aliases: ["jeonju"] },
  { name: "속초", lat: 38.207, lng: 128.5918, aliases: ["sokcho"] },
  { name: "인천", lat: 37.4563, lng: 126.7052, aliases: ["incheon"] },
  { name: "대구", lat: 35.8714, lng: 128.6014, aliases: ["daegu"] },
  { name: "대전", lat: 36.3504, lng: 127.3845, aliases: ["daejeon"] },
  { name: "광주", lat: 35.1595, lng: 126.8526, aliases: ["gwangju"] },
];

const MAX_RESULTS = 8;

/** 이름이나 다른 이름에 검색어가 들어간 여행지를 돌려준다. 빈 검색어는 빈 배열. */
export function searchCities(query: string): CitySelection[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return CITIES.filter(
    (city) => city.name.toLowerCase().includes(q) || city.aliases.some((alias) => alias.includes(q)),
  )
    .slice(0, MAX_RESULTS)
    .map(({ name, lat, lng }) => ({ name, lat, lng }));
}
