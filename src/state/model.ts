import { titleBonusPct } from "./titles";
import { THEMES } from "../game/themes";
import { TUNING } from "../config/tuning";
import { RETIRED_PERKS, validPerks, phoenixRushes, rushAllowance } from "../game/perks";
import { COMMANDO_ID, PHOENIX_ID } from "./abilities";
import { COSTUME_IDS, costumeDef, guestPlausible, type CostumeId } from "./costumes";
import { STAGES, type StageId, isStageId, stageDef, nextStage } from "../game/stages";
import {
  ALL_CLEAR,
  dayDiff,
  emptyGoals,
  emptyStreak,
  freezeReady,
  goalCoins,
  goalDone,
  goalsFor,
  isDay,
  normalizeGoals,
  normalizeStreak,
  recordGoalRun,
  streakCoins,
  type GoalDay,
  type Streak,
} from "./retention";

/**
 * 진행 데이터 모델과 변경 규칙. 클라이언트(낙관적 반영)와 서버(검증·확정)가 같은 파일을 쓴다.
 * 그래서 이 파일은 DOM·SDK를 가져오지 않는다(themes, perks, tuning, titles, retention만).
 */

/** 진행 데이터: 재화, 해금, 최고 기록, 아이템, 결제 지급 기록 */
export interface Profile {
  coins: number;
  bestScore: number;
  bestCount: number;
  unlocked: string[];
  selected: string;
  runs: number;
  /** 해금한 테마 줄 id */
  unlockedThemes: string[];
  /** 일반 모드에서 처음 설 줄 */
  selectedTheme: string;
  /** '애교부리기' 보유 수(예전 이름 '전화 받는 척'의 저장 키를 그대로 쓴다) */
  phoneItems: number;
  /** 광고 제거 구매 여부(전면 광고만 끈다. 이어하기 같은 선택형 리워드 광고는 남긴다) */
  adFree: boolean;
  /** 인앱 결제 지급을 끝낸 주문 ID(중복 지급 방지) */
  grantedOrders: string[];
  /** 오늘의 줄 기록 */
  daily: { date: string; best: number; bestCount: number; plays: number };
  /** 오늘의 줄 첫 플레이 토스 포인트를 받았는지 */
  dailyPromoDone: boolean;
  /** 게임 방법 안내를 본 적 있는지(첫 게임 시작 전에 한 번 띄운다) */
  seenRules?: boolean;
  /** 해금한 스테이지(queue는 늘 있다). 2개 이상이면 타이틀에 스테이지 선택이 보인다. 해금은 서버가 받은 판 결과로만 한다 */
  unlockedStages: StageId[];
  /** 스테이지 선택에서 마지막으로 고른 스테이지 */
  selectedStage: StageId;
  /** 스테이지별 최고 인원(그 스테이지 안에서 한 판에 제친 인원) */
  stageBest: Partial<Record<StageId, number>>;
  /** 오늘의 목표 진행(서버 날짜 기준, 서버가 인정한 판만) */
  goals: GoalDay;
  /** 출석 불꽃 */
  streak: Streak;
  /** 새치기 수첩: 서버가 인정한 판의 누적 인원(total)과 받은 칸 수(claimed, 순서대로 받는다) */
  ledger: { total: number; claimed: number };
  /** 초보 목표(beginner.goals) 받은 칸 수. 한 판 최고 기록이 칸의 at명에 닿으면 순서대로 받는다 */
  rookie: number;
  /** 새치기 도감: 만난(제친) 특별한 손님과 만난 판 수 */
  guests: Partial<Record<CostumeId, number>>;
  /** 산 코스프레 의상 */
  costumes: CostumeId[];
  /** 지금 입은 의상(없으면 ""). 캐릭터를 바꿔도 그대로 입는다 */
  costume: CostumeId | "";
}

export interface CharacterDef {
  id: string;
  name: string;
  price: number;
  desc: string;
  /** 고유 능력(랭킹 공정성을 위해 작게 잡는다) */
  ability: string;
  /** 코인·결제로 살 수 없고 이 방법으로만 해금(streak = 연속 출석) */
  unlockBy?: "streak";
}

