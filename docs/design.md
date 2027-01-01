---
version: alpha
name: "PULSE10"
description: "여행을 계획하고 있는 사람이 여행 몇 주 전, 핸드폰에서, 여행 동선을 짜기 막막한 상태로 쓰는 서비스. 주 과업: 사용자가 원하는 장소를 토대로 여행 동선을 짠다"
colors:
  background:               "#f8fafc"  # slate-50 · oklch(0.984 0.003 247.9)
  foreground:               "#0f172b"  # slate-900 · oklch(0.208 0.042 265.8)
  surface:                  "#ffffff"  # white
  muted-foreground:         "#45556c"  # slate-600 · oklch(0.446 0.043 257.3)
  primary:                  "#2563eb"  # blue-600 · globals.css --accent 현재 값 그대로
  on-primary:               "#ffffff"  # white
  secondary:                "#f1f5f9"  # slate-100 · oklch(0.968 0.007 247.9)
  on-secondary:             "#0f172b"  # slate-900 · oklch(0.208 0.042 265.8)
  hover-surface:            "#e2e8f0"  # slate-200 · secondary보다 한 단계 진하게
  border:                   "#e2e8f0"  # slate-200 · oklch(0.929 0.013 255.5)
  input:                    "#62748e"  # slate-500 · oklch(0.554 0.046 257.4)
  ring:                     "#2563eb"  # blue-600 · primary와 같은 값
  destructive:              "#e40016"  # red-600 · oklch(0.577 0.245 27.3)
  on-destructive:           "#ffffff"  # white
  destructive-container:    "#fef2f2"  # red-50 · oklch(0.971 0.013 17.4)
  on-destructive-container: "#bf0010"  # red-700 · oklch(0.505 0.213 27.5)
  warning:                  "#f69e00"  # amber-500 · oklch(0.769 0.188 70.1)
  on-warning:               "#020618"  # slate-950 · oklch(0.129 0.042 264.7)
  warning-container:        "#fffbeb"  # amber-50 · oklch(0.987 0.022 95.3)
  on-warning-container:     "#953d00"  # amber-800 · oklch(0.473 0.137 46.2)
  pin:                      "#e11d48"  # rose-600 · globals.css --pin 현재 값 그대로 · 핀 마커·핀 배지
  on-pin:                   "#ffffff"  # white
typography:
  # 글꼴은 globals.css의 시스템 글꼴 스택. Pretendard는 도입 결정 전이다(본문 Typography 참고).
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  heading-1:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.325
    letterSpacing: -0.015em
  heading-2:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: -0.01em
  heading-3:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0em
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
  body-sm:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0em
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, Apple SD Gothic Neo, Noto Sans KR, Segoe UI, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0.01em
rounded:
  sm: 4px
  md: 8px
  lg: 12px
  full: 9999px
spacing:
  icon-label: 4px
  label-input: 8px
  field-gap: 16px
  card-padding: 16px
  card-gap: 12px
  section-gap: 24px
  page-margin: 16px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-primary-hover:
    backgroundColor: "#1d4ed8"  # blue-700 (한 단계 진하게) · on-primary 대비 6.70:1
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-secondary-hover:
    backgroundColor: "{colors.hover-surface}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-destructive}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-disabled:
    backgroundColor: "{colors.border}"
    textColor: "{colors.muted-foreground}"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: 44px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  alert-error:
    backgroundColor: "{colors.destructive-container}"
    textColor: "{colors.on-destructive-container}"
  alert-warning:
    backgroundColor: "{colors.warning-container}"
    textColor: "{colors.on-warning-container}"
  notice:
    backgroundColor: "{colors.surface}"  # 1px border 테두리 · 핀 유지 안내 등 색 없는 안내
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
  helper-text:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.body-sm}"
  divider:
    backgroundColor: "{colors.border}"  # 1px 구분선
    height: 1px
  input-outline:
    backgroundColor: "{colors.input}"  # 입력창 테두리 선
    width: 1px
  focus-ring:
    backgroundColor: "{colors.ring}"  # 키보드 포커스 링, 요소에서 2px 띄움
    width: 2px
  day-tab:
    backgroundColor: "{colors.surface}"  # 1px border 테두리
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    typography: "{typography.label}"  # 둘째 줄 날짜는 caption
    minWidth: 88px
  day-tab-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  chip:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.full}"
    typography: "{typography.label}"
  marker:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    typography: "{typography.label}"  # 번호는 굵게(600)
    size: 28px  # 누르는 영역은 44px
  marker-pinned:
    backgroundColor: "{colors.pin}"
    textColor: "{colors.on-pin}"
    rounded: "{rounded.full}"
    typography: "{typography.label}"
  marker-new:
    backgroundColor: "{colors.foreground}"  # 마커 바깥 2px 점선, 마커에서 2px 띄움
    width: 2px
  badge-pin:
    backgroundColor: "{colors.pin}"
    textColor: "{colors.on-pin}"
    rounded: "{rounded.full}"
    typography: "{typography.caption}"
  badge-status:
    backgroundColor: "{colors.secondary}"  # 새로 추가 · 다시 계산됨
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.full}"
    typography: "{typography.caption}"
---

# PULSE10 · DESIGN.md — 화면 흐름과 디자인 규칙

