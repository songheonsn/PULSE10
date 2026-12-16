---
version: alpha
name: "PULSE10"
description: "여행을 계획하고 있는 사람이 여행 몇 주 전, 핸드폰에서, 여행 동선을 짜기 막막한 상태로 쓰는 서비스. 주 과업: 사용자가 원하는 장소를 토대로 여행 동선을 짠다"
colors:
  background:               "#f8fafc"  # slate-50 · oklch(0.984 0.003 247.9)
  foreground:               "#0f172b"  # slate-900 · oklch(0.208 0.042 265.8)
  surface:                  "#ffffff"  # white
  muted-foreground:         "#45556c"  # slate-600 · oklch(0.446 0.043 257.3)
  primary:                  "#155dfc"  # blue-600 · oklch(0.546 0.245 262.9)
  on-primary:               "#ffffff"  # white
  secondary:                "#f1f5f9"  # slate-100 · oklch(0.968 0.007 247.9)
  on-secondary:             "#0f172b"  # slate-900 · oklch(0.208 0.042 265.8)
  accent:                   "#f1f5f9"  # slate-100 · oklch(0.968 0.007 247.9)
  border:                   "#e2e8f0"  # slate-200 · oklch(0.929 0.013 255.5)
  input:                    "#62748e"  # slate-500 · oklch(0.554 0.046 257.4)
  ring:                     "#155dfc"  # blue-600 · oklch(0.546 0.245 262.9)
  destructive:              "#e40016"  # red-600 · oklch(0.577 0.245 27.3)
  on-destructive:           "#ffffff"  # white
  destructive-container:    "#fef2f2"  # red-50 · oklch(0.971 0.013 17.4)
  on-destructive-container: "#bf0010"  # red-700 · oklch(0.505 0.213 27.5)
  warning:                  "#f69e00"  # amber-500 · oklch(0.769 0.188 70.1)
  on-warning:               "#020618"  # slate-950 · oklch(0.129 0.042 264.7)
  warning-container:        "#fffbeb"  # amber-50 · oklch(0.987 0.022 95.3)
  on-warning-container:     "#953d00"  # amber-800 · oklch(0.473 0.137 46.2)
  pin:                      "#ec003f"  # rose-600 · oklch(0.586 0.253 17.6) · 핀 마커·핀 배지
  on-pin:                   "#ffffff"  # white
typography:
  display:
    fontFamily: "Pretendard"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  heading-1:
    fontFamily: "Pretendard"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.325
    letterSpacing: -0.015em
  heading-2:
    fontFamily: "Pretendard"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: -0.01em
  heading-3:
    fontFamily: "Pretendard"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: 0em
  body:
    fontFamily: "Pretendard"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
  body-sm:
    fontFamily: "Pretendard"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
  label:
    fontFamily: "Pretendard"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: 0em
  caption:
    fontFamily: "Pretendard"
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
    backgroundColor: "#1447e6"  # blue-700 (한 단계 진하게)
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-secondary-hover:
    backgroundColor: "{colors.accent}"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-destructive}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: 44px
  card:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  dialog:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  alert-error:
    backgroundColor: "{colors.destructive-container}"
    textColor: "{colors.on-destructive-container}"
  alert-warning:
    backgroundColor: "{colors.warning-container}"
    textColor: "{colors.on-warning-container}"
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
    backgroundColor: "{colors.ring}"  # 키보드 포커스 링
    width: 2px
  chip:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.full}"
    typography: "{typography.label}"
  marker:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    typography: "{typography.caption}"
  marker-pinned:
    backgroundColor: "{colors.pin}"
    textColor: "{colors.on-pin}"
    rounded: "{rounded.full}"
  badge-pin:
    backgroundColor: "{colors.pin}"
    textColor: "{colors.on-pin}"
    rounded: "{rounded.full}"
    typography: "{typography.caption}"
---

# PULSE10 · DESIGN.md — 화면 흐름과 디자인 규칙

