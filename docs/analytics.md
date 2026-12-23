# 사용 기록 (PostHog)

화면은 `track(이벤트, 값)`(`@/lib/analytics/track`)만 부른다. 이벤트와 값은 `src/lib/analytics/events.ts`에 정한다. 버튼을 누른 때가 아니라 성공한 때 보낸다.

| 이벤트 | 언제 | 값 |
|---|---|---|
| `page_viewed` | 화면에 들어옴 | `screen`(home, S1~S7) |
| `trip_info_submitted` | S1을 마치고 S2로 감 | `city`, `is_domestic`, `nights`, `party_size` |
| `place_added` | S2에서 장소를 담음 | `place_count` |
| `route_generated` | S2 '동선 만들기'의 성공·실패 | `success`, `is_domestic`, `place_count`, `excluded_count`, `failure_reason` |
| `itinerary_edited` | S4 다시 짜기 성공, S5에서 바꾸고 '수정 완료' | `edit_type`(`rebuild`, `manual`) |
| `itinerary_saved` | S3·S6 저장 성공 | `place_count`, `day_count` |
| `saved_trip_opened` | S7에서 저장한 일정을 엶 | `minutes_since_saved` |

- `page_viewed`를 뺀 모든 이벤트에 `trip_id`가 있다. 모든 이벤트에 `is_team`과 유입 경로(`$referrer`, `utm_source` 등)가 붙는다.
- 사용자는 기기별 익명 ID(`pulse10:user-id`)로 구분한다. 장소 이름·여행 날짜·오류 문구는 보내지 않는다. 자동 수집과 화면 녹화는 끈다.

## 집계할 때

- **팀원 기록 빼기:** 모든 화면에 `is_team = false` 조건을 건다. 팀원은 배포 주소에 `?team=1`을 붙여 한 번 들어온다(브라우저마다 한 번, `?team=0`이면 풀림). `localhost`는 자동으로 팀원 기록이다.
- **전체 퍼널:** `page_viewed` → `trip_info_submitted` → `place_added` → `route_generated`(`success = true`) → `itinerary_saved`
- **가설 퍼널:** `route_generated`(`success = true`) → `saved_trip_opened`(`minutes_since_saved > 60`), 제한 시간 7일
- **홍보 링크:** 채널마다 `?utm_source=이름`을 붙이면 유입 경로를 나눠 볼 수 있다.
