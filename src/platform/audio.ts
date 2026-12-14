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
    if (wantTitle) bgm.playTitle(); // 처음 화면에서 첫 터치로 오디오가 열렸다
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
  /** 새치기 성공 '쏙': 휙 스치는 소리 + 위로 튀는 뽁. 콤보가 이어질수록 음이 올라간다 */
  cut(streak: number) {
    const base = 360 * Math.pow(2, Math.min(streak, 12) / 12);
    noise(0.09, 0.14, 900); // 휙
    tone(base, 0.11, "sine", 0.34, 0.03, base * 3.2); // 쏙
    tone(base * 2, 0.07, "triangle", 0.12, 0.05, base * 4); // 반짝
    tone(base * 3.2, 0.12, "sine", 0.08, 0.12); // 여운
  },
  perfect(streak: number) {
    const base = 880 * Math.pow(2, Math.min(streak, 12) / 24);
    tone(base, 0.12, "sine", 0.22, 0.02);
    tone(base * 1.5, 0.18, "sine", 0.18, 0.07);
  },
  /** 애교부리기: '뿌잉' 하고 올라가는 소리 + 반짝 뿅뿅 */
  aegyo() {
    tone(520, 0.22, "sine", 0.28, 0, 980); // 뿌~
    tone(980, 0.16, "sine", 0.22, 0.2, 760); // 잉
    [1319, 1568, 2093].forEach((f, i) => tone(f, 0.08, "triangle", 0.1, 0.36 + i * 0.07, f * 1.2)); // 뿅뿅뿅
    tone(2637, 0.3, "sine", 0.05, 0.58); // 여운
  },
  combo() {
    [660, 880, 1320].forEach((f, i) => tone(f, 0.12, "square", 0.08, i * 0.05));
  },
  /** 간발: 휙 스쳐 지나가는 바람 소리 + 위로 미끄러지는 음 */
  nearMiss() {
    noise(0.16, 0.14, 3200);
    tone(500, 0.16, "sine", 0.2, 0.02, 1500);
  },
  /** 큰 축하(연속 Perfect 마일스톤·신기록·칭호 달성) */
  milestone() {
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, i === 3 ? 0.36 : 0.12, "triangle", 0.2, i * 0.07));
    noise(0.3, 0.06, 6000, 0.21);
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

// ───────────────────────── 배경 음악 ─────────────────────────
// 파일 없이 WebAudio로 미리 예약해 재생한다(lookahead 스케줄러).
// - main: 살금살금 걷는 스타카토 베이스 + 통통 튀는 멜로디(16마디, C장조)
// - rush: 황금 티켓 질주 전용. 빠른 아르페지오와 킥으로 밀어붙인다(8마디)
// - 게임 오버: 반음씩 내려가는 '와와와와~' 짧은 징글

type Note = [step: number, midi: number, len?: number];
interface Song {
  bpm: number;
  chords: number[][][]; // 마디별 코드(8스텝에서 바뀌면 두 개)
  melody: Note[][];
  bass: [step: number, interval: number][];
  lead: OscillatorType;
  leadVol: number;
  rush: boolean;
}

const C = [48, 52, 55], Am = [45, 48, 52], F = [41, 45, 48], G = [43, 47, 50], Dm = [38, 41, 45], Em = [40, 43, 47];
const BAR1: Note[] = [[0, 76], [2, 79], [6, 76], [8, 72], [10, 74], [12, 76]];

const MAIN: Song = {
  bpm: 124,
  lead: "triangle",
  leadVol: 0.2,
  rush: false,
  chords: [[C], [Am], [F], [G], [C], [Am], [Dm, G], [C], [F], [G], [Em], [Am], [Dm], [G], [C, Am], [G]],
  melody: [
    BAR1,
    [[0, 81], [2, 79], [4, 76], [8, 72], [10, 74], [12, 76, 4]],
    [[0, 77], [2, 76], [4, 74], [6, 72], [8, 69], [10, 72], [12, 77], [14, 76]],
    [[0, 74, 4], [6, 71], [8, 74], [10, 79, 4], [14, 77]],
    BAR1,
    [[0, 81], [2, 79], [4, 76], [6, 79], [8, 84, 4], [12, 83], [14, 81]],
    [[0, 77], [2, 81], [4, 77], [6, 74], [8, 79], [10, 77], [12, 74], [14, 71]],
    [[0, 72, 6], [8, 79], [10, 76], [12, 72, 4]],
    [[0, 81], [4, 81], [6, 79], [8, 77], [10, 76], [12, 77, 4]],
    [[0, 79], [4, 79], [6, 77], [8, 76], [10, 74], [12, 71, 4]],
    [[0, 76], [2, 79], [4, 83], [6, 79], [8, 76], [10, 79], [12, 83, 4]],
    [[0, 84, 4], [4, 83], [6, 81], [8, 79], [10, 76], [12, 81, 4]],
    [[0, 77], [2, 74], [4, 77], [6, 81], [8, 86, 4], [12, 84], [14, 81]],
    [[0, 83, 4], [4, 79], [6, 74], [8, 79], [10, 83], [12, 86, 4]],
    [[0, 84], [2, 79], [4, 76], [6, 79], [8, 81], [10, 76], [12, 72], [14, 76]],
    [[0, 74], [2, 77], [4, 79], [6, 83], [8, 79, 4], [12, 74], [14, 71]],
  ],
  // 근음-5도를 오가며 발끝으로 걷는 느낌
  bass: [[0, 0], [3, 7], [6, 12], [8, 0], [11, 7], [14, 12]],
};

