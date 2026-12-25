// 서버 테스트용 자동 플레이: 실제 게임 규칙(src/game/Game.ts)으로 캐릭터 능력을 써 가며 한 판을 돌리고,
// 그 결과가 서버 검증(src/state/model.ts의 checkRun·applyOp)을 통과하는지 본다. esbuild로 묶어 run.mjs에서 부른다.
import { TUNING } from "../../src/config/tuning";
import { Game, type Side } from "../../src/game/Game";
import { abilityOptions } from "../../src/state/abilities";
import { checkRun, applyOp, defaultProfile, normalizeProfile, type RunStats } from "../../src/state/model";
import { STAGES, type StageId } from "../../src/game/stages";

export interface SimResult {
  stats: RunStats;
  shoves: number;
  rushes: Record<string, number>;
  maxStreak: number;
}

/**
 * 잘하는 사람처럼 친다: 틈이 열리고 react초 뒤에 판정자가 보지 않는 쪽으로 들어가고, 질주 중에는 tapsPerSec번 연타한다.
 * 스킬은 준비되면 바로 쓴다. 들켜도(애교 없음) 이어하기로 seconds초까지 계속 친다
 */
export function simulate(character: string, seed: number, seconds = 240, react = 0.1, tapsPerSec = 20, stage: StageId = "queue", tutorial = false): SimResult {
  const g = new Game({ ...abilityOptions(character), seed, stage, tutorialStages: tutorial ? ["underworld"] : [] });
  const rushes: Record<string, number> = {};
  let shoves = 0;
  g.on((e) => {
    if (e.type === "rushStart") rushes[e.kind] = (rushes[e.kind] ?? 0) + 1;
    if (e.type === "skillShove") shoves++;
  });
  g.start();
  const dt = 1 / 60;
  let tapT = 0;
  let side: Side = "left";
  while (g.playTime < seconds) {
    g.update(dt);
    // 1000명을 넘기면 연출 없이 바로 다음 세계로(실제 게임은 3.2초 전환 뒤 카운트다운)
    if (g.phase === "stageClear") {
      g.enterNextStage();
      g.start();
      continue;
    }
    if (g.phase === "over") {
      if (g.phoenixRise()) continue;
      if (!g.revived && g.revive()) {
        g.start(); // 실제 게임은 3·2·1을 센 뒤 시작한다
        continue;
      }
      // 한 번 이어한 뒤 또 들키면 새 판처럼 계속 돌리지 않고 여기서 끝낸다
      break;
    }
    if (g.phase === "rush") {
      tapT += dt;
      if (tapT >= 1 / tapsPerSec) {
        tapT = 0;
        side = side === "left" ? "right" : "left";
        g.tap(side);
      }
      continue;
    }
    if (g.phase !== "playing") continue;
    if (g.perkOffer) {
      g.tap("left");
      continue;
    }
    if (g.opts.skill === "shove" && g.skillReady && g.tapBoth()) continue;
    const target = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    if (!target || target.age < react) continue;
    // 귀신 틈은 좌우로 들어가면 들킨다: 가운데로 미끄러진다
    if (target.kind === "ghost") {
      g.tapCenter();
      continue;
    }
    const judge = g.persons.get(target.slot - 1);
    const look = judge && !judge.phone ? judge.gaze : "front";
    const turning = judge && judge.nextGaze != null && judge.nextGaze !== judge.gaze;
    if (turning) continue; // 돌리는 중이면 다음 프레임에 본다
    g.tap(look === "left" ? "right" : "left");
  }
  const stats: RunStats = {
    mode: "normal",
    score: Math.floor(g.score),
    count: g.count,
    rushCount: g.rushCount,
    playTime: g.playTime,
    linesCleared: g.linesCleared,
    perfects: g.perfects,
    rainbowRushes: g.rainbowRushes,
    perks: g.perks,
    character,
    startStage: g.startStage,
    stageCounts: g.allStageCounts,
  };
  return { stats, shoves, rushes, maxStreak: g.maxStreak };
}

/**
 * 1스테이지 줄 도착 n번 동안 특전이 얼마나 차는지(카드는 늘 왼쪽을 고른다).
 * 줄마다 몇 번 카드가 떴는지(offers)와 그 줄을 지난 뒤 고른 특전 수(filled)를 돌려준다
 */
