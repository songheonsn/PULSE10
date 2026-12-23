# 화면·계산·저장 연동 규격

함수명은 팀이 구현에서 사용할 공통 이름이다. 표현은 언어에 독립적이며, 각 호출은 같은 앱 내 서비스 함수나 API로 구현할 수 있다. [부산 샘플](examples/busan-trip.json)은 이 계약의 `TripDraft` 입력과 출력 예시다.

## 공통 데이터

| 이름 | 값 |
|---|---|
| `TripDraft` | `trip`은 여행 한 개, `places`는 담은 목록에 연결된 장소 정보 배열, `trip_places`는 관계·핀 목록, `itinerary_items`는 현재 방문 순서 배열이다. 각 행의 키는 [스키마](schema.md)를 따른다. |
| `ScheduleResult` | 성공은 `{ ok: true, draft }`, 실패는 `{ ok: false, code, message }`. 계산·저장 실패 시 호출한 화면이 이전 초안과 입력을 유지한다. |
| `ManualEdit` | 순서 수정은 `{ kind: "move", trip_place_id, to_day_no, to_seq }`. 시각 수정은 `{ kind: "time", trip_place_id, arrive_time }`. `to_seq`는 이동 후 목록의 1부터 시작하는 위치다. |
| `TravelLeg` | `travel_mode`, `travel_minutes`. 이동 서비스에 출발지·목적지 좌표와 여행지 현지 출발 일시를 전달해 얻는다. |
| `SavedTripCard` | `trip_id`, `city_name`, `start_date`, `end_date`, `party_size`, `day_count`, `place_count`, `pin_count`, `saved_at`. |

`day_no`는 여행 시작일을 1일차로 잡고, 이동 분은 해당 방문 항목으로 들어오는 구간을 뜻한다. 시각은 여행지 기준 HH:MM, 저장·생성 타임스탬프는 UTC ISO 8601로 교환한다.

## 누가 무엇을 제공하는가

| 제공 범위 | 호출 이름 | 호출하는 화면과 동작 |
|---|---|---|
| F-01~F-06 | `createTripDraft(tripInput)` | S1 입력 검증 후 S2에서 사용할 새 초안 생성 |
| F-01~F-06 | `searchPlaces(query, city)`, `addPlace(draft, place)`, `removePlace(draft, tripPlaceId)`, `setPlacePinned(draft, tripPlaceId, pinned)` | S2와 S4에서 공통 사용. 장소 ID와 여행에 담은 장소 ID를 구분한다. 변경된 초안을 반환한다. |
| F-01~F-06 | `generateItinerary(draft)` | S2가 최초 생성에 사용하고 F-14가 재구성을 위해 재사용한다. 유효한 결과가 나오면 `itinerary_items`, `last_routed_at`, 장소 수 상태가 갱신된 초안을 반환한다. |
| F-01~F-06 | `getTravelLeg(from, to, departureLocalDateTime)` | F-05·F-14의 자동 계산과 F-13의 수동 재계산에서 공유한다. 서버가 실제 이동 제공자(국내 도보·대중교통 카카오맵, 국내 자동차 카카오모빌리티, 해외 Google Routes)를 호출하고, 출발 일시는 여행지 좌표의 시간대로 해석한다. 국내는 가까운 구간은 도보, 그 밖은 대중교통을 먼저 조회하고 제공자가 경로 없음으로 답한 구간만 다음 수단으로 조회한다(아래 "국내 대중교통"). F-05·F-14의 계획 단계는 같은 서비스의 일괄 조회 `getTravelLegs(points, pairs, departureLocalDateTime)`로 후보 구간만 조회하고, 확정 일정의 모든 구간은 `getTravelLeg`로 실제 출발 시각에 다시 조회한다. 제공자가 지원하지 않는 수단·지역은 추정값으로 채우지 않고 실패로 돌려준다. 개발용 어림값은 개발 서버에서 명시적으로 켰을 때만 쓰고 화면에 표시한다. |
| F-07~F-11 | S3의 날짜별 타임라인·지도, S4의 장소 편집 | 날짜 탭·타임라인의 표시 로직은 S6에서도 재사용한다. F-06의 상태·문구는 첫 범위에서 계산하고, 배너 표시와 이동 연결은 S3 담당 범위가 구현한다. |
| F-12~F-17 | `applyManualEdit(draft, edit)` | S5가 호출한다. 성공 시 영향받은 날짜의 일정이 반영된 초안을 반환한다. |
| F-12~F-17 | `rebuildItinerary(draft)` | S4가 호출한다. 현재 장소 목록과 핀 상태를 받아 `generateItinerary`를 호출하고, 성공 결과는 S6에서 표시한다. |
| F-12~F-17 | `saveTrip(draft)`, `listSavedTrips()`, `loadSavedTrip(tripId)` | S3·S6은 같은 저장 함수를 사용한다. S7은 카드 목록을 불러오고 선택한 저장본을 새 편집 초안으로 만들어 S3에 전달한다. |

