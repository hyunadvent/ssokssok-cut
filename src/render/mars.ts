import * as THREE from "three";
import type { Theme } from "../game/themes";
import { toon } from "./characters";
import { floorPool, glowCard, hazardTexture, lcg, nudge, plateTexture, upArrow, vp } from "./escape";
import { BLOCK, GEO, LANE, basic, canvasTex, glow, hex, put, shade, stanchions, toonMap, type SceneLight, type Style } from "./scenery";

/**
 * 4스테이지 화성 배경. 줄은 사막 → 바위 협곡 → 얼음 지대 → 화성 기지 순으로 바뀌고, 구역 안에서도 변형(v)이 조금씩 다르다.
 * 어느 구역이든 길 안내등·태양광판·거주 돔 같은 기지 시설이 섞여 있어 '기지로 가는 길'로 읽힌다.
 * - desert: 살굿빛 낮 하늘, 모래 언덕, 태양광판, 탐사 로버, 보급 상자 (v0 착륙장 / v1 높은 언덕 / v2 모래 폭풍)
 * - rock: 층층 붉은 절벽, 바위 아치, 구덩이, 굴착기 (v2 빛나는 수정)
 * - ice: 푸른 얼음 기둥, 눈 더미, 둥근 얼음집, 난로등 (v2 오로라)
 * - base: 거주 돔, 유리 온실, 산소 탱크, 접시 안테나, 통로관 (v3 정문 앞, 가장 밝다)
 *
 * scenery.ts와 서로 가져다 쓰므로, 이 파일의 최상위 코드에서는 scenery 값을 쓰지 않는다(함수 안에서만).
 */
export type MarsKind = "desert" | "rock" | "ice" | "base";

export interface MarsTex {
  /** 먼 지평선 실루엣(양 끝 높이가 같아 이어 붙여도 맞는다) */
  ridges: THREE.CanvasTexture[];
  solar: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  signs: THREE.CanvasTexture[];
  stripe: THREE.CanvasTexture;
  cliff?: THREE.CanvasTexture;
  aurora?: THREE.CanvasTexture;
}

const LAMP = 0xffc070; // 길 안내등
const CYAN = 0x6ae8ff; // 기지 불빛·얼음
const CRYSTAL = 0xc08aff; // 수정

/** 테마 id(marsrock2 등)가 화성 줄이면 종류와 변형 번호 */
export function marsOf(id: string): { kind: MarsKind; v: number } | null {
  const m = /^mars(desert|rock|ice|base)(\d*)$/.exec(id);
  return m ? { kind: m[1] as MarsKind, v: m[2] ? Math.min(3, Number(m[2]) - 1) : 0 } : null;
}

// ───────── 조명·스타일 ─────────

export function marsLight(id: MarsKind, v = 0): SceneLight {
  const day = { fogNear: 11, fogFar: 25, exposure: 1 };
  if (id === "desert") {
    // 모래 폭풍: 안개가 가깝고 누렇다
    if (v >= 2) return { ...day, fogNear: 9, fogFar: 21, hemiSky: 0xffdcb0, hemiGround: 0x9a5a3a, hemi: 1.5, sun: 1.0, sunColor: 0xffc890, fill: 0.6, fillColor: 0xffe0c0, fog: 0xc88450 };
    return { ...day, hemiSky: 0xffeedd, hemiGround: 0xb8765a, hemi: 1.5, sun: 1.45, sunColor: 0xffe4c0, fill: 0.55, fillColor: 0xd8e8ff, fog: v === 1 ? 0xe0a478 : 0xeab88e };
  }
  if (id === "rock") {
    if (v >= 2) return { ...day, hemiSky: 0xe8c8ff, hemiGround: 0x4a2a3a, hemi: 1.45, sun: 0.9, sunColor: 0xffb890, fill: 0.85, fillColor: 0xc0a0ff, fog: 0x4a2c44, glow: 3 };
    return { ...day, hemiSky: 0xffdcc4, hemiGround: 0x7a4030, hemi: 1.45, sun: 1.25, sunColor: 0xffcf9a, fill: 0.6, fillColor: 0xc8d4ff, fog: v === 1 ? 0xb8745a : 0xc88468 };
  }
  if (id === "ice") {
    if (v >= 2) return { ...day, hemiSky: 0xc8e4ff, hemiGround: 0x3a4a78, hemi: 1.5, sun: 0.85, sunColor: 0xd8f0ff, fill: 0.85, fillColor: 0x9affd8, fog: 0x24345a, glow: 3.2 };
    return { ...day, hemiSky: 0xf4faff, hemiGround: 0x9ab4d0, hemi: 1.45, sun: 1.2, sunColor: 0xfff0e0, fill: 0.6, fillColor: 0xb8dcff, fog: v === 1 ? 0xa8c8e4 : 0xc8d4e4 };
  }
  // 기지: 해 질 녘(화성의 노을은 푸르다). 정문에 가까울수록 시설 불빛으로 밝다
  if (v >= 3) return { ...day, hemiSky: 0xe8f2ff, hemiGround: 0x6a4a50, hemi: 1.6, sun: 1.0, sunColor: 0xffe8d0, fill: 0.8, fillColor: 0xa8dcff, fog: 0x4a4a6a, glow: 3.4 };
  return { ...day, hemiSky: 0xffd8c0, hemiGround: 0x5a3440, hemi: 1.48, sun: 1.0, sunColor: 0xffc8a0, fill: 0.8, fillColor: 0xa0c8ff, fog: vp(v, [0x8a5a58, 0x6a5060, 0x5a4458]), glow: 3 };
}