export function perkFill(character: string, arrivals = 12, seed = 1) {
  const g = new Game({ ...abilityOptions(character), seed });
  g.start();
  const offers: number[] = [];
  const filled: number[] = [];
  const heads: string[] = [];
  let n = 0;
  g.on((e) => {
    if (e.type === "perkOffer") {
      n++;
      heads.push(`${e.round}/${e.of}`);
    }
  });
  const inner = g as unknown as { changeTheme(): void };
  for (let i = 0; i < arrivals; i++) {
    n = 0;
    inner.changeTheme();
    for (let k = 0; k < 2000; k++) {
      g.update(1 / 60);
      if (g.perkOffer) {
        // 입력 잠금(perkInputLockSec)이 풀린 뒤 고른다
        if (g.perkT < 4.4) g.tap("left");
      } else if (k > 30) break;
    }
    offers.push(n);
    filled.push(g.perks.length);
  }
  return { offers, filled, heads, perks: g.perks };
}

/** 서버가 그 판을 받아 주는지: 캐릭터를 가진 프로필로 applyOp까지 돌린다 */
export function serverVerdict(stats: RunStats, owned = true): string | null {
  const p = defaultProfile();
  if (owned && stats.character && !p.unlocked.includes(stats.character)) p.unlocked.push(stats.character);
  const r = applyOp(p, { t: "run", ...stats });
  return r.ok ? null : r.reason;
}

/** 판 결과 하나를 프로필에 넣어 본다(스테이지 해금·최고 기록 확인용) */
export function applyRun(stats: RunStats, setup: { unlockedStages?: string[]; bestCount?: number } = {}) {
  const p = defaultProfile();
  if (setup.unlockedStages) p.unlockedStages = setup.unlockedStages as typeof p.unlockedStages;
  if (setup.bestCount) p.bestCount = setup.bestCount;
  const r = applyOp(p, { t: "run", ...stats });
  return { ok: r.ok, reason: r.ok ? null : r.reason, coins: p.coins, unlockedStages: [...p.unlockedStages], stageBest: { ...p.stageBest } };
}

/** 두목 어깨빵 한 번만 써 본다(withGap이면 앞에 틈이 열린 뒤, 아니면 틈이 하나도 없을 때) */
export function bossShoveOnce(seed: number, withGap: boolean) {
  const g = new Game({ ...abilityOptions("boss"), seed });
  g.start();
  for (let i = 0; i < 600 && (withGap ? !g.gaps.length : false); i++) g.update(1 / 60);
  if (!withGap) g.gaps = [];
  g.skillCharge = g.skillChargeMax;
  const from = g.playerSlot;
  const ok = g.tapBoth();
  return { ok, count: g.count, perfects: g.perfects, streak: g.perfectStreak, moved: g.playerSlot - from, gaps: g.gaps.length };
}

/** 충전 횟수: 캐릭터별 skillChargeMax와, 그보다 한 번 적게 채웠을 때·다 채웠을 때 준비됐는지 */
export function chargeInfo(character: string) {
  const g = new Game({ ...abilityOptions(character), seed: 1 });
  const max = g.skillChargeMax;
  g.skillCharge = max - 1;
  const readyBefore = g.skillReady;
  g.skillCharge = max;
  return { max, readyBefore, readyAt: g.skillReady };
}

/** 질주가 끝나면 Perfect 연속이 0으로 돌아가는지: 퍼펙트맨 5연속 질주를 끝까지 돌린 뒤의 연속 수와 배율 */
export function streakAfterRush() {
  const g = new Game({ ...abilityOptions("perfect"), seed: 2 });
  g.start();
  g.perfectStreak = 5;
  (g as unknown as { perfectRushCheck(): void }).perfectRushCheck();
  const during = { phase: g.phase, streak: g.perfectStreak };
  let ended = false;
  g.on((e) => {
    if (e.type === "rushEnd") ended = true;
  });
  for (let i = 0; i < 600 && !ended; i++) g.update(1 / 60);
  return { during, ended, streak: g.perfectStreak, mult: g.mult };
}

