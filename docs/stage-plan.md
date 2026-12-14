# 스테이지(세계) 구현 계획

2026-12-14 · 상태: 계획(코드 변경 없음)

- 기준 코드: `main` 1a670f0 + 아직 병합 안 된 두 브랜치(`claude/rules-balance-23725f`: 틈 순서·눈치 하한 1.5초·질주 직후 유예·소매치기 `pickpocket` op·비상 애교 표시, `claude/characters-5db187`: 건달두목·퍼펙트맨·`RunStats.character`·`server/test/sim.ts`). **이 계획은 두 브랜치가 `main`에 병합된 상태를 전제로 한다.** 병합 전에는 어느 하위 세션도 시작하지 않는다.
- 확정 규칙의 출처: 상위 세션 노트 `stage-plan.md`의 '사용자 결정(2026-12-14)'.
- 표기: `stageCount` = 지금 스테이지 안에서 제친 인원, `count` = 한 판 누적 인원(점수·코인·칭호 기준).

---

## 0. 한눈에 보기

| 번호 | 스테이지 id | 이름 | 세계 | 가운데 행동 | 새 틈 종류 | 상태 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `queue` | 줄 기다리기 | 지금 게임(테마 줄 5종) | 없음(건달류 스킬만) | — | 있음 |
| 2 | `underworld` | 저승 | 영혼 줄(저승 테마 줄 3종) | 슬라이딩 | 우는 귀신(`ghost`) | 이번 범위 |
| 3 | `guild` | 용사 모집 | 판타지 마을(테마 줄 3종) | 공격 | 괴한(`thug`) | 이번 범위 |
| 4 | `fantasy` | 판타지 | 몬스터 전장 | 휘두르기 | 날아오는 무기(초안) | 기획만(§8 질문) |

확정 규칙(사용자 결정) 요약:

1. 한 판 안에서 스테이지를 넘어가면 `count`는 이어진다(1001명…). 눈치 바는 새 스테이지에서 **2.5초**부터 다시 20명마다 0.1초씩 줄어 하한(1.5초)까지.
2. 처음 1000명을 넘기면 다음 스테이지가 해금된다. 해금 뒤 스테이지 선택에서 그 스테이지부터 시작할 수 있고, 그때 인원은 0명부터.
3. 클리어 시점: 그 스테이지의 `stageCount`가 1000 이상이 되는 이동(틈 새치기·질주 1명·어깨빵 등)이 끝났을 때.
4. 리더보드는 점수 하나. 1스테이지부터 이어 가는 쪽이 유리하다. 2스테이지까지 깨면 모든 특전을 얻은 상태가 되고, 2스테이지에서는 3단계까지 올릴 수 있는 특전은 3단계까지 오른다.
5. 저승 우는 귀신 틈에 좌우로 들어가면 들켜서 게임 오버. 가운데 슬라이딩만 통과.
6. 용사 모집은 1스테이지와 같은 규칙(양쪽 보기, 폰 대신 책 = 초록 틈)에, 바로 앞 틈에 갑자기 끼어드는 괴한이 더해진다. 가운데 공격으로 치워야 하고, 좌우로 가면 괴한에게 게임 오버.
7. 1000명까지 걸리는 시간은 지금 그대로 둔다.

---

## 1. 데이터 구조

### 1-1. 스테이지 정의: `src/game/stages.ts`(새 파일)

DOM·SDK를 가져오지 않는다(서버가 `model.ts`를 거쳐 import한다). `themes.ts`·`tuning.ts`만 가져온다.

```ts
export type StageId = "queue" | "underworld" | "guild" | "fantasy";
/** 가운데 버튼의 뜻. none이면 가운데 버튼은 스킬 전용(지금과 같다) */
export type CenterAction = "none" | "slide" | "attack" | "swing";
/** 인물 외형 묶음(렌더러가 읽는다) */
export type StageLook = "street" | "soul" | "fantasy";
/** 초록 틈(양쪽 안전)에서 판정자가 들여다보는 물건 */
export type StageProp = "phone" | "lantern" | "book";

export interface StageDef {
  id: StageId;
  /** 1부터. 다음 스테이지 = order + 1 */
  order: number;
  name: string;          // "저승"
  subtitle: string;      // "빠른 환생을 위한 영혼 줄"
  /** 이 스테이지의 테마 줄(THEMES id, 순서대로 돈다) */
  themes: string[];
  centerAction: CenterAction;
  look: StageLook;
  prop: StageProp;
  /** 다음 스테이지로 넘어가는 연출 */
  exitFx: "truck" | "summon" | "none";
  /** 구현돼 선택·진입 가능한지(판타지는 false: 클리어해도 다음으로 안 넘어가고 계속 이어진다) */
  playable: boolean;
  /** 규칙 값: tuning.json의 stages[id]를 읽어 채운다(§1-2) */
  rules: StageRules;
}

export const STAGES: StageDef[];                 // order 순
export function stageDef(id: string): StageDef;  // 모르는 id면 queue
export function nextStage(id: StageId): StageDef | null; // playable인 다음 것만
```

`themes.ts`의 `Theme`에 `stage: StageId` 필드를 더한다. 기존 5종은 `"queue"`. 새 테마 줄은 `price: 0`(스테이지 해금이 곧 테마 해금)이라 `normalizeProfile`이 자동으로 `unlockedThemes`에 넣는다. 타이틀의 줄 고르기(지금 숨겨 둠)와 `themeOrder()`는 그 스테이지의 테마만 대상으로 한다.

### 1-2. 스테이지별 수치: `tuning.json`의 `stages` 블록

`TUNING` 전체를 덮어쓰는 방식은 `Game.ts`의 `TUNING.x` 참조 수십 곳을 바꿔야 해서 쓰지 않는다. **스테이지가 바꾸는 값만** `StageRules`로 명시하고, `Game`은 그 값만 `this.rules.x`로 읽는다. 나머지는 지금처럼 `TUNING`.

```jsonc
"$stages": "스테이지별 규칙. stageLength명을 넘기면 다음 스테이지. diffBase는 난이도 곡선(difficulty·gapLife)에 더하는 인원: 난이도 기준 인원 = diffBase + stageCount",
"stageLength": 1000,
"stageTransitionSec": 3.2,
"stages": {
  "queue":      { "nunchiStartSec": 4.0, "diffBase": 0,   "pickpocket": true,  "ghostChance": 0,    "thugChance": 0,    "perkLevelCap": 2 },
  "underworld": { "nunchiStartSec": 2.5, "diffBase": 100, "pickpocket": false, "ghostChance": [0.18, 0.28], "ghostFromCount": 5,  "ghostKeys": [0, 300], "thugChance": 0, "perkLevelCap": 3 },
  "guild":      { "nunchiStartSec": 2.5, "diffBase": 100, "pickpocket": false, "ghostChance": 0,    "thugChance": [0.12, 0.22], "thugFromCount": 10, "thugKeys": [0, 300], "perkLevelCap": 3 },
  "fantasy":    { "nunchiStartSec": 2.5, "diffBase": 100, "pickpocket": false, "ghostChance": 0,    "thugChance": 0,    "perkLevelCap": 3 }
},
"$ghost": "우는 귀신: ghostFromCount명 이후 새 틈이 생길 때 ghostChance(stageCount 구간 ghostKeys 사이 보간) 확률로 판정자가 우는 귀신이 된다. 같은 귀신 틈이 ghostMaxInRow번 넘게 연달아 나오지 않는다",
"ghostMaxInRow": 2,
"ghostLockSec": 99,
"$thug": "괴한: thugFromCount명 이후, 플레이어 바로 앞 칸(playerSlot+1)에 열린 보통 틈에서 thugCheckSec마다 thugChance로 괴한이 뛰어든다. 틈 나이 thugMinAgeSec~(틈 수명-thugMinLeftSec) 사이에만. 뛰어든 뒤 thugGraceSec 안의 좌우 입력은 뛰어들기 전 판정으로 본다",
"thugCheckSec": 0.25,
"thugMinAgeSec": 0.3,
"thugMinLeftSec": 0.7,
"thugJumpSec": 0.25,
"thugGraceSec": 0.15,
"thugBonus": 1
```

- `ghostChance`·`thugChance`는 숫자 하나 또는 `[시작, 끝]`(`ghostKeys`·`thugKeys` 인원 사이 선형 보간). 정확한 값은 S2에서 시뮬레이션으로 맞춘다(아래는 초기값의 근거: 저승은 틈 4~5개 중 1개꼴, 용사 모집은 바로 앞 틈 8개 중 1개꼴).
- `perkLevelCap`: 그 스테이지에서 특전이 오를 수 있는 최고 단계(§6).
- `tuning.ts`에 `stageRules(id): StageRules`를 두고, 배열/숫자 정규화·기본값(없는 키는 `queue` 값)을 한곳에서 한다.

### 1-3. `stageCount`와 `count`를 어디에 쓰는가

