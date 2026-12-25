import { TUNING, diff, nunchiFillSec, comboMultiplier, gapLifeSec, stageDiffCount, stageDiff, ghostChanceAt, type StageRules, type StageDiffKey } from "../config/tuning";
import { Rng } from "./rng";
import { THEMES, PERSONAS, GHOST_LINES, SLIDE_LINES, CUTTER_LINES, themeById, type Theme } from "./themes";
import { type StageDef, type StageId, stageDef, nextStage } from "./stages";
import { GUEST_RULES, type CostumeId } from "../state/costumes";
import { type PerkId, perkLevel, perfectRushNeed, perkMax, phoenixRushes, rollPerkOffer, rushAllowance } from "./perks";

/**
 * 쏙쏙 새치기 게임 규칙(렌더링과 분리된 순수 로직).
 *
 * 좌표: 줄은 정수 슬롯으로 표현한다. 플레이어는 슬롯 `playerSlot`에 있고,
 * 앞사람들은 그보다 큰 슬롯에 선다. 슬롯 하나가 비면 그게 "틈"이다.
 * 틈 g의 판정자는 바로 뒤 슬롯(g-1)에 선 사람이다.
 */

export type Side = "left" | "right";
export type Gaze = "left" | "right" | "phone" | "front";
/** 시간대: 테마를 한 바퀴 돌 때마다 낮 → 노을 지는 저녁 → 밤 → 다시 낮 */
export type TimeOfDay = "day" | "dusk" | "night";
const TIMES: TimeOfDay[] = ["day", "dusk", "night"];

/** stageClear: 스테이지를 깨고 다음 세계로 넘어가는 연출 중(규칙이 멈춘다) */
/** rise: 피닉스의 주인이 불기둥 속에서 되살아나는 중(phoenix.riseSec초, 입력을 받지 않는다). 끝나면 황금 질주(rush) */
export type Phase = "ready" | "playing" | "rush" | "stageClear" | "over" | "rise";
/** ghost: 우는 귀신 틈에 좌우로 들어가다 들킴, slideCaught: 보통 틈에 가운데로 미끄러지다 들킴(저승) */
export type OverReason = "caught" | "nunchi" | "closed" | "ghost" | "slideCaught" | "cutter";
/** 판정 종류. normal: 판정자 시선으로 좌우 판정, ghost: 우는 귀신(가운데 슬라이딩만 통과) */
export type GapKind = "normal" | "ghost" | "dokkaebi";
/** 가운데 버튼 결과 */
export type CenterResult = "ignored" | "buffered" | "rush" | "slide" | "shove" | "caught" | "fling";

export interface Look {
  hair: number; // 0..9
  top: number; // 0..9
  bottom: number; // 0..3
  skin: number; // 0..4
  hairColor: number; // 0..11
  topColor: number; // 0..15 (테마 팔레트 인덱스, 팔레트가 짧으면 나머지로 돈다)
  bottomColor: number; // 0..13
  height: number; // 0.92..1.08 배율
}

export interface Person {
  id: number;
  slot: number;
  gaze: Gaze;
  /** 예고 동작 중이면 바뀔 방향, 아니면 null */
  nextGaze: Gaze | null;
  telegraphT: number;
  changeT: number;
  /** 'front'(틈 메우러 걸어감) 상태가 끝나는 시간 */
  walkT: number;
  /** 고개를 돌리지 못하는 남은 시간(틈이 막 생긴 판정자) */
  lockT: number;
  /** 예고 동작이 끝난 뒤 이 시간만큼 고개를 고정한다(파랑새를 본 사람) */
  holdT: number;
  /** 초록 틈 판정자(1스테이지: 폰을 봄, 저승: 호롱불을 들여다봄). 양쪽 다 안전 */
  phone: boolean;
  /** 우는 귀신(저승): 고개를 돌리지 않고 위를 보며 운다. 그 뒤 틈은 가운데로만 지나간다 */
  ghost: boolean;
  /** 빨간 도깨비(저승)·검은 정장 요원(지구 탈출). 이 사람 앞 틈에 들어가면 눈치 바가 절반 찬 채로 시작한다 */
  dokkaebi: boolean;
  /** 새치기 NPC(지구 탈출): 내 바로 앞에 끼어든 사람과 그가 튀어나온 쪽. 가운데 버튼으로 그쪽으로 날린다 */
  cutter: Side | null;
  /** 특별한 손님(새치기 도감). 그 의상을 입고 서 있고, 제치면 도감에 실린다 */
  guest: CostumeId | null;
  look: Look;
  persona: string;
  waitedMin: number;
}

export interface Gap {
  id: number;
  slot: number;
  /** 생성 후 경과 */
  age: number;
  golden: boolean;
  /** 무지개 티켓이 놓인 쪽(초록 틈에만 생긴다). 그쪽으로 들어가면 티켓을 얻는다. 없으면 null */
  rainbow: Side | null;
  /** 소매치기가 기다리는 쪽(pickpocketFromCount명 이후 초록 틈에만). 그쪽으로 들어가면 보유 코인을 빼앗긴다. 없으면 null */
  thief: Side | null;
  kind: GapKind;
  /** 기본 수명에 더하는 시간(도깨비 틈 앞에 함께 생긴 틈) */
  extraLife: number;
}

/** 질주 종류: 황금 티켓 / Perfect 연속(콤보) / 무지개 티켓 / 퍼펙트맨(Perfect perfectManStreak 연속) / 피닉스의 주인 부활 */
export type RushKind = "golden" | "combo" | "rainbow" | "perfect" | "phoenix";

export type GameEvent =
  | { type: "start" }
  | { type: "gapSpawn"; gap: Gap }
  /** 줄 앞쪽(안개 너머) 한 사람이 특별한 손님이 됨. 이미 그려 둔 사람이면 그 모습으로 다시 그린다 */
  | { type: "guestSpawn"; person: Person; guest: CostumeId }
  /** 특별한 손님을 제침(한 판에 손님마다 한 번). first면 도감에 처음 실린다 */
  | { type: "guestMet"; person: Person; guest: CostumeId; first: boolean }
  | { type: "gapFill"; gapId: number; filler: Person | null }
  /** nearMiss: 아슬아슬 판정(판정자가 고개 돌리는 중이었거나 눈치 바가 거의 찬 채로 성공) */
  /** slide: 저승 가운데 슬라이딩으로 지나감(side는 의미 없음) */
  | { type: "cut"; side: Side; passed: Person[]; fromSlot: number; toSlot: number; perfect: boolean; mult: number; gained: number; golden: boolean; nearMiss: boolean; slide?: boolean }
  | { type: "tapIgnored"; side: Side | "center" }
  /** how: side(보는 쪽으로 들어감) / ghost(우는 귀신 틈에 좌우로) / slide(보통 틈에 가운데로) */
  | { type: "caught"; side: Side | "center"; by: Person; line: string; how: "side" | "ghost" | "slide" }
  /** 초보 도움: 보는 쪽(side)으로 들어가려다 되돌아옴. 판은 이어진다. left: 이 판에 남은 되돌리기 횟수 */
  /** free면 도움 횟수를 쓰지 않았다(1스테이지 되돌리기 구간이거나, 되돌린 직후 멈춘 동안 또 누른 것) */
  | { type: "oops"; side: Side; by: Person; left: number; free: boolean }
  /** 첫 질주 전: 눈치 바가 가득 찼지만 비우고 이어 간다(한 판에 한 번) */
  | { type: "oopsNunchi" }
  /** 새치기 NPC(지구 탈출)가 내 바로 앞에 끼어듦(side: 튀어나온 쪽). hold면 튜토리얼로 멈춰 가르친다 */
  | { type: "cutterIn"; person: Person; side: Side; hold: boolean }
  /** 가운데 버튼으로 새치기 NPC를 그가 들어온 쪽으로 날림 */
  | { type: "cutterFling"; person: Person; side: Side }
  /** 새치기 NPC를 날리지 않고 다음 틈으로 가려다 붙잡힘 */
  | { type: "cutterCaught"; side: Side; by: Person; line: string }
  /** 스테이지 stageLength명 돌파. to가 null이면 다음 세계가 없어 그대로 이어 간다 */
  | { type: "stageClear"; from: StageDef; to: StageDef | null; stageCount: number }
  /** 다음 세계 줄이 준비됨(enterNextStage). movedPerks: 폰 삼매경에서 저승 안개로 옮긴 단계 */
  | { type: "stageStart"; stage: StageDef; theme: Theme; carryRush: RushKind | null; movedPerks: number }
  | { type: "nunchiOver"; line: string }
  /** 시작하고 firstMoveSec 안에 한 번도 새치기하지 않아 줄이 마감됨 */
  | { type: "closed"; line: string }
  | { type: "rushStart"; duration: number; kind: RushKind }
  /** 무지개 티켓을 주움. count: 지금 모은 장수(다 모으면 0으로 돌아가며 무지개 질주가 시작된다) */
  | { type: "rainbowTicket"; side: Side; slot: number; count: number }
  /** 소매치기가 기다리던 쪽으로 들어감: 판은 계속되고, 보유 코인의 일부를 빼앗긴다(코인 계산은 model.ts의 pickpocket 작업) */
  | { type: "pickpocket"; side: Side; slot: number }
  | { type: "rushBlast"; person: Person; side: Side; fromSlot: number; toSlot: number }
  | { type: "rushEnd" }
  /** 줄 도착: 멈추지 않고 그 자리에서 다음 테마 줄로 이어진다 */
  | { type: "themeChange"; prev: Theme; theme: Theme; next: Theme; time: TimeOfDay; timeChanged: boolean }
  | { type: "revive" }
  /** 애교부리기(아이템) 또는 판다 능력으로 들킨 걸 봐줌: duration초 동안 틈이 모두 닫히고 눈치 바가 멈춘다 */
  /** 모르쇠 특전: 가득 찬 눈치 바를 한 번 비웠다 */
  | { type: "nunchiSaved" }
  /** 피닉스의 주인: 끝난 판에서 되살아나기 시작함(duration초 뒤에 kind가 phoenix인 rushStart가 온다). reason: 끝난 까닭 */
  | { type: "phoenix"; reason: OverReason; duration: number }
  /** 피닉스의 주인: 부활한 뒤 phoenix.rechargeCount명을 제쳐 부활을 다시 쓸 수 있음 */
  | { type: "phoenixReady" }
  | { type: "pardon"; kind: PardonKind; side: Side | "center"; by: Person; duration: number }
  /** 스킬 게이지가 다 차서 스킬을 쓸 수 있게 됨 / 쓰지 않고 지나가 사라짐 */
  | { type: "skillReady"; skill: SkillKind }
  | { type: "skillCancel"; skill: SkillKind }
  /** 건달 '어깨빵': 다음 틈까지 앞사람들을 날리고 들어간다 */
  /** 어깨빵. 건달은 틈이 생긴 직후에 쓰면 Perfect. boss면 건달두목: 틈과 상관없이 앞사람 bossShoveCount명을 날리고 늘 Perfect로 친다 */
  | { type: "skillShove"; passed: Person[]; fromSlot: number; toSlot: number; gained: number; boss?: boolean; perfect?: boolean; mult?: number }
  /** 마법사 '파랑새 마법': 이동한 쪽으로 새가 날아가고, 앞사람들이 그쪽으로 고개를 돌린다 */
  | { type: "skillBird"; side: Side; turned: Person[] }
  /** 줄 특전 고르기 시작: offer 2장(왼쪽·오른쪽 순서), duration초 안에 좌/우로 고른다. round/of: 줄 하나에서 몇 번째 고르기인지(특전 사는 2번) */
  | { type: "perkOffer"; offer: PerkId[]; duration: number; round: number; of: number }
  /** 특전을 고름(perk) 또는 시간이 지나 그냥 넘어감(perk: null) */
  | { type: "perkPick"; perk: PerkId | null; side: Side | null; level: number };

