import raw from "./tuning.json";

export type Tuning = typeof raw;
export const TUNING: Tuning = raw;

type DiffKey = keyof Tuning["difficulty"];

/** 누적 새치기 인원(count)에 맞는 난이도 값. 키 포인트 사이는 선형 보간. */
export function diff(key: DiffKey, count: number): number {
  const keys = TUNING.difficultyKeys;
  const vals = TUNING.difficulty[key];
  if (count <= keys[0]) return vals[0];
  for (let i = 1; i < keys.length; i++) {
    if (count <= keys[i]) {
      const t = (count - keys[i - 1]) / (keys[i] - keys[i - 1]);
      return vals[i - 1] + (vals[i] - vals[i - 1]) * t;
    }
  }
  return vals[vals.length - 1];
}

/** 구간 값(보간하지 않음). 황금 티켓처럼 "없음 → 40명당 1회"로 끊기는 값에 쓴다. */
export function diffStep(key: DiffKey, count: number): number {
  const keys = TUNING.difficultyKeys;
  const vals = TUNING.difficulty[key];
  let v = vals[0];
  for (let i = 0; i < keys.length; i++) if (count >= keys[i]) v = vals[i];
  return v;
}

/** 틈이 열려 있는 전체 시간(열리는 연출 포함). 누적 인원 구간별 값. */
export function gapLifeSec(count: number): number {
  const keys = TUNING.gapLifeKeys;
  let v = TUNING.gapLifeSec[0];
  for (let i = 0; i < keys.length; i++) if (count >= keys[i]) v = TUNING.gapLifeSec[i];
  return v;
}

/** 눈치 바가 가득 차는 시간(초): 누적 인원 구간별 값(nunchiKeys·nunchiSec, 보간 없음). slowFactor는 고양이 옷 등 */
export function nunchiFillSec(count: number, slowFactor = 1): number {
  const keys = TUNING.nunchiKeys;
  let v = TUNING.nunchiSec[0];
  for (let i = 0; i < keys.length; i++) if (count >= keys[i]) v = TUNING.nunchiSec[i];
  return v * slowFactor;
}

export function comboMultiplier(streak: number): number {
  for (const step of TUNING.comboSteps) if (streak >= step.streak) return step.mult;
  return 1;
}

/** 스테이지 규칙(tuning.json의 stages). 모르는 id는 queue 값 */
export type StageRules = Tuning["stages"]["queue"];
export function stageRules(id: string): StageRules {
  const all = TUNING.stages as Record<string, StageRules>;
  return all[id] ?? all.queue;
}

/** 스테이지 안 인원(stageCount)을 1스테이지 난이도 표의 인원으로 바꾼다 */
export function stageDiffCount(rules: StageRules, stageCount: number): number {
  return stageCount < rules.diffFrom ? 0 : rules.diffStart + stageCount - rules.diffFrom;
}

/** 스테이지 전용 난이도표에서 읽을 수 있는 값 */
export type StageDiffKey = "nunchiSec" | "gapLifeSec" | "maxGaps" | "gazeChangeMinSec" | "gazeChangeMaxSec" | "phoneRatio" | "perfectSec";
type StageDiffTable = { tutorial: Record<StageDiffKey, number>; keys: number[] } & Record<StageDiffKey, number[]>;
/** 눈치 바·틈 수명은 1스테이지처럼 구간별로 끊어 쓰고, 나머지는 선형 보간 */
const STEP_KEYS: ReadonlySet<StageDiffKey> = new Set(["nunchiSec", "gapLifeSec"]);

/** 스테이지 전용 난이도 값(tuning.json stageDifficulty). 그 스테이지에 표가 없으면 null(1스테이지 표를 쓴다) */
export function stageDiff(stageId: string, key: StageDiffKey, stageCount: number, tutorial: boolean): number | null {
  const tb = (TUNING.stageDifficulty as Record<string, StageDiffTable | undefined>)[stageId];
  if (!tb) return null;
  if (tutorial) return tb.tutorial[key];
  const keys = tb.keys;
  const vals = tb[key];
  if (stageCount <= keys[0]) return vals[0];
  if (STEP_KEYS.has(key)) {
    let v = vals[0];
    for (let i = 0; i < keys.length; i++) if (stageCount >= keys[i]) v = vals[i];
    return v;
  }
  for (let i = 1; i < keys.length; i++) {
    if (stageCount <= keys[i]) {
      const t = (stageCount - keys[i - 1]) / (keys[i] - keys[i - 1]);
      return vals[i - 1] + (vals[i] - vals[i - 1]) * t;
    }
  }
  return vals[vals.length - 1];
}

/** 우는 귀신 확률(stageCount 기준, ghostKeys 사이 선형 보간) */
export function ghostChanceAt(rules: StageRules, stageCount: number): number {
  const [a, b] = rules.ghostChance;
  const [k0, k1] = rules.ghostKeys;
  if (stageCount <= k0) return a;
  if (stageCount >= k1) return b;
  return a + ((b - a) * (stageCount - k0)) / (k1 - k0);
}