> 화면을 만들 때 이 문서를 따른다. 맨 위 front matter는 값(역할 → 모양의 고정 대응), 본문은 판단(언제 쓰고 언제 쓰지 않나)이다.
>
> **상태.** 화면 흐름(S1~S7)은 [기능 명세](requirements.md)를 옮긴 것이다. 디자인 값과 규칙은 DESIGN.md 빌더로 정했다(2026-12-16). 공통 초기화 PR(`chore/app-foundation`)에서 처음 정한 날짜 탭·지도 핀·타임라인 초안과 겹치는 부분은 이 문서의 새 규칙을 우선했다.
>
> **와이어프레임 원본은 현재 저장소에 없다.** 원본을 추가하면 이 문서에서 링크하고, 원본과 다른 규칙은 원본 기준으로 고친다.

## Overview

**서비스 브리프.** 여행을 계획하고 있는 사람이 여행 몇 주 전, 핸드폰에서, 여행 동선을 짜기 막막한 상태로 쓰는 서비스. 주 과업: 사용자가 원하는 장소를 토대로 여행 동선을 짠다

**성격.** 깔끔한 · 신뢰 · 사용자중심의

### 원칙

- 한 화면의 주인공은 하나. 만들기 전에 주인공을 먼저 정한다.
- 회색으로 구조를 짜고, 브랜드색은 행동에만, 의미색은 사건이 있을 때만.
- 위계는 크기보다 굵기와 색으로 먼저.
- 간격의 크기 순서는 정보의 층위 순서와 같다. 의심스러우면 여백을 늘린다.
- 같은 역할은 어느 화면에서든 같은 모양. 다르게 보이는 것은 다른 뜻이 있을 때만.

## 화면 흐름 (S1~S7)