export const CHARACTERS: CharacterDef[] = [
  { id: "basic", name: "기본", price: 0, desc: "평범한 새치기꾼", ability: "능력 없음" },
  { id: "cat", name: "고양이 옷", price: 1500, desc: "살금살금 다가가요", ability: "눈치 바가 10% 느리게 차요" },
  { id: "panda", name: "판다", price: 3000, desc: "귀여우면 다 용서돼요", ability: "한 판에 한 번, 들켜도 애교로 봐줘요" },
  { id: "muscle", name: "초록 근육맨", price: 5000, desc: "힘으로 밀고 나가요", ability: "모든 질주가 40% 길어요" },
  { id: "thug", name: "건달", price: 7000, desc: "어깨에 힘 좀 줬어요", ability: "5번 새치기하면 ‘어깨빵’! 버튼을 눌러 다음 틈까지 밀고 가요" },
  // 황금왕: 연속 출석으로만 해금. 능력 수치는 원격 설정(goldKing)으로 바뀔 수 있어 ability는 getter로 만든다
  {
    id: "king",
    name: "황금왕",
    price: 0,
    desc: "매일 오는 손님은 왕이에요",
    get ability() {
      const k = TUNING.goldKing;
      return `점수 ${Math.round(k.scoreBonus * 100)}% 더, 황금 질주·콤보 질주가 ${k.rushBonusSec}초 길어요`;
    },
    unlockBy: "streak",
  },
  { id: "wizard", name: "마법사", price: 9000, desc: "지팡이 한 번이면 다들 딴 데 봐요", ability: "10번 새치기하면 ‘파랑새 마법’! 새가 날아가 다들 그쪽을 봐요" },
  { id: "boss", name: "건달두목", price: 12000, desc: "두목이 지나가신다", ability: "7번 새치기하면 ‘두목 어깨빵’! 틈 없이도 5명을 날리는 Perfect" },
  { id: "perfect", name: "퍼펙트맨", price: 15000, desc: "타이밍은 내 전문이에요", ability: "Perfect 5번 연속마다 2초 황금 질주!" },
  { id: COMMANDO_ID, name: "특전 사", price: 15000, desc: "특전은 두 배로 챙겨요", ability: "줄마다 특전을 두 번 골라요" },
  {
    id: PHOENIX_ID,
    name: "피닉스의 주인",
    price: 20000,
    desc: "불꽃은 꺼지지 않아요",
    get ability() {
      return `판이 끝날 때 부활해 황금 질주! ${TUNING.phoenix.rechargeCount.toLocaleString("ko-KR")}명 더 제치면 또 부활`;
    },
  },
];

/** 애교부리기: 코인 가격과 최대 보유 수 */
export const PHONE_ITEM_PRICE = 60;
export const PHONE_ITEM_MAX = 3;

/**
 * 인앱 결제(비소모품): 캐릭터·테마 줄 즉시 해금, 광고 제거.
 * SKU는 콘솔에 등록한 값으로 바꿀 것. 서버도 이 표로 지급 대상을 정한다.
 */
export type Grant = { kind: "character"; id: string } | { kind: "theme"; id: string } | { kind: "adFree" };

export const IAP_SKUS: Record<string, Grant> = {
  "ssokssok.char.cat": { kind: "character", id: "cat" },
  "ssokssok.char.panda": { kind: "character", id: "panda" },
  "ssokssok.char.muscle": { kind: "character", id: "muscle" },
  "ssokssok.char.thug": { kind: "character", id: "thug" },
  "ssokssok.char.wizard": { kind: "character", id: "wizard" },
  "ssokssok.theme.amusement": { kind: "theme", id: "amusement" },
  "ssokssok.theme.blackfriday": { kind: "theme", id: "blackfriday" },
  "ssokssok.theme.toilet": { kind: "theme", id: "toilet" },
  "ssokssok.remove_ads": { kind: "adFree" },
};

export function defaultProfile(): Profile {
  return {
    coins: 0,
    bestScore: 0,
    bestCount: 0,
    unlocked: ["basic"],
    selected: "basic",
    runs: 0,
    unlockedThemes: THEMES.filter((t) => t.price === 0).map((t) => t.id),
    selectedTheme: THEMES[0].id,
    phoneItems: 0,
    adFree: false,
    grantedOrders: [],
    daily: { date: "", best: 0, bestCount: 0, plays: 0 },
    dailyPromoDone: false,
    seenRules: false,
    unlockedStages: ["queue"],
    selectedStage: "queue",
    stageBest: {},
    goals: emptyGoals(),
    streak: emptyStreak(),
    ledger: { total: 0, claimed: 0 },
    rookie: 0,
    guests: {},
    costumes: [],
    costume: "",
  };
}