export function marsStyle(id: MarsKind, light: SceneLight, v = 0): Style {
  const base = { kind: "mars" as const, mars: id, marsV: v, ground: "mars" as const, night: false, window: "none" as const, light, walls: [0x8a4a34], awnings: [0xff8a3c], names: ["화성 기지"] };
  if (id === "desert")
    return {
      ...base,
      lane: vp(v, [0xd8a078, 0xcf9268, 0xb87c54]),
      laneEdge: 0xffffff,
      side: vp(v, [0xc87448, 0xbc663c, 0xa85a34]),
      sideLine: 0x8a4424,
      spot: 0xff8a3c,
      trims: [0xff8a3c, 0xf2f2f2, 0x3a8cff],
      belt: 0xff8a3c,
      particles: { shape: "dot", colors: [0xffe0b8, 0xe8a878, 0xd88a58], size: v >= 2 ? 0.12 : 0.06, fall: v >= 2 ? 0.25 : 0.05, sway: v >= 2 ? 2.4 : 0.6 },
    };
  if (id === "rock")
    return {
      ...base,
      lane: vp(v, [0xb07a60, 0xa87058, 0x6a5068]),
      laneEdge: 0xffc83c,
      side: vp(v, [0x9a4e34, 0x8e4830, 0x4e3040]),
      sideLine: 0x5a2a1c,
      spot: 0xffb43c,
      trims: [0xffc83c, 0xf2f2f2, 0xff6a3c],
      belt: 0xffc83c,
      particles: v >= 2 ? { shape: "sparkle", colors: [0xd8a8ff, 0xffffff, 0x9ae8ff], size: 0.09, fall: -0.05, sway: 0.2 } : { shape: "dot", colors: [0xe8a888, 0xc87858], size: 0.06, fall: 0.08, sway: 0.5 },
    };
  if (id === "ice")
    return {
      ...base,
      lane: vp(v, [0xb8c8dc, 0xa4bcd8, 0x6880a8]),
      laneEdge: 0xff8a3c,
      side: vp(v, [0xe4eef8, 0xd4e6f6, 0x8aa4cc]),
      sideLine: 0x9ab8d8,
      spot: 0x5ad0ff,
      trims: [0xff8a3c, 0xffffff, 0x5ad0ff],
      belt: 0xff8a3c,
      particles: { shape: "dot", colors: [0xffffff, 0xe8f4ff, 0xc8e4ff], size: 0.08, fall: 0.35, sway: 0.6 },
    };
  return {
    ...base,
    lane: vp(v, [0x8a8c98, 0x90949e, 0x868a98, 0xa8aebc]),
    laneEdge: 0x6ae8ff,
    side: vp(v, [0x9a5438, 0x8e5038, 0x84483a, 0x7a4a44]),
    sideLine: 0x5a2e24,
    spot: 0x5ad0ff,
    trims: [0x6ae8ff, 0xffffff, 0xff8a3c],
    belt: 0x3ab0e0,
    particles: { shape: "sparkle", colors: [0xffffff, 0x9fe8ff, 0xffd8a8], size: 0.07, fall: -0.05, sway: 0.2 },
  };
}

// ───────── 텍스처 ─────────

/** 먼 지평선: 구역마다 언덕·탁자 바위·얼음 봉우리·기지 돔 */
function ridgeTexture(kind: MarsKind, v: number, seed: number): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  return canvasTex(W, H, (x) => {
    x.clearRect(0, 0, W, H);
    const r = lcg(seed);
    const fog = marsLight(kind, v).fog;
    const far = hex(shade(fog, -0.12));
    const near = hex(shade(fog, -0.26));
    const hill = (h0: number, amp: number, col: string, ph: number) => {
      x.fillStyle = col;
      x.beginPath();
      x.moveTo(0, H);
      for (let px = 0; px <= W; px += 4) {
        const t = px / W;
        x.lineTo(px, h0 - Math.sin(Math.PI * t) * amp * (0.75 + 0.25 * Math.sin(t * 9 + ph)));
      }
      x.lineTo(W, H);
      x.fill();
    };
    if (kind === "rock") {
      // 탁자 바위
      x.fillStyle = far;
      for (const [cx, w, h] of [[70, 46, 130], [170, 60, 160]]) {
        const hh = h * (0.8 + r() * 0.35);
        x.beginPath();
        x.moveTo(cx - w * 1.25, H);
        x.lineTo(cx - w * 0.8, H - hh);
        x.lineTo(cx + w * 0.8, H - hh);
        x.lineTo(cx + w * 1.25, H);
        x.fill();
      }
      hill(200, 40, near, r() * 6);
    } else if (kind === "ice") {
      for (let k = 0; k < 7; k++) {
        const cx = 20 + k * 36;
        const h = 70 + r() * 110;
        x.fillStyle = k % 2 ? far : near;
        x.beginPath();
        x.moveTo(cx - 30, H);
        x.lineTo(cx, H - h);
        x.lineTo(cx + 30, H);
        x.fill();
        x.fillStyle = "rgba(255,255,255,0.75)";
        x.beginPath();
        x.moveTo(cx - 9, H - h * 0.7);
        x.lineTo(cx, H - h);
        x.lineTo(cx + 9, H - h * 0.7);
        x.fill();
      }
    } else {
      hill(170, 70, far, r() * 6);
      hill(214, 34, near, r() * 6);
      // 멀리 보이는 기지 돔과 불 켜진 창
      if (kind === "base" || seed % 2 === 0) {
        const n = kind === "base" ? 3 : 1;
        for (let k = 0; k < n; k++) {
          const cx = 60 + k * 66 + r() * 16;
          const rad = kind === "base" ? 26 + r() * 14 : 16;
          x.fillStyle = "#e8eaf0";
          x.beginPath();
          x.arc(cx, 200, rad, Math.PI, 0);
          x.fill();
          x.fillStyle = "#7ae8ff";
          for (let j = -1; j <= 1; j++) x.fillRect(cx + j * rad * 0.5 - 3, 188, 6, 6);
        }
        x.fillStyle = near;
        x.fillRect(0, 199, W, H);
      }
    }
  });
}