const RUSH: Song = {
  bpm: 160,
  lead: "square",
  leadVol: 0.085,
  rush: true,
  chords: [[C], [F], [G], [C], [Am], [F], [G], [G]],
  melody: [
    [[0, 72], [2, 76], [4, 79], [6, 84], [8, 79], [10, 76], [12, 79], [14, 84]],
    [[0, 81], [2, 77], [4, 72], [6, 77], [8, 81], [10, 84], [12, 81], [14, 77]],
    [[0, 79], [2, 83], [4, 86], [6, 83], [8, 79], [10, 74], [12, 79], [14, 83]],
    [[0, 84, 4], [4, 79], [6, 84], [8, 88, 4], [12, 86], [14, 84]],
    [[0, 81], [2, 84], [4, 88], [6, 84], [8, 81], [10, 76], [12, 81], [14, 84]],
    [[0, 77], [2, 81], [4, 84], [6, 89], [8, 88], [10, 84], [12, 81], [14, 77]],
    [[0, 79], [2, 83], [4, 86], [6, 91], [8, 89], [10, 86], [12, 83], [14, 79]],
    [[0, 86], [2, 86], [4, 86], [6, 86], [8, 91, 4], [12, 89], [14, 88]],
  ],
  // 8분음표로 옥타브를 오가며 쿵짝쿵짝
  bass: [[0, 0], [2, 12], [4, 0], [6, 12], [8, 0], [10, 12], [12, 0], [14, 12]],
};

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let bgmGain: GainNode | null = null;
let bgmTimer: number | null = null;
let bgmFading: number | null = null; // 페이드아웃 중인 스케줄러
let bgmStep = 0;
let bgmNext = 0;
let song: Song = MAIN;
let mainStep = 0; // 질주가 끝나면 원래 곡의 이 마디로 돌아간다
let bgmTempo = 1; // 진행할수록 조금씩 빨라진다(1 → 1.12)
let bgmDuck = 1;
const BGM_VOL = 0.5;

function voice(dest: AudioNode, freq: number, t: number, dur: number, type: OscillatorType, vol: number, attack = 0.006) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hat(dest: AudioNode, t: number, vol: number, dur = 0.035) {
  const s = ctx!.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx!.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 7000;
  const g = ctx!.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 0.4);
  s.stop(t + dur + 0.01);
}

function kick(dest: AudioNode, t: number, vol = 0.4) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.16);
}

function stepSec(s: Song = song) {
  return 60 / (s.bpm * (s.rush ? 1 : bgmTempo)) / 4;
}

function scheduleStep(s: Song, t: number, i: number) {
  const dest = bgmGain!;
  const bars = s.melody.length;
  const bar = Math.floor(i / 16) % bars;
  const st = i % 16;
  const sp = stepSec(s);
  const chords = s.chords[bar];
  const chord = chords[st < 8 || chords.length === 1 ? 0 : 1];

  // 멜로디
  for (const [ns, m, len = 2] of s.melody[bar]) {
    if (ns !== st) continue;
    const d = Math.min(len * sp * 0.9, 0.5);
    voice(dest, hz(m), t, d, s.lead, s.leadVol);
    voice(dest, hz(m + 12), t, d * 0.6, "sine", s.rush ? 0.04 : 0.05);
  }
  // 베이스: 짧게 끊는 피치카토
  for (const [bs, iv] of s.bass) {
    if (bs === st) voice(dest, hz(chord[0] + iv), t, sp * 1.4, "triangle", 0.26, 0.004);
  }
  // 반주: 뒷박에 짧게 끊는 화음
  if (st === 4 || st === 12 || (!s.rush && st === 14 && bar % 2 === 1)) {
    for (const n of chord) voice(dest, hz(n + 12), t, sp * 0.9, "square", 0.022, 0.003);
  }
  // 리듬
  if (s.rush) {
    hat(dest, t, st % 2 === 0 ? 0.05 : 0.03);
    if (st % 4 === 0) kick(dest, t);
    if (st === 4 || st === 12) hat(dest, t, 0.09, 0.09); // 스네어 대신 긴 치익
  } else {
    if (st % 2 === 0) hat(dest, t, st % 4 === 2 ? 0.06 : 0.035);
    if (st === 4 || st === 12) voice(dest, 1250, t, 0.05, "sine", 0.07, 0.002); // 우드블록
  }
}