/** 건달 어깨빵: 눈치 바가 막 차기 시작했을 때 쓰면 Perfect, 늦으면(바가 perfectNunchiSec 넘게 찼으면) Perfect 아님. 쓰고 나면 남은 틈이 모두 사라진다 */
export function thugShovePerfect(seed: number) {
  const at = (barSec: number) => {
    const g = new Game({ ...abilityOptions("thug"), seed });
    g.start();
    for (let i = 0; i < 600 && !g.gaps.length; i++) g.update(1 / 60);
    // 뒤쪽에 틈 하나를 더 둔다(어깨빵 뒤 남은 틈이 사라지는지 보려고)
    const first = g.gaps[0];
    if (first) g.gaps.push({ ...first, id: 9999, slot: first.slot + 3, age: 1 });
    const ahead = g.gaps.filter((x) => x.slot > g.playerSlot).length;
    const near = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    if (near) near.age = barSec;
    g.nunchi = Math.min(0.99, barSec / g.nunchiFill);
    g.skillCharge = g.skillChargeMax;
    const ok = g.tapBoth();
    return { ok, ahead, perfects: g.perfects, streak: g.perfectStreak, gapsLeft: g.gaps.length };
  };
  return { fresh: at(0.05), late: at(1.5) };
}

/** 건달 어깨빵은 앞에 틈이 없으면 쓰지 못한다(두목과 비교) */
export function thugShoveNoGap(seed: number) {
  const g = new Game({ ...abilityOptions("thug"), seed });
  g.start();
  g.gaps = [];
  g.skillCharge = g.skillChargeMax;
  return g.tapBoth();
}

/** 퍼펙트맨 질주와 콤보 질주가 겹칠 때: streak번째 Perfect에서 시작한 질주(종류·길이·횟수) */
export function perfectOverlap() {
  const at = (streak: number) => {
    const g = new Game({ ...abilityOptions("perfect"), seed: 3 });
    g.start();
    const starts: { kind: string; duration: number }[] = [];
    g.on((e) => {
      if (e.type === "rushStart") starts.push({ kind: e.kind, duration: e.duration });
    });
    g.perfectStreak = streak;
    (g as unknown as { perfectRushCheck(): void }).perfectRushCheck();
    return { count: starts.length, kind: starts[0]?.kind, duration: starts[0]?.duration };
  };
  return { at4: at(4), at5: at(5), at6: at(6), at30: at(30) };
}

/** 콤보 달인 특전을 받은 퍼펙트맨: 퍼펙트맨 질주 기준이 4로 줄어드는지와, 3·4·5연속에서 시작한 질주 종류 */
export function perfectManWithComboPerk() {
  const at = (streak: number) => {
    const g = new Game({ ...abilityOptions("perfect"), seed: 4 });
    g.start();
    g.perks = ["combo"];
    const starts: string[] = [];
    g.on((e) => {
      if (e.type === "rushStart") starts.push(e.kind);
    });
    g.perfectStreak = streak;
    (g as unknown as { perfectRushCheck(): void }).perfectRushCheck();
    return { need: g.perfectManStreak, kind: starts[0] ?? null };
  };
  return { at3: at(3), at4: at(4), at5: at(5) };
}

/** 캐릭터·콤보 달인 특전별 Perfect 질주 기준 */
export function perfectRushNeeds() {
  const need = (character: string, perks: string[]) => {
    const g = new Game({ ...abilityOptions(character), seed: 5 });
    g.perks = perks as typeof g.perks;
    return { combo: g.comboRushStreak, perfect: g.perfectManStreak };
  };
  return { basic: need("basic", []), basicPerk: need("basic", ["combo"]), pm: need("perfect", []), pmPerk: need("perfect", ["combo"]), over: need("perfect", ["combo", "combo", "combo"]) };
}

export { checkRun };

// ───────── 재방문(출석 불꽃·오늘의 목표) ─────────
export { applyOp, defaultProfile } from "../../src/state/model";
export { goalsFor, goalTarget, goalDone, streakCoins, goalCoins, ALL_CLEAR } from "../../src/state/retention";

