# 데이터 스키마

관계는 `users → trips → trip_places → places`이고, 한 `trip_places` 행은 방문 일정 `itinerary_items`를 0개 또는 1개 가진다. 동일 장소가 여러 여행에 담겨도 장소 정보는 공유할 수 있다. 여기의 타입은 논리 스키마다. 저장 기술은 프로젝트 초기화에서 정한다.

## users · 사용자

| 필드 | 형식 및 규칙 |
|---|---|
| `id` | UUID, 기본 키 |
| `created_at` | 타임스탬프 |

MVP 명세에 로그인 방식은 정해져 있지 않다. 기기 단위 익명 사용자로 시작할 수 있으며, 목록·조회·저장은 해당 사용자 소유의 여행으로 범위를 제한한다. 서버 저장을 채택하면 요청 본문으로 전달된 `user_id`만으로 권한을 판단하지 않는다.

## trips · 여행

| 필드 | 형식 및 규칙 |
|---|---|
| `id`, `user_id` | UUID PK, `users.id` FK |
| `city_name`, `city_lat`, `city_lng` | 여행지 이름과 지도 중심 좌표 |
| `start_date`, `end_date` | 현지 날짜 YYYY-MM-DD, 종료일은 시작일 이상 |
| `party_size` | 정수, 1 이상 |
| `day_start_time`, `day_end_time` | 현지 시각 HH:MM. 동선을 만들기 전에는 10:00과 18:00, 만들 때 10:00~18:00 / 10:00~19:00 / 09:00~19:00 / 09:00~20:00 / 09:00~21:00 중 하나로 정한다 |
| `first_day_start_time`, `last_day_end_time` | 사용자가 넣은 첫날 관광 시작·마지막 날 관광 종료 현지 시각 HH:MM. 넣지 않으면 null(이전 저장본에는 필드가 없을 수 있음). 값이 있으면 그날은 `day_start_time`·`day_end_time` 대신 쓴다 |
| `place_count_status` | `ok` / `too_few` / `too_many`. 초기 초안의 기본 표현은 `ok` |
| `place_count_message` | AI가 반환한 배너 문구, 표시할 문구가 없으면 null |
| `last_routed_at` | 마지막 자동 생성·재구성 성공 시각, 생성 전에는 null |
| `saved_at` | 마지막 저장 성공 시각, 저장 전에는 null |
| `created_at`, `updated_at` | 생성 및 최종 변경 타임스탬프 |

## places · 지도 장소 정보

| 필드 | 형식 및 규칙 |
|---|---|
| `id` | UUID, 기본 키 |
| `provider_place_id` | 지도 API의 식별자, 단일 제공자 기준 고유 |
| `name`, `category`, `address` | 문자열 |
| `lat`, `lng` | 숫자, 위도·경도 |
| `opening_hours` | 요일별 운영시간 JSON. 예시 형태는 [공통 샘플](examples/busan-trip.json)에 따른다. 알려진 휴무일은 빈 배열, 정보가 없는 요일은 키 생략, 전체 정보가 없으면 null. 시간 범위는 `opens_at`과 `closes_at`을 쓰며, 자정을 넘는 범위는 자정에서 나눠 표준화한다. 국내 장소는 동선을 계산할 때 여행 날짜에 맞춰 채운다([연동 규격](contracts.md#국내-장소-운영시간)). |
| `fetched_at` | 지도 정보 조회 타임스탬프 |

## trip_places · 여행에 담은 장소

| 필드 | 형식 및 규칙 |
|---|---|
| `id` | UUID, 기본 키 |
| `trip_id`, `place_id` | 각각 `trips.id`, `places.id` FK. 쌍은 고유 |
| `list_no` | 1부터 시작하는 목록·마커 표시 순서 |
| `is_pinned` | 불리언, 기본 false |
| `added_at` | 담은 시각. `last_routed_at`이 존재하고 그보다 늦으면 ‘새로 추가’ |

`list_no`는 담은 목록의 번호이며 방문 순서는 `itinerary_items.seq`로 관리한다. 장소를 삭제하면 그 여행의 연결 행과 해당 일정 항목을 초안에서 함께 제거한다. 다른 여행의 장소 연결과 장소 원본은 유지한다.

## itinerary_items · 방문 일정 항목

| 필드 | 형식 및 규칙 |
|---|---|
| `id` | UUID, 기본 키 |
| `trip_id`, `trip_place_id` | 같은 여행의 `trips.id`, `trip_places.id` FK. `trip_place_id`는 고유 |
| `day_no`, `seq` | 1부터 시작하는 여행 일차와 그날 방문 순서. `trip_id, day_no, seq` 조합은 고유 |
| `arrive_time`, `stay_minutes` | 현지 도착 시각 HH:MM, 양의 정수 체류 분. 체류 종료는 그날의 하루 시간 이내 |
| `travel_mode`, `travel_minutes` | 바로 앞 장소에서 현재 항목까지의 교통수단과 이동 분. 모드는 `walk` / `subway` / `bus` / `car`. 그날 첫 항목은 두 값 모두 null |
| `recalculated` | 수동 수정 후 다시 계산된 항목 여부, 기본 false |

여행 제목·일수·담은 장소 수·핀 수·하루 총 이동시간·새로 추가 여부는 조회할 때 계산한다. S7의 장소 수는 담은 목록의 수다. 당일 총 이동시간은 그날 각 항목의 `travel_minutes` 합이다.

## 쓰기 규칙

- 자동 생성·재구성에 성공하면 초안의 일정 항목 전체를 교체하고 `last_routed_at`과 장소 수 상태를 갱신한다. 유효한 결과가 없으면 기존 일정 결과를 보존한다. 핀이 꺼진 장소는 배치에서 빠질 수 있고, 담은 목록에는 그대로 남는다.
- 수동 수정은 영향받은 날짜만 갱신한다. 날짜를 넘겨 이동하면 두 날 모두 `seq`를 재부여하고 구간 이동과 도착 시각을 재계산한다. `last_routed_at`은 자동 생성·재구성 시각을 유지한다.
- 편집은 초안에서 이루어지고 F-16을 누를 때 여행·장소 연결·일정 항목을 한 번에 확정한다. 같은 여행 ID를 재저장할 때는 한 카드만 유지한다. 중간 실패 시 이전 저장 내용과 `saved_at`을 보존한다.
- S2에서 여행 정보를 다시 입력할 때(F-01), 같은 여행지에서 기간·첫날과 마지막 날 시각·인원만 바꾸면 여행 ID와 `trip_places`(목록 순서·핀·`added_at`)를 유지한다. 기간이나 첫날·마지막 날 시각이 바뀌면 이전 결과가 새 조건과 맞지 않으므로 초안의 `itinerary_items`를 비우고 `last_routed_at`을 null, 장소 수 상태를 `ok`/null로 되돌린다. 인원만 바뀌면 일정 결과를 그대로 둔다. 여행지를 바꾸면 사용자 확인 뒤 장소가 빈 새 여행(새 여행 ID)으로 시작한다. 어느 경우든 저장본은 F-16 전까지 바뀌지 않는다.
- F-17은 해당 사용자의 `saved_at`이 있는 저장본을 최신순으로 표시한다. 새 초안과 기존 저장본을 편집 중인 값은 저장 버튼을 누르기 전까지 이 목록을 바꾸지 않는다.