| 쓰는 곳 | 기준 | 지금 | 바뀐 뒤 |
| --- | --- | --- | --- |
| 눈치 바 차는 시간 `nunchiFill` | `stageCount` | `nunchiFillSec(count)` 시작 4.0 | `nunchiFillSec(stageCount, slow, rules.nunchiStartSec)`. 1스테이지 4.0초(그대로), 2·3스테이지 2.5초 → 200명에서 하한 1.5초 |
| 시선 바뀌는 주기·동시 틈 수·폰 비율 `diff()` | `diffBase + stageCount` | `diff(key, count)` | `diff(key, this.diffCount)`. 1스테이지는 `diffBase 0`이라 지금과 같다 |
| 틈 수명 `gapLifeSec` | `diffBase + stageCount` | `gapLifeSec(count)` | 2·3스테이지는 100명 난이도(2.0초)에서 시작해 200명 뒤 1.3초. 이어 하든 골라 시작하든 같은 곡선 |
| Perfect 시간 | — | 0.6초 고정 | 그대로 |
| 황금 티켓 | 판 누적(`sinceTicket`) | 보통 새치기 인원 | 그대로(스테이지를 넘어도 이어서 센다) |
| 소매치기 | `stageCount` | `count >= 800` | `rules.pickpocket && stageCount >= 800`(1스테이지만. 저승·용사 모집에는 없다) |
| 우는 귀신·괴한 출현 | `stageCount` | — | §3 |
| 줄 도착(80명) `lineCount` | 스테이지 안 | 줄마다 0 | 스테이지가 바뀌면 0부터 |
| 칭호·칭호 코인 보너스 | `bestCount`(판 누적 최고) | 그대로 | 그대로. 2000명 넘는 판이 생기므로 칭호 추가 여부는 §8 질문 |
| 판 코인 `runCoins` | `count` | `count × coinPerCut` | 그대로(하루 상한 5000도 그대로) |
| 점수·리더보드 | `score` | 하나 | 그대로 하나 |
| 목표 깃발(내 최고·다음 칭호) | `count` | 그대로 | 그대로. 스테이지 클리어 지점(1000)에 '입장문' 깃발을 하나 더 꽂는다(S5) |
| 서버 검증 `checkRun` | 둘 다 | `count` | §1-5 |

`Game`에 생기는 필드:

```ts
stage: StageDef;         // 지금 스테이지
startStage: StageId;     // 이 판을 시작한 스테이지
stageCount = 0;          // 지금 스테이지 안 인원
stageCounts: number[] = [];  // 지나온 스테이지의 최종 stageCount(클리어한 것만). 결과 보낼 때 [...stageCounts, stageCount]
stagesCleared = 0;
get diffCount() { return this.rules.diffBase + this.stageCount; }
get rules(): StageRules;
```

`count += n`이 있는 모든 곳(`doMove`·`rushTap`·`tapBoth`·`bossShove`, 새 `slide`·`attack`)에서 `stageCount += n`도 같이 올리고, 끝에서 `checkStageClear()`를 부른다(§4).

`GameOptions`에 `stage?: StageId`(기본 `"queue"`)를 더한다.

### 1-4. `Profile` 필드와 정규화(`src/state/model.ts`)

```ts
/** 해금한 스테이지 id(queue는 늘 있다) */
unlockedStages: StageId[];
/** 스테이지 선택에서 마지막으로 고른 스테이지 */
selectedStage: StageId;
/** 스테이지별 최고 stageCount(그 스테이지 안에서 제친 인원). 선택 화면에 보여 준다 */
stageBest: Partial<Record<StageId, number>>;
/** 처음 들어갈 때 규칙 안내를 본 스테이지 */
seenStageRules: StageId[];
```

- `defaultProfile`: `unlockedStages: ["queue"]`, `selectedStage: "queue"`, `stageBest: {}`, `seenStageRules: []`.
- `normalizeProfile`:
  - `queue` 없으면 넣고, 모르는 id·`playable: false` id는 뺀다.
  - **예전 사용자 보정**: `bestCount >= stageLength`면 `underworld`를 넣는다(예전 판은 모두 1스테이지였으므로 1000명 넘긴 기록 = 1스테이지 클리어).
  - 해금된 스테이지는 그 앞 스테이지도 모두 해금(구멍 방지).
  - `selectedStage`가 해금 목록에 없으면 `"queue"`.
  - `stageBest` 값은 0 이상 정수만 남긴다.
- 서버 `sanitizeSnapshot`(`server/src/game.ts`, 첫 접속 이전): 기기가 보낸 `unlockedStages`는 **믿지 않는다**. `bestCount`(이미 자름)로 위 보정만 한다. `stageBest`는 `bestCount` 이하로 자른다. 함께 `bestCount`·`daily.bestCount` 상한 5000을 20000으로 올린다(스테이지를 이어 가면 5000명 판이 가능하다).
- `select` op에 `stage?: string`을 더한다(해금된 것만).
- `seenRules` op에 `stage?: string`을 더한다(`seenStageRules`에 넣는다). op 종류를 늘리지 않아 서버 `handleSync`의 일반 처리 목록을 고치지 않아도 된다.

**DB 마이그레이션: 필요 없다.** 프로필은 `users.profile` JSON 한 칸이고, 서버 `parseProfile`·클라이언트 `loadProfile`이 `{ ...defaultProfile(), ...저장값 }`으로 없는 필드를 채운다. `runs` 표에 스테이지 칸을 넣고 싶으면(백오피스 통계) `0002_runs_stage.sql`(`ALTER TABLE runs ADD COLUMN start_stage TEXT; ADD COLUMN stages_cleared INTEGER DEFAULT 0`)을 둘 수 있으나 **선택 사항**이다. 넣으면 배포 순서가 '마이그레이션 → 서버 → 클라이언트'가 된다.

### 1-5. `RunStats`·`checkRun`·`rushAllowance`·서버 검증

`RunStats`에 더한다(모두 선택 필드: 예전 클라이언트 호환).

```ts
/** 이 판을 시작한 스테이지(없으면 queue) */
startStage?: string;
/** 스테이지마다 그 안에서 제친 인원, 지나온 순서대로. 마지막이 끝난 스테이지. 없으면 [count] */
stageCounts?: number[];
```

`checkRun`에 더하는 검사(순서대로, 실패 사유 문자열):

| 사유 | 조건 |
| --- | --- |
| `bad_stage` | `startStage`가 모르는 id이거나 `playable: false` |
| `bad_stage_counts` | 배열 아님, 길이 0, 정수 아닌 값, 합 ≠ `count`, 길이 > (시작 스테이지부터 남은 playable 스테이지 수) |
| `stage_not_cleared` | 마지막을 뺀 값 중 `stageLength` 미만이 있음(클리어하지 않고 넘어갈 수 없다) |
| `lines_over_count`(고침) | `linesCleared > Σ floor(stageCounts[i] / arrivalCount) + stagesCleared + 1` (`stagesCleared = stageCounts.length - 1`. 스테이지 클리어도 줄 도착 1번으로 센다: §4·§6) |

`rushAllowance`는 손대지 않는다. 클리어가 `linesCleared`를 1 올리므로 '줄마다 200명' 상한이 새 스테이지에도 자동으로 붙는다. 스테이지를 넘을 때 남은 질주를 새 스테이지 시작에 이어 주는 것(§4)도 질주 횟수가 늘지 않아 상한 계산이 그대로 맞다.

`applyOp`의 `run`:

1. `startStage`가 `p.unlockedStages`에 없으면 `{ ok:false, reason:"stage_locked" }`(판 수만 오른다. 지금 `bad`와 같은 처리).
2. 통과하면 지금처럼 코인·최고 점수·최고 인원을 반영하고, 더해서
   - 지나온 스테이지마다 `stageBest[id] = max(기존, stageCounts[i])`
   - 클리어한 스테이지의 다음 스테이지를 `unlockedStages`에 넣는다(`startStage`부터 `stagesCleared`개 다음까지, playable만).
3. 서버 `handleSync`의 `run` 처리는 `applyOp`를 그대로 쓰므로 고칠 것은 `runs` 기록 칸(선택)뿐이다.

게임 쪽 `isScorePlausible`은 `checkRun`과 같은 기준이므로 고칠 것 없다(이미 `rushAllowance` 공유).

**서버 테스트(`server/test/run.mjs`)에 더할 것**: ① 예전 클라이언트 판(새 필드 없음)이 지금처럼 통과 ② `stageCounts [1003, 250]`이 통과하고 `underworld`·`guild` 해금 ③ `[900, 100]`은 `stage_not_cleared` ④ 합 불일치 `bad_stage_counts` ⑤ 잠긴 `startStage: "guild"`는 `stage_locked`, 코인 0 ⑥ 첫 이전 때 기기가 `unlockedStages:["guild"]`를 보내도 `bestCount` 기준으로만 해금 ⑦ `bestCount 1200`인 예전 프로필을 읽으면 `underworld` 해금 ⑧ 특전 3단계(`calm` 3개)가 통과, 4개는 `bad_perks`.