/** 날짜를 하루씩 넘기며 '판 1번 → 출석'을 해 본다. days: 출석할 날 목록. 반환: 날마다 결과와 마지막 프로필 */
export function checkinDays(days: string[]) {
  const p = defaultProfile();
  const log: { day: string; ok: boolean; reason?: string; coins: number; count: number; strict: number; king: boolean; freezeAt: string }[] = [];
  for (const day of days) {
    applyOp(p, { t: "run", mode: "normal", score: 20, count: 10, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 0, day });
    const r = applyOp(p, { t: "checkin", day });
    log.push({ day, ok: r.ok, ...(r.ok ? {} : { reason: r.reason }), coins: r.ok ? r.coins : 0, count: p.streak.count, strict: p.streak.strict, king: p.unlocked.includes("king"), freezeAt: p.streak.freezeAt });
  }
  return { log, profile: p };
}

/** 황금왕 질주 시간: 황금 티켓·콤보 질주가 rushBonusSec초 길다 */
export function kingRushDurations() {
  const g = new Game({ ...abilityOptions("king"), seed: 3 });
  const b = new Game({ ...abilityOptions("basic"), seed: 3 });
  const out: Record<string, number[]> = { king: [], basic: [] };
  g.on((e) => e.type === "rushStart" && out.king.push(e.duration));
  b.on((e) => e.type === "rushStart" && out.basic.push(e.duration));
  // 내부 질주 시작을 바로 불러 본다(황금 티켓·콤보)
  for (const x of [g, b]) {
    x.start();
    (x as unknown as { startRush: (s?: number, k?: string) => void }).startRush();
    (x as unknown as { phase: string }).phase = "playing";
    (x as unknown as { startRush: (s?: number, k?: string) => void }).startRush(1.5, "combo");
    (x as unknown as { phase: string }).phase = "playing";
    (x as unknown as { startRush: (s?: number, k?: string) => void }).startRush(7, "rainbow");
  }
  return out;
}

/** 새 특전(모르쇠·티켓 자석·숨 고르기·액막이 부적)의 효과를 실제 규칙으로 잰다 */
export function newPerks() {
  type Inner = { nunchi: number; persons: Map<number, { gaze: string; phone: boolean; nextGaze: string | null; dokkaebi: boolean }>; gaps: { slot: number; age: number; golden: boolean; rainbow: Side | null; thief: Side | null; kind: string }[]; makePerson(slot: number): { dokkaebi: boolean } };
  const make = (perks: string[], stage: StageId = "queue", seed = 3) => {
    const g = new Game({ ...abilityOptions("basic"), seed, stage });
    g.perks = perks as typeof g.perks;
    g.start();
    return { g, i: g as unknown as Inner };
  };
  /** 앞에 폰 보는 사람 틈이 생길 때까지 돌린 뒤 그 틈으로 들어간다 */
  const cut = (g: Game, i: Inner, side: Side, rainbow: Side | null = null) => {
    for (let k = 0; k < 6000; k++) {
      i.nunchi = 0;
      g.update(1 / 60);
      const t = i.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
      if (!t || k < 40) continue;
      const j = i.persons.get(t.slot - 1)!;
      j.phone = true;
      j.gaze = "phone";
      j.nextGaze = null;
      t.golden = false;
      t.thief = null;
      t.rainbow = rainbow;
      const before = g.count;
      g.tap(side);
      if (g.count > before) return;
    }
  };
  const fill = (g: Game, i: Inner) => {
    for (let k = 0; k < 60 * 30 && g.phase === "playing"; k++) {
      g.update(1 / 60);
      if (k > 5 && g.spentPerks.length && i.nunchi < 0.05) break;
    }
  };
  const dodgeRun = (perks: string[]) => {
    const { g, i } = make(perks);
    cut(g, i, "left");
    fill(g, i);
    const first = g.phase as string;
    const nunchi = i.nunchi;
    for (let k = 0; k < 60 * 60 && g.phase === "playing"; k++) g.update(1 / 60);
    return { first, nunchi, second: g.phase as string };
  };
  const magnet = (perks: string[]) => {
    const { g, i } = make(perks);
    let n = 0;
    g.on((e) => {
      if (e.type === "rainbowTicket") n++;
    });
    cut(g, i, "left", "right");
    return n;
  };
  /** Perfect로 들어간 뒤 앞에 틈이 있는 채로 바가 0.2까지 차는 데 걸린 시간 */
  const breath = (n: number) => {
    const { g, i } = make(Array(n).fill("breath"));
    cut(g, i, "left");
    cut(g, i, "left");
    i.nunchi = 0;
    let t = 0;
    for (let k = 0; k < 6000 && i.nunchi < 0.2; k++) {
      const ahead = i.gaps.some((x) => x.slot > g.playerSlot);
      const before = i.nunchi;
      g.update(1 / 60);
      if (ahead || i.nunchi > before) t += 1 / 60;
    }
    return t;
  };
  const guard = (n: number) => {
    const { i } = make(Array(n).fill("guard"), "underworld", 11);
    let c = 0;
    for (let k = 0; k < 40000; k++) if (i.makePerson(100000).dokkaebi) c++;
    return c / 40000;
  };
  const d = dodgeRun(["dodge"]);
  return {
    pools: STAGES.every((s) => !s.perks.includes("patience") && ["dodge", "magnet", "breath", "guard"].every((p) => (s.perks as string[]).includes(p))),
    dodge: { ...d, none: dodgeRun([]).first },
    magnet: { with: magnet(["magnet"]), without: magnet([]) },
    breath: [0, 1, 2].map(breath),
    guard: [0, 1, 2, 3].map(guard),
  };
}