// ───────────────────────── 처음 화면 음악 ─────────────────────────
// 게임 중 곡보다 차분하게, 8마디를 자연스럽게 반복한다. 후보 5곡(개발 빌드에서 ?titleBgm=1~5로 바꿔 듣는다)

interface TitleTrack {
  name: string;
  bpm: number;
  bars: number;
  vol: number; // 곡마다 체감 크기를 맞추는 배율
  play(dest: AudioNode, t: number, bar: number, st: number, sp: number): void;
}

/** 마디별 코드: [근음, ...화음]. 한 마디에 두 개면 8스텝에서 바뀐다 */
type Ch = number[];
const chordAt = (chords: Ch[][], bar: number, st: number) => {
  const c = chords[bar % chords.length];
  return c[st < 8 || c.length === 1 ? 0 : 1];
};
const melAt = (mel: Note[][], bar: number, st: number) => mel[bar % mel.length].filter(([s]) => s === st);

interface NoteOpt {
  a?: number; // 어택(초)
  sus?: boolean; // 길게 유지했다가 끝에서 줄인다
  lp?: [from: number, to: number]; // 로패스 컷오프(시작 → 끝)
  lpT?: number; // 컷오프가 닫히는 시간
  vib?: number; // 비브라토 깊이(주파수 비율)
  detune?: number;
}

/** 범용 음 하나: 파형(또는 펄스파) → (로패스) → 엔벌로프 */
function nt(dest: AudioNode, wave: OscillatorType | PeriodicWave, freq: number, t: number, dur: number, vol: number, opt: NoteOpt = {}) {
  const c = ctx!;
  const o = c.createOscillator();
  if (wave instanceof PeriodicWave) o.setPeriodicWave(wave);
  else o.type = wave;
  o.frequency.setValueAtTime(freq, t);
  if (opt.detune) o.detune.value = opt.detune;
  const g = c.createGain();
  const a = opt.a ?? 0.006;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  if (opt.sus && dur * 0.7 > a) {
    g.gain.setValueAtTime(vol, t + dur * 0.7);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let head: AudioNode = o;
  if (opt.lp) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(opt.lp[0], t);
    if (opt.lp[1] !== opt.lp[0]) f.frequency.exponentialRampToValueAtTime(opt.lp[1], t + Math.min(dur, opt.lpT ?? dur));
    o.connect(f);
    head = f;
  }
  head.connect(g).connect(dest);
  if (opt.vib) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 5.2;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(freq * opt.vib, t + Math.min(0.35, dur));
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** 노이즈 스네어·브러시 */
function snr(dest: AudioNode, t: number, vol: number, dur = 0.12, freq = 1800) {
  const s = ctx!.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx!.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = ctx!.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 0.3);
  s.stop(t + dur + 0.01);
}

/** 칩튠용 펄스파(듀티 비율). 컨텍스트마다 만들어 둔다 */
let pwCache: { c: BaseAudioContext; w: Map<number, PeriodicWave> } | null = null;
function pulse(duty: number) {
  const c = ctx!;
  if (!pwCache || pwCache.c !== c) pwCache = { c, w: new Map() };
  let w = pwCache.w.get(duty);
  if (!w) {
    const n = 32;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let k = 1; k < n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    w = c.createPeriodicWave(re, im);
    pwCache.w.set(duty, w);
  }
  return w;
}