/** 층층이 쌓인 붉은 절벽(v2는 보랏빛) */
function cliffTexture(v: number, ice: boolean): THREE.CanvasTexture {
  return canvasTex(256, 256, (x, W, H) => {
    const r = lcg(17 + v);
    const cols = ice ? [0x9cc8ec, 0xb8dcf6, 0x84b6e2, 0xd0eafc] : v >= 2 ? [0x6a3c50, 0x7c4a60, 0x58324a, 0x8a586c] : [0xa4512f, 0xb9623b, 0x8c4227, 0xc97a4e];
    let y = 0;
    let k = 0;
    while (y < H) {
      const h = 12 + r() * 26;
      x.fillStyle = hex(cols[k++ % cols.length]);
      x.beginPath();
      x.moveTo(0, y);
      for (let px = 0; px <= W; px += 32) x.lineTo(px, y + (px === 0 || px === W ? 0 : (r() - 0.5) * 9));
      x.lineTo(W, H);
      x.lineTo(0, H);
      x.fill();
      y += h;
    }
    x.strokeStyle = ice ? "rgba(255,255,255,0.6)" : "rgba(50,18,12,0.35)";
    x.lineWidth = 3;
    for (let j = 0; j < 9; j++) {
      let px = 20 + r() * (W - 40);
      let py = r() * H * 0.7;
      x.beginPath();
      x.moveTo(px, py);
      for (let s = 0; s < 3; s++) x.lineTo((px += (r() - 0.5) * 24), (py += 14 + r() * 22));
      x.stroke();
    }
  });
}

function solarTexture(): THREE.CanvasTexture {
  return canvasTex(128, 96, (x, W, H) => {
    x.fillStyle = "#e4e8f0";
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const g = x.createLinearGradient(i * 31, j * 31, i * 31 + 30, j * 31 + 30);
        g.addColorStop(0, "#3a6ad8");
        g.addColorStop(1, "#1a2f7a");
        x.fillStyle = g;
        x.fillRect(4 + i * 31, 3 + j * 31, 27, 27);
      }
  });
}

function crateTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = "#e8eaf0";
    x.fillRect(0, 0, W, H);
    x.fillStyle = "#ff8a3c";
    x.fillRect(0, 48, W, 32);
    x.strokeStyle = "#8a90a0";
    x.lineWidth = 8;
    x.strokeRect(4, 4, W - 8, H - 8);
    x.fillStyle = "#ffffff";
    x.font = "700 24px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("산소", W / 2, 65);
  });
}

function auroraTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x, W, H) => {
    x.clearRect(0, 0, W, H);
    for (let px = 0; px < W; px += 2) {
      const t = px / W;
      const y0 = 70 + Math.sin(t * Math.PI * 2) * 26;
      const len = 120 + Math.sin(t * Math.PI * 8) * 26;
      const g = x.createLinearGradient(0, y0 + len, 0, y0 - 40);
      g.addColorStop(0, "rgba(80,255,190,0)");
      g.addColorStop(0.25, "rgba(90,255,200,0.75)");
      g.addColorStop(1, "rgba(150,110,255,0)");
      x.fillStyle = g;
      x.fillRect(px, y0 - 40, 2, len + 40);
    }
  });
}

export function* marsTextures(kind: MarsKind, v = 0): Generator<void, MarsTex> {
  const ridges = [ridgeTexture(kind, v, 101), ridgeTexture(kind, v, 202)];
  yield;
  const left = { desert: vp(v, ["기지까지 9km", "기지까지 8km", "기지까지 7km"]), rock: vp(v, ["기지까지 6km", "기지까지 5km", "기지까지 4km"]), ice: vp(v, ["기지까지 3km", "기지까지 2km", "기지까지 1km"]), base: vp(v, ["외곽 구역", "온실 구역", "산소 구역", "정문 바로 앞"]) }[kind];
  const signs = [
    plateTexture("화성 기지", left, 384, 150, "#1c2a4a", "#ffffff", "#6ae8ff"),
    plateTexture("기지 정원 1,000명", "선착순 입장 · 새치기 금지", 448, 150, "#c8402a", "#ffffff", "#ffd84a"),
  ];
  yield;
  const tex: MarsTex = { ridges, signs, solar: solarTexture(), crate: crateTexture(), stripe: hazardTexture("#1e1c1a", "#ffc83c") };
  yield;
  if (kind === "rock" || kind === "ice") tex.cliff = cliffTexture(v, kind === "ice");
  if (kind === "ice" && v >= 2) tex.aurora = auroraTexture();
  return tex;
}