/** 끝나는 까닭 하나를 일부러 일으킨다(피닉스의 주인 부활 확인용) */
function endBy(g: Game, reason: string) {
  for (let i = 0; i < 60 * 60 && (g.phase === "playing" || (g.phase === "rush" && g.rushKind !== "phoenix")); i++) {
    if (g.perkOffer) g.tap("left");
    if (reason !== "closed") {
      g.idleT = 0; // 기다리는 동안 마감으로 끝나지 않게
      const t = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
      const j = t && g.persons.get(t.slot - 1);
      if (reason === "nunchi") {
        g.nunchiActive = true;
        g.nunchi = 0.999;
      } else if (reason === "cutter") {
        g.persons.get(g.playerSlot + 1)!.cutter = "left";
        g.tap("left");
      } else if (t && j) {
        // 우는 귀신·슬라이딩은 지금 규칙에서 꺼져 있어 끝내는 함수를 바로 부른다
        if (reason === "ghost" || reason === "slideCaught") (g as unknown as { gameOver(r: string, by: unknown, l: string): boolean }).gameOver(reason, j, "");
        else if (reason === "caught" && !j.phone && !j.nextGaze && (j.gaze === "left" || j.gaze === "right")) g.tap(j.gaze);
        else if (i % 30 === 0 && !j.nextGaze) {
          // 원하는 틈이 아니면 제대로 새치기해 앞으로 나아간다
          g.tap(j.gaze === "left" ? "right" : "left");
        }
      }
    }
    g.update(1 / 60);
  }
}

/**
 * 피닉스의 주인: 그 까닭으로 끝날 때 되살아나 황금 질주를 하는지, 충전 전에는 그대로 끝나는지,
 * 광고로 이어한 뒤 rechargeCount명을 채우면 다시 되살아나는지
 */
