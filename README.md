# PULSE10

여행자가 가고 싶은 장소와 꼭 갈 곳을 직접 고르면, 이동시간·교통수단·운영시간을 고려해 일자별 동선을 짜 주는 모바일 우선 여행 플래너입니다. 사용자는 장소를 추가·삭제한 뒤 동선을 다시 짜거나, 방문 순서와 시각을 직접 수정하고 일정을 저장할 수 있습니다.

## 앱 실행

기술 스택은 Next.js(App Router) + TypeScript + npm입니다. Node.js 20.9 이상이 필요합니다(`node -v`로 확인).

| 명령 | 언제 실행하나 | 하는 일 |
|---|---|---|
| `npm ci` | 저장소를 처음 받았을 때, `git pull` 후 `package-lock.json`이 바뀌었을 때 | `package-lock.json`에 적힌 버전 그대로 의존성을 설치합니다. 세 사람이 같은 버전을 쓰게 됩니다. |
| `npm run dev` | 개발하면서 화면을 볼 때 | 개발 서버를 켭니다. 브라우저에서 http://localhost:3000 을 엽니다. 파일을 저장하면 화면이 자동으로 바뀌고, 끌 때는 터미널에서 `Ctrl + C`를 누릅니다. |
| `npm run typecheck` | 커밋 전에 | 타입 오류만 빠르게 검사합니다. |
| `npm test` | 커밋 전에 | `src/**/*.test.ts` 단위 테스트를 Node 내장 테스트 러너로 실행합니다(추가 패키지 없음, 외부 API 호출 없음). |
| `npm run build` | PR을 올리기 전에 | 배포용으로 빌드하며 타입 검사도 함께 합니다. 여기서 실패하면 PR에 올리지 않습니다. |

