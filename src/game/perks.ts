import { TUNING } from "../config/tuning";
import type { Rng } from "./rng";

/**
 * 줄 특전: 줄에 도착할 때마다 2장 중 하나를 골라 이번 판 동안 갖는다.
 * 같은 특전을 다시 고르면 단계가 오른다(최대 단계까지). 효과 크기는 tuning.json의 perks.
 */
export type PerkId = "calm" | "eagle" | "stamina" | "lucky" | "golden" | "combo" | "patience" | "phone" | "spare" | "mist" | "dodge" | "magnet" | "breath" | "guard";

export interface PerkDef {
  id: PerkId;
  icon: string;
  name: string;
  /** 1단계 효과를 짧게(카드 한 줄). 원격 설정으로 값이 바뀔 수 있어 읽을 때마다 만든다 */
  readonly desc: string;
  /** 카드·HUD 칩 바탕색(파스텔) */
  tint: string;
}

const v = (id: PerkId) => TUNING.perks[id].value;

export const PERKS: PerkDef[] = [
  { id: "calm", icon: "🍵", name: "침착함", get desc() { return `눈치 바가 ${Math.round(v("calm") * 100)}% 느리게 차요`; }, tint: "#d8f5c8" },
  { id: "eagle", icon: "🦅", name: "매의 눈", get desc() { return `Perfect 시간 +${v("eagle")}초`; }, tint: "#ffe2b8" },
  { id: "stamina", icon: "🦵", name: "튼튼한 다리", get desc() { return `모든 질주 +${v("stamina")}초`; }, tint: "#ffd6d6" },
  { id: "lucky", icon: "🌈", name: "무지개 행운", get desc() { return `무지개 티켓이 ${Math.round(v("lucky") * 100)}%p 더 자주`; }, tint: "#e6dcff" },
  { id: "golden", icon: "🎫", name: "황금 냄새", get desc() { return `황금 티켓이 ${v("golden")}명 빨리 와요`; }, tint: "#fff0a8" },
  { id: "combo", icon: "⚡", name: "콤보 달인", get desc() { return `Perfect ${perfectRushNeed(TUNING.comboRushStreak, 1)}연속이면 질주`; }, tint: "#fff3c4" },
  // 느긋한 줄은 카드에 더 나오지 않는다(RETIRED_PERKS). 예전 번들이 보낸 판을 알아보려고 남긴다
  { id: "patience", icon: "⏳", name: "느긋한 줄", get desc() { return `틈이 ${v("patience")}초 늦게 닫혀요`; }, tint: "#d4ecff" },
  { id: "phone", icon: "📱", name: "폰 삼매경", get desc() { return `폰 보는 사람이 ${Math.round(v("phone") * 100)}%p 늘어요`; }, tint: "#d9f3f0" },
  { id: "spare", icon: "💕", name: "비상 애교", get desc() { return "한 번 들켜도 봐줘요"; }, tint: "#ffdcec" },
  { id: "mist", icon: "🌫️", name: "저승 안개", get desc() { return "안개가 짙어 영혼들이 고개를 덜 돌려요"; }, tint: "#e3e0f5" },
  { id: "dodge", icon: "🙈", name: "모르쇠", get desc() { return "눈치 바가 가득 차도 한 번 비워요"; }, tint: "#f3dcc4" },
  { id: "magnet", icon: "🧲", name: "티켓 자석", get desc() { return "무지개 티켓이 어느 쪽이든 끌려와요"; }, tint: "#ffd9e0" },
  { id: "breath", icon: "🌬️", name: "숨 고르기", get desc() { return `Perfect 뒤 눈치 바가 ${v("breath")}초 쉬어요`; }, tint: "#d6f0ff" },
  { id: "guard", icon: "🧿", name: "액막이 부적", get desc() { return `방해꾼이 ${Math.round(v("guard") * 100)}% 덜 나와요`; }, tint: "#cfe0ff" },
];

/** 카드에서 뺀 특전. 예전 번들의 판에는 들어 있을 수 있어 서버는 스테이지와 상관없이 받는다 */
export const RETIRED_PERKS: readonly string[] = ["patience"];

export const PERK_IDS = PERKS.map((p) => p.id);

export function perkDef(id: PerkId): PerkDef {
  return PERKS.find((p) => p.id === id)!;
}

export function perkMax(id: PerkId): number {
  return TUNING.perks[id].max;
}

/** 고른 특전 목록에서 단계 수 */
export function perkLevel(perks: readonly string[], id: PerkId): number {
  let n = 0;
  for (const p of perks) if (p === id) n++;
  return Math.min(n, perkMax(id));
}