배포: `model.ts`·`stages.ts`·`perks.ts`·`tuning.json`을 서버가 묶으므로 **서버를 클라이언트보다 먼저(또는 같이)** 재배포한다. 재배포 전 새 클라이언트가 2스테이지 판을 보내면 서버는 `stageCounts`를 모른 채 `lines_over_count`로 거절할 수 있다.

---

## 2. 입력: 좌·우 + 가운데 행동

### 2-1. 원칙

- 입력은 좌(화면 왼쪽 절반)·우(오른쪽 절반)·가운데(화면 아래 가운데 원형 버튼) 세 개. 가운데 버튼은 지금의 스킬 버튼(`.skill-btn`, 72px, `bottom: calc(var(--sa-bottom) + 34px)`)을 **'가운데 행동 버튼' 하나로 합친 것**이다. 버튼은 화면에 하나만 있다.
- `Game`에 `tapCenter(): CenterResult`를 새로 두고, 지금 `main.ts`의 `useSkill()` → `game.tapBoth()` 경로를 `tapCenter()`로 바꾼다. `tapBoth()`는 내부 함수(`shove()`)로 남긴다.
- 키보드: 지금처럼 ↑·W·Space가 가운데.

### 2-2. 가운데 행동 우선순위(`tapCenter`)

가장 가까운 앞 틈 `target` 기준:

1. 특전 고르기·애교·카운트다운·이동 중(버퍼 창 밖)·전환 중 → 무시(`tapIgnored { side:"center" }`). 이동 중 버퍼(0.08초) 안이면 좌우처럼 버퍼에 넣는다(`buffered: Side | "center"`).
2. 질주 중 → 좌우 연타와 같이 1명 전진(가운데도 연타로 친다. 지금은 질주 중 버튼이 숨는다: 2스테이지부터는 보이게 둔다).
3. `target`이 그 스테이지의 '가운데 틈'(저승 `ghost`, 용사 모집 `thug`) → 가운데 행동(`slide` / `attack`). **스킬 게이지는 쓰지 않고 그대로 남는다.**
4. 스킬이 준비됨(건달·건달두목 어깨빵) → 지금 어깨빵(`shove`/`bossShove`). 건달두목은 틈이 없어도 된다.
5. 그 밖 → 무시. 1스테이지는 지금처럼 '틈이 생기면 써요' 문구(건달류만). 2·3스테이지에서는 문구 없이 버튼만 살짝 흔들고(`tapIgnored`) 눈치 바는 계속 찬다(헛동작은 시간 손해. 들키지는 않는다 → §8 질문 3).

사용자 메모의 "스킬이 있으면 슬라이딩이 가능할 땐 슬라이딩, 아니면 스킬"이 3→4 순서다. 판타지(4)의 `swing`도 같은 틀에서 3번 자리에 들어간다.

### 2-3. 버튼 보이기·위치·터치 영역

| 스테이지 | 버튼 | 아이콘(SVG, currentColor) | 상태 |
| --- | --- | --- | --- |
| 1 줄 기다리기 | 지금과 같다: 스킬 캐릭터이고 준비됐고 쓸 수 있을 때만 | `skill-shove.svg` | 바뀌지 않음(회귀 기준) |
| 2 저승 | 늘 보임 | 새 `center-slide.svg`(미끄러지는 발) | 앞 틈이 귀신 틈이면 밝게, 아니면 반투명(0.55). 어깨빵 준비되면 테두리 금색 + 작은 스킬 배지 |
| 3 용사 모집 | 늘 보임 | 새 `center-attack.svg`(칼) | 같은 방식 |
| 4 판타지 | 늘 보임 | 새 `center-swing.svg` | — |

- 크기: 보이는 원 72px, **누르는 영역 88px**(`::before`로 8px씩 넓힌다). AGENTS.md 44px 이상 충족.
- 위치: 가로 가운데, `bottom: calc(var(--sa-bottom) + 34px)`(하단 safe area 34px 규칙). 줄의 판정자·틈은 화면 위쪽 60% 안에 있어 가리지 않는다. 추격 군중(하단 15%) 위에 겹치지만 지금 스킬 버튼과 같은 자리다.
- 버튼은 `pointerdown`에서 `stopPropagation`(지금과 같다)이라 버튼을 누르면 좌우 판정이 같이 일어나지 않는다. 버튼 바깥은 좌우 절반 그대로.
- 특전 카드가 떠 있을 때는 버튼을 숨긴다(카드는 화면 아래 좌우). 지금 `updateSkill`의 `picking` 처리와 같다.
- 늘 보이는 버튼이 '귀신 틈인지'를 대신 알려 주지 않게, **밝기 표시는 튜토리얼 3번까지만** 켜는 안도 있다(§8 질문 4). 기본은 늘 켬(초보 친화).
- 글자는 버튼에 넣지 않는다. 처음 진입 안내 카드(§3-4)에 '가운데 버튼 = 미끄러지기' 설명을 15px 이상으로 둔다.

---

## 3. 틈 종류 확장

### 3-1. `Gap`에 판정 종류 필드

```ts
/** 틈 판정 종류. normal: 판정자 시선으로 좌우 판정(지금). ghost: 우는 귀신, 가운데만 통과. thug: 괴한이 끼어든 틈, 가운데 공격만 통과 */
export type GapKind = "normal" | "ghost" | "thug";
export interface Gap {
  ...지금 필드(golden, rainbow, thief)
  kind: GapKind;
  /** thug: 괴한이 뛰어든 시각(틈 age 기준). 유예 판정용 */
  kindAt: number;
}
```

`Person`에 `ghost: boolean`(우는 귀신: 고개를 돌리지 않고 위를 보며 운다. `gaze`는 `"up"`을 새로 두지 않고 `phone`처럼 별도 플래그로 둔다 → 기존 `Gaze` 분기를 건드리지 않는다)을 더한다.

`GameEvent`에 더한다:

```ts
| { type: "slide"; passed: Person[]; fromSlot; toSlot; perfect; mult; gained }      // 저승 가운데 슬라이딩
| { type: "attack"; thug: Person; passed: Person[]; fromSlot; toSlot; perfect; mult; gained } // 용사 모집 가운데 공격
| { type: "thugJump"; gapId: number; thug: Person }                                  // 괴한이 틈에 뛰어듦
| { type: "tapIgnored"; side: Side | "center" }                                       // side에 center 추가
| { type: "stageClear"; from: StageDef; to: StageDef | null; stageCount: number }
| { type: "stageStart"; stage: StageDef; theme: Theme; carryRush: RushKind | null }
```

`OverReason`에 `"ghost"`(귀신에게 들킴), `"thug"`(괴한에게 당함)을 더한다. 결과 요약·공유 카드·`track("game_over")`가 이 사유를 쓴다.

### 3-2. 판정표

판정 순서는 지금 `doMove`와 같다: 면죄부(판다 → 비상 애교 → 애교부리기)가 있으면 '들킴/게임 오버'는 모두 한 번 봐준다(그 틈으로 들어가고 1초 애교).

| 틈 종류 \ 입력 | 왼쪽 | 오른쪽 | 가운데 |
| --- | --- | --- | --- |
| normal, 판정자 왼쪽 봄 | 들킴(`caught`) | 성공 | 스킬 준비면 어깨빵, 아니면 무시 |
| normal, 판정자 오른쪽 봄 | 성공 | 들킴(`caught`) | 같음 |
| normal, 판정자 폰·호롱불·책(초록) | 성공 | 성공 | 같음 |
| normal, 판정자 고개 돌리는 중 | 성공(눈치 바 절반) | 성공(눈치 바 절반) | 같음 |
| ghost(저승) | 들킴(`ghost`) "흑흑… 다 봤어요" | 들킴(`ghost`) | **슬라이딩 성공**(Perfect 판정은 틈 나이로 같게, 소매치기·무지개 없음) |
| thug, 뛰어든 뒤 `thugGraceSec` 안 | 뛰어들기 전 normal 판정 그대로 | 같음 | 공격 성공 |
| thug, 그 뒤 | 게임 오버(`thug`) "어딜 끼어들어!" | 게임 오버(`thug`) | **공격 성공**: 괴한을 날리고 그 틈으로. 인원 +1(괴한 몫 `thugBonus`, 보통 새치기 인원으로 센다) |
| 앞에 틈 없음 | 무시 | 무시 | 건달두목이면 두목 어깨빵, 아니면 무시 |
| 질주 중 | 1명 전진 | 1명 전진 | 1명 전진 |