```
S1 여행 정보 ──유효한 입력──▶ S2 장소 정하기 ──첫 동선 생성 성공──▶ S3 일정 확인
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

- 구어체 해요체로 통일한다. 문어체와 번역투를 쓰지 않는다.

### 용어집

한 대상에 한 이름. 쓰지 않는 말은 화면 어디에도 쓰지 않는다.

| 대상 | 쓰는 말 | 쓰지 않는 말 |
|---|---|---|
| 여행 하나 전체 | 여행 | 트립, 플랜, 프로젝트 |
| 날짜별 방문 순서와 시각 | 일정 | 스케줄, 루트, 코스 |
| 장소 사이 이동 흐름 | 동선 | 경로 최적화, 라우팅 |
| 사용자가 고른 방문지 | 장소 | 스팟, POI, 관광지 |
| 꼭 포함할 장소 표시 | 핀 | 즐겨찾기, 고정, 필수 |
| 여행의 하루 | N일차 | Day N, D1 |
| 교통수단 (`walk`·`subway`·`bus`·`car`) | 도보·지하철·버스·자동차 | walk, 대중교통, 차량 |

### 문구 패턴

| 순간 | 공식 | 이 서비스의 예 |
|---|---|---|
| 버튼 | 결과 동사. 버튼 문구만 읽어도 무슨 일이 일어나는지 알게 | 일정 만들기 |
| 에러 | 무슨 일 + 왜 + 어떻게 고치나 | 이동 시간을 불러오지 못했어요. 잠시 후 다시 시도해 주세요. |
| 확인 대화상자 | 제목은 질문, 본문엔 결과, 버튼은 [취소] [결과 동사] | 수정한 순서를 버릴까요? [수정 버리기] [계속 수정] |
| 빈 상태 | 왜 비었나 + 다음 행동 | 아직 저장한 여행이 없어요. 새 여행을 만들어 보세요. |
| 진행 | 지금 무엇을 하는 중인가 + 어디까지 | 장소 5곳의 순서와 시간을 계산하고 있어요 |
| 성공 토스트 | 과거형, 짧게, 버튼 이름 그대로 | 부산 여행 일정을 저장했어요 |
| 부분 실패 | 된 것 먼저 + 안 된 것 + 그것만 다시 | 2곳은 11:00~17:00 안에 넣지 못했어요. 날짜를 늘리거나 장소를 빼 주세요. |

### 문구 금지

- "확인"·"제출" 단독 버튼 → 버튼은 결과 동사로
- 확인 창의 예/아니요 → 버튼만 읽어도 결과를 알 수 있게
- 에러 문구의 이모지와 장난 → 짜증난 순간엔 톤을 낮춘다
- 사용자를 탓하는 에러 ("잘못된 입력입니다") → 탓이 아니라 상황 설명
- placeholder를 라벨 대신 쓰기 → 입력하면 사라져 기억 부담
- 판매 말투와 빈 문장 ("~의 힘을 경험하세요") → 사용자가 할 수 있는 일을 말한다
- 번역투 ("성공적으로 완료되었습니다") → 소리 내어 읽어도 자연스럽게
- 시스템의 말 (OCR, 422, null 등) → 사용자의 언어로

## Colors

회색(neutral)으로 구조를 짜고, primary는 행동에만, 의미색은 사건이 있을 때만 쓴다.

- **Neutral 계열:** Tailwind `slate`
- **Primary 계열:** Tailwind `blue`
- **Destructive 계열:** Tailwind `red`
- **핀 색:** Tailwind `rose` (`pin` 역할 하나에만)

**primary를 쓰는 곳.** 화면당 하나의 주 행동(일정 만들기·저장하기), 선택한 날짜 탭, 일반 장소 마커와 동선 연결선, 포커스 링에만 쓴다. 장식에는 쓰지 않는다.

**pin을 쓰는 곳.** 핀(`is_pinned`) 장소의 마커 채움과 `핀` 배지에만 쓴다. 오류·삭제에는 쓰지 않는다(그건 `destructive`).

### 역할 배정

컴포넌트는 아래 역할 이름만 참조한다. 값(라이트·다크)은 바뀌어도 이름은 바뀌지 않는다.

| 역할 | 라이트 | 언제 |
|---|---|---|
| `background` | slate-50 (`#f8fafc`) | 페이지 바탕 |
| `foreground` | slate-900 (`#0f172b`) | 본문, 제목 |
| `surface` | white (`#ffffff`) | 카드, 차분한 영역 |
| `muted-foreground` | slate-600 (`#45556c`) | 캡션, 날짜, 보조 설명. 가장 어두운 표면에서도 4.5:1 |
| `primary` | blue-600 (`#155dfc`) | 화면당 하나의 주 행동(일정 만들기·저장하기), 선택한 날짜 탭, 일반 장소 마커와 동선 연결선, 포커스 링에만 쓴다. |
| `on-primary` | white (`#ffffff`) | primary 위 글자·아이콘 |
| `secondary` | slate-100 (`#f1f5f9`) | 보조 버튼 배경 (대개 연한 회색) |
| `on-secondary` | slate-900 (`#0f172b`) | secondary 위 글자 |
| `accent` | slate-100 (`#f1f5f9`) | hover·하이라이트 배경. 선택 상태보다 연하게 |
| `border` | slate-200 (`#e2e8f0`) | 장식적 구분선, 카드 외곽 (대비 기준 예외) |
| `input` | slate-500 (`#62748e`) | 시그니파이어라서 배경과 3:1 이상 |
| `ring` | blue-600 (`#155dfc`) | 키보드 포커스 표시, 배경과 3:1 이상 |
| `destructive` | red-600 (`#e40016`) | 삭제 확인, 오류 |
| `on-destructive` | white (`#ffffff`) | destructive 버튼 위 글자 |
| `destructive-container` | red-50 (`#fef2f2`) | 오류 알림의 연한 배경 |
| `on-destructive-container` | red-700 (`#bf0010`) | 오류 알림 글자·아이콘 |
| `warning` | amber-500 (`#f69e00`) | 경고 상태의 채움 |
| `on-warning` | slate-950 (`#020618`) | 경고 채움 위 글자 |
| `warning-container` | amber-50 (`#fffbeb`) | 경고 알림의 연한 배경 (장소 수 배너) |
| `on-warning-container` | amber-800 (`#953d00`) | 경고 배경 위 글자·아이콘 |
| `pin` | rose-600 (`#ec003f`) | 핀 마커 채움, 핀 배지 |
| `on-pin` | white (`#ffffff`) | 핀 마커 번호, 핀 배지 글자 |