/**
 * 아직 최대 단계가 아닌 특전 중에서 서로 다른 2장(남은 게 적으면 그만큼).
 * pool: 이 스테이지에서 나오는 특전(순서 그대로 뽑는다), cap: 이 스테이지의 최고 단계
 */
export function rollPerkOffer(rng: Rng, perks: readonly PerkId[], ids: readonly PerkId[] = PERK_IDS, cap = Infinity): PerkId[] {
  const pool = ids.filter((id) => perkLevel(perks, id) < Math.min(perkMax(id), cap));
  const out: PerkId[] = [];
  while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  return out;
}

/** 서버가 받은 특전 목록을 확인한다: 아는 특전이고, 최대 단계를 넘지 않고, 줄 도착 횟수보다 많지 않아야 한다 */
export function validPerks(perks: unknown, linesCleared: number): perks is PerkId[] {
  if (!Array.isArray(perks) || perks.length > linesCleared) return false;
  for (const p of perks) if (typeof p !== "string" || !(PERK_IDS as string[]).includes(p)) return false;
  return PERK_IDS.every((id) => perks.filter((p) => p === id).length <= perkMax(id));
}

/** Perfect 황금 질주는 캐릭터·특전을 다 더해도 이보다 적은 연속으로는 시작하지 않는다 */
export const PERFECT_RUSH_MIN = 4;
/** Perfect 황금 질주에 필요한 연속 횟수: 기본값에서 콤보 달인 특전 단계만큼 줄고, PERFECT_RUSH_MIN 아래로는 안 내려간다 */
export function perfectRushNeed(base: number, comboLevel: number): number {
  return Math.max(PERFECT_RUSH_MIN, base - TUNING.perks.combo.value * comboLevel);
}

/** 피닉스의 주인이 한 판에 되살아날 수 있는 최대 횟수: 처음 1번 + rechargeCount명마다 1번 */
export function phoenixRushes(count: number): number {
  return 1 + Math.floor(Math.max(0, count) / Math.max(1, TUNING.phoenix.rechargeCount));
}

/**
 * 한 판 질주로 제친 인원의 상한(게임의 isScorePlausible과 서버 checkRun이 같이 쓴다).
 * 황금 티켓은 줄마다 200명, 콤보 질주는 1번에 comboRushMaxBlast명, 무지개 질주는 1번에 rainbowRushMaxBlast명.
 * 특전: 튼튼한 다리는 질주 1번마다, 황금 냄새는 줄마다 더 인정한다.
 */
export function rushAllowance(linesCleared: number, perfects: number, rainbowRushes: number, perks: readonly string[], perfectRush = false, extraRushSec = 0, phoenix = 0): number {
  // 예전 번들은 연속 기준이 1 적다(콤보 5, 퍼펙트맨 4). 그 판도 거절하지 않게 상한은 1 적은 기준으로 센다
  const combo = TUNING.perks.combo.value * perkLevel(perks, "combo");
  const streak = Math.max(2, TUNING.comboRushStreak - 1 - combo);
  const lines = linesCleared + 1;
  const combos = Math.floor(perfects / streak);
  // 퍼펙트맨 질주: Perfect perfectManStreak번(콤보 달인 특전이면 그만큼 적게)마다 1번(콤보 질주와 겹치면 실제로는 한 번이지만, 상한이라 둘 다 센다)
  const pmStreak = Math.max(2, TUNING.perfectManStreak - 1 - combo);
  const pmRushes = perfectRush ? Math.floor(perfects / pmStreak) : 0;
  const rushes = lines + combos + rainbowRushes + pmRushes + phoenix;
  return (
    // 피닉스 부활 질주는 황금 티켓 질주와 길이가 같다
    (lines + phoenix) * 200 +
    combos * TUNING.comboRushMaxBlast +
    pmRushes * TUNING.perfectManMaxBlast +
    rainbowRushes * TUNING.rainbowRushMaxBlast +
    perkLevel(perks, "stamina") * TUNING.perkStaminaMaxBlast * rushes +
    perkLevel(perks, "golden") * TUNING.perkGoldenMaxBlast * lines +
    // 황금왕: 황금 티켓 질주·콤보 질주가 extraRushSec초 길다(질주 1초에 goldKing.rushBlastPerSec명)
    (lines + combos) * Math.ceil(Math.max(0, extraRushSec) * TUNING.goldKing.rushBlastPerSec)
  );
}