export function phoenixCase(reason: string, stage: StageId = "queue", character = "phoenix") {
  const g = new Game({ ...abilityOptions(character), seed: 5, stage });
  const seen: string[] = [];
  let rushSec = 0;
  let ready = 0;
  let caughtEvents = 0;
  let riseSec = 0;
  /** 들킨 장면이 끝난 뒤 되살아나 질주가 시작될 때까지. 그사이 누른 것은 먹지 않아야 한다 */
  const rise = () => {
    const over = g.phase;
    const ok = g.phoenixRise();
    const mid = g.phase;
    const n = g.count;
    let t = 0;
    while (g.phase === "rise" && t < 5) {
      g.tap("left");
      g.update(1 / 60);
      t += 1 / 60;
    }
    return { over, ok, mid, t, moved: g.count - n };
  };
  g.on((e) => {
    if (e.type === "phoenix") seen.push(e.reason);
    if (e.type === "phoenix") riseSec = e.duration;
    if (e.type === "rushStart" && e.kind === "phoenix") rushSec = e.duration;
    if (e.type === "phoenixReady") ready++;
    if (e.type === "caught" || e.type === "nunchiOver" || e.type === "closed" || e.type === "cutterCaught") caughtEvents++;
  });
  const settle = () => {
    for (let i = 0; i < 900 && (g.phase === "rush" || g.perkOffer); i++) {
      if (g.perkOffer) g.tap("left");
      g.update(1 / 60);
    }
  };
  g.start();
  endBy(g, reason);
  const up = rise();
  const first = { up, riseSec, phase: g.phase, kind: g.rushKind, seen: [...seen], rushSec, charge: g.phoenixCharge, caughtEvents };
  settle();
  if (g.phase === "playing") endBy(g, reason);
  const second = { canRise: g.canRise, phase: g.phase, reason: g.overReason, revives: g.phoenixRevives };
  g.revive();
  g.start();
  // 그사이 제친 인원은 빼고, 다시 쓰기까지 딱 1명 남긴다
  const need = TUNING.phoenix.rechargeCount;
  g.count += need - 1 - Math.round((g.phoenixCharge ?? 0) * need);
  // 한 명만 더 제치면 다시 준비된다
  const before = g.phoenixCharge;
  (g as unknown as { startRush(): void }).startRush();
  g.tap("left");
  const charged = { before, after: g.phoenixCharge, ready };
  settle();
  endBy(g, reason);
  rise();
  return { first, second, charged, third: { phase: g.phase, revives: g.phoenixRevives } };
}

/** 광고 이어하기: 카운트다운(waitSec) 동안 모두 멈추고, 시작한 뒤 새 틈이 열리는지 */
export function reviveCase(reason: string, stage: StageId = "queue", waitSec = 3) {
  const g = new Game({ ...abilityOptions("basic"), seed: 5, stage });
  g.start();
  endBy(g, reason);
  g.oopsHoldT = 2; // 초보 도움 멈춤이 남은 채 끝난 판
  const over = g.phase;
  const ok = g.revive();
  const at = { playTime: g.playTime, count: g.count };
  let waitGaps = g.gaps.length;
  for (let t = 0; t < waitSec; t += 1 / 60) {
    g.update(1 / 60);
    waitGaps = Math.max(waitGaps, g.gaps.length);
  }
  const wait = { phase: g.phase, gaps: waitGaps, nunchi: g.nunchi, played: g.playTime - at.playTime, moved: g.count - at.count };
  g.start(0.4);
  let gapAt = -1;
  let t = 0;
  let nunchiEarly = 0;
  while (t < 2 && g.phase === "playing") {
    g.update(1 / 60);
    t += 1 / 60;
    if (gapAt < 0 && g.gaps.some((x) => x.slot > g.playerSlot)) gapAt = t;
    if (t < 0.95) nunchiEarly = Math.max(nunchiEarly, g.nunchi);
  }
  return { over, ok, wait, gapAt, nunchiEarly, phase: g.phase, again: g.revive() };
}

export const ticketRushSec = TUNING.ticketRushSec;

/** 코인 coins개를 가진 프로필로 캐릭터를 산다 */
export function buyCharacter(id: string, coins: number) {
  const p = defaultProfile();
  p.coins = coins;
  const r = applyOp(p, { t: "buy", kind: "character", item: id });
  return { ok: r.ok && p.unlocked.includes(id), coins: p.coins };
}

// ───────── 새치기 도감·코스프레 ─────────