- 슬라이딩·공격은 보통 새치기와 같이 다룬다: `count`·`stageCount`·`lineCount`·`crowd`·`sinceTicket`이 오르고, 눈치 바 0, Perfect·배율·콤보 질주·퍼펙트맨 질주·간발(눈치 85% 이상일 때만, 고개 돌림 간발은 없음)·스킬 게이지 충전이 모두 적용된다. 그래서 서버 검증(`maxCutsPerSec`, 점수 상한)에 새 항목이 필요 없다.
- 황금 티켓은 귀신·괴한 틈에 붙지 않는다(`golden`이면 kind는 normal). 무지개 티켓·소매치기도 normal 초록 틈에만(지금 규칙 그대로).
- 마법사 파랑새: 귀신은 고개를 돌리지 않는다(`ghost`면 `releaseBird`에서 건너뜀). 괴한은 새를 무시.
- 어깨빵으로 귀신·괴한 틈을 지나가는 것: 가운데 우선순위상 3번(가운데 행동)이 먼저라 생기지 않는다. 건달두목이 5명을 날리며 귀신·괴한 틈을 '지나치는' 경우는 지금처럼 그 틈이 사라진다(통과로 본다).

### 3-3. 출현 조건·확률

**우는 귀신(저승)** — `trySpawnGap`에서 판정자를 정한 직후:

- 조건: `rules.ghostChance > 0`, `stageCount >= ghostFromCount(5)`, 황금 틈 아님, 판정자가 폰(호롱불) 아님, 최근 연속 귀신 틈 수 < `ghostMaxInRow(2)`.
- 확률: `ghostChance` 보간(0명 18% → 300명 28%). 시작 5명까지는 귀신이 없어 기본 조작을 먼저 하게 한다.
- 귀신이 된 판정자: `ghost = true`, `lockT = ghostLockSec`(고개 고정), 틈이 메워지거나 쓰이면 원래 영혼으로 돌아간다(다음에 다시 판정자가 돼도 확률로 다시 정한다).
- **RNG 주의**: 1스테이지에서는 `ghostChance`가 0이므로 `rng.chance`를 아예 부르지 않는다(`if (rules.ghostChance > 0 && …)` 안에서만 뽑는다). 1스테이지 난수 순서를 바꾸면 '오늘의 줄'이 모두 달라지고 회귀 기준(§7-3)이 깨진다. 괴한도 같다.

**괴한(용사 모집)** — `update`에서 `thugCheckSec(0.25초)`마다:

- 조건: `rules.thugChance > 0`, `stageCount >= thugFromCount(10)`, 플레이어 바로 앞 칸(`playerSlot + 1`)에 normal 틈이 있음, 그 틈이 황금·무지개·소매치기 틈 아님, 틈 나이가 `thugMinAgeSec(0.3)` 이상이고 남은 수명이 `thugMinLeftSec(0.7)` 이상, 이동 중 아님, 화면에 다른 괴한 없음.
- 확률: 한 번 볼 때마다 `thugChance`를 4로 나눈 값(0.25초 간격 → 1초 안에 대략 `thugChance`)… 정확히는 S2가 '바로 앞 틈 1개당 괴한 비율'이 12%→22%가 되도록 맞춘다.
- 뛰어들기: 옆(왼쪽·오른쪽 무작위)에서 `thugJumpSec(0.25초)` 동안 틈으로 뛰어든다. 뛰어드는 동안에도 판정은 thug(유예 0.15초 제외). 괴한은 틈을 채우는 게 아니라 틈 칸에 서 있다: `persons`에 넣지 않고 `Gap`이 `thug: Person`을 갖는다(줄 슬롯 계산을 건드리지 않게).
- 괴한 틈 수명: 원래 틈 수명 그대로. 수명이 다하면 괴한은 앞을 보고 서 버리고(틈이 메워짐) 사라진다.
- '바로 앞 틈'이 아닌 틈에는 괴한이 나오지 않는다(사용자 메모: '바로 앞 틈에 갑자기 끼어드는').

### 3-4. 튜토리얼·안내 문구

- **처음 들어갈 때 안내 카드**(스테이지마다 1번, `seenStageRules`): 전환 연출 끝에 화면 가운데 카드. 제목 20px, 본문 15px 이상, `word-break: keep-all`, 버튼 '알겠어요'(높이 48px). 카드가 떠 있는 동안 게임은 시작 전(`phase: ready`)이라 막다른 화면이 아니다.
  - 저승: "저승 줄에 왔어요 / 위를 보며 우는 귀신 뒤 틈은 **가운데 버튼**으로 미끄러져 들어가요. 왼쪽·오른쪽으로 가면 들켜요."
  - 용사 모집: "용사 모집 줄이에요 / 바로 앞 틈에 괴한이 끼어들면 **가운데 버튼**으로 쳐내요. 그냥 왼쪽·오른쪽으로 가면 괴한에게 당해요. 책 읽는 사람 뒤 틈은 어느 쪽이든 괜찮아요."
- **진행 중 안내**: 지금 튜토리얼(처음 3명, `tutorial.ts`의 끄기 설정을 따른다)과 같은 방식으로, 그 스테이지의 처음 3번 '가운데 틈'에서 버튼 위에 손가락 SVG 안내와 짧은 말 "가운데!"(15px)를 띄운다. 튜토리얼을 껐으면 띄우지 않는다.
- **게임 오버 문구**(결과 요약): "저승 ○○ 줄에서 1,240명 새치기, 우는 귀신에게 들킴" / "용사 모집 ○○ 줄에서 … 괴한에게 당함".
- 게임 방법 화면(`rules` 모달)에 스테이지 탭 또는 '세계별 규칙' 절을 더한다(해금된 스테이지만).

---

## 4. 전환 연출과 스테이지 시작 흐름

### 4-1. 새 `Phase`: `"stageClear"`

`Phase = "ready" | "playing" | "rush" | "stageClear" | "over"`. 이 동안 `update`는 인물만 움직이고(`updatePersons(dt, true)`) 눈치 바·틈·시선·`playTime`이 멈춘다. 입력은 모두 무시한다. 게임 오버는 일어나지 않는다.

### 4-2. 클리어 처리 순서(`checkStageClear`)

`count`를 올리는 모든 경로 끝에서 부른다. `stageCount >= stageLength`이고 다음 playable 스테이지가 있을 때만(없으면 아무 일도 없이 계속 이어진다: 판타지 미구현 동안 용사 모집이 마지막).

1. 이번 이동의 이벤트(`cut`·`slide`·`attack`·`rushBlast`·`skillShove`)는 이미 나갔다. 이번 이동이 넘긴 초과 인원(예: 998에서 어깨빵 5명 → 1003)은 **끝난 스테이지에 남긴다**. 새 스테이지는 0부터.
2. 이번 이동이 일으킬 질주(황금 티켓 틈·무지개 4장·콤보·퍼펙트맨)는 지금 시작하지 않고 `carryRush = { kind, sec }`로 들고 간다.
3. 질주 중이었다면(`rushTap`이 넘김) 질주를 그 자리에서 멈추고 남은 시간을 `carryRush`로(최소 `comboRushSec`). `rushEnd` 유예(`rushEndNunchiHoldSec`)는 주지 않는다(새 스테이지 시작이 대신한다).
4. 애교 중이었다면(애교로 봐준 틈이 넘김) `pardonT = 0`.
5. 줄 도착 특전이 대기 중이면(`perkQueued`) 버리고, 대신 스테이지 클리어를 줄 도착 1번으로 친다: `linesCleared++`, `perkQueued = 1`(새 스테이지 시작 뒤에 뜬다). 즉 **스테이지마다 특전 13번**(80·160…960명 12번 + 클리어 1번).
6. 틈을 모두 지우고, `stageCounts.push(stageCount)`, `stagesCleared++`, `phase = "stageClear"`, `emit stageClear`.

그대로 이어지는 것: `count`·점수·배율·Perfect 연속(콤보 배율 유지)·황금 티켓 카운터(`sinceTicket`·대기 중인 황금 티켓)·무지개 티켓 장수·스킬 게이지·면죄부·고른 특전·이어하기 사용 여부(한 판 1회).
새로 시작하는 것: `stageCount`·`lineCount`·눈치 바(0, 2.5초 곡선)·줄(새 스테이지 인물로 다시 만든다)·추격 군중(0)·테마 순서.

### 4-3. 연출 순서(`stageTransitionSec` 3.2초, World·main)

| 시각 | 1→2(트럭) | 2→3(소환: 안) |
| --- | --- | --- |
| 0.0 | 'stageClear' 이벤트. 화면 위 배너 "1000명 돌파! 입장문 도착"(20px) | "1000명 돌파! 환생 대기 끝" |
| 0.0~0.6 | 줄 앞쪽에 입장문(문 게이트)이 다가오고 플레이어가 문 앞에 선다. 카메라 살짝 당김 | 빛 기둥이 내려온다 |
| 0.6~1.2 | 옆길에서 만화풍 트럭이 경적과 함께 들어온다 | 플레이어가 떠오른다 |
| 1.2 | 부딪힘: 화면 흰 번쩍 0.1초 + 카메라 흔들림 + 별 효과. 피·쓰러진 모습은 그리지 않는다 | 번쩍 |
| 1.2~2.0 | 플레이어가 회전하며 하늘로 날아가 화면 밖 | — |
| 2.0~2.4 | 검은 화면으로 바뀐다. 이 사이에 새 스테이지 줄을 만든다(배경은 미리 만들어 둔다: 4-5) | — |
| 2.4~3.2 | 저승: 위에서 영혼이 된 플레이어(호롱불·흐린 다리)가 천천히 내려와 줄 끝에 선다. 스테이지 이름 카드 "2 저승 · 빠른 환생 줄"(24px/15px) | 판타지 마을에 갑옷 차림으로 착지 |
| 3.2 | `game.enterNextStage()` → 처음이면 안내 카드(3-4), 아니면 바로 시작 | 같음 |