// 1. 느긋한 로파이: 전자피아노 코드, 둥근 베이스, 살짝 끌리는 드럼, 레코드 잡음
const LOFI: TitleTrack = (() => {
  const ch: Ch[][] = [
    [[41, 53, 57, 60, 64]], [[40, 52, 55, 59, 62]], [[38, 50, 53, 57, 60]], [[36, 52, 55, 59, 60]],
    [[41, 53, 57, 60, 64]], [[40, 52, 55, 59, 62]], [[38, 50, 53, 57, 60], [43, 50, 53, 55, 59]], [[36, 52, 55, 59, 60]],
  ];
  const mel: Note[][] = [
    [[0, 76, 3], [4, 77, 2], [6, 76, 2], [8, 72, 6]],
    [[2, 74, 2], [4, 76, 4], [10, 79, 4]],
    [[0, 77, 3], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 69, 4]],
    [[0, 71, 6], [8, 72, 8]],
    [[0, 76, 3], [4, 77, 2], [6, 79, 2], [8, 81, 6]],
    [[2, 79, 2], [4, 76, 4], [10, 74, 4]],
    [[0, 77, 3], [4, 76, 2], [6, 74, 2], [8, 74, 2], [10, 71, 2], [12, 74, 4]],
    [[0, 72, 12]],
  ];
  const ep = (d: AudioNode, m: number, t: number, dur: number, v: number) => {
    nt(d, "sine", hz(m), t, dur, v, { a: 0.012 });
    nt(d, "sine", hz(m) * 2, t, dur * 0.3, v * 0.22); // 건반이 닿는 순간의 반짝임
  };
  return {
    name: "lofi",
    vol: 0.7,
    bpm: 80,
    bars: 8,
    play(d, t, bar, st, sp) {
      const off = st % 4 === 2 ? 0.4 * sp : 0; // 8분 뒷박을 살짝 늦게(끌리는 느낌)
      const c = chordAt(ch, bar, st);
      const two = ch[bar % 8].length > 1;
      if (st === 0 || (two && st === 8)) {
        c.slice(1).forEach((n, i) => ep(d, n, t + i * 0.018, sp * (two ? 7 : 12), 0.045));
        nt(d, "triangle", hz(c[0]), t, sp * 6, 0.22, { a: 0.015 });
      }
      if (st === 10 && !two) {
        c.slice(2).forEach((n, i) => ep(d, n, t + off + i * 0.015, sp * 5, 0.026));
        nt(d, "triangle", hz(c[0]), t + off, sp * 4, 0.15, { a: 0.015 });
      }
      for (const [, m, len = 2] of melAt(mel, bar, st)) {
        nt(d, "sine", hz(m), t + off, Math.min(len * sp * 0.95, 1.6), 0.1, { a: 0.02, sus: true });
        nt(d, "triangle", hz(m), t + off, Math.min(len * sp * 0.7, 1), 0.035, { a: 0.02 });
      }
      if (st === 0 || st === 10) kick(d, t + off, 0.26);
      if (st === 4 || st === 12) snr(d, t, 0.06, 0.16, 1400);
      if (st % 2 === 0) hat(d, t + off, st % 4 === 2 ? 0.018 : 0.012, 0.03);
      if (Math.random() < 0.3) hat(d, t + Math.random() * sp, 0.01, 0.005); // 레코드 잡음
    },
  };
})();

// 2. 경쾌한 스윙 행진: 쿵-짝 튜바, 클라리넷 멜로디, 글로켄 겹치기, 브러시 스네어
const MARCH: TitleTrack = (() => {
  const ch: Ch[][] = [
    [[41, 53, 57, 60]], [[38, 54, 57, 60]], [[43, 55, 58, 62]], [[36, 52, 55, 58]],
    [[41, 53, 57, 60]], [[46, 53, 58, 62]], [[41, 53, 57, 60], [36, 52, 55, 58]], [[41, 53, 57, 60]],
  ];
  const mel: Note[][] = [
    [[0, 72], [2, 69], [4, 72], [6, 74], [8, 72, 4], [12, 69, 4]],
    [[0, 74], [2, 78], [4, 81, 4], [8, 78], [10, 74], [12, 72, 4]],
    [[0, 70], [2, 74], [4, 79, 4], [8, 77], [10, 74], [12, 70, 4]],
    [[0, 72, 4], [4, 76], [6, 79], [8, 82, 4], [12, 79, 4]],
    [[0, 77], [2, 76], [4, 77], [6, 81], [8, 79, 4], [12, 77, 4]],
    [[0, 74], [2, 77], [4, 82, 4], [8, 81], [10, 79], [12, 77, 4]],
    [[0, 76], [2, 77], [4, 81, 4], [8, 79], [10, 76], [12, 72, 4]],
    [[0, 77, 6], [8, 72], [10, 77]],
  ];
  return {
    name: "march",
    vol: 1.1,
    bpm: 108,
    bars: 8,
    play(d, t, bar, st, sp) {
      const off = st % 4 === 2 ? 0.5 * sp : 0; // 스윙
      const c = chordAt(ch, bar, st);
      if (st === 0 || st === 8) {
        const iv = st === 8 && ch[bar % 8].length === 1 ? 7 : 0;
        nt(d, "sawtooth", hz(c[0] + iv), t, sp * 2.6, 0.13, { a: 0.015, lp: [650, 350] });
        kick(d, t, 0.18);
      }
      if (st === 4 || st === 12) {
        c.slice(1).forEach((n) => nt(d, "square", hz(n), t, sp * 1.4, 0.022, { lp: [1800, 900] }));
        snr(d, t, 0.045, 0.08, 2600);
      }
      if (st % 4 === 0 || st % 4 === 2) hat(d, t + off, st % 4 === 2 ? 0.02 : 0.028, 0.04);
      if (bar % 4 === 3 && (st === 14 || st === 15)) snr(d, t, 0.03, 0.05, 2600);
      for (const [, m, len = 2] of melAt(mel, bar, st)) {
        const dur = Math.min(len * sp * 0.85, 0.7);
        nt(d, "square", hz(m), t + off, dur, 0.05, { a: 0.02, sus: true, lp: [2200, 1400], vib: 0.004 });
        nt(d, "sine", hz(m + 12), t + off, 0.3, 0.03, { a: 0.003 }); // 글로켄
      }
    },
  };
})();

