import raw from "./tuning.json";

export type Tuning = typeof raw;
/**
 * 지금 쓰는 튜닝 값. 번들의 tuning.json이 기본값이고, 서버가 내려준 덮어쓰기(원격 설정)를 applyTuning으로 제자리에 합친다.
 * 객체를 바꿔 끼우지 않고 안쪽 값만 고치므로 TUNING.stages.queue 같은 참조는 계속 유효하다.
 * 값을 모듈 로드 때 미리 계산해 두지 말고 쓸 때마다 TUNING에서 읽는다.
 */
export const TUNING: Tuning = structuredClone(raw);
const BASE: Tuning = structuredClone(raw);

/** 원격 설정 덮어쓰기(tuning.json과 같은 모양의 일부). 키 이름이 $로 시작하는 설명 항목은 덮어쓸 수 없다 */
export type TuningOverrides = Record<string, unknown>;

let activeVersion = 0;
/** 지금 적용한 원격 설정 버전(0 = 번들 기본값) */
export function tuningVersion() {
  return activeVersion;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** dst를 src와 같게 만든다(객체는 제자리, 배열·값은 복사) */
function assignDeep(dst: Record<string, unknown>, src: Record<string, unknown>) {
  for (const k of Object.keys(src)) {
    const sv = src[k];
    const dv = dst[k];
    if (isObj(sv) && isObj(dv)) assignDeep(dv, sv);
    else dst[k] = structuredClone(sv);
  }
}

/** 덮어쓰기 한 단계 검사: 기본값에 있는 키만, 같은 종류의 값만 */
function checkShape(base: unknown, v: unknown, path: string, errs: string[]) {
  if (typeof base === "number") {
    if (typeof v !== "number" || !Number.isFinite(v)) errs.push(`${path}: 숫자여야 해요`);
  } else if (typeof base === "boolean" || typeof base === "string") {
    if (typeof v !== typeof base) errs.push(`${path}: ${typeof base === "boolean" ? "true/false" : "문자열"}여야 해요`);
  } else if (Array.isArray(base)) {
    if (!Array.isArray(v) || v.length === 0) errs.push(`${path}: 비어 있지 않은 목록이어야 해요`);
    else if (base.length) v.forEach((x, i) => checkShape(base[0], x, `${path}[${i}]`, errs));
  } else if (isObj(base)) {
    if (!isObj(v)) {
      errs.push(`${path}: 객체여야 해요`);
      return;
    }
    for (const k of Object.keys(v)) {
      if (k.startsWith("$")) errs.push(`${path}.${k}: 설명 항목은 바꿀 수 없어요`);
      else if (!(k in base)) errs.push(`${path ? path + "." : ""}${k}: 없는 항목이에요`);
      else checkShape(base[k], v[k], `${path ? path + "." : ""}${k}`, errs);
    }
  }
}

/** 합친 결과에서 서로 길이가 맞아야 하는 표 검사 */
function checkTables(t: Tuning, errs: string[]) {
  const same = (keysName: string, keys: unknown[], name: string, vals: unknown[]) => {
    if (vals.length !== keys.length) errs.push(`${name}: ${keysName}와 길이가 같아야 해요(${keys.length}개)`);
  };
  const asc = (name: string, keys: number[]) => {
    for (let i = 1; i < keys.length; i++) if (!(keys[i] > keys[i - 1])) errs.push(`${name}: 점점 커져야 해요`);
  };
  asc("difficultyKeys", t.difficultyKeys);
  for (const [k, vals] of Object.entries(t.difficulty)) same("difficultyKeys", t.difficultyKeys, `difficulty.${k}`, vals);
  asc("nunchiKeys", t.nunchiKeys);
  same("nunchiKeys", t.nunchiKeys, "nunchiSec", t.nunchiSec);
  asc("gapLifeKeys", t.gapLifeKeys);
  same("gapLifeKeys", t.gapLifeKeys, "gapLifeSec", t.gapLifeSec);
  for (const [id, tb] of Object.entries(t.stageDifficulty as Record<string, Record<string, unknown>>)) {
    const keys = tb.keys as number[];
    asc(`stageDifficulty.${id}.keys`, keys);
    for (const [k, vals] of Object.entries(tb)) if (k !== "keys" && Array.isArray(vals)) same("keys", keys, `stageDifficulty.${id}.${k}`, vals);
  }
}

/** 덮어쓰기를 기본값에 합쳐 본 결과. 문제가 있으면 errors에 사유(한국어) */
export function mergeTuning(o: TuningOverrides): { tuning: Tuning; errors: string[] } {
  const errors: string[] = [];
  if (!isObj(o)) return { tuning: structuredClone(BASE), errors: ["덮어쓰기는 객체여야 해요"] };
  checkShape(BASE, o, "", errors);
  const tuning = structuredClone(BASE);
  if (!errors.length) {
    assignDeep(tuning as unknown as Record<string, unknown>, o);
    checkTables(tuning, errors);
  }
  return { tuning, errors };
}

/**
 * 원격 설정을 적용한다(버전 0이나 빈 객체면 번들 기본값으로 되돌린다). 검사에 걸리면 기본값으로 두고 false.
 * 판 도중에 부르지 않는다(클라이언트는 새 판을 시작할 때, 서버는 작업을 검증하기 직전에 부른다).
 */
export function applyTuning(version: number, o: TuningOverrides | null | undefined): boolean {
  const { tuning, errors } = mergeTuning(o ?? {});
  const ok = errors.length === 0;
  assignDeep(TUNING as unknown as Record<string, unknown>, ok ? (tuning as unknown as Record<string, unknown>) : (BASE as unknown as Record<string, unknown>));
  activeVersion = ok ? version : 0;
  return ok;
}

/** 번들 기본값(백오피스에서 비교용) */
export function baseTuning(): Tuning {
  return structuredClone(BASE);
}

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

/** 지금 보여 줄 이벤트 배너(원격 설정 event). 제목이 비었거나 until이 지났으면 null. until을 읽지 못하면 끝 없음으로 본다 */
export function activeEvent(now = Date.now()): { title: string; sub: string } | null {
  const e = TUNING.event;
  const title = e.title.trim();
  if (!title) return null;
  const until = e.until.trim() ? Date.parse(e.until) : NaN;
  if (Number.isFinite(until) && now > until) return null;
  return { title, sub: e.sub.trim() };
}