/** 황금왕 캐릭터 id */
export const KING_ID = "king";

/** 깨진 값·없는 id를 걸러 기본 규칙에 맞춘다(기기 데이터, 서버 이전 데이터 모두) */
export function normalizeProfile(p: Profile): Profile {
  if (!p.unlocked.includes("basic")) p.unlocked.push("basic");
  if (!p.unlocked.includes(p.selected)) p.selected = "basic";
  for (const t of THEMES) if (t.price === 0 && !p.unlockedThemes.includes(t.id)) p.unlockedThemes.push(t.id);
  if (!p.unlockedThemes.includes(p.selectedTheme)) p.selectedTheme = THEMES[0].id;
  // 스테이지: 아는 playable id만, 해금된 스테이지의 앞 스테이지도 모두 해금(구멍 방지)
  const got = Array.isArray(p.unlockedStages) ? p.unlockedStages.filter((id) => isStageId(id) && stageDef(id).playable) : [];
  const top = Math.max(1, ...got.map((id) => stageDef(id).order));
  p.unlockedStages = STAGES.filter((s) => s.playable && s.order <= top).map((s) => s.id);
  if (!p.unlockedStages.includes(p.selectedStage)) p.selectedStage = "queue";
  const best: Partial<Record<StageId, number>> = {};
  const raw = p.stageBest && typeof p.stageBest === "object" ? p.stageBest : {};
  for (const s of STAGES) {
    const v = (raw as Record<string, unknown>)[s.id];
    if (typeof v === "number" && Number.isInteger(v) && v > 0) best[s.id] = v;
  }
  p.stageBest = best;
  p.goals = normalizeGoals(p.goals);
  p.streak = normalizeStreak(p.streak);
  const lg = (p.ledger ?? {}) as Partial<Profile["ledger"]>;
  p.ledger = { total: isInt(lg.total) ? lg.total : 0, claimed: isInt(lg.claimed) ? lg.claimed : 0 };
  p.rookie = isInt(p.rookie) ? p.rookie : 0;
  // 코스프레: 아는 의상만. 가진 의상의 손님은 만난 것으로 본다
  const own = Array.isArray(p.costumes) ? p.costumes : [];
  p.costumes = COSTUME_IDS.filter((id) => own.includes(id));
  const met = (p.guests && typeof p.guests === "object" ? p.guests : {}) as Record<string, unknown>;
  const guests: Profile["guests"] = {};
  for (const id of COSTUME_IDS) {
    const v = met[id];
    if (isInt(v, 1)) guests[id] = v;
    else if (p.costumes.includes(id)) guests[id] = 1;
  }
  p.guests = guests;
  if (!p.costume || !p.costumes.includes(p.costume)) p.costume = "";
  return p;
}

// ───────── 변경 작업(op) ─────────

export interface RunStats {
  mode: "normal" | "daily";
  /** 오늘의 줄 날짜(KST, YYYY-MM-DD) */
  date?: string;
  score: number;
  count: number;
  rushCount: number;
  /** 실제 플레이 시간(초) */
  playTime: number;
  linesCleared: number;
  perfects: number;
  /** 무지개 질주 횟수(없으면 0으로 본다: 예전 클라이언트) */
  rainbowRushes?: number;
  /** 이번 판에 고른 줄 특전(없으면 빈 목록: 예전 클라이언트) */
  perks?: string[];
  /** 이번 판 캐릭터 id(없으면 능력 없는 캐릭터로 본다: 예전 클라이언트). 서버는 가진 캐릭터일 때만 그 능력만큼 더 인정한다 */
  character?: string;
  /** 이 판을 시작한 스테이지(없으면 queue: 예전 클라이언트) */
  startStage?: string;
  /** 스테이지마다 그 안에서 제친 인원, 지나온 순서대로(없으면 [count]) */
  stageCounts?: number[];
  /** 이 판을 끝낸 날(한국 날짜, 오늘의 목표용). 서버는 자기 날짜로 다시 정한다(없으면 목표에 넣지 않는다: 예전 클라이언트는 서버가 채운다) */
  day?: string;
  /** 이번 판에 제친 특별한 손님(도감). 판 기록으로 만날 수 없는 손님은 무시한다(판은 그대로 인정) */
  guests?: string[];
}