// 3. 8비트 칩튠: 25% 펄스 멜로디, 12.5% 펄스 아르페지오, 삼각파 베이스, 노이즈 드럼
const CHIP: TitleTrack = (() => {
  const ch: Ch[][] = [
    [[43, 55, 59, 62]], [[40, 52, 55, 59]], [[36, 52, 55, 60]], [[38, 50, 54, 57]],
    [[43, 55, 59, 62]], [[40, 52, 55, 59]], [[45, 52, 57, 60]], [[38, 50, 54, 57]],
  ];
  const mel: Note[][] = [
    [[0, 71], [2, 74], [4, 79, 4], [8, 78], [10, 79], [12, 74, 4]],
    [[0, 76, 4], [4, 74], [6, 71], [8, 67, 4], [12, 71, 4]],
    [[0, 72], [2, 76], [4, 79], [6, 81], [8, 79, 4], [12, 76, 4]],
    [[0, 78, 4], [4, 76], [6, 74], [8, 69, 6], [14, 74]],
    [[0, 79], [2, 78], [4, 79], [6, 83], [8, 81, 4], [12, 79, 4]],
    [[0, 76], [2, 79], [4, 83, 4], [8, 81], [10, 79], [12, 76, 4]],
    [[0, 72], [2, 76], [4, 81, 4], [8, 79], [10, 76], [12, 72], [14, 74]],
    [[0, 74, 4], [4, 78, 4], [8, 81, 4], [12, 78], [14, 74]],
  ];
  return {
    name: "chip",
    vol: 0.55,
    bpm: 112,
    bars: 8,
    play(d, t, bar, st, sp) {
      const c = chordAt(ch, bar, st);
      for (const [, m, len = 2] of melAt(mel, bar, st)) nt(d, pulse(0.25), hz(m), t, len * sp * 0.85, 0.055, { a: 0.004, sus: true });
      if (st % 2 === 0) nt(d, pulse(0.125), hz(c[1 + ((st / 2) % 3)] + 12), t, sp * 1.2, 0.02, { a: 0.003, sus: true });
      if (st % 4 === 0) nt(d, "triangle", hz(c[0] + [0, 7, 12, 7][st / 4]), t, sp * 2.4, 0.24, { a: 0.004, sus: true });
      if (st === 0 || st === 8) {
        // 칩 킥: 삼각파가 뚝 떨어진다
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(220, t);
        o.frequency.exponentialRampToValueAtTime(55, t + 0.08);
        g.gain.setValueAtTime(0.3, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        o.connect(g).connect(d);
        o.start(t);
        o.stop(t + 0.12);
      }
      if (st === 4 || st === 12) snr(d, t, 0.05, 0.07, 5000);
      if (st % 2 === 0) hat(d, t, 0.014, 0.02);
    },
  };
})();

// 4. 장난스러운 피치카토: 현을 튕기는 멜로디, 바순 베이스, 우드블록, 끝마디 글로켄
const PIZZ: TitleTrack = (() => {
  const ch: Ch[][] = [
    [[45, 57, 60, 64]], [[40, 56, 59, 62]], [[45, 57, 60, 64]], [[38, 57, 62, 65], [40, 56, 59, 62]],
    [[41, 57, 60, 65]], [[36, 55, 60, 64]], [[38, 57, 62, 65], [40, 56, 59, 62]], [[45, 57, 60, 64]],
  ];
  const mel: Note[][] = [
    [[0, 76], [2, 77], [4, 76], [6, 75], [8, 76], [12, 72], [14, 69]],
    [[0, 71], [2, 72], [4, 71], [6, 70], [8, 71], [12, 68], [14, 64]],
    [[0, 69], [2, 72], [4, 76], [6, 81], [8, 80], [10, 81], [12, 76]],
    [[0, 77], [2, 74], [4, 77], [6, 81], [8, 80], [10, 76], [12, 71], [14, 68]],
    [[0, 72], [2, 77], [4, 81], [6, 77], [8, 72], [10, 69], [12, 72]],
    [[0, 76], [2, 79], [4, 84], [6, 79], [8, 76], [10, 72], [12, 76]],
    [[0, 74], [2, 77], [4, 81], [6, 77], [8, 76], [9, 75], [10, 76], [12, 80]],
    [[0, 81], [4, 69]],
  ];
  const pizz = (d: AudioNode, m: number, t: number, v: number) => {
    nt(d, "sawtooth", hz(m), t, 0.22, v, { a: 0.003, lp: [2600, 280], lpT: 0.16 });
    nt(d, "sine", hz(m), t, 0.14, v * 0.6, { a: 0.003 });
  };
  return {
    name: "pizz",
    vol: 1.4,
    bpm: 100,
    bars: 8,
    play(d, t, bar, st, sp) {
      const c = chordAt(ch, bar, st);
      for (const [, m] of melAt(mel, bar, st)) pizz(d, m, t, 0.1);
      if (st === 0 || st === 8) {
        const iv = st === 8 && ch[bar % 8].length === 1 ? 7 : 0;
        nt(d, "sawtooth", hz(c[0] + iv), t, sp * 1.8, 0.12, { a: 0.02, sus: true, lp: [520, 380] });
      }
      if (st === 4 || st === 12) c.slice(1).forEach((n, i) => pizz(d, n, t + i * 0.01, 0.03));
      if (st === 6 || st === 14) nt(d, "sine", 1480, t, 0.045, 0.05, { a: 0.002 }); // 우드블록
      if (bar % 8 === 7 && st >= 6 && st % 2 === 0) nt(d, "sine", hz([81, 84, 88, 93, 96][(st - 6) / 2]), t, 0.9, 0.04, { a: 0.003 });
    },
  };
})();

// 5. 따뜻한 보사노바: 나일론 기타 컴핑, 플루트, 보사 베이스, 림 클릭, 셰이커
const BOSSA: TitleTrack = (() => {
  const ch: Ch[][] = [
    [[36, 48, 52, 55, 59]], [[45, 48, 52, 55, 57]], [[38, 50, 53, 57, 60]], [[43, 47, 50, 53, 55]],
    [[40, 47, 50, 52, 55]], [[45, 49, 52, 55, 57]], [[38, 50, 53, 57, 60], [43, 47, 50, 53, 55]], [[36, 48, 52, 55, 57]],
  ];
  const mel: Note[][] = [
    [[0, 76, 4], [6, 74, 2], [8, 76, 6]],
    [[0, 79, 3], [4, 76, 2], [6, 72, 2], [8, 74, 8]],
    [[0, 77, 4], [6, 76, 2], [8, 74, 4], [12, 72, 4]],
    [[0, 71, 6], [8, 74, 2], [10, 77, 2], [12, 76, 4]],
    [[0, 79, 4], [6, 76, 2], [8, 74, 4], [12, 71, 4]],
    [[0, 73, 4], [4, 76, 2], [6, 79, 2], [8, 81, 6], [14, 79, 2]],
    [[0, 77, 4], [4, 74, 2], [6, 72, 2], [8, 71, 4], [12, 74, 4]],
    [[0, 72, 12]],
  ];
  const COMP = [0, 3, 6, 10, 13];
  const BASS: [number, number, number][] = [[0, 0, 5], [6, 0, 2], [8, 7, 5], [14, 7, 2]];
  return {
    name: "bossa",
    vol: 0.45,
    bpm: 74,
    bars: 8,
    play(d, t, bar, st, sp) {
      const c = chordAt(ch, bar, st);
      const two = ch[bar % 8].length > 1;
      if (COMP.includes(st)) c.slice(1).forEach((n, i) => nt(d, "sawtooth", hz(n), t + i * 0.012, 0.45, 0.022, { a: 0.004, lp: [1500, 420], lpT: 0.3 }));
      for (const [bs, iv, len] of BASS) {
        if (bs === st) nt(d, "triangle", hz(c[0] + (two ? 0 : iv)), t, sp * len, 0.2, { a: 0.01, sus: true });
      }
      if ((bar % 2 === 0 ? [0, 6, 12] : [4, 10]).includes(st)) nt(d, "triangle", 1750, t, 0.03, 0.05, { a: 0.001 }); // 림
      hat(d, t, st % 2 === 1 ? 0.016 : 0.009, 0.045); // 셰이커
      if (st === 0 || st === 8) kick(d, t, 0.12);
      for (const [, m, len = 2] of melAt(mel, bar, st)) {
        const dur = Math.min(len * sp * 0.95, 2.2);
        nt(d, "sine", hz(m), t, dur, 0.1, { a: 0.06, sus: true, vib: 0.005 });
        nt(d, "triangle", hz(m), t, dur, 0.025, { a: 0.06, sus: true });
      }
    },
  };
})();

/** 후보 중 처음 화면에 쓸 곡. 배포 빌드는 늘 1번(다른 후보는 번들에서 빠진다) */
function pickTitle(): TitleTrack {
  if (import.meta.env.DEV) {
    const n = Number(new URLSearchParams(location.search).get("titleBgm"));
    const all = [LOFI, MARCH, CHIP, PIZZ, BOSSA];
    if (n >= 1 && n <= all.length) return all[n - 1];
  }
  return LOFI;
}

let titleSong: TitleTrack | null = null; // 처음 화면 곡이 재생 중이면 그 곡
let wantTitle = false; // 오디오가 열리기 전에 처음 화면에 들어왔으면 열리자마자 튼다
const TITLE_VOL = 0.42;

function curStepSec() {
  return titleSong ? 60 / titleSong.bpm / 4 : stepSec();
}

function scheduleAny(t: number, i: number) {
  if (titleSong) titleSong.play(bgmGain!, t, Math.floor(i / 16) % titleSong.bars, i % 16, curStepSec());
  else scheduleStep(song, t, i);
}

function bgmTick() {
  if (!ctx || !bgmGain) return;
  const now = ctx.currentTime;
  if (bgmNext < now - 0.2) bgmNext = now + 0.05; // 멈췄다 돌아오면 밀린 음을 한꺼번에 내지 않는다
  while (bgmNext < now + 0.12) {
    if (!muted) scheduleAny(bgmNext, bgmStep);
    bgmStep++;
    bgmNext += curStepSec();
  }
}

function bgmLevel() {
  return BGM_VOL * bgmDuck;
}

function ensureBgmGain() {
  if (!bgmGain && ctx && master) {
    bgmGain = ctx.createGain();
    bgmGain.gain.value = 0;
    bgmGain.connect(master);
  }
  return bgmGain;
}

export const bgm = {
  /** 재생. fromStart면 원래 곡 처음부터, 아니면 멈춘 곳에서 이어서 */
  play(fromStart = true) {
    if (!ctx || !ensureBgmGain()) return;
    const g = bgmGain!;
    const t = ctx.currentTime;
    wantTitle = false;
    if (fromStart) {
      bgmDuck = 1;
      song = MAIN;
    }
    if (titleSong) {
      // 처음 화면 곡이 아직 돌고 있으면(페이드아웃 중 포함) 끊고 게임 곡을 처음부터
      titleSong = null;
      if (bgmTimer !== null) window.clearInterval(bgmTimer);
      bgmTimer = null;
      bgmStep = 0;
    }
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
    g.gain.linearRampToValueAtTime(bgmLevel(), t + 0.3);
    if (bgmFading !== null) {
      window.clearInterval(bgmFading);
      bgmFading = null;
    }
    if (bgmTimer === null) {
      if (fromStart) bgmStep = 0;
      bgmNext = t + 0.05;
      bgmTimer = window.setInterval(bgmTick, 25);
      bgmTick();
    }
  },
  /** 서서히 줄이고 멈춘다 */
  stop(fade = 0.6) {
    wantTitle = false;
    if (!ctx || !bgmGain || bgmTimer === null) return;
    const t = ctx.currentTime;
    bgmGain.gain.cancelScheduledValues(t);
    bgmGain.gain.setValueAtTime(bgmGain.gain.value, t);
    bgmGain.gain.linearRampToValueAtTime(0, t + fade);
    bgmFading = bgmTimer;
    bgmTimer = null;
    const timer = bgmFading;
    window.setTimeout(() => {
      window.clearInterval(timer);
      if (bgmFading === timer) bgmFading = null;
    }, fade * 1000);
  },
  /** 처음 화면 곡. 이미 돌고 있으면 그대로 둔다. 오디오가 아직 안 열렸으면 첫 터치 때 시작한다 */
  playTitle() {
    wantTitle = true;
    if (!ctx || !ensureBgmGain()) return;
    if (titleSong && bgmTimer !== null) return;
    const g = bgmGain!;
    const t = ctx.currentTime;
    for (const id of [bgmTimer, bgmFading]) if (id !== null) window.clearInterval(id);
    bgmTimer = bgmFading = null;
    titleSong = pickTitle();
    bgmStep = 0;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.min(g.gain.value, 0.0001), t);
    g.gain.linearRampToValueAtTime(TITLE_VOL * titleSong.vol, t + 1.5);
    bgmNext = t + 0.05;
    bgmTimer = window.setInterval(bgmTick, 25);
    bgmTick();
  },
  /** 황금 티켓 질주: 전용 곡으로 바로 바꾸고, 끝나면 원래 곡의 마디 처음으로 돌아간다 */
  setRush(on: boolean) {
    if (on === (song === RUSH)) return;
    if (on) {
      mainStep = bgmStep - (bgmStep % 16);
      song = RUSH;
      bgmStep = 0;
    } else {
      song = MAIN;
      bgmStep = mainStep;
    }
  },
  /** 누적 새치기 인원에 맞춰 템포를 조금씩 올린다 */
  setProgress(count: number) {
    bgmTempo = 1 + Math.min(1, count / 150) * 0.12;
  },
  /** 눈치 바가 위험할 때 음악을 낮춰 심장 소리가 들리게 한다(0~1) */
  setDanger(k: number) {
    const d = 1 - 0.55 * Math.max(0, Math.min(1, k));
    if (Math.abs(d - bgmDuck) < 0.02 || !ctx || !bgmGain || bgmTimer === null) return;
    bgmDuck = d;
    bgmGain.gain.setTargetAtTime(bgmLevel(), ctx.currentTime, 0.15);
  },
  /** 게임 오버: 음악을 끊고 '와와와와~' 징글을 낸다(약 2.2초) */
  gameOver(delay = 0.35) {
    bgm.stop(0.25);
    if (!ctx || !master || muted) return;
    gameOverJingle(master, ctx.currentTime + delay);
  },
};