> 화면을 만들 때 이 문서를 따른다. 맨 위 front matter는 값(역할 → 모양의 고정 대응), 본문은 판단(언제 쓰고 언제 쓰지 않나)이다.
>
> **상태.** 화면 흐름(S1~S7)과 버튼 이름은 [기능 명세](requirements.md)를 옮긴 것이다. 디자인 값과 규칙은 DESIGN.md 빌더로 정했다(2026-12-16). 공통 초기화 PR(`chore/app-foundation`)에서 처음 정한 날짜 탭·지도 핀·타임라인 초안과 겹치는 부분은 이 문서의 새 규칙을 우선했다. `primary`·`pin` 값은 현재 `globals.css` 값을 그대로 쓴다.
>
> **규칙의 무게.** `[필수]`는 어기면 리뷰에서 고친다. `[권장]`은 판단이 갈릴 때 따르는 기준이며, 맞추지 못하면 PR에 이유를 적는다. front matter 값, 용어집, 고정 문구는 표시가 없어도 `[필수]`다.
>
> **코드 반영 전까지.** 이 문서의 값 중 아직 코드에 없는 것은 [전환 규칙](#전환-규칙)을 따른다. 기능 PR에서는 토큰을 바꾸지 않는다.
>
> **와이어프레임 원본은 현재 저장소에 없다.** 원본을 추가하면 이 문서에서 링크하고, 원본과 다른 규칙은 원본 기준으로 고친다.

## Overview

**서비스 브리프.** 여행을 계획하고 있는 사람이 여행 몇 주 전, 핸드폰에서, 여행 동선을 짜기 막막한 상태로 쓰는 서비스. 주 과업: 사용자가 원하는 장소를 토대로 여행 동선을 짠다

**성격.** 깔끔한 · 신뢰 · 사용자중심의

### 원칙

아래 원칙은 모두 `[권장]`이다. 구체적인 `[필수]` 규칙은 각 섹션에 있다.

- 한 화면의 주인공은 하나. 만들기 전에 주인공을 먼저 정한다.
- 회색으로 구조를 짜고, 브랜드색은 행동에만, 의미색은 사건이 있을 때만.
- 위계는 크기보다 굵기와 색으로 먼저.
- 간격의 크기 순서는 정보의 층위 순서와 같다. 의심스러우면 여백을 늘린다.
- 같은 역할은 어느 화면에서든 같은 모양. 다르게 보이는 것은 다른 뜻이 있을 때만.

## 화면 흐름 (S1~S7)

```
첫 화면 ──새 여행 만들기──▶ S1   /   첫 화면 ──내 일정──▶ S7   /   S3 ──처음으로──▶ 첫 화면

S1 여행 정보 ──유효한 입력──▶ S2 장소 정하기 ──첫 동선 생성 성공──▶ S3 일정 확인
   ▲                               │
   └──── 여행 정보 다시 입력 ───────┘ (지금 여행 정보를 채운 S1, 같은 여행지면 담은 장소·핀 유지)
                                                                    │
                     ┌──────────────── 장소 편집 ───────────────────┤
                     ▼                                              │ 순서·시간 수정
               S4 장소 추가·삭제 ──재구성 성공──▶ S6 수정 결과 확인 ◀── S5 동선 직접 수정
                     ▲                                │  (다시 수정 시 직전 편집 경로로 복귀)
                     └────────────────────────────────┘
S3·S6 ──저장 성공──▶ S7 내 일정 ──카드 선택──▶ S3   /   S7 ──새 여행──▶ S1
```

| 화면 | 담당 범위 | 표시하는 장소 |
|---|---|---|
| S1 여행 정보 | F-01~F-06 | — |
| S2 장소 정하기 | F-01~F-06 | 담은 장소 전체 (`list_no` 번호) |
| S3 일정 확인 | F-07~F-11 | 선택한 날짜에 배치된 장소 (`seq` 번호) |
| S4 장소 추가·삭제 | F-07~F-11 | 담은 장소 전체 (`list_no` 번호, 새로 추가는 점선) |
| S5 동선 직접 수정 | F-12~F-17 | 선택한 날짜에 배치된 장소 (`seq` 번호) |
| S6 수정 결과 확인 | F-12~F-17 | 선택한 날짜에 배치된 장소 (`seq` 번호) |
| S7 내 일정 | F-12~F-17 | 저장한 여행 카드 |

## Voice & Copy

### 보이스

변하지 않는 서비스의 인격. 톤(상황에 따른 표정)은 바뀌어도 이 경계는 지킨다.

- 차분하게, 하지만 무심하지 않게
- 정확하게, 하지만 딱딱하지 않게
- 짧게, 하지만 다음 행동을 빼지 않게

### 문체

- `[필수]` 새로 쓰는 문구는 구어체 해요체로 쓴다. 문어체와 번역투를 쓰지 않는다.
- 지금 화면에 남은 합니다체 문구는 각 담당 범위에서 해요체로 고친다. 아래 고정 문구는 명사형이라 문체와 상관없이 그대로 쓴다.

### 용어집

한 대상에 한 이름. 쓰지 않는 말은 화면 어디에도 쓰지 않는다.

| 대상 | 쓰는 말 | 쓰지 않는 말 |
|---|---|---|
| 여행 하나 전체 | 여행 | 트립, 플랜, 프로젝트 |
| 담은 장소로 계산한 날짜별 방문 순서·시각·이동. 만들고, 다시 짜고, 직접 고치는 대상 | 동선 (동선 만들기·동선 다시 짜기·동선 직접 수정) | 루트, 코스, 경로 최적화, 라우팅 |
| 만든 동선을 날짜별로 보여 주고 저장한 결과. 확인하고 저장하는 대상 | 일정 (일정 확인·내 일정·일정을 저장했어요) | 스케줄, 플랜 |
| 사용자가 고른 방문지 | 장소 | 스팟, POI, 관광지 |
| 꼭 포함할 장소 표시 | 핀 | 즐겨찾기, 고정, 필수 |
| 여행의 하루 | N일차 | Day N, D1 |
| 교통수단 (`walk`·`subway`·`bus`·`car`) | 도보·지하철·버스·자동차 | walk, 대중교통, 차량 |

동선과 일정은 같은 데이터(`itinerary_items`)를 가리키지만 쓰임이 다르다. 계산·수정하는 행동에는 "동선", 결과를 보고 저장하는 자리에는 "일정"을 쓴다.

### 고정 문구

기능 명세와 현재 화면에서 정한 화면·버튼 이름이다. `[필수]` 이 표의 문구를 바꾸려면 기능 명세와 이 표를 같은 PR에서 함께 고친다.

| 화면 | 위치 | 문구 | 근거 |
|---|---|---|---|
| 첫 화면 | 주 버튼 | 새 여행 만들기 | 화면과 이동 |
| 첫 화면 | 보조 버튼 | 내 일정 · ○○ 여행 이어서 보기(만들던 여행이 있을 때) | 화면과 이동 |
| 첫 화면 | 맨 아래 안내(기록을 보내는 배포에서만) | 서비스 개선을 위해 익명 사용 기록을 수집합니다. | [사용 기록](analytics.md) |
| S1 | 주 버튼 | 다음: 장소 정하기 | S1 화면 |
| S2 | 검색창 아래 분류 버튼 | 관광지 · 맛집 · 카페 · 시장 | F-02 |
| S2 | 검색 결과의 추가 버튼 | 담기 | F-02 |
| S2·S4 | 사진으로 찾기 버튼과 안내 | 사진으로 장소 찾기 · 지도 앱의 장소 화면을 캡처해 넣으면 찾아서 담아 드려요. 사진은 외부 AI(Claude)로 보내 읽고, PULSE10에는 저장하지 않아요. | F-02 |
| S2·S4 | 사진 결과: 바로 담음 · 이미 담김 · 고르기 | ‘○○’ 장소를 담았어요. · ‘○○’ 장소는 이미 담겨 있어요. · 사진에서 읽은 ‘○○’ 검색 결과예요. 맞는 곳을 담아 주세요. · ○○에서 사진 속 ‘○○’ (주소) 장소를 찾지 못했어요. 이름으로 직접 검색해 보세요. | F-02 |
| S2·S4 | 사진 여러 장의 진행 · 결과 · 일부 실패 | 사진에서 장소를 찾고 있어요… (N장 중 N장 확인) · 장소 N곳을 담았어요: ‘○○’, ‘○○’ · N번째 사진: (실패 이유) | F-02 |
| S2·S4 | 사진을 10장 넘게 골랐을 때 | 사진은 한 번에 10장까지만 넣을 수 있어요. 앞의 10장만 찾고 나머지 N장은 뺐어요. | F-02 |
| S2·S4 | 담은 뒤 검색창 아래 안내(검색어와 검색 결과는 비운다) | ‘○○’ 장소를 담았어요. | F-02 |
| S2 | 주 버튼 (하단 고정) | 동선 만들기 (N곳) | F-05 |
| S2 | S1로 돌아가는 링크 | ← 여행 정보 다시 입력 | 화면과 이동 |
| S1 | 관광 시간 입력칸 (선택) | 첫날 시작 시간 · 마지막 날 종료 시간 | F-01 |
| S1 | 관광 시간을 접었을 때 제목 아래 | 비워 두면 자동으로 정해요. (넣은 값이 있으면 첫날 HH:MM부터 · 마지막 날 HH:MM까지) | F-01 |
| S1 | 관광 시간 입력칸 바로 아래 주의사항 | 비행기나 기차 시각이 아니라, 실제로 관광할 수 있는 시각을 넣어 주세요. | F-01 |
| S1 | 여행지를 바꿔 담은 장소를 비우기 전 확인 창 | 여행지를 바꿀까요? · [취소] [여행지 바꾸기] | F-01 |
| S2·S4 | 동선 계산 실패 뒤 주 버튼 | 다시 시도 | 연동 규격 `ScheduleResult` |
| S3·S6 | 장소 수 배너의 버튼 | 장소 더 담기(`too_few`) · 장소 빼기(`too_many`) | F-06 |
| S3 | 첫 화면으로 가는 링크 | ← 처음으로 | 화면과 이동 |
| S3 | S4로 가는 버튼 | 장소 추가·삭제 | 화면 이름 |
| S3 | S5로 가는 버튼 | 순서·시간 수정 | 화면과 이동 |
| S3·S6 | 주 버튼 (하단 고정) | 저장 | F-16 |
| S4 | 주 버튼 (하단 고정) | 동선 다시 짜기 | F-09 |
| S5 | 주 버튼 | 수정 완료 | 화면과 이동 |
| S6 | 보조 버튼 | 다시 수정 | 화면과 이동 |
| S7 | 빈 목록·주 버튼 | 새 여행 만들기 | F-17 |
| S3~S6 | 배지 | 핀 · 새로 추가 · 다시 계산됨 | F-04·F-09·F-13 |

화면 제목은 [화면 흐름](#화면-흐름-s1s7) 표의 이름(예: S5 동선 직접 수정)을 그대로 쓴다.

### 문구 패턴

| 순간 | 공식 | 이 서비스의 예 |
|---|---|---|
| 버튼 | 결과 동사. 버튼 문구만 읽어도 무슨 일이 일어나는지 알게 | 동선 만들기 |
| 에러 | 무슨 일 + 왜 + 어떻게 고치나 | 이동 시간을 불러오지 못했어요. 잠시 후 다시 시도해 주세요. |
| 확인 대화상자 | 제목은 질문, 본문엔 결과, 버튼은 [취소] [결과 동사] | 수정한 순서를 버릴까요? 지금까지 옮긴 순서가 사라져요. [취소] [수정 버리기] |
| 빈 상태 | 왜 비었나 + 다음 행동 | 아직 저장한 여행이 없어요. 새 여행을 만들어 보세요. |
| 진행 | 지금 무엇을 하는 중인가 + 어디까지 | 장소 5곳의 순서와 시간을 계산하고 있어요 |
| 성공 토스트 | 과거형, 짧게, 버튼 이름 그대로 | 부산 여행 일정을 저장했어요 |
| 부분 실패 | 된 것 먼저 + 안 된 것 | 장소 5곳 중 3곳으로 일정을 만들었어요. 2곳은 하루 시간 안에 넣지 못했어요. |

### 문구 금지

모두 `[필수]`다.

- "확인"·"제출" 단독 버튼 → 버튼은 결과 동사로
- 확인 창의 예/아니요 → 버튼만 읽어도 결과를 알 수 있게
- 에러 문구의 이모지와 장난 → 짜증난 순간엔 톤을 낮춘다
- 사용자를 탓하는 에러 ("잘못된 입력입니다") → 탓이 아니라 상황 설명
- placeholder를 라벨 대신 쓰기 → 입력하면 사라져 기억 부담
- 판매 말투와 빈 문장 ("~의 힘을 경험하세요") → 사용자가 할 수 있는 일을 말한다
- 번역투 ("성공적으로 완료되었습니다") → 소리 내어 읽어도 자연스럽게
- 시스템의 말 (OCR, 422, null, `NO_FEASIBLE_ROUTE` 같은 오류 코드 등) → 사용자의 언어로

## Colors

회색(neutral)으로 구조를 짜고, primary는 행동에만, 의미색은 사건이 있을 때만 쓴다.

- **색 이름:** slate·blue·red·amber·rose는 값의 계열을 가리키는 이름일 뿐이다. 이 프로젝트는 Tailwind를 쓰지 않으며, 값은 front matter의 hex가 기준이다.
- **Neutral 계열:** slate
- **Primary 계열:** blue
- **Destructive 계열:** red
- **핀 색:** rose (`pin` 역할 하나에만)

`[필수]` **primary를 쓰는 곳.** 화면당 하나의 주 행동(고정 문구의 주 버튼), 선택한 날짜 탭, 일반 장소 마커와 동선 연결선, 포커스 링에만 쓴다. 장식에는 쓰지 않는다.

`[필수]` **pin을 쓰는 곳.** 핀(`is_pinned`) 장소의 마커 채움과 `핀` 배지에만 쓴다. 오류·삭제에는 쓰지 않는다(그건 `destructive`).

### 역할 배정

컴포넌트는 아래 역할 이름만 참조한다. 값(라이트·다크)은 바뀌어도 이름은 바뀌지 않는다.

| 역할 | 라이트 | 언제 |
|---|---|---|
| `background` | slate-50 (`#f8fafc`) | 페이지 바탕, 입력창 바탕 |
| `foreground` | slate-900 (`#0f172b`) | 본문, 제목 |
| `surface` | white (`#ffffff`) | 카드, 다이얼로그, 날짜 탭, 색 없는 안내 상자 |
| `muted-foreground` | slate-600 (`#45556c`) | 캡션, 날짜, 보조 설명. 가장 어두운 표면에서도 4.5:1 |
| `primary` | blue-600 (`#2563eb`) | 화면당 하나의 주 행동, 선택한 날짜 탭, 일반 장소 마커와 동선 연결선, 포커스 링에만 쓴다. |
| `on-primary` | white (`#ffffff`) | primary 위 글자·아이콘 |
| `secondary` | slate-100 (`#f1f5f9`) | 보조 버튼 배경, 상태 배지 배경 |
| `on-secondary` | slate-900 (`#0f172b`) | secondary 위 글자 |
| `hover-surface` | slate-200 (`#e2e8f0`) | 마우스를 올린 보조 버튼·목록 항목의 배경. `secondary`보다 한 단계 진하게 |
| `border` | slate-200 (`#e2e8f0`) | 장식적 구분선, 카드 외곽, 비활성 버튼 배경 (대비 기준 예외) |
| `input` | slate-500 (`#62748e`) | 시그니파이어라서 배경과 3:1 이상 |
| `ring` | blue-600 (`#2563eb`) | 키보드 포커스 표시, 배경과 3:1 이상 |
| `destructive` | red-600 (`#e40016`) | 삭제 확인, 오류 |
| `on-destructive` | white (`#ffffff`) | destructive 버튼 위 글자 |
| `destructive-container` | red-50 (`#fef2f2`) | 오류 알림의 연한 배경 |
| `on-destructive-container` | red-700 (`#bf0010`) | 오류 알림 글자·아이콘 |
| `warning` | amber-500 (`#f69e00`) | 경고 상태의 채움 |
| `on-warning` | slate-950 (`#020618`) | 경고 채움 위 글자 |
| `warning-container` | amber-50 (`#fffbeb`) | 경고 알림의 연한 배경 (장소 수 배너) |
| `on-warning-container` | amber-800 (`#953d00`) | 경고 배경 위 글자·아이콘 |
| `pin` | rose-600 (`#e11d48`) | 핀 마커 채움, 핀 배지 |
| `on-pin` | white (`#ffffff`) | 핀 마커 번호, 핀 배지 글자 |

### 대비 검증 (WCAG 2.x)

| 글자·요소 / 배경 | 기준 | 라이트 |
|---|---|---|
| `foreground` / `background` | 4.5:1 | 17.04:1 ✓ |
| `muted-foreground` / `background` | 4.5:1 | 7.25:1 ✓ |
| `on-primary` / `primary` | 4.5:1 | 5.17:1 ✓ |
| `on-secondary` / `secondary` | 4.5:1 | 16.28:1 ✓ |
| `on-secondary` / `hover-surface` | 4.5:1 | 14.46:1 ✓ |
| `input` / `background` | 3:1 | 4.55:1 ✓ |
| `ring` / `background` | 3:1 | 4.94:1 ✓ |
| `on-destructive` / `destructive` | 4.5:1 | 4.87:1 ✓ |
| `on-destructive-container` / `destructive-container` | 4.5:1 | 5.96:1 ✓ |
| `on-warning` / `warning` | 4.5:1 | 9.42:1 ✓ |
| `on-warning-container` / `warning-container` | 4.5:1 | 6.88:1 ✓ |
| `muted-foreground` / `surface` | 4.5:1 | 7.58:1 ✓ |
| `muted-foreground` / `border` (비활성 버튼) | 4.5:1 | 6.15:1 ✓ |
| `on-pin` / `pin` | 4.5:1 | 4.70:1 ✓ |

### 의미색

- **warning** (`amber`): 장소 수가 너무 적거나 많을 때(F-06) 배너로 알려야 해서. `[필수]` 지금은 장소 수 배너에만 쓴다.
- success, info 색은 두지 않는다. 필요하면 보조 표면(`notice`) + 아이콘 + 문구로 표현한다.
- `[필수]` 상태는 색만으로 전달하지 않는다. 색 + 아이콘 + 문구를 함께 쓴다.
- `[필수]` 새 글자-배경 쌍은 대비를 계산한 뒤 위 표에 추가한다.

다크 모드는 아직 정의하지 않았다. 컴포넌트가 역할 이름만 쓰면 나중에 값 한 벌만 추가하면 된다.

### 기존 CSS 변수와의 대응

`src/app/globals.css`의 변수는 아래 역할로 옮긴다. 이름과 값은 `globals.css` 갱신 PR 하나에서 한꺼번에 바꾼다.

| 기존 변수 | 역할 | 값 |
|---|---|---|
| `--bg` | `background` | `#f6f7f9` → `#f8fafc` |
| `--surface` | `surface` | 같음 |
| `--text` | `foreground` | `#1b1f24` → `#0f172b` |
| `--text-muted` | `muted-foreground` | `#5c6670` → `#45556c` |
| `--border` | `border` | `#e1e5ea` → `#e2e8f0` |
| `--accent` | `primary` | 같음 (`#2563eb`). 이름은 갱신 PR에서 `--primary`로 바꾼다. 새 역할 `hover-surface`(회색)와 헷갈리지 않게 지금은 `--accent`를 "파랑 = primary"로 읽는다 |
| `--pin` | `pin` | 같음 (`#e11d48`) |
| `--banner-bg` | `warning-container` | `#fff7e6` → `#fffbeb` |
| `--banner-text` | `on-warning-container` | `#8a5300` → `#953d00` |

### 전환 규칙

- `[필수]` `globals.css` 갱신 PR 전까지 기존 변수 이름과 값을 그대로 쓴다(`var(--accent)`, `var(--pin)` 등). 기능 PR에서는 기존 변수의 이름과 값을 바꾸지 않는다. 그래야 기능 PR마다 색이 조금씩 바뀌지 않는다.
- `[필수]` 기존 변수에 없는 역할(예: `destructive`)이 필요하면 hex를 직접 쓰지 않고, 이 문서의 역할 이름과 값 그대로 `globals.css`에 변수를 추가한다.
- 글자 크기(13·11·15·22px), 모서리(10px), 오류 표시에 `--pin`을 쓰는 곳처럼 이 문서와 다른 기존 코드는 갱신 PR에서 맞춘다. 그 전까지 기능 PR에서 따로 고치지 않아도 된다.

## Typography

- `[필수]` **서체:** `globals.css`의 시스템 글꼴 스택(-apple-system, Apple SD Gothic Neo, Noto Sans KR 등)을 쓴다. 웹폰트를 추가하지 않는다. Pretendard는 도입 결정 전이며, 도입하려면 별도 PR에서 합의한다.
- `[필수]` **굵기:** 400 / 600 / 700만 쓴다.
- `[권장]` 위계는 크기 × 굵기 × 색의 조합. 크기를 키우기 전에 굵기와 색을 먼저.
- `[권장]` 한글은 어절 단위로 줄을 바꾼다(`word-break: keep-all`). 숫자 표·타이머·진행률은 고정폭 숫자.
- `[권장]` **본문 속 강조:** 강조는 굵기(600)로만 한다. 시각·이동 분 같은 숫자는 색을 바꾸지 않고 굵기로 구분하고, 핀 강조는 글자가 아니라 배지로 한다.

| 역할 | 크기 | 행간 | 굵기 | 자간 | 언제 |
|---|---|---|---|---|---|
| `display` | 30px | 1.2 | 700 | -0.02em | 빈 상태·랜딩의 큰 문구. 화면당 0~1개 |
| `heading-1` | 24px | 1.325 | 700 | -0.015em | 페이지 제목. 화면당 1개 |
| `heading-2` | 18px | 1.4 | 600 | -0.01em | 섹션 제목 |
| `heading-3` | 16px | 1.5 | 600 | 0em | 카드·소단락 제목 |
| `body` | 16px | 1.5 | 400 | 0em | 본문, 기본값 |
| `body-sm` | 14px | 1.5 | 400 | 0em | 보조 설명, 표, 메타 정보 |
| `label` | 14px | 1.4 | 600 | 0em | 버튼, 입력 라벨, 탭, 마커 번호 |
| `caption` | 12px | 1.4 | 400 | 0.01em | 타임스탬프, 고지, 배지 |

`[필수]` 새로 쓰는 글자 크기는 위 역할 이름으로만 쓴다. 표에 없는 크기를 새로 만들지 않는다. 색은 글자 토큰에 넣지 않고 색 역할과 조합한다.

### Icons

- `[필수]` **지금:** 아이콘 패키지를 쓰지 않는다. 아이콘 대신 글자 라벨을 쓴다(교통수단은 `버스 55분`처럼 이름 글자로). 드래그 손잡이는 현재 S5의 `⠿` 글자를 `aria-hidden`으로 쓴다.
- Lucide(`lucide-react`)는 도입 결정 전이다. 도입하려면 별도 PR에서 합의한다. 도입 뒤 기준은 아래와 같다(`[권장]`).
  - 크기는 16px / 20px / 24px만. 선 굵기는 2px, 색은 옆 글자 색(currentColor).
  - 아이콘은 라벨 옆 보조로만 쓴다. 아이콘만 있는 버튼은 보편 아이콘 + 툴팁 + 접근성 이름(aria-label).
  - 교통수단 아이콘은 이름 글자와 함께 쓴다. 드래그 손잡이는 `grip-vertical` 하나로 통일한다.

## Layout & Spacing

간격 스케일: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 (px). `[필수]` 새로 쓰는 간격은 이 밖의 값을 쓰지 않는다.

| 관계 | 토큰 | 값 |
|---|---|---|
| 아이콘 ↔ 라벨 | `icon-label` | 4px |
| 라벨 ↔ 입력창 | `label-input` | 8px |
| 필드 ↔ 필드 | `field-gap` | 16px |
| 카드 안쪽 여백 | `card-padding` | 16px |
| 카드 ↔ 카드 | `card-gap` | 12px |
| 섹션 ↔ 섹션 | `section-gap` | 24px |
| 페이지 바깥 여백 | `page-margin` | 16px |

- `[권장]` 간격의 크기 순서는 정보의 층위 순서와 같다. 위계가 다른 간격은 스케일에서 한 칸 이상 건너뛴다.
- `[권장]` 컴포넌트는 안쪽 여백만 책임진다. 형제 사이 간격은 감싸는 부모가 정한다. 시각적 덩어리 하나 = 상자 하나.
- `[필수]` **컨트롤 높이:** 44px 이상. 가로 여백만 내용에 맞추고, 같은 줄의 컨트롤은 높이가 같다.
- `[필수]` **누르는 영역:** 44px 이상. 보이는 크기가 더 작으면(지도 마커 28px 등) 누르는 영역을 따로 넓힌다.
- `[필수]` **콘텐츠 열 최대 폭:** 480px, 가운데 정렬. 배경은 화면 끝까지, 내용만 이 열 안에.
- `[권장]` **읽기 폭:** 긴 본문은 65ch(한글 한 줄 35~40자)로 제한한다.

### 화면 유형별 패턴

- 일정 확인(S3·S6): 위 날짜 탭 → 지도 → 타임라인 순서로 쌓고, 주 행동 [저장]은 하단 고정 바에 둔다. S6의 [다시 수정]은 보조 버튼.
- 장소 정하기(S2·S4): 검색창 → 담은 장소 목록, 주 행동([동선 만들기]·[동선 다시 짜기])은 하단 고정.
- 동선 직접 수정(S5): 타임라인 항목 전체를 드래그 영역으로, 손잡이는 오른쪽. 주 행동은 [수정 완료].
- 내 일정(S7): 여행 카드를 세로 한 줄 목록으로.

### 좁은 화면 (모바일 우선)

- 기준 폭은 360~480px.
- `[필수]` 좌우 여백은 16px로 고정한다.
- `[필수]` 날짜 탭이 넘치면 줄바꿈하지 않고 가로 스크롤한다.
- `[필수]` 하단 고정 바가 있으면 본문 아래에 그 높이만큼 여백을 둔다.

## Elevation & Depth

깊이는 "무엇이 위에 있나"라는 정보다. 그림자는 떠 있는 것에만, 놓인 것은 테두리와 면으로.

| 층 | 요소 | 표현 |
|---|---|---|
| 0 | 페이지 | 없음 |
| 1 | 카드 | 테두리(`border`)로 구분하고 그림자는 주지 않는다 |
| 2 | 드롭다운·팝오버 | 중간 그림자 (`0 2px 4px rgb(0 0 0 / 0.06), 0 8px 20px rgb(0 0 0 / 0.10)`) |
| 3 | 다이얼로그·시트 | 중간 그림자 + 뒤를 덮는 어두운 막 |
| 4 | 토스트 | 중간 그림자 |

다크 모드에선 그림자가 잘 보이지 않으므로 위층일수록 표면을 밝게 한다.

## Shapes

- **sm (4px):** 체크박스
- **md (8px):** 버튼, 입력창, 배너, 안내 상자, 날짜 탭
- **lg (12px):** 카드, 다이얼로그, 시트
- **full:** 칩, 아바타, 지도 마커, 모든 배지(핀·새로 추가·다시 계산됨)
- `[권장]` 같은 종류는 같은 모서리. 겹친 상자는 바깥 반지름 = 안쪽 반지름 + 사이 여백.

## Components

컴포넌트의 생김새와 동작은 [참고 시스템](#reference-system--stack)을 참고해 CSS로 직접 만든다. 여기에는 이 서비스의 판단(언제 쓰고, 언제 쓰지 않나)만 적는다. 이 섹션의 규칙은 표시가 없으면 `[필수]`다.

### 버튼 (주·보조·텍스트·위험)

- **쓸 때:** 주 버튼은 화면의 핵심 행동 하나([고정 문구](#고정-문구)의 주 버튼)에만, 하단 고정 바에 둔다. 장소 삭제·여행 삭제는 위험 버튼.
- **비활성:** `button-disabled`(배경 `border`, 글자 `muted-foreground`). 장소가 0곳일 때만 [동선 만들기]를 비활성으로 둔다. 장소 수가 적거나 많을 때는 활성으로 두고 배너로 이유를 보여 준다.
- **쓰지 않을 때:** 한 화면에 채운 버튼 두 개. 날짜 탭·마커 선택을 버튼 모양으로 만들기.

### 폼 입력

- **쓸 때:** 여행지·날짜 입력은 라벨을 항상 위에, 오류는 칸 바로 아래에. 필수 칸이 비어도 주 버튼은 누를 수 있게 두고, 누르면 빠진 칸 아래에 이유를 보여 주고 첫 칸으로 초점을 옮긴다. 선택 입력(S1 관광 시간)은 접어 두고 넣은 값이나 비워 둘 때의 결과를 제목 아래에 보여 준다. 체류 시간·지정 시각은 시간 선택기로.
- **쓰지 않을 때:** placeholder만 있고 라벨 없는 입력창. 방문 시각 입력에서 그날의 하루 범위 밖 시각을 고를 수 있게 열어 두기.

### 다이얼로그

- **쓸 때:** 되돌릴 수 없는 행동 직전: 저장한 여행 삭제, 수정한 순서 버리기, S4에서 다시 짜지 않은 변경을 버리고 나가기, S1 다시 입력에서 여행지를 바꿔 담은 장소 비우기.
- **쓰지 않을 때:** 단순 안내, 성공 알림, 장소 수 경고(배너로 대신).
- `[권장]` `window.confirm`은 버튼 문구를 바꿀 수 없어 [취소] [결과 동사] 공식을 지킬 수 없다. 새 확인 창은 `<dialog>`로 만들고, 지금 S4·S5의 `window.confirm`은 다이얼로그 컴포넌트를 만들 때 바꾼다.

### 알림·토스트·배너

- **쓸 때:** 저장 성공은 토스트로 짧게. 장소 수 경고(F-06)는 화면 위 배너(`alert-warning`)로 고정.
- 장소 수 배너(F-06)는 S3와 S6(자동 재구성 직후)에서 `place_count_status`가 `too_few`·`too_many`이고 문구가 있을 때만 표시한다. `too_few`는 [장소 더 담기], `too_many`는 [장소 빼기]로 S4에 이어진다.
- S6 핀 유지 안내(자동 재구성 결과일 때)와 일정에 넣지 못한 장소 안내는 색 없는 안내 상자(`notice`)에 문구로 보여 준다. 경고 배너를 쓰지 않는다.
- **쓰지 않을 때:** 오류를 토스트로만 알리기. 동선 계산 실패는 화면에 오류 문구와 [다시 시도]로.

### 날짜 탭 (S3·S5·S6 공통)

- **쓸 때:** 탭 이름은 `N일차`와 `MM.DD (요일)`을 함께 쓴다. 예: `1일차 12.18 (금)`. 날짜는 `start_date + (day_no - 1)`로 계산한다.
- **모양:** `day-tab`. 첫 줄 `N일차`(`label`), 둘째 줄 날짜(`caption`). 바탕 `surface`에 1px `border` 테두리, 모서리 md. 선택한 탭만 `day-tab-selected`(`primary` 바탕, `on-primary` 글자).
- 탭 수는 여행 일수(출발일과 마지막 날 포함)와 같다. 방문이 없는 날도 탭을 보여준다.
- 처음 열면 1일차를 선택한다. 탭을 바꾸면 타임라인과 지도가 같은 날짜로 함께 바뀐다.
- S5에서 항목을 끌어 탭 위에 올리면 그 탭에 `primary` 점선 바깥선을 그려 놓일 날을 보여 준다.
- 날짜 탭과 타임라인 표시 로직은 S3 담당(F-07~F-11)이 만들고 S6에서 재사용한다.
- **쓰지 않을 때:** 탭과 지도·타임라인의 날짜를 따로 바꾸기. 탭을 두 줄로 쌓기(넘치면 가로 스크롤).

### 지도 핀·마커

- **번호:** 번호 원형 마커(`marker`, 28px, 번호는 `label` 굵기). S2·S4는 담은 목록의 `list_no`, S3·S5·S6은 그날 방문 순서 `seq`를 마커에 쓴다. 목록 번호와 마커 번호는 항상 같다.
- **누르는 영역:** 마커를 누를 수 있게 만들면 누르는 영역을 44px로 넓힌다.
- **핀 장소:** 핀(`is_pinned`)인 장소의 마커는 `pin`으로 채우고(`marker-pinned`), 일반 마커는 `primary`를 쓴다. 목록·타임라인에서도 같은 장소에 `핀` 배지를 붙인다.
- **새로 추가**(S4): `added_at`이 `last_routed_at`보다 늦은 장소는 마커 바깥에 `foreground` 2px 점선(`marker-new`)을 그리고 목록에 `새로 추가` 배지를 붙인다.
- **핀이면서 새로 추가:** `pin` 채움과 점선 바깥선을 함께 쓴다. 배지는 `핀`, `새로 추가` 순서로 붙인다.
- **연결선**(S3·S6): 선택한 날짜의 마커를 `seq` 순서로 `primary` 선으로 잇는다.
- **지도 제공자**(S2·S3·S4·S6): 여행지가 국내면 카카오 지도, 해외면 Google 지도에 같은 마커·연결선 규칙으로 그린다. 국내 판정은 장소 검색과 같은 기준(`isInSouthKorea`)을 쓴다. 키가 없거나 지도를 불러오지 못하면(키 거부 포함) 좌표 배치도로 그리고, 장소 담기·일정 확인과 [저장]은 지도와 무관하게 동작한다. S2 [크게 보기]는 같은 지도를 세로가 긴 크기로 대화상자에 띄운다.
- 지도 중심은 `trips.city_lat`, `city_lng`에서 시작한다.
- **쓰지 않을 때:** 마커 번호와 목록 번호를 다르게 쓰기. 다른 날짜의 장소를 같은 지도에 표시하기.

### 타임라인

- **쓸 때:** 한 항목에 `seq` 번호 마커, 도착–체류 종료 시각(`HH:MM–HH:MM`), 체류 분, 장소 이름, 분류, 핀 배지를 한 묶음으로 표시한다.
- 항목 사이에 들어오는 구간의 교통수단과 이동 분을 표시한다. 예: `버스 55분`. 교통수단 이름: `walk` 도보, `subway` 지하철, `bus` 버스, `car` 자동차.
- 날짜 끝에 그날 총 이동시간(그날 `travel_minutes` 합)을 표시한다.
- 국내 버스·지하철 구간(출발·도착이 모두 국내인 `bus`·`subway`)이 있는 날은 총 이동시간 아래에 `caption` 크기, `text-muted` 색으로 다음 안내를 둔다: `버스·지하철 이동시간은 조회한 때의 대중교통 기준이에요. 여행 당일 시간표·배차와 다를 수 있어요.` 국내 대중교통 API가 출발 시각을 받지 않기 때문이다. 해외 대중교통은 여행 당일 출발 시각으로 조회하므로 안내하지 않는다(S3·S5·S6 공통).
- 방문하는 요일의 운영시간을 모르는 장소는 분류 아래에 분류와 같은 모양으로 `운영시간 정보가 없어요`를 표시한다(S3·S6). 휴무이거나 닫은 것으로 표현하지 않는다.
- 버스·지하철을 함께 타는 경로는 가장 오래 타는 승차 구간의 수단 하나로 표시한다([연동 규격](contracts.md#국내-대중교통)).
- 수동 수정으로 다시 계산된 항목(`recalculated`)에는 `다시 계산됨` 배지를 표시한다(S5·S6).
- 모든 시각은 여행지 현지 시각이다. 하루 범위는 동선을 만들 때 10:00~18:00부터 09:00~21:00까지 중에서 정해지며, S3·S6 여행 정보에 `하루 10:00–18:00`처럼 표시한다. 사용자가 넣은 시각이 있으면 `첫날 14:00부터`, `마지막 날 16:00까지`를 옆에 둔다. 첫날이 늦게 시작해 그날 종료를 늦췄으면 `첫날 18:30부터 21:30까지`로 쓴다.
- **쓰지 않을 때:** 그날 첫 항목 위에 구간 줄 넣기. 시각을 여행지 현지 시각이 아닌 기기 시각으로 표시하기.

### 배지 (핀·새로 추가·다시 계산됨)

- **쓸 때:** 장소 상태를 알약 모양 배지로(모서리 full, 글자 `caption`). 핀은 `pin`(`badge-pin`), 새로 추가·다시 계산됨은 회색 면(`badge-status`).
- **쓰지 않을 때:** 배지를 버튼처럼 눌리게 만들기. 한 항목에 같은 배지 두 번 붙이기.

## States

- `[권장]` 데이터 화면은 이상적·빈·로딩·부분·에러 다섯 상태를 정의한다. MVP에서 빠진 상태가 있으면 PR에 적는다.
- **빈 상태:**
  - `[필수]` 처음이라 없음(내 일정에 저장한 여행 없음): 이유 한 줄 + [새 여행 만들기].
  - `[필수]` 찾았는데 없음(장소 검색 결과 없음): 검색어를 보여주고 다른 이름으로 찾도록 안내.
  - `[필수]` 방문 없는 날짜 탭: 탭은 그대로 두고 화면별로 다음처럼 보여 준다.
    - S3: '이날은 일정이 없어요'와 [장소 추가·삭제]
    - S5: '이날은 일정이 없어요'. 항목을 끄는 중에는 '여기에 놓으면 이 날로 옮겨요'로 옮겨 놓을 자리를 알린다
    - S6: '이날은 일정이 없어요'만. 고치려면 [다시 수정]을 쓴다
- **로딩:**
  - `[권장]` 1초 미만이면 아무것도 띄우지 않는다
  - `[권장]` 화면 전체 로딩(1~10초)은 스켈레톤으로 자리를 맡고, 모듈 하나의 로딩은 스피너
  - `[권장]` 10초 이상은 진행률·단계·예상 시간을 보여준다
  - `[필수]` 로딩 중에 "없음"을 보여주지 않는다 ("없음"과 "아직 모름"은 다르다)
- **에러·부분 실패:** 모두 `[필수]`다. 실패 코드는 [연동 규격](contracts.md)의 `NO_FEASIBLE_ROUTE`·`ROUTING_UNAVAILABLE`을 따르고, 코드는 화면에 쓰지 않는다. 지도·검색·이동 제공자의 응답 원문과 환경 변수명도 화면에 쓰지 않는다. 이유와 다시 시도 방법은 한 번만 쓴다.
  - 동선 계산 실패: 마지막 유효한 일정과 담은 장소·핀을 그대로 두고, 이유 한 줄과 [다시 시도]를 보여 준다. `NO_FEASIBLE_ROUTE`는 장소 편집(S2는 담은 목록, S3 이후는 [장소 추가·삭제])으로, `ROUTING_UNAVAILABLE`은 잠시 후 [다시 시도]로 이어지게 안내한다.
  - 일정에 넣지 못한 장소가 있음: 배치된 일정을 보여 주고, 넣지 못한 장소의 수와 이름을 안내 상자(`notice`)에 알린다.
  - 수동 수정 결과가 유효하지 않음: 사용자가 바꾼 순서를 버리지 않고, 어느 항목이 왜 안 되는지 그 항목 아래에 표시한다.
  - 저장 실패: 편집 내용을 지우지 않고 오류 문구를 보여 준 뒤 [저장]을 다시 누를 수 있게 둔다.
  - 브라우저 저장소를 쓰지 못함(차단·공간 부족): 다음 화면으로 넘어가지 않고, 입력·편집 내용을 그대로 둔 채 버튼을 다시 누를 수 있게 둔다. 무엇을 못 했는지 + 원인 + 고치는 방법을 한 문단으로 알린다. 공간 부족은 이 탭의 초안이면 새 탭에서 열기, 내 일정 저장이면 사이트 데이터 정리(저장한 여행도 지워짐)를 안내한다. 문구는 `src/lib/draft-store.ts`의 `storageFailureMessage`를 쓴다.
  - 이 탭의 초안을 열 수 없음: 저장소를 읽지 못하면 원인과 [다시 시도]를, 초안이 손상됐으면 내 일정의 저장 여행은 그대로라는 점과 [새 여행 만들기]·[내 일정]을 보여 준다. 화면을 깨뜨리거나 "여행 없음"으로 보이게 하지 않는다.
- **이후 범위:** 하루 시간을 넘긴 장소에 대한 대체안 제안([날짜 늘리기] 같은 버튼, 전용 경고 배너)은 만들지 않는다. [기능 명세의 MVP 경계](requirements.md#mvp-경계)에서 이후 범위로 두었고, S3 이후에 날짜를 바꾸는 화면도 없다. 장소 수 배너(F-06)의 [장소 빼기]는 S4로 가는 이동 버튼이라 여기에 해당하지 않는다.
- `[필수]` **포커스:** `ring` 색 2px 링을 요소에서 2px 띄워 그린다(`focus-ring`). 드래그 중인 타임라인 항목과 날짜 탭에도 같은 링을 쓴다.
- `[필수]` 마우스 올림에만 정보를 숨기지 않는다(터치엔 없다). 로딩 중 버튼은 두 번 눌리지 않고 폭을 유지한다.

## Motion

모션은 상태 변화 설명·공간 관계·피드백·주의 유도에만 쓴다. 아무도 요청하지 않은 움직임은 소음이다.

- `[권장]` **지속시간:** 빠름 150ms / 보통 250ms / 느림 400ms. 반복 동작은 짧게, 퇴장은 등장보다 짧게.
- `[권장]` **곡선:** 등장은 감속, 퇴장은 가속, 화면 안 이동은 양쪽 다 천천히
- `[필수]` 운영체제의 '동작 줄이기'가 켜지면 이동과 확대를 페이드로 바꾼다. 피드백은 없애지 않는다.
- `[필수]` **금지:** 스크롤 등장 애니메이션 (섹션마다 fade-up), 저절로 반복되는 장식 움직임, 패럴랙스, 색·투명도가 출렁이는 움직임

## Reference system & stack

- `[필수]` **현재 스택:** CSS 변수(`src/app/globals.css`) + CSS Modules. `package.json`의 화면 의존성은 next·react뿐이다.
- `[필수]` **새 UI 의존성:** UI 라이브러리, CSS 프레임워크, 웹폰트, 아이콘 패키지는 기능 PR에서 설치하지 않는다. 필요하면 별도 PR에서 팀이 합의한 뒤 추가한다.
- **참고 시스템:** shadcn/ui(모양)와 Radix Primitives(키보드·포커스 동작)는 생김새와 동작을 참고만 하고 설치하지 않는다.
- **값의 원본:** 이 문서. 값을 바꿀 땐 이 문서를 먼저 고치고, [전환 규칙](#전환-규칙)에 따라 `globals.css` 갱신 PR에서 코드에 반영한다.

첫 화면 `/`(`src/app/page.tsx`)는 [새 여행 만들기](S1)와 [내 일정](S7)으로 들어가는 입구다. 이 탭에서 만들던 여행이 있으면 [○○ 여행 이어서 보기](S3)도 보여 준다. S3 일정 확인은 `/trip/review`이고, 볼 여행이 없으면 샘플 대신 새 여행 만들기·내 일정으로 안내한다.

## Do's and Don'ts

### Do

- 날짜 탭을 바꾸면 지도와 타임라인을 같은 날짜로 함께 바꾼다.
- 핀 장소는 목록·타임라인·지도 세 곳에서 같은 `pin` 표시를 쓴다.
- 다시 계산된 항목은 '다시 계산됨' 배지로 무엇이 바뀌었는지 보여 준다.
- 날짜 끝에 그날 총 이동시간을 보여 준다.

### Don't

아래 금지는 모두 `[필수]`다. 단, 스케일 밖 값은 기존 코드가 [전환 규칙](#전환-규칙)대로 갱신 PR에서 맞춰질 때까지 새로 쓰는 코드에만 적용한다.

| 금지 | 이유 |
|---|---|
| hex 값 직접 사용. 색은 항상 `var(--역할)`로 | 같은 역할 = 같은 모양 |
| 의미색을 장식에 사용 | 의미색은 약속이다 |
| 스케일 밖의 글자 크기·간격·모서리 값 (`font-size: 15px` 등) | 선택지를 줄여 일관성을 자동으로 |
| 정한 굵기 외의 굵기 | 굵기는 2~3단계만 |
| 이모지를 아이콘 대신 쓰기, 아이콘 패키지 섞기 | 아이콘은 한 세트로 |
| 놓여 있는 카드에 큰 그림자 | 그림자는 떠 있다는 말 |
| 컴포넌트에 바깥 여백 박기 | 간격은 부모가 정한다 |
| 한 화면에 채운 버튼 두 개 | 주인공은 하나 |
| 대비 계산 없이 새 글자-배경 쌍 추가 | 본문 4.5:1, UI 요소 3:1 |
| 주제와 무관한 장식 그라디언트, 배경 빛 효과 | 색은 신호다 |
| 모든 내용을 카드에 담기 | 묶음은 먼저 간격으로, 박스는 유료 구조 |
| 순서 없는 내용에 01/02/03 번호 | 거짓 시그니파이어 |
| 모든 섹션 위 대문자 라벨, 헤드라인 위 배지 | 정보 없는 위계 |
| 모든 버튼 끝에 → | 화살표는 이동할 때만 |
| 고정 문구를 화면마다 다르게 쓰기 | 같은 행동은 같은 이름 |
| 핀 색(rose)을 오류·삭제에 쓰거나, 위험 색(red)을 핀에 쓰기 | 핀은 사용자의 선택, 위험은 되돌릴 수 없는 사건이다. 섞이면 핀 장소가 오류처럼 보인다 |
| 지도 마커 번호와 목록·타임라인 번호를 다르게 매기기 | 사용자는 번호로 지도와 목록을 오간다 |
| 시각을 기기 시각으로 표시하거나 그날의 하루 범위 밖에 일정을 그리기 | 모든 시각은 여행지 현지 시각이고, 하루 범위는 여행 정보에 표시한 시간이다 |
| 사용자가 직접 바꾼 순서를 확인 없이 되돌리기 | 수동 수정은 사용자의 결정이다 |
| 드래그만으로 순서를 바꿀 수 있게 하고 위치 피드백 없이 두기 | 끌고 있는 항목과 놓일 자리가 화면에서 보여야 한다 |