/** 판 결과의 스테이지 경로: 시작 스테이지부터 stageCounts 길이만큼 */
function runStages(r: RunStats): StageId[] {
  const start = stageDef(r.startStage ?? "queue");
  const n = (r.stageCounts ?? [r.count]).length;
  return STAGES.filter((s) => s.playable && s.order >= start.order).slice(0, n).map((s) => s.id);
}

export type Op =
  | ({ t: "run" } & RunStats)
  | { t: "buy"; kind: "character" | "theme" | "item" | "costume"; item?: string }
  | { t: "select"; character?: string; theme?: string; stage?: string; /** 입을 의상 id. ""면 벗는다 */ costume?: string }
  | { t: "seenRules" }
  | { t: "itemUse" }
  | { t: "itemAd" }
  | { t: "viral"; amount: number }
  /** 소매치기에게 코인을 빼앗김. 금액은 보내지 않는다: 반영하는 쪽(기기·서버)이 자기 프로필 코인으로 pickpocketCoins를 다시 계산한다 */
  | { t: "pickpocket" }
  /** 결과 화면에서 리워드 광고를 보고 그 판 코인을 한 번 더 받기. runOp는 그 판 작업의 id, coins는 기기에서 본 그 판 코인(서버는 자기 기록으로 다시 정한다) */
  | { t: "runDouble"; runOp: string; coins: number }
  /** token: 구글 플레이 구매 토큰(서버가 Google에 확인할 때 쓴다). 토스 주문에는 없다 */
  | { t: "iap"; orderId: string; sku: string; token?: string }
  | { t: "promo"; code: string; amount: number; result: "granted" | "already"; key?: string }
  /** 출석: 그날 판을 1번 이상 했으면 불꽃 +1과 보상. 연속 출석이 goldKing.unlockDays일이면 황금왕 해금 */
  | { t: "checkin"; day: string }
  /** 오늘의 목표 보상 받기. idx 0~2는 목표, 3(ALL_CLEAR)은 셋 다 한 보너스 */
  | { t: "goalClaim"; day: string; idx: number }
  /** 새치기 수첩 칸 받기. idx는 지금 받을 차례(profile.ledger.claimed)와 같아야 하고, 누적 인원이 그 칸에 닿아 있어야 한다 */
  | { t: "ledgerClaim"; idx: number }
  /** 초보 목표 칸 받기. idx는 지금 받을 차례(profile.rookie)와 같아야 하고, 한 판 최고 기록(bestCount)이 그 칸에 닿아 있어야 한다 */
  | { t: "rookieClaim"; idx: number };

/** 초보 목표 idx번째 칸(없으면 null) */
export function rookieGoal(idx: number): { at: number; coins: number } | null {
  const g = TUNING.beginner.goals[idx];
  return g ? { at: Math.max(1, Math.floor(g.at)), coins: Math.max(0, Math.floor(g.coins)) } : null;
}

/** 새치기 수첩 idx번째 칸(0부터). 마지막 칸 뒤로는 repeatEvery명마다 repeatCoins코인 */
export interface LedgerStep {
  at: number;
  kind: "coins" | "item" | "character";
  value: number;
  id: string;
}
export function ledgerStep(idx: number): LedgerStep {
  const L = TUNING.ledger;
  const steps = L.steps as LedgerStep[];
  if (idx < steps.length) return steps[idx];
  const last = steps.length ? steps[steps.length - 1].at : 0;
  return { at: last + (idx - steps.length + 1) * Math.max(1, L.repeatEvery), kind: "coins", value: L.repeatCoins, id: "" };
}

/** 서버로 보내는 작업. id로 중복 반영을 막는다 */
/** tv: 그 작업을 만들 때 적용 중이던 원격 설정 버전(없으면 0 = 번들 기본값, 예전 클라이언트). 서버는 같은 값으로 검증한다 */
export type QueuedOp = Op & { id: string; at: number; tv?: number };

export type ApplyResult = { ok: true; coins: number } | { ok: false; reason: string };

const isInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** 콤보 최대 배율 */
const maxMult = () => Math.max(1, ...TUNING.comboSteps.map((s) => s.mult));

