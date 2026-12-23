/**
 * 그래픽 설정(그림자·빛 번짐·화면 움직임). 기본은 그림자·빛 번짐 켬, 부드러운 화면. 기기에 저장하고, 바뀌면 World에 알린다.
 * 처음 화면의 그래픽 설정 시트(Ui)가 바꾸고, World가 구독해 렌더러에 반영한다.
 */
/** 화면 움직임: 부드러운 화면·기본 화면·절전 */
export type Motion = "smooth" | "normal" | "saver";
/** 게임 중 초당 최대로 그리는 횟수(화면에는 숫자를 보여 주지 않는다). 폰 화면이 더 느리면 그 속도까지만 그린다 */
export const MOTION_FPS: Record<Motion, number> = { smooth: 90, normal: 60, saver: 30 };

/** 줄에서 틈을 기다리는 동안(플레이어·카메라가 멈춰 있을 때)과 처음·결과 화면처럼 움직임이 적은 화면에서 초당 최대로 그리는 횟수 */
export const WAIT_FPS = 60;

export interface GraphicsSettings {
  shadow: boolean;
  bloom: boolean;
  /** 절전은 해상도도 1배로 낮춘다 */
  motion: Motion;
}

const KEY = "ssk-gfx";
let cur: GraphicsSettings = { shadow: true, bloom: true, motion: "smooth" };
try {
  const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (raw) {
    const v = JSON.parse(raw) as Partial<GraphicsSettings> & { saver?: boolean };
    // saver: 예전 "절전 모드" 스위치로 켜 둔 값
    const motion: Motion = v.motion && v.motion in MOTION_FPS ? v.motion : v.saver === true ? "saver" : "smooth";
    cur = { shadow: v.shadow !== false, bloom: v.bloom !== false, motion };
  }
} catch {
  /* 저장소를 못 쓰면 기본값 */
}

const subs = new Set<(s: GraphicsSettings) => void>();

export function graphics(): GraphicsSettings {
  return cur;
}

export function setGraphics(patch: Partial<GraphicsSettings>) {
  cur = { ...cur, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cur));
  } catch {
    /* noop */
  }
  for (const f of subs) f(cur);
}

export function onGraphics(f: (s: GraphicsSettings) => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}
