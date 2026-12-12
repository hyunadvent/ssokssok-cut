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

function bgmTick() {
  if (!ctx || !bgmGain) return;
  const now = ctx.currentTime;
  if (bgmNext < now - 0.2) bgmNext = now + 0.05; // 멈췄다 돌아오면 밀린 음을 한꺼번에 내지 않는다
  while (bgmNext < now + 0.12) {
    if (!muted) scheduleStep(song, bgmNext, bgmStep);
    bgmStep++;
    bgmNext += stepSec();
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
    if (fromStart) {
      bgmDuck = 1;
      song = MAIN;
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
