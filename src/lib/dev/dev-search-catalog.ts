/**
 * 개발·테스트 전용 장소·여행지 목록 (F-01·F-02).
 * 실제 지도 API 결과가 아니다. 서버 환경 변수 PLACE_SEARCH_PROVIDER=dev를 명시했을 때만 검색 API가 이 목록을 쓰고,
 * 응답에 source: "dev"를 붙여 화면이 '개발용 데이터'로 표시한다. 운영 빌드(NODE_ENV=production)에서는 쓰지 않는다.
 * 좌표는 대략값이다. 부산 샘플 장소의 운영시간은 샘플(docs/examples/busan-trip.json)의 가정값이며, 나머지는 운영시간 정보 없음(null)이다.
 * provider_place_id는 실제 제공자 ID와 겹치지 않도록 "sample-"·"dev-"로 시작한다.
 */
import "server-only";
import type { CitySelection, Place } from "@/types";
import { busanSample } from "../sample";
import { toIsoTimestamp } from "../trip-draft";
import type { CitySearchItem } from "../places/types";

type CatalogPlace = Omit<Place, "fetched_at">;

/** 부산 샘플(docs/examples/busan-trip.json)의 장소는 같은 ID로 검색되게 한다. */
const BUSAN_SAMPLE_PLACES: CatalogPlace[] = busanSample.beforeGeneration.places.map(
  ({ fetched_at: _fetchedAt, ...place }) => place,
);

/** 개발용 장소. ID는 샘플(…-8000-…)과 겹치지 않게 …-9000-… 대역을 쓴다. 운영시간 정보는 없음(null)으로 둔다. */
function devPlace(no: number, provider: string, name: string, category: string, address: string, lat: number, lng: number): CatalogPlace {
  return {
    id: `00000000-0000-4000-9000-${String(no).padStart(12, "0")}`,
    provider_place_id: `dev-${provider}`,
    name,
    category,
    address,
    lat,
    lng,
    opening_hours: null,
  };
}

/** 여행지 이름(trips.city_name) → 장소 목록 */
const DEV_PLACES: Record<string, CatalogPlace[]> = {
  부산: [
    ...BUSAN_SAMPLE_PLACES,
    devPlace(101, "busan-taejongdae", "태종대", "관광지", "부산광역시 영도구", 35.0532, 129.0874),
    devPlace(102, "busan-haedong-yonggungsa", "해동 용궁사", "관광지", "부산광역시 기장군", 35.1884, 129.2233),
    devPlace(103, "busan-gukje-market", "국제시장", "시장", "부산광역시 중구", 35.1013, 129.0286),
    devPlace(104, "busan-bupyeong-market", "부평깡통시장", "시장", "부산광역시 중구", 35.1016, 129.0262),
    devPlace(105, "busan-busan-tower", "부산타워", "관광지", "부산광역시 중구", 35.1007, 129.0324),
    devPlace(106, "busan-songdo-beach", "송도 해수욕장", "관광지", "부산광역시 서구", 35.0757, 129.0172),
    devPlace(107, "busan-dongbaekseom", "동백섬", "관광지", "부산광역시 해운대구", 35.1531, 129.1522),
    devPlace(108, "busan-jeonpo-cafe-street", "전포 카페거리", "카페", "부산광역시 부산진구", 35.1554, 129.0645),
    devPlace(109, "busan-haeundae-market", "해운대 시장", "시장", "부산광역시 해운대구", 35.1622, 129.1631),
    devPlace(110, "busan-museum-of-art", "부산시립미술관", "미술관", "부산광역시 해운대구", 35.1666, 129.1366),
  ],
  서울: [
    devPlace(201, "seoul-gyeongbokgung", "경복궁", "관광지", "서울특별시 종로구", 37.5796, 126.977),
    devPlace(202, "seoul-bukchon", "북촌 한옥마을", "관광지", "서울특별시 종로구", 37.5826, 126.9831),
    devPlace(203, "seoul-gwangjang-market", "광장시장", "시장", "서울특별시 종로구", 37.57, 126.9996),
    devPlace(204, "seoul-namsan-tower", "N서울타워", "관광지", "서울특별시 용산구", 37.5512, 126.9882),
    devPlace(205, "seoul-ikseondong", "익선동 카페거리", "카페", "서울특별시 종로구", 37.5743, 126.9897),
  ],
  제주: [
    devPlace(301, "jeju-seongsan", "성산일출봉", "관광지", "제주특별자치도 서귀포시", 33.4581, 126.9426),
    devPlace(302, "jeju-hyeopjae", "협재 해수욕장", "관광지", "제주특별자치도 제주시", 33.3941, 126.2397),
    devPlace(303, "jeju-dongmun-market", "동문시장", "시장", "제주특별자치도 제주시", 33.5121, 126.5283),
    devPlace(304, "jeju-cheonjiyeon", "천지연폭포", "관광지", "제주특별자치도 서귀포시", 33.2469, 126.5545),
  ],
};

const MAX_PLACE_RESULTS = 15;

/** 공백과 대소문자 차이를 무시하고 비교한다. ("해운대해수욕장" → "해운대 해수욕장") */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

/** 개발용: 여행지 이름이 같은 목록에서 이름·분류·주소에 검색어가 들어간 장소 */
export function searchDevPlaces(query: string, city: CitySelection, now: Date = new Date()): Place[] {
  const q = normalize(query);
  if (!q) return [];
  const fetchedAt = toIsoTimestamp(now);
  return (DEV_PLACES[city.name] ?? [])
    .filter((place) => [place.name, place.category, place.address].some((text) => normalize(text).includes(q)))
    .slice(0, MAX_PLACE_RESULTS)
    .map((place) => ({ ...place, fetched_at: fetchedAt }));
}

interface CityEntry extends CitySelection {
  /** 검색용 다른 이름 (영문 등) */
  aliases: string[];
}

const DEV_CITIES: CityEntry[] = [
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

/** 개발용: 이름이나 다른 이름에 검색어가 들어간 여행지 */
export function searchDevCities(query: string): CitySearchItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return DEV_CITIES.filter((city) => city.name.toLowerCase().includes(q) || city.aliases.some((alias) => alias.includes(q)))
    .slice(0, 8)
    .map(({ name, lat, lng }) => ({ source: "dev", id: `dev-city:${name}`, name, description: "개발용 여행지", city: { name, lat, lng } }));
}