- 새 패키지는 `npm install <패키지>`로 추가하고, 바뀐 `package.json`과 `package-lock.json`을 함께 커밋합니다.
- `node_modules/`, `.next/` 같은 생성물과 `.env*` 파일은 `.gitignore`로 Git에서 제외합니다. 비밀 키는 커밋하지 않습니다.
- 첫 화면(`/`)에서 새 여행 만들기(S1)나 내 일정(S7)으로 들어갑니다. S3 일정 확인은 `/trip/review`입니다.
- 개발용 확인 화면은 따로 없습니다. 동선 다시 짜기(F-14)는 실제 화면 S3 → S4 [동선 다시 짜기] → S6에서 확인합니다. API 키 없이 볼 때는 `.env.local`에 `PLACE_SEARCH_PROVIDER=dev`와 `TRAVEL_TIME_PROVIDER=dev`를 넣고 `npm run dev`로 S1부터 진행합니다. 이 두 값은 개발 서버에서만 동작하고 운영 빌드(`npm run build` 후 `npm start`)에서는 무시됩니다. [부산 샘플](docs/examples/busan-trip.json)은 단위 테스트(`npm test`)의 공통 데이터로 씁니다.
- 오류 안내: 화면에는 무슨 일이 있었는지와 다시 시도하는 방법만 보여 줍니다. `NO_FEASIBLE_ROUTE`·`ROUTING_UNAVAILABLE` 같은 실패 코드는 코드 안에서만 구분하고, 키 이름·제공자 응답 원문 같은 자세한 원인은 서버 로그(`[travel-legs]`·`[place-search]` 등)에서 확인합니다.
- 여행지·장소 검색(F-01·F-02)은 `.env.local`의 `KAKAO_REST_API_KEY`(국내), `GOOGLE_MAPS_API_KEY`(해외, Places API (New))를 서버에서만 씁니다. 키 없이 화면을 맞춰 볼 때는 `PLACE_SEARCH_PROVIDER=dev`를 명시하면 개발용 고정 목록을 쓰고 화면에 '개발용 데이터'로 표시합니다([.env.example](.env.example) 참고).
- 국내 장소 운영시간은 동선을 만들 때 `TOUR_API_KEY`(한국관광공사 TourAPI, 서버 전용)로 찾습니다. 키가 없으면 운영시간 없이 만들고 화면에 안내합니다([연동 규격](docs/contracts.md#국내-장소-운영시간)).

### 코드 위치

| 위치 | 내용 |
|---|---|
| `src/app/` | 화면(App Router). `page.tsx`가 첫 화면 |
| `src/types/` | 공통 타입. `schema.ts`는 [데이터 스키마](docs/schema.md), `contracts.ts`는 [연동 규격](docs/contracts.md)과 필드가 같습니다. `import type { TripDraft } from "@/types"`로 불러옵니다. |
| `src/lib/place-search.ts`, `src/lib/cities.ts` | F-02 `searchPlaces`(S2·S4 공통), F-01 여행지 검색. 브라우저에서 `/api/places/search`, `/api/cities/*`를 부른다. |
| `src/lib/places/` | 제공자 선택(국내 카카오·해외 Google, `region.ts`), 운영시간 변환, 서버 전용 API 호출·캐시·호출량 제한(`server/`) |
| `src/lib/dev/dev-search-catalog.ts` | 개발·테스트 전용 장소·여행지 목록. `PLACE_SEARCH_PROVIDER=dev`일 때만 쓴다. |
| `src/lib/sample.ts` | 부산 샘플을 공통 타입으로 불러오는 `busanSample` |
| `src/lib/draft-store.ts` | 화면 사이 편집 초안(sessionStorage)과 기기 단위 사용자 ID(localStorage)의 안전한 읽기·쓰기, 초안 형식 검사(`isTripDraft`). 화면은 브라우저 저장소를 직접 쓰지 않고 이 파일을 쓴다. 쓰기는 예외 대신 `{ ok }` 결과를 돌려주므로 실패하면 다음 화면으로 넘어가지 않는다. |
| `src/lib/trip.ts` | 일차별 묶기, 날짜·시각 표시 같은 화면 공통 계산 |
| `src/lib/itinerary/` | F-05 자동 동선 계산(`plan-itinerary.ts`), F-06 장소 수 판단 연결 지점(`place-count.ts`). 화면·F-14는 `@/lib/rebuild/generate-itinerary`의 `generateItinerary`를 부른다. |
| `src/lib/routing/travel-leg.ts` | F-05·F-13·F-14 공통 `getTravelLeg`(구간 하나, 실제 출발 시각)·`getTravelLegs`(계획용 일괄 조회). 서버 `/api/travel/legs`를 부른다. 개발 서버(`npm run dev`)에서만 `sessionStorage.setItem("pulse10:dev:routing-fail", "1")`로 이동 조회 실패를 재현할 수 있다(운영 빌드에서는 무시). |
| `src/lib/routing/server/` | 이동시간 서버 전용 코드: 카카오맵 대중교통(`kakao-transit.ts`)·카카오모빌리티·Google Routes 호출, 이동수단 선택 규칙(`policy.ts`), 현지 시각→UTC(`timezone.ts`), 호출량 제한(`limits.ts`) |
| `src/lib/routing/planning-matrix.ts` | 동선 계획용 후보 구간 선택과 행렬. 장소마다 가까운 4곳만 조회해 호출량을 줄인다. |

### 이동시간 조회 (F-05·F-13·F-14)

동선 생성(S2)·재구성(S4)·수동 수정(S5)은 모두 서버 `/api/travel/legs`로 실제 이동시간을 받습니다. 키는 `.env.local`에만 두고 서버에서만 씁니다.

| 지역 | 기본 이동수단 | 필요한 키 |
|---|---|---|
| 국내 | 직선 1km 이하 도보(카카오맵 도보) → 대중교통(카카오맵 대중교통) → 자동차, 그 밖은 대중교통 → 자동차(카카오모빌리티 길찾기, 확정 구간은 미래 운행 정보로 현지 출발 시각 반영). 제공자가 경로 없음으로 답한 구간만 다음 수단으로 넘어감 | `KAKAO_REST_API_KEY`(도보·대중교통·자동차 공용) |
| 해외 | 직선 1km 이하 도보 → 대중교통 → 자동차, 그 밖은 대중교통 → 자동차(Google Routes) | `GOOGLE_MAPS_API_KEY` + Google Cloud에서 Routes API 사용 설정 |

- 국내 대중교통: 카카오맵 대중교통 API는 출발 시각을 받지 않아 조회한 때의 대중교통 기준입니다. 여행 당일 시간표·배차가 아니므로 S3·S5·S6 타임라인에서 국내 버스·지하철 구간이 있는 날에 그렇게 안내합니다. 무료 쿼터는 일 1,000건(넘으면 10원/건)이고 구간마다 1건이 듭니다.
- 다음 수단으로 넘어가는 것은 응답이 경로 없음일 때뿐입니다(목록은 [연동 규격](docs/contracts.md#국내-대중교통)). 권한(카카오 오류 `-401`·`-3` 등)·호출 한도(`-10`·`-11`, HTTP 429)·서버 오류는 요청 전체를 실패시키고 기존 일정과 입력을 그대로 둡니다. 수단을 명시한 요청(`mode: "walk"`·`"transit"`)은 다른 수단으로 바꾸지 않습니다.
- 국내 도보: 카카오맵 도보 경로 조회를 씁니다. 대중교통과 별도로 무료 쿼터 일 1,000건(넘으면 10원/건)이고, 직선 1km 이하 구간만 조회합니다.
- 키 없이 화면을 맞춰 볼 때는 `TRAVEL_TIME_PROVIDER=dev`를 명시합니다. 이때 화면에 '개발용 어림값'이 표시됩니다. 설정을 바꾸면 `npm run dev`를 다시 시작합니다.
- 이동시간 결과는 약관상 캐시하지 않습니다. 하루 과금 단위 상한(`TRAVEL_TIME_DAILY_UNITS`, 기본 5000, 모든 API 합계)과 분당 요청 제한이 있습니다. 카카오맵 대중교통·도보는 API별 하루 상한(`TRAVEL_TIME_KAKAO_TRANSIT_DAILY`·`TRAVEL_TIME_KAKAO_WALK_DAILY`, 기본 각 1000, 한국 시간 자정 초기화)을 따로 셉니다. 서버 인스턴스마다 따로 세므로, 인스턴스가 여러 개면 실제 카카오 쿼터보다 많이 부를 수 있습니다. 변수 설명은 [.env.example](.env.example)을 봅니다.
- 배포(Vercel 등 프록시 하나 뒤)할 때는 `TRAVEL_TIME_TRUSTED_PROXY_HOPS=1`을 넣습니다. 기본값 0이면 위조할 수 있는 IP 헤더를 믿지 않아 IP별 제한이 꺼지고 서버 전체 제한만 남습니다.

## 운영 배포

`main`에 PR이 머지되면 GitHub Actions([deploy-production.yml](.github/workflows/deploy-production.yml))가 타입 검사(`npm run typecheck`)와 테스트(`npm test`)를 돌리고, 둘 다 통과할 때만 Vercel 프로젝트 `pulse10`에 운영 배포합니다(https://pulse10-jade.vercel.app). 실패하면 배포하지 않고 기존 운영 버전이 그대로 남습니다.

- 빌드는 Vercel 서버에서 하므로 Vercel에 저장된 Production 환경 변수를 그대로 씁니다. 키를 바꿀 때는 Vercel 프로젝트 Settings → Environment Variables에서 바꾸고, 저장소에는 넣지 않습니다.
- 저장소 Settings → Secrets and variables → Actions에 `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`가 있어야 합니다.
- 진행 상황과 실패 원인은 저장소 Actions 탭의 `Deploy production`에서 봅니다.

## 문서

현재 저장소의 개발 문서는 아래 순서대로 읽으면 됩니다.

| 파일 | 내용 |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Claude Code에 공통으로 적용하는 작업 규칙 |
| [기능 명세](docs/requirements.md) | 화면 S1~S7, 기능 F-01~F-17과 완료 조건 |
| [데이터 스키마](docs/schema.md) | 테이블 5개와 저장·수정 규칙 |
| [연동 규격](docs/contracts.md) | 담당 범위 사이에서 주고받는 데이터와 함수 |
| [부산 여행 샘플](docs/examples/busan-trip.json) | 외부 API 없이 세 범위를 맞춰 볼 수 있는 공통 데이터 |
| [화면 흐름과 디자인 규칙](docs/design.md) | S1~S7 흐름, 디자인 토큰(색·글자·간격), 버튼 고정 문구, 날짜 탭·지도 핀·타임라인 등 컴포넌트 규칙 |
| [사용 기록](docs/analytics.md) | PostHog로 보내는 이벤트 7개와 값, 팀원 기록 빼기, 퍼널 조건 |

## 세 작업 범위

| 범위 | 브랜치 예시 | 맡는 작업 | 첫 연동 확인 |
|---|---|---|---|
| F-01~F-06 | `feat/f01-f06-trip-setup` | S1·S2, 여행 생성·장소 선택, 초기 동선 생성, 장소 수 판단 | S2에서 만든 초안을 S3에 전달 |
| F-07~F-11 | `feat/f07-f11-trip-review` | S3·S4, 일정·지도 표시, 장소 추가·삭제와 핀 변경 | S3에서 두 편집 화면으로 진입하고, S4의 수정된 초안을 재구성 기능에 전달 |
| F-12~F-17 | `feat/f12-f17-trip-edit-save` | S5·S6·S7, 수동 편집·재계산, 재구성, 저장·다시 열기 | S3·S6에서 같은 저장 기능을 호출하고 S7에서 S3을 다시 열기 |

## 함께 작업하는 순서

1. 공통 초기화 PR에서 앱 구조, 기술 스택, 환경 변수 예시, 공통 타입의 위치를 정합니다. 이 문서에서는 기능과 데이터 형태를 정하고, 기술 스택과 API 제공자는 프로젝트 초기화에서 채택합니다.
2. 최신 `main` 기준으로 각 범위의 작업 브랜치를 만들고, 부산 샘플과 [연동 규격](docs/contracts.md)을 이용해 화면과 계산 로직을 병렬로 개발합니다.
3. PR에는 담당 F-ID, 확인한 화면 또는 입력·출력, 공통 타입 변경을 적습니다. 연동 규격을 바꾸면 해당 규격을 읽거나 제공하는 담당자와 검토합니다.
4. 처음 합칠 때 부산 샘플로 S1 → S2 → S3을 확인한 뒤 S4 → S6과 S5 → S6을 각각 확인합니다. S3와 S6에서 모두 저장해 보고, S7에서 최신 저장 순서와 일정 복원을 확인합니다.

Claude Code에 처음 넣을 지시문은 `CLAUDE.md`를 읽게 한 뒤 아래처럼 맡은 범위만 골라 사용합니다.

- **F-01~F-06** — S1·S2와 초기 동선 생성을 구현해. F-02~F-04에서 제공하는 장소 편집·지도 기능을 S4에서도 재사용할 수 있게 하고, 일정 생성 결과와 장소 수 상태를 S3에 전달해. F-14에서 호출할 공통 동선 생성 함수를 연동 규격에 맞춰 제공해.
- **F-07~F-11** — 부산 샘플을 사용해 S3·S4를 구현해. S3는 날짜별 타임라인·지도·장소 수 배너를 표시하고, S4는 공통 장소 기능을 사용해 수정한 초안을 F-14에 넘겨. S3에서 F-16 저장 기능을 연결하고, S6에서 재사용할 날짜 탭과 타임라인을 제공해.
- **F-12~F-17** — 부산 샘플을 사용해 S5·S6·S7을 구현해. 다른 날로 옮기면 두 날짜의 이동시간을 재계산하고, F-14는 공통 동선 생성 함수를 재사용해. S3·S6에서 같은 저장 기능을 호출하고, S7에서 다시 열면 S3에서 이어서 편집되게 해.
