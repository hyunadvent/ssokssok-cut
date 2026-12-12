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

/** 눈치 바가 가득 차는 시간(초): 일정 인원마다 계단식으로 줄고 하한에서 멈춘다. slowFactor는 고양이 옷 등 */
export function nunchiFillSec(count: number, slowFactor = 1): number {
  const steps = Math.floor(Math.max(0, count) / TUNING.nunchiStepCount);
  // 0.2 같은 소수 누적 오차를 없애려고 소수 둘째 자리에서 맞춘다
  const sec = Math.round((TUNING.nunchiStartSec - steps * TUNING.nunchiStepSec) * 100) / 100;
  return Math.max(TUNING.nunchiFillFloorSec, sec) * slowFactor;
}

export function comboMultiplier(streak: number): number {
  for (const step of TUNING.comboSteps) if (streak >= step.streak) return step.mult;
  return 1;
}
