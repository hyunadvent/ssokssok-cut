/**
 * 효과음. 오디오 파일 없이 WebAudio로 합성해서 번들 용량을 늘리지 않는다.
 * 브라우저 정책상 첫 터치 이후에만 소리가 난다(unlock).
 * 앱 전환·전화·광고 재생 중에는 suspend로 멈춘다.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let noiseBuf: AudioBuffer | null = null;

const MUTE_KEY = "ssokssok.muted";
try {
  muted = localStorage.getItem(MUTE_KEY) === "1";
} catch {
  /* noop */
}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
}

export function setAudioPaused(paused: boolean) {
  if (!ctx) return;
  if (paused) void ctx.suspend();
  else void ctx.resume();
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* noop */
  }
}

function tone(freq: number, dur: number, type: OscillatorType = "sine", vol = 0.3, at = 0, slideTo?: number) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.2, freq = 1200, at = 0) {
  if (!ctx || !master || !noiseBuf || muted) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(freq * 3, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t);
  s.stop(t + dur);
}

export const sfx = {
  /** 새치기 성공. 콤보가 이어질수록 음이 올라간다 */
  cut(streak: number) {
    const base = 420 * Math.pow(2, Math.min(streak, 12) / 12);
    tone(base, 0.09, "triangle", 0.28, 0, base * 1.9);
    noise(0.06, 0.08, 2400);
  },
  perfect(streak: number) {
    const base = 880 * Math.pow(2, Math.min(streak, 12) / 24);
    tone(base, 0.12, "sine", 0.22, 0.02);
    tone(base * 1.5, 0.18, "sine", 0.18, 0.07);
  },
  combo() {
    [660, 880, 1320].forEach((f, i) => tone(f, 0.12, "square", 0.08, i * 0.05));
  },
  ignored() {
    tone(160, 0.06, "sine", 0.15);
  },
  caught() {
    tone(520, 0.12, "square", 0.16, 0, 380);
    tone(380, 0.28, "square", 0.16, 0.13, 180);
    noise(0.35, 0.12, 500, 0.05);
  },
  heartbeat(intensity: number) {
    tone(70, 0.12, "sine", 0.25 + intensity * 0.25, 0, 50);
    tone(70, 0.1, "sine", 0.18 + intensity * 0.2, 0.16, 50);
  },
  rushStart() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, "triangle", 0.2, i * 0.06));
  },
  blast(i: number) {
    noise(0.12, 0.18, 800 + (i % 5) * 200);
    tone(300 + (i % 8) * 40, 0.08, "triangle", 0.12, 0, 900);
  },
  arrival() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.14, "triangle", 0.22, i * 0.11));
  },
  click() {
    tone(700, 0.04, "sine", 0.12);
  },
  /** 카운트다운: 3·2·1은 짧은 삑, 시작은 높은 음 */
  countdown(n: number) {
    if (n > 0) tone(660, 0.12, "square", 0.12);
    else tone(1320, 0.3, "square", 0.14);
  },
};