/** 바닥: 물결 진 모래 / 갈라진 바위 / 금 간 얼음 / 붉은 흙 위 기지 포장길. 가운데 줄은 다져진 길과 안내선 */
export function marsGroundTexture(st: Style, groundW: number, tile: number): THREE.CanvasTexture {
  const PX = 64;
  const W = groundW * PX;
  const H = Math.round(tile * PX);
  const X = (u: number) => (u + groundW / 2) * PX;
  const L0 = X(-LANE + 0.04);
  const LW = (LANE - 0.04) * 2 * PX;
  return canvasTex(
    W,
    H,
    (x) => {
      const r = lcg(st.lane);
      x.fillStyle = hex(st.side);
      x.fillRect(0, 0, W, H);
      const ice = st.mars === "ice";
      if (st.mars === "desert") {
        // 바람이 만든 모래 물결(세로로 이어지게 사인 한 주기)
        x.lineWidth = 5;
        for (let k = 0; k < 14; k++) {
          const y0 = (k / 14) * H;
          x.strokeStyle = hex(shade(st.side, k % 2 ? 0.14 : -0.12));
          x.beginPath();
          for (let px = 0; px <= W; px += 16) x.lineTo(px, y0 + Math.sin(px * 0.018 + k) * 8);
          x.stroke();
        }
      } else {
        // 얼룩과 금
        for (let k = 0; k < 90; k++) {
          x.fillStyle = hex(shade(st.side, (r() - 0.5) * (ice ? 0.22 : 0.28)));
          x.beginPath();
          x.ellipse(r() * W, 20 + r() * (H - 40), 10 + r() * 34, 6 + r() * 14, 0, 0, Math.PI * 2);
          x.fill();
        }
        x.strokeStyle = ice ? "rgba(255,255,255,0.9)" : "rgba(50,20,14,0.45)";
        x.lineWidth = ice ? 3 : 2;
        for (let k = 0; k < 16; k++) {
          let px = r() * W;
          let py = r() * H * 0.7;
          x.beginPath();
          x.moveTo(px, py);
          for (let s = 0; s < 4; s++) x.lineTo((px += (r() - 0.5) * 70), (py += 8 + r() * 20));
          x.stroke();
        }
      }
      // 작은 돌과 그림자
      for (let k = 0; k < 110; k++) {
        const px = r() * W;
        const py = 8 + r() * (H - 16);
        const s = 2 + r() * 4;
        x.fillStyle = "rgba(40,16,14,0.3)";
        x.beginPath();
        x.ellipse(px + 2, py + 2, s * 1.3, s, 0, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = hex(shade(ice ? 0xffffff : st.side, ice ? 0 : 0.22));
        x.beginPath();
        x.ellipse(px, py, s * 1.2, s * 0.9, 0, 0, Math.PI * 2);
        x.fill();
      }
      // 가운데 줄: 다져진 길(기지는 금속 판)
      x.fillStyle = hex(st.lane);
      x.fillRect(L0, 0, LW, H);
      if (st.mars === "base") {
        x.strokeStyle = hex(shade(st.lane, -0.2));
        x.lineWidth = 3;
        for (let py = 0; py < H; py += H / 4) x.strokeRect(L0 + 2, py, LW - 4, H / 4);
        x.fillStyle = hex(shade(st.lane, -0.3));
        for (let py = 0; py < H; py += H / 4) for (const dx of [14, LW - 14]) for (const dy of [12, H / 4 - 12]) x.fillRect(L0 + dx - 2, py + dy - 2, 5, 5);
      } else {
        for (let k = 0; k < 130; k++) {
          x.fillStyle = hex(shade(st.lane, (r() - 0.5) * 0.16));
          x.beginPath();
          x.ellipse(L0 + 8 + r() * (LW - 16), 6 + r() * (H - 12), 4 + r() * 10, 3 + r() * 5, 0, 0, Math.PI * 2);
          x.fill();
        }
        // 로버 바퀴 자국
        x.fillStyle = hex(shade(st.lane, -0.14));
        for (const u of [-0.62, 0.62]) for (let py = 4; py < H; py += H / 26) x.fillRect(X(u) - 8, py, 16, H / 60);
      }
      x.fillStyle = hex(st.laneEdge);
      for (const u of [-LANE + 0.12, LANE - 0.12]) for (let py = 0; py < H; py += H / 6) x.fillRect(X(u) - 4, py, 8, st.mars === "base" ? H / 6 : H / 10);
      x.fillStyle = "rgba(255,255,255,0.35)";
      for (let k = 0; k < 2; k++) for (const u of [-0.72, 0.72]) upArrow(x, X(u), (k + 0.5) * (H / 2), 12);
    },
    true,
  );
}

// ───────── 소품 ─────────

type B = THREE.Group;
const WHITE = 0xeef0f4;

/** 돌무더기 */
function rocks(b: B, x: number, z: number, r: () => number, c: number, n = 3) {
  for (let k = 0; k < n; k++) {
    const s = 0.14 + r() * 0.28;
    put(b, GEO.ballLo, toon(shade(c, (r() - 0.5) * 0.24)), [x + (r() - 0.5) * 0.6, s * 0.45, z + (k - (n - 1) / 2) * 0.45], [s * 1.25, s, s], [0, r() * 3, 0]);
  }
}

/** 모래 언덕(납작한 공). 이웃 블록과 겹쳐 능선처럼 이어진다 */
function dune(b: B, s: number, r: () => number, c: number, h: number) {
  put(b, GEO.ball, toon(c), [s * (4.6 + r() * 0.4), -0.15, (r() - 0.5) * 0.8], [1.9, h * (0.8 + r() * 0.4), 2.3]);
  put(b, GEO.ball, toon(shade(c, -0.1)), [s * 6.6, -0.2, (r() - 0.5) * 1.2], [2.4, h * 1.5, 2.6]);
}

/** 길 안내등: 낮은 기둥 끝에 켜진 등 */
function guideLamp(b: B, x: number, z: number, c = LAMP) {
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.35, z], [0.035, 0.7, 0.035]);
  put(b, GEO.cylLo, toon(WHITE), [x, 0.72, z], [0.09, 0.05, 0.09]);
  put(b, GEO.ballLo, basic(c), [x, 0.8, z], [0.075, 0.085, 0.075]);
  glowCard(b, x, 0.82, z + 0.05, 0.9, c, 0.5);
}