### 대비 검증 (WCAG 2.x)

| 글자·요소 / 배경 | 기준 | 라이트 |
|---|---|---|
| `foreground` / `background` | 4.5:1 | 17.04:1 ✓ |
| `muted-foreground` / `background` | 4.5:1 | 7.25:1 ✓ |
| `on-primary` / `primary` | 4.5:1 | 5.25:1 ✓ |
| `on-secondary` / `secondary` | 4.5:1 | 16.28:1 ✓ |
| `input` / `background` | 3:1 | 4.55:1 ✓ |
| `ring` / `background` | 3:1 | 5.01:1 ✓ |
| `on-destructive` / `destructive` | 4.5:1 | 4.87:1 ✓ |
| `on-destructive-container` / `destructive-container` | 4.5:1 | 5.96:1 ✓ |
| `on-warning` / `warning` | 4.5:1 | 9.42:1 ✓ |
| `on-warning-container` / `warning-container` | 4.5:1 | 6.88:1 ✓ |
| `muted-foreground` / `surface` | 4.5:1 | 7.58:1 ✓ |
| `on-pin` / `pin` | 4.5:1 | 4.53:1 ✓ (경계값, 마커 번호는 굵게) |

### 의미색

- **warning** (`amber`): 장소 수가 너무 적거나 많을 때(F-06)와 11:00~17:00 안에 못 넣은 장소가 있을 때 배너로 알려야 해서
- success, info 색은 두지 않는다. 필요하면 보조 표면 + 아이콘 + 문구로 표현한다.
- 상태는 색만으로 전달하지 않는다. 색 + 아이콘 + 문구를 함께 쓴다.
- 새 글자-배경 쌍은 대비를 계산한 뒤 위 표에 추가한다.

다크 모드는 아직 정의하지 않았다. 컴포넌트가 역할 이름만 쓰면 나중에 값 한 벌만 추가하면 된다.

### 기존 CSS 변수와의 대응

`src/app/globals.css`의 변수는 아래 역할로 옮긴다. 값은 이 문서가 원본이며, 코드에 아직 반영하지 않은 값은 코드 쪽을 고친다.

| 기존 변수 | 역할 | 비고 |
|---|---|---|
| `--bg` | `background` | |
| `--surface` | `surface` | |
| `--text` | `foreground` | |
| `--text-muted` | `muted-foreground` | |
| `--border` | `border` | |
| `--accent` | `primary` | `#2563eb` → `#155dfc` |
| `--pin` | `pin` | `#e11d48` → `#ec003f` |
| `--banner-bg` | `warning-container` | |
| `--banner-text` | `on-warning-container` | |

## Typography

- **서체:** Pretendard — Inter 기반 라틴 + 본고딕 계열 한글. 사실상의 기본값. 다른 웹폰트를 추가하지 않는다.
- **굵기:** 400 / 600 / 700만 쓴다.
- 위계는 크기 × 굵기 × 색의 조합. 크기를 키우기 전에 굵기와 색을 먼저.
- 한글은 어절 단위로 줄을 바꾼다. 숫자 표·타이머·진행률은 고정폭 숫자.
- **본문 속 강조:** 강조는 굵기(600)로만 한다. 시각·이동 분 같은 숫자는 색을 바꾸지 않고 굵기로 구분하고, 핀 강조는 글자가 아니라 배지로 한다.