S3·S6에서 F-16을 호출하는 동안 중복 클릭을 막는다. 동일한 여행 ID의 반복 저장은 새 카드를 만들지 않는다. 화면 전체에서 여행 ID를 유지하며, 장소/핀을 편집할 때 `provider_place_id` 대신 `trip_places.id`를 사용한다.

## 국내 대중교통

- 조회 순서: F-05 최초 생성·F-13 수동 재계산·F-14 재구성 모두 같은 서버 규칙을 쓴다. 국내 구간은 직선 1km 이하면 카카오맵 도보 → 카카오맵 대중교통 → 카카오모빌리티 자동차, 그 밖은 카카오맵 대중교통 → 카카오모빌리티 자동차 순서다(해외와 같은 1km 기준). 다음 수단으로 넘어가는 것은 응답이 경로 없음일 때뿐이다. 도보는 `SAME_POINT`·`START_LINK_NOT_FOUND`·`END_LINK_NOT_FOUND`·`TOO_MANY_SEARCH_LINK`·`TOO_FAR_AWAY`·`ROUTE_RESULT_NOT_FOUND`, 대중교통은 `NO_RESULTS`·`STARTNODES_NULL`·`ENDNODES_NULL`·`EQUAL_POINTS`다. 도보·대중교통을 명시한 요청은 다른 수단으로 바꾸지 않는다.
- 도보: 카카오맵 도보 경로 조회(`GET dapi.kakao.com/v2/routing/walk`, 같은 `KAKAO_REST_API_KEY`, 기본 경로 옵션)의 `route.properties.totalTime`(초)을 분으로 올림해 `walk`로 쓴다. 시각과 무관하므로 안내 문구 대상이 아니다.
- 오류 구분: 권한·키 오류(카카오 공통 오류 `-401`·`-3`·`-5` 등)는 `NOT_CONFIGURED`, 호출 한도(`-10`·`-11`, HTTP 429)는 `RATE_LIMITED`, 그 밖의 서버 오류·`INVALID_REQUEST`·형식이 다른 응답은 `PROVIDER_ERROR`다. 도보·대중교통 모두 같은 구분이고, 셋 다 경로 없음으로 보지 않고 다음 수단으로 넘어가지 않으며, 호출부는 `ROUTING_UNAVAILABLE`로 기존 일정과 편집 입력을 보존한다. 조회 중 실패(`NOT_CONFIGURED`·`PROVIDER_ERROR`·`RATE_LIMITED`·`UNSUPPORTED_MODE`) 응답의 `code`·HTTP 상태는 이 구분을 따르고, `message`는 화면에 그대로 쓸 수 있는 고정 문구다(이 서버의 하루 상한 안내는 그대로). 키 이름·제공자 응답 원문은 서버 로그에만 남긴다. 장소·여행지 검색 API의 같은 실패 응답도 같다. 요청 형식 오류(`BAD_REQUEST`)는 호출 코드용 문구이며, 화면은 이동 조회 실패를 실패 종류별 고정 문구로 바꿔 보여 준다.
- 하루 상한: 서버는 카카오맵 대중교통·도보 호출을 API별로 하루(한국 시간) 상한까지 센다(기본 각 1,000건, 카카오 무료 쿼터). 상한에 닿으면 카카오를 부르지 않고 `RATE_LIMITED`이며, 카카오 `-10`과 같이 다음 수단으로 넘어가지 않는다.
- 조회 단계: 구간마다 시도 순서는 다르지만(근거리는 도보부터, 원거리는 대중교통부터) 서버는 수단 단위(도보 → 대중교통 → 자동차)로 모아 조회한다. 그래서 자동차 조회는 한 단계에 모여 다중 목적지 묶음이 나뉘지 않는다.
- 이동 분: 응답의 경로 중 총 소요시간(`totalTime`, 초, 도보 포함)이 가장 짧은 경로를 고르고, 초를 분으로 올림한 값을 `travel_minutes`로 쓴다.
- 교통수단: 경로 종류가 `SUBWAY`면 `subway`, `BUS`면 `bus`다. 버스·지하철 혼합(`BUS_AND_SUBWAY`)은 가장 오래 타는 승차 구간(단계 `time` 최대)이 지하철이면 `subway`, 버스면 `bus`로 표시한다(해외 Google 대중교통과 같은 기준). 승차 구간 정보가 없으면 `bus`다.
- 출발 시각: 카카오맵 대중교통 API는 출발 시각을 받지 않는다. 결과는 조회한 때의 대중교통 기준(`basis: current_traffic`)이며 여행 당일 시간표·배차를 반영하지 않는다. S3·S5·S6 타임라인은 국내 버스·지하철 구간이 있는 날에 이를 안내한다([디자인 규칙](design.md#타임라인)).

## 국내 장소 운영시간

- 카카오 장소 검색은 운영시간을 주지 않는다. `generateItinerary`·`rebuildItinerary`는 계산 직전에 담은 국내 장소의 `places.opening_hours`를 한국관광공사 국문 관광정보 서비스(`TOUR_API_KEY`)에서 채운다(`POST /api/places/opening-hours`). 해외 장소는 Google 값을 그대로 쓴다. Google 운영시간은 약관상 카카오 지도와 함께 쓸 수 없어 국내에 쓰지 않는다.
- 연결: 카카오 좌표에서 500m 안의 관광공사 장소 중 이름이 같거나 지역 이름만 다른 곳, 100m 안에서 본점·지점 이름만 다른 곳을 같은 장소로 본다. 확실하지 않으면 잇지 않는다.
- 변환: 원문 문장을 여행 날짜별(계절·공휴일·휴무일 반영)로 계산해 요일로 묶는다. 여행에 없는 요일은 키를 생략한다. 시설·점포마다 시간이 다르거나 읽지 못한 글자가 하나라도 남으면 정보 없음으로 둔다. 오일장의 장날(`fairday`)과 운영 기간(`useseason`·`openperiod`)이 있으면 그 밖의 날은 휴무로 본다. 준비시간·휴게시간은 여는 시간에서 뺀다.
- 실패: 키가 없거나 한도·시간 초과·제공자 오류면 기존 값을 유지하고 계산을 계속한다. 여행 기간을 바꾸면 이전 날짜로 계산한 국내 운영시간은 비운다. 하루 한도를 넘으면 한동안 조회하지 않는다. 운영시간 조회 때문에 동선 생성을 실패시키지 않는다.

## 자동 생성과 수동 편집

- 자동 생성과 재구성은 담은 장소만 사용한다. 각 날짜의 방문은 알려진 운영시간과 하루 범위 안에서 끝나야 하며 전날의 마지막 구간이 다음 날에 이어지지 않는다. 휴무 정보가 확인된 요일에는 배치하지 않는다. 운영시간이 없는 자료는 영업 확인으로 취급하지 않고, 해당 정보만으로 배치를 막지는 않는다.
- 초기 동선 생성과 재구성은 AI 장소 수 판단에 같은 형태를 사용한다. `{ status: "ok" | "too_few" | "too_many", message: string | null }`을 검증한다. AI 호출 실패 시 생성된 동선은 보여주고 장소 수 배너는 생략한다. 이전의 배너를 새 결과에 이어 붙이지 않는다. 동선 결과는 AI 판단을 기다리지 않고 장소 수 상태를 `ok`/null로 초기화해 먼저 반환하며, 판단이 도착하면 같은 생성 결과(여행 ID·`last_routed_at`·일정 항목 ID가 같은 초안)에만 반영한다.
- 유효한 배치가 없거나 핀을 전부 넣을 수 없으면 `NO_FEASIBLE_ROUTE`, 이동 서비스 오류면 `ROUTING_UNAVAILABLE`을 반환한다. 오류 메시지는 재시도 또는 장소 편집으로 이어지게 한다.
- 수동으로 날짜를 옮기면 양쪽 날짜의 구간과 순서를 갱신한다. 시각을 직접 지정하면 그 항목의 시각을 유지하고 뒤 항목을 다시 계산한다. 지정 시각이 앞 방문 종료·이동시간 또는 운영시간과 맞지 않으면 `INVALID_EDIT`를 반환한다. 수동 결과를 전체 자동 재구성에 다시 넣지 않는다.
- 장소 목록을 바꾼 채 재구성에 실패하면 마지막 유효한 경로와 작업 중 입력을 화면 상태에서 구분한다. 이전 경로를 새 장소 목록의 계산 결과로 표시하거나 저장하지 않는다.
- 저장 실패 시 `SAVE_FAILED`와 재시도 메시지를 반환한다. S7에서 열 수 있는 내용은 마지막 저장에 성공한 결과다.