/** 태양광판(줄 쪽으로 비스듬히) */
function solarPanel(b: B, x: number, z: number, s: number, T: MarsTex) {
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.45, z], [0.05, 0.9, 0.05]);
  put(b, GEO.box, toon(WHITE), [x, 0.93, z], [1.15, 0.05, 0.9], [0.55, -s * 0.35, 0]);
  put(b, GEO.plane, toonMap(T.solar, { emissive: 0.2 }), [x, 0.966, z + 0.014], [1.08, 0.83, 1], [0.55 - Math.PI / 2, 0, s * 0.35]);
}

/** 여섯 바퀴 탐사 로버: 둥근 몸통 + 목에 달린 눈 두 개 */
function rover(b: B, x: number, z: number, s: number) {
  put(b, GEO.box, toon(WHITE), [x, 0.42, z], [0.7, 0.26, 1.0]);
  put(b, GEO.box, toon(0xff8a3c), [x, 0.42, z], [0.72, 0.07, 1.02]);
  put(b, GEO.box, toon(0x2a4a9a), [x, 0.57, z + 0.12], [0.66, 0.04, 0.7]);
  const tire = toon(0x2a2a32);
  for (const dx of [-0.42, 0.42]) for (const dz of [-0.38, 0, 0.38]) put(b, GEO.cylLo, tire, [x + dx, 0.17, z + dz], [0.17, 0.14, 0.17], [0, 0, Math.PI / 2]);
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.78, z + 0.32], [0.035, 0.45, 0.035]);
  put(b, GEO.box, toon(WHITE), [x, 1.05, z + 0.32], [0.36, 0.18, 0.18], [0, -s * 0.6, 0]);
  for (const d of [-0.09, 0.09]) {
    const p = nudge(x + d * Math.cos(-s * 0.6), 1.05, z + 0.32 + s * d * 0.56, -s * 0.6, 0.095);
    put(b, GEO.ballLo, basic(0x1a2438), p, 0.065);
    put(b, GEO.ballLo, basic(CYAN), [p[0], p[1] + 0.02, p[2] + 0.045], 0.025);
  }
}

/** 보급 상자 더미 */
function crates(b: B, x: number, z: number, T: MarsTex) {
  const m = toonMap(T.crate);
  put(b, GEO.box, m, [x, 0.3, z - 0.3], 0.6, [0, 0.15, 0]);
  put(b, GEO.box, m, [x + 0.05, 0.27, z + 0.42], 0.54, [0, -0.25, 0]);
  put(b, GEO.box, m, [x, 0.82, z - 0.25], 0.44, [0, 0.4, 0]);
}

/** 표지판(다리 둘) */
function sign(b: B, x: number, z: number, s: number, tex: THREE.Texture, w = 1.2) {
  const ry = -s * 0.85;
  for (const d of [-0.4, 0.4]) {
    const [px, , pz] = nudge(x, 0, z, ry + Math.PI / 2, d);
    put(b, GEO.cylLo, toon(0x8a90a0), [px, 0.7, pz], [0.03, 1.4, 0.03]);
  }
  put(b, GEO.box, toon(WHITE), nudge(x, 1.4, z, ry, -0.03), [w + 0.06, 0.5, 0.04], [0, ry, 0]);
  put(b, GEO.plane, toonMap(tex, { emissive: 0.35 }), [...nudge(x, 1.4, z, ry, 0.002)], [w, 0.44, 1], [0, ry, 0]);
}

/** 거주 돔: 흰 반구 + 둘레 창 + 문. 크기 R */
function habDome(b: B, x: number, z: number, R: number, s: number, accent = 0xff8a3c) {
  put(b, GEO.cyl, toon(0xc8ccd6), [x, 0.15, z], [R * 1.08, 0.3, R * 1.08]);
  put(b, GEO.ball, toon(WHITE), [x, 0.28, z], [R, R * 0.92, R]);
  put(b, GEO.cyl, toon(accent), [x, 0.36, z], [R * 1.012, 0.09, R * 1.012]);
  for (const a of [-0.9, -0.3, 0.9, 1.5]) {
    const yaw = -s * (Math.PI / 2) + a * 0.9;
    const rr = R * 0.9;
    put(b, GEO.ballLo, basic(0xffe2a0), [x + Math.sin(yaw) * rr, 0.28 + R * 0.4, z + Math.cos(yaw) * rr], [R * 0.13, R * 0.13, R * 0.13]);
  }
  // 줄 쪽 출입문
  put(b, GEO.box, toon(0x8a90a0), [x - s * R * 0.92, 0.5, z + 0.1], [R * 0.34, 0.9, 0.7]);
  put(b, GEO.box, basic(CYAN), [x - s * (R * 1.1), 0.46, z + 0.1], [0.02, 0.62, 0.4]);
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.3 + R * 0.92 + 0.25, z], [0.025, 0.6, 0.025]);
  put(b, GEO.ballLo, basic(0xff4a3a), [x, 0.3 + R * 0.92 + 0.56, z], 0.06);
}

/** 유리 온실: 반투명 돔 안 초록 식물 */
function greenhouse(b: B, x: number, z: number, R: number) {
  put(b, GEO.cyl, toon(0xc8ccd6), [x, 0.12, z], [R * 1.05, 0.24, R * 1.05]);
  put(b, GEO.disc, toon(0x5a3a28), [x, 0.25, z], R * 0.96, [-Math.PI / 2, 0, 0]);
  const leaf = [0x4ab84a, 0x6ad05a, 0x38a060];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const rr = k ? R * 0.55 : 0;
    const h = k ? 0.32 : 0.6;
    put(b, GEO.cone, toon(leaf[k % 3]), [x + Math.sin(a) * rr, 0.25 + h / 2, z + Math.cos(a) * rr], [0.2, h, 0.2]);
    if (k % 2) put(b, GEO.ballLo, toon(0xff5a4a), [x + Math.sin(a) * (rr + 0.12), 0.42, z + Math.cos(a) * (rr + 0.12)], 0.065);
  }
  put(b, GEO.ball, basic(0xb8f0ff, { opacity: 0.26 }), [x, 0.24, z], [R, R * 0.95, R]);
  for (const ry of [0, Math.PI / 3, -Math.PI / 3]) put(b, GEO.torus, toon(WHITE), [x, 0.24, z], [R, R * 0.95, R * 0.5], [0, ry, 0]);
}