| 역할 | 크기 | 행간 | 굵기 | 자간 | 언제 |
|---|---|---|---|---|---|
| `display` | 30px | 1.2 | 700 | -0.02em | 빈 상태·랜딩의 큰 문구. 화면당 0~1개 |
| `heading-1` | 24px | 1.325 | 700 | -0.015em | 페이지 제목. 화면당 1개 |
| `heading-2` | 18px | 1.4 | 600 | -0.01em | 섹션 제목 |
| `heading-3` | 16px | 1.5 | 600 | 0em | 카드·소단락 제목 |
| `body` | 16px | 1.5 | 400 | 0em | 본문, 기본값 |
| `body-sm` | 14px | 1.5 | 400 | 0em | 보조 설명, 표, 메타 정보 |
| `label` | 14px | 1.4 | 600 | 0em | 버튼, 입력 라벨, 탭 |
| `caption` | 12px | 1.4 | 400 | 0.01em | 타임스탬프, 고지 |

글자 크기는 위 역할 이름으로만 쓴다. 표에 없는 크기를 임의로 쓰지 않는다. 색은 글자 토큰에 넣지 않고 색 역할과 조합한다.

### Icons

- **라이브러리:** Lucide (`lucide-react`)만 쓴다. 다른 아이콘 패키지를 설치하지 않는다.
- **크기:** 16px / 20px / 24px만.
- 선 굵기는 2px, 색은 지정하지 않고 옆 글자 색을 따른다(currentColor).
- 아이콘은 라벨 옆 보조로만 쓴다. 아이콘만 있는 버튼은 보편 아이콘 + 툴팁 + 접근성 이름(aria-label).
- 교통수단은 도보·지하철·버스·자동차 아이콘을 쓰되 이름 글자를 함께 쓴다.
- 드래그 손잡이는 `grip-vertical` 하나로 통일한다.

## Layout & Spacing

간격 스케일: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 (px). 이 밖의 값은 쓰지 않는다.

| 관계 | 토큰 | 값 |
|---|---|---|
| 아이콘 ↔ 라벨 | `icon-label` | 4px |
| 라벨 ↔ 입력창 | `label-input` | 8px |
| 필드 ↔ 필드 | `field-gap` | 16px |
| 카드 안쪽 여백 | `card-padding` | 16px |
| 카드 ↔ 카드 | `card-gap` | 12px |
| 섹션 ↔ 섹션 | `section-gap` | 24px |
| 페이지 바깥 여백 | `page-margin` | 16px |

- 간격의 크기 순서는 정보의 층위 순서와 같다. 위계가 다른 간격은 스케일에서 한 칸 이상 건너뛴다.
- 컴포넌트는 안쪽 여백만 책임진다. 형제 사이 간격은 감싸는 부모가 정한다. 시각적 덩어리 하나 = 상자 하나.
- **컨트롤 높이:** 44px로 고정하고 가로 여백만 내용에 맞춘다. 같은 줄의 컨트롤은 높이가 같다.
- 누르는 영역은 최소 24px(WCAG 2.5.8), 터치 화면에선 44px 안팎. 보이는 크기와 누르는 크기를 분리한다.
- **컨테이너 최대 폭:** 768px. 배경은 화면 끝까지, 내용만 컨테이너 안에.
- **읽기 폭:** 긴 본문은 65ch(한글 한 줄 35~40자)로 제한한다.

### 화면 유형별 패턴

- 일정 확인(S3·S6): 위 날짜 탭 → 지도 → 타임라인 순서로 쌓고, 주 행동(저장하기)은 하단 고정 바에 둔다.
- 장소 정하기(S2·S4): 검색창 → 담은 장소 목록, 주 행동(일정 만들기)은 하단 고정.
- 동선 직접 수정(S5): 타임라인 항목 전체를 드래그 영역으로, 손잡이는 오른쪽.
- 내 일정(S7): 여행 카드를 세로 한 줄 목록으로.

### 좁은 화면 (모바일 우선)

- 기준 폭은 360~480px, 콘텐츠 열은 최대 480px로 가운데 정렬한다.
- 좌우 여백은 16px로 고정한다.
- 날짜 탭이 넘치면 줄바꿈하지 않고 가로 스크롤한다.
- 터치 영역은 44px 이상.
- 하단 고정 바가 있으면 본문 아래에 그 높이만큼 여백을 둔다.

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