- 처음 본 뒤(이미 그 스테이지를 해금한 사람)에는 1.2초부터 화면을 누르면 2.4초로 건너뛴다.
- 효과음: 경적·쿵(WebAudio 합성, 지금 `sfx`에 함수 2개).
- `enterNextStage()`: 줄을 새로 만들고 `phase = "ready"` → main이 짧은 카운트다운(지금 3초 대신 1초, '준비… 출발!')을 돌리고 `start(0.6)`. `nunchiActive = false`(새 스테이지 첫 새치기 전에는 눈치 바가 차지 않는다: 게임 시작과 같다). 단, 마감(`firstMoveSec`)은 `count === 0`일 때만이라 이어 온 판에서는 작동하지 않는다. `carryRush`가 있으면 시작하자마자 그 질주를 시작한다('착지 질주').
- 이어 온 판에서 특전 고르기(`perkQueued`)는 카운트다운 뒤, `carryRush`가 있으면 그 질주가 끝난 뒤에 뜬다(지금 규칙 '질주 중 도착하면 끝난 뒤에'와 같다).

### 4-4. 스테이지를 골라 시작하는 흐름

- `newGame()`이 `new Game({ ..., stage: profile.selectedStage, themeOrder: 그 스테이지 테마 })`. `count = stageCount = 0`. 결과에 `startStage`를 보낸다.
- 일반 판 시작은 지금 그대로(3초 카운트다운). 그 스테이지의 `seenStageRules`가 없으면 카운트다운 전에 안내 카드.
- 오늘의 줄: 1스테이지 고정, 1000명을 넘기면 일반 판과 같이 이어서 넘어간다(§8 질문 7). `dailyInfo.themeOrder`는 1스테이지 테마만이라, 넘어간 뒤의 테마 순서는 `seed`로 정한다.

### 4-5. 배경 미리 만들기(렉 방지)

지금 `nextTheme` 배경을 미리 만드는 것처럼, `stageCount >= stageLength - 100`이 되면 다음 스테이지 첫 테마의 `sceneryJob`을 시작한다(여러 프레임에 나눠 만드는 지금 방식). 전환 연출 검은 화면(0.4초)에는 줄 인물 22명 생성·셰이더 예열(`materialVariants`)만 한다. 빌드가 끝나지 않았으면 검은 화면을 최대 1초 더 늘린다.

---

## 5. 아트 범위

### 5-1. 배경(`src/render/scenery.ts`)

`Decor`에 새 값을 더하고 `styleFor`·블록 생성 함수에 분기를 더한다. 새 테마는 `themes.ts`에 `stage` 필드와 함께.

| 스테이지 | 테마 줄(초안) | 배경 요소 | 빛 |
| --- | --- | --- | --- |
| 저승 | 삼도천 나루(`styx`), 염라 심판정(`court`), 환생 접수처(`rebirth`) | 검은 강·돌다리·연등 줄·붉은 기둥 문·안개·떠다니는 도깨비불(파티클) | 늘 밤(`night` 고정), 남색·보라 안개, 연등은 emissive |
| 용사 모집 | 길드 게시판(`guildhall`), 대장간 골목(`smithy`), 성문 광장(`castle`) | 나무·돌 집, 깃발, 방패·검 간판, 게시판, 횃불 | 낮 → 노을 → 밤(지금 시간대 순환 그대로) |

- 시간대 순환(낮→저녁→밤)은 1스테이지와 같이 '테마 한 바퀴마다'. 저승은 `nativeNight`로 고정.
- 저승의 '초록 틈'(폰 대신 호롱불 들여다보기)과 용사 모집의 '책 읽기'는 지금 폰 메시 자리를 바꿔 끼우는 것으로 충분하다(5-2).

### 5-2. 인물 외형(`src/render/characters.ts`)

`buildCharacter(look, topColors, player?, opts)`의 `BuildOpts`에 더한다.

```ts
export interface BuildOpts {
  angry?: boolean;
  /** 영혼: 다리 끝이 가늘어지며 흐려지고, 머리 위에 작은 호롱불 */
  soul?: boolean;
  /** 우는 귀신: 하얀 소복·긴 머리·위를 보는 자세·눈물(영혼 위에 덧입힌다) */
  ghost?: boolean;
  /** 판타지 종족·차림 */
  race?: "human" | "elf" | "dwarf";
  outfit?: "villager" | "mercenary" | "armor";
  /** 손에 든 물건(초록 틈 소품 겸용): 지금 phone 메시 자리를 바꾼다 */
  prop?: "phone" | "lantern" | "book";
  /** 플레이어 무기(용사 모집부터) */
  weapon?: "sword" | "axe" | "staff" | "club";
}
```

- 흐린 다리: **투명 재질을 쓰지 않는다**(정렬·과다 그리기 비용). 다리 메시를 아래로 갈수록 좁히고 끝에 꼬리(원뿔) 하나를 붙인 뒤, 정점 색으로 아래쪽을 안개 색에 섞는다. 몸 스키닝 메시에 같이 합친다(그리기 호출 증가 0).
- 호롱불: 머리 뼈에 붙는 작은 상자 + 손잡이를 몸 메시에 합치고, 빛은 **실제 조명(PointLight)을 쓰지 않고** 가산 혼합 스프라이트 하나. 줄 22명의 스프라이트는 `InstancedMesh` 하나로 묶는다(그리기 호출 +1).
- 엘프 귀·드워프 수염·갑옷 어깨: 머리·몸 파츠 메시를 추가해 같은 방식으로 합친다. 색은 재질 색만 바꾼다(지금 팔레트 방식).
- 우는 귀신: 판정자가 귀신이 될 때 그 사람만 새 리그로 바꾸지 말고(렉), **줄에 귀신 리그 3~4개를 미리 풀(pool)로 만들어 두고** 판정자 자리의 인물과 바꿔 보여 준다. 눈물 파티클은 화면에 1~2개뿐이라 일반 스프라이트.
- 괴한: 소매치기와 같은 방식(rules-balance 브랜치의 `buildCharacter(..., { angry: true })` + 두건)으로 풀 1개.
- 플레이어: 스킨(`PLAYER_SKINS`)은 그대로 두고 스테이지 덧옷만 얹는다. 저승은 `soul: true`, 용사 모집은 `weapon`(기본 칼, 마법사는 지팡이, 건달·건달두목은 몽둥이)과 망토. 슬라이딩(몸을 뒤로 눕히고 미끄러짐, 0.15초)·공격(칼 휘두르기 + 괴한 날아감) 동작은 `World.ts`의 이동 연출에 분기로 더한다.

### 5-3. 성능 주의

- 목표: 지금 1스테이지와 같은 프레임(중급 안드로이드 60fps 유지). 지금 구조는 인물마다 스키닝 메시 2개(몸·외곽선) + 멀리 있으면 디테일 끔(`setDetail`). 스테이지 파츠는 모두 이 2개에 합쳐 **인물당 그리기 호출을 늘리지 않는다**.
- 새 조명·그림자 맵·후처리 금지. 안개 색·배경색·emissive로만 분위기를 만든다.
- 스테이지가 바뀌면 이전 스테이지 배경 캐시를 비운다(`trimSceneryCache`). 인물 지오메트리 캐시(`G`)는 스테이지별 파츠를 처음 쓸 때 만든다.
- 트럭은 상자 6~8개를 합친 메시 1개 + 바퀴 InstancedMesh 1개. 전환 뒤 버린다.
- 용량: 텍스처는 지금처럼 캔버스로 그린다(이미지 파일 추가 없음). 빌드 용량 영향은 코드 수십 KB.
- 확인 방법: 개발 빌드에서 `renderer.info.render.calls`를 HUD에 잠깐 띄워 1스테이지·저승·용사 모집에서 비교(차이 +5 이내).

### 5-4. 파일 겹침

`characters.ts`는 캐릭터 세션 브랜치(`claude/characters-5db187`)가 크게 고친 파일이다. **그 브랜치가 병합된 뒤에만** S4(저승 아트)·S6(용사 모집 아트)이 작업한다. S4와 S6도 같은 파일을 고치므로 차례로 한다(S4 → S6).

---

## 6. 특전 재설계

### 6-1. 계산 근거

