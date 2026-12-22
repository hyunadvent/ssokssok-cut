/**
 * 그래픽 설정(그림자·빛 번짐·절전 모드). 기본은 그림자·빛 번짐 켬, 절전 모드 끔. 기기에 저장하고, 바뀌면 World에 알린다.
 * 처음 화면의 그래픽 설정 시트(Ui)가 바꾸고, World가 구독해 렌더러에 반영한다.
 */
export interface GraphicsSettings {
  shadow: boolean;
  bloom: boolean;
  /** 절전 모드: 초당 30장, 해상도 1배로 그려 발열과 배터리 사용을 줄인다 */
  saver: boolean;
}

const KEY = "ssk-gfx";
let cur: GraphicsSettings = { shadow: true, bloom: true, saver: false };
try {
  const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (raw) {
    const v = JSON.parse(raw) as Partial<GraphicsSettings>;
    cur = { shadow: v.shadow !== false, bloom: v.bloom !== false, saver: v.saver === true };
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