- **sm (4px):** 체크박스, 배지
- **md (8px):** 버튼, 입력창, 배너
- **lg (12px):** 카드, 다이얼로그, 시트
- **full:** 칩, 아바타, 지도 마커, 상태 배지(핀·새로 추가·다시 계산됨)
- 같은 종류는 같은 모서리. 겹친 상자는 바깥 반지름 = 안쪽 반지름 + 사이 여백.

## Components

컴포넌트의 생김새와 동작은 기준 시스템에서 빌린다. 여기에는 이 서비스의 판단(언제 쓰고, 언제 쓰지 않나)만 적는다.

### 버튼 (주·보조·텍스트·위험)

- **쓸 때:** 주 버튼은 화면의 핵심 행동 하나(일정 만들기·저장하기)에만, 하단 고정 바에 둔다. 장소 삭제·여행 삭제는 위험 버튼.
- **쓰지 않을 때:** 한 화면에 채운 버튼 두 개. 날짜 탭·마커 선택을 버튼 모양으로 만들기.

### 폼 입력

- **쓸 때:** 여행지·날짜 입력은 라벨을 항상 위에, 오류는 칸 바로 아래에. 체류 시간·지정 시각은 시간 선택기로.
- **쓰지 않을 때:** placeholder만 있고 라벨 없는 입력창. 11:00~17:00 밖 시각을 고를 수 있게 열어 두기.

### 다이얼로그

- **쓸 때:** 되돌릴 수 없는 행동 직전: 저장한 여행 삭제, 수정한 순서 버리기.
- **쓰지 않을 때:** 단순 안내, 성공 알림, 장소 수 경고(배너로 대신).

### 알림·토스트·배너

- **쓸 때:** 저장 성공은 토스트로 짧게. 장소 수 경고(F-06)·하루에 못 넣은 장소는 화면 위 배너(`alert-warning`)로 고정.
- **쓰지 않을 때:** 오류를 토스트로만 알리기. 동선 계산 실패는 배너와 '다시 시도' 버튼으로.
- 장소 수 배너(F-06)는 `place_count_status`가 `too_few`·`too_many`이고 문구가 있을 때만 표시한다.

### 날짜 탭 (S3·S5·S6 공통)

- **쓸 때:** 탭 이름은 `N일차`와 `MM.DD (요일)`을 함께 쓴다. 예: `1일차 12.18 (금)`. 날짜는 `start_date + (day_no - 1)`로 계산한다.
- 탭 수는 여행 일수(출발일과 마지막 날 포함)와 같다. 방문이 없는 날도 탭을 보여준다.
- 처음 열면 1일차를 선택한다. 선택한 탭만 `primary`. 탭을 바꾸면 타임라인과 지도가 같은 날짜로 함께 바뀐다.
- 날짜 탭과 타임라인 표시 로직은 S3 담당(F-07~F-11)이 만들고 S6에서 재사용한다.
- **쓰지 않을 때:** 탭과 지도·타임라인의 날짜를 따로 바꾸기. 탭을 두 줄로 쌓기(넘치면 가로 스크롤).

### 지도 핀·마커

- **번호:** 번호 원형 마커(`marker`). S2·S4는 담은 목록의 `list_no`, S3·S5·S6은 그날 방문 순서 `seq`를 마커에 쓴다. 목록 번호와 마커 번호는 항상 같다.
- **핀 장소:** 핀(`is_pinned`)인 장소의 마커는 `pin`(rose-600)으로 채우고(`marker-pinned`), 일반 마커는 `primary`(blue-600)를 쓴다. 목록·타임라인에서도 같은 장소에 `핀` 배지를 붙인다.
- **새로 추가**(S4): `added_at`이 `last_routed_at`보다 늦은 장소는 점선 테두리 마커로 표시하고 목록에 `새로 추가`를 붙인다.
- **연결선**(S3·S6): 선택한 날짜의 마커를 `seq` 순서로 `primary` 선으로 잇는다.
- 지도 중심은 `trips.city_lat`, `city_lng`에서 시작한다.
- **쓰지 않을 때:** 마커 번호와 목록 번호를 다르게 쓰기. 다른 날짜의 장소를 같은 지도에 표시하기.

