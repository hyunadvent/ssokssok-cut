/**
 * 개발 빌드 전용 성능 계측(window.__perf).
 * - 프레임 간격 링버퍼 → p50/p95/p99/max, 33ms·50ms 초과 개수
 * - longtask(50ms 넘는 메인 스레드 작업)
 * - renderer.info(programs·geometries·textures·calls)
 * __perf.reset() 뒤 플레이하고 __perf.stats()로 본다. __perf.overlay(true)면 화면 구석에 표시.
 */
import type * as THREE from "three";

const N = 1 << 16;
const buf = new Float32Array(N);
let n = 0;
let head = 0;
let longtasks: number[] = [];
let renderer: THREE.WebGLRenderer | null = null;
let overlayEl: HTMLDivElement | null = null;
let overlayT = 0;
let calls = 0;
let callsMax = 0;
/** 33ms 넘은 프레임이 났을 때의 상황(무엇을 하다 끊겼는지) */
let spikes: { ms: number; at: number; what: string }[] = [];
let label: () => string = () => "";
let SPIKE_MS = 33;

try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longtasks.push(Math.round(e.duration));
  }).observe({ type: "longtask", buffered: false });
} catch {
  /* longtask 미지원 */
}

function pct(sorted: Float32Array, p: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

export const perf = {
  attach(r: THREE.WebGLRenderer, describe?: () => string) {
    renderer = r;
    if (describe) label = describe;
  },
  /** 프레임 간격(ms)과 이번 프레임 draw call 수를 기록 */
  frame(ms: number, drawCalls: number) {
    buf[head] = ms;
    head = (head + 1) % N;
    n = Math.min(N, n + 1);
    calls = drawCalls;
    if (drawCalls > callsMax) callsMax = drawCalls;
    if (ms > SPIKE_MS && spikes.length < 50) spikes.push({ ms: Math.round(ms), at: Math.round(performance.now()), what: label() });
    if (overlayEl && (overlayT += ms) > 500) {
      overlayT = 0;
      const s = perf.stats();
      overlayEl.textContent = `p99 ${s.p99} max ${s.max} >33:${s.over33} LT:${s.longtasks.length} calls ${s.calls} prg ${s.programs} geo ${s.geometries} tex ${s.textures}`;
    }
  },
  spikeMs(ms: number) {
    SPIKE_MS = ms;
  },
  reset() {
    n = 0;
    head = 0;
    longtasks = [];
    callsMax = 0;
    spikes = [];
  },
  stats() {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = buf[(head - n + i + N) % N];
    let o33 = 0;
    let o50 = 0;
    for (const v of a) {
      if (v > 33) o33++;
      if (v > 50) o50++;
    }
    const s = a.slice().sort();
    const r = (v: number) => Math.round(v * 10) / 10;
    const info = renderer?.info;
    return {
      frames: n,
      p50: r(pct(s, 0.5)),
      p95: r(pct(s, 0.95)),
      p99: r(pct(s, 0.99)),
      max: r(s.length ? s[s.length - 1] : 0),
      over33: o33,
      over50: o50,
      longtasks: longtasks.slice(),
      spikes: spikes.slice(),
      calls,
      callsMax,
      programs: info?.programs?.length ?? 0,
      geometries: info?.memory.geometries ?? 0,
      textures: info?.memory.textures ?? 0,
    };
  },
  stress: (sec?: number, themeEverySec?: number, rushEverySec?: number) => stress(() => (window as any).__dbg.game, sec, themeEverySec, rushEverySec),
  overlay(on: boolean) {
    if (on && !overlayEl) {
      overlayEl = document.createElement("div");
      overlayEl.style.cssText =
        "position:fixed;left:4px;bottom:4px;z-index:9999;padding:4px 6px;font:12px/1.3 monospace;color:#0f0;background:rgba(0,0,0,.7);pointer-events:none;max-width:96vw";
      document.body.append(overlayEl);
    } else if (!on && overlayEl) {
      overlayEl.remove();
      overlayEl = null;
    }
  },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 자동 스트레스 플레이(개발 전용). 정답 쪽으로 새치기하고, 테마 전환을 빠르게 반복하고, 황금 티켓 질주를 넣는다.
 * 사용: await __perf.stress(180)  → 끝나면 stats()를 돌려준다
 */
export async function stress(getGame: () => any, sec = 180, themeEverySec = 6, rushEverySec = 25) {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const click = (q: string) => (document.querySelector(q) as HTMLElement | null)?.click();
  const t0 = performance.now();
  let lastTheme = t0;
  let lastRush = t0;
  let flip = false;
  let restarts = 0;
  perf.reset();
  while (performance.now() - t0 < sec * 1000) {
    const g = getGame();
    if (g.phase === "over") {
      restarts++;
      for (const q of ["[data-g]", "[data-retry]", "[data-start]", "[data-ok]"]) {
        click(q);
        await sleep(300);
      }
      await sleep(3500);
      continue;
    }
    g.nunchi = 0;
    const now = performance.now();
    if (now - lastTheme > themeEverySec * 1000) {
      lastTheme = now;
      g.lineCount = Math.max(g.lineCount, 99); // 다음 새치기에서 도착
    }
    if (now - lastRush > rushEverySec * 1000) {
      lastRush = now;
      g.ticketNext = g.sinceTicket; // 다음 틈을 황금 티켓으로
    }
    if (g.phase === "rush") {
      flip = !flip;
      g.tap(flip ? "left" : "right");
      await sleep(90);
      continue;
    }
    if (g.phase === "playing") {
      const t = g.gaps.filter((x: any) => x.slot > g.playerSlot).sort((a: any, b: any) => a.slot - b.slot)[0];
      const j = t && g.persons.get(t.slot - 1);
      if (t && j && !j.nextGaze && g.moveT <= 0) {
        if (j.gaze === "left" || j.gaze === "right") g.tap(j.gaze === "left" ? "right" : "left");
        else if (j.gaze === "phone") g.tap("left");
      }
    }
    await sleep(120);
  }
  return { ...perf.stats(), restarts };
}