/** 스킬 캐릭터: 건달(shove) · 마법사(bird) */
export type SkillKind = "shove" | "bird";
export const SKILL_NAMES: Record<SkillKind, string> = { shove: "어깨빵", bird: "파랑새 마법" };

/** 들켜도 애교로 넘어가는 면죄부: 판다 능력(한 판 1회) 또는 '애교부리기' 아이템(저장 키는 예전 이름 phone 그대로) */
export type PardonKind = "panda" | "phone" | "perk";

export interface GameOptions {
  seed?: number;
  /** 눈치 바 차는 시간 배율(고양이 옷 능력: 1.1). 1차 출시는 1. */
  nunchiSlow?: number;
  /** 모든 질주 시간 추가 비율(초록 근육맨: 0.2 = 20% 더 길게). 황금 티켓·콤보 질주 등 질주 전부에 붙는다 */
  rushBonusRatio?: number;
  /** 판다 능력: 한 판에 1회 들켜도 봐줌 */
  pandaPardon?: boolean;
  /** '애교부리기' 아이템을 이번 판에 들고 들어왔는지(쓰면 사라진다) */
  phonePardon?: boolean;
  /** 줄 순서(THEMES 인덱스). 비우면 전체 테마를 순서대로 */
  themeOrder?: number[];
  /** 스킬 캐릭터의 스킬(없으면 null) */
  skill?: SkillKind | null;
  /** 건달두목: 어깨빵이 틈과 상관없이 앞사람 bossShoveCount명을 날리고 Perfect로 친다(skill은 "shove") */
  bossShove?: boolean;
  /** 퍼펙트맨: Perfect perfectManStreak(5, 콤보 달인 특전이면 4)번 연속마다 perfectManRushSec(2)초 황금 질주 */
  perfectRush?: boolean;
  /** 줄에 도착할 때마다 특전을 몇 번 고르는지(특전 사: 2, 나머지 1) */
  perkPicks?: number;
  /** 점수 배율(황금왕: 1.2). 판정·인원에는 영향 없음 */
  scoreMult?: number;
  /** 황금 티켓 질주·콤보 질주에 더하는 초(황금왕) */
  kingRushSec?: number;
  /** 피닉스의 주인: 어떤 이유로든 판이 끝날 때 되살아나 황금 질주를 한다. phoenix.rechargeCount명을 더 제치면 다시 쓸 수 있다 */
  phoenix?: boolean;
  /** 시작 스테이지(기본 queue) */
  stage?: StageId;
  /** 튜토리얼이 켜진 스테이지(저승: 처음 tutorialCuts번의 틈을 보통·귀신 번갈아 낸다) */
  tutorialStages?: StageId[];
  /** 초보 도움: 판 누적 beginner.oopsUntil명 전까지 보는 쪽으로 들어가도 이 횟수만큼은 끝내지 않고 되돌린다(튜토리얼이 켜진 판만, 0이면 끔) */
  oops?: number;
  /** 1스테이지 되돌리기(튜토리얼이 켜진 판): rookie.safeUntil명까지 횟수 제한 없이 되돌리고, 첫 질주 전에는 눈치 바도 한 번 봐준다 */
  rookie?: boolean;
  /** 이미 만난 특별한 손님(다시 나올 확률이 낮아지고, 만나도 '새 손님' 알림이 없다) */
  guestsMet?: CostumeId[];
  /** 입은 의상에 맞춘 대사(없으면 줄 테마 대사) */
  costumeLines?: { caught: string[]; nunchi: string[] } | null;
}

const LINE_AHEAD = 22; // 플레이어 앞으로 생성해 두는 인원(화면엔 10~12명 + 안개 너머)

/** 이동이 끝나기 이만큼 전부터 누른 입력만 버퍼에 넣는다(초) */
const BUFFER_SEC = 0.08;

export class Game {
  phase: Phase = "ready";
  rng: Rng;
  readonly opts: Required<GameOptions>;

  playerSlot = 0;
  persons = new Map<number, Person>(); // slot -> person
  gaps: Gap[] = [];

  /** 누적 새치기 인원(점수·코인·1스테이지 칭호 기준). 스테이지를 넘어도 이어진다 */
  count = 0;
  /** 지금 스테이지 */
  stage: StageDef;
  /** 이 판을 시작한 스테이지 */
  readonly startStage: StageId;
  /** 지금 스테이지 안에서 제친 인원(난이도·클리어 기준) */
  stageCount = 0;
  /** 지나온(넘어간) 스테이지의 최종 stageCount */
  stageCounts: number[] = [];
  /** 스테이지 클리어(stageLength명) 횟수. 마지막 스테이지 클리어도 센다 */
  stagesCleared = 0;
  /** 이번 스테이지를 이미 클리어했는지(마지막 스테이지에서 계속 이어 갈 때) */
  private clearedThisStage = false;
  /** 다음 스테이지 시작하자마자 이어 갈 질주(클리어한 이동이 일으킨 질주) */
  private carryRush: { kind: RushKind; sec: number } | null = null;
  /** 연달아 나온 귀신 틈 수 */
  private ghostRow = 0;
  /** 지금 스테이지 줄 테마들(순서대로 돈다) */
  private lineThemes: Theme[];
  /** 이번 줄에서 새치기한 인원(줄 도착 기준) */
  lineCount = 0;
  score = 0;
  perfectStreak = 0;
  mult = 1;
  maxStreak = 0;
  perfects = 0;
  /** 아슬아슬 판정('간발!') 횟수 */
  nearMisses = 0;

  nunchi = 0; // 0..1
  nunchiActive = false;
  crowd = 0; // 뒤에 따라붙은 화난 사람 수

  themeIndex = 0;
  linesCleared = 0;

  rushT = 0;
  /** 이번 질주의 전체 길이(게이지 표시용) */
  rushMax = 0;
  rushCount = 0;
  sinceTicket = 0;
  /** 다음 황금 티켓까지 제쳐야 하는 인원 */
  ticketNext: number = TUNING.ticketFirst;
  ticketPending = false;
  /** 지금 모은 무지개 티켓(rainbowTicketNeed장이면 무지개 질주) */
  rainbowTickets = 0;
  /** 이번 판에 시작한 무지개 질주 횟수(서버 검증용) */
  rainbowRushes = 0;
  /** 이번 판에 소매치기를 당한 횟수 */
  pickpockets = 0;
  /** 지금(또는 마지막) 질주의 종류 */
  rushKind: RushKind = "golden";
  /** 질주 중 1명 제칠 때마다 얻는 점수(무지개 질주는 rainbowRushPointMult배) */
  rushPoints = 1;
  /** 질주가 끝난 뒤 첫 틈은 녹색(판정자가 폰을 봐서 어느 쪽이든 안전)으로 낸다: 질주 연타가 그대로 들켜 끝나지 않게 */
  private safeNextGap = false;

  playTime = 0;
  revived = false;

  /** 피닉스의 주인이 마지막으로 되살아났을 때의 누적 인원(부활을 쓸 수 있으면 null). 스테이지를 넘어도 이어진다 */
  private phoenixAt: number | null = null;
  /** 불기둥 속에서 되살아나는 남은 시간(초). 끝나면 황금 질주가 시작된다 */
  private riseT = 0;
  /** 이번 판에 피닉스로 되살아난 횟수 */
  phoenixRevives = 0;
  /** 피닉스 부활 준비 정도 0~1(1이면 쓸 수 있음). 피닉스의 주인이 아니면 null */
  get phoenixCharge(): number | null {
    if (!this.opts.phoenix) return null;
    return this.phoenixAt == null ? 1 : Math.min(1, (this.count - this.phoenixAt) / Math.max(1, TUNING.phoenix.rechargeCount));
  }

  overReason: OverReason | null = null;
  /** 들킨 판에서 내가 들어가려던 쪽(보는 쪽으로 들어갔을 때만, 결과 팝업의 '왜 들켰는지' 안내용) */
  overSide: Side | null = null;
  /** 초보 도움 되돌리기 남은 횟수 */
  oopsLeft = 0;
  /** 이번 판에 질주를 한 번이라도 시작했는지(눈치 바를 봐주는 것은 여기서 끝난다) */
  private rushedOnce = false;
  /** 이번 판에 눈치 바를 이미 한 번 봐줬는지(한 판에 한 번만) */
  private nunchiPardoned = false;
  /** 첫 새치기 전 경과 시간(마감 판정) */
  idleT = 0;

  /** 첫 새치기 전이면 마감까지 남은 초, 아니면 null */
  get firstMoveLeft(): number | null {
    return this.stageCount === 0 && this.phase === "playing" ? Math.max(0, TUNING.firstMoveSec - this.idleT) : null;
  }
  overBy: Person | null = null;
  overLine = "";

  /** 남은 면죄부(판다 → 애교부리기 순서로 쓴다) */
  pardons: PardonKind[] = [];
  pardonsUsed: PardonKind[] = [];
  /** 애교 중 남은 시간: 이 동안은 틈이 없고, 눈치 바가 0에서 멈추며, 입력을 받지 않는다 */
  pardonT = 0;
  /** 이어하기로 다시 시작한 뒤 남은 숨 돌릴 시간: 이 동안은 눈치 바가 0에서 오르지 않는다 */
  reviveT = 0;
  /** 눈치 바가 오르지 않고 지금 값에서 멈추는 남은 시간(특전을 고른 직후·질주가 끝난 직후) */
  nunchiHoldT = 0;
  /** 숨 고르기 특전: Perfect 뒤 눈치 바가 쉬는 남은 시간 */
  private breathT = 0;
  /** 초보 도움으로 되돌아온 뒤 남은 멈춤(초): 새 틈이 열리지 않고, 있던 틈과 첫 새치기 마감도 기다려 준다 */
  oopsHoldT = 0;

  /** 이번 판에 고른 줄 특전(같은 특전을 또 고르면 두 번 들어간다 = 단계) */
  perks: PerkId[] = [];
  /** 이번 판에 다 쓴 특전(비상 애교). 고른 목록(perks)에는 그대로 남아 다시 나오지 않고, HUD는 흐리게 보여 준다 */
  spentPerks: PerkId[] = [];
  /** 지금 보여 주는 특전 2장(왼쪽·오른쪽). 고르는 중이 아니면 null */
  perkOffer: PerkId[] | null = null;
  /** 특전 고르기 남은 시간 */
  perkT = 0;
  /** 아직 보여 주지 못한 특전 고르기(0 또는 1). 질주·애교 중에 줄에 도착하면 끝난 뒤 보여 준다 */
  private perkQueued = 0;
  /** 특전 2장을 뽑는 난수(줄 배치와 따로 둬서, 같은 시드면 고른 대로 같은 특전이 나온다) */
  private perkRng: Rng;
  /** 특별한 손님을 정하는 난수(줄 배치 난수 순서를 바꾸지 않는다) */
  private guestRng: Rng;
  /** 이번 판에 나온 손님과 제친 손님 */
  private guestSeen: CostumeId[] = [];
  guests: CostumeId[] = [];