/** 산소 탱크 두 개 + 관 */
function oxygenTanks(b: B, x: number, z: number) {
  for (const [dz, c] of [[-0.45, WHITE], [0.45, 0x9ad8f0]] as const) {
    put(b, GEO.cyl, toon(c), [x, 0.75, z + dz], [0.36, 1.1, 0.36]);
    put(b, GEO.ball, toon(c), [x, 1.3, z + dz], [0.36, 0.24, 0.36]);
    put(b, GEO.cyl, toon(0x3a8cff), [x, 0.75, z + dz], [0.366, 0.16, 0.366]);
    put(b, GEO.cyl, toon(0x6a7080), [x, 0.1, z + dz], [0.4, 0.2, 0.4]);
  }
  put(b, GEO.cylLo, toon(0xff8a3c), [x, 1.62, z], [0.045, 0.9, 0.045], [Math.PI / 2, 0, 0]);
}

/** 접시 안테나 */
function dish(b: B, x: number, z: number, s: number) {
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.6, z], [0.08, 1.2, 0.08]);
  put(b, GEO.cylLo, toon(0x6a7080), [x, 0.08, z], [0.3, 0.16, 0.3]);
  put(b, GEO.ball, toon(WHITE), [x, 1.5, z], [0.62, 0.62, 0.16], [-0.5, -s * 0.6, 0]);
  put(b, GEO.ballLo, basic(0xff6a4a), [x - s * 0.24, 1.72, z + 0.34], 0.06);
}

/** 길을 따라 놓인 통로관 */
function tube(b: B, x: number, y = 0.55) {
  put(b, GEO.cyl, toon(WHITE), [x, y, 0], [0.42, BLOCK + 0.01, 0.42], [Math.PI / 2, 0, 0]);
  put(b, GEO.torus, toon(0xff8a3c), [x, y, BLOCK / 2 - 0.02], [0.44, 0.44, 0.8]);
  for (const dz of [-0.65, 0.65]) put(b, GEO.ballLo, basic(0xffe2a0), [x - Math.sign(x) * 0.36, y + 0.12, dz], [0.12, 0.13, 0.2]);
}

/** 수정 무더기 */
function crystals(b: B, x: number, z: number, r: () => number, c: number, k = 1) {
  for (let i = 0; i < 4; i++) {
    const h = (0.4 + r() * 0.7) * k;
    put(b, GEO.pyramid, i % 2 ? basic(shade(c, 0.35)) : toon(c), [x + (r() - 0.5) * 0.5, h / 2 - 0.03, z + (r() - 0.5) * 0.7], [0.13 * k, h, 0.13 * k], [(r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5]);
  }
}

/** 구덩이: 어두운 바닥 + 둘레 흙 테 */
function crater(b: B, x: number, z: number, R: number, c: number) {
  put(b, GEO.torus, toon(shade(c, 0.12)), [x, 0.02, z], [R, R, R * 1.6], [-Math.PI / 2, 0, 0]);
  put(b, GEO.disc, toon(shade(c, -0.35)), [x, 0.03, z], R * 0.96, [-Math.PI / 2, 0, 0]);
  put(b, GEO.disc, toon(shade(c, -0.5)), [x, 0.035, z - R * 0.1], R * 0.6, [-Math.PI / 2, 0, 0]);
}

/** 굴착기: 삼각대 + 드릴 */
function drill(b: B, x: number, z: number, T: MarsTex) {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    put(b, GEO.cylLo, toon(0xffc83c), [x + Math.sin(a) * 0.28, 0.8, z + Math.cos(a) * 0.28], [0.04, 1.75, 0.04], [-Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32]);
  }
  put(b, GEO.box, toonMap(T.stripe), [x, 1.55, z], [0.4, 0.3, 0.4]);
  put(b, GEO.cylLo, toon(0x8a90a0), [x, 0.85, z], [0.09, 1.2, 0.09]);
  put(b, GEO.cone, toon(0x5a6070), [x, 0.16, z], [0.16, 0.34, 0.16], [Math.PI, 0, 0]);
}

/** 착륙선(블록 7개마다): 다리 넷 + 금박 몸통 + 흰 머리 */
function lander(b: B, s: number) {
  const x = s * 3.7;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    put(b, GEO.cylLo, toon(0x8a90a0), [x + dx * 0.72, 0.45, dz * 0.72], [0.05, 1.1, 0.05], [dz * 0.4, 0, -dx * 0.4]);
    put(b, GEO.cylLo, toon(0x6a7080), [x + dx * 0.92, 0.04, dz * 0.92], [0.2, 0.08, 0.2]);
  }
  put(b, GEO.cone, toon(0x4a4e5a), [x, 0.55, 0], [0.4, 0.5, 0.4]);
  put(b, GEO.cylLo, toon(0xe8b040), [x, 1.15, 0], [0.88, 0.75, 0.88]);
  put(b, GEO.cyl, toon(WHITE), [x, 1.9, 0], [0.66, 0.8, 0.66]);
  put(b, GEO.ball, toon(WHITE), [x, 2.3, 0], [0.66, 0.5, 0.66]);
  put(b, GEO.cyl, toon(0xff8a3c), [x, 1.62, 0], [0.67, 0.12, 0.67]);
  put(b, GEO.ballLo, basic(CYAN), [x - s * 0.5, 2.0, 0.36], [0.17, 0.17, 0.17]);
  put(b, GEO.box, toon(0x8a90a0), [x - s * 1.1, 0.42, 0], [1.1, 0.05, 0.42], [0, 0, s * 0.72]);
}