### 타임라인

- **쓸 때:** 한 항목에 `seq` 번호 마커, 도착–체류 종료 시각(`HH:MM–HH:MM`), 체류 분, 장소 이름, 분류, 핀 배지를 한 묶음으로 표시한다.
- 항목 사이에 들어오는 구간의 교통수단과 이동 분을 표시한다. 예: `버스 55분`. 교통수단 이름: `walk` 도보, `subway` 지하철, `bus` 버스, `car` 자동차.
- 날짜 끝에 그날 총 이동시간(그날 `travel_minutes` 합)을 표시한다.
- 수동 수정으로 다시 계산된 항목(`recalculated`)에는 `다시 계산됨` 배지를 표시한다(S5·S6).
- 모든 시각은 여행지 현지 시각이며, 하루 범위는 11:00~17:00이다.
- **쓰지 않을 때:** 그날 첫 항목 위에 구간 줄 넣기. 시각을 여행지 현지 시각이 아닌 기기 시각으로 표시하기.

### 배지 (핀·새로 추가·다시 계산됨)

- **쓸 때:** 장소 상태를 알약 모양 배지로. 핀은 `pin`(`badge-pin`), 새로 추가·다시 계산됨은 회색 면(`chip`).
- **쓰지 않을 때:** 배지를 버튼처럼 눌리게 만들기. 한 항목에 같은 배지 두 번 붙이기.

## States

모든 데이터 화면은 이상적·빈·로딩·부분·에러 다섯 상태를 정의한다. 하나라도 없으면 미완성이다.

- **빈 상태:**
  - 처음이라 없음(내 일정에 저장한 여행 없음): 이유 한 줄 + [새 여행 만들기].
  - 찾았는데 없음(장소 검색 결과 없음): 검색어를 보여주고 다른 이름으로 찾도록 안내.
  - 방문 없는 날짜 탭: 탭은 그대로 두고 '이날은 일정이 없어요'와 [장소 추가]를 보여준다.
- **로딩:**
  - 1초 미만이면 아무것도 띄우지 않는다
  - 화면 전체 로딩(1~10초)은 스켈레톤으로 자리를 맡는다
  - 모듈 하나의 로딩은 스피너
  - 10초 이상은 진행률·단계·예상 시간을 보여준다
  - 로딩 중에 "없음"을 보여주지 않는다 ("없음"과 "아직 모름"은 다르다)
- **에러·부분 실패:**
  - 동선 계산 실패: 담은 장소와 핀은 그대로 두고, 화면 위 배너에 이유와 [다시 계산하기]를 둔다.
  - 일부 장소를 11:00~17:00 안에 못 넣음: 배치된 일정은 보여 주고, 못 넣은 장소 목록과 [날짜 늘리기]·[장소 빼기]를 제시한다.
  - 수동 수정 결과가 유효하지 않음: 사용자가 바꾼 순서를 버리지 않고, 어느 항목이 왜 안 되는지 그 항목 아래에 표시한다.
  - 저장 실패: 편집 내용을 지우지 않고 [다시 저장하기]를 둔다.
- **포커스:** blue-600 2px 링을 요소에서 2px 띄워 그린다. 드래그 중인 타임라인 항목과 날짜 탭에도 같은 링을 쓴다.
- **비활성:** 장소가 0곳일 때만 [일정 만들기]를 비활성으로 둔다. 장소 수가 적거나 많을 때는 활성으로 두고 배너로 이유를 보여 준다.
- 마우스 올림에만 정보를 숨기지 않는다(터치엔 없다). 로딩 중 버튼은 두 번 눌리지 않고 폭을 유지한다.

## Motion

모션은 상태 변화 설명·공간 관계·피드백·주의 유도에만 쓴다. 아무도 요청하지 않은 움직임은 소음이다.