/**
 * 판 결과 타당성. 문제가 없으면 null, 있으면 사유.
 * 게임의 isScorePlausible과 같은 기준에 점수 상한을 더했다.
 */
export function checkRun(r: RunStats): string | null {
  if (r.mode !== "normal" && r.mode !== "daily") return "bad_mode";
  if (!isInt(r.count, 0, 100000) || !isInt(r.rushCount, 0, 100000) || !isInt(r.linesCleared, 0, 10000) || !isInt(r.perfects, 0, 100000)) return "bad_number";
  if (!isInt(r.score, 0, 10_000_000)) return "bad_score";
  if (typeof r.playTime !== "number" || !Number.isFinite(r.playTime) || r.playTime < 0 || r.playTime > 3 * 3600) return "bad_time";
  const rainbow = r.rainbowRushes ?? 0;
  if (!isInt(rainbow, 0, 10000)) return "bad_number";
  if (r.rushCount > r.count) return "rush_over_count";
  const normal = r.count - r.rushCount;
  // 무지개 질주 1번에 티켓 rainbowTicketNeed장(티켓 1장 = 보통 새치기 1번)
  if (rainbow * TUNING.rainbowTicketNeed > normal) return "rainbow_over_count";
  const perks = r.perks ?? [];
  // 특전 사는 줄마다 두 번 고르므로 특전 개수 상한이 두 배(안 가진 캐릭터는 applyOp에서 지운 뒤 들어온다)
  if (!validPerks(perks, r.linesCleared * (r.character === COMMANDO_ID ? 2 : 1))) return "bad_perks";
  // 스테이지: 시작 스테이지·스테이지별 인원·클리어하고 넘어갔는지·끝난 스테이지에 있는 특전인지
  const start = r.startStage ?? "queue";
  if (!isStageId(start) || !stageDef(start).playable) return "bad_stage";
  const sc = r.stageCounts ?? [r.count];
  const avail = STAGES.filter((s) => s.playable && s.order >= stageDef(start).order).length;
  if (!Array.isArray(sc) || !sc.length || sc.length > avail || !sc.every((v) => isInt(v, 0, 100000))) return "bad_stage_counts";
  if (sc.reduce((a, b) => a + b, 0) !== r.count) return "bad_stage_counts";
  if (sc.slice(0, -1).some((v) => v < TUNING.stageLength)) return "stage_not_cleared";
  const path = runStages(r);
  const end = stageDef(path[path.length - 1]);
  if (perks.some((p) => !(end.perks as string[]).includes(p) && !RETIRED_PERKS.includes(p))) return "bad_stage_perks";
  if (r.perfects > normal) return "perfects_over_count";
  if (r.playTime < 1) {
    if (r.count > 3) return "too_fast";
  } else if (normal / r.playTime > TUNING.maxCutsPerSec) return "too_fast";
  // 질주 인원 상한: 황금 티켓(줄마다)·콤보 질주·무지개 질주·특전(perks.ts의 rushAllowance, 게임과 같은 기준)
  const king = r.character === KING_ID;
  if (r.rushCount > rushAllowance(r.linesCleared, r.perfects, rainbow, perks, r.character === "perfect", king ? TUNING.goldKing.rushBonusSec : 0, r.character === PHOENIX_ID ? phoenixRushes(r.count) : 0)) return "rush_too_long";
  // 줄 도착은 스테이지마다 arrivalCount명마다, 스테이지 클리어(stageLength명)도 1번으로 친다
  const lines = sc.reduce((a, v) => a + Math.floor(v / TUNING.arrivalCount) + (v >= TUNING.stageLength ? 1 : 0), 0);
  if (r.linesCleared > lines + 1) return "lines_over_count";
  // 보통 새치기 1번당 최대: 인원×최대 배율 + 간발 보너스. 질주는 1명당 1점, 무지개 질주로 제친 인원은 rainbowRushPointMult점
  const rainbowMax = Math.min(r.rushCount, rainbow * TUNING.rainbowRushMaxBlast);
  // 황금왕: 모든 점수에 scoreBonus 비율이 더 붙는다
  const scoreMult = king ? 1 + Math.max(0, TUNING.goldKing.scoreBonus) : 1;
  const maxScore = (normal * (maxMult() + TUNING.nearMissBonus) + r.rushCount + rainbowMax * (TUNING.rainbowRushPointMult - 1)) * scoreMult;
  if (r.score > maxScore + 1) return "score_over_limit";
  if (r.mode === "daily" && !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "")) return "bad_date";
  return null;
}

