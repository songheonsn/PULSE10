/**
 * S2·S4 장소 키워드 검색 (F-02, docs/contracts.md의 searchPlaces).
 * 지도 제공자 연동 전까지 개발용 고정 목록에서 찾는다. 좌표는 대략값이며 운영시간은 개발용 가정이다.
 * 제공자를 붙일 때는 비밀 키를 서버 환경 변수로 두고 서버에서 호출한 뒤, 결과를 Place 형태로 변환해 돌려준다.
 * 호출부가 바뀌지 않도록 지금도 Promise를 반환한다.
 */
import type { CitySelection, Place } from "@/types";
import { busanSample } from "./sample";
import { toIsoTimestamp } from "./trip-draft";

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
const CATALOG: Record<string, CatalogPlace[]> = {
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

const MAX_RESULTS = 20;

/** 공백과 대소문자 차이를 무시하고 비교한다. ("해운대해수욕장" → "해운대 해수욕장") */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

/**
 * 여행지 안에서 키워드로 장소를 찾는다. 이름·분류·주소에 검색어가 들어간 장소를 돌려준다.
 * 빈 검색어나 목록이 없는 여행지는 빈 배열이다. fetched_at은 조회 시각이다.
 */
export async function searchPlaces(query: string, city: CitySelection, now: Date = new Date()): Promise<Place[]> {
  const q = normalize(query);
  if (!q) return [];
  const fetchedAt = toIsoTimestamp(now);
  return (CATALOG[city.name] ?? [])
    .filter((place) => [place.name, place.category, place.address].some((text) => normalize(text).includes(q)))
    .slice(0, MAX_RESULTS)
    .map((place) => ({ ...place, fetched_at: fetchedAt }));
}