  /** 스킬 게이지: 마지막으로 스킬을 쓰거나 놓친 뒤 틈으로 이동한 횟수 */
  skillCharge = 0;
  /** 스킬이 준비되기까지 필요한 이동 횟수. 마법사(파랑새)는 따로 잡는다 */
  get skillChargeMax(): number {
    if (this.opts.skill === "bird") return TUNING.skillChargeBird;
    return this.opts.bossShove ? TUNING.bossSkillCharge : TUNING.skillCharge;
  }
  get skillReady(): boolean {
    return !!this.opts.skill && this.skillCharge >= this.skillChargeMax;
  }
  /** 화면에 보이는 스킬 이름(건달두목은 '두목 어깨빵') */
  get skillName(): string {
    if (!this.opts.skill) return "";
    return this.opts.bossShove ? "두목 어깨빵" : SKILL_NAMES[this.opts.skill];
  }

  private moveT = 0; // 이동 연출 잔여 시간(입력 버퍼 기준)
  private buffered: Side | "center" | null = null;
  private spawnT = 0;
  private nextId = 1;
  private listeners: ((e: GameEvent) => void)[] = [];

  constructor(opts: GameOptions = {}) {
    const order = opts.themeOrder?.filter((i) => i >= 0 && i < THEMES.length) ?? [];
    this.opts = {
      seed: opts.seed ?? (Math.random() * 2 ** 32) >>> 0,
      nunchiSlow: opts.nunchiSlow ?? 1,
      rushBonusRatio: opts.rushBonusRatio ?? 0,
      pandaPardon: opts.pandaPardon ?? false,
      phonePardon: opts.phonePardon ?? false,
      themeOrder: order.length ? order : THEMES.map((_, i) => i),
      skill: opts.skill ?? null,
      bossShove: opts.bossShove ?? false,
      perfectRush: opts.perfectRush ?? false,
      perkPicks: Math.max(1, Math.floor(opts.perkPicks ?? 1)),
      scoreMult: opts.scoreMult ?? 1,
      kingRushSec: opts.kingRushSec ?? 0,
      phoenix: opts.phoenix ?? false,
      stage: opts.stage ?? "queue",
      tutorialStages: opts.tutorialStages ?? [],
      oops: Math.max(0, Math.floor(opts.oops ?? 0)),
      rookie: opts.rookie ?? false,
      guestsMet: opts.guestsMet ?? [],
      costumeLines: opts.costumeLines ?? null,
    };
    this.oopsLeft = this.opts.oops;
    this.stage = stageDef(this.opts.stage);
    if (!this.stage.playable) this.stage = stageDef("queue");
    this.startStage = this.stage.id;
    this.lineThemes = this.stage.id === "queue" ? this.opts.themeOrder.map((i) => THEMES[i]) : this.stageThemes(this.stage);
    if (this.opts.pandaPardon) this.pardons.push("panda");
    if (this.opts.phonePardon) this.pardons.push("phone");
    this.rng = new Rng(this.opts.seed);
    this.perkRng = new Rng((this.opts.seed ^ 0x5bd1e995) >>> 0);
    this.guestRng = new Rng((this.opts.seed ^ 0x2545f491) >>> 0);
    this.buildLine();
  }

  get theme(): Theme {
    return this.themeAt(this.themeIndex);
  }

  private themeAt(i: number): Theme {
    const o = this.lineThemes;
    return o[i % o.length];
  }

  private stageThemes(st: StageDef): Theme[] {
    const list = st.themes.map((id) => themeById(id)).filter((t): t is Theme => !!t);
    return list.length ? list : [THEMES[0]];
  }

  /** 지금 스테이지 규칙 */
  get rules(): StageRules {
    return this.stage.rules;
  }

  /** 1스테이지 난이도 표를 읽을 인원(저승은 0~6명 = 0명, 7명부터 500명 + …) */
  get diffCount(): number {
    return stageDiffCount(this.rules, this.stageCount);
  }

  /** 지금 난이도 값: 스테이지 전용 표(저승)가 있으면 그 표를 stageCount로(튜토리얼 동안은 튜토리얼 값), 없으면 1스테이지 표 */
  private dv(key: StageDiffKey): number {
    const own = stageDiff(this.stage.id, key, this.stageCount, this.inTutorial);
    if (own != null) return own;
    if (key === "nunchiSec") return nunchiFillSec(this.diffCount);
    if (key === "gapLifeSec") return gapLifeSec(this.diffCount);
    return diff(key, this.diffCount);
  }

  /** 저승·지구 탈출 튜토리얼 구간: 도깨비(요원) 안내, 지구 탈출은 새치기 NPC 안내까지 마칠 때까지. 늦어도 처음 tutorialCuts명까지 */
  get inTutorial(): boolean {
    const lessons = this.dkLessonDone && (this.rules.cutterChance <= 0 || this.cutLessonDone);
    return this.rules.tutorialCuts > 0 && !lessons && this.stageCount < this.rules.tutorialCuts && this.opts.tutorialStages.includes(this.stage.id);
  }

  /** 지금 내 바로 앞에 끼어든 새치기 NPC(없으면 null) */
  get cutter(): Person | null {
    const per = this.persons.get(this.playerSlot + 1);
    return per?.cutter ? per : null;
  }

  /** 결과에 보낼 스테이지별 인원(지나온 순서대로, 마지막이 끝난 스테이지) */
  get allStageCounts(): number[] {
    return [...this.stageCounts, this.stageCount];
  }

