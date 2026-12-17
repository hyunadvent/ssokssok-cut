import { TUNING } from "../config/tuning";

/**
 * 재방문 장치: 출석 불꽃과 오늘의 목표. 클라이언트와 서버(model.ts의 applyOp)가 같이 쓴다. DOM·SDK를 가져오지 않는다.
 * 날짜는 한국 날짜(YYYY-MM-DD). 서버는 자기 시각으로 정한 날짜만 받는다.
 */

export type GoalId = "runs" | "cuts" | "perfects" | "rush" | "best" | "rainbow" | "lines";

/** 쉬움·보통·어려움 목표 후보. 그날 날짜로 단계마다 하나씩 뽑는다 */
export const GOAL_TIERS: readonly (readonly GoalId[])[] = [
  ["runs", "cuts"],
  ["perfects", "rush"],
  ["best", "rainbow", "lines"],
];

/** 모든 목표를 마쳤을 때 받는 보너스의 claimed 번호 */
export const ALL_CLEAR = 3;

/** 그날의 목표 진행(판 결과를 서버가 인정한 것만 센다) */
export interface GoalDay {
  date: string;
  /** '한 판에 N명' 목표 기준(그날 첫 판 때 최고 기록으로 정한다) */
  bestTarget: number;
  runs: number;
  cuts: number;
  perfects: number;
  rush: number;
  rainbow: number;
  maxCount: number;
  maxLines: number;
  /** 보상을 받은 목표 번호(0~2), 셋 다 하면 받는 보너스는 ALL_CLEAR */
  claimed: number[];
}

/** 출석 불꽃 */
export interface Streak {
  /** 마지막으로 출석한 날 */
  last: string;
  /** 불꽃 숫자(쉬어 가기권으로 하루 빠져도 이어진다) */
  count: number;
  /** 하루도 빠지지 않은 연속 출석 일수(황금왕 해금 기준) */
  strict: number;
  /** 쉬어 가기권을 마지막으로 쓴 날 */
  freezeAt: string;
  /** 모두 출석한 날 수 */
  total: number;
}

export const emptyGoals = (): GoalDay => ({ date: "", bestTarget: 0, runs: 0, cuts: 0, perfects: 0, rush: 0, rainbow: 0, maxCount: 0, maxLines: 0, claimed: [] });
export const emptyStreak = (): Streak => ({ last: "", count: 0, strict: 0, freezeAt: "", total: 0 });

export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** a에서 b까지 며칠(b가 다음 날이면 1) */
export function dayDiff(a: string, b: string): number {
  const t = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}

/** 한국 날짜 */
export function kstDay(ms: number) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 그날의 목표 3개(모든 사람이 같다) */
export function goalsFor(date: string): GoalId[] {
  return GOAL_TIERS.map((tier, i) => tier[hash(`ssokssok-goal-${date}-${i}`) % tier.length]);
}

/** '한 판에 N명' 기준: 최고 기록 × bestRatio를 10명 단위로 내리고 bestMin~bestMax로 자른다 */
export function bestTargetFor(bestCount: number) {
  const g = TUNING.retention.goalTargets;
  const v = Math.floor((bestCount * g.bestRatio) / 10) * 10;
  return Math.max(g.bestMin, Math.min(g.bestMax, v));
}

export function goalTarget(id: GoalId, g: GoalDay): number {
  if (id === "best") return g.bestTarget || bestTargetFor(0);
  return Math.max(1, Math.round(TUNING.retention.goalTargets[id]));
}

export function goalProgress(id: GoalId, g: GoalDay): number {
  switch (id) {
    case "best":
      return g.maxCount;
    case "lines":
      return g.maxLines;
    default:
      return g[id];
  }
}

export function goalDone(id: GoalId, g: GoalDay) {
  return goalProgress(id, g) >= goalTarget(id, g);
}

export function goalText(id: GoalId, target: number): string {
  switch (id) {
    case "runs":
      return `${target}판 하기`;
    case "cuts":
      return `오늘 ${target}명 제치기`;
    case "perfects":
      return `Perfect ${target}번`;
    case "rush":
      return `질주로 ${target}명 제치기`;
    case "best":
      return `한 판에 ${target}명 새치기`;
    case "rainbow":
      return `무지개 질주 ${target}번`;
    case "lines":
      return `한 판에 줄 ${target}개 지나기`;
  }
}

/** 목표 번호(0~2)의 보상, ALL_CLEAR면 보너스 */
export function goalCoins(idx: number) {
  const r = TUNING.retention;
  return Math.max(0, Math.round(idx === ALL_CLEAR ? r.allClearCoins : (r.goalCoins[idx] ?? 0)));
}

/** 출석 n일째(불꽃 숫자) 보상: 목록 길이만큼 돌고 다시 처음부터 */
export function streakCoins(count: number) {
  const list = TUNING.retention.streakCoins;
  if (count <= 0 || !list.length) return 0;
  return Math.max(0, Math.round(list[(count - 1) % list.length]));
}

/** 쉬어 가기권을 그날 쓸 수 있는지 */
export function freezeReady(s: Streak, day: string) {
  return !s.freezeAt || dayDiff(s.freezeAt, day) >= TUNING.retention.freezeEveryDays;
}

/** 서버가 인정한 판 하나를 그날 목표 진행에 더한다. 날짜가 바뀌었으면 새로 시작(지난 날짜 판이 늦게 오면 무시) */
export function recordGoalRun(
  g: GoalDay,
  day: string,
  bestCount: number,
  r: { count: number; perfects: number; rushCount: number; rainbowRushes?: number; linesCleared: number },
): GoalDay {
  if (g.date !== day) {
    if (g.date > day) return g;
    g = { ...emptyGoals(), date: day, bestTarget: bestTargetFor(bestCount) };
  }
  g.runs += 1;
  g.cuts += r.count;
  g.perfects += r.perfects;
  g.rush += r.rushCount;
  g.rainbow += r.rainbowRushes ?? 0;
  g.maxCount = Math.max(g.maxCount, r.count);
  g.maxLines = Math.max(g.maxLines, r.linesCleared);
  return g;
}

/** 저장된 값을 믿을 수 있는 모양으로 */
export function normalizeGoals(raw: unknown): GoalDay {
  const g = emptyGoals();
  if (!raw || typeof raw !== "object") return g;
  const s = raw as Record<string, unknown>;
  if (!isDay(s.date)) return g;
  g.date = s.date;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  g.bestTarget = n(s.bestTarget);
  g.runs = n(s.runs);
  g.cuts = n(s.cuts);
  g.perfects = n(s.perfects);
  g.rush = n(s.rush);
  g.rainbow = n(s.rainbow);
  g.maxCount = n(s.maxCount);
  g.maxLines = n(s.maxLines);
  g.claimed = Array.isArray(s.claimed) ? [...new Set(s.claimed.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= ALL_CLEAR))] : [];
  return g;
}

export function normalizeStreak(raw: unknown): Streak {
  const st = emptyStreak();
  if (!raw || typeof raw !== "object") return st;
  const s = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  if (isDay(s.last)) st.last = s.last;
  if (isDay(s.freezeAt)) st.freezeAt = s.freezeAt;
  st.count = st.last ? n(s.count) : 0;
  st.strict = st.last ? Math.min(n(s.strict), st.count) : 0;
  st.total = n(s.total);
  return st;
}
