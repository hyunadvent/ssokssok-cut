# 재방문(리텐션) 분석

출석 불꽃·오늘의 목표·황금왕을 넣은 뒤, 토스 콘솔 데이터로 효과를 본다. 분석 결과는 아래 '분석 기록'에 날짜별로 쌓는다.
- 숫자마다 조회한 날짜를 붙인다.
- 개인 식별 정보는 넣지 않는다.

## 판단 기준

- D1이 낮으면 첫 경험(규칙 이해, 첫 판 난이도)을 고친다.
- D1은 괜찮은데 D7이 낮으면 재방문 장치를 강화한다.
- 출석·목표 보상량과 목표 기준값은 원격 설정(`retention`·`goldKing`)으로 번들 검토 없이 바꿀 수 있다.

## 볼 것

| 질문 | 데이터 |
| --- | --- |
| 첫 판에서 몇 명쯤에서 죽는지 | `game_over`의 `count`(`best` 0인 `game_start` 다음 판) |
| 하루 판 수 | `game_over`의 `runsToday` 분포 |
| D1·D7 | `dashboard_retention` |
| 출석 참여율 | `streak_checkin` 사용자 수 ÷ DAU, `streak` 분포 |
| 목표 참여율 | `goal_complete` 사용자 수 ÷ DAU, `goal`·`tier`별 달성률, `goal_all_clear` 비율 |
| 목표·출석 시트를 보는지 | `goal_sheet_open`, `streak_sheet_open` |
| 황금왕 해금 | `character_unlock`(`via: "streak"`) |

## 분석 이벤트 (`track`, 토스 분석 로그)

| 이벤트 | 언제 | 파라미터 |
| --- | --- | --- |
| `game_start` | 판 시작 | `character`, `mode`, `items`, `stage`, `best`(판 전 최고 인원), `runsToday`(오늘 끝낸 판 수), `streak`(불꽃 숫자) |
| `game_over` | 결과 화면 | `reason`, `count`(인원), `score`, `perfects`, `theme`, `mode`, `stage`, `startStage`, `character`, `runsToday`(이 판 포함), `goalsDone`(오늘 끝낸 목표 수 0~3) |
| `streak_checkin` | 그날 첫 판이 끝나 출석했을 때 | `streak`(불꽃 숫자), `strict`(하루도 안 빠진 연속), `freezeUsed`(쉬어 가기권 사용), `coins` |
| `goal_complete` | 목표 하나를 달성해 보상을 받았을 때 | `goal`(`runs`·`cuts`·`perfects`·`rush`·`best`·`rainbow`·`lines`), `tier`(0 쉬움·1 보통·2 어려움), `target`, `coins` |
| `goal_all_clear` | 셋 다 해 보너스를 받았을 때 | `coins` |
| `reward_claim` | 출석·목표 보상이 들어올 때마다 | `kind`(`streak`·`goal`·`allClear`), `goal`(목표일 때), `coins` |
| `goal_sheet_open` | 처음 화면에서 오늘의 목표 시트를 열 때 | `streak` |
| `streak_sheet_open` | 처음 화면의 출석 칩이나 황금왕 잠금 버튼으로 출석 시트를 열 때 | `streak` |
| `character_unlock` | 캐릭터 해금(기존 이벤트) | `id`, `via`(`coin`·`streak`) |

- 보상 수령은 기기에서 바로 남긴다. 서버가 날짜 문제 등으로 거절하면 콘솔 숫자가 실제 지급보다 조금 많을 수 있다. 실제 지급은 서버 코인 장부(사유 `checkin`·`goalClaim`)에 있다.

## 분석 기록

(토스 출시 뒤 첫 분석부터 날짜별로 쌓는다.)
