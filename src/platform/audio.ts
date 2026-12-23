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

/** 오디오 장치를 만든다. 웹뷰가 자동재생을 허용하면 터치 없이도 바로 소리가 난다 */
function createCtx(): boolean {
  if (ctx) return true;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return false;
  try {
    ctx = new AC();
  } catch {
    return false;
  }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  if (muted) void ctx.suspend().catch(() => {});
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

export function unlockAudio() {
  if (!ctx) {
    if (!createCtx()) return;
    if (wantTitle) bgm.playTitle(); // 처음 화면에서 첫 터치로 오디오가 열렸다
  }
  if (!ctx) return;
  if (muted) return void restMuted(); // 음소거 중에는 소리 장치를 재워 둔다(발열)
  if (ctx.state !== "running" && !document.hidden) {
    // iOS 웹뷰는 손을 뗄 때(touchend·click)의 resume만 받아 준다: 무음 한 조각을 같이 재생해 확실히 연다
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    s.connect(ctx.destination);
    s.start(0);
    void ctx.resume().then(() => {
      if (wantTitle && !titleSong) bgm.playTitle();
    });
  }
}

/** 음소거면 소리 장치를 멈춘다. 켜 두면 소리가 없어도 계속 계산한다 */
function restMuted() {
  if (muted && ctx?.state === "running") void ctx.suspend().catch(() => {});
}

export function setAudioPaused(paused: boolean) {
  if (!ctx) return;
  if (paused || muted) void ctx.suspend();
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
  // 소리를 켜는 터치 안에서 바로 다시 연다(iOS 웹뷰는 터치 밖의 resume을 막는다)
  if (m) restMuted();
  else {
    void ctx?.resume().catch(() => {}); // 방금 요청한 suspend가 아직 끝나지 않았어도 되살린다
    unlockAudio();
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
  /** 질주로 한 명 날림. i: 이번 질주에서 몇 번째인지(0부터). 날릴수록 음이 계속 올라가 36명째에 한 옥타브 위에서 멈춘다 */
  blast(i: number) {
    const up = Math.pow(2, Math.min(i, 36) / 36);
    noise(0.12, 0.18, (800 + (i % 3) * 120) * up);
    tone(300 * up, 0.08, "triangle", 0.12, 0, 900 * up);
  },
  /** 질주 끝 결산: 짧게 올라가며 '짠' */
  rushFinish() {
    [659, 880, 1319].forEach((f, i) => tone(f, i === 2 ? 0.32 : 0.1, "triangle", 0.2, i * 0.06));
    tone(1760, 0.36, "sine", 0.08, 0.14);
  },
  /** 피닉스 부활: 불길이 치솟는 소리 + 낮은 데서 끌어올리는 음 + 밝은 화음 */
  phoenix() {
    noise(1.0, 0.3, 380);
    noise(0.7, 0.14, 1400, 0.15);
    tone(130, 0.9, "sine", 0.26, 0, 620);
    [523, 784, 1047].forEach((f, i) => tone(f, 0.45, "triangle", 0.15, 0.4 + i * 0.1));
  },
  /** 시네마컷: 우주선 문이 스르륵 */
  shipDoor() {
    noise(0.35, 0.14, 500);
    tone(330, 0.3, "triangle", 0.12, 0, 520);
  },
  /** 우주선 발사: 낮게 울리다 점점 높아지는 분사음 */
  shipLaunch() {
    noise(2.8, 0.34, 140);
    noise(2.4, 0.2, 420, 0.4);
    tone(48, 2.6, "sawtooth", 0.14, 0, 130);
  },
  /** 우주의 별빛 */
  twinkle() {
    [1047, 1319, 1568, 2093, 1568, 2637].forEach((f, i) => tone(f, 0.6, "sine", 0.07, i * 0.22));
  },
  /** 착륙: 분사음이 잦아들다 '쿵' */
  shipLanding() {
    noise(1.8, 0.24, 300);
    tone(120, 1.6, "sawtooth", 0.09, 0, 55);
    tone(90, 0.4, "sine", 0.35, 1.8, 40);
    noise(0.4, 0.25, 220, 1.8);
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
  /** 리듬 모양: 기본(우드블록 걸음) · 저승(목탁·풍경) · 탈출(쿵쿵 달리는 북) */
  drums?: "main" | "temple" | "drive" | "space";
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

/** 저승 줄: 가단조로 살금살금 걷는 으스스·귀여운 곡. 목탁과 풍경 소리 */
const Am_ = [45, 48, 52], E_ = [40, 44, 47], F_ = [41, 45, 48], G_ = [43, 47, 50], Dm_ = [38, 41, 45];
const UNDERWORLD: Song = {
  bpm: 112,
  lead: "sine",
  leadVol: 0.24,
  rush: false,
  drums: "temple",
  chords: [[Am_], [F_], [G_], [E_], [Am_], [Dm_], [F_, G_], [E_, Am_]],
  melody: [
    [[0, 76], [2, 74], [4, 72], [6, 74], [8, 76, 4], [12, 81, 4]],
    [[0, 79], [2, 77], [4, 76, 4], [8, 72, 4], [12, 74, 4]],
    [[0, 74], [2, 76], [4, 79, 4], [8, 76], [10, 74], [12, 71, 4]],
    [[0, 76, 6], [8, 80], [10, 76], [12, 71, 4]],
    [[0, 81], [2, 79], [4, 76], [6, 79], [8, 81, 4], [12, 84, 4]],
    [[0, 81], [2, 77], [4, 74], [6, 77], [8, 81, 4], [12, 77, 4]],
    [[0, 77], [2, 76], [4, 74], [6, 72], [8, 74], [10, 76], [12, 79, 4]],
    [[0, 80, 4], [4, 76], [6, 71], [8, 69, 8]],
  ],
  // 느린 근음-5도: 망자들이 줄지어 둥실둥실 걷는 느낌
  bass: [[0, 0], [6, 7], [8, 0], [14, 7]],
};

/** 지구 탈출 줄: 라단조로 쫓기듯 달리는 급박한 곡. 8분 옥타브 베이스와 쿵쿵 북 */
const Dm2 = [38, 41, 45], Bb2 = [34, 38, 41], C2 = [36, 40, 43], A2 = [33, 37, 40];
const ESCAPE: Song = {
  bpm: 136,
  lead: "square",
  leadVol: 0.08,
  rush: false,
  drums: "drive",
  chords: [[Dm2], [Bb2], [C2], [A2], [Dm2], [Bb2], [C2], [A2]],
  melody: [
    [[0, 74], [2, 77], [4, 81], [6, 77], [8, 74], [10, 77], [12, 81], [14, 86]],
    [[0, 82, 4], [4, 81], [6, 77], [8, 74, 4], [12, 77, 4]],
    [[0, 76], [2, 79], [4, 84], [6, 79], [8, 76], [10, 79], [12, 84], [14, 88]],
    [[0, 85, 4], [4, 81], [6, 76], [8, 73, 4], [12, 76], [14, 81]],
    [[0, 86, 4], [4, 84], [6, 81], [8, 77], [10, 81], [12, 86, 4]],
    [[0, 82], [2, 86], [4, 89, 4], [8, 86], [10, 82], [12, 77, 4]],
    [[0, 84], [2, 79], [4, 76], [6, 79], [8, 84], [10, 88], [12, 91, 4]],
    [[0, 88, 4], [4, 85], [6, 81], [8, 76], [10, 73], [12, 74, 4]],
  ],
  bass: [[0, 0], [2, 12], [4, 0], [6, 12], [8, 0], [10, 12], [12, 0], [14, 12]],
};

/** 화성 줄: 라장조로 둥실둥실 걷는 신기한 곡. 약한 중력처럼 통통 튀는 베이스와 반짝이는 높은 음 */
const Dmaj = [38, 42, 45], Bm3 = [35, 38, 42], G3 = [43, 47, 50], A3 = [33, 37, 40], Em3 = [40, 43, 47], Bb3 = [34, 38, 41];
const MARS: Song = {
  bpm: 128,
  lead: "triangle",
  leadVol: 0.2,
  rush: false,
  drums: "space",
  chords: [[Dmaj], [Bb3], [G3], [A3], [Dmaj], [Bm3], [Em3, G3], [A3]],
  melody: [
    [[0, 74], [3, 78], [6, 81], [8, 86, 4], [12, 81], [14, 78]],
    [[0, 77, 4], [4, 74], [6, 77], [8, 82, 4], [12, 86, 4]],
    [[0, 83], [3, 79], [6, 74], [8, 79, 4], [12, 83], [14, 86]],
    [[0, 85, 6], [6, 81], [8, 76, 4], [12, 73, 4]],
    [[0, 74], [3, 78], [6, 81], [8, 86], [10, 90], [12, 88, 4]],
    [[0, 86], [3, 83], [6, 78], [8, 83, 4], [12, 78], [14, 74]],
    [[0, 76], [2, 79], [4, 83, 4], [8, 86], [10, 83], [12, 79, 4]],
    [[0, 81, 4], [4, 85], [6, 88], [8, 86, 8]],
  ],
  bass: [[0, 0], [3, 12], [6, 7], [8, 0], [11, 12], [14, 7]],
};

/** 스테이지별 게임 곡 */
const STAGE_SONGS: Record<string, Song> = { queue: MAIN, underworld: UNDERWORLD, escape: ESCAPE, mars: MARS };

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let bgmGain: GainNode | null = null;
let bgmTimer: number | null = null;
let bgmFading: number | null = null; // 페이드아웃 중인 스케줄러
let bgmStep = 0;
let bgmNext = 0;
let song: Song = MAIN;
let baseSong: Song = MAIN; // 지금 스테이지의 게임 곡(질주가 끝나면 이 곡으로 돌아간다)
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
  } else if (s.drums === "temple") {
    // 저승: 목탁(낮은 '똑') 두 번, 마디 첫 박에 풍경, 성긴 찰랑이
    if (st === 0 || st === 8) voice(dest, 620, t, 0.07, "sine", 0.11, 0.002);
    if (st === 6 && bar % 2 === 1) voice(dest, 760, t, 0.05, "sine", 0.06, 0.002);
    if (st === 0 && bar % 2 === 0) {
      voice(dest, 1568, t, 0.9, "sine", 0.035, 0.004);
      voice(dest, 2349, t + 0.02, 0.7, "sine", 0.018, 0.004);
    }
    if (st === 4 || st === 12) hat(dest, t, 0.03, 0.08);
  } else if (s.drums === "space") {
    // 화성: 느긋한 킥 두 번 + 물방울 같은 '뾱' + 드문 별빛
    if (st === 0 || st === 8) kick(dest, t, 0.24);
    if (st === 4 || st === 12) voice(dest, 980, t, 0.06, "sine", 0.07, 0.002);
    if (st % 4 === 2) hat(dest, t, 0.03);
    if (st === 10 && bar % 2 === 1) for (const [k, f] of [2093, 2637, 3136].entries()) voice(dest, f, t + k * 0.07, 0.3, "sine", 0.018, 0.004);
  } else if (s.drums === "drive") {
    // 탈출: 4박 쿵쿵 + 2·4박 스네어 + 16분 하이햇으로 쫓기는 느낌
    if (st % 4 === 0) kick(dest, t, 0.32);
    if (st === 4 || st === 12) snr(dest, t, 0.07, 0.1, 2000);
    hat(dest, t, st % 2 === 0 ? 0.04 : 0.022);
    if (bar % 4 === 3 && st >= 12) snr(dest, t, 0.04, 0.05, 2600); // 마디 끝 몰아치기
  } else {
    if (st % 2 === 0) hat(dest, t, st % 4 === 2 ? 0.06 : 0.035);
    if (st === 4 || st === 12) voice(dest, 1250, t, 0.05, "sine", 0.07, 0.002); // 우드블록
  }
}

// ───────────────────────── 처음 화면 음악 ─────────────────────────
// 게임 중 곡보다 차분한 스윙 행진. 8마디를 자연스럽게 반복한다

interface TitleTrack {
  name: string;
  bpm: number;
  bars: number;
  vol: number; // 곡의 체감 크기를 맞추는 배율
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

// 경쾌한 스윙 행진: 쿵-짝 튜바, 클라리넷 멜로디, 글로켄 겹치기, 브러시 스네어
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
      song = baseSong;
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
      bgmTimer = window.setInterval(bgmTick, 50);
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
    // 터치 전에도 장치를 만들어 시도한다(자동재생을 막는 웹뷰면 suspended로 남고 첫 터치 때 열린다)
    if (!ctx && createCtx() && !muted && ctx!.state !== "running" && !document.hidden) void ctx!.resume().catch(() => {});
    if (!ctx || !ensureBgmGain()) return;
    if (titleSong && bgmTimer !== null) return;
    const g = bgmGain!;
    const t = ctx.currentTime;
    for (const id of [bgmTimer, bgmFading]) if (id !== null) window.clearInterval(id);
    bgmTimer = bgmFading = null;
    titleSong = MARCH;
    bgmStep = 0;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(Math.min(g.gain.value, 0.0001), t);
    g.gain.linearRampToValueAtTime(TITLE_VOL * titleSong.vol, t + 0.12); // 첫 음부터 들리게(예전 1.5초 페이드는 첫 마디가 거의 안 들렸다)
    bgmNext = t + 0.05;
    bgmTimer = window.setInterval(bgmTick, 50);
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
      song = baseSong;
      bgmStep = mainStep;
    }
  },
  /** 스테이지 곡을 고른다(다음 play부터. 질주 중이 아니면 지금 곡도 바꾼다) */
  setStage(id: string) {
    baseSong = STAGE_SONGS[id] ?? MAIN;
    if (song !== RUSH) song = baseSong;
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

/** 개발용: 처음 화면 곡을 seconds초 렌더링한다(들어 보기·파일 저장용). 끝 2초는 페이드아웃 */
export async function renderTitleBgm(seconds = 30, rate = 44100): Promise<AudioBuffer> {
  const tr = MARCH;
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