/** 도감·의상 규칙: 만나기 전에는 못 사고, 만난 뒤 코인으로 사서 입고 벗는다 */
export function costumeFlow() {
  const p = defaultProfile();
  p.coins = 30000;
  const run = { t: "run", mode: "normal", score: 330, count: 330, rushCount: 0, playTime: 330, linesCleared: 4, perfects: 0, startStage: "queue", stageCounts: [330] } as const;
  const before = applyOp(p, { t: "buy", kind: "costume", item: "pajama" });
  // 산타(Perfect 0번)·외계인(무지개 질주 0번)·없는 손님은 도감에 싣지 않지만 판은 인정한다
  const few = defaultProfile();
  // 조건에 하나씩 모자라면 셋 다 싣지 않는다
  applyOp(few, { ...run, score: 300, count: 300, playTime: 300, linesCleared: 3, perfects: 99, rainbowRushes: 1, stageCounts: [300], guests: ["pajama", "santa", "alien"] });
  const r = applyOp(p, { ...run, guests: ["pajama", "santa", "alien", "nobody"] });
  const guests = { ...p.guests };
  const coins0 = p.coins;
  const buy = applyOp(p, { t: "buy", kind: "costume", item: "pajama" });
  const worn = p.costume;
  const spent = coins0 - p.coins;
  const again = applyOp(p, { t: "buy", kind: "costume", item: "pajama" });
  const off = applyOp(p, { t: "select", costume: "" });
  const bare = p.costume;
  const steal = applyOp(p, { t: "select", costume: "alien" });
  const on = applyOp(p, { t: "select", costume: "pajama" });
  p.coins = 100;
  p.guests.alien = 1;
  const poor = applyOp(p, { t: "buy", kind: "costume", item: "alien" });
  const dirty = normalizeProfile({ ...defaultProfile(), costumes: ["santa", "x"] as never, costume: "alien", guests: { pajama: -1, nobody: 3 } as never });
  return { before, few: few.guests, fewRuns: few.stageBest.queue, run: r.ok, guests, buy: buy.ok, worn, spent, again, off: off.ok, bare, steal, on: on.ok, poor, dirty: { costumes: dirty.costumes, costume: dirty.costume, guests: dirty.guests } };
}

/** 손님 나오기: 잠옷은 300명 뒤에, 줄 배치 난수는 그대로, 제치면 한 번만 알린다 */
export function guestSim(seed: number, met: boolean) {
  const g = new Game({ seed, guestsMet: met ? ["pajama", "santa", "alien"] : [] });
  const spawns: string[] = [];
  const found: { guest: string; first: boolean; count: number }[] = [];
  g.on((e) => {
    if (e.type === "guestSpawn") spawns.push(e.guest);
    if (e.type === "guestMet") found.push({ guest: e.guest, first: e.first, count: g.count });
  });
  g.start(0.1);
  let t = 0;
  while (g.count < 400 && g.phase !== "over" && t < 600) {
    g.update(1 / 60);
    t += 1 / 60;
    if (g.perkOffer || g.phase === "rush") {
      g.tap("left");
      continue;
    }
    const gap = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    if (!gap) continue;
    const j = g.persons.get(gap.slot - 1);
    if (j && !j.nextGaze) g.tap(j.gaze === "left" ? "right" : "left");
  }
  return { spawns, found, count: g.count, guests: g.guests, looks: [...g.persons.values()].map((x) => `${x.slot}:${x.look.hair}${x.look.topColor}`).join() };
}

/**
 * 1스테이지 되돌리기: 늘 틀린 쪽만 누르거나(wrong) 아무것도 안 누르는(idle: 첫 새치기 한 번 뒤) 사람이 언제 끝나는지.
 * rushed면 질주를 한 번 겪은 뒤, count면 이미 그만큼 제친 뒤의 모습을 본다
 */
export function rookieCase(kind: "wrong" | "idle", rookie: boolean, rushed = false, count = 0, secs = 9) {
  const g = new Game({ seed: 5, oops: 2, rookie });
  let oops = 0;
  let nunchi = 0;
  g.on((e) => {
    if (e.type === "oops") oops++;
    if (e.type === "oopsNunchi") nunchi++;
  });
  g.start(0.1);
  g.count = count;
  if (rushed) (g as unknown as { rushedOnce: boolean }).rushedOnce = true;
  for (let t = 0; t < secs && g.phase !== "over"; t += 1 / 60) {
    g.update(1 / 60);
    const gap = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    const j = gap && g.persons.get(gap.slot - 1);
    if (!j || j.phone || j.nextGaze) continue;
    if (kind === "wrong") g.tap(j.gaze === "left" ? "left" : "right");
    else if (g.count === count) g.tap(j.gaze === "left" ? "right" : "left");
  }
  return { phase: g.phase, reason: g.overReason, oops, nunchi, left: g.oopsLeft, time: g.playTime };
}