/** 길 밖에 솟은 바위 아치(블록 7개마다) */
function rockArch(b: B, s: number, c: number) {
  const m = toon(c);
  for (const dz of [-0.95, 0.95]) put(b, GEO.ballLo, m, [s * 3.0, 0.95, dz], [0.55, 1.5, 0.45]);
  put(b, GEO.ballLo, toon(shade(c, 0.1)), [s * 3.0, 2.35, 0], [0.6, 0.48, 1.5]);
  put(b, GEO.ballLo, toon(shade(c, -0.12)), [s * 3.0, 2.75, 0.2], [0.42, 0.26, 0.8]);
}

/** 얼음집: 벽돌 줄 간 둥근 집 + 따뜻한 입구 */
function igloo(b: B, s: number) {
  const x = s * 3.5;
  put(b, GEO.ball, toon(0xeaf6ff), [x, 0, 0], [1.15, 1.2, 1.15]);
  for (const [y, rr] of [[0.35, 1.11], [0.7, 0.95]] as const) put(b, GEO.torus, toon(0xb0d4f0), [x, y, 0], [rr, rr, 0.3], [Math.PI / 2, 0, 0]);
  put(b, GEO.cyl, toon(0xdceefc), [x - s * 1.1, 0.12, 0], [0.45, 0.5, 0.45], [0, 0, Math.PI / 2]);
  put(b, GEO.disc, basic(0xffc070), [x - s * 1.36, 0.14, 0], 0.34, [0, (-s * Math.PI) / 2, 0]);
  floorPool(b, x - s * 1.6, 0, 1.4, LAMP);
}

/** 얼음 기둥 무리 */
function iceSpikes(b: B, x: number, z: number, s: number, r: () => number, k = 1) {
  const cols = [0xa8d8f8, 0xc8eaff, 0x88c0ec];
  for (let i = 0; i < 4; i++) {
    const h = (0.7 + r() * 1.1) * k;
    put(b, GEO.pyramid, toon(cols[i % 3]), [x + s * i * 0.12, h / 2 - 0.05, z + (i - 1.5) * 0.42], [0.2 * k, h, 0.2 * k], [(r() - 0.5) * 0.3, r() * 2, -s * r() * 0.25]);
  }
  put(b, GEO.ballLo, toon(0xffffff), [x, 0.02, z], [0.55 * k, 0.16, 0.85 * k]);
}

/** 정문 앞 대형 기지: 큰 돔과 관제탑(블록 7개마다) */
function bigBase(b: B, s: number, T: MarsTex) {
  habDome(b, s * 4.4, 0, 1.55, s, 0x3a8cff);
  put(b, GEO.cyl, toon(WHITE), [s * 6.3, 1.9, -0.3], [0.4, 3.8, 0.4]);
  put(b, GEO.cyl, toon(0x3a4460), [s * 6.3, 3.8, -0.3], [0.85, 0.5, 0.85]);
  put(b, GEO.cyl, basic(CYAN), [s * 6.3, 3.8, -0.3], [0.86, 0.2, 0.86]);
  put(b, GEO.cyl, toon(WHITE), [s * 6.3, 4.1, -0.3], [0.95, 0.12, 0.95]);
  sign(b, s * 2.1, 0.7, s, T.signs[1], 1.3);
}

// ───────── 블록 ─────────

type Prop = "lamp" | "rover" | "solar" | "crates" | "sign" | "rocks" | "drill" | "crater" | "crystal" | "spikes" | "hab" | "green" | "tanks" | "dish";
const CYCLE: Record<MarsKind, Prop[][]> = {
  desert: [
    ["solar", "rocks", "rover", "sign", "crates"],
    ["rocks", "solar", "crater", "sign", "rover"],
    ["rocks", "crates", "sign", "rocks", "solar"],
  ],
  rock: [
    ["rocks", "drill", "rocks", "sign", "rover"],
    ["crater", "rocks", "sign", "drill", "crates"],
    ["crystal", "rocks", "crystal", "sign", "drill"],
  ],
  ice: [
    ["spikes", "crates", "sign", "spikes", "rover"],
    ["spikes", "spikes", "solar", "sign", "crates"],
    ["spikes", "sign", "crystal", "spikes", "rover"],
  ],
  base: [
    ["solar", "dish", "crates", "sign", "hab"],
    ["green", "crates", "green", "sign", "rover"],
    ["tanks", "dish", "tanks", "sign", "solar"],
    ["hab", "sign", "green", "tanks", "dish"],
  ],
};