- 줄 도착: 스테이지마다 80·160…960명에서 12번 + 클리어 1번 = **13번**. 1·2스테이지를 이어 깨면 26번(26번째는 3스테이지 시작 직후).
- 시간 안에 고르지 않으면 무작위로 하나를 받는다(`main` 1a670f0). 그래서 '고르기 기회 = 단계 1개'로 계산할 수 있다.
- 목표: ① 1스테이지 13번 동안에는 다 채울 수 없다(고를 거리가 남는다) ② 2스테이지 끝(26번)에 모든 특전이 최대 단계 ③ 2스테이지에서는 3단계까지 오를 수 있는 특전은 3단계.
- 방법: 특전마다 '최대 단계'(1 또는 3)를 두고, 스테이지마다 `perkLevelCap`(1스테이지 2, 2스테이지부터 3)으로 그 스테이지에서 오를 수 있는 단계를 묶는다. `rollPerkOffer`는 `min(perkMax, stageCap)` 미만인 특전만 뽑는다.

### 6-2. 제안 표(안 B, 추천)

| 특전 | 1단계 값 | 최대 | 3단계 효과 | 바꾼 점 |
| --- | --- | --- | --- | --- |
| 🍵 침착함 `calm` | 10% | 3(←2) | 눈치 바 30% 느리게 | 최대 +1 |
| 🦅 매의 눈 `eagle` | 0.08초(←0.1) | 3(←2) | Perfect 0.6 → 0.84초 | 3단계가 너무 쉬워지지 않게 값 낮춤 |
| 🦵 튼튼한 다리 `stamina` | 0.5초 | 3 | 모든 질주 +1.5초 | 그대로 |
| 🌈 무지개 행운 `lucky` | 5%p | 3 | 무지개 티켓 15% → 30% | 그대로 |
| 🎫 황금 냄새 `golden` | 10명 | 3(←2) | 황금 티켓 30명 빨리(40~50명마다) | 최대 +1 |
| ⏳ 느긋한 줄 `patience` | 0.2초 | 3(←2) | 틈 +0.6초 | 최대 +1 |
| 📱 폰 삼매경 `phone` | 8%p | 3(←2) | 초록 틈 판정자 +24%p(저승 호롱불·용사 모집 책에도 같다) | 최대 +1, 이름은 스테이지별 소품으로 바꿔 보여 준다(§8 질문 9) |
| 👀 곁눈질 `peek`(새) | 0.1초 | 3 | 고개 돌리는 예고 동작 0.5 → 0.8초(그동안 어느 쪽이든 통과) | 새 특전. 모든 스테이지에서 쓸모 있음 |
| ⚡ 콤보 달인 `combo` | 1 | 1 | Perfect 4연속이면 질주 | 그대로 |
| 💕 비상 애교 `spare` | 1 | 1 | 한 번 봐줌 | 그대로 |

- 단계 합: 최대 3인 8종 × 3 + 최대 1인 2종 = **26** = 두 스테이지 고르기 26번. 2스테이지 클리어와 함께 마지막 단계가 채워진다.
- 1스테이지 상한(2단계)에서 채울 수 있는 합: 8 × 2 + 2 = 18 > 13 → 1스테이지에서는 다 채워지지 않는다(①).
- 1스테이지 13번 뒤 남는 단계 = 26 − 13 = 13 = 2스테이지 13번(②). 1스테이지에서 2단계까지 못 올린 것도 2스테이지에서 3단계까지 오른다(③).
- 3스테이지부터는 고를 특전이 없다: 줄 도착 때 카드 대신 '특전 완성' 보너스(§8 질문 8)를 줄지 정한다. 정하기 전까지는 지금 규칙(다 채우면 더 나오지 않음).
- 스테이지를 골라 2스테이지부터 시작하면 13번 동안 상한 3으로 고른다(다 채우지는 못한다: 1스테이지부터 이어 가는 게 유리, 결정 4와 맞다).

안 A(새 특전 없이): 7종 × 3 + 2 = 23. 2스테이지 800명쯤 모두 채워지고 남은 3번은 카드가 안 뜬다. 구현이 조금 작지만 '2스테이지를 깨면 완성'이라는 결정과 어긋나 B를 추천한다.

### 6-3. 고칠 곳

- `tuning.json` `perks`: 위 표 값. `peek` 추가(`{ "value": 0.1, "max": 3 }`).
- `perks.ts`: `PerkId`·`PERKS`에 `peek`(아이콘 👀, 바탕색 하나), `rollPerkOffer(rng, perks, cap)`에 상한 인자, `perkMax`는 절대 최대(서버 검증용) 그대로.
- `Game.ts`: `openPerkOffer`가 `this.rules.perkLevelCap`을 넘긴다. `peek` 효과는 `updatePersons`의 예고 시간(`telegraphSec + perkValue("peek")`).
- 서버 `validPerks`: 절대 최대(3)만 본다. '1스테이지에서 2단계를 넘었는가'는 서버가 확인하지 않는다(줄 도착 순서와 특전 순서를 맞춰 봐야 해서 복잡하고, 점수 상한에 주는 영향이 작다). `rushAllowance`는 `perkLevel`을 그대로 써서 3단계가 자동으로 반영된다.
- 특전 카드 UI: 스테이지 상한에 걸린 특전은 HUD 칩에 작은 'MAX' 대신 단계 숫자만(지금 그대로). 카드에 "이 세계에서는 2단계까지" 같은 문구는 넣지 않는다(카드가 짧아야 한다).
- GDD '줄 특전' 표 갱신.

---

## 7. 하위 세션 분할

### 7-0. 선행 조건(모든 세션 공통)

- `claude/rules-balance-23725f`, `claude/characters-5db187` 두 브랜치가 `main`에 병합돼 있다(병합은 상위 세션·사용자가 한다).
- 각 세션은 자기 worktree·브랜치에서 일하고 push·merge하지 않는다. 끝나면 커밋 해시를 보고한다.
- 공통 완료 검사:
  - `npx tsc --noEmit -p .`
  - `npx tsc --noEmit -p server`
  - `cd server && npm test`(서버 테스트 전부 통과)
  - 브라우저 360×720(`npm run dev`)에서 해당 화면 확인, 콘솔 오류 없음
  - 1스테이지 회귀 검사(§7-3)
  - `docs/GDD.md`의 해당 절 갱신

### 7-1. 세션 표

| 세션 | 목표 | 고칠 파일(이 세션만 고친다) | 선행 | 병렬 |
| --- | --- | --- | --- | --- |
| **S1 기반** | 스테이지 정의·`stageCount`·클리어/진입 로직(연출 없이)·Profile·RunStats·checkRun·서버·특전 재설계·회귀 기준 | 새 `src/game/stages.ts`, `src/config/tuning.json`(stages·perks), `src/config/tuning.ts`, `src/game/Game.ts`(스테이지 필드, `checkStageClear`, `enterNextStage`, `stageClear` phase, `diffCount`, 특전 상한, `peek`), `src/game/perks.ts`, `src/game/themes.ts`(`stage` 필드, 저승·용사 모집 테마 6종 데이터만: 기존 `decor` 재사용), `src/state/model.ts`, `server/src/game.ts`(sanitize·runs 칸은 선택), `server/test/run.mjs`, `server/test/sim.ts`, 새 `server/test/golden.mjs`(+fixture), `src/main.ts`의 `newGame`·`showResult` RunStats 부분과 `stageClear` 이벤트 임시 처리(토스트 + 1초 뒤 `enterNextStage`) | 7-0 | 단독(먼저) |
| **S2 규칙** | 가운데 행동(`tapCenter`)·`GapKind`(ghost·thug)·판정표·출현 확률·튜닝 키·시뮬 조정·사유별 결과 문구 | `src/game/Game.ts`(틈·입력 부분), `src/config/tuning.json`(ghost·thug 키), `server/test/sim.ts`(가운데 입력 봇), `src/main.ts`의 `useSkill`→`center()`·키보드·`onGameEvent` 새 case(`slide`·`attack`·`thugJump`·사유), `src/render/World.ts`는 **임시 표시만**(귀신 = 판정자 머리 위 💧 스프라이트, 괴한 = 소매치기 리그 재사용) | S1 | S3·S5와 병렬 |
| **S3 화면** | 스테이지 선택 화면·타이틀 연결·HUD 스테이지 표시·가운데 버튼 모양(늘 보임·밝기·88px)·진입 안내 카드·게임 방법 세계별 절·결과 요약 스테이지 이름 | `src/ui/Ui.ts`, `src/style.css`, 새 `src/assets/icons/center-slide.svg`·`center-attack.svg`·`center-swing.svg`·`lock.svg`, `src/main.ts`의 `showTitle`·화면 흐름·안내 카드 호출 | S1(데이터), S2와 `main.ts` 다른 부분 | S2·S5와 병렬 |
| **S4 저승 아트** | 저승 배경 3종·영혼(흐린 다리·호롱불)·우는 귀신 풀·플레이어 영혼 덧옷·슬라이딩 동작·호롱불 InstancedMesh | `src/render/scenery.ts`, `src/render/characters.ts`, `src/render/World.ts`(인물 생성·판정자 교체·슬라이딩 연출. S2 임시 표시를 걷어 낸다), `src/game/themes.ts`(저승 테마 색·대사만) | S1, S2 | S5와 `World.ts` 겹침 주의(아래) |
| **S5 전환 연출** | 입장문·트럭·날아감·검은 화면·영혼 착지·스테이지 이름 카드·건너뛰기·효과음·다음 스테이지 배경 미리 만들기·1000명 깃발 | 새 `src/render/transition.ts`(트럭·게이트·카메라 연출을 모두 여기), `src/render/World.ts`에는 `playStageTransition(kind, onMid, onEnd)`·`preloadStage(stage)` 두 메서드와 import만, `src/platform/audio.ts`의 `sfx`(경적·쿵 두 개), `src/main.ts`의 `stageClear` 처리(S1 임시 처리 교체) | S1 | S2·S3와 병렬. S4와 동시에 하면 `World.ts` 병합 충돌 가능: S5는 새 메서드 두 개만 더하고 기존 함수는 고치지 않는다 |
| **S6 용사 모집 아트** | 판타지 마을 배경 3종·용병/엘프/드워프/갑옷·책 소품·플레이어 무기·공격 동작·괴한 리그·괴한 뛰어들기 연출 | `src/render/scenery.ts`, `src/render/characters.ts`, `src/render/World.ts`(인물·공격 연출), `src/game/themes.ts`(용사 모집 테마 색·대사) | S4(같은 파일), S2 | 단독 |
| **S7 판타지 기획** | 판타지 스테이지 규칙을 사용자와 정해 GDD 절과 다음 계획 쓰기(구현 없음) | `docs/GDD.md`, `docs/stage-plan.md` 4스테이지 절 | §8 질문 답 | 언제든(문서만) |
| **S8 통합 확인** | 전체 병합 뒤 1→2→3 연속 플레이·선택 시작·서버 동기화·성능 비교·회귀 | 고치지 않음(문제는 해당 세션에 돌려보낸다) | S1~S6 | 마지막 |