export function runCoins(r: Pick<RunStats, "count">) {
  return r.count * TUNING.coinPerCut;
}

/**
 * 칭호 효과로 더 받는 코인: 판을 시작할 때 가진 칭호(그 판 전 최고 기록) 기준, 소수점은 버린다.
 * 코인을 받은 판이면 꿈나무가 아닌 칭호는 최소 1코인을 더 준다
 */
export function titleBonusCoins(base: number, bestCount: number) {
  const pct = titleBonusPct(bestCount);
  if (base <= 0 || pct <= 0) return 0;
  return Math.max(1, Math.floor((base * pct) / 100));
}

/** 소매치기가 빼앗는 코인: 보유 코인의 pickpocketPct%(소수점 버림). 코인이 1개라도 있으면 최소 1 */
export function pickpocketCoins(coins: number) {
  if (!Number.isFinite(coins) || coins <= 0) return 0;
  return Math.min(Math.floor(coins), TUNING.pickpocketMax, Math.max(1, Math.floor((coins * TUNING.pickpocketPct) / 100)));
}

/** 코인 2배 1회 상한(코인). 판 보상 하루 상한과 같다 */
export const RUN_DOUBLE_MAX = 5000;

/** 공유 리워드 1회 상한(코인). 콘솔 공유 리워드 보상을 이보다 크게 잡으면 같이 올린다 */
export const VIRAL_MAX_PER_SEND = 100;

function grantFor(sku: string): Grant | null {
  return IAP_SKUS[sku] ?? null;
}

export function applyGrant(p: Profile, g: Grant) {
  if (g.kind === "character" && !p.unlocked.includes(g.id)) p.unlocked.push(g.id);
  if (g.kind === "theme" && !p.unlockedThemes.includes(g.id)) p.unlockedThemes.push(g.id);
  if (g.kind === "adFree") p.adFree = true;
}

/**
 * 작업 하나를 프로필에 반영한다(p를 바꾼다). 규칙에 맞지 않으면 바꾸지 않고 사유를 돌려준다.
 * 서버 전용 검증(결제 확인, 하루 상한, 차단)은 서버가 이 함수를 부르기 전에 한다.
 */