export function* marsBlockJob(b: B, st: Style, i: number, T: MarsTex, r: () => number): Generator<void, void> {
  const kind = st.mars ?? "desert";
  const v = st.marsV ?? 0;
  if (kind === "base") stanchions(b, st);
  const land = i % 7 === 3;
  const ground = st.side;
  for (const s of [-1, 1]) {
    const side = s > 0 ? 1 : 0;
    // 먼 지평선
    const ridge = T.ridges[(i + side) % T.ridges.length];
    put(b, GEO.plane, basic(0xffffff, { map: ridge, alphaTest: 0.5 }), [s * 8.6, 1.9, 0], [BLOCK + 0.01, 3.9, 1], [0, (-s * Math.PI) / 2, 0]);
    // 길 안내등은 어느 구역에나 이어진다(기지로 가는 길)
    if (kind !== "base" && (i + side) % 2 === 0) guideLamp(b, s * (LANE + 0.12), BLOCK / 2, kind === "ice" ? CYAN : LAMP);
    yield;
    // 옆 지형
    if (kind === "desert") dune(b, s, r, shade(ground, 0.06), vp(v, [0.7, 1.3, 1.0]));
    else if (kind === "rock" || (kind === "ice" && v === 1)) {
      if (!land) {
        const h = 2.4 + ((i * 7 + side * 3) % 3) * 0.35;
        put(b, GEO.box, toonMap(T.cliff!, { emissive: 0.12 }), [s * 3.75, h / 2, 0], [1.2, h, BLOCK + 0.01], [0, 0, -s * 0.12]);
        put(b, GEO.box, toon(kind === "ice" ? 0xf6fbff : shade(ground, 0.12)), [s * 5.0, h - 0.02, 0], [2.6, 0.14, BLOCK + 0.01]);
      }
    } else if (kind === "ice") {
      put(b, GEO.ball, toon(0xf2f8ff), [s * 4.4, -0.2, (r() - 0.5) * 0.8], [1.7, 0.9 + r() * 0.5, 2.2]);
      if (v >= 2 && i % 2 === side) put(b, GEO.plane, basic(0xffffff, { map: T.aurora!, additive: true, opacity: 0.8 }), [s * 7.4, 4.6, 0], [BLOCK * 2, 4.2, 1], [0, (-s * Math.PI) / 2, 0]);
    } else if (!land) {
      if (v !== 1) tube(b, s * 3.5);
      else dune(b, s, r, ground, 0.5);
    }
    yield;
    if (land) {
      if (kind === "desert") {
        if (s < 0) lander(b, s);
        else habDome(b, s * 3.9, 0, 1.15, s);
      } else if (kind === "rock") {
        if (s < 0) rockArch(b, s, v >= 2 ? 0x7c4a60 : 0xb9623b);
        else habDome(b, s * 3.6, 0, 1.0, s);
        if (v >= 2) crystals(b, s * 2.0, 0.6, r, CRYSTAL);
      } else if (kind === "ice") {
        if (s < 0) igloo(b, s);
        else habDome(b, s * 3.6, 0, 1.05, s, 0x3a8cff);
      } else if (s < 0) bigBase(b, s, T);
      else greenhouse(b, s * 3.6, 0, 1.25);
      yield;
      continue;
    }
    const cyc = vp(v, CYCLE[kind]);
    const p = cyc[(i + side * 2) % cyc.length];
    const z = (r() - 0.5) * 0.5;
    const rockC = kind === "ice" ? 0xd8ecfa : shade(ground, -0.08);
    if (p === "rover") rover(b, s * 2.2, z, s);
    else if (p === "solar") solarPanel(b, s * 2.15, z, s, T);
    else if (p === "crates") crates(b, s * 2.15, z, T);
    else if (p === "sign") sign(b, s * 2.05, -0.2, s, T.signs[i % 2], i % 2 ? 1.3 : 1.15);
    else if (p === "rocks") rocks(b, s * 2.15, z, r, rockC, 4);
    else if (p === "drill") drill(b, s * 2.2, z, T);
    else if (p === "crater") crater(b, s * 2.35, z, 0.7, ground);
    else if (p === "crystal") {
      crystals(b, s * 2.1, z, r, kind === "ice" ? 0x5ad8f8 : CRYSTAL, 1.25);
      glowCard(b, s * 2.05, 0.6, z + 0.3, 1.5, kind === "ice" ? CYAN : CRYSTAL, 0.45);
    } else if (p === "spikes") iceSpikes(b, s * 2.3, z, s, r);
    else if (p === "hab") habDome(b, s * 2.45, z, 0.72, s);
    else if (p === "green") greenhouse(b, s * 2.35, z, 0.75);
    else if (p === "tanks") oxygenTanks(b, s * 2.2, z);
    else if (p === "dish") dish(b, s * 2.2, z, s);
    if (kind === "base" && v >= 3 && (i + side) % 2 === 0) floorPool(b, s * 1.7, 0, 1.8, CYAN);
    yield;
  }
}

/** 줄 맨 앞 입구: 기지 에어록(둥근 문 + 이름 간판) */
export function marsGate(st: Style, t: Theme): THREE.Group {
  const g = new THREE.Group();
  put(g, GEO.ball, toon(WHITE), [0, 0.2, -1.4], [2.9, 3.0, 1.6]);
  put(g, GEO.box, toon(0xc8ccd6), [0, 1.3, 0], [2.4, 2.6, 0.5]);
  put(g, GEO.torus, toonMap(hazardTexture("#1e1c1a", "#ffc83c")), [0, 1.1, 0.26], [0.95, 0.95, 1]);
  put(g, GEO.disc, basic(0xc8f6ff), [0, 1.1, 0.27], 0.92);
  const pool = new THREE.Mesh(GEO.plane, basic(CYAN, { map: glow(), additive: true, opacity: 0.6 }));
  pool.position.set(0, 0.04, 1.0);
  pool.rotation.x = -Math.PI / 2;
  pool.scale.set(2.8, 2.6, 1);
  g.add(pool);
  put(g, GEO.plane, basic(0xffffff, { map: plateTexture(t.name, t.arrivalTitle, 640, 176, "#1c2a4a", "#ffffff", hex(st.laneEdge)) }), [0, 2.75, 0.3], [2.8, 0.77, 1]);
  return g;
}