  on(fn: (e: GameEvent) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((f) => f !== fn));
  }
  private emit(e: GameEvent) {
    for (const fn of this.listeners) fn(e);
  }

  /** @param firstGapSec 첫 틈이 생기기까지(카운트다운 뒤에는 바로 생기게 짧게 준다) */
  start(firstGapSec = 0.8) {
    if (this.phase !== "ready") return;
    this.phase = "playing";
    this.spawnT = firstGapSec;
    this.emit({ type: "start" });
    // 클리어한 이동이 일으킨 질주는 새 세계에 내리자마자 이어 간다('착지 질주')
    const c = this.carryRush;
    if (c) {
      this.carryRush = null;
      this.beginRush(c.sec, c.kind);
    }
  }

  // ───────────────────────── 줄 생성 ─────────────────────────

  private buildLine() {
    this.persons.clear();
    this.gaps = [];
    this.fillAhead();
  }

  private fillAhead() {
    const p = this.playerSlot;
    for (let s = p + 1; s <= p + LINE_AHEAD; s++) {
      if (!this.persons.has(s) && !this.gapAt(s)) this.persons.set(s, this.makePerson(s));
    }
  }

  private makePerson(slot: number): Person {
    const r = this.rng;
    const behind = this.persons.get(slot - 1);
    let look: Look;
    // 조합 규칙: 바로 옆 사람과 머리모양·상의색이 둘 다 같지 않게
    do {
      look = {
        hair: r.int(0, 9),
        top: r.int(0, 9),
        bottom: r.int(0, 3),
        skin: r.int(0, 4),
        hairColor: r.int(0, 11),
        topColor: r.int(0, 15),
        bottomColor: r.int(0, 13),
        height: r.range(0.92, 1.08),
      };
    } while (behind && behind.look.hair === look.hair && behind.look.topColor === look.topColor);
    const phone = r.chance(this.dv("phoneRatio") + this.perkValue("phone"));
    // 도깨비는 저승에서만 뽑는다(1스테이지는 난수를 더 뽑지 않아 난수 순서가 그대로다). 둘이 붙어 서지 않는다
    const dk = this.rules.dokkaebiChance > 0 && r.chance(this.rules.dokkaebiChance * this.badNpcMult) && !behind?.dokkaebi;
    return {
      id: this.nextId++,
      slot,
      gaze: phone ? "phone" : r.chance(0.5) ? "left" : "right",
      nextGaze: null,
      telegraphT: 0,
      changeT: this.gazeInterval(),
      walkT: 0,
      lockT: 0,
      holdT: 0,
      phone,
      ghost: false,
      dokkaebi: dk,
      cutter: null,
      guest: null,
      look,
      persona: r.pick(PERSONAS),
      waitedMin: r.pick([10, 20, 30, 40, 60, 90, 120]),
    };
  }

  // ───────────────────────── 특별한 손님(새치기 도감) ─────────────────────────

  /** 사람을 제칠 때마다: 손님을 제쳤으면 알리고, 조건이 맞으면 다음 손님을 줄 앞쪽에 세운다 */
  private updateGuests(passed: Person[]) {
    for (const per of passed) {
      const g = per.guest;
      if (!g || this.guests.includes(g)) continue;
      this.guests.push(g);
      this.emit({ type: "guestMet", person: per, guest: g, first: !this.opts.guestsMet.includes(g) });
    }
    if (this.stage.id !== "queue" || this.startStage !== "queue") return;
    if (this.count >= GUEST_RULES.pajamaFrom) this.spawnGuest("pajama");
    if (this.theme.id === GUEST_RULES.santaTheme && this.perfects >= GUEST_RULES.santaPerfects) this.spawnGuest("santa");
  }

  /** 손님마다 한 판에 한 번. 이미 만난 손님은 가끔만 다시 나온다 */
  private spawnGuest(guest: CostumeId) {
    if (this.guestSeen.includes(guest)) return;
    const from = this.playerSlot + GUEST_RULES.ahead;
    let per: Person | undefined;
    for (let s = from; s <= this.playerSlot + LINE_AHEAD && !per; s++) {
      const q = this.persons.get(s);
      if (q && !q.phone && !q.dokkaebi && !q.ghost && !q.cutter && !q.guest) per = q;
    }
    if (!per) return; // 세울 사람이 없으면 다음에 다시
    this.guestSeen.push(guest);
    if (this.opts.guestsMet.includes(guest) && !this.guestRng.chance(GUEST_RULES.againChance)) return;
    per.guest = guest;
    this.emit({ type: "guestSpawn", person: per, guest });
  }

  /** 시선이 바뀌기까지 간격. 저승 안개 특전만큼 길다(난수는 더 뽑지 않는다) */
  private gazeInterval(): number {
    return this.rng.range(this.dv("gazeChangeMinSec"), this.dv("gazeChangeMaxSec")) * (1 + this.perkValue("mist"));
  }

  gapAt(slot: number): Gap | undefined {
    return this.gaps.find((g) => g.slot === slot);
  }

  /** 슬롯 범위 [from, to)의 사람·틈을 delta만큼 이동 */
  private shiftRange(from: number, to: number, delta: number) {
    const moved: Person[] = [];
    for (const [s, per] of this.persons) if (s >= from && s < to) moved.push(per);
    for (const per of moved) this.persons.delete(per.slot);
    for (const per of moved) {
      per.slot += delta;
      this.persons.set(per.slot, per);
    }
    for (const g of this.gaps) if (g.slot >= from && g.slot < to) g.slot += delta;
  }

  // ───────────────────────── 틈 ─────────────────────────

  private trySpawnGap() {
    const p = this.playerSlot;
    const [lo, hi] = TUNING.gapSlotRange;
    const candidates: number[] = [];
    // 틈은 늘 플레이어에게 가까운 쪽부터 생긴다: 앞에 틈이 없으면 바로 앞(p+lo부터) 가장 가까운 자리,
    // 이미 틈이 있으면 가장 먼 틈보다 더 뒤쪽(먼 쪽)에만 생긴다. 그래서 기존 틈 사이에 끼어 생기는 일이 없다
    const slots = this.gaps.filter((g) => g.slot > p).map((g) => g.slot);
    const near = slots.length ? Math.max(...slots) + 2 : p + lo;
    const far = slots.length ? Math.max(...slots) + 3 : p + hi;
    // 단, 플레이어 앞 gapMaxAhead칸보다 멀리는 만들지 않는다(안개 속 틈 방지). 앞 틈들이 메워지거나 쓰이면 다시 생긴다
    let last = Math.min(Math.max(p + hi, far), p + TUNING.gapMaxAhead);
    // 저승 끝자락: 줄 끝(남은 인원의 마지막 사람) 너머 염라대왕 뒤에는 틈을 내지 않는다. 판정자가 마지막 사람까지만
    if (this.stage.id === "underworld" && !this.clearedThisStage) {
      const left = TUNING.stageLength - this.stageCount;
      if (left > 0 && left <= TUNING.gapMaxAhead + 2) {
        let seen = 0;
        for (let s = p + 1; s <= p + LINE_AHEAD; s++) {
          if (this.persons.has(s) && ++seen === left) {
            last = Math.min(last, s + 1);
            break;
          }
        }
      }
    }
    for (let s = Math.max(p + lo, near); s <= last; s++) {
      const here = this.persons.get(s);
      const judge = this.persons.get(s - 1);
      if (!here || !judge) continue;
      if (judge.cutter) continue; // 끼어든 새치기 NPC 앞에는 틈을 내지 않는다(날려야 할 사람)
      if (judge.walkT > 0 || judge.nextGaze) continue; // 판정자가 걷거나 고개 돌리는 중이면 피함
      if (this.gapAt(s + 1) || this.gapAt(s - 1)) continue;
      candidates.push(s);
    }
    if (!candidates.length) return;
    // 앞에 틈이 없으면 gapSlotRange 안에서 고르게 무작위(늘 바로 앞에만 생기지 않게), 뒤에 덧붙일 때는 가까운 쪽 가중
    candidates.sort((a, b) => a - b);
    const s = slots.length ? candidates[Math.min(candidates.length - 1, Math.floor(this.rng.next() ** 1.6 * candidates.length))] : candidates[Math.floor(this.rng.next() * candidates.length)];

    // 줄이 앞으로 당겨지면서 틈이 생긴다: s 이상을 한 칸 앞으로
    this.shiftRange(s, Number.POSITIVE_INFINITY, 1);
    const golden = this.ticketPending;
    if (golden) this.ticketPending = false;
    const judge = this.persons.get(s - 1);
    const safe = this.safeNextGap && !golden && !!judge;
    if (safe) {
      this.safeNextGap = false;
      judge.phone = true;
      judge.gaze = "phone";
      judge.ghost = false;
      judge.nextGaze = null;
      judge.holdT = 0;
    }
    // 우는 귀신(저승): 초록이 아닌 판정자만. 1스테이지는 ghostChance가 0이라 난수를 뽑지 않는다(난수 순서 유지)
    let kind: GapKind = "normal";
    if (judge && !golden && !safe && this.rules.ghostChance[1] > 0) {
      if (this.inTutorial) {
        // 튜토리얼: 보통 → 귀신 → 보통 → … (틈이 닫혀 놓치면 같은 차례가 다시 나온다)
        if (this.stageCount % 2 === 1) {
          kind = "ghost";
          judge.phone = false;
          if (judge.gaze === "phone") judge.gaze = "left";
        }
      } else if (!judge.phone && judge.lockT <= 0 && this.stageCount >= this.rules.ghostFromCount && this.ghostRow < TUNING.ghostMaxInRow) {
        if (this.rng.chance(ghostChanceAt(this.rules, this.stageCount))) kind = "ghost";
      }
      this.ghostRow = kind === "ghost" ? this.ghostRow + 1 : 0;
      if (kind === "ghost") {
        judge.ghost = true;
        judge.nextGaze = null;
        judge.holdT = 0;
      }
    }
    // 도깨비 틈: 저승 튜토리얼 첫 틈(도깨비 틈을 아직 못 지났으면)은 판정자를 옆을 보는 도깨비로 세운다
    if (judge && !safe && this.rules.dokkaebiChance > 0 && kind === "normal") {
      if (this.inTutorial && !this.dokkaebiTaught && !judge.ghost && !this.gaps.some((g) => g.kind === "dokkaebi")) {
        judge.dokkaebi = true;
        judge.phone = false;
        if (judge.gaze !== "left" && judge.gaze !== "right") judge.gaze = "left";
      }
      // 호롱불을 보는 도깨비 앞은 보통 틈이다(눈치 바 절반·이어 갈 틈 없음). 좌우를 볼 때만 도깨비 틈
      if (judge.dokkaebi && !judge.phone) kind = "dokkaebi";
    }
    // 무지개 티켓: 판정자가 폰을 보는 초록 틈(양쪽 다 안전)에만, rainbowTicketChance 확률로 한쪽에 놓인다
    const rainbow: Side | null = !golden && !safe && judge?.phone && this.rng.chance(TUNING.rainbowTicketChance + this.perkValue("lucky")) ? (this.rng.chance(0.5) ? "left" : "right") : null;
    // 소매치기: pickpocketFromCount명 이후, 판정자가 폰을 보는 초록 틈(티켓 없는 틈)에서 pickpocketChance 확률로 한쪽에 기다린다
    const thief: Side | null =
      !golden && !safe && !rainbow && judge?.phone && this.rules.pickpocket && this.stageCount >= TUNING.pickpocketFromCount && this.rng.chance(TUNING.pickpocketChance * this.badNpcMult) ? (this.rng.chance(0.5) ? "left" : "right") : null;
    const gap: Gap = { id: this.nextId++, slot: s, age: 0, golden, rainbow, thief, kind, extraLife: 0 };
    this.gaps.push(gap);
    // 틈 뒷사람은 잠깐(기본 1초) 고개를 돌리지 않는다. 그 뒤로는 원래대로 무작위로 돌린다
    if (judge) judge.lockT = TUNING.gapJudgeLockSec;
    this.fillAhead();
    this.emit({ type: "gapSpawn", gap });
    if (kind === "dokkaebi") this.spawnPartnerGap(s);
  }

  /** 도깨비 틈(s) 바로 앞에 이어 갈 틈을 하나 더 낸다: 도깨비 앞 틈에 들어가면 곧장 이리로 옮겨야 한다 */
  private spawnPartnerGap(s: number) {
    for (const t of [s + 2, s + 3]) {
      const here = this.persons.get(t);
      const judge = this.persons.get(t - 1);
      if (!here || !judge || judge.dokkaebi || judge.ghost) continue;
      if (this.gapAt(t) || this.gapAt(t - 1) || this.gapAt(t + 1)) continue;
      this.shiftRange(t, Number.POSITIVE_INFINITY, 1);
      const gap: Gap = { id: this.nextId++, slot: t, age: 0, golden: false, rainbow: null, thief: null, kind: "normal", extraLife: TUNING.dokkaebiPartnerLifeSec };
      this.gaps.push(gap);
      judge.lockT = TUNING.gapJudgeLockSec;
      judge.nextGaze = null;
      this.fillAhead();
      this.emit({ type: "gapSpawn", gap });
      return;
    }
  }

  private fillGap(gap: Gap) {
    // 틈 뒷사람(과 그 뒤 꼬리 전체, 플레이어 포함)이 한 칸 앞으로 걸어 들어온다
    const filler = this.persons.get(gap.slot - 1) ?? null;
    this.gaps = this.gaps.filter((g) => g !== gap);
    this.shiftRange(this.playerSlot + 1, gap.slot, 1);
    this.playerSlot += 1;
    if (filler) {
      filler.ghost = false;
      filler.walkT = TUNING.gapFillSec;
      filler.nextGaze = null;
      filler.holdT = 0;
      if (!filler.phone) filler.gaze = "front";
    }
    // 같이 걸은 사람들의 예고 동작은 취소(판정 혼선 방지)
    this.fillAhead();
    this.emit({ type: "gapFill", gapId: gap.id, filler });
  }

  // ───────────────────────── 입력 ─────────────────────────

  tap(side: Side) {
    if (this.phase === "ready") this.start();
    if (this.phase === "rush") return this.rushTap(side);
    if (this.phase !== "playing") return;
    if (this.perkOffer) return this.pickPerk(side);
    if (this.pardonT > 0) return;
    if (this.moveT > 0) {
      // 입력 버퍼 1회: 이동이 거의 끝났을 때(BUFFER_SEC 안) 누른 것만 받는다.
      // 그보다 이른 입력은 아직 화면에 보이지 않은 다음 틈에서 실행될 수 있어 버린다
      if (this.moveT <= BUFFER_SEC) this.buffered = side;
      return;
    }
    this.doMove(side);
  }

  /**
   * 가운데 버튼. 우선순위: 질주 중 1명 전진(저승) → 귀신 틈 슬라이딩 → 준비된 어깨빵 → 저승 보통 틈이면 들킴 → 무시.
   * 1스테이지는 지금처럼 어깨빵 전용이다(쓸 수 없으면 아무 일도 없다)
   */
  tapCenter(): CenterResult {
    // 지구 탈출: 끼어든 새치기 NPC가 있으면 이동 중에도 바로 날린다
    if (this.stage.centerAction === "fling" && this.fling()) return "fling";
    const slideStage = this.stage.centerAction === "slide";
    if (this.phase === "rush") {
      if (!slideStage) return "ignored";
      this.rushTap("left");
      return "rush";
    }
    if (this.phase !== "playing" || this.perkOffer || this.pardonT > 0) {
      if (slideStage && this.phase === "playing") this.emit({ type: "tapIgnored", side: "center" });
      return "ignored";
    }
    if (this.moveT > 0) {
      if (!slideStage) return this.tapBoth() ? "shove" : "ignored";
      if (this.moveT <= BUFFER_SEC) {
        this.buffered = "center";
        return "buffered";
      }
      return "ignored";
    }
    return this.doCenter();
  }

  private doCenter(): CenterResult {
    const target = this.nearestGap();
    if (target?.kind === "ghost") {
      this.passGap(target, "left", null, false, true);
      return "slide";
    }
    if (this.opts.skill === "shove" && this.skillReady && this.tapBoth()) return "shove";
    if (this.stage.centerAction === "slide" && target) {
      this.slideCaught(target);
      return this.phase === "over" ? "caught" : "slide";
    }
    if (this.stage.centerAction === "slide") this.emit({ type: "tapIgnored", side: "center" });
    return "ignored";
  }

  private nearestGap(): Gap | undefined {
    const p = this.playerSlot;
    return this.gaps.filter((g) => g.slot > p).sort((a, b) => a.slot - b.slot)[0];
  }

  /** 저승 보통 틈에 가운데로 미끄러져 들어감: 판정자에게 발목을 잡힌다(면죄부가 있으면 한 번 봐준다) */
  private slideCaught(target: Gap) {
    const judge = this.persons.get(target.slot - 1);
    if (!judge) return;
    const pardon = this.usePardon(judge);
    if (!pardon) {
      this.gameOver("slideCaught", judge, this.rng.pick(SLIDE_LINES));
      this.emit({ type: "caught", side: "center", by: judge, line: this.overLine, how: "slide" });
      return;
    }
    this.passGap(target, "left", pardon, false, true);
  }

  /**
   * 새치기 NPC를 내 바로 앞(playerSlot+1)에 끼워 넣는다. 튜토리얼에서는 도깨비(요원) 안내를 마친 뒤 첫 새치기에 꼭 한 번 나와
   * 멈춰 가르치고(cutHold), 그 밖에는 cutterChance 확률. 튜토리얼 중 다른 때는 나오지 않는다
   */
  private maybeCutter() {
    if (this.cutter) return;
    const teach = this.inTutorial && this.dkLessonDone && !this.cutLessonDone;
    if (this.inTutorial && !teach) return;
    if (!teach && !this.rng.chance(this.rules.cutterChance * this.badNpcMult)) return;
    const p = this.playerSlot;
    const side: Side = this.rng.chance(0.5) ? "left" : "right";
    this.shiftRange(p + 1, Number.POSITIVE_INFINITY, 1);
    const per = this.makePerson(p + 1);
    per.dokkaebi = false;
    per.phone = false;
    per.gaze = "front";
    per.cutter = side;
    per.lockT = 9999; // 끼어든 사람은 고개를 돌리지 않는다(날릴 때까지)
    this.persons.set(p + 1, per);
    if (teach) this.cutHold = true;
    this.emit({ type: "cutterIn", person: per, side, hold: teach });
  }

  /** 가운데 버튼: 내 앞에 끼어든 새치기 NPC를 그가 들어온 쪽으로 날린다. 날리면 줄이 한 칸 당겨진다 */
  fling(): boolean {
    const per = this.cutter;
    if (!per || (this.phase !== "playing" && this.phase !== "rush")) return false;
    const p = this.playerSlot;
    this.persons.delete(p + 1);
    this.shiftRange(p + 2, Number.POSITIVE_INFINITY, -1);
    this.cutterFlings++;
    if (this.cutHold) {
      this.cutHold = false;
      this.cutLessonDone = true;
    }
    this.fillAhead();
    this.emit({ type: "cutterFling", person: per, side: per.cutter ?? "left" });
    return true;
  }

  /** 면죄부(판다 → 비상 애교 → 애교부리기)를 하나 쓴다 */
  private usePardon(judge: Person): PardonKind | null {
    if (!this.pardons.length) return null;
    const pardon = this.pardons.shift()!;
    this.pardonsUsed.push(pardon);
    if (pardon === "perk") this.spentPerks.push("spare");
    judge.nextGaze = null;
    this.perfectStreak = 0;
    return pardon;
  }

  /** 버퍼에 남은 입력을 버린다(프레임이 튀었을 때·테마 전환·질주 시작/끝) */
  clearBuffer() {
    this.buffered = null;
  }

  /** 양쪽을 같이 누름: 건달 스킬 '어깨빵'(준비됐을 때만). 쓰지 못하면 false */
  tapBoth(): boolean {
    if (this.phase !== "playing" || this.pardonT > 0 || this.perkOffer || this.opts.skill !== "shove" || !this.skillReady) return false;
    if (this.opts.bossShove) return this.bossShove();
    const p = this.playerSlot;
    const target = this.gaps.filter((g) => g.slot > p).sort((a, b) => a.slot - b.slot)[0];
    if (!target) return false;
    // 판정 없이 틈까지 앞사람들을 밀쳐 날리고 들어간다. 눈치 바가 덜 찼을 때(isPerfectNow) 쓰면 Perfect로 친다
    const perfect = this.isPerfectNow;
    const passed: Person[] = [];
    for (let s = p + 1; s < target.slot; s++) {
      const per = this.persons.get(s);
      if (per) {
        passed.push(per);
        this.persons.delete(s);
      }
    }
    // 들어간 틈 말고 남은 틈은 모두 없앤다: 새로 생기는 틈으로 Perfect를 바로 이어 갈 수 있게
    this.gaps = [];
    const n = Math.max(1, passed.length);
    if (perfect) {
      this.perfectStreak++;
      this.perfects++;
      this.maxStreak = Math.max(this.maxStreak, this.perfectStreak);
      this.mult = comboMultiplier(this.perfectStreak);
    }
    const gained = n * this.mult * this.opts.scoreMult;
    this.score += gained;
    this.count += n;
    this.stageCount += n;
    this.lineCount += n;
    this.sinceTicket += n;
    this.skillCharge = 0;
    this.buffered = null;
    this.playerSlot = target.slot;
    this.nunchi = 0;
    this.breathT = perfect ? this.perkValue("breath") : 0;
    this.nunchiActive = true;
    this.moveT = TUNING.moveSec;
    this.fillAhead();
    this.emit({ type: "skillShove", passed, fromSlot: p, toSlot: target.slot, gained, perfect, mult: this.mult });
    this.updateGuests(passed);
    if (this.lineCount >= TUNING.arrivalCount) this.changeTheme();
    if (target.golden) this.startRush();
    else if (perfect) this.perfectRushCheck();
    this.checkStageClear();
    return true;
  }

  /**
   * 건달두목 '두목 어깨빵': 틈이 있든 없든 앞사람 bossShoveCount명을 날리고 그 자리로 들어간다.
   * Perfect 새치기로 친다(Perfect 연속·배율·콤보 질주·퍼펙트맨 질주 판정 그대로). 보통 새치기 인원이라 질주 인원에는 넣지 않는다
   */
  private bossShove(): boolean {
    const p = this.playerSlot;
    const passed: Person[] = [];
    let q = p;
    for (let s = p + 1; s < p + LINE_AHEAD && passed.length < TUNING.bossShoveCount; s++) {
      const per = this.persons.get(s);
      if (!per) continue;
      passed.push(per);
      this.persons.delete(s);
      q = s;
    }
    if (!passed.length) return false;
    // 지나친 틈은 사라진다. 황금 티켓 틈을 지나쳤으면 티켓은 그대로 받는다
    // 바로 뒤 틈(q+1)은 판정자(q)를 날려 버려 판정할 사람이 없으니 함께 지나친 것으로 친다
    const skipped = this.gaps.filter((g) => g.slot <= q + 1);
    const golden = skipped.some((g) => g.golden);
    this.gaps = this.gaps.filter((g) => g.slot > q + 1);
    const n = passed.length;
    this.perfectStreak++;
    this.perfects++;
    this.maxStreak = Math.max(this.maxStreak, this.perfectStreak);
    this.mult = comboMultiplier(this.perfectStreak);
    const gained = n * this.mult * this.opts.scoreMult;
    this.score += gained;
    this.count += n;
    this.stageCount += n;
    this.lineCount += n;
    this.crowd += n;
    this.sinceTicket += n;
    this.skillCharge = 0;
    this.buffered = null;
    this.playerSlot = q;
    this.nunchi = 0;
    this.breathT = this.perkValue("breath");
    this.nunchiActive = true;
    this.moveT = TUNING.moveSec;
    this.fillAhead();
    this.emit({ type: "skillShove", passed, fromSlot: p, toSlot: q, gained, boss: true, perfect: true, mult: this.mult });
    this.updateGuests(passed);
    if (this.lineCount >= TUNING.arrivalCount) this.changeTheme();
    if (golden) this.startRush();
    else this.perfectRushCheck();
    this.checkStageClear();
    return true;
  }

  /**
   * Perfect 한 번 뒤 질주 판정: 콤보 질주(comboRushStreak 연속마다), 퍼펙트맨 질주(perfectManStreak 연속마다).
   * 둘이 같은 Perfect에서 겹치면(기본 20·40·60…연속, 콤보 달인 특전이면 12·24·36…연속) 질주는 한 번만, 더 긴 퍼펙트맨 질주로 한다
   */
  private perfectRushCheck() {
    const st = this.perfectStreak;
    if (st <= 0) return;
    if (this.opts.perfectRush && st % this.perfectManStreak === 0) this.startRush(Math.max(TUNING.perfectManRushSec, TUNING.comboRushSec), "perfect");
    else if (st % this.comboRushStreak === 0) this.startRush(TUNING.comboRushSec, "combo");
  }

  /** 판정에 쓰는 시선(예고 동작 중이면 아직 이전 방향) */
  static judgeGaze(per: Person): Gaze {
    return per.gaze;
  }

  private doMove(side: Side) {
    const cut = this.cutter;
    if (cut) {
      // 끼어든 새치기 NPC를 날리지 않고 옮기려 함: 튜토리얼 멈춤 중에는 무시, 아니면 붙잡혀 끝
      if (this.cutHold) {
        this.emit({ type: "tapIgnored", side });
        return;
      }
      this.gameOver("cutter", cut, this.rng.pick(CUTTER_LINES));
      this.emit({ type: "cutterCaught", side, by: cut, line: this.overLine });
      return;
    }
    const target = this.nearestGap();
    if (!target) {
      // 미결 사항(제안안 채택): 앞에 틈이 없으면 입력 무시
      this.emit({ type: "tapIgnored", side });
      return;
    }
    const judge = this.persons.get(target.slot - 1);
    const gaze = judge ? Game.judgeGaze(judge) : "front";
    // 미결 사항(제안안 채택): 스마트폰 보는 사람은 양쪽 다 안전
    // 고개를 돌리는 중(예고 동작)이면 어느 쪽이든 들어갈 수 있다. 대신 눈치 바가 절반 찬 채로 시작한다
    const ghost = target.kind === "ghost";
    const turning = !ghost && !!judge && !judge.phone && judge.nextGaze != null && judge.nextGaze !== judge.gaze;
    // 우는 귀신 틈은 좌우 어느 쪽으로 들어가도 들킨다(가운데 슬라이딩만 통과)
    const caught = ghost || (!turning && (gaze === "left" || gaze === "right") && gaze === side);
    let pardon: PardonKind | null = null;
    // 되돌린 뒤 멈춘 동안 또 잘못 누른 것은 횟수에서 빼지 않는다(놀라서 연달아 눌러 도움을 다 쓰고 끝나던 문제)
    const holding = this.oopsHoldT > 0;
    const free = this.rookieSafe || holding;
    if (caught && judge && !ghost && (free || (this.oopsLeft > 0 && this.count < TUNING.beginner.oopsUntil))) {
      // 초보 도움: 끝내지 않고 제자리로 돌아와 그 사람이 보는 쪽을 알려 준다. 판정자는 잠깐 그 방향을 그대로 본다
      this.buffered = null;
      if (holding) {
        // 멈춤 시간은 늘리지 않는다
        this.emit({ type: "oops", side, by: judge, left: this.oopsLeft, free });
        return;
      }
      if (!free) this.oopsLeft--;
      this.nunchiHoldT = Math.max(this.nunchiHoldT, TUNING.beginner.oopsHoldSec);
      this.oopsHoldT = TUNING.beginner.oopsHoldSec;
      if (!judge.nextGaze) judge.lockT = Math.max(judge.lockT, TUNING.beginner.oopsHoldSec);
      this.emit({ type: "oops", side, by: judge, left: this.oopsLeft, free });
      return;
    }
    if (caught && judge) {
      // 면죄부: 틈으로 들어갔다가 들켰지만 애교로 넘어간다(아래에서 새치기는 그대로 성공 처리)
      pardon = this.usePardon(judge);
      if (!pardon) {
        this.gameOver(ghost ? "ghost" : "caught", judge, this.rng.pick(ghost ? GHOST_LINES : (this.opts.costumeLines?.caught ?? this.theme.protests)));
        if (!ghost) this.overSide = side;
        this.emit({ type: "caught", side, by: judge, line: this.overLine, how: ghost ? "ghost" : "side" });
        return;
      }
    }
    this.passGap(target, side, pardon, turning, false);
  }

  /** 보는 쪽으로 들어가도 되돌려 주는 구간인지(1스테이지 safeUntil명 전) */
  get rookieSafe(): boolean {
    return this.opts.rookie && this.stage.id === "queue" && this.count < TUNING.rookie.safeUntil;
  }

  /** 눈치 바가 가득 차도 봐주는지(1스테이지 첫 질주 전, 한 판에 한 번) */
  private get rookieNunchi(): boolean {
    return this.opts.rookie && !this.rushedOnce && !this.nunchiPardoned && this.stage.id === "queue" && this.count < TUNING.rookie.nunchiUntil;
  }

  /** 저승 튜토리얼에서 도깨비 틈을 한 번 지났는지(지나기 전에는 새 틈마다 도깨비 틈을 낸다) */
  dokkaebiTaught = false;
  /** 방금 도깨비 앞 틈에 들어와 눈치 바가 절반 찬 채다(다음 새치기·들킴까지) */
  dokkaebiChain = false;
  /** 저승 튜토리얼: 첫 도깨비 틈에 들어온 뒤 멈춰 안내하는 중(틈·눈치 바·시선이 멈추고, 앞 틈으로 옮기면 풀린다) */
  dkHold = false;
  /** 저승 튜토리얼: 멈춘 채 앞 틈으로 옮겨 도깨비 안내를 마쳤다(이때부터 튜토리얼이 끝나고 제대로 시작) */
  dkLessonDone = false;
  /** 지구 탈출 튜토리얼: 첫 새치기 NPC가 끼어들어 멈춘 채 가운데 버튼을 기다리는 중 */
  cutHold = false;
  /** 지구 탈출 튜토리얼: 새치기 NPC를 한 번 날려 안내를 마쳤다 */
  cutLessonDone = false;
  /** 새치기 NPC를 날린 수(결과·통계용) */
  cutterFlings = 0;

  /** 틈으로 들어가 앞사람들을 제친다(좌우 새치기·가운데 슬라이딩 공통). slide면 side는 의미 없다 */
  private passGap(target: Gap, side: Side, pardon: PardonKind | null, turning: boolean, slide: boolean) {
    const p = this.playerSlot;
    const judge = this.persons.get(target.slot - 1);
    this.oopsHoldT = 0; // 도움대로 들어갔으면 다음 틈을 바로 연다
    if (this.dkHold) {
      this.dkHold = false;
      this.dkLessonDone = true;
    }
    // 성공: 플레이어와 틈 사이 사람들을 제치고 틈으로
    const passed: Person[] = [];
    for (let s = p + 1; s < target.slot; s++) {
      const per = this.persons.get(s);
      if (per) {
        passed.push(per);
        this.persons.delete(s);
      }
    }
    // 사이에 낀 다른 틈(있을 수 없지만 방어)
    this.gaps = this.gaps.filter((g) => g !== target && g.slot > target.slot);
    const n = Math.max(1, passed.length);

    // 눈치 바가 찬 지 perfectNunchiSec(기본 0.5초)가 안 됐을 때 들어가면 Perfect
    const perfect = !pardon && this.isPerfectNow;
    if (perfect) {
      this.perfectStreak++;
      this.perfects++;
      this.maxStreak = Math.max(this.maxStreak, this.perfectStreak);
    } else {
      this.perfectStreak = 0;
    }
    this.mult = comboMultiplier(this.perfectStreak);
    // 아슬아슬: 고개 돌리는 중에 들어갔거나 눈치 바가 거의 찬 채로 성공
    const nearMiss = !pardon && (turning || (this.nunchiActive && this.nunchi >= TUNING.nearMissNunchi));
    if (nearMiss) this.nearMisses++;
    const gained = (n * this.mult + (nearMiss ? TUNING.nearMissBonus : 0)) * this.opts.scoreMult;
    this.score += gained;
    this.count += n;
    this.stageCount += n;
    this.lineCount += n;
    this.crowd += n;
    this.sinceTicket += n;

    if (this.sinceTicket >= this.ticketNext && !this.ticketPending && !this.gaps.some((g) => g.golden)) {
      this.ticketPending = true;
      this.sinceTicket = 0;
      const [lo, hi] = TUNING.ticketGap;
      const early = this.perkValue("golden");
      this.ticketNext = Math.max(5, this.rng.int(lo, hi) - early);
    }

    const fromSlot = p;
    this.playerSlot = target.slot;
    // 도깨비 앞 틈은 늘 dokkaebiNunchi(절반)만큼 찬 채로 시작한다(최소 남는 시간 보호 없음).
    // 고개 돌리는 중에 들어가면 turnNunchi만큼 차되, 가득 찰 때까지 최소 시간은 남긴다
    const dk = target.kind === "dokkaebi";
    this.nunchi = dk ? TUNING.dokkaebiNunchi : turning ? Math.min(TUNING.turnNunchi, Math.max(0, 1 - TUNING.turnNunchiMinLeftSec / this.nunchiFill)) : 0;
    this.breathT = perfect ? this.perkValue("breath") : 0;
    this.dokkaebiChain = dk;
    // 튜토리얼 첫 도깨비 틈: 눈치 바가 절반 찬 채로 멈추고 안내한다(앞 틈이 있을 때만)
    if (dk && this.inTutorial && !this.dokkaebiTaught && this.gaps.some((g) => g.slot > target.slot)) this.dkHold = true;
    if (dk) this.dokkaebiTaught = true;
    this.nunchiActive = true;
    this.moveT = TUNING.moveSec;
    this.fillAhead();
    this.emit({ type: "cut", side, passed, fromSlot, toSlot: target.slot, perfect, mult: this.mult, gained, golden: target.golden, nearMiss, slide });
    this.updateGuests(passed);
    this.advanceSkill(side);
    // 소매치기가 기다리던 쪽으로 들어가면 코인을 빼앗긴다(새치기는 그대로 성공, 판은 계속된다)
    if (!slide && target.thief && target.thief === side) {
      this.pickpockets++;
      this.emit({ type: "pickpocket", side, slot: target.slot });
    }
    // 무지개 티켓이 놓인 쪽으로 들어가면 줍는다(티켓 자석 특전이면 어느 쪽이든)
    let rainbowRush = false;
    if (!slide && target.rainbow && (target.rainbow === side || this.perkValue("magnet") > 0)) {
      this.rainbowTickets++;
      if (this.rainbowTickets >= TUNING.rainbowTicketNeed) {
        this.rainbowTickets = 0;
        rainbowRush = true;
      }
      this.emit({ type: "rainbowTicket", side: target.rainbow, slot: target.slot, count: rainbowRush ? TUNING.rainbowTicketNeed : this.rainbowTickets });
    }

    // 새치기 NPC(지구 탈출): 내가 틈에 들어간 순간 누군가 내 바로 앞에 끼어든다. 요원 앞 틈 직후·애교 중·황금 틈은 빼고
    if (!pardon && !slide && !dk && !target.golden && !rainbowRush && this.rules.cutterChance > 0) this.maybeCutter();

    if (pardon && judge) {
      // 애교 시간(기본 1초): 남은 틈이 모두 닫히고, 눈치 바는 0에서 오르지 않으며, 입력을 받지 않는다
      this.buffered = null;
      this.nunchi = 0;
      for (const g of [...this.gaps].sort((a, b) => b.slot - a.slot)) this.fillGap(g);
      this.pardonT = target.golden ? 0 : TUNING.pardonSec;
      this.emit({ type: "pardon", kind: pardon, side: slide ? "center" : side, by: judge, duration: TUNING.pardonSec });
    }

    if (this.lineCount >= TUNING.arrivalCount) this.changeTheme();
    if (target.golden) this.startRush();
    // 무지개 티켓을 다 모으면 무지개 질주(콤보 질주보다 먼저)
    else if (rainbowRush) {
      this.rainbowRushes++;
      this.startRush(TUNING.rainbowRushSec, "rainbow");
    }
    // Perfect 6연속마다 짧은 황금 질주(퍼펙트맨은 5연속마다 2초)
    else if (perfect) this.perfectRushCheck();
    this.checkStageClear();
  }

  /** 보통 새치기 한 번이 끝난 뒤 스킬 게이지 처리 */
  private advanceSkill(side: Side) {
    const skill = this.opts.skill;
    if (!skill) return;
    if (this.skillReady) {
      if (skill === "shove") {
        // 어깨빵은 쓰기 전까지 준비된 채로 남는다. 쓰면(tapBoth) 다시 0부터 센다
      } else {
        this.skillCharge = 0;
        this.releaseBird(side);
      }
      return;
    }
    this.skillCharge++;
    if (this.skillReady) this.emit({ type: "skillReady", skill });
  }

  /** 파랑새 마법: 새가 이동한 쪽 앞으로 날아가며, 지나가는 순서대로 앞사람들이 그쪽으로 고개를 돌린다 */
  private releaseBird(side: Side) {
    const turned: Person[] = [];
    const p = this.playerSlot;
    for (let s = p + 1; s <= p + TUNING.birdRange; s++) {
      const per = this.persons.get(s);
      // 마법사 파랑새는 우는 귀신에게 통하지 않는다
      if (!per || per.phone || per.ghost || per.walkT > 0) continue;
      per.lockT = 0;
      per.holdT = TUNING.birdHoldSec; // 새 쪽으로 돌린 뒤 1초 동안 그대로 본다
      per.nextGaze = side;
      per.telegraphT = 0.1 + (s - p) * 0.08; // 새가 지나가는 속도에 맞춰 차례로
      turned.push(per);
    }
    this.emit({ type: "skillBird", side, turned });
  }

  // ───────────────────────── 황금 티켓 질주 ─────────────────────────

  /** base: 질주 기본 시간(초). 근육맨 등 질주 보너스 비율은 여기서 한 번에 붙인다 */
  private startRush(base: number = TUNING.ticketRushSec, kind: RushKind = "golden") {
    const king = kind === "golden" || kind === "combo" ? this.opts.kingRushSec : 0;
    this.beginRush(Math.round((base + this.perkValue("stamina") + king) * (1 + this.opts.rushBonusRatio) * 100) / 100, kind);
  }

  /** 정해진 길이로 질주를 시작한다(보너스를 더 붙이지 않는다) */
  private beginRush(duration: number, kind: RushKind) {
    this.rushedOnce = true;
    this.rushKind = kind;
    this.rushPoints = kind === "rainbow" ? TUNING.rainbowRushPointMult : 1;
    this.phase = "rush";
    this.rushT = this.rushMax = duration;
    this.buffered = null;
    this.emit({ type: "rushStart", duration, kind });
  }

  private rushTap(side: Side) {
    // 미결 사항: 연타 1회당 1명 전진으로 구현
    const p = this.playerSlot;
    let q = p + 1;
    while (!this.persons.has(q) && q < p + LINE_AHEAD) q++;
    const per = this.persons.get(q);
    if (!per) return;
    this.persons.delete(q);
    // 질주로 지나친 틈은 사라진다
    this.gaps = this.gaps.filter((g) => g.slot > q);
    this.playerSlot = q;
    this.count += 1;
    this.stageCount += 1;
    this.lineCount += 1;
    this.rushCount += 1;
    this.score += this.rushPoints * this.opts.scoreMult;
    this.fillAhead();
    this.emit({ type: "rushBlast", person: per, side, fromSlot: p, toSlot: q });
    this.updateGuests([per]);
    if (this.lineCount >= TUNING.arrivalCount) this.changeTheme(); // 질주는 끊지 않고 이어 간다
    this.checkStageClear();
  }

  // ───────────────────────── 스테이지 클리어 ─────────────────────────

  /**
   * 스테이지 stageLength명 돌파. 다음 세계가 있으면 규칙을 멈추고(stageClear) 연출 뒤 enterNextStage로 넘어간다.
   * 이번 이동이 넘긴 초과 인원은 끝난 스테이지에 남는다. 클리어는 줄 도착 1번으로 친다(특전 카드 1장)
   */
  private checkStageClear() {
    // 제친 인원이 바뀌는 모든 이동이 여기를 지난다: 피닉스 부활 재충전도 함께 본다
    if (this.phoenixAt != null && this.count - this.phoenixAt >= TUNING.phoenix.rechargeCount) {
      this.phoenixAt = null;
      this.emit({ type: "phoenixReady" });
    }
    if (this.clearedThisStage || this.stageCount < TUNING.stageLength || this.phase === "over" || this.phase === "stageClear") return;
    this.clearedThisStage = true;
    this.stagesCleared++;
    this.linesCleared++;
    this.perkQueued = this.opts.perkPicks;
    const from = this.stage;
    const to = nextStage(from.id);
    if (!to) {
      // 마지막 세계: 배너만 띄우고 그대로 이어 간다
      this.emit({ type: "stageClear", from, to: null, stageCount: this.stageCount });
      return;
    }
    // 이번 이동이 일으킨 질주(또는 하던 질주)는 새 세계 시작에 이어 준다
    this.carryRush = this.phase === "rush" ? { kind: this.rushKind, sec: Math.max(this.rushT, TUNING.comboRushSec) } : null;
    this.rushT = 0;
    this.rushPoints = 1;
    this.pardonT = 0;
    this.buffered = null;
    this.moveT = 0;
    this.gaps = [];
    this.stageCounts.push(this.stageCount);
    this.phase = "stageClear";
    this.emit({ type: "stageClear", from, to, stageCount: this.stageCount });
  }

  /** 다음 세계 줄을 만들고 시작 대기(ready)로 둔다. 부르는 쪽이 카운트다운 뒤 start()한다 */
  enterNextStage(): boolean {
    if (this.phase !== "stageClear") return false;
    const next = nextStage(this.stage.id);
    if (!next) return false;
    this.stage = next;
    this.stageCount = 0;
    this.idleT = 0;
    this.dokkaebiChain = false;
    this.dkHold = false;
    this.cutHold = false;
    this.dokkaebiTaught = false;
    this.dkLessonDone = false;
    this.cutLessonDone = false;
    this.clearedThisStage = false;
    this.lineCount = 0;
    this.lineThemes = this.stageThemes(next);
    this.themeIndex = 0;
    // Perfect 연속·배율은 새 세계에서 0부터
    this.perfectStreak = 0;
    this.mult = comboMultiplier(0);
    this.nunchi = 0;
    this.nunchiActive = false;
    this.nunchiHoldT = 0;
    this.breathT = 0;
    this.crowd = 0;
    this.ghostRow = 0;
    // 폰 삼매경(1·3스테이지)과 저승 안개(저승)는 서로 짝이다: 새 세계에 없는 쪽은 그 단계만큼 짝으로 옮긴다(짝의 최대 단계까지)
    const moved = this.perks.filter((p) => !next.perks.includes(p));
    let movedPerks = 0;
    if (moved.length) {
      const pair: Partial<Record<PerkId, PerkId>> = { phone: "mist", mist: "phone" };
      const kept = this.perks.filter((p) => next.perks.includes(p));
      for (const p of moved) {
        const to = pair[p];
        if (to && next.perks.includes(to) && kept.filter((x) => x === to).length < Math.min(perkMax(to), this.rules.perkLevelCap)) {
          kept.push(to);
          movedPerks++;
        }
      }
      this.perks = kept;
    }
    this.buildLine();
    this.spawnT = 0.6;
    this.phase = "ready";
    this.emit({ type: "stageStart", stage: next, theme: this.theme, carryRush: this.carryRush?.kind ?? null, movedPerks });
    return true;
  }

  // ───────────────────────── 줄 도착 ─────────────────────────

  /** 다음 세계의 첫 줄 테마(클리어 직전에 배경을 미리 만든다). 마지막 세계면 null */
  get nextStageTheme(): Theme | null {
    const next = nextStage(this.stage.id);
    return next ? this.stageThemes(next)[0] : null;
  }

  /** 다음에 올 테마(배경 미리 만들기용) */
  get nextTheme(): Theme {
    return this.themeAt(this.themeIndex + 1);
  }

  private timeAt(i: number): TimeOfDay {
    return TIMES[Math.floor(i / this.opts.themeOrder.length) % TIMES.length];
  }

  /** 지금 줄의 시간대 */
  get timeOfDay(): TimeOfDay {
    return this.timeAt(this.themeIndex);
  }

  /** 다음 줄의 시간대(배경 미리 만들기용) */
  get nextTimeOfDay(): TimeOfDay {
    return this.timeAt(this.themeIndex + 1);
  }

  /** 줄 도착: 게임을 멈추지 않고 테마만 바꾼다. 줄·틈·콤보·눈치 게이지·추격 군중은 그대로 이어진다. */
  private changeTheme() {
    const prev = this.theme;
    const prevTime = this.timeOfDay;
    this.themeIndex++;
    this.linesCleared++;
    this.lineCount = 0;
    this.buffered = null;
    // 줄 특전 고르기: 이동·질주·애교가 끝난 뒤 update에서 보여 준다.
    // 긴 질주로 줄을 여러 개 지나도 고르기는 한 번만 띄운다(연달아 두 번 뜨던 문제)
    this.perkQueued = this.opts.perkPicks;
    this.emit({ type: "themeChange", prev, theme: this.theme, next: this.nextTheme, time: this.timeOfDay, timeChanged: this.timeOfDay !== prevTime });
  }

  // ───────────────────────── 줄 특전 ─────────────────────────

  /** 특전 효과 크기: 1단계 값 × 단계 */
  perkValue(id: PerkId): number {
    return TUNING.perks[id].value * perkLevel(this.perks, id);
  }

  /**
   * Perfect 기준: 눈치 바가 찬 시간(초)이 perfectNunchiSec(+매의 눈 특전 초)보다 짧으면 Perfect.
   * 바는 새치기한 뒤 앞에 틈이 있을 때만 차므로, '새치기하고 얼마 만에 다음 새치기를 했나'를 잰다
   */
  get isPerfectNow(): boolean {
    return this.nunchi * this.nunchiFill < TUNING.perfectNunchiSec + this.perkValue("eagle");
  }

  /** 콤보 질주에 필요한 Perfect 연속 횟수. 콤보 달인 특전만큼 적다 */
  get comboRushStreak(): number {
    return perfectRushNeed(TUNING.comboRushStreak, perkLevel(this.perks, "combo"));
  }

  /** 퍼펙트맨 질주에 필요한 Perfect 연속 수. 콤보 달인 특전이면 콤보 질주처럼 줄어든다(5 → 4) */
  get perfectManStreak(): number {
    return perfectRushNeed(TUNING.perfectManStreak, perkLevel(this.perks, "combo"));
  }

  /** 방해꾼(소매치기·도깨비·요원·새치기 NPC)이 나올 확률에 곱하는 값. 액막이 부적 특전 1단계마다 value만큼 준다 */
  private get badNpcMult(): number {
    return Math.max(0, 1 - this.perkValue("guard"));
  }

  /** 틈이 열려 있는 시간(렌더러도 이 값으로 깜빡임을 맞춘다) */
  get gapLife(): number {
    return this.dv("gapLifeSec");
  }

  /** 눈치 바가 가득 차는 시간. 침착함 특전 1단계마다 value만큼 느리다 */
  get nunchiFill(): number {
    return this.dv("nunchiSec") * this.opts.nunchiSlow * (1 + this.perkValue("calm"));
  }

  /** 줄 특전 카드를 띄운다. 특전 사는 한 줄에서 두 번: 첫 번째를 고르면 남은 특전에서 다시 2장을 뽑아 띄운다 */
  private openPerkOffer() {
    const of = this.opts.perkPicks;
    const round = of - this.perkQueued + 1;
    this.perkQueued--;
    const offer = rollPerkOffer(this.perkRng, this.perks, this.stage.perks, this.rules.perkLevelCap);
    if (!offer.length) {
      // 더 오를 특전이 없으면 남은 고르기도 건너뛴다
      this.perkQueued = 0;
      return;
    }
    this.perkOffer = offer;
    this.perkT = TUNING.perkChoiceSec;
    this.buffered = null;
    this.emit({ type: "perkOffer", offer, duration: TUNING.perkChoiceSec, round, of });
  }

  /** 좌/우로 특전을 고른다. 처음 perkInputLockSec초는 연타가 그대로 고르지 않게 무시한다 */
  private pickPerk(side: Side) {
    const offer = this.perkOffer;
    if (!offer || TUNING.perkChoiceSec - this.perkT < TUNING.perkInputLockSec) return;
    const perk = offer.length === 1 ? offer[0] : offer[side === "left" ? 0 : 1];
    this.closePerkOffer(perk, side);
  }

  private closePerkOffer(perk: PerkId | null, side: Side | null) {
    this.perkOffer = null;
    this.perkT = 0;
    if (perk) {
      this.perks.push(perk);
      if (perk === "golden") this.ticketNext = Math.max(5, this.ticketNext - TUNING.perks.golden.value);
      // 비상 애교는 판다 다음, 코인으로 산 애교부리기보다 먼저 쓴다(공짜인 것부터)
      if (perk === "spare") {
        const i = this.pardons.indexOf("phone");
        if (i < 0) this.pardons.push("perk");
        else this.pardons.splice(i, 0, "perk");
      }
    }
    // 다시 이어질 때 바로 판정이 몰리지 않게 새 틈은 잠깐 뒤에
    this.spawnT = Math.max(this.spawnT, 0.3);
    // 고른 직후 잠깐(기본 0.5초)은 눈치 바가 차지 않는다: 카드에서 줄로 눈을 옮길 시간
    this.nunchiHoldT = Math.max(this.nunchiHoldT, TUNING.perkPickNunchiHoldSec);
    this.emit({ type: "perkPick", perk, side, level: perk ? perkLevel(this.perks, perk) : 0 });
  }

  // ───────────────────────── 게임 오버 / 이어하기 ─────────────────────────

  private gameOver(reason: OverReason, by: Person | null, line: string) {
    this.phase = "over";
    this.overReason = reason;
    this.overBy = by;
    this.overLine = line;
    this.buffered = null;
    this.dkHold = false;
    this.cutHold = false;
  }

  /** 끝난 판에서 피닉스의 주인이 되살아날 수 있는지. 화면은 들킨 장면·대사를 다 보여 준 뒤 phoenixRise를 부른다 */
  get canRise(): boolean {
    return this.phase === "over" && this.opts.phoenix && this.phoenixAt == null;
  }

  /** 피닉스의 주인: 불기둥 속에서 되살아난다. phoenix.riseSec초 뒤 황금 티켓과 같은 길이의 황금 질주가 시작된다(update) */
  phoenixRise(): boolean {
    if (!this.canRise || !this.overReason) return false;
    const reason = this.overReason;
    this.phoenixAt = this.count;
    this.phoenixRevives++;
    this.recover();
    this.moveT = 0;
    this.phase = "rise";
    this.riseT = Math.max(0, TUNING.phoenix.riseSec);
    this.emit({ type: "phoenix", reason, duration: this.riseT });
    return true;
  }

  /**
   * 리워드 광고 이어하기(한 판에 1회). 열려 있던 틈을 모두 닫고 시작 대기(ready)로 둔다.
   * 부르는 쪽이 카운트다운 뒤 start()하면 새 틈이 열린다. 그때까지 틈·눈치 바·시간이 멈춘다
   */
  revive(): boolean {
    if (this.phase !== "over" || this.revived) return false;
    this.revived = true;
    this.recover();
    for (const g of [...this.gaps].sort((a, b) => b.slot - a.slot)) this.fillGap(g);
    this.moveT = 0;
    this.phase = "ready";
    this.reviveT = TUNING.reviveNoGapSec; // 다시 시작한 뒤 잠깐(기본 1초)은 눈치 바가 오르지 않는다
    this.emit({ type: "revive" });
    return true;
  }

  /** 끝난 판을 이어 갈 수 있게 되돌린다(광고 이어하기·피닉스 부활 공통) */
  private recover() {
    if (this.overBy) {
      // 들킨 상대는 일단 폰을 보게 해서 바로 다시 들키지 않게
      this.overBy.gaze = "phone";
      this.overBy.phone = true;
      this.overBy.ghost = false;
      this.overBy.nextGaze = null;
    }
    // 새치기 NPC에게 붙잡혔다면 그 NPC는 줄에서 빠진다
    const cut = this.cutter;
    if (cut) {
      this.persons.delete(this.playerSlot + 1);
      this.shiftRange(this.playerSlot + 2, Number.POSITIVE_INFINITY, -1);
      if (this.overBy === cut) this.overBy = null;
      this.emit({ type: "cutterFling", person: cut, side: cut.cutter ?? "left" });
    }
    // 귀신 틈은 보통 틈으로 바꾼다(판정자가 초록이 되어 양쪽 다 안전)
    for (const g of this.gaps) {
      const j = this.persons.get(g.slot - 1);
      if (g.kind === "ghost" && j === this.overBy) g.kind = "normal";
    }
    this.nunchi = 0;
    this.pardonT = 0;
    this.oopsHoldT = 0; // 초보 도움 멈춤이 남은 채 끝났어도 다시 시작하면 바로 틈이 열리게
    this.nunchiHoldT = 0;
    this.idleT = 0; // 마감으로 끝났다면 이어하기 후 다시 10초를 준다
    this.crowd = Math.floor(this.crowd / 2);
    this.overReason = null;
    this.overSide = null;
    this.overBy = null;
    this.phase = "playing";
  }

  /** 시간 대비 과도한 기록은 리더보드에 제출하지 않는다(서버 검증이 없으므로) */
  isScorePlausible(): boolean {
    const normal = this.count - this.rushCount;
    if (this.playTime < 1) return this.count <= 3;
    return normal / this.playTime <= TUNING.maxCutsPerSec && this.rushCount <= rushAllowance(this.linesCleared, this.perfects, this.rainbowRushes, this.perks, this.opts.perfectRush, this.opts.kingRushSec, this.opts.phoenix ? phoenixRushes(this.count) : 0);
  }

  // ───────────────────────── 매 프레임 ─────────────────────────

  update(dt: number) {
    if (this.phase === "ready" || this.phase === "over" || this.phase === "stageClear") {
      this.updatePersons(dt, true);
      return;
    }
    if (this.phase === "rise") {
      this.updatePersons(dt, true);
      this.riseT -= dt;
      if (this.riseT <= 0) this.startRush(TUNING.ticketRushSec, "phoenix");
      return;
    }
    this.playTime += dt;

    this.updatePersons(dt, !!this.perkOffer || this.dkHold || this.cutHold); // 특전 고르는 동안·도깨비 안내 멈춤 중에는 고개를 돌리지 않는다

    if (this.phase === "rush") {
      this.rushT -= dt;
      if (this.rushT <= 0) {
        this.phase = "playing";
        this.rushPoints = 1;
        this.nunchi = 0;
        this.spawnT = TUNING.rushEndNoGapSec; // 질주가 끝나고 잠깐은 새 틈이 생기지 않는다
        this.safeNextGap = true;
        // 질주 직후 유예: 틈이 다시 생기고 눈에 들어올 때까지 눈치 바가 0에서 멈춘다
        this.nunchiHoldT = TUNING.rushEndNunchiHoldSec;
        this.buffered = null;
        // 모든 질주(황금 티켓·콤보·퍼펙트맨·무지개)가 끝나면 Perfect 연속을 0부터 다시 센다(배율도 ×1로)
        this.perfectStreak = 0;
        this.mult = comboMultiplier(0);
        this.emit({ type: "rushEnd" });
        // 이 판의 두 번째 무지개 질주(alienRainbows)가 끝나면 외계인이 내려온다
        if (this.rushKind === "rainbow" && this.rainbowRushes >= GUEST_RULES.alienRainbows && this.stage.id === "queue" && this.startStage === "queue") this.spawnGuest("alien");
      }
      return;
    }

    // 줄 특전 고르기: 틈·눈치 바·시선이 모두 멈춘다
    if (this.perkOffer) {
      this.perkT -= dt;
      if (this.perkT <= 0) {
        // 시간 안에 고르지 않으면 둘 중 하나를 무작위로 받는다
        const offer = this.perkOffer;
        const side: Side = offer.length === 1 || this.perkRng.chance(0.5) ? "left" : "right";
        this.closePerkOffer(offer.length === 1 ? offer[0] : offer[side === "left" ? 0 : 1], side);
      }
      return;
    }
    // 저승 튜토리얼 동안은 특전 카드를 미룬다(안내와 겹치지 않게)
    if (this.perkQueued > 0 && this.pardonT <= 0 && this.moveT <= 0 && !this.inTutorial) {
      this.openPerkOffer();
      if (this.perkOffer) return;
    }

    // 애교 중: 틈이 생기지 않고 눈치 바·마감 시간이 멈춘다
    if (this.pardonT > 0) {
      this.pardonT -= dt;
      this.nunchi = 0;
      if (this.pardonT <= 0) {
        this.pardonT = 0;
        this.spawnT = Math.min(this.spawnT, 0.3);
      }
      return;
    }

    // 입력 버퍼
    if (this.moveT > 0) {
      this.moveT -= dt;
      if (this.moveT <= 0 && this.buffered) {
        const b = this.buffered;
        this.buffered = null;
        if (b === "center") this.doCenter();
        else this.doMove(b);
        if (this.phase !== "playing") return;
      }
    }
    // 도깨비 안내 멈춤: 틈·눈치 바·마감이 멈춘다(앞 틈으로 옮기면 풀린다)
    if (this.dkHold || this.cutHold) return;

    // 초보 도움 멈춤: 새 틈이 열리지 않고 있던 틈은 닫히지 않는다. 눈치 바는 nunchiHoldT가 같은 시간 멈춘다
    if (this.oopsHoldT > 0) {
      this.oopsHoldT = Math.max(0, this.oopsHoldT - dt);
      this.nunchiHoldT = Math.max(0, this.nunchiHoldT - dt);
      return;
    }

    // 틈 수명
    const life = this.gapLife;
    for (const g of [...this.gaps]) {
      g.age += dt;
      if (g.age >= life + g.extraLife) this.fillGap(g);
    }

    // 틈 생성
    this.spawnT -= dt;
    const maxF = this.dv("maxGaps");
    const maxGaps = Math.floor(maxF) + (this.rng.next() < maxF - Math.floor(maxF) ? 1 : 0);
    if (this.spawnT <= 0) {
      if (this.gaps.length < Math.max(1, maxGaps)) this.trySpawnGap();
      const [a, b] = TUNING.gapSpawnDelaySec;
      this.spawnT = this.rng.range(a, b);
    }
    // 앞에 틈이 하나도 없으면 다음 틈을 오래 기다리지 않게 한다(눈치 바가 빨리 차는 후반에 막다른 상황 방지)
    if (!this.gaps.length) this.spawnT = Math.min(this.spawnT, TUNING.gapEmptySpawnSec);

    // 마감: 시작하고(새 세계에 내려오고) 일정 시간 안에 첫 새치기를 못 하면 끝
    if (this.stageCount === 0) {
      this.idleT += dt;
      if (this.idleT >= TUNING.firstMoveSec) {
        this.gameOver("closed", null, "여기까지만 받을게요~ 다음에 또 오세요!");
        this.emit({ type: "closed", line: this.overLine });
        return;
      }
    }

    // 눈치 바(이어하기 직후 reviveT 동안은 0에서 멈춘다)
    if (this.reviveT > 0) {
      this.reviveT = Math.max(0, this.reviveT - dt);
      this.nunchi = 0;
    } else if (this.nunchiHoldT > 0) {
      this.nunchiHoldT = Math.max(0, this.nunchiHoldT - dt);
    } else if (this.nunchiActive && this.gaps.some((g) => g.slot > this.playerSlot)) {
      // 앞에 틈이 하나도 없는 동안은 차지 않는다(틈 생성이 늦어져 손쓸 수 없이 끝나는 일 방지)
      // 숨 고르기 특전: Perfect 직후 잠깐은 바가 쉰다
      if (this.breathT > 0) this.breathT = Math.max(0, this.breathT - dt);
      else this.nunchi += dt / this.nunchiFill;
      if (this.nunchi >= 1 && this.rookieNunchi) {
        // 첫 질주 전 한 번: 바를 비우고 잠깐 쉬게 한 뒤 이어 간다
        this.nunchiPardoned = true;
        this.nunchi = 0;
        this.nunchiHoldT = TUNING.beginner.oopsHoldSec;
        this.perfectStreak = 0;
        this.mult = comboMultiplier(0);
        this.emit({ type: "oopsNunchi" });
      } else if (this.nunchi >= 1 && this.perkValue("dodge") > 0 && !this.spentPerks.includes("dodge")) {
        // 모르쇠 특전: 한 번은 바를 비우고 넘어간다. 애교와 같이 Perfect 연속은 끊긴다
        this.spentPerks.push("dodge");
        this.nunchi = 0;
        this.perfectStreak = 0;
        this.mult = comboMultiplier(0);
        this.emit({ type: "nunchiSaved" });
      } else if (this.nunchi >= 1) {
        this.nunchi = 1;
        this.gameOver("nunchi", this.persons.get(this.playerSlot - 1) ?? null, this.opts.costumeLines ? this.guestRng.pick(this.opts.costumeLines.nunchi) : "왜 새치기해요?");
        this.emit({ type: "nunchiOver", line: this.overLine });
      }
    }
  }

  private updatePersons(dt: number, idleOnly: boolean) {
    const tele = TUNING.telegraphSec;
    for (const per of this.persons.values()) {
      if (per.walkT > 0) {
        per.walkT -= dt;
        if (per.walkT <= 0 && !per.phone) {
          // 메운 뒤에는 다시 왼쪽 또는 오른쪽을 본다
          per.gaze = this.rng.chance(0.5) ? "left" : "right";
          per.changeT = this.gazeInterval();
        }
        continue;
      }
      if (per.ghost) {
        // 우는 귀신은 고개를 돌리지 않는다. 틈이 사라지면 원래 영혼으로 돌아온다
        if (this.gapAt(per.slot + 1)) continue;
        per.ghost = false;
        per.gaze = this.rng.chance(0.5) ? "left" : "right";
        per.changeT = this.gazeInterval();
        continue;
      }
      if (per.phone || idleOnly) continue;
      if (per.lockT > 0) {
        per.lockT -= dt;
        continue;
      }
      if (per.nextGaze) {
        per.telegraphT -= dt;
        if (per.telegraphT <= 0) {
          // 예고 동작이 끝난 시점부터 새 방향으로 판정
          per.gaze = per.nextGaze;
          per.nextGaze = null;
          per.changeT = this.gazeInterval();
          if (per.holdT > 0) {
            per.lockT = per.holdT;
            per.holdT = 0;
          }
        }
        continue;
      }
      per.changeT -= dt;
      if (per.changeT <= 0) {
        per.nextGaze = per.gaze === "left" ? "right" : "left";
        per.telegraphT = tele;
      }
    }
  }
}