- **지속시간:** 빠름 150ms / 보통 250ms / 느림 400ms. 반복 동작은 짧게, 퇴장은 등장보다 짧게.
- **곡선:** 등장은 감속, 퇴장은 가속, 화면 안 이동은 양쪽 다 천천히
- 운영체제의 '동작 줄이기'가 켜지면 이동과 확대를 페이드로 바꾼다. 피드백은 없애지 않는다.
- **금지:** 스크롤 등장 애니메이션 (섹션마다 fade-up), 저절로 반복되는 장식 움직임, 패럴랙스, 색·투명도가 출렁이는 움직임

## Reference system & stack

- **기준 시스템:** shadcn/ui. 모양과 컴포넌트는 이 하나에서 빌린다. 다른 시스템은 질문이 생겼을 때 참고서로만 펼친다.
- **동작 바닥:** Radix Primitives
- **값의 원본:** 이 문서. 값을 바꿀 땐 이 문서를 먼저 고치고 코드의 테마 설정(`src/app/globals.css`)에 반영한다.

현재 첫 화면(`src/app/page.tsx`)은 이 규칙을 부산 샘플로 보여주는 확인용 화면이다.

## Do's and Don'ts

### Do

- 날짜 탭을 바꾸면 지도와 타임라인을 같은 날짜로 함께 바꾼다.
- 핀 장소는 목록·타임라인·지도 세 곳에서 같은 `pin` 표시를 쓴다.
- 다시 계산된 항목은 '다시 계산됨' 배지로 무엇이 바뀌었는지 보여 준다.
- 날짜 끝에 그날 총 이동시간을 보여 준다.

### Don't

| 금지 | 이유 |
|---|---|
| 원시 색 직접 사용 (bg-blue-500 같은 클래스). 항상 역할 이름으로 | 같은 역할 = 같은 모양 |
| 의미색을 장식에 사용 | 의미색은 약속이다 |
| 스케일 밖의 글자 크기·간격·모서리 값 (text-[15px] 등) | 선택지를 줄여 일관성을 자동으로 |
| 정한 굵기 외의 굵기 | 굵기는 2~3단계만 |
| 이모지를 아이콘 대신 쓰기, 다른 아이콘 세트 섞기 | 아이콘은 한 세트로 |
| 놓여 있는 카드에 큰 그림자 | 그림자는 떠 있다는 말 |
| 컴포넌트에 바깥 여백 박기 | 간격은 부모가 정한다 |
| 한 화면에 채운 버튼 두 개 | 주인공은 하나 |
| 대비 계산 없이 새 글자-배경 쌍 추가 | 본문 4.5:1, UI 요소 3:1 |
| 주제와 무관한 장식 그라디언트, 배경 빛 효과 | 색은 신호다 |
| 모든 내용을 카드에 담기 | 묶음은 먼저 간격으로, 박스는 유료 구조 |
| 순서 없는 내용에 01/02/03 번호 | 거짓 시그니파이어 |
| 모든 섹션 위 대문자 라벨, 헤드라인 위 배지 | 정보 없는 위계 |
| 모든 버튼 끝에 → | 화살표는 이동할 때만 |
| 정상 흐름만 있는 화면 | 다섯 상태를 모두 정의한다 |
| 핀 색(rose)을 오류·삭제에 쓰거나, 위험 색(red)을 핀에 쓰기 | 핀은 사용자의 선택, 위험은 되돌릴 수 없는 사건이다. 섞이면 핀 장소가 오류처럼 보인다 |
| 지도 마커 번호와 목록·타임라인 번호를 다르게 매기기 | 사용자는 번호로 지도와 목록을 오간다 |
| 시각을 기기 시각으로 표시하거나 11:00~17:00 밖에 일정을 그리기 | 모든 시각은 여행지 현지 시각, 하루 범위는 11:00~17:00이다 |
| 사용자가 직접 바꾼 순서를 확인 없이 되돌리기 | 수동 수정은 사용자의 결정이다 |
| 드래그만으로 순서를 바꿀 수 있게 하고 위치 피드백 없이 두기 | 끌고 있는 항목과 놓일 자리가 화면에서 보여야 한다 |