순서: **S1 → (S2 · S3 · S5 병렬) → S4 → S6 → S8**, S7은 사용자가 답하면 언제든.

### 7-2. 세션별 완료 기준(공통 검사 + 아래)

- **S1**
  - `new Game()`(옵션 없음)의 동작이 지금과 같다: 골든 로그(§7-3) 일치.
  - `stage: "underworld"`로 만든 판은 눈치 바 2.5초에서 시작해 200명에서 1.5초, 틈 수명 2.0초에서 시작.
  - 시뮬(`server/test/sim.ts`)로 1스테이지 1000명 도달 시간을 재서 보고(봇 반응 0.35·0.5초, 각 50판 중앙값). 사용자 결정 7 '지금 유지'의 기준값으로 GDD에 적는다.
  - 시뮬로 `stageCount` 1000을 넘기면 `stageClear` → `enterNextStage` → 새 스테이지 `stageCount 0`, `count` 이어짐, `linesCleared +1`, 특전 13번째 카드.
  - 서버 테스트 §1-5의 ①~⑧ 추가·통과. 시뮬 판 결과가 `checkRun`을 통과(1스테이지만, 1→2 이어 감 두 경우).
  - 특전: 1스테이지에서 3단계 카드가 안 나오고, 2스테이지에서 나온다(단위 테스트). 26번 고르면 모두 최대.
- **S2**
  - 판정표 §3-2의 모든 칸을 단위 테스트로(Game을 직접 만들어 틈·판정자를 놓고 `tap`/`tapCenter`).
  - 시뮬: 저승에서 '가운데를 아는 봇'이 500명까지 생존율이 1스테이지 같은 구간과 비슷(±10%p), '모르는 봇'은 귀신 틈에서 반드시 끝남. 용사 모집 괴한 비율이 바로 앞 틈 기준 12%→22%.
  - 1스테이지 골든 로그 일치(귀신·괴한 난수를 1스테이지에서 뽑지 않음).
  - 브라우저: 저승을 개발용 쿼리(`?stage=underworld`, DEV 빌드만)로 바로 시작해 귀신 틈 가운데 통과·좌우 게임 오버 확인. 건달로 어깨빵 준비 상태에서 귀신 틈은 슬라이딩이 먼저 되고 게이지가 남는지 확인.
- **S3**
  - 360×720에서 스테이지 선택: 카드 3개(1·2·3)와 잠긴 판타지 표시, 각 카드 높이 72px 이상, 글자 15px 이상(보조 13px, 11px 이하 없음), `keep-all`, font-weight 400~700, 상단 네비 직접 그리지 않음, 꺾쇠·자물쇠는 SVG. 잠긴 스테이지를 누르면 막다른 화면 없이 해금 조건 토스트.
  - 가운데 버튼: 1스테이지 기본 캐릭터면 보이지 않음(지금과 같음), 2·3스테이지는 늘 보임, 누르는 영역 88px(개발 도구로 확인).
  - 진입 안내 카드는 스테이지마다 한 번, `seenRules {stage}` op가 서버에 반영.
- **S4**: 저승 3테마 배경·영혼·귀신이 보이고, 그리기 호출이 1스테이지 대비 +5 이내, 중급 기기 프레임 저하 없음(개발 빌드 HUD). 귀신 판정자로 바뀔 때 프레임 튐 없음(풀 사용).
- **S5**: 1000명을 넘길 때 트럭 연출 3.2초 → 저승 시작. 질주 중·어깨빵·애교 중에 넘겨도 순서 §4-2대로(시뮬 + 브라우저: 개발용 `?count=990`). 두 번째부터는 누르면 건너뜀. 전환 중 일시정지·앱 전환(오디오 포커스)에도 멈추고 이어짐.
- **S6**: 용사 모집 배경·인물·무기·공격·괴한 연출. 그리기 호출 기준 S4와 같다.
- **S8**: 1→2→3 연속 판(개발용 시작 인원)·각 스테이지 선택 시작·오늘의 줄·이어하기·애교·각 캐릭터 6+2종. 서버 개발 환경(`npm run dev:sync` + 서버 dev)에서 판 결과가 통과하고 해금이 다른 기기(새 세션)에서 보이는지.

### 7-3. 1스테이지 회귀 없음 확인 방법

1. **골든 로그(가장 중요, S1이 만든다)**: S1 작업을 시작하기 전 병합된 `main`에서 `server/test/golden.mjs`를 먼저 만든다. 시드 20개 × 캐릭터 8종 × 봇 반응 2가지로 `Game`을 180초씩 돌려 이벤트 열(`type`, `slot`, `side`, `count`, `score`, `perfect`, 특전 id)을 해시로 저장(`server/test/fixtures/stage1-golden.json`) → 커밋. 그 뒤 모든 세션은 `npm test`에서 이 해시가 같아야 한다. **특전 재설계(S1)는 특전 값·카드 뽑기를 바꾸므로**, 골든 로그는 ① '특전을 고르지 않는(시간 초과도 없이 바로 null로 넘기는) 봇'으로 한 번, ② S1 특전 변경 커밋 뒤 다시 찍은 것으로 한 번, 두 단계로 둔다. ①은 S1 전 과정에서 같아야 한다.
2. **오늘의 줄 시드**: 같은 날짜 시드의 첫 30개 틈 위치·판정자 시선이 바뀌지 않았는지(골든 로그에 포함).
3. **서버 테스트**: 기존 테스트가 고치지 않고 통과(예전 클라이언트 판 호환).
4. **브라우저 수동 확인(360×720)**: 타이틀 → 시작 → 튜토리얼 3명 → 특전 카드 → 황금 질주 → 게임 오버 → 이어하기 → 결과. 건달 어깨빵 버튼이 지금처럼 준비됐을 때만 나오는지. 결과 요약 문구가 지금과 같은지("○○ 줄에서 N명 새치기…").
5. **시간 기준**: S1이 잰 1스테이지 1000명 도달 시간이 S2~S6 뒤에도 ±5% 안.

---

## 8. 위험·미정 사항과 사용자에게 물을 것

### 8-1. 위험

