# 쏙쏙 새치기 (ssokssok-cut)

앱인토스 게임 미니앱. 기획서는 [docs/GDD.md](docs/GDD.md).
Three.js + Vite + TypeScript + `@apps-in-toss/web-framework`(WebView).

```bash
npm run dev     # 브라우저 + devtools mock(화면 하단 AIT 버튼)으로 개발. 키보드 ←/→ 로도 조작
npm run build   # tsc → vite build → ait build (ssokssok-cut.ait 생성)
npm run deploy
```

## 구조

| 경로 | 역할 |
| --- | --- |
| `src/config/tuning.json` | 난이도 곡선·조정 파라미터 전부(빌드 없이 값만 바꿔 조정) |
| `src/game/Game.ts` | 핵심 규칙(줄·틈·시선·판정·눈치 바·콤보·황금 티켓·줄 도착). 렌더링과 분리된 순수 로직 |
| `src/game/themes.ts` | 테마 줄 2종(오픈런 맛집, 아이돌 굿즈): 배경색·복장색·항의 대사 |
| `src/render/` | Three.js 장면, 파츠 조합 캐릭터, 카메라, 추격 군중, 연출 |
| `src/ui/Ui.ts` | HUD·타이틀·게임 오버·결과 화면(DOM) |
| `src/platform/sdk.ts` | SDK 래퍼(Storage, 리더보드, 햅틱, 광고, Safe Area, 분석, 화면 방향). 실패해도 게임이 멈추지 않음 |
| `src/state/profile.ts` | 재화·해금·최고 기록 저장, 캐릭터 4종 |

## 1차 구현에서 정한 것

- 미결 사항은 기획서의 제안안을 따랐다: 스마트폰 보는 사람은 양쪽 다 안전, 앞에 틈이 없을 때 터치는 무시.
- 메워지는 중인 틈은 즉시 사라진 것으로 보고 목표에서 뺀다(판정 대상 아님).
- 황금 티켓 질주는 연타 1회당 1명 전진.
- 점수의 "새치기 수"는 제친 사람 수로 센다(틈이 2칸 앞이면 2명).
- 캐릭터 고유 능력은 업데이트 1 범위라 꺼 두었다(`GameOptions.nunchiSlow`, `rushBonusSec`로 켤 수 있게 자리만 둠).
- 캐릭터는 glTF 에셋 전까지 절차적 로우폴리(공유 지오메트리 + 색상별 재질 캐시)로 그린다.

## 출시 전 할 일

- `src/platform/sdk.ts`의 `AD_IDS`를 콘솔에서 발급받은 광고 그룹 ID로 교체(지금은 테스트 ID).
- 콘솔에 게임 카테고리로 등록·리더보드 설정(검수 전에는 `LeaderBoard not found`가 정상).
- 실기기(QR) 테스트: 리워드 광고 보상 이벤트, 햅틱, Safe Area는 mock에서 완전히 재현되지 않는다.