/** 반음씩 내려가는 트롬본 느낌. 마지막 음은 길게 떨며 끝난다 */
function gameOverJingle(dest: AudioNode, t0: number) {
  const c = ctx!;
  const out = c.createGain();
  out.gain.value = 0.4;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1400;
  lp.Q.value = 4;
  lp.connect(out).connect(dest);
  const notes = [67, 66, 65, 64];
  notes.forEach((m, i) => {
    const last = i === notes.length - 1;
    const t = t0 + i * 0.36;
    const dur = last ? 1.1 : 0.3;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz(m) * 1.02, t);
    o.frequency.exponentialRampToValueAtTime(hz(m) * (last ? 0.97 : 0.99), t + dur);
    if (last) {
      // 비브라토
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 6;
      lg.gain.value = 7;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t + 0.15);
      lfo.stop(t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.04);
    g.gain.setValueAtTime(0.22, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(lp);
    o.start(t);
    o.stop(t + dur + 0.02);
    // '와' 하는 입 모양: 필터를 열었다 닫는다
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1600, t + 0.08);
    lp.frequency.linearRampToValueAtTime(700, t + dur);
  });
}

/** 개발용: 음악을 오프라인으로 렌더링한다(들어 보기·파일 저장용). 원래 곡 bars마디 → 질주 rushBars마디 → 게임 오버 징글 */
export async function renderBgm(bars = 16, rushBars = 8, rate = 32000): Promise<AudioBuffer> {
  const saved = { ctx, master, noiseBuf, bgmGain, song, bgmTempo };
  bgmTempo = 1;
  const len = bars * 16 * stepSec(MAIN) + rushBars * 16 * stepSec(RUSH);
  const off = new OfflineAudioContext(1, Math.ceil((len + 3) * rate), rate);
  ctx = off as unknown as AudioContext;
  master = off.createGain();
  master.gain.value = 0.5;
  master.connect(off.destination);
  noiseBuf = off.createBuffer(1, rate * 0.5, rate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  bgmGain = off.createGain();
  bgmGain.gain.value = BGM_VOL;
  bgmGain.connect(master);
  let t = 0.02;
  for (let i = 0; i < bars * 16; i++, t += stepSec(MAIN)) scheduleStep(MAIN, t, i);
  for (let i = 0; i < rushBars * 16; i++, t += stepSec(RUSH)) scheduleStep(RUSH, t, i);
  gameOverJingle(master, t + 0.2);
  const buf = await off.startRendering();
  ({ ctx, master, noiseBuf, bgmGain, song, bgmTempo } = saved);
  return buf;
}

/** 개발용: 처음 화면 후보 곡(1~5)을 seconds초 렌더링한다. 끝 2초는 페이드아웃 */
export async function renderTitleBgm(n: number, seconds = 30, rate = 44100): Promise<AudioBuffer> {
  const tracks = [LOFI, MARCH, CHIP, PIZZ, BOSSA];
  const tr = tracks[n - 1];
  const saved = { ctx, master, noiseBuf, bgmGain, titleSong };
  const off = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  ctx = off as unknown as AudioContext;
  master = off.createGain();
  master.gain.value = 0.5;
  master.connect(off.destination);
  noiseBuf = off.createBuffer(1, rate * 0.5, rate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  bgmGain = off.createGain();
  bgmGain.gain.setValueAtTime(TITLE_VOL * tr.vol, 0);
  bgmGain.gain.setValueAtTime(TITLE_VOL * tr.vol, seconds - 2.2);
  bgmGain.gain.linearRampToValueAtTime(0, seconds - 0.2);
  bgmGain.connect(master);
  titleSong = tr;
  const sp = curStepSec();
  for (let i = 0, t = 0.02; t < seconds - 0.3; i++, t += sp) scheduleAny(t, i);
  const buf = await off.startRendering();
  ({ ctx, master, noiseBuf, bgmGain, titleSong } = saved);
  return buf;
}