| 위험 | 내용 | 대응 |
| --- | --- | --- |
| 교통사고·죽음 묘사 | '트럭에 치여 저승'은 이세계물 밈이지만, 게임 등급분류·앱인토스 검수에서 사고 묘사로 문제될 수 있다 | 만화풍(별·번쩍), 피·쓰러짐 없음, 트럭은 '환생 트럭' 간판. 검수 전 `/ait:launch`로 점검. 대안 연출(소환 마법진·문으로 빨려 들어감)을 S5에 같이 만들어 두고 설정 하나로 바꾼다 |
| 1000명은 길다 | 1스테이지 1000명까지 몇 분인지 아직 안 쟀다(한 판 1~3분 목표와 다름). 대부분은 저승을 못 본다 | S1이 시뮬로 측정해 보고. 사용자 결정 7(유지)은 지키되, 해금률이 너무 낮으면 질문 1 |
| 난수 순서 | 새 규칙이 1스테이지에서 `rng`를 한 번이라도 더 부르면 오늘의 줄이 모두 달라진다 | 스테이지 규칙 값이 0이면 뽑지 않음, 골든 로그 |
| 서버 배포 순서 | 새 필드를 모르는 서버가 2스테이지 판을 거절 | 서버 먼저 배포. 서버 테스트 ① |
| 특전 3단계 밸런스 | 매의 눈·느긋한 줄·침착함 3단계가 겹치면 2스테이지가 쉬워질 수 있다 | S1 시뮬로 생존율 확인, 값은 tuning만 고치면 됨 |
| `World.ts` 충돌 | S2(임시 표시)·S4·S5·S6이 모두 만진다 | S5는 새 파일 + 메서드 두 개, S2는 임시 표시만, S4·S6 차례로 |
| 가운데 버튼 오입력 | 좌우를 누르려다 아래 가운데를 누름 | 버튼은 화면 아래 가운데 88px뿐. 2스테이지 진입 안내에서 손가락 위치를 보여 줌. 플레이 테스트로 위치 조정(키 `centerBtnBottom`) |
| 칭호·코인 상한 | 2000명 판이면 코인 2000+, 하루 상한 5000에 빨리 닿음 | 지금 상한 유지(질문 6) |

### 8-2. 사용자에게 물을 질문

1. **1000명 길이**: 시뮬 측정 결과 1스테이지 1000명이 예를 들어 8분 이상이면, 스테이지 길이를 그대로 1000으로 둘까요, 아니면 1스테이지만 줄일까요?(결정 7은 '지금 유지'로 이해하고 계획했습니다)
2. **2·3스테이지 난이도 시작점**: 눈치 바만 2.5초로 다시 시작하고, 시선 속도·틈 수명은 '100명 난이도(틈 2.0초)'에서 시작하게 잡았습니다(`diffBase 100`). 더 쉽게(0) 또는 더 어렵게(150, 틈 1.8초) 할까요?
3. **보통 틈에서 가운데를 누르면**: 아무 일도 없게(시간 손해만) 잡았습니다. 들킴(게임 오버)으로 해서 '가운데도 읽어야 하는 입력'으로 만들까요?
4. **가운데 버튼 밝기 힌트**: 앞 틈이 귀신·괴한일 때 버튼이 밝아지는 힌트를 계속 둘까요, 처음 3번만 둘까요?
5. **Perfect 연속·배율**: 스테이지를 넘어갈 때 Perfect 연속과 배율을 이어 가게 잡았습니다. 끊을까요?
6. **칭호**: 지금 칭호는 900명(전설의 새치기꾼)이 끝입니다. 1000·2000·3000명 칭호(예: 저승 통과자, 용사)를 더하고 코인 보너스도 +10%·+11%로 이어 갈까요?
7. **오늘의 줄**: 1스테이지로 시작하고 1000명을 넘기면 일반 판처럼 저승으로 넘어가게 잡았습니다. 오늘의 줄은 1스테이지에서 계속 이어지게(넘어가지 않게) 할까요?
8. **특전 완성 뒤(3스테이지부터)**: 줄 도착 때 고를 특전이 없습니다. 코인 보너스·짧은 질주 같은 '완성 보상'을 줄까요, 그냥 안내만 띄울까요?
9. **특전 안 B**: 새 특전 '👀 곁눈질(고개 돌리는 예고 +0.1초)'을 넣어 26단계로 맞추는 안을 추천합니다. 괜찮을까요? '📱 폰 삼매경'은 저승에서 '🏮 호롱불 삼매경', 용사 모집에서 '📖 독서 삼매경'으로 이름만 바꿔 보여 줄까요?
10. **스테이지 선택 화면**: 해금된 스테이지가 1스테이지뿐인 신규 사용자도 첫 화면을 스테이지 선택으로 보여 줄까요, 아니면 해금 전에는 지금 타이틀로 바로 가고 타이틀에 '다음 세계: 저승(1000명을 넘기면 열려요)'만 보여 줄까요?
11. **트럭 연출**: 검수 위험(§8-1)을 감안해도 트럭으로 갈까요, 다른 연출(문으로 빨려 들어감 등)로 바꿀까요?
12. **용사 모집 괴한**: 괴한을 공격으로 치우면 인원 +1로 셌습니다. 보너스 점수(예: +3)나 코인을 더 줄까요? 괴한이 '바로 앞 틈'이 아닌 먼 틈에도 나올 수 있게 할까요?
13. **캐릭터 능력과 새 규칙**: 마법사 파랑새는 우는 귀신에게 통하지 않게 잡았습니다. 판다·애교부리기는 귀신·괴한에게도 한 번 봐주게 잡았습니다. 맞을까요?
14. **판타지(4스테이지) 규칙**: 메모가 '몬스터가 던지는 무기를 피함, 가운데 버튼은 양손 무기 휘두르기'에서 끊겼습니다. 아래 초안 중 어느 쪽인가요?
    - 안 ①(줄 규칙 유지): 지금처럼 틈 새치기는 그대로, 가끔 앞에서 몬스터가 무기를 던진다. 던진 무기가 날아오는 쪽(왼쪽/오른쪽)으로 가면 맞아서 게임 오버, 반대쪽으로 피한다. 가운데 휘두르기는 무기를 쳐내 앞사람 여럿을 한꺼번에 제친다(질주 비슷).
    - 안 ②(줄 없음): 줄 대신 전장을 앞으로 달리며 좌·우로 피하고, 가운데로 휘둘러 몬스터를 쓰러뜨린다(인원 = 쓰러뜨린 몬스터 수). 규칙이 크게 달라 별도 모드에 가깝다.
    - 공통으로 정할 것: 눈치 바가 있나(없으면 무엇으로 끝나나), 휘두르기에 재사용 대기 시간이 있나, 특전·질주가 그대로 쓰이나, 판타지에도 1000명 클리어가 있나(마지막 스테이지면 끝없이).

---

## 9. 부록: 고칠 함수 목록(찾기 쉽게)

| 파일 | 함수·위치 | 바꿀 것 | 세션 |
| --- | --- | --- | --- |
| `src/config/tuning.ts` | `nunchiFillSec(count, slow)` | 세 번째 인자 `startSec = TUNING.nunchiStartSec` | S1 |
| `src/config/tuning.ts` | 새 `stageRules(id)` | stages 블록 정규화 | S1 |
| `src/game/Game.ts` | `makePerson`·`gazeInterval`·`update`(maxGaps)·`gapLife` | `this.count` → `this.diffCount` | S1 |
| `src/game/Game.ts` | `nunchiFill` | `stageCount`, `rules.nunchiStartSec` | S1 |
| `src/game/Game.ts` | `trySpawnGap` 소매치기 조건 | `rules.pickpocket && stageCount >= …` | S1 |
| `src/game/Game.ts` | `doMove`·`rushTap`·`tapBoth`·`bossShove` | `stageCount += n`, 끝에 `checkStageClear()` | S1 |
| `src/game/Game.ts` | `changeTheme`·`themeAt` | 스테이지 테마 순서 | S1 |
| `src/game/Game.ts` | `openPerkOffer` | `rollPerkOffer(…, rules.perkLevelCap)` | S1 |
| `src/game/Game.ts` | 새 `tapCenter`·`slide`·`attack`, `trySpawnGap` 귀신, `update` 괴한 | §2·§3 | S2 |
| `src/game/perks.ts` | `PerkId`·`PERKS`·`rollPerkOffer` | `peek`, 상한 인자 | S1 |
| `src/state/model.ts` | `Profile`·`defaultProfile`·`normalizeProfile`·`RunStats`·`checkRun`·`applyOp(run/select/seenRules)` | §1-4·§1-5 | S1 |
| `server/src/game.ts` | `sanitizeSnapshot`, `runs` INSERT(선택) | §1-4 | S1 |
| `src/main.ts` | `newGame`·`showResult`(RunStats) | `stage`·`startStage`·`stageCounts` | S1 |
| `src/main.ts` | `useSkill`·keydown·`onGameEvent` | `center()`, 새 이벤트 | S2 |
| `src/main.ts` | `showTitle`·화면 흐름 | 스테이지 선택 | S3 |
| `src/main.ts` | `onGameEvent` `stageClear`·`stageStart` | 전환 연출 호출 | S5 |
| `src/ui/Ui.ts` | `updateSkill` → `updateCenter`, 새 `stageSelect`·`stageIntro`, `title` | §2-3·§3-4 | S3 |
| `src/render/World.ts` | `attach`·인물 생성·이동 연출 | 귀신·괴한·슬라이딩·공격 | S2(임시)·S4·S6 |
| `src/render/World.ts` | 새 `playStageTransition`·`preloadStage` | 전환 | S5 |
| `src/render/characters.ts` | `BuildOpts`·`buildCharacter`·`PLAYER_SKINS` 덧옷 | §5-2 | S4·S6 |
| `src/render/scenery.ts` | `Decor`·`styleFor`·블록 함수 | §5-1 | S4·S6 |