export function applyOp(p: Profile, op: Op): ApplyResult {
  switch (op.t) {
    case "run": {
      // 캐릭터 능력은 가진 캐릭터일 때만 인정한다(안 가진 캐릭터를 적어 보내면 능력 없는 캐릭터로 본다)
      const locked = !p.unlockedStages.includes((op.startStage ?? "queue") as StageId);
      const bad = locked ? "stage_locked" : checkRun(op.character && !p.unlocked.includes(op.character) ? { ...op, character: undefined } : op);
      const base = bad ? 0 : runCoins(op);
      const coins = base + titleBonusCoins(base, p.bestCount);
      p.runs += 1;
      if (bad) return { ok: false, reason: bad };
      p.coins += coins;
      // 오늘의 목표: 최고 기록을 고치기 전에(그날 첫 판이면 '한 판에 N명' 기준을 판 전 최고 기록으로 정한다)
      if (isDay(op.day)) p.goals = recordGoalRun(p.goals, op.day, p.bestCount, op);
      p.bestScore = Math.max(p.bestScore, op.score);
      p.bestCount = Math.max(p.bestCount, op.count);
      // 새치기 수첩: 인정한 판의 인원만 쌓는다(칸 보상은 ledgerClaim으로 따로 받는다)
      p.ledger.total += op.count;
      // 새치기 도감: 이번 판에 제친 손님
      if (Array.isArray(op.guests)) for (const id of COSTUME_IDS) if (op.guests.includes(id) && guestPlausible(id, op)) p.guests[id] = (p.guests[id] ?? 0) + 1;
      // 스테이지별 최고 인원, 클리어한 스테이지의 다음 세계 해금
      const sc = op.stageCounts ?? [op.count];
      runStages(op).forEach((id, i) => {
        p.stageBest[id] = Math.max(p.stageBest[id] ?? 0, sc[i]);
        const nx = sc[i] >= TUNING.stageLength ? nextStage(id) : null;
        if (nx && !p.unlockedStages.includes(nx.id)) p.unlockedStages.push(nx.id);
      });
      if (op.mode === "daily" && op.date) {
        if (p.daily.date !== op.date) {
          // 지난 날짜 기록이 늦게 도착하면 오늘 기록을 덮지 않는다
          if (p.daily.date > op.date) return { ok: true, coins };
          p.daily = { date: op.date, best: 0, bestCount: 0, plays: 0 };
        }
        p.daily.plays += 1;
        p.daily.best = Math.max(p.daily.best, op.score);
        p.daily.bestCount = Math.max(p.daily.bestCount, op.count);
      }
      return { ok: true, coins };
    }
    case "buy": {
      if (op.kind === "character") {
        const c = CHARACTERS.find((x) => x.id === op.item);
        if (!c || c.price <= 0) return { ok: false, reason: "unknown_item" };
        if (p.unlocked.includes(c.id)) return { ok: false, reason: "owned" };
        if (p.coins < c.price) return { ok: false, reason: "not_enough_coins" };
        p.coins -= c.price;
        p.unlocked.push(c.id);
        p.selected = c.id;
        return { ok: true, coins: -c.price };
      }
      if (op.kind === "theme") {
        const t = THEMES.find((x) => x.id === op.item);
        if (!t || t.price <= 0) return { ok: false, reason: "unknown_item" };
        if (p.unlockedThemes.includes(t.id)) return { ok: false, reason: "owned" };
        if (p.coins < t.price) return { ok: false, reason: "not_enough_coins" };
        p.coins -= t.price;
        p.unlockedThemes.push(t.id);
        return { ok: true, coins: -t.price };
      }
      if (op.kind === "item") {
        if (p.phoneItems >= PHONE_ITEM_MAX) return { ok: false, reason: "item_full" };
        if (p.coins < PHONE_ITEM_PRICE) return { ok: false, reason: "not_enough_coins" };
        p.coins -= PHONE_ITEM_PRICE;
        p.phoneItems += 1;
        return { ok: true, coins: -PHONE_ITEM_PRICE };
      }
      if (op.kind === "costume") {
        const c = costumeDef(op.item);
        if (!c) return { ok: false, reason: "unknown_item" };
        if (p.costumes.includes(c.id)) return { ok: false, reason: "owned" };
        if (!p.guests[c.id]) return { ok: false, reason: "guest_not_met" };
        if (p.coins < c.price) return { ok: false, reason: "not_enough_coins" };
        p.coins -= c.price;
        p.costumes.push(c.id);
        p.costume = c.id;
        return { ok: true, coins: -c.price };
      }
      return { ok: false, reason: "bad_kind" };
    }
    case "select": {
      if (op.character !== undefined) {
        if (!p.unlocked.includes(op.character)) return { ok: false, reason: "not_owned" };
        p.selected = op.character;
      }
      if (op.theme !== undefined) {
        if (!p.unlockedThemes.includes(op.theme)) return { ok: false, reason: "not_owned" };
        p.selectedTheme = op.theme;
      }
      if (op.stage !== undefined) {
        if (!isStageId(op.stage) || !p.unlockedStages.includes(op.stage)) return { ok: false, reason: "not_owned" };
        p.selectedStage = op.stage;
      }
      if (op.costume !== undefined) {
        const c = costumeDef(op.costume);
        if (op.costume !== "" && (!c || !p.costumes.includes(c.id))) return { ok: false, reason: "not_owned" };
        p.costume = c ? c.id : "";
      }
      return { ok: true, coins: 0 };
    }
    case "seenRules":
      p.seenRules = true;
      return { ok: true, coins: 0 };
    case "itemUse":
      if (p.phoneItems <= 0) return { ok: false, reason: "no_item" };
      p.phoneItems -= 1;
      return { ok: true, coins: 0 };
    case "itemAd":
      if (p.phoneItems >= PHONE_ITEM_MAX) return { ok: false, reason: "item_full" };
      p.phoneItems += 1;
      return { ok: true, coins: 0 };
    case "viral":
      if (!isInt(op.amount, 1, VIRAL_MAX_PER_SEND)) return { ok: false, reason: "bad_amount" };
      p.coins += op.amount;
      return { ok: true, coins: op.amount };
    case "pickpocket": {
      const stolen = pickpocketCoins(p.coins);
      p.coins -= stolen;
      return { ok: true, coins: -stolen };
    }
    case "runDouble":
      if (typeof op.runOp !== "string" || !op.runOp) return { ok: false, reason: "bad_run" };
      if (!isInt(op.coins, 1, RUN_DOUBLE_MAX)) return { ok: false, reason: "bad_amount" };
      p.coins += op.coins;
      return { ok: true, coins: op.coins };
    case "iap": {
      const g = grantFor(op.sku);
      if (!g) return { ok: false, reason: "unknown_sku" };
      if (p.grantedOrders.includes(op.orderId)) return { ok: true, coins: 0 };
      applyGrant(p, g);
      p.grantedOrders.push(op.orderId);
      return { ok: true, coins: 0 };
    }
    case "promo":
      p.dailyPromoDone = true;
      return { ok: true, coins: 0 };
    case "checkin": {
      if (!isDay(op.day)) return { ok: false, reason: "bad_day" };
      if (p.goals.date !== op.day || p.goals.runs < 1) return { ok: false, reason: "no_run_today" };
      const s = p.streak;
      if (s.last && op.day <= s.last) return { ok: false, reason: "already_checked_in" };
      const gap = s.last ? dayDiff(s.last, op.day) : 0;
      if (gap === 1) {
        s.count += 1;
        s.strict += 1;
      } else if (gap === 2 && freezeReady(s, op.day)) {
        // 쉬어 가기권: 불꽃은 이어지고, 하루도 빠지지 않은 연속(황금왕 기준)은 다시 1부터
        s.count += 1;
        s.strict = 1;
        s.freezeAt = op.day;
      } else {
        s.count = 1;
        s.strict = 1;
      }
      s.last = op.day;
      s.total += 1;
      const coins = streakCoins(s.count);
      p.coins += coins;
      if (s.strict >= TUNING.goldKing.unlockDays && !p.unlocked.includes(KING_ID)) p.unlocked.push(KING_ID);
      return { ok: true, coins };
    }
    case "ledgerClaim": {
      if (!isInt(op.idx) || op.idx !== p.ledger.claimed) return { ok: false, reason: "bad_ledger_idx" };
      const st = ledgerStep(op.idx);
      if (p.ledger.total < st.at) return { ok: false, reason: "ledger_not_reached" };
      p.ledger.claimed += 1;
      let coins = 0;
      if (st.kind === "item") {
        const room = Math.max(0, PHONE_ITEM_MAX - p.phoneItems);
        const n = Math.max(0, Math.floor(st.value));
        p.phoneItems += Math.min(room, n);
        coins = Math.max(0, n - room) * PHONE_ITEM_PRICE;
      } else if (st.kind === "character" && CHARACTERS.some((c) => c.id === st.id) && !p.unlocked.includes(st.id)) {
        p.unlocked.push(st.id);
      } else coins = Math.max(0, Math.floor(st.value));
      p.coins += coins;
      return { ok: true, coins };
    }
    case "rookieClaim": {
      if (!isInt(op.idx) || op.idx !== p.rookie) return { ok: false, reason: "bad_rookie_idx" };
      const st = rookieGoal(op.idx);
      if (!st) return { ok: false, reason: "unknown_rookie" };
      if (p.bestCount < st.at) return { ok: false, reason: "rookie_not_reached" };
      p.rookie += 1;
      p.coins += st.coins;
      return { ok: true, coins: st.coins };
    }
    case "goalClaim": {
      const g = p.goals;
      if (!isDay(op.day) || g.date !== op.day) return { ok: false, reason: "bad_day" };
      if (!Number.isInteger(op.idx) || op.idx < 0 || op.idx > ALL_CLEAR) return { ok: false, reason: "bad_goal" };
      if (g.claimed.includes(op.idx)) return { ok: false, reason: "already_claimed" };
      if (op.idx === ALL_CLEAR) {
        if (![0, 1, 2].every((i) => g.claimed.includes(i))) return { ok: false, reason: "goal_not_done" };
      } else if (!goalDone(goalsFor(op.day)[op.idx], g)) return { ok: false, reason: "goal_not_done" };
      const coins = goalCoins(op.idx);
      g.claimed.push(op.idx);
      p.coins += coins;
      return { ok: true, coins };
    }
  }
  return { ok: false, reason: "unknown_op" };
}
