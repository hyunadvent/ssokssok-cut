import * as THREE from "three";
import type { Theme } from "../game/themes";
import { toon } from "./characters";
import { BLOCK, GEO, LANE, basic, bench, canvasTex, fitText, glow, hex, put, rrect, shade, stanchions, star, toonMap, type SceneLight, type Style } from "./scenery";

/**
 * 3스테이지 지구 탈출 배경. 줄은 도시 → 산 → 비밀 기지 → 우주선 발사장 순으로 바뀌고, 구역 안에서도 변형(v)이 조금씩 다르다.
 * - 운석 경보 도시(city): 불 켜진 빌딩 창문, 운석 경보 전광판·붉은 경광등, 바리케이드·고깔, 버려진 차·킥보드, 속보 전광판, 대피 화살표
 *   (v1 더 붉은 하늘·불씨·대피 차량 많음 / v2 정전: 창 불빛 적고 경광등 많음)
 * - 산길 대피로(mountain): 흙·자갈길, 소나무·바위·비탈, 나무 난간·밧줄, 횃불·랜턴·손전등, 나무 이정표, 먼 능선, 블록 7개마다 터널·출렁다리 입구
 *   (v0 산 초입 숲 / v1 높은 능선 바위 / v2 정상 부근 안개·눈)
 * - 동굴 비밀 기지(bunker): 바위 벽, 강철 지지대, 매달린 작업등, 노랑·검정 경고 띠, 보급품 상자·드럼통·모래주머니, 블록 7개마다 방폭문
 *   (v0 입구 동굴 / v1 깊은 보급 구역 / v2 관제실 근처 모니터 불빛)
 * - 야외 우주선 발사장(launchpad): 콘크리트 활주 구역, 노란 경고선, 철망 펜스, 탐조등 탑, 연료 탱크, 정비 차량, 먼 발사탑, 블록 7개마다 로켓 발사대·탑승 게이트
 *   (v0 외곽 펜스 / v1 정비 구역 / v2 발사탑 가까이 / v3 탑승 직전 밝은 탐조등)
 * - 우주선 제조 시설(factory)·우주선 정거장(spaceport): 예전 줄(지금은 쓰지 않아도 남겨 둔다)
 *
 * 조명은 저승처럼 늘 같은 밤(새 조명 없이 안개·반구광·emissive·가산 혼합 빛 판으로 분위기를 낸다).
 * 빛 번짐 판은 같은 색·세기끼리 블록 안에서 합쳐지므로, 테마마다 빛 색을 몇 가지로만 쓴다.
 *
 * scenery.ts와 서로 가져다 쓰므로, 이 파일의 최상위 코드에서는 scenery 값을 쓰지 않는다(함수 안에서만).
 */

export type EscKind = "city" | "mountain" | "bunker" | "launchpad" | "factory" | "spaceport";

/** 테마 id 앞부분(끝 숫자를 뗀 것) → 종류 */
const ESC_BASE = new Map<string, EscKind>([
  ["city", "city"],
  ["mountain", "mountain"],
  ["bunker", "bunker"],
  ["launch", "launchpad"],
  ["launchpad", "launchpad"],
  ["factory", "factory"],
  ["spaceport", "spaceport"],
]);

/** 테마 id가 지구 탈출 줄이면 그 종류를 돌려준다(city2·launch3처럼 끝 숫자는 변형이라 뗀다) */
export function escKindOf(id: string): EscKind | null {
  const m = /^([a-z]+)(\d*)$/.exec(id);
  if (!m) return null;
  return ESC_BASE.get(m[1]) ?? null;
}

/** 테마 id의 구역 안 변형 번호. 숫자가 없으면 0, 2면 1, 3이면 2, 4면 3 */
export function escVariantOf(id: string): number {
  const m = /(\d+)$/.exec(id);
  if (!m) return 0;
  return Math.max(0, Math.min(3, Number(m[1]) - 1));
}

export interface EscTex {
  // 도시
  buildings?: THREE.CanvasTexture[];
  warn?: THREE.CanvasTexture;
  news?: THREE.CanvasTexture;
  /** [왼쪽 벽용(앞을 가리키는 화살표가 오른쪽), 오른쪽 벽용] */
  arrows?: THREE.CanvasTexture[];
  /** 사선 경고 띠(도시: 주황·흰 바리케이드, 기지: 노랑·검정) */
  stripe?: THREE.CanvasTexture;
  // 기지
  rock?: THREE.CanvasTexture;
  crates?: THREE.CanvasTexture[];
  door?: THREE.CanvasTexture;
  signs?: THREE.CanvasTexture[];
  // 공장
  walls?: THREE.CanvasTexture[];
  holos?: THREE.CanvasTexture[];
  tank?: THREE.CanvasTexture;
  // 정거장
  windows?: THREE.CanvasTexture[];
  gates?: THREE.CanvasTexture[];
  board?: THREE.CanvasTexture;
  /** 관제실 모니터 화면(기지 v2) */
  screens?: THREE.CanvasTexture[];
  // 산길
  cliff?: THREE.CanvasTexture;
  /** 먼 산 능선(양 끝 높이가 같아 어떤 순서로 이어 붙여도 맞는다) */
  ridges?: THREE.CanvasTexture[];
  /** 나무 이정표 [왼쪽용, 오른쪽용] */
  posts?: THREE.CanvasTexture[];
  // 발사장
  fence?: THREE.CanvasTexture;
  /** 먼 발사탑 실루엣(투명 바탕) */
  towers?: THREE.CanvasTexture[];
}

/** 바닥 그림에 넣는 탐조등 빛의 세기(빛 판으로 깔 때와 같은 밝기로 맞춘 값) */
const POOL_BAKE = 0.55;
/** 카메라 쪽(뒤 위)을 보도록 눕힌 각도: 빛 번짐 판이 납작해 보이지 않게 */
const CAM_TILT = -0.62;
/** 옆에서 줄과 카메라를 함께 보도록 비스듬히 돌린 각도(왼쪽 s=-1이면 +) */
const FACE = 0.85;

// 테마별 빛 번짐 색(같은 색·세기끼리 합쳐지도록 몇 가지로만)
const EMBER = 0xff8a40; // 도시 가로등·불씨
const ALARM = 0xff3a2a; // 경광등
const WORK = 0xffc870; // 기지 작업등
const CYAN = 0x6ae8ff; // 공장·정거장 네온
const SPARK = 0xffe08a; // 용접 불꽃
const TORCH = 0xff9a4a; // 산길 횃불
const LANTERN = 0xffd890; // 랜턴
const FLASH = 0xdce8ff; // 손전등
const FLOOD = 0xeef4ff; // 발사장 탐조등

/** 변형 번호에 맞는 값(배열보다 크면 마지막 값) */
export function vp<T>(v: number, arr: readonly T[]): T {
  return arr[Math.min(v, arr.length - 1)];
}

/** 결정적 난수(텍스처 안에서만 쓴다) */
export function lcg(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ───────── 조명·스타일 ─────────

export function escLight(id: EscKind, v = 0): SceneLight {
  const night = { fogNear: 9, fogFar: 23, exposure: 1, glow: 3 };
  if (id === "mountain") {
    // 산: 하늘이 열려 붉은 운석 빛이 내려앉은 밤 + 차가운 달빛 보조광
    if (v === 1) return { ...night, hemiSky: 0xffa48a, hemiGround: 0x2a2228, hemi: 1.45, sun: 0.85, sunColor: 0xff8a5a, fill: 0.8, fillColor: 0xa0b4ff, fog: 0x2c1a22 };
    // 정상 부근: 옅은 안개·눈빛이 섞인 푸르스름한 밤
    if (v >= 2) return { ...night, hemiSky: 0xdcd8ff, hemiGround: 0x3a3c50, hemi: 1.5, sun: 0.78, sunColor: 0xffb090, fill: 0.88, fillColor: 0xc4d4ff, fog: 0x3e4058, glow: 3.2 };
    return { ...night, hemiSky: 0xffbca2, hemiGround: 0x22302a, hemi: 1.45, sun: 0.8, sunColor: 0xff9a6a, fill: 0.82, fillColor: 0x9ab8ff, fog: 0x1e1e26 };
  }
  if (id === "launchpad") {
    // 야외 발사장: 탐조등 흰빛 + 운석이 물들인 붉은 하늘. 탑승 직전으로 갈수록 밝아진다
    if (v === 1) return { ...night, hemiSky: 0xffd8b0, hemiGround: 0x2e2a2a, hemi: 1.5, sun: 0.85, sunColor: 0xffc890, fill: 0.82, fillColor: 0xa8c0ff, fog: 0x1e1a20 };
    if (v === 2) return { ...night, hemiSky: 0xd4e2ff, hemiGround: 0x283048, hemi: 1.52, sun: 0.85, sunColor: 0xe8f0ff, fill: 0.85, fillColor: 0xffb090, fog: 0x141c30 };
    if (v >= 3) return { ...night, hemiSky: 0xf0f6ff, hemiGround: 0x34405a, hemi: 1.68, sun: 0.95, sunColor: 0xf6faff, fill: 0.9, fillColor: 0xbcd0ff, fog: 0x1e2840, glow: 3.6 };
    return { ...night, hemiSky: 0xffbca0, hemiGround: 0x2a2632, hemi: 1.45, sun: 0.8, sunColor: 0xff9a70, fill: 0.82, fillColor: 0xa8c0ff, fog: 0x1c1826 };
  }
  if (id === "bunker") {
    // 동굴: 따뜻한 작업등 빛 + 서늘한 녹회색 보조광
    if (v === 1) return { ...night, hemiSky: 0xffd8a8, hemiGround: 0x30261e, hemi: 1.4, sun: 0.85, sunColor: 0xffc070, fill: 0.74, fillColor: 0xb4c8b8, fog: 0x15110d };
    // 관제실 근처: 모니터의 차가운 청록빛
    if (v >= 2) return { ...night, hemiSky: 0xd0eaff, hemiGround: 0x26302e, hemi: 1.45, sun: 0.82, sunColor: 0xffd8a0, fill: 0.85, fillColor: 0x7ae8ff, fog: 0x0e161c };
    return { ...night, hemiSky: 0xffe2b8, hemiGround: 0x3a2e24, hemi: 1.45, sun: 0.85, sunColor: 0xffd28e, fill: 0.78, fillColor: 0xbcd8c8, fog: 0x1a140f };
  }
  if (id === "factory") {
    // 공장: 차가운 형광등 빛 + 용접 불꽃 같은 주황 보조광
    return { ...night, hemiSky: 0xd4e6ff, hemiGround: 0x2e3644, hemi: 1.5, sun: 0.85, sunColor: 0xeaf2ff, fill: 0.82, fillColor: 0xffd2a4, fog: 0x131b26 };
  }
  if (id === "spaceport") {
    return { ...night, hemiSky: 0xcceaff, hemiGround: 0x2a3058, hemi: 1.55, sun: 0.8, sunColor: 0xe2f4ff, fill: 0.85, fillColor: 0xdccaff, fog: 0x0a1030 };
  }
  // 도시: 운석 빛에 물든 주황 노을 + 차가운 남색 보조광
  if (v === 1) return { ...night, hemiSky: 0xffa888, hemiGround: 0x42202e, hemi: 1.45, sun: 0.85, sunColor: 0xff7a50, fill: 0.8, fillColor: 0x9aaaf0, fog: 0x3a1822 };
  // 정전: 창 불빛이 꺼져 어둡고 차가운 밤에 붉은 경광등만
  if (v >= 2) return { ...night, hemiSky: 0xc0bce0, hemiGround: 0x2a2238, hemi: 1.38, sun: 0.78, sunColor: 0xe0a0a0, fill: 0.88, fillColor: 0x8a9cff, fog: 0x181828 };
  return { ...night, hemiSky: 0xffc4a4, hemiGround: 0x3a2238, hemi: 1.45, sun: 0.82, sunColor: 0xffa070, fill: 0.85, fillColor: 0xaab8ff, fog: 0x2e1a28 };
}

export function escStyle(id: EscKind, light: SceneLight, v = 0): Style {
  const base = { kind: "esc" as const, esc: id, escV: v, ground: "esc" as const, night: true, window: "none" as const, light, walls: [0x2a2a34], awnings: [0xff6a3d] };
  if (id === "mountain") {
    return {
      ...base,
      lane: vp(v, [0x6a5644, 0x6e6458, 0x76727a]),
      laneEdge: 0xc89a5a,
      side: vp(v, [0x2e3a2a, 0x3a3634, 0x4a4c58]),
      sideLine: 0x222a20,
      spot: 0xffa04a,
      trims: [0xc89a5a, 0x8a6a48, 0xff9a4a],
      names: ["산길 대피로"],
      belt: 0xb8925a,
      // 숲: 재가 조금 / 능선: 불씨가 바람에 많이 / 정상: 눈발
      particles: vp(v, [
        { shape: "dot" as const, colors: [0xff9a5a, 0xd8c0a8, 0x8a7c80], size: 0.07, fall: -0.15, sway: 0.5 },
        { shape: "dot" as const, colors: [0xff8a3c, 0xffb050, 0xff6a3c], size: 0.09, fall: -0.3, sway: 0.9 },
        { shape: "dot" as const, colors: [0xffffff, 0xe8eeff, 0xd0dcff], size: 0.08, fall: 0.35, sway: 0.5 },
      ]),
    };
  }
  if (id === "launchpad") {
    return {
      ...base,
      lane: vp(v, [0x6e6c72, 0x726e6a, 0x6a7080, 0x7a8294]),
      laneEdge: 0xf2c230,
      side: vp(v, [0x4a4850, 0x4e4a48, 0x464c5c, 0x525a6c]),
      sideLine: 0x38363e,
      spot: 0xffc83c,
      trims: [0xf2c230, 0xffffff, 0xff5a3c],
      names: ["방주 1호 탑승 대기선"],
      belt: 0xf2c230,
      particles: vp(v, [
        { shape: "dot" as const, colors: [0xd8c8c0, 0xff9a6a, 0x9a90a0], size: 0.06, fall: -0.1, sway: 0.5 },
        { shape: "sparkle" as const, colors: [0xffd060, 0xffa040, 0xfff0c0], size: 0.08, fall: 0.8, sway: 0.2 },
        { shape: "sparkle" as const, colors: [0xffffff, 0x9fe8ff, 0xffd8a0], size: 0.08, fall: -0.05, sway: 0.2 },
        { shape: "sparkle" as const, colors: [0xffffff, 0xfff4d0, 0xbfe8ff], size: 0.11, fall: -0.08, sway: 0.25 },
      ]),
    };
  }
  if (id === "bunker") {
    return {
      ...base,
      lane: vp(v, [0x3e4248, 0x40403e, 0x34404a]),
      laneEdge: 0xf2c230,
      side: vp(v, [0x4a3e34, 0x443a32, 0x3a3a3a]),
      sideLine: 0x2e261f,
      spot: v >= 2 ? 0x5ae0ff : 0xffc83c,
      trims: [0xf2c230, 0x5a5048, 0x3ad0a0],
      names: [vp(v, ["비밀 기지", "보급 구역", "관제실"])],
      belt: v >= 2 ? 0x3ad0e0 : 0xf2c230,
      particles: vp(v, [
        { shape: "dot" as const, colors: [0xd8c8a8, 0xb8a888, 0xe8dcc0], size: 0.07, fall: 0.08, sway: 0.3 },
        { shape: "dot" as const, colors: [0xd8c8a8, 0xc8b898, 0xe8dcc0, 0xb0a080], size: 0.09, fall: 0.12, sway: 0.35 },
        { shape: "sparkle" as const, colors: [0x7ae8ff, 0xc8f4ff, 0x5ad0a0], size: 0.06, fall: -0.04, sway: 0.2 },
      ]),
    };
  }
  if (id === "factory") {
    return {
      ...base,
      lane: 0x3a5068,
      laneEdge: 0xf2c230,
      side: 0x5a626c,
      sideLine: 0x444b54,
      spot: 0x5ad0ff,
      trims: [0xf2c230, 0x3a8cff, 0xe8e8ec],
      names: ["조립동"],
      belt: 0x3a8cff,
      particles: { shape: "sparkle", colors: [0xffd060, 0xffa040, 0xfff0c0], size: 0.09, fall: 0.9, sway: 0.2 },
    };
  }
  if (id === "spaceport") {
    return {
      ...base,
      lane: 0x24346a,
      laneEdge: 0x6ae8ff,
      side: 0x7e889e,
      sideLine: 0x5e6880,
      spot: 0x7af0ff,
      trims: [0x5ad0ff, 0xffffff, 0xb48cff],
      names: ["탑승구"],
      belt: 0x5ad0ff,
      particles: { shape: "sparkle", colors: [0xffffff, 0x9fe8ff, 0xc8b8ff], size: 0.08, fall: -0.05, sway: 0.15 },
    };
  }
  return {
    ...base,
    lane: vp(v, [0x6a6672, 0x6e6268, 0x5a5a66]),
    laneEdge: 0xff6a3d,
    side: vp(v, [0x34323a, 0x3a3034, 0x2c2c34]),
    sideLine: 0x26242c,
    spot: 0xff8a3d,
    trims: [0xff5a3c, 0xffb43c, 0x3a8cff],
    names: ["대피로"],
    belt: 0xff6a3d,
    // 불씨·재: 아래에서 천천히 떠오른다(v1 불씨가 더 많고 크다 / v2 정전: 잿빛 재)
    particles: vp(v, [
      { shape: "dot" as const, colors: [0xff8a3c, 0xffc060, 0xff5a3c, 0x9a8c90], size: 0.1, fall: -0.3, sway: 0.6 },
      { shape: "dot" as const, colors: [0xff8a3c, 0xffc060, 0xff5a3c, 0xff9a4a], size: 0.13, fall: -0.45, sway: 0.8 },
      { shape: "dot" as const, colors: [0x9a8c90, 0x7a7480, 0xff6a3c, 0x8a8490], size: 0.08, fall: -0.2, sway: 0.5 },
    ]),
  };
}

// ───────── 텍스처 도우미 ─────────

/** 사선 줄무늬 텍스처(반복). 바리케이드·경고 띠용 */
export function hazardTexture(a: string, b: string): THREE.CanvasTexture {
  return canvasTex(
    128,
    128,
    (x) => {
      x.fillStyle = a;
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = b;
      for (let k = -4; k < 4; k++) {
        const o = k * 32;
        x.beginPath();
        x.moveTo(o, 0);
        x.lineTo(o + 16, 0);
        x.lineTo(o + 144, 128);
        x.lineTo(o + 128, 128);
        x.closePath();
        x.fill();
      }
    },
    true,
  );
}

/** 세로로 긴 칸(바닥 텍스처의 줄 가장자리)에 노랑·검정 경고 띠. 위아래로 이어 붙여도 맞는다 */
function hazardColumn(x: CanvasRenderingContext2D, px: number, w: number, H: number, n: number) {
  x.save();
  x.beginPath();
  x.rect(px, 0, w, H);
  x.clip();
  x.fillStyle = "#1e1c1a";
  x.fillRect(px, 0, w, H);
  x.fillStyle = "#f2c230";
  const p = H / n;
  for (let k = -1; k <= n; k++) {
    const y = k * p;
    x.beginPath();
    x.moveTo(px, y);
    x.lineTo(px + w, y - w * 0.8);
    x.lineTo(px + w, y - w * 0.8 + p / 2);
    x.lineTo(px, y + p / 2);
    x.closePath();
    x.fill();
  }
  x.restore();
}

/** 앞을 가리키는 화살표(캔버스 위쪽이 앞) */
export function upArrow(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.beginPath();
  x.moveTo(cx, cy - s);
  x.lineTo(cx + s * 0.8, cy);
  x.lineTo(cx + s * 0.3, cy);
  x.lineTo(cx + s * 0.3, cy + s * 0.8);
  x.lineTo(cx - s * 0.3, cy + s * 0.8);
  x.lineTo(cx - s * 0.3, cy);
  x.lineTo(cx - s * 0.8, cy);
  x.closePath();
  x.fill();
}

/** 가로 간판(테두리 + 큰 글씨 + 작은 글씨) */
export function plateTexture(text: string, sub: string, w: number, h: number, bg: string, fg: string, edge: string): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = edge;
    rrect(x, 0, 0, w, h, 14);
    x.fill();
    x.fillStyle = bg;
    rrect(x, 8, 8, w - 16, h - 16, 10);
    x.fill();
    x.fillStyle = fg;
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, text, w * 0.84, sub ? h * 0.4 : h * 0.5);
    x.fillText(text, w / 2, sub ? h * 0.4 : h / 2 + 3);
    if (sub) {
      x.globalAlpha = 0.85;
      fitText(x, sub, w * 0.78, h * 0.2, 600);
      x.fillText(sub, w / 2, h * 0.74);
      x.globalAlpha = 1;
    }
  });
}

// ───────── 도시 텍스처 ─────────

/** 도시 빌딩 앞면: 불 켜진 창문(일부는 꺼지고 일부는 주황 비상등), 1층은 셔터·편의점·약국 */
function buildingTexture(v: number, mode = 0): THREE.CanvasTexture {
  const W = 256;
  const H = Math.round((W * 4.6) / BLOCK);
  const U = W / BLOCK;
  return canvasTex(W, H, (x) => {
    const r = lcg(11 + v * 31 + mode * 7);
    x.fillStyle = ["#3a3444", "#2f3644", "#45363a"][v % 3];
    x.fillRect(0, 0, W, H);
    const floorH = 0.78 * U;
    const shopH = 1.35 * U;
    // 층 띠
    x.fillStyle = "rgba(0,0,0,0.28)";
    for (let y = H - shopH; y > 10; y -= floorH) x.fillRect(0, y - 5, W, 5);
    // 창문
    const cols = 4;
    const cw = W / cols;
    for (let y = H - shopH - floorH; y > -floorH * 0.5; y -= floorH) {
      for (let c = 0; c < cols; c++) {
        const px = c * cw + cw * 0.16;
        const py = y + floorH * 0.18;
        const w = cw * 0.68;
        const h = floorH * 0.58;
        // mode 1: 불길이 비쳐 주황 창이 많다 / mode 2: 정전이라 대부분 꺼지고 몇 개만 비상등
        const k = mode === 2 ? 0.3 + r() * 1.4 : mode === 1 ? r() * 0.9 : r();
        x.fillStyle = "#18161e";
        x.fillRect(px - 3, py - 3, w + 6, h + 6);
        x.fillStyle = mode === 1 ? (k < 0.2 ? "#ffd890" : k < 0.42 ? "#ff9a52" : k < 0.48 ? "#ff6a3c" : "#14161e") : k < 0.3 ? "#ffd890" : k < 0.42 ? "#ff9a52" : k < 0.48 ? "#8fd4ff" : "#14161e";
        x.fillRect(px, py, w, h);
        if (k < 0.48) {
          // 불 켜진 창: 반쯤 내린 블라인드 또는 창밖을 보는 사람 그림자
          x.fillStyle = "rgba(60,36,28,0.3)";
          if (r() < 0.5) x.fillRect(px, py, w, h * 0.38);
          else {
            const hx = px + w * (0.3 + r() * 0.4);
            x.beginPath();
            x.arc(hx, py + h * 0.45, h * 0.17, 0, Math.PI * 2);
            x.fill();
            x.fillRect(hx - w * 0.18, py + h * 0.62, w * 0.36, h * 0.38);
          }
        } else {
          x.fillStyle = "rgba(150,170,230,0.12)";
          x.fillRect(px, py, w * 0.4, h);
        }
        x.fillStyle = "rgba(255,255,255,0.16)";
        x.fillRect(px + w / 2 - 1, py, 2, h);
      }
    }
    // 1층 가게
    const sy = H - shopH;
    x.fillStyle = "#1c1a22";
    x.fillRect(0, sy, W, shopH);
    x.textAlign = "center";
    x.textBaseline = "middle";
    const band = (bg: string, name: string) => {
      x.fillStyle = bg;
      x.fillRect(0, sy, W, 30);
      x.fillStyle = "#ffffff";
      fitText(x, name, W * 0.6, 22);
      x.fillText(name, W / 2, sy + 16);
    };
    const notice = (text: string, cx: number, cy: number) => {
      x.save();
      x.translate(cx, cy);
      x.rotate(0.06);
      x.fillStyle = "#f4f0e4";
      x.fillRect(-38, -24, 76, 48);
      x.fillStyle = "#c8283a";
      fitText(x, text, 64, 18);
      x.fillText(text, 0, 1);
      x.restore();
    };
    if (v % 3 === 0) {
      band("#4a4650", "철물점");
      // 내린 셔터 + 빨간 낙서
      x.fillStyle = "#6a6e78";
      x.fillRect(W * 0.06, sy + 34, W * 0.88, shopH - 34);
      x.strokeStyle = "rgba(30,30,40,0.5)";
      x.lineWidth = 2;
      for (let y = sy + 40; y < H; y += 9) {
        x.beginPath();
        x.moveTo(W * 0.06, y);
        x.lineTo(W * 0.94, y);
        x.stroke();
      }
      x.save();
      x.translate(W / 2, sy + shopH * 0.62);
      x.rotate(-0.08);
      x.fillStyle = "#ff4a3a";
      fitText(x, "운석 온다!", W * 0.72, 40);
      x.fillText("운석 온다!", 0, 0);
      x.restore();
    } else {
      const shopName = v % 3 === 1 ? "편의점" : "약국";
      band(v % 3 === 1 ? "#1f8a5a" : "#2a5ab8", shopName);
      // 불 켜진 유리창 + 텅 빈 진열대 + 안내 종이
      const g = x.createLinearGradient(0, sy + 34, 0, H);
      g.addColorStop(0, v % 3 === 1 ? "#d8f4e8" : "#dbe6ff");
      g.addColorStop(1, v % 3 === 1 ? "#7ab8a0" : "#8aa0d0");
      x.fillStyle = g;
      x.fillRect(W * 0.06, sy + 38, W * 0.88, shopH - 44);
      x.fillStyle = "rgba(40,50,60,0.35)";
      for (const yy of [0.45, 0.72]) x.fillRect(W * 0.1, sy + shopH * yy, W * 0.8, 5);
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.beginPath();
      x.moveTo(W * 0.2, sy + 38);
      x.lineTo(W * 0.32, sy + 38);
      x.lineTo(W * 0.16, H - 6);
      x.lineTo(W * 0.06, H - 6);
      x.fill();
      notice(v % 3 === 1 ? "임시 휴업" : "대피 중", W * 0.7, sy + shopH * 0.58);
    }
  });
}

/** 운석 경보 전광판(검은 LED 판 + 붉은 글씨) */
function warnTexture(): THREE.CanvasTexture {
  return canvasTex(256, 128, (x) => {
    x.fillStyle = "#2a2a30";
    rrect(x, 0, 0, 256, 128, 12);
    x.fill();
    x.fillStyle = "#0a0a0e";
    rrect(x, 8, 8, 240, 112, 8);
    x.fill();
    // LED 점 무늬
    x.fillStyle = "rgba(255,60,40,0.08)";
    for (let py = 14; py < 116; py += 6) for (let px = 14; px < 244; px += 6) x.fillRect(px, py, 3, 3);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = "#ff2a1a";
    x.shadowBlur = 14;
    x.fillStyle = "#ff4a3a";
    fitText(x, "운석 경보", 220, 50);
    x.fillText("운석 경보", 128, 52);
    x.shadowColor = "#ffb43c";
    x.shadowBlur = 8;
    x.fillStyle = "#ffc84a";
    fitText(x, "즉시 대피하세요", 210, 24, 600);
    x.fillText("즉시 대피하세요", 128, 97);
  });
}

/** 큰 운석(꼬리 달린 불덩이) */
function meteor(x: CanvasRenderingContext2D, cx: number, cy: number, rad: number, ang: number) {
  // 꼬리: 운석 뒤(ang 방향)로 길게 퍼지는 불꽃
  const tx = cx + Math.cos(ang) * rad * 5;
  const ty = cy + Math.sin(ang) * rad * 5;
  const g = x.createLinearGradient(cx, cy, tx, ty);
  g.addColorStop(0, "rgba(255,200,90,0.95)");
  g.addColorStop(0.4, "rgba(255,110,50,0.55)");
  g.addColorStop(1, "rgba(255,60,40,0)");
  x.fillStyle = g;
  const nx = -Math.sin(ang) * rad;
  const ny = Math.cos(ang) * rad;
  x.beginPath();
  x.moveTo(cx + nx, cy + ny);
  x.lineTo(tx, ty);
  x.lineTo(cx - nx, cy - ny);
  x.closePath();
  x.fill();
  const rg = x.createRadialGradient(cx, cy, rad * 0.2, cx, cy, rad * 1.6);
  rg.addColorStop(0, "rgba(255,230,160,1)");
  rg.addColorStop(0.5, "rgba(255,140,60,0.7)");
  rg.addColorStop(1, "rgba(255,80,40,0)");
  x.fillStyle = rg;
  x.beginPath();
  x.arc(cx, cy, rad * 1.6, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#5a3a30";
  x.beginPath();
  x.arc(cx, cy, rad * 0.75, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#7a5040";
  x.beginPath();
  x.arc(cx - rad * 0.2, cy - rad * 0.2, rad * 0.25, 0, Math.PI * 2);
  x.fill();
}

/** 속보 전광판: 운석과 지구 그림 + 'D-1' 자막 */
function newsTexture(): THREE.CanvasTexture {
  const W = 384;
  const H = 224;
  return canvasTex(W, H, (x) => {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0c1430");
    g.addColorStop(1, "#24183a");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    const r = lcg(5);
    x.fillStyle = "rgba(255,255,255,0.7)";
    for (let k = 0; k < 40; k++) x.fillRect(r() * W, r() * H * 0.7, 2, 2);
    // 지구
    const eg = x.createRadialGradient(80, 175, 10, 90, 190, 110);
    eg.addColorStop(0, "#5ab0ff");
    eg.addColorStop(1, "#1a4a9a");
    x.fillStyle = eg;
    x.beginPath();
    x.arc(90, 200, 100, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#4ac878";
    x.beginPath();
    x.ellipse(60, 140, 30, 16, 0.4, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.ellipse(130, 160, 22, 12, -0.3, 0, Math.PI * 2);
    x.fill();
    meteor(x, 250, 80, 26, -0.6);
    // 속보 띠
    x.fillStyle = "#e8283a";
    rrect(x, 12, 12, 92, 40, 6);
    x.fill();
    x.fillStyle = "#ffffff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, "속보", 80, 28);
    x.fillText("속보", 58, 33);
    // 아래 자막
    x.fillStyle = "rgba(10,10,20,0.85)";
    x.fillRect(0, H - 62, W, 62);
    x.fillStyle = "#e8283a";
    x.fillRect(0, H - 62, 10, 62);
    x.fillStyle = "#ffffff";
    x.textAlign = "left";
    fitText(x, "운석 충돌까지 D-1", W - 40, 30);
    x.fillText("운석 충돌까지 D-1", 22, H - 42);
    x.fillStyle = "#ffd36a";
    fitText(x, "우주선 탑승장으로 대피하세요", W - 40, 18, 600);
    x.fillText("우주선 탑승장으로 대피하세요", 22, H - 16);
  });
}

/** 비상구처럼 초록 판에 '우주선 탑승' + 화살표(dir 1: 오른쪽, -1: 왼쪽) */
function arrowTexture(dir: number): THREE.CanvasTexture {
  const W = 320;
  const H = 96;
  return canvasTex(W, H, (x) => {
    x.fillStyle = "#e8f4ec";
    rrect(x, 0, 0, W, H, 12);
    x.fill();
    x.fillStyle = "#1c9a5a";
    rrect(x, 6, 6, W - 12, H - 12, 8);
    x.fill();
    // 화살표(글리프 대신 직접 그린다)
    const ax = dir > 0 ? W - 60 : 60;
    x.fillStyle = "#ffffff";
    x.save();
    x.translate(ax, H / 2);
    x.scale(dir, 1);
    x.beginPath();
    x.moveTo(34, 0);
    x.lineTo(4, -28);
    x.lineTo(4, -12);
    x.lineTo(-32, -12);
    x.lineTo(-32, 12);
    x.lineTo(4, 12);
    x.lineTo(4, 28);
    x.closePath();
    x.fill();
    x.restore();
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, "우주선 탑승", 196, 40);
    x.fillText("우주선 탑승", dir > 0 ? 122 : W - 122, H / 2 + 2);
  });
}

// ───────── 기지 텍스처 ─────────

/** 동굴 바위 벽: 거친 바위 덩이 + 금 + 젖은 반사 */
function rockTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = Math.round((W * 3.8) / BLOCK);
  return canvasTex(W, H, (x) => {
    const r = lcg(23);
    x.fillStyle = "#3e342c";
    x.fillRect(0, 0, W, H);
    for (let k = 0; k < 90; k++) {
      const c = shade(0x4a3e34, (r() - 0.5) * 0.35);
      x.fillStyle = hex(c);
      x.beginPath();
      x.ellipse(r() * W, r() * H, 14 + r() * 34, 10 + r() * 24, r() * Math.PI, 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = "rgba(20,14,10,0.6)";
    x.lineWidth = 2.5;
    for (let k = 0; k < 12; k++) {
      let px = r() * W;
      let py = r() * H;
      x.beginPath();
      x.moveTo(px, py);
      for (let s = 0; s < 5; s++) {
        px += (r() - 0.5) * 40;
        py += 10 + r() * 24;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    x.fillStyle = "rgba(200,220,210,0.08)";
    for (let k = 0; k < 20; k++) x.fillRect(r() * W, r() * H, 2 + r() * 3, 8 + r() * 20);
    // 위는 어둡게(천장 그늘)
    const g = x.createLinearGradient(0, 0, 0, H * 0.4);
    g.addColorStop(0, "rgba(10,8,6,0.65)");
    g.addColorStop(1, "rgba(10,8,6,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H * 0.4);
  });
}

/** 나무 보급품 상자(테두리 판자 + 스텐실 글씨) */
function crateTexture(label: string, tint: string): THREE.CanvasTexture {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = tint;
    x.fillRect(0, 0, 128, 128);
    x.strokeStyle = "rgba(40,24,12,0.35)";
    x.lineWidth = 2;
    for (let y = 16; y < 128; y += 22) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(128, y);
      x.stroke();
    }
    x.strokeStyle = "rgba(50,30,14,0.8)";
    x.lineWidth = 10;
    x.strokeRect(5, 5, 118, 118);
    x.beginPath();
    x.moveTo(10, 10);
    x.lineTo(118, 118);
    x.stroke();
    x.fillStyle = "rgba(240,236,220,0.9)";
    x.fillRect(22, 46, 84, 36);
    x.fillStyle = "#2a2a2a";
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, label, 76, 26);
    x.fillText(label, 64, 65);
  });
}

/** 둥근 방폭문: 강철 원판 + 볼트 + 가운데 핸들 + 노랑·검정 테 */
function doorTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    // 노랑·검정 테
    for (let k = 0; k < 16; k++) {
      x.fillStyle = k % 2 ? "#1e1c1a" : "#f2c230";
      x.beginPath();
      x.moveTo(128, 128);
      x.arc(128, 128, 127, (k / 16) * Math.PI * 2, ((k + 1) / 16) * Math.PI * 2);
      x.closePath();
      x.fill();
    }
    const g = x.createRadialGradient(100, 90, 10, 128, 128, 112);
    g.addColorStop(0, "#9aa2ac");
    g.addColorStop(1, "#4a5058");
    x.fillStyle = g;
    x.beginPath();
    x.arc(128, 128, 110, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#2e3238";
    x.lineWidth = 5;
    for (const rr of [94, 60]) {
      x.beginPath();
      x.arc(128, 128, rr, 0, Math.PI * 2);
      x.stroke();
    }
    x.fillStyle = "#2e3238";
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      x.beginPath();
      x.arc(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102, 4, 0, Math.PI * 2);
      x.fill();
    }
    // 핸들(바퀴 모양)
    x.strokeStyle = "#c8283a";
    x.lineWidth = 9;
    x.beginPath();
    x.arc(128, 128, 38, 0, Math.PI * 2);
    x.stroke();
    x.lineWidth = 7;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI;
      x.beginPath();
      x.moveTo(128 + Math.cos(a) * 38, 128 + Math.sin(a) * 38);
      x.lineTo(128 - Math.cos(a) * 38, 128 - Math.sin(a) * 38);
      x.stroke();
    }
    x.fillStyle = "#e8e8ec";
    x.beginPath();
    x.arc(128, 128, 10, 0, Math.PI * 2);
    x.fill();
  });
}

// ───────── 공장 텍스처 ─────────

/** 공장 벽: 골강판 + 위쪽 채광창 + 큰 페인트 글씨 + 아래 경고 띠 */
function factoryWallTexture(v: number): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * 4.2) / BLOCK);
  return canvasTex(W, H, (x) => {
    const base = v === 0 ? 0x46505c : 0x3e4856;
    x.fillStyle = hex(base);
    x.fillRect(0, 0, W, H);
    for (let px = 0; px < W; px += 16) {
      x.fillStyle = hex(shade(base, 0.08));
      x.fillRect(px, 0, 6, H);
      x.fillStyle = hex(shade(base, -0.18));
      x.fillRect(px + 12, 0, 3, H);
    }
    // 채광창 띠(바깥 밤하늘 빛)
    x.fillStyle = "#1a2230";
    x.fillRect(0, 26, W, 70);
    for (let px = 8; px < W; px += 52) {
      const g = x.createLinearGradient(0, 32, 0, 90);
      g.addColorStop(0, "#5a7ab8");
      g.addColorStop(1, "#2a3a6a");
      x.fillStyle = g;
      x.fillRect(px, 32, 44, 58);
    }
    // 큰 페인트 글씨
    const label = v === 0 ? "조립동 3" : "엔진 시험동";
    x.fillStyle = "rgba(242,194,48,0.92)";
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, label, W * 0.82, 62);
    x.fillText(label, W / 2, H * 0.36);
    // 안전제일 표지
    x.fillStyle = "#1f8a5a";
    rrect(x, W * 0.3, H * 0.5, W * 0.4, 46, 6);
    x.fill();
    x.fillStyle = "#ffffff";
    fitText(x, "안전 제일", W * 0.34, 26);
    x.fillText("안전 제일", W / 2, H * 0.5 + 24);
    // 아래 경고 띠
    const by = H - 70;
    x.save();
    x.beginPath();
    x.rect(0, by, W, 34);
    x.clip();
    x.fillStyle = "#1e1c1a";
    x.fillRect(0, by, W, 34);
    x.fillStyle = "#f2c230";
    for (let px = -40; px < W + 40; px += 40) {
      x.beginPath();
      x.moveTo(px, by + 34);
      x.lineTo(px + 20, by + 34);
      x.lineTo(px + 54, by);
      x.lineTo(px + 34, by);
      x.closePath();
      x.fill();
    }
    x.restore();
    x.fillStyle = hex(shade(base, -0.3));
    x.fillRect(0, H - 36, W, 36);
  });
}

/** 파란 홀로그램 안내판(가산 혼합용, 바탕은 투명) */
function holoTexture(text: string, sub: string): THREE.CanvasTexture {
  const W = 320;
  const H = 160;
  return canvasTex(W, H, (x) => {
    x.clearRect(0, 0, W, H);
    x.fillStyle = "rgba(80,200,255,0.16)";
    rrect(x, 6, 6, W - 12, H - 12, 14);
    x.fill();
    x.strokeStyle = "rgba(160,240,255,0.95)";
    x.lineWidth = 4;
    rrect(x, 6, 6, W - 12, H - 12, 14);
    x.stroke();
    x.strokeStyle = "rgba(160,240,255,0.25)";
    x.lineWidth = 2;
    for (let y = 18; y < H - 10; y += 8) {
      x.beginPath();
      x.moveTo(14, y);
      x.lineTo(W - 14, y);
      x.stroke();
    }
    x.fillStyle = "#e8fbff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, text, W * 0.82, 46);
    x.fillText(text, W / 2, H * 0.4);
    x.fillStyle = "rgba(200,245,255,0.9)";
    fitText(x, sub, W * 0.78, 24, 600);
    x.fillText(sub, W / 2, H * 0.74);
  });
}

/** 연료 탱크·로켓 몸통 겉면: 흰 바탕 + 빨간 띠 + 이름 */
function tankTexture(): THREE.CanvasTexture {
  return canvasTex(512, 256, (x) => {
    x.fillStyle = "#eef0f4";
    x.fillRect(0, 0, 512, 256);
    x.fillStyle = "#d8dce4";
    for (let y = 0; y < 256; y += 64) x.fillRect(0, y, 512, 3);
    x.fillStyle = "#d83a3a";
    x.fillRect(0, 30, 512, 22);
    x.fillRect(0, 204, 512, 22);
    x.fillStyle = "#1a2a4a";
    x.textAlign = "center";
    x.textBaseline = "middle";
    for (const cx of [128, 384]) {
      fitText(x, "방주 1호", 200, 54);
      x.fillText("방주 1호", cx, 128);
    }
  });
}

// ───────── 정거장 텍스처 ─────────

/** 정거장 큰 창: 별하늘 + (0) 발사대 위 로켓 / (1) 떨어지는 운석과 막 떠오르는 로켓. 아래는 흰 패널 벽 */
function windowTexture(v: number): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * 3.8) / BLOCK);
  return canvasTex(W, H, (x) => {
    const r = lcg(41 + v * 13);
    const wTop = 40;
    const wBot = H - 120;
    // 하늘
    const g = x.createLinearGradient(0, wTop, 0, wBot);
    g.addColorStop(0, "#050a24");
    g.addColorStop(0.7, "#14245a");
    g.addColorStop(1, v === 1 ? "#5a2a4a" : "#2a3a7a");
    x.fillStyle = g;
    x.fillRect(0, wTop, W, wBot - wTop);
    for (let k = 0; k < 90; k++) {
      x.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`;
      const s = r() < 0.1 ? 3 : 1.6;
      x.fillRect(r() * W, wTop + r() * (wBot - wTop) * 0.8, s, s);
    }
    x.fillStyle = "rgba(255,255,255,0.9)";
    for (let k = 0; k < 4; k++) star(x, r() * W, wTop + 20 + r() * 140, 5);
    const ground = wBot - 30;
    // 먼 지평선 + 발사장 바닥
    x.fillStyle = "#101830";
    x.fillRect(0, ground, W, wBot - ground);
    const rocket = (cx: number, base: number, hgt: number, flame: boolean) => {
      const rw = hgt * 0.16;
      if (flame) {
        const fg = x.createLinearGradient(0, base, 0, base + hgt * 0.9);
        fg.addColorStop(0, "rgba(255,240,180,1)");
        fg.addColorStop(0.4, "rgba(255,150,60,0.8)");
        fg.addColorStop(1, "rgba(255,80,40,0)");
        x.fillStyle = fg;
        x.beginPath();
        x.moveTo(cx - rw * 0.6, base);
        x.lineTo(cx + rw * 0.6, base);
        x.lineTo(cx, base + hgt * 0.9);
        x.closePath();
        x.fill();
      }
      x.fillStyle = "#eef0f4";
      x.fillRect(cx - rw / 2, base - hgt * 0.78, rw, hgt * 0.78);
      x.fillStyle = "#d83a3a";
      x.beginPath();
      x.moveTo(cx - rw / 2, base - hgt * 0.78);
      x.lineTo(cx, base - hgt);
      x.lineTo(cx + rw / 2, base - hgt * 0.78);
      x.closePath();
      x.fill();
      x.fillRect(cx - rw / 2, base - hgt * 0.35, rw, hgt * 0.05);
      for (const d of [-1, 1]) {
        x.beginPath();
        x.moveTo(cx + (d * rw) / 2, base - hgt * 0.2);
        x.lineTo(cx + d * rw * 1.1, base);
        x.lineTo(cx + (d * rw) / 2, base);
        x.closePath();
        x.fill();
      }
      x.fillStyle = "#5ad0ff";
      x.beginPath();
      x.arc(cx, base - hgt * 0.6, rw * 0.22, 0, Math.PI * 2);
      x.fill();
    };
    if (v === 0) {
      // 발사대: 탐조등 빛줄기 + 철골 탑 + 로켓
      x.fillStyle = "rgba(180,220,255,0.12)";
      for (const [bx, a] of [[60, 0.35], [260, -0.3]] as const) {
        x.beginPath();
        x.moveTo(bx, ground);
        x.lineTo(bx + Math.sin(a) * 260 - 20, wTop);
        x.lineTo(bx + Math.sin(a) * 260 + 20, wTop);
        x.closePath();
        x.fill();
      }
      const cx = W * 0.52;
      x.strokeStyle = "#6a7490";
      x.lineWidth = 3;
      const tx = cx + 34;
      x.strokeRect(tx, ground - 200, 22, 200);
      for (let y = ground; y > ground - 200; y -= 20) {
        x.beginPath();
        x.moveTo(tx, y);
        x.lineTo(tx + 22, y - 20);
        x.stroke();
      }
      rocket(cx, ground, 210, false);
      const pg = x.createRadialGradient(cx, ground, 4, cx, ground, 90);
      pg.addColorStop(0, "rgba(255,220,150,0.6)");
      pg.addColorStop(1, "rgba(255,220,150,0)");
      x.fillStyle = pg;
      x.fillRect(cx - 90, ground - 60, 180, 90);
    } else {
      // 하늘 높이 다가오는 운석 + 막 떠오르는 로켓
      meteor(x, W * 0.72, wTop + 80, 30, -2.4);
      rocket(W * 0.3, ground - 90, 120, true);
      x.strokeStyle = "rgba(230,230,240,0.35)";
      x.lineWidth = 16;
      x.beginPath();
      x.moveTo(W * 0.3, ground - 10);
      x.lineTo(W * 0.3, ground);
      x.stroke();
    }
    // 창틀(가로·세로 살)
    x.fillStyle = "#c8d0dc";
    for (const px of [0, W / 2 - 4, W - 8]) x.fillRect(px, wTop, 8, wBot - wTop);
    x.fillRect(0, wTop + (wBot - wTop) * 0.55, W, 5);
    // 유리 반사
    x.fillStyle = "rgba(255,255,255,0.08)";
    x.beginPath();
    x.moveTo(W * 0.1, wTop);
    x.lineTo(W * 0.24, wTop);
    x.lineTo(W * 0.08, wBot);
    x.lineTo(0, wBot);
    x.closePath();
    x.fill();
    // 위 흰 띠 + 아래 흰 패널 벽 + 하늘색 네온 줄
    x.fillStyle = "#b8c2d2";
    x.fillRect(0, 0, W, wTop);
    x.fillStyle = "#a8b2c4";
    x.fillRect(0, wBot, W, H - wBot);
    x.strokeStyle = "rgba(60,70,90,0.35)";
    x.lineWidth = 2;
    for (let px = W / 4; px < W; px += W / 4) {
      x.beginPath();
      x.moveTo(px, wBot);
      x.lineTo(px, H);
      x.stroke();
    }
    x.fillStyle = "#6ae8ff";
    x.fillRect(0, wBot + 4, W, 6);
    x.fillRect(0, wTop - 8, W, 4);
  });
}

/** 탑승구 표지: 남색 판 + '탑승구' + 큰 번호 + 초록 탑승 중 표시 */
function gateSignTexture(code: string): THREE.CanvasTexture {
  return canvasTex(256, 112, (x) => {
    x.fillStyle = "#6ae8ff";
    rrect(x, 0, 0, 256, 112, 12);
    x.fill();
    x.fillStyle = "#14204a";
    rrect(x, 5, 5, 246, 102, 9);
    x.fill();
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.fillStyle = "#bfe8ff";
    fitText(x, "탑승구", 100, 26);
    x.fillText("탑승구", 18, 34);
    x.fillStyle = "#5ae0a0";
    x.beginPath();
    x.arc(26, 78, 8, 0, Math.PI * 2);
    x.fill();
    fitText(x, "탑승 중", 80, 20, 600);
    x.fillText("탑승 중", 42, 79);
    x.textAlign = "right";
    x.fillStyle = "#ffffff";
    fitText(x, code, 110, 70);
    x.fillText(code, 238, 60);
  });
}

/** 출발 안내판(검은 판 + 노란 글씨 행) */
function departTexture(): THREE.CanvasTexture {
  const W = 320;
  const H = 200;
  return canvasTex(W, H, (x) => {
    x.fillStyle = "#3a4258";
    rrect(x, 0, 0, W, H, 10);
    x.fill();
    x.fillStyle = "#0a0c14";
    rrect(x, 6, 6, W - 12, H - 12, 6);
    x.fill();
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.fillStyle = "#ffc84a";
    fitText(x, "출발 안내", 160, 26);
    x.fillText("출발 안내", 18, 28);
    const rows: [string, string, string, string][] = [
      ["방주 1호", "화성", "탑승 중", "#5ae0a0"],
      ["노아 2호", "달 기지", "마감 임박", "#ffc84a"],
      ["희망 3호", "목성", "지연", "#ff8a5a"],
      ["새치기호", "지구", "결항", "#ff5a5a"],
    ];
    rows.forEach(([n, d, s, c], k) => {
      const y = 64 + k * 34;
      x.fillStyle = "rgba(255,255,255,0.06)";
      x.fillRect(12, y - 14, W - 24, 28);
      x.fillStyle = "#f4f0e0";
      fitText(x, n, 100, 20, 600);
      x.fillText(n, 20, y);
      fitText(x, d, 80, 20, 600);
      x.fillText(d, 132, y);
      x.fillStyle = c;
      x.textAlign = "right";
      fitText(x, s, 90, 20);
      x.fillText(s, W - 20, y);
      x.textAlign = "left";
    });
  });
}

// ───────── 기지(관제실) 텍스처 ─────────

/** 관제실 모니터 화면: (0) 궤도 계산 그래프 (1) 레이더와 운석 표시 */
function screenTexture(k: number): THREE.CanvasTexture {
  return canvasTex(192, 128, (x) => {
    x.fillStyle = "#061418";
    x.fillRect(0, 0, 192, 128);
    x.strokeStyle = "rgba(90,232,255,0.25)";
    x.lineWidth = 1;
    for (let px = 16; px < 192; px += 16) {
      x.beginPath();
      x.moveTo(px, 0);
      x.lineTo(px, 128);
      x.stroke();
    }
    x.textAlign = "left";
    x.textBaseline = "middle";
    if (k === 0) {
      x.strokeStyle = "#5ae8ff";
      x.lineWidth = 3;
      x.beginPath();
      for (let px = 8; px < 184; px += 4) x.lineTo(px, 84 - Math.sin(px / 18) * 18 - px * 0.18);
      x.stroke();
      x.fillStyle = "#5ae0a0";
      fitText(x, "궤도 계산 중", 170, 22);
      x.fillText("궤도 계산 중", 10, 18);
    } else {
      x.strokeStyle = "#5ae0a0";
      x.lineWidth = 2;
      for (const rr of [20, 38, 54]) {
        x.beginPath();
        x.arc(96, 70, rr, 0, Math.PI * 2);
        x.stroke();
      }
      x.beginPath();
      x.moveTo(96, 70);
      x.lineTo(140, 36);
      x.stroke();
      x.fillStyle = "#ff4a3a";
      x.beginPath();
      x.arc(130, 44, 6, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#ffc84a";
      fitText(x, "운석 접근", 120, 20);
      x.fillText("운석 접근", 10, 16);
    }
  });
}

// ───────── 산길 텍스처 ─────────

/** 산비탈·절벽 겉면: 흙·바위 층 + 위쪽 풀(v1 회색 바위가 많다 / v2 위에 눈이 얹힌다) */
function cliffTexture(v: number): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  return canvasTex(W, H, (x) => {
    const r = lcg(61 + v * 7);
    const base = vp(v, [0x4a3a2e, 0x54504c, 0x4e4c56]);
    x.fillStyle = hex(base);
    x.fillRect(0, 0, W, H);
    const rock = vp(v, [0x5e4c3c, 0x6c6862, 0x64626c]);
    for (let k = 0; k < (v === 1 ? 220 : 150); k++) {
      x.fillStyle = hex(shade(rock, (r() - 0.5) * 0.3));
      x.beginPath();
      x.ellipse(r() * W, r() * H, 6 + r() * 16, 4 + r() * 8, (r() - 0.5) * 0.4, 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = "rgba(16,12,10,0.55)";
    x.lineWidth = 2;
    for (let k = 0; k < 10; k++) {
      let px = r() * W;
      let py = r() * H;
      x.beginPath();
      x.moveTo(px, py);
      for (let s = 0; s < 4; s++) {
        px += (r() - 0.5) * 30;
        py += 10 + r() * 22;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    // 위쪽 풀(또는 눈) 띠: 들쭉날쭉하게 흘러내린다
    x.fillStyle = vp(v, ["#33502c", "#46543a", "#e8eef8"]);
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(W, 0);
    for (let px = W; px >= 0; px -= 12) x.lineTo(px, 16 + r() * (v >= 2 ? 40 : 24));
    x.closePath();
    x.fill();
    // 풀 포기 / 눈 얼룩
    x.fillStyle = v >= 2 ? "rgba(236,242,252,0.85)" : "rgba(60,96,50,0.7)";
    for (let k = 0; k < (v >= 2 ? 18 : 26); k++) {
      const px = r() * W;
      const py = 40 + r() * (H - 60);
      x.beginPath();
      if (v >= 2) x.ellipse(px, py, 8 + r() * 16, 3 + r() * 5, 0, 0, Math.PI * 2);
      else {
        x.moveTo(px - 6, py);
        x.lineTo(px - 2, py - 12);
        x.lineTo(px + 1, py - 2);
        x.lineTo(px + 4, py - 14);
        x.lineTo(px + 7, py);
      }
      x.fill();
    }
    const g = x.createLinearGradient(0, H * 0.6, 0, H);
    g.addColorStop(0, "rgba(10,8,8,0)");
    g.addColorStop(1, "rgba(10,8,8,0.45)");
    x.fillStyle = g;
    x.fillRect(0, H * 0.6, W, H * 0.4);
  });
}

/**
 * 먼 산 능선(투명 바탕). 양 끝 높이가 같아 어느 능선끼리 이어 붙여도 맞는다.
 * 먼 능선을 따라 횃불 점들이 지그재그로 이어진다(산을 넘는 대피 행렬).
 */
function ridgeTexture(v: number, seed: number): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  return canvasTex(W, H, (x) => {
    x.clearRect(0, 0, W, H);
    const r = lcg(seed);
    const ph = [r() * 6, r() * 6, r() * 6];
    const hAt = (t: number, h0: number, amp: number) => {
      const n = Math.sin(t * Math.PI * 2 + ph[0]) * 0.5 + Math.sin(t * Math.PI * 6 + ph[1]) * 0.3 + Math.sin(t * Math.PI * 14 + ph[2]) * 0.12;
      return h0 - Math.sin(Math.PI * t) * amp * (0.7 + n);
    };
    const layer = (h0: number, amp: number, col: string, dy = 0) => {
      x.fillStyle = col;
      x.beginPath();
      x.moveTo(0, H);
      for (let px = 0; px <= W; px += 4) x.lineTo(px, hAt(px / W, h0, amp) + dy);
      x.lineTo(W, H);
      x.closePath();
      x.fill();
    };
    const farH = vp(v, [300, 260, 250]);
    const farA = vp(v, [120, 170, 150]);
    // 먼 능선(정상 부근은 눈 덮인 봉우리)
    if (v >= 2) {
      layer(farH, farA, "#e4e8f4");
      layer(farH, farA, "#4a4a64", 22);
    } else layer(farH, farA, vp(v, ["#5a3c56", "#6a3c4c"]));
    // 능선을 넘는 횃불 행렬
    x.fillStyle = "#ffb060";
    for (let k = 0; k < 16; k++) {
      const t = 0.12 + (k / 16) * 0.76;
      const zig = Math.abs(((k % 8) / 8) * 2 - 1);
      const py = hAt(t, farH, farA) + 30 + zig * 40 + (v >= 2 ? 22 : 0);
      x.beginPath();
      x.arc(t * W, py, 2.6, 0, Math.PI * 2);
      x.fill();
    }
    // 가까운 능선
    const nearH = vp(v, [440, 420, 430]);
    const nearCol = vp(v, ["#263428", "#34282e", "#3a3c4c"]);
    layer(nearH, vp(v, [60, 90, 70]), nearCol);
    if (v === 0) {
      // 능선 위 침엽수 실루엣
      x.fillStyle = nearCol;
      for (let px = 6; px < W - 6; px += 9 + r() * 8) {
        const py = hAt(px / W, nearH, 60) + 4;
        const th = 18 + r() * 22;
        x.beginPath();
        x.moveTo(px - 6, py);
        x.lineTo(px, py - th);
        x.lineTo(px + 6, py);
        x.closePath();
        x.fill();
      }
    } else if (v >= 2) {
      x.fillStyle = "rgba(232,238,250,0.9)";
      for (let px = 0; px < W; px += 4) {
        const py = hAt(px / W, nearH, 70);
        x.fillRect(px, py, 4, 4 + r() * 5);
      }
    }
  });
}

/** 나무 이정표 판: '우주선 발사장' + 앞을 가리키는 화살표(dir 1: 오른쪽, -1: 왼쪽) + 남은 거리 */
function woodSignTexture(dir: number, sub: string): THREE.CanvasTexture {
  const W = 320;
  const H = 128;
  return canvasTex(W, H, (x) => {
    const r = lcg(77 + dir);
    x.fillStyle = "#4a2e1a";
    rrect(x, 0, 0, W, H, 10);
    x.fill();
    x.fillStyle = "#9a6a3e";
    rrect(x, 6, 6, W - 12, H - 12, 7);
    x.fill();
    // 나뭇결
    x.strokeStyle = "rgba(70,40,20,0.35)";
    x.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      const py = 14 + k * 12 + r() * 4;
      x.beginPath();
      x.moveTo(8, py);
      x.bezierCurveTo(W * 0.3, py + (r() - 0.5) * 8, W * 0.7, py + (r() - 0.5) * 8, W - 8, py);
      x.stroke();
    }
    // 화살표(글리프 대신 직접 그린다)
    x.fillStyle = "#fff0d0";
    x.save();
    x.translate(dir > 0 ? W - 52 : 52, H / 2);
    x.scale(dir, 1);
    x.beginPath();
    x.moveTo(32, 0);
    x.lineTo(4, -26);
    x.lineTo(4, -11);
    x.lineTo(-30, -11);
    x.lineTo(-30, 11);
    x.lineTo(4, 11);
    x.lineTo(4, 26);
    x.closePath();
    x.fill();
    x.restore();
    x.textAlign = "center";
    x.textBaseline = "middle";
    const cx = dir > 0 ? 128 : W - 128;
    fitText(x, "우주선 발사장", 196, 38);
    x.fillText("우주선 발사장", cx, 50);
    x.fillStyle = "#ffd890";
    fitText(x, sub, 190, 22, 600);
    x.fillText(sub, cx, 92);
  });
}

// ───────── 발사장 텍스처 ─────────

/** 철망 펜스(마름모 철망 + 위아래 틀, 바탕은 투명) */
function fenceTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 192;
  return canvasTex(W, H, (x) => {
    x.clearRect(0, 0, W, H);
    x.strokeStyle = "#b8bec8";
    x.lineWidth = 3;
    const d = 22;
    for (let k = -H; k < W + H; k += d) {
      x.beginPath();
      x.moveTo(k, 0);
      x.lineTo(k + H, H);
      x.stroke();
      x.beginPath();
      x.moveTo(k, H);
      x.lineTo(k + H, 0);
      x.stroke();
    }
    x.fillStyle = "#8a909a";
    x.fillRect(0, 0, W, 8);
    x.fillRect(0, H - 8, W, 8);
    // 펜스에 매단 경고판
    x.fillStyle = "#f2c230";
    rrect(x, W * 0.36, H * 0.42, W * 0.28, 34, 4);
    x.fill();
    x.fillStyle = "#1e1c1a";
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, "출입 금지", W * 0.24, 20);
    x.fillText("출입 금지", W / 2, H * 0.42 + 18);
  });
}

/** 먼 발사탑 실루엣(투명 바탕): (0) 철골 탑 + 로켓 (1) 철골 탑 두 개 + 크레인 */
function towerTexture(k: number): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  return canvasTex(W, H, (x) => {
    x.clearRect(0, 0, W, H);
    const dark = "#2a2c3a";
    const lattice = (cx: number, top: number, w: number) => {
      x.fillStyle = dark;
      x.fillRect(cx - w / 2, top, 5, H - top);
      x.fillRect(cx + w / 2 - 5, top, 5, H - top);
      x.strokeStyle = dark;
      x.lineWidth = 3;
      for (let y = H; y > top; y -= w) {
        x.beginPath();
        x.moveTo(cx - w / 2, y);
        x.lineTo(cx + w / 2, y - w);
        x.moveTo(cx + w / 2, y);
        x.lineTo(cx - w / 2, y - w);
        x.stroke();
        x.fillRect(cx - w / 2, y - 2, w, 3);
      }
      // 꼭대기 붉은 표시등
      x.fillStyle = "#ff4a3a";
      x.beginPath();
      x.arc(cx, top - 6, 5, 0, Math.PI * 2);
      x.fill();
    };
    if (k === 0) {
      lattice(80, 90, 40);
      // 로켓(흰 몸통·빨간 머리)
      const cx = 160;
      x.fillStyle = "#d8dce6";
      x.fillRect(cx - 22, 150, 44, H - 150);
      x.fillStyle = "#c83a3a";
      x.beginPath();
      x.moveTo(cx - 22, 150);
      x.lineTo(cx, 80);
      x.lineTo(cx + 22, 150);
      x.closePath();
      x.fill();
      x.fillRect(cx - 22, 300, 44, 10);
      // 탑과 로켓을 잇는 팔
      x.fillStyle = dark;
      for (const y of [180, 260, 360]) x.fillRect(100, y, 38, 6);
      x.fillStyle = "#ffd890";
      for (const y of [200, 280, 380, 440]) x.fillRect(74, y, 12, 6);
    } else {
      lattice(60, 140, 34);
      lattice(190, 60, 44);
      // 크레인 팔
      x.fillStyle = dark;
      x.fillRect(80, 70, 150, 8);
      x.fillRect(120, 78, 3, 120);
      x.fillStyle = "#ff4a3a";
      x.beginPath();
      x.arc(230, 70, 4, 0, Math.PI * 2);
      x.fill();
    }
  });
}

function* escTexturesImpl(kind: EscKind, v: number): Generator<void, EscTex> {
  if (kind === "city") {
    const buildings = [buildingTexture(0, v), buildingTexture(1, v)];
    yield;
    buildings.push(buildingTexture(2, v));
    const warn = warnTexture();
    yield;
    const news = newsTexture();
    const arrows = [arrowTexture(1), arrowTexture(-1)];
    yield;
    const stripe = hazardTexture("#f4f0ec", "#ff6a2a");
    return { buildings, warn, news, arrows, stripe };
  }
  if (kind === "mountain") {
    const cliff = cliffTexture(v);
    yield;
    const ridges = [ridgeTexture(v, 101), ridgeTexture(v, 202)];
    yield;
    ridges.push(ridgeTexture(v, 303));
    const sub = vp(v, ["산 넘어 12km", "능선 따라 8km", "정상 지나 5km"]);
    const posts = [woodSignTexture(1, sub), woodSignTexture(-1, sub)];
    yield;
    const crates = [crateTexture("비상식량", "#8a6a44"), crateTexture("담요", "#6a5a48")];
    const signs = [
      plateTexture("대피 터널", vp(v, ["산 초입", "능선 구간", "정상 부근"]), 384, 140, "#3a2a1c", "#ffe0a8", "#9a6a3e"),
      plateTexture("출렁다리", "한 줄로 건너세요", 384, 140, "#3a2a1c", "#ffe0a8", "#9a6a3e"),
    ];
    return { cliff, ridges, posts, crates, signs };
  }
  if (kind === "bunker") {
    const rock = rockTexture();
    yield;
    const stripe = hazardTexture("#1e1c1a", "#f2c230");
    const crates = [crateTexture("보급품", "#9a7448"), crateTexture("식량", "#7a6a48"), crateTexture("산소통", "#6a7a5a")];
    yield;
    const door = doorTexture();
    const signs = [
      plateTexture("관계자 외 출입 금지", "보안 등급 A", 384, 140, "#c8283a", "#ffffff", "#f2c230"),
      plateTexture(vp(v, ["비밀 기지 B-7", "보급 구역 C-2", "중앙 관제실"]), vp(v, ["우주선 탑승로", "물자 반출 중", "발사장 연결 통로"]), 384, 140, "#1e1c1a", "#f2c230", "#f2c230"),
    ];
    if (v < 2) return { rock, stripe, crates, door, signs };
    yield;
    const screens = [screenTexture(0), screenTexture(1)];
    return { rock, stripe, crates, door, signs, screens };
  }
  if (kind === "launchpad") {
    const fence = fenceTexture();
    yield;
    const towers = [towerTexture(0), towerTexture(1)];
    yield;
    const tank = tankTexture();
    const stripe = hazardTexture("#1e1c1a", "#f2c230");
    const signs = [
      plateTexture("방주 1호 탑승 대기선", vp(v, ["외곽 대기선 · 탑승구까지 2km", "정비 구역 · 차량 주의", "발사탑 500m 앞", "곧 탑승합니다"]), 448, 150, "#14204a", "#ffffff", "#f2c230"),
      plateTexture("발사 구역", "관계자 외 출입 금지", 384, 140, "#c8283a", "#ffffff", "#f2c230"),
      plateTexture("탑승 게이트", "방주 1호", 384, 140, "#14204a", "#bff6ff", "#6ae8ff"),
    ];
    return { fence, towers, tank, stripe, signs };
  }
  if (kind === "factory") {
    const walls = [factoryWallTexture(0), factoryWallTexture(1)];
    yield;
    const holos = [holoTexture("우주선 조립 중", "출고까지 23시간"), holoTexture("연료 주입 구역", "화기 엄금"), holoTexture("엔진 점검", "추력 100%")];
    yield;
    const tank = tankTexture();
    return { walls, holos, tank };
  }
  const windows = [windowTexture(0), windowTexture(1)];
  yield;
  const gates = ["A1", "A2", "B3", "B4"].map((c) => gateSignTexture(c));
  yield;
  const board = departTexture();
  return { windows, gates, board };
}

export function* escTextures(kind: EscKind, v = 0): Generator<void, EscTex> {
  return yield* escTexturesImpl(kind, v);
}

/** 지구 탈출 바닥: 아스팔트와 보도(도시) / 흙·자갈길(산) / 콘크리트와 경고선(발사장) / 바위 바닥과 철망 통로(기지) / 체크 철판과 안전선(공장) / 흰 패널과 네온 카펫(정거장) */
export function escGroundTexture(st: Style, groundW: number, tile: number): THREE.CanvasTexture {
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
      if (st.esc === "city") {
        // 아스팔트 알갱이 + 금 + 차선
        for (let k = 0; k < 1500; k++) {
          x.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.12)";
          x.fillRect(r() * W, r() * H, 2, 2);
        }
        x.strokeStyle = "rgba(12,10,14,0.6)";
        x.lineWidth = 2;
        for (let k = 0; k < 8; k++) {
          const left = r() < 0.5;
          let px = left ? X(-1.8 - r() * 3) : X(1.8 + r() * 3);
          let py = r() * H;
          x.beginPath();
          x.moveTo(px, py);
          for (let s = 0; s < 4; s++) {
            px += (r() - 0.5) * 50;
            py += (r() - 0.5) * 50;
            x.lineTo(px, py);
          }
          x.stroke();
        }
        x.fillStyle = "rgba(230,230,230,0.45)";
        for (const u of [-3.7, 3.7]) for (let py = 0; py < H; py += H / 4) x.fillRect(X(u) - 4, py, 8, H / 8);
        x.fillStyle = "rgba(255,200,60,0.5)";
        for (const u of [-5.4, 5.4]) x.fillRect(X(u) - 4, 0, 8, H);
        // 보도 턱
        x.fillStyle = "#7a7682";
        for (const u of [-LANE - 0.5, LANE + 0.2]) x.fillRect(X(u), 0, 0.3 * PX, H);
        // 보도블록
        x.fillStyle = hex(st.lane);
        x.fillRect(L0, 0, LW, H);
        x.strokeStyle = hex(shade(st.lane, -0.15));
        x.lineWidth = 2;
        for (let py = 0; py <= H; py += H / 10) {
          x.beginPath();
          x.moveTo(L0, py);
          x.lineTo(L0 + LW, py);
          x.stroke();
        }
        for (let u = -LANE + 0.04 + 0.5; u < LANE; u += 0.5) {
          x.beginPath();
          x.moveTo(X(u), 0);
          x.lineTo(X(u), H);
          x.stroke();
        }
        // 주황 대피로 선 + 앞을 가리키는 화살표
        x.fillStyle = hex(st.laneEdge);
        for (const u of [-LANE + 0.12, LANE - 0.12]) x.fillRect(X(u) - 4, 0, 8, H);
        x.fillStyle = "rgba(255,140,80,0.35)";
        for (let k = 0; k < 2; k++) for (const u of [-0.72, 0.72]) upArrow(x, X(u), (k + 0.5) * (H / 2), 12);
      } else if (st.esc === "bunker") {
        // 거친 바위 바닥
        for (let k = 0; k < 240; k++) {
          x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.3));
          x.beginPath();
          x.ellipse(r() * W, r() * H, 8 + r() * 26, 6 + r() * 16, r() * Math.PI, 0, Math.PI * 2);
          x.fill();
        }
        for (let k = 0; k < 200; k++) {
          x.fillStyle = "rgba(20,14,10,0.4)";
          x.fillRect(r() * W, r() * H, 3, 3);
        }
        // 철망 통로
        x.fillStyle = hex(st.lane);
        x.fillRect(L0, 0, LW, H);
        x.strokeStyle = hex(shade(st.lane, -0.35));
        x.lineWidth = 3;
        for (let py = 0; py < H; py += H / 24) {
          x.beginPath();
          x.moveTo(L0, py);
          x.lineTo(L0 + LW, py);
          x.stroke();
        }
        x.strokeStyle = hex(shade(st.lane, 0.15));
        x.lineWidth = 1.5;
        for (let px = L0 + 7; px < L0 + LW; px += 14) {
          x.beginPath();
          x.moveTo(px, 0);
          x.lineTo(px, H);
          x.stroke();
        }
        for (const u of [-LANE + 0.04, LANE - 0.22]) hazardColumn(x, X(u), 0.18 * PX, H, 12);
      } else if (st.esc === "mountain") {
        const v = st.escV ?? 0;
        const outside = (px: number) => px < L0 - 0.3 * PX || px > L0 + LW + 0.3 * PX;
        // 숲 바닥: 솔잎·흙 얼룩
        for (let k = 0; k < 1100; k++) {
          x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.16)" : hex(shade(st.side, 0.14));
          x.fillRect(r() * W, r() * H, 2 + r() * 2, 2 + r() * 5);
        }
        // 돌멩이(능선 구간은 더 많다)
        for (let k = 0; k < (v === 1 ? 150 : 60); k++) {
          x.fillStyle = hex(shade(0x6a6660, (r() - 0.5) * 0.4));
          x.beginPath();
          x.ellipse(r() * W, r() * H, 4 + r() * 12, 3 + r() * 8, r() * 3, 0, Math.PI * 2);
          x.fill();
        }
        if (v >= 2) {
          // 정상 부근: 길 밖에 쌓인 눈
          for (let k = 0; k < 40; k++) {
            const px = r() * W;
            if (!outside(px)) continue;
            x.fillStyle = `rgba(236,242,252,${0.55 + r() * 0.35})`;
            x.beginPath();
            x.ellipse(px, r() * H, 20 + r() * 40, 10 + r() * 22, r() * 3, 0, Math.PI * 2);
            x.fill();
          }
        }
        // 흙·자갈길: 가장자리가 구불구불하다(위아래로 이어 붙여도 맞게 정수 주기 사인)
        const edge = (py: number, side: number) => {
          const t = (py / H) * Math.PI * 2;
          return Math.sin(t * 3 + side * 1.3) * 0.09 * PX + Math.sin(t * 7 + side) * 0.04 * PX;
        };
        x.fillStyle = hex(st.lane);
        x.beginPath();
        for (let py = 0; py <= H; py += 6) x.lineTo(L0 - 0.2 * PX + edge(py, -1), py);
        for (let py = H; py >= 0; py -= 6) x.lineTo(L0 + LW + 0.2 * PX + edge(py, 1), py);
        x.closePath();
        x.fill();
        // 자갈 + 바퀴 자국
        for (let k = 0; k < 1200; k++) {
          x.fillStyle = r() < 0.5 ? hex(shade(st.lane, 0.12)) : hex(shade(st.lane, -0.16));
          x.beginPath();
          x.arc(L0 + r() * LW, r() * H, 0.8 + r() * 1.6, 0, Math.PI * 2);
          x.fill();
        }
        x.fillStyle = "rgba(30,22,16,0.25)";
        for (const u of [-0.55, 0.55]) x.fillRect(X(u) - 0.1 * PX, 0, 0.2 * PX, H);
        // 길가 풀 포기(정상 부근은 눈 덩이)
        x.fillStyle = v >= 2 ? "rgba(236,242,252,0.8)" : "rgba(70,110,56,0.85)";
        for (let k = 0; k < 40; k++) {
          const sd = k % 2 ? 1 : -1;
          const py = r() * H;
          const px = sd < 0 ? L0 - 0.2 * PX + edge(py, -1) : L0 + LW + 0.2 * PX + edge(py, 1);
          x.beginPath();
          x.ellipse(px, py, 6 + r() * 8, 4 + r() * 5, 0, 0, Math.PI * 2);
          x.fill();
        }
      } else if (st.esc === "launchpad") {
        const v = st.escV ?? 0;
        // 콘크리트 판(줄눈) + 기름 얼룩 + 타이어 자국
        const t = 1.3 * PX;
        for (let py = 0; py < H; py += H / 4)
          for (let px = 0; px < W; px += t) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.1));
            x.fillRect(px + 1.5, py + 1.5, t - 3, H / 4 - 3);
          }
        for (let k = 0; k < 900; k++) {
          x.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.1)";
          x.fillRect(r() * W, r() * H, 2, 2);
        }
        for (let k = 0; k < (v === 1 ? 14 : 7); k++) {
          x.fillStyle = "rgba(16,16,24,0.22)";
          x.beginPath();
          x.ellipse(r() < 0.5 ? X(-2 - r() * 4) : X(2 + r() * 4), r() * H, 14 + r() * 30, 8 + r() * 16, r() * 3, 0, Math.PI * 2);
          x.fill();
        }
        x.strokeStyle = "rgba(10,10,14,0.28)";
        x.lineWidth = 7;
        for (const u of [-3.4, -3.0, 3.0, 3.4]) {
          x.beginPath();
          x.moveTo(X(u), 0);
          x.bezierCurveTo(X(u + 0.3), H * 0.3, X(u - 0.3), H * 0.7, X(u), H);
          x.stroke();
        }
        // 구역 경계 노란 실선 + 바깥 흰 점선
        x.fillStyle = "#f2c230";
        for (const u of [-2.05, 2.05]) x.fillRect(X(u) - 5, 0, 10, H);
        x.fillStyle = "rgba(240,240,240,0.55)";
        for (const u of [-4.6, 4.6]) for (let py = 0; py < H; py += H / 4) x.fillRect(X(u) - 4, py, 8, H / 8);
        // 대기선: 밝은 콘크리트 + 양쪽 노랑·검정 경고선 + 노란 갈매기 화살표
        x.fillStyle = hex(st.lane);
        x.fillRect(L0, 0, LW, H);
        x.strokeStyle = hex(shade(st.lane, -0.18));
        x.lineWidth = 2;
        for (let py = 0; py <= H; py += H / 4) {
          x.beginPath();
          x.moveTo(L0, py);
          x.lineTo(L0 + LW, py);
          x.stroke();
        }
        for (const u of [-LANE + 0.04, LANE - 0.22]) hazardColumn(x, X(u), 0.18 * PX, H, 12);
        x.strokeStyle = "rgba(242,194,48,0.4)";
        x.lineWidth = 6;
        for (let k = 0; k < 4; k++) {
          const cy = (k + 0.5) * (H / 4);
          for (const u of [-0.72, 0.72]) {
            x.beginPath();
            x.moveTo(X(u) - 12, cy + 6);
            x.lineTo(X(u), cy - 6);
            x.lineTo(X(u) + 12, cy + 6);
            x.stroke();
          }
        }
        if (v >= 3) {
          // 탑승 직전: 바닥이 탐조등 빛으로 환하다. 빛 판을 겹쳐 까는 대신 바닥 그림에 넣어 칠하는 비용을 없앤다.
          // 이 구역 소품은 두 블록(= 무늬 한 장)마다 되풀이되어 자리가 맞는다: 무늬 이음매에 탐조등 탑, 가운데에 바닥 빛.
          // screen: 노란 선처럼 이미 밝은 색은 덜 더해, 포화되어 빛 번짐이 생기지 않게 한다
          x.globalCompositeOperation = "screen";
          for (const s of [-1, 1])
            for (const [u, cy, rad] of [[1.25, 0, 2.6], [1.25, H, 2.6], [1.7, H / 2 + 0.3 * PX, 2.2]] as const) {
              const cx = X(s * u);
              const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad * PX);
              g.addColorStop(0, `rgba(238,244,255,${0.9 * POOL_BAKE})`);
              g.addColorStop(0.35, `rgba(238,244,255,${0.35 * POOL_BAKE})`);
              g.addColorStop(1, "rgba(238,244,255,0)");
              x.fillStyle = g;
              x.fillRect(cx - rad * PX, cy - rad * PX, rad * PX * 2, rad * PX * 2);
            }
          x.globalCompositeOperation = "source-over";
        }
      } else if (st.esc === "factory") {
        // 체크 철판
        const t = 0.5 * PX;
        for (let py = 0; py < H; py += H / 10)
          for (let px = 0; px < W; px += t) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.08));
            x.fillRect(px + 1, py + 1, t - 2, H / 10 - 2);
          }
        x.strokeStyle = "rgba(255,255,255,0.12)";
        x.lineWidth = 2;
        for (let py = 6; py < H; py += 12)
          for (let px = 6; px < W; px += 12) {
            const d = ((px + py) / 12) % 2 ? 1 : -1;
            x.beginPath();
            x.moveTo(px - 3, py - 3 * d);
            x.lineTo(px + 3, py + 3 * d);
            x.stroke();
          }
        // 기름 얼룩
        for (let k = 0; k < 8; k++) {
          x.fillStyle = "rgba(20,20,30,0.18)";
          x.beginPath();
          x.ellipse(r() < 0.5 ? X(-2 - r() * 3) : X(2 + r() * 3), r() * H, 20 + r() * 30, 12 + r() * 16, r() * 3, 0, Math.PI * 2);
          x.fill();
        }
        x.fillStyle = "#f2c230";
        for (const u of [-1.85, 1.85]) x.fillRect(X(u) - 5, 0, 10, H);
        // 에폭시 통로 + 흰 점선 + 화살표
        x.fillStyle = hex(st.lane);
        x.fillRect(L0, 0, LW, H);
        x.fillStyle = hex(st.laneEdge);
        for (const u of [-LANE + 0.1, LANE - 0.1]) x.fillRect(X(u) - 4, 0, 8, H);
        x.fillStyle = "rgba(255,255,255,0.7)";
        for (const u of [-LANE + 0.26, LANE - 0.26]) for (let py = 6; py < H; py += H / 12) x.fillRect(X(u) - 2.5, py, 5, H / 24);
        x.fillStyle = "rgba(255,255,255,0.18)";
        for (let k = 0; k < 2; k++) for (const u of [-0.72, 0.72]) upArrow(x, X(u), (k + 0.5) * (H / 2), 12);
      } else {
        // 윤이 나는 흰 패널
        const t = 1.0 * PX;
        for (let py = 0; py < H; py += H / 5)
          for (let px = 0; px < W; px += t) {
            const g = x.createLinearGradient(px, py, px + t, py + H / 5);
            g.addColorStop(0, hex(shade(st.side, 0.1)));
            g.addColorStop(1, hex(shade(st.side, -0.06)));
            x.fillStyle = g;
            x.fillRect(px + 1.5, py + 1.5, t - 3, H / 5 - 3);
          }
        x.fillStyle = "rgba(255,255,255,0.08)";
        for (let k = 0; k < 12; k++) {
          const px = r() < 0.5 ? X(-1.6 - r() * 3) : X(1.6 + r() * 3);
          x.fillRect(px, r() * H, 6, 40 + r() * 50);
        }
        // 남색 카펫 + 하늘색 네온 테두리 + 갈매기 화살표
        x.fillStyle = hex(st.lane);
        x.fillRect(L0, 0, LW, H);
        for (const u of [-LANE + 0.1, LANE - 0.1]) {
          x.fillStyle = "rgba(106,232,255,0.3)";
          x.fillRect(X(u) - 9, 0, 18, H);
          x.fillStyle = "#bff6ff";
          x.fillRect(X(u) - 3, 0, 6, H);
        }
        x.strokeStyle = "rgba(106,232,255,0.3)";
        x.lineWidth = 5;
        for (let k = 0; k < 4; k++) {
          const cy = (k + 0.5) * (H / 4);
          for (const u of [-0.72, 0.72]) {
            x.beginPath();
            x.moveTo(X(u) - 12, cy + 6);
            x.lineTo(X(u), cy - 6);
            x.lineTo(X(u) + 12, cy + 6);
            x.stroke();
          }
        }
      }
    },
    true,
  );
}

// ───────── 소품 ─────────

/** 빛 번짐 판(가산 혼합, 카메라 쪽으로 기울임). 같은 색·세기는 블록 안에서 하나로 합쳐진다 */
export function glowCard(b: THREE.Group, x: number, y: number, z: number, size: number, color: number, opacity = 0.6) {
  put(b, GEO.plane, basic(color, { map: glow(), additive: true, opacity }), [x, y, z], [size, size, 1], [CAM_TILT, 0, 0]);
}

/** 바닥에 깔린 빛 웅덩이 */
export function floorPool(b: THREE.Group, x: number, z: number, size: number, color: number) {
  put(b, GEO.disc, basic(color, { map: glow(), additive: true, opacity: 0.35 }), [x, 0.025, z], size, [-Math.PI / 2, 0, 0]);
}

/** ry만큼 돌린 판의 앞(법선) 쪽으로 d만큼 옮긴 위치 */
export function nudge(x: number, y: number, z: number, ry: number, d: number): [number, number, number] {
  return [x + Math.sin(ry) * d, y, z + Math.cos(ry) * d];
}

/** 붉은 경광등 */
function beacon(b: THREE.Group, x: number, y: number, z: number) {
  put(b, GEO.cylLo, toon(0x2a2a30), [x, y, z], [0.09, 0.06, 0.09]);
  put(b, GEO.ball, basic(0xff4a3a), [x, y + 0.09, z], [0.08, 0.1, 0.08]);
  glowCard(b, x, y + 0.1, z + 0.05, 1.1, ALARM, 0.55);
}

// 도시 소품

function streetLight(b: THREE.Group, x: number, z: number, s: number, on = true) {
  const pole = toon(0x2a2a34);
  put(b, GEO.cylLo, pole, [x, 0.08, z], [0.1, 0.16, 0.1]);
  put(b, GEO.cylLo, pole, [x, 1.4, z], [0.035, 2.8, 0.035]);
  put(b, GEO.box, pole, [x - s * 0.25, 2.78, z], [0.55, 0.05, 0.06]);
  put(b, GEO.box, toon(0x3a3a44), [x - s * 0.5, 2.72, z], [0.28, 0.08, 0.14]);
  if (!on) {
    // 정전: 꺼진 가로등에 임시 경광등을 묶어 두었다
    put(b, GEO.box, toon(0x4a4a50), [x - s * 0.5, 2.67, z], [0.24, 0.02, 0.1]);
    beacon(b, x, 2.86, z);
    return;
  }
  put(b, GEO.box, basic(0xffd8a0), [x - s * 0.5, 2.67, z], [0.24, 0.02, 0.1]);
  glowCard(b, x - s * 0.5, 2.6, z, 1.6, EMBER, 0.6);
  floorPool(b, x - s * 0.5, z, 1.5, EMBER);
}

function trafficCone(b: THREE.Group, x: number, z: number) {
  put(b, GEO.box, toon(0x2a2a30), [x, 0.02, z], [0.26, 0.04, 0.26]);
  put(b, GEO.cone, toon(0xff6a2a), [x, 0.24, z], [0.11, 0.42, 0.11]);
  put(b, GEO.cylLo, toon(0xf4f0ec), [x, 0.24, z], [0.072, 0.07, 0.072]);
}

/** 주황·흰 줄무늬 바리케이드 + 깜빡이 */
function barrier(b: THREE.Group, x: number, z: number, T: EscTex) {
  const leg = toon(0x3a3a44);
  for (const dz of [-0.55, 0.55]) {
    put(b, GEO.box, leg, [x, 0.36, z + dz], [0.05, 0.72, 0.05]);
    put(b, GEO.box, leg, [x, 0.03, z + dz], [0.36, 0.06, 0.08]);
  }
  const m = toonMap(T.stripe!);
  put(b, GEO.box, m, [x, 0.6, z], [0.05, 0.2, 1.3]);
  put(b, GEO.box, m, [x, 0.3, z], [0.05, 0.16, 1.3]);
  put(b, GEO.ball, basic(0xffa030), [x, 0.78, z + 0.5], 0.06);
  glowCard(b, x, 0.8, z + 0.55, 0.8, EMBER, 0.6);
}

/** 버려진 차(비상등이 켜진 채) */
function car(b: THREE.Group, x: number, z: number, c: number) {
  const body = toon(c);
  put(b, GEO.box, body, [x, 0.36, z], [0.78, 0.34, 1.6]);
  put(b, GEO.box, body, [x, 0.68, z + 0.1], [0.68, 0.3, 0.86]);
  put(b, GEO.box, basic(0x1a2030), [x, 0.68, z + 0.1], [0.7, 0.22, 0.7]);
  put(b, GEO.box, basic(0x2a3448), [x, 0.68, z + 0.1], [0.6, 0.22, 0.88]);
  const tire = toon(0x18181c);
  for (const dz of [-0.52, 0.52]) for (const dx of [-0.36, 0.36]) put(b, GEO.cylLo, tire, [x + dx, 0.17, z + dz], [0.17, 0.12, 0.17], [0, 0, Math.PI / 2]);
  // 뒤쪽(카메라 쪽) 비상등
  for (const dx of [-0.3, 0.3]) {
    put(b, GEO.box, basic(0xffa030), [x + dx, 0.44, z + 0.805], [0.14, 0.07, 0.02]);
    glowCard(b, x + dx, 0.46, z + 0.86, 0.7, EMBER, 0.6);
  }
  // 열린 문짝
  put(b, GEO.box, body, [x + 0.52, 0.5, z + 0.42], [0.04, 0.4, 0.5], [0, 0.7, 0]);
}

/** 쓰러진 킥보드 + 버려진 여행 가방 */
function scooterBags(b: THREE.Group, x: number, z: number, s: number) {
  const m = toon(0x3a8cff);
  put(b, GEO.box, m, [x, 0.06, z], [0.14, 0.05, 0.8], [0, 0.3 * s, 0]);
  put(b, GEO.cylLo, toon(0x2a2a30), [x - s * 0.2, 0.07, z - 0.45], [0.025, 0.9, 0.025], [Math.PI / 2, 0, 0.3]);
  for (const dz of [-0.36, 0.36]) put(b, GEO.cylLo, toon(0x18181c), [x, 0.07, z + dz], [0.07, 0.04, 0.07], [0, 0, Math.PI / 2]);
  put(b, GEO.box, toon(0xc83a5a), [x + s * 0.3, 0.3, z + 0.7], [0.34, 0.5, 0.2], [0, 0.4, 0]);
  put(b, GEO.box, toon(0x2a2a30), [x + s * 0.3, 0.6, z + 0.7], [0.14, 0.08, 0.03], [0, 0.4, 0]);
  put(b, GEO.box, toon(0xf2c230), [x + s * 0.05, 0.16, z + 0.95], [0.4, 0.32, 0.26], [0, 0, 1.3]);
}

/** 운석 경보 전광판(기둥 위, 줄과 카메라를 함께 본다) */
function warnPole(b: THREE.Group, x: number, z: number, s: number, T: EscTex) {
  const pole = toon(0x2a2a34);
  put(b, GEO.cylLo, pole, [x, 1.0, z], [0.05, 2.0, 0.05]);
  const ry = -s * FACE;
  put(b, GEO.box, toon(0x2a2a30), nudge(x, 2.15, z, ry, -0.04), [1.06, 0.56, 0.06], [0, ry, 0]);
  put(b, GEO.plane, basic(0xffffff, { map: T.warn! }), nudge(x, 2.15, z, ry, 0.01), [1.0, 0.5, 1], [0, ry, 0]);
  glowCard(b, x - s * 0.1, 2.15, z + 0.15, 1.6, ALARM, 0.35);
  beacon(b, x, 2.45, z);
}

/** 속보 전광판(왼쪽 빌딩에 높이 단다) */
function newsBoard(b: THREE.Group, T: EscTex) {
  const ry = FACE;
  const x = -2.4;
  const y = 3.35;
  put(b, GEO.box, toon(0x1a1a22), nudge(x, y, 0.2, ry, -0.05), [2.1, 1.25, 0.08], [0, ry, 0]);
  put(b, GEO.plane, basic(0xffffff, { map: T.news! }), nudge(x, y, 0.2, ry, 0.0), [2.0, 1.17, 1], [0, ry, 0]);
  put(b, GEO.box, toon(0x2a2a34), [-2.75, y, 0.2], [0.6, 0.06, 0.06]);
  glowCard(b, x + 0.2, y, 0.5, 2.4, 0x7ab0ff, 0.35);
}

/** 옥상 안테나 + 붉은 표시등 */
function antenna(b: THREE.Group, x: number, z: number) {
  put(b, GEO.cylLo, toon(0x4a4a54), [x, 5.2, z], [0.03, 1.1, 0.03]);
  put(b, GEO.box, toon(0x4a4a54), [x, 5.3, z], [0.3, 0.03, 0.03]);
  put(b, GEO.ballLo, basic(0xff4a3a), [x, 5.78, z], 0.05);
  glowCard(b, x, 5.78, z, 0.9, ALARM, 0.55);
}

// 기지 소품

function crates(b: THREE.Group, x: number, z: number, T: EscTex, r: () => number) {
  const n = T.crates!.length;
  const a = Math.floor(r() * n);
  put(b, GEO.box, toonMap(T.crates![a]), [x, 0.3, z], [0.6, 0.6, 0.6]);
  put(b, GEO.box, toonMap(T.crates![(a + 1) % n]), [x, 0.3, z + 0.66], [0.6, 0.6, 0.6], [0, 0.1, 0]);
  put(b, GEO.box, toonMap(T.crates![(a + 2) % n]), [x + 0.04, 0.82, z + 0.3], [0.44, 0.44, 0.44], [0, 0.4, 0]);
}

function drums(b: THREE.Group, x: number, z: number) {
  const cols = [0x3a6a4a, 0x8a3a2a, 0x2a4a7a];
  [[0, 0], [0.1, 0.48], [-0.32, 0.25]].forEach(([dx, dz], k) => {
    const c = cols[k % cols.length];
    put(b, GEO.cyl, toon(c), [x + dx, 0.3, z + dz], [0.2, 0.6, 0.2]);
    put(b, GEO.cylLo, toon(shade(c, -0.3)), [x + dx, 0.2, z + dz], [0.205, 0.03, 0.205]);
    put(b, GEO.cylLo, toon(shade(c, -0.3)), [x + dx, 0.42, z + dz], [0.205, 0.03, 0.205]);
  });
  put(b, GEO.disc, toon(0xf2c230), [x, 0.605, z], 0.08, [-Math.PI / 2, 0, 0]);
}

function sandbags(b: THREE.Group, x: number, z: number) {
  const m = toon(0xa8946a);
  const m2 = toon(0x948258);
  for (let row = 0; row < 3; row++) {
    const n = 4 - row;
    for (let k = 0; k < n; k++) {
      const dz = (k - (n - 1) / 2) * 0.3;
      put(b, GEO.ballLo, (row + k) % 2 ? m : m2, [x, 0.1 + row * 0.17, z + dz], [0.2, 0.1, 0.16]);
    }
  }
}

function generator(b: THREE.Group, x: number, z: number, s: number) {
  put(b, GEO.box, toon(0x5a6a4a), [x, 0.3, z], [0.6, 0.5, 0.9]);
  put(b, GEO.box, toon(0x3a4a34), [x, 0.6, z], [0.5, 0.1, 0.8]);
  put(b, GEO.cylLo, toon(0x3a3a3a), [x + s * 0.15, 0.85, z - 0.3], [0.05, 0.5, 0.05]);
  put(b, GEO.box, basic(0x5aff9a), [x - s * 0.305, 0.42, z + 0.2], [0.02, 0.06, 0.06]);
  put(b, GEO.box, basic(0xffc84a), [x - s * 0.305, 0.42, z + 0.05], [0.02, 0.06, 0.06]);
  glowCard(b, x - s * 0.35, 0.45, z + 0.2, 0.5, 0x5aff9a, 0.5);
  // 바닥을 기는 굵은 전선
  put(b, GEO.cylLo, toon(0x1a1a1e), [x + s * 0.2, 0.03, z + 0.8], [0.03, 0.8, 0.03], [Math.PI / 2, 0, 0]);
}

function shelf(b: THREE.Group, x: number, z: number, r: () => number) {
  const steel = toon(0x5a5e66);
  for (const dz of [-0.45, 0.45]) put(b, GEO.box, steel, [x, 0.75, z + dz], [0.05, 1.5, 0.05]);
  const cols = [0x9a7448, 0x6a7a5a, 0xd8d0b8, 0x4a6a8a];
  for (const y of [0.3, 0.8, 1.3]) {
    put(b, GEO.box, steel, [x, y, z], [0.42, 0.03, 1.0]);
    for (let k = 0; k < 3; k++) {
      const h = 0.15 + r() * 0.2;
      put(b, GEO.box, toon(cols[Math.floor(r() * cols.length)]), [x, y + h / 2 + 0.015, z + (k - 1) * 0.3], [0.32, h, 0.24]);
    }
  }
}

/** 강철 지지대 + 팔 끝에 매단 작업등 */
function frameLamp(b: THREE.Group, s: number, T: EscTex, lamp: boolean) {
  const steel = toon(0x4a4e56);
  const x = s * 2.45;
  const z = BLOCK / 2;
  put(b, GEO.box, steel, [x, 1.7, z], [0.16, 3.4, 0.2]);
  put(b, GEO.box, toonMap(T.stripe!), [x, 0.35, z], [0.17, 0.5, 0.21]);
  put(b, GEO.box, steel, [x, 0.03, z], [0.36, 0.06, 0.36]);
  if (!lamp) return;
  put(b, GEO.box, steel, [s * 2.13, 3.0, z], [0.64, 0.07, 0.07]);
  put(b, GEO.box, steel, [s * 2.22, 2.78, z], [0.6, 0.06, 0.06], [0, 0, -s * 0.73]);
  const lx = s * 1.86;
  put(b, GEO.cylLo, toon(0x1a1a1e), [lx, 2.86, z], [0.01, 0.28, 0.01]);
  put(b, GEO.cone, toon(0x3a3a34), [lx, 2.68, z], [0.15, 0.12, 0.15]);
  put(b, GEO.ballLo, basic(0xfff0c0), [lx, 2.6, z], 0.06);
  glowCard(b, lx, 2.55, z + 0.05, 1.7, WORK, 0.6);
  floorPool(b, lx, z, 1.4, WORK);
}

/** 블록 7개마다: 바위 벽에 박힌 둥근 방폭문 + 붉은·초록 신호등 */
function blastDoor(b: THREE.Group, s: number, T: EscTex) {
  const ry = (-s * Math.PI) / 2;
  put(b, GEO.box, toon(0x3a3e44), [s * 2.9, 1.45, 0], [0.12, 2.8, 2.5]);
  put(b, GEO.disc, toonMap(T.door!, { emissive: 0.15, side: THREE.DoubleSide, alphaTest: 0.5 }), [s * 2.83, 1.42, 0], 1.15, [0, ry, 0]);
  put(b, GEO.box, toon(0x2a2e34), [s * 2.75, 1.42, 0], [0.12, 0.12, 0.6]);
  put(b, GEO.ballLo, basic(s < 0 ? 0xff4a3a : 0x5aff9a), [s * 2.78, 2.75, -0.9], 0.07);
  glowCard(b, s * 2.7, 2.75, -0.85, 1.0, s < 0 ? ALARM : 0x5aff9a, 0.55);
  if (s < 0) {
    // 기지 이름판(카메라 쪽으로)
    put(b, GEO.plane, toonMap(T.signs![1], { side: THREE.DoubleSide, emissive: 0.3 }), [-2.42, 3.05, 0.5], [1.3, 0.47, 1], [0, FACE, 0]);
  }
}

// 공장 소품

function fuelTank(b: THREE.Group, x: number, z: number, T: EscTex) {
  const dark = toon(0x3a3e46);
  for (const dz of [-0.5, 0.5]) put(b, GEO.box, dark, [x, 0.2, z + dz], [0.7, 0.4, 0.14]);
  put(b, GEO.cyl, toonMap(T.tank!), [x, 0.78, z], [0.42, 1.5, 0.42], [Math.PI / 2, 0, 0]);
  const cap = toon(0xe4e8ee);
  for (const d of [-1, 1]) put(b, GEO.ball, cap, [x, 0.78, z + d * 0.75], [0.42, 0.42, 0.18]);
  put(b, GEO.cylLo, toon(0xf2c230), [x, 1.25, z - 0.3], [0.05, 0.2, 0.05]);
}

function noseCone(b: THREE.Group, x: number, z: number) {
  put(b, GEO.box, toon(0x3a3e46), [x, 0.12, z], [0.9, 0.24, 0.9]);
  put(b, GEO.cyl, toon(0xd83a3a), [x, 0.32, z], [0.44, 0.16, 0.44]);
  put(b, GEO.cone, toon(0xeef0f4), [x, 0.95, z], [0.44, 1.1, 0.44]);
  put(b, GEO.ballLo, toon(0xd83a3a), [x, 1.5, z], 0.05);
  // 비계
  const yel = toon(0xe8b020);
  for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) put(b, GEO.cylLo, yel, [x + dx, 0.85, z + dz], [0.02, 1.7, 0.02]);
  put(b, GEO.box, yel, [x, 1.2, z - 0.5], [1.0, 0.04, 0.04]);
  put(b, GEO.box, yel, [x, 1.2, z + 0.5], [1.0, 0.04, 0.04]);
}

/** 엔진 노즐(위가 좁고 아래가 넓다) + 안쪽 주황 열기 */
function engineBell(b: THREE.Group, x: number, z: number) {
  put(b, GEO.box, toon(0x3a3e46), [x, 0.06, z], [0.9, 0.12, 0.9]);
  for (const dx of [-0.32, 0.32]) put(b, GEO.box, toon(0x2a2e34), [x + dx, 0.3, z], [0.06, 0.4, 0.06]);
  put(b, GEO.cone, toon(0x5a5e68), [x, 0.85, z], [0.46, 0.9, 0.46]);
  put(b, GEO.cyl, toon(0x8a8e98), [x, 1.42, z], [0.2, 0.3, 0.2]);
  put(b, GEO.torus, toon(0xc8a040), [x, 0.42, z], [0.46, 0.46, 0.6], [Math.PI / 2, 0, 0]);
  glowCard(b, x, 0.45, z + 0.2, 1.1, EMBER, 0.6);
}

/** 주황 로봇 팔(끝에서 용접 불꽃이 튄다) */
function robotArm(b: THREE.Group, x: number, z: number, s: number) {
  const m = toon(0xff8a20);
  const j = toon(0x3a3e46);
  put(b, GEO.cyl, j, [x, 0.12, z], [0.24, 0.24, 0.24]);
  put(b, GEO.cyl, m, [x, 0.32, z], [0.17, 0.2, 0.17]);
  put(b, GEO.ballLo, j, [x, 0.45, z], 0.12);
  // 첫 마디: 줄 쪽으로 기울어 오른다
  put(b, GEO.box, m, [x - s * 0.2, 0.82, z], [0.13, 0.82, 0.13], [0, 0, -s * 0.5]);
  put(b, GEO.ballLo, j, [x - s * 0.39, 1.18, z], 0.1);
  // 둘째 마디: 아래로 꺾인다
  put(b, GEO.box, m, [x - s * 0.6, 1.05, z], [0.1, 0.5, 0.1], [0, 0, s * 1.1]);
  put(b, GEO.cone, j, [x - s * 0.82, 0.9, z], [0.06, 0.14, 0.06], [0, 0, Math.PI]);
  put(b, GEO.ballLo, basic(0xfff4c0), [x - s * 0.84, 0.8, z], 0.04);
  glowCard(b, x - s * 0.84, 0.8, z + 0.05, 0.9, SPARK, 0.6);
}

function conveyor(b: THREE.Group, s: number, r: () => number) {
  const x = s * 1.8;
  put(b, GEO.box, toon(0x22242a), [x, 0.52, 0], [0.5, 0.06, BLOCK]);
  for (const d of [-1, 1]) put(b, GEO.box, toon(0xe8b020), [x + d * 0.27, 0.56, 0], [0.04, 0.1, BLOCK]);
  for (const dz of [-0.9, 0, 0.9]) for (const d of [-1, 1]) put(b, GEO.box, toon(0x3a3e46), [x + d * 0.22, 0.25, dz], [0.05, 0.5, 0.05]);
  const z0 = (r() - 0.5) * 0.6;
  put(b, GEO.box, toon(0xc89a5a), [x, 0.7, z0 - 0.6], [0.34, 0.3, 0.4]);
  put(b, GEO.cyl, toon(0xe4e8ee), [x, 0.7, z0 + 0.5], [0.15, 0.3, 0.15]);
}

/** 크레인 레일에 매달린 갈고리와 부품 */
function craneHook(b: THREE.Group, s: number, z: number) {
  const x = s * 2.55;
  put(b, GEO.box, toon(0x3a3e46), [x, 3.36, z], [0.3, 0.16, 0.4]);
  put(b, GEO.cylLo, toon(0x1a1a1e), [x, 2.85, z], [0.012, 0.9, 0.012]);
  put(b, GEO.torus, toon(0xe8b020), [x, 2.36, z], [0.1, 0.1, 0.2]);
  put(b, GEO.cyl, toon(0xe4e8ee), [x, 1.95, z], [0.24, 0.6, 0.24]);
  put(b, GEO.cylLo, toon(0xd83a3a), [x, 2.2, z], [0.245, 0.06, 0.245]);
}

/** 블록 7개마다: 비계에 둘러싸인 커다란 로켓 몸통 */
function rocketSection(b: THREE.Group, s: number, T: EscTex) {
  const x = s * 2.4;
  put(b, GEO.box, toon(0x3a3e46), [x, 0.1, 0], [1.5, 0.2, 1.6]);
  put(b, GEO.cyl, toonMap(T.tank!), [x, 1.95, 0], [0.62, 3.5, 0.62]);
  put(b, GEO.cone, toon(0xd83a3a), [x, 4.1, 0], [0.62, 0.8, 0.62]);
  const fin = toon(0xd83a3a);
  for (const dz of [-1, 1]) put(b, GEO.box, fin, [x, 0.65, dz * 0.7], [0.08, 0.9, 0.5]);
  const yel = toon(0xe8b020);
  for (const dz of [-0.85, 0.85]) put(b, GEO.cylLo, yel, [x - s * 0.75, 1.8, dz], [0.025, 3.6, 0.025]);
  for (const y of [1.2, 2.4, 3.4]) put(b, GEO.box, yel, [x - s * 0.75, y, 0], [0.05, 0.05, 1.7]);
  glowCard(b, x - s * 0.5, 0.5, 0.5, 1.8, CYAN, 0.35);
}

// 정거장 소품

function gateDesk(b: THREE.Group, s: number, T: EscTex, n: number) {
  const x = s * 2.15;
  put(b, GEO.box, toon(0xe8eef6), [x, 0.48, 0], [0.55, 0.96, 1.1]);
  put(b, GEO.box, basic(CYAN), [x - s * 0.28, 0.9, 0], [0.02, 0.04, 1.1]);
  put(b, GEO.box, toon(0x2a3048), [x, 1.12, 0.2], [0.05, 0.3, 0.4], [0, 0, s * 0.2]);
  put(b, GEO.plane, basic(0x9fe8ff), [x - s * 0.03, 1.12, 0.2], [0.36, 0.26, 1], [0, (-s * Math.PI) / 2, s * 0.2]);
  // 천장에서 내려온 탑승구 표지
  const ry = -s * FACE;
  put(b, GEO.cylLo, toon(0xc8d0dc), [s * 2.35, 3.25, 0.2], [0.015, 0.7, 0.015]);
  put(b, GEO.plane, basic(0xffffff, { map: T.gates![n % T.gates!.length] }), [s * 2.35, 2.72, 0.2], [0.9, 0.4, 1], [0, ry, 0]);
  glowCard(b, s * 2.2, 2.72, 0.4, 1.3, CYAN, 0.35);
}

function departBoard(b: THREE.Group, s: number, T: EscTex) {
  const x = s * 2.25;
  const z = -0.2;
  const ry = -s * FACE;
  put(b, GEO.box, toon(0xe8eef6), [x, 0.05, z], [0.4, 0.1, 0.4]);
  put(b, GEO.cylLo, toon(0xc8d0dc), [x, 1.0, z], [0.04, 1.9, 0.04]);
  put(b, GEO.box, toon(0x3a4258), nudge(x, 2.15, z, ry, -0.04), [1.26, 0.82, 0.06], [0, ry, 0]);
  put(b, GEO.plane, basic(0xffffff, { map: T.board! }), nudge(x, 2.15, z, ry, 0.01), [1.2, 0.75, 1], [0, ry, 0]);
}

function holoGlobe(b: THREE.Group, s: number) {
  const x = s * 2.15;
  const z = 0.3;
  put(b, GEO.cyl, toon(0xe8eef6), [x, 0.08, z], [0.32, 0.16, 0.32]);
  put(b, GEO.cylLo, toon(0xc8d0dc), [x, 0.5, z], [0.05, 0.7, 0.05]);
  put(b, GEO.disc, basic(CYAN), [x, 0.86, z], 0.18, [-Math.PI / 2, 0, 0]);
  put(b, GEO.ball, basic(0x5ad0ff, { additive: true, opacity: 0.5 }), [x, 1.3, z], 0.32);
  put(b, GEO.torus, basic(0xb48cff), [x, 1.3, z], [0.48, 0.48, 0.48], [Math.PI / 2 - 0.4, 0, 0.3]);
  glowCard(b, x, 1.3, z + 0.1, 1.5, CYAN, 0.35);
  // 바닥의 여행 가방들
  const cols = [0xff8a3c, 0xb48cff, 0xf2f2f2];
  cols.forEach((c, k) => {
    put(b, GEO.box, toon(c), [x + s * 0.1, 0.25, z - 0.75 - k * 0.32], [0.3, 0.5, 0.22], [0, 0.2 * k, 0]);
    put(b, GEO.box, toon(0x2a2a30), [x + s * 0.1, 0.53, z - 0.75 - k * 0.32], [0.12, 0.06, 0.03]);
  });
}

/** 블록 7개마다: 흰 틀 + 빛나는 출입구가 있는 탑승구 */
function boardingGate(b: THREE.Group, s: number, T: EscTex, i: number) {
  const x = s * 2.6;
  const white = toon(0xe8eef6);
  for (const dz of [-0.8, 0.8]) {
    put(b, GEO.box, white, [x, 1.5, dz], [0.4, 3.0, 0.3]);
    put(b, GEO.box, basic(CYAN), [x - s * 0.21, 1.5, dz], [0.02, 2.7, 0.06]);
  }
  put(b, GEO.box, white, [x, 3.1, 0], [0.5, 0.3, 1.9]);
  put(b, GEO.plane, basic(0x7af0ff, { map: glow(), additive: true, opacity: 0.6 }), [s * 2.75, 1.4, 0], [1.4, 2.8, 1], [0, (-s * Math.PI) / 2, 0]);
  put(b, GEO.plane, basic(0xffffff, { map: T.gates![(i + (s > 0 ? 1 : 0)) % T.gates!.length] }), [x, 3.05, 0.4], [0.9, 0.4, 1], [0, -s * FACE, 0]);
  floorPool(b, s * 2.2, 0, 1.6, CYAN);
}

// 기지(관제실) 소품

/** 관제 콘솔: 책상 + 비스듬한 조작판 + 모니터 두 대(줄과 카메라를 함께 본다) */
function consoleDesk(b: THREE.Group, x: number, z: number, s: number, T: EscTex, n: number) {
  put(b, GEO.box, toon(0x3a4048), [x, 0.4, z], [0.55, 0.8, 1.1]);
  put(b, GEO.box, toon(0x2a2e34), [x - s * 0.12, 0.84, z], [0.4, 0.06, 1.1], [0, 0, s * 0.3]);
  for (const [dz, c] of [[-0.3, 0x5aff9a], [0, 0xffc84a], [0.3, 0xff4a3a]] as const) put(b, GEO.box, basic(c), [x - s * 0.2, 0.9, z + dz], [0.06, 0.02, 0.06]);
  const ry = -s * FACE;
  for (let k = 0; k < 2; k++) {
    const mz = z + (k - 0.5) * 0.56;
    put(b, GEO.box, toon(0x1a1c22), nudge(x + s * 0.08, 1.25, mz, ry, -0.03), [0.5, 0.36, 0.04], [0, ry, 0]);
    put(b, GEO.plane, basic(0xffffff, { map: T.screens![(n + k) % T.screens!.length] }), nudge(x + s * 0.08, 1.25, mz, ry, 0.0), [0.46, 0.31, 1], [0, ry, 0]);
  }
  glowCard(b, x - s * 0.15, 1.2, z + 0.2, 1.5, CYAN, 0.35);
  floorPool(b, x - s * 0.4, z, 1.2, CYAN);
}

// 산길 소품

const PINE = [0x1e3a2a, 0x24442e, 0x2c4e34];

/** 소나무(원뿔 세 겹 + 줄기, snow면 끝에 눈) */
function pine(b: THREE.Group, x: number, y: number, z: number, k: number, snow: boolean) {
  put(b, GEO.cylLo, toon(0x4a3222), [x, y + 0.25 * k, z], [0.07 * k, 0.5 * k, 0.07 * k]);
  const layers: [number, number, number][] = [
    [0.55, 0.5, 0.75],
    [1.0, 0.4, 0.65],
    [1.4, 0.28, 0.55],
  ];
  layers.forEach(([dy, rr, h], j) => {
    put(b, GEO.cone, toon(PINE[j]), [x, y + dy * k, z], [rr * k, h * k, rr * k]);
    if (snow) put(b, GEO.cone, toon(0xeef2fa), [x, y + (dy + h * 0.28) * k, z], [rr * 0.55 * k, h * 0.45 * k, rr * 0.55 * k]);
  });
}

/** 바위 무더기(snow면 위에 눈) */
function boulders(b: THREE.Group, x: number, z: number, r: () => number, snow: boolean, n = 3) {
  for (let k = 0; k < n; k++) {
    const sz = 0.18 + r() * 0.3;
    const px = x + (r() - 0.5) * 0.5;
    const pz = z + (k - (n - 1) / 2) * 0.42;
    put(b, GEO.ballLo, toon(shade(0x6a6660, (r() - 0.5) * 0.3)), [px, sz * 0.5, pz], [sz * 1.2, sz, sz]);
    if (snow) put(b, GEO.ballLo, toon(0xeef2fa), [px, sz * 0.95, pz], [sz * 0.9, sz * 0.28, sz * 0.75]);
  }
}

/** 횃불(나무 장대 + 불꽃) */
function torch(b: THREE.Group, x: number, z: number) {
  put(b, GEO.cylLo, toon(0x5a3a22), [x, 0.7, z], [0.04, 1.4, 0.04]);
  put(b, GEO.cone, toon(0x2a2420), [x, 1.44, z], [0.1, 0.14, 0.1], [Math.PI, 0, 0]);
  put(b, GEO.cone, basic(0xff9a3a), [x, 1.62, z], [0.08, 0.24, 0.08]);
  put(b, GEO.ballLo, basic(0xffe0a0), [x, 1.55, z], 0.05);
  glowCard(b, x, 1.6, z + 0.05, 1.5, TORCH, 0.6);
  floorPool(b, x, z, 1.5, TORCH);
}

/** 기둥에 매단 랜턴 */
function lantern(b: THREE.Group, x: number, z: number, s: number) {
  const wood = toon(0x5a3a22);
  put(b, GEO.box, wood, [x, 0.75, z], [0.08, 1.5, 0.08]);
  put(b, GEO.box, wood, [x - s * 0.2, 1.45, z], [0.4, 0.05, 0.05]);
  const lx = x - s * 0.36;
  put(b, GEO.cylLo, toon(0x2a2a2e), [lx, 1.3, z], [0.07, 0.04, 0.07]);
  put(b, GEO.ballLo, basic(0xffe8b0), [lx, 1.2, z], [0.06, 0.08, 0.06]);
  put(b, GEO.cylLo, toon(0x2a2a2e), [lx, 1.1, z], [0.07, 0.03, 0.07]);
  glowCard(b, lx, 1.2, z + 0.05, 1.1, LANTERN, 0.6);
  floorPool(b, lx, z, 1.1, LANTERN);
}

/** 버려진 짐(여행 가방·배낭·보따리) + 땅에 떨어져 켜진 손전등 */
function droppedBags(b: THREE.Group, x: number, z: number, s: number) {
  put(b, GEO.box, toon(0x3a6aa8), [x, 0.22, z - 0.4], [0.32, 0.44, 0.18], [0, 0.3, 0]);
  put(b, GEO.box, toon(0x2a2a30), [x, 0.47, z - 0.4], [0.12, 0.06, 0.03], [0, 0.3, 0]);
  put(b, GEO.box, toon(0x5a7a4a), [x + s * 0.2, 0.16, z + 0.15], [0.3, 0.32, 0.22], [0.4, 0, 0]);
  put(b, GEO.ballLo, toon(0x5a7a4a), [x + s * 0.2, 0.3, z + 0.12], [0.15, 0.08, 0.11]);
  put(b, GEO.ballLo, toon(0xc8584a), [x - s * 0.1, 0.16, z + 0.55], [0.2, 0.16, 0.2]);
  put(b, GEO.ballLo, toon(0xc8584a), [x - s * 0.1, 0.32, z + 0.55], 0.06);
  // 손전등: 줄 쪽으로 빛을 비춘다
  const fx = x - s * 0.35;
  const fz = z + 0.15;
  put(b, GEO.cylLo, toon(0x2a2a30), [fx, 0.05, fz], [0.035, 0.18, 0.035], [0, 0, Math.PI / 2]);
  put(b, GEO.disc, basic(0xffffff), [fx - s * 0.091, 0.05, fz], 0.034, [0, (-s * Math.PI) / 2, 0]);
  put(b, GEO.disc, basic(FLASH, { map: glow(), additive: true, opacity: 0.35 }), [fx - s * 0.75, 0.026, fz], [0.85, 0.4, 1], [-Math.PI / 2, 0, 0]);
  glowCard(b, fx - s * 0.12, 0.08, fz + 0.04, 0.45, FLASH, 0.6);
}

/** 쓰러진 통나무(앉아 쉬는 자리) */
function log(b: THREE.Group, x: number, z: number) {
  put(b, GEO.cylLo, toon(0x6a4a30), [x, 0.16, z], [0.16, 1.2, 0.16], [Math.PI / 2, 0, 0.1]);
  for (const d of [-1, 1]) put(b, GEO.disc, toon(0xc8a070), [x + d * 0.06, 0.16, z + d * 0.6], 0.15, [0, d > 0 ? 0 : Math.PI, 0]);
}

/** 나무 이정표('우주선 발사장' + 화살표) */
function signpost(b: THREE.Group, x: number, z: number, s: number, T: EscTex) {
  const wood = toon(0x5a3a22);
  put(b, GEO.box, wood, [x, 0.8, z], [0.1, 1.6, 0.1]);
  const ry = -s * FACE;
  put(b, GEO.box, toon(0x4a2e1a), nudge(x, 1.42, z, ry, -0.03), [0.98, 0.4, 0.04], [0, ry, 0]);
  put(b, GEO.plane, toonMap(T.posts![s < 0 ? 0 : 1], { emissive: 0.25 }), nudge(x, 1.42, z, ry, 0.0), [0.95, 0.38, 1], [0, ry, 0]);
}

/** 길 양옆 나무 난간: 말뚝 + 밧줄(높은 곳일수록 두 줄) */
function ropeRail(b: THREE.Group, double: boolean) {
  const wood = toon(0x6a4a2e);
  const rope = toon(0xc8a878);
  for (const s of [-1, 1]) {
    const x = s * (LANE - 0.1);
    put(b, GEO.cylLo, wood, [x, 0.42, BLOCK / 2], [0.05, 0.84, 0.05]);
    put(b, GEO.cylLo, toon(0x4a3222), [x, 0.85, BLOCK / 2], [0.055, 0.03, 0.055]);
    for (const y of double ? [0.72, 0.42] : [0.7]) {
      // 살짝 처진 밧줄: 반 블록씩 두 토막
      for (const d of [-1, 1]) put(b, GEO.cylLo, rope, [x, y - 0.04, d * BLOCK * 0.25], [0.018, BLOCK / 2 + 0.02, 0.018], [Math.PI / 2 + d * 0.06, 0, 0]);
    }
  }
}

/** 산비탈(흙·바위 판을 비스듬히 세운다) + 위 평지. 평지 끝(x)과 높이(y)를 돌려준다 */
function slope(b: THREE.Group, s: number, T: EscTex, h: number, tilt: number, top: number): { x: number; y: number } {
  const cx = s * (2.75 + (Math.sin(tilt) * h) / 2);
  put(b, GEO.box, toonMap(T.cliff!, { emissive: 0.12 }), [cx, (Math.cos(tilt) * h) / 2, 0], [0.3, h, BLOCK + 0.004], [0, 0, -s * tilt]);
  const tx = s * (2.75 + Math.sin(tilt) * h);
  const ty = Math.cos(tilt) * h;
  put(b, GEO.box, toon(top), [tx + s * 3, ty - 0.1, 0], [6, 0.2, BLOCK + 0.004]);
  return { x: tx, y: ty };
}

/** 블록 7개마다(왼쪽): 비탈에 뚫린 돌 아치 터널 입구 */
function tunnelPortal(b: THREE.Group, T: EscTex) {
  const stone = toon(0x6a6460);
  const x = -2.7;
  for (const dz of [-0.85, 0.85]) put(b, GEO.box, stone, [x, 1.1, dz], [0.45, 2.2, 0.4]);
  put(b, GEO.box, stone, [x, 2.4, 0], [0.5, 0.42, 2.1]);
  put(b, GEO.box, toon(0x58524e), [x, 2.7, 0], [0.4, 0.18, 1.6]);
  put(b, GEO.plane, basic(0x0c0a0a), [x + 0.05, 1.1, 0], [1.3, 2.2, 1], [0, Math.PI / 2, 0]);
  // 터널 안 먼 불빛
  glowCard(b, x - 0.1, 1.0, 0, 1.2, LANTERN, 0.35);
  put(b, GEO.plane, toonMap(T.signs![0], { side: THREE.DoubleSide, emissive: 0.3 }), [-2.45, 3.1, 0.45], [1.2, 0.44, 1], [0, FACE, 0]);
  for (const dz of [-0.85, 0.85]) {
    put(b, GEO.ballLo, basic(0xffe8b0), [x + 0.3, 1.9, dz], 0.07);
    glowCard(b, x + 0.35, 1.9, dz + 0.05, 1.1, LANTERN, 0.6);
  }
  floorPool(b, -2.1, 0, 1.6, LANTERN);
}

/** 블록 7개마다(오른쪽): 협곡 위로 뻗은 출렁다리 입구 */
function ropeBridge(b: THREE.Group, T: EscTex) {
  const wood = toon(0x6a4a2e);
  const rope = toon(0xc8a878);
  const x = 2.45;
  // 아래는 깊은 협곡(어둡게)
  put(b, GEO.box, basic(0x0a0a12), [5.2, 0.012, 0], [5.4, 0.02, BLOCK + 0.004]);
  for (const dz of [-0.6, 0.6]) {
    put(b, GEO.box, wood, [x, 1.2, dz], [0.18, 2.4, 0.18]);
    put(b, GEO.cone, toon(0x4a3222), [x, 2.5, dz], [0.14, 0.2, 0.14]);
  }
  put(b, GEO.box, wood, [x, 2.2, 0], [0.2, 0.16, 1.5]);
  put(b, GEO.plane, toonMap(T.signs![1], { side: THREE.DoubleSide, emissive: 0.3 }), [x - 0.12, 1.75, 0.1], [1.0, 0.37, 1], [0, -FACE, 0]);
  // 발판(널빤지)과 손잡이 밧줄
  const plank = toon(0x8a6a44);
  for (let k = 0; k < 10; k++) put(b, GEO.box, plank, [x + 0.4 + k * 0.42, 0.28 - Math.sin((k / 9) * Math.PI) * 0.12, 0], [0.34, 0.05, 0.9]);
  for (const dz of [-0.48, 0.48]) {
    put(b, GEO.cylLo, rope, [x + 2.3, 0.92, dz], [0.02, 4.2, 0.02], [0, 0, Math.PI / 2]);
    put(b, GEO.cylLo, rope, [x + 2.3, 0.3, dz], [0.02, 4.2, 0.02], [0, 0, Math.PI / 2]);
    for (let k = 0; k < 6; k++) put(b, GEO.cylLo, rope, [x + 0.5 + k * 0.75, 0.6, dz], [0.012, 0.62, 0.012]);
  }
  torch(b, x - 0.35, -0.9);
}

// 발사장 소품

/** 철망 펜스(기둥 + 철망 판 + 위 철조망) */
function chainFence(b: THREE.Group, s: number, T: EscTex, wire: boolean) {
  const x = s * 3.3;
  const steel = toon(0x7a808a);
  put(b, GEO.cylLo, steel, [x, 1.0, BLOCK / 2], [0.045, 2.0, 0.045]);
  put(b, GEO.cylLo, steel, [x, 2.0, 0], [0.03, BLOCK + 0.004, 0.03], [Math.PI / 2, 0, 0]);
  put(b, GEO.plane, toonMap(T.fence!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [x, 1.0, 0], [BLOCK + 0.004, 1.95, 1], [0, (-s * Math.PI) / 2, 0]);
  if (wire) for (const dz of [-0.87, 0, 0.87]) put(b, GEO.torus, toon(0x9aa0aa), [x, 2.18, dz], [0.16, 0.16, 0.6]);
}

/** 탐조등 탑(철골 + 위에서 줄 쪽으로 비추는 빛기둥) */
function floodTower(b: THREE.Group, x: number, z: number, s: number, pool: boolean) {
  const steel = toon(0x8a8e98);
  const h = 4.0;
  for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] as const) put(b, GEO.cylLo, steel, [x + dx, h / 2, z + dz], [0.025, h, 0.025]);
  for (let y = 0.7; y < h; y += 0.8) {
    put(b, GEO.box, steel, [x, y, z - 0.17], [0.36, 0.03, 0.03]);
    put(b, GEO.box, steel, [x, y, z + 0.17], [0.36, 0.03, 0.03]);
  }
  put(b, GEO.box, toon(0x2a2e36), [x - s * 0.05, h + 0.2, z], [0.14, 0.55, 0.85], [0, 0, s * 0.35]);
  const lamp = basic(0xfffaf0);
  for (const dy of [0.08, 0.32]) for (const dz of [-0.2, 0.2]) put(b, GEO.box, lamp, [x - s * 0.14 + s * dy * 0.34, h + dy, z + dz], [0.02, 0.18, 0.3], [0, 0, s * 0.35]);
  glowCard(b, x - s * 0.3, h + 0.2, z + 0.15, 2.6, FLOOD, 0.6);
  put(b, GEO.cone, basic(FLOOD, { additive: true, opacity: 0.07 }), [x - s * 0.7, h / 2 + 0.1, z], [0.95, h, 0.95], [0, 0, -s * 0.35]);
  if (pool) floorPool(b, x - s * 1.4, z, 2.6, FLOOD);
}

/** 정비 차량(노란 견인차 + 주황 경광등) */
function tugTruck(b: THREE.Group, x: number, z: number, s: number, T: EscTex) {
  const yel = toon(0xe8b020);
  put(b, GEO.box, yel, [x, 0.34, z + 0.15], [0.8, 0.36, 1.3]);
  put(b, GEO.box, toon(0xeef0f4), [x, 0.78, z - 0.25], [0.72, 0.52, 0.5]);
  put(b, GEO.box, basic(0x1a2030), [x, 0.84, z - 0.01], [0.62, 0.26, 0.02]);
  put(b, GEO.box, toonMap(T.stripe!), [x, 0.2, z + 0.81], [0.8, 0.14, 0.03]);
  const tire = toon(0x18181c);
  for (const dz of [-0.35, 0.55]) for (const dx of [-0.38, 0.38]) put(b, GEO.cylLo, tire, [x + dx, 0.16, z + dz], [0.16, 0.1, 0.16], [0, 0, Math.PI / 2]);
  put(b, GEO.ballLo, basic(0xffa030), [x, 1.1, z - 0.25], [0.07, 0.06, 0.07]);
  glowCard(b, x, 1.12, z - 0.2, 0.9, EMBER, 0.6);
  // 연료 호스
  put(b, GEO.cylLo, toon(0x1a1a1e), [x - s * 0.5, 0.04, z + 0.4], [0.03, 0.9, 0.03], [Math.PI / 2, 0, 0.4]);
}

/** 화물 컨테이너 두 개 */
function containers(b: THREE.Group, x: number, z: number, r: () => number) {
  const cols = [0x2a6a9a, 0xc84a2a, 0x3a7a4a, 0x8a8a92];
  const a = Math.floor(r() * cols.length);
  put(b, GEO.box, toon(cols[a]), [x, 0.45, z], [0.9, 0.9, 1.6]);
  put(b, GEO.box, toon(shade(cols[a], -0.25)), [x, 0.92, z], [0.92, 0.04, 1.62]);
  put(b, GEO.box, toon(cols[(a + 1) % cols.length]), [x + 0.04, 1.35, z + 0.1], [0.86, 0.86, 1.3], [0, 0.08, 0]);
}

/** 용접 카트(가스통 두 개 + 튀는 불꽃) */
function weldCart(b: THREE.Group, x: number, z: number, s: number) {
  put(b, GEO.box, toon(0x3a3e46), [x, 0.3, z], [0.4, 0.5, 0.6]);
  for (const [dz, c] of [[-0.12, 0x2a6a4a], [0.12, 0xc83a3a]] as const) {
    put(b, GEO.cyl, toon(c), [x + s * 0.05, 0.85, z + dz], [0.08, 0.6, 0.08]);
    put(b, GEO.ballLo, toon(c), [x + s * 0.05, 1.15, z + dz], 0.08);
  }
  put(b, GEO.ballLo, basic(0xfff4c0), [x - s * 0.4, 0.5, z + 0.3], 0.05);
  glowCard(b, x - s * 0.4, 0.5, z + 0.35, 1.0, SPARK, 0.6);
}

/** 안내판('방주 1호 탑승 대기선', 다리 두 개, 카메라 쪽) */
function standSign(b: THREE.Group, x: number, z: number, s: number, T: EscTex) {
  const ry = -s * FACE;
  const steel = toon(0x5a5e66);
  for (const d of [-0.42, 0.42]) {
    const [px, , pz] = nudge(x, 0, z, ry + Math.PI / 2, d);
    put(b, GEO.cylLo, steel, [px, 0.75, pz], [0.03, 1.5, 0.03]);
  }
  put(b, GEO.box, toon(0x14204a), nudge(x, 1.48, z, ry, -0.03), [1.22, 0.45, 0.04], [0, ry, 0]);
  put(b, GEO.plane, toonMap(T.signs![0], { emissive: 0.35 }), nudge(x, 1.48, z, ry, 0.0), [1.18, 0.4, 1], [0, ry, 0]);
}

/** 먼 발사탑 실루엣 */
function farTower(b: THREE.Group, s: number, T: EscTex, k: number, dist: number, h: number) {
  put(b, GEO.plane, basic(0xffffff, { map: T.towers![k % T.towers!.length], alphaTest: 0.5 }), [s * dist, h / 2 - 0.05, 0], [BLOCK + 0.01, h, 1], [0, (-s * Math.PI) / 2, 0]);
}

/** 블록 7개마다(왼쪽): 발사대 위 거대한 로켓 + 정비탑 */
function launchRocket(b: THREE.Group, T: EscTex, big: boolean) {
  const x = big ? -5.3 : -5.0;
  const R = big ? 0.9 : 0.7;
  const H = big ? 7.5 : 6.0;
  put(b, GEO.box, toon(0x5a5e68), [x, 0.15, 0], [2.6, 0.3, 2.5]);
  put(b, GEO.cyl, toonMap(T.tank!), [x, 0.3 + H / 2, 0], [R, H, R]);
  put(b, GEO.cone, toon(0xd83a3a), [x, 0.3 + H + R * 0.7, 0], [R, R * 1.4, R]);
  const fin = toon(0xd83a3a);
  for (const dz of [-1, 1]) put(b, GEO.box, fin, [x, 0.9, dz * R * 1.05], [0.1, 1.2, 0.55]);
  const white = toon(0xe4e8ee);
  for (const dz of [-1, 1]) {
    put(b, GEO.cyl, white, [x, 0.3 + H * 0.3, dz * (R + 0.3)], [0.3, H * 0.6, 0.3]);
    put(b, GEO.cone, white, [x, 0.3 + H * 0.6 + 0.25, dz * (R + 0.3)], [0.3, 0.5, 0.3]);
  }
  // 정비탑(로켓 바깥쪽) + 팔
  const red = toon(0xb8482a);
  const tx = x - R - 0.8;
  for (const dz of [-0.35, 0.35]) put(b, GEO.box, red, [tx, (H + 1) / 2, dz], [0.08, H + 1, 0.08]);
  for (let y = 0.8; y < H + 1; y += 0.9) put(b, GEO.box, red, [tx, y, 0], [0.5, 0.06, 0.78]);
  for (const y of [H * 0.45, H * 0.8]) put(b, GEO.box, red, [tx + 0.5, y, 0], [0.9, 0.1, 0.2]);
  put(b, GEO.ballLo, basic(0xff4a3a), [tx, H + 1.1, 0], 0.08);
  glowCard(b, tx, H + 1.1, 0.05, 1.0, ALARM, 0.55);
  // 발사대 증기와 탐조 빛
  glowCard(b, x + 1.2, 0.6, 0.8, 2.6, FLOOD, 0.35);
  floorPool(b, x + 1.6, 0, 3.0, FLOOD);
}

/** 블록 7개마다(오른쪽): 빛나는 탑승 게이트 아치 + 밖으로 뻗은 탑승 통로 */
function boardingArch(b: THREE.Group, T: EscTex) {
  const x = 2.7;
  const white = toon(0xe8eef6);
  for (const dz of [-0.8, 0.8]) {
    put(b, GEO.box, white, [x, 1.5, dz], [0.4, 3.0, 0.3]);
    put(b, GEO.box, basic(CYAN), [x - 0.21, 1.5, dz], [0.02, 2.7, 0.06]);
  }
  put(b, GEO.box, white, [x, 3.1, 0], [0.5, 0.3, 1.9]);
  put(b, GEO.plane, basic(0x7af0ff, { map: glow(), additive: true, opacity: 0.6 }), [x + 0.15, 1.4, 0], [1.4, 2.8, 1], [0, -Math.PI / 2, 0]);
  put(b, GEO.plane, toonMap(T.signs![2], { side: THREE.DoubleSide, emissive: 0.35 }), [x - 0.05, 3.55, 0.3], [1.2, 0.44, 1], [0, -FACE, 0]);
  // 탑승 통로(로켓 쪽으로 뻗는 회색 관)
  put(b, GEO.box, toon(0x8a909c), [x + 2.3, 1.6, 0], [4.0, 1.3, 1.3]);
  put(b, GEO.box, basic(CYAN), [x + 2.3, 1.0, 0.66], [4.0, 0.05, 0.02]);
  for (const dx of [1.2, 3.4]) put(b, GEO.cylLo, toon(0x5a5e66), [x + dx, 0.5, 0], [0.12, 1.0, 0.12]);
  floorPool(b, 2.2, 0, 1.8, CYAN);
}

// ───────── 블록 ─────────

const CAR_COLORS = [0x8a2a2a, 0x2a4a7a, 0xd8d8d8, 0x3a3a3a, 0x2a6a5a];

function* cityBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  const cv = st.escV ?? 0;
  stanchions(b, st);
  yield;
  for (const s of [-1, 1]) {
    const v = (i + (s > 0 ? 1 : 0)) % T.buildings!.length;
    // 빌딩: 몸체 + 창문 앞면 + 옥상 난간
    put(b, GEO.box, toon(0x24222c), [s * 4.1, 2.3, 0], [2.2, 4.6, BLOCK - 0.04]);
    put(b, GEO.plane, toonMap(T.buildings![v], { emissive: 0.4 }), [s * 2.995, 2.3, 0], [BLOCK - 0.04, 4.6, 1], [0, (-s * Math.PI) / 2, 0]);
    put(b, GEO.box, toon(0x34323e), [s * 4.1, 4.66, 0], [2.3, 0.12, BLOCK]);
    if ((i + v) % 3 === 0) antenna(b, s * 3.6, (r() - 0.5) * 1.2);
    // 정전(v2): 빌딩 2층 처마마다 붉은 경광등
    if (cv >= 2 && (i + v) % 2 === 0) beacon(b, s * 2.93, 2.2, (r() - 0.5) * 1.4);
    // 건물 앞 보도
    put(b, GEO.box, toon(0x5a5864), [s * 2.65, 0.05, 0], [0.7, 0.1, BLOCK]);
    yield;
    // 벽에 붙은 대피 안내(블록 하나 걸러)
    if ((i + (s > 0 ? 1 : 0)) % 2 === 0) {
      put(b, GEO.plane, basic(0xffffff, { map: T.arrows![s < 0 ? 0 : 1] }), [s * 2.985, 1.72, 0.3], [1.1, 0.33, 1], [0, (-s * Math.PI) / 2, 0]);
    }
    // 길가 소품(블록마다 바뀐다)
    const k = (i + (s > 0 ? 2 : 0)) % 5;
    const x = s * 2.05;
    if (k === 0) {
      streetLight(b, s * 1.55, 0.6, s, cv < 2);
      trafficCone(b, s * 1.6, -0.7);
    } else if (k === 1 || (k === 4 && cv === 1)) car(b, s * 2.15, (r() - 0.5) * 0.4, CAR_COLORS[(i + (s > 0 ? 1 : 0) + k) % CAR_COLORS.length]);
    else if (k === 2) {
      barrier(b, s * 1.75, 0, T);
      trafficCone(b, s * 2.3, 0.85);
    } else if (k === 3) warnPole(b, s * 1.9, -0.3, s, T);
    else scooterBags(b, x, (r() - 0.5) * 0.6, s);
    yield;
  }
  if (i % 7 === 3) newsBoard(b, T);
}

/** 기지 소품 순서: 0 상자 1 드럼통 2 모래주머니 3 발전기 4 선반 5 관제 콘솔 */
const BUNKER_CYCLE = [
  [0, 1, 2, 3, 4],
  [0, 4, 1, 0, 2],
  [5, 0, 3, 5, 1],
];

function* bunkerBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  const bv = st.escV ?? 0;
  stanchions(b, st);
  yield;
  for (const s of [-1, 1]) {
    // 바위 벽 + 울퉁불퉁 바위 덩이 + 기울어진 천장 바위
    put(b, GEO.box, toon(0x2e2620), [s * 3.05, 1.9, 0], [0.3, 3.8, BLOCK + 0.004]);
    put(b, GEO.plane, toonMap(T.rock!, { emissive: 0.12 }), [s * 2.895, 1.9, 0], [BLOCK + 0.004, 3.8, 1], [0, (-s * Math.PI) / 2, 0]);
    for (let k = 0; k < 3; k++) {
      const low = k < 2;
      put(b, GEO.ballLo, toon(shade(0x4a3e34, (r() - 0.5) * 0.25)), [s * (2.82 - r() * 0.12), low ? 0.12 : 3.5, (r() - 0.5) * 2.2], [0.3 + r() * 0.25, low ? 0.22 + r() * 0.2 : 0.35, 0.35 + r() * 0.35]);
    }
    put(b, GEO.box, toon(0x2a221c), [s * 2.62, 3.95, 0], [1.0, 0.3, BLOCK + 0.02], [0, 0, -s * 0.35]);
    // 벽을 따라가는 전선 다발
    for (const y of [2.3, 2.45]) put(b, GEO.cylLo, toon(0x1a1a1e), [s * 2.85, y, 0], [0.025, BLOCK + 0.004, 0.025], [Math.PI / 2, 0, 0]);
    yield;
    // 강철 지지대(블록마다) + 작업등(블록 하나 걸러)
    // 깊은 보급 구역(v1)은 작업등이 블록마다
    frameLamp(b, s, T, bv === 1 || (i + (s > 0 ? 1 : 0)) % 2 === 0);
    put(b, GEO.box, toon(0x4a4e56), [s * 2.45, 3.35, 0], [0.14, 0.16, BLOCK + 0.004]);
    if (i % 7 === 3) {
      blastDoor(b, s, T);
      yield;
      continue;
    }
    const cyc = vp(bv, BUNKER_CYCLE);
    const k0 = cyc[(i + (s > 0 ? 2 : 0)) % cyc.length];
    const k = k0 === 5 && !T.screens ? 0 : k0;
    const x = s * 2.15;
    const z = (r() - 0.5) * 0.4 - 0.3;
    if (k === 0) crates(b, x, z, T, r);
    else if (k === 1) drums(b, x, z);
    else if (k === 2) sandbags(b, s * 1.7, z);
    else if (k === 3) generator(b, x, z, s);
    else if (k === 4) shelf(b, s * 2.5, z, r);
    else consoleDesk(b, s * 2.25, z, s, T, i + (s > 0 ? 1 : 0));
    // 출입 금지 표지(벽). 관제실 근처(v2)는 관제실 표지가 번갈아 붙는다
    if ((i + (s > 0 ? 1 : 0)) % 3 === 0) {
      const sign = bv >= 2 && i % 2 === 0 ? T.signs![1] : T.signs![0];
      put(b, GEO.plane, toonMap(sign, { emissive: 0.3 }), [s * 2.885, 1.85, -0.5], [0.95, 0.35, 1], [0, (-s * Math.PI) / 2, 0]);
    }
    yield;
  }
}

function* factoryBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  stanchions(b, st);
  yield;
  const yel = toon(0xe8b020);
  for (const s of [-1, 1]) {
    const v = (i + (s > 0 ? 1 : 0)) % T.walls!.length;
    // 골강판 벽 + 벽 위 파란 조명 띠
    put(b, GEO.box, toon(0x2a3038), [s * 3.25, 2.1, 0], [0.3, 4.2, BLOCK + 0.004]);
    put(b, GEO.plane, toonMap(T.walls![v], { emissive: 0.25 }), [s * 3.095, 2.1, 0], [BLOCK + 0.004, 4.2, 1], [0, (-s * Math.PI) / 2, 0]);
    put(b, GEO.box, basic(CYAN), [s * 3.08, 3.95, 0], [0.03, 0.05, BLOCK + 0.004]);
    // 노란 크레인 레일(블록마다) + 기둥(블록 하나 걸러)
    put(b, GEO.box, yel, [s * 2.55, 3.55, 0], [0.18, 0.22, BLOCK + 0.004]);
    if (i % 2 === 0) {
      put(b, GEO.box, yel, [s * 2.55, 1.75, BLOCK / 2], [0.2, 3.5, 0.2]);
      put(b, GEO.box, toon(0x3a3a40), [s * 2.55, 0.06, BLOCK / 2], [0.42, 0.12, 0.42]);
      put(b, GEO.box, basic(0xff8a30), [s * 2.44, 2.9, BLOCK / 2], [0.02, 0.1, 0.1]);
    }
    yield;
    if (i % 7 === 3) {
      rocketSection(b, s, T);
      yield;
      continue;
    }
    if ((i + (s > 0 ? 1 : 0)) % 3 === 1) craneHook(b, s, -0.6);
    const k = (i + (s > 0 ? 2 : 0)) % 4;
    const x = s * 2.1;
    if (k === 0) fuelTank(b, x, 0, T);
    else if (k === 1) noseCone(b, x, 0.1);
    else if (k === 2) {
      engineBell(b, s * 2.2, -0.2);
      robotArm(b, s * 2.55, 0.75, s);
    } else {
      conveyor(b, s, r);
      robotArm(b, s * 2.6, -0.4, s);
    }
    // 홀로그램 안내판(블록 하나 걸러)
    if ((i + (s > 0 ? 1 : 0)) % 2 === 1) {
      put(b, GEO.plane, basic(0x7ae8ff, { map: T.holos![(i + (s > 0 ? 1 : 0)) % T.holos!.length], additive: true, opacity: 0.85 }), [s * 2.35, 2.75, 0.5], [1.1, 0.55, 1], [0, -s * FACE, 0]);
    }
    yield;
  }
}

function* portBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  stanchions(b, st);
  yield;
  const white = toon(0xe8eef6);
  for (const s of [-1, 1]) {
    const v = (i + (s > 0 ? 1 : 0)) % T.windows!.length;
    // 큰 창(별하늘·발사대) + 흰 기둥 + 네온
    put(b, GEO.box, toon(0x1e2438), [s * 3.1, 1.9, 0], [0.24, 3.8, BLOCK + 0.004]);
    put(b, GEO.plane, basic(0xffffff, { map: T.windows![v] }), [s * 2.975, 1.9, 0], [BLOCK + 0.004, 3.8, 1], [0, (-s * Math.PI) / 2, 0]);
    put(b, GEO.box, white, [s * 2.85, 1.9, BLOCK / 2], [0.28, 3.8, 0.3]);
    put(b, GEO.box, basic(CYAN), [s * 2.7, 1.9, BLOCK / 2], [0.02, 3.4, 0.06]);
    // 위 처마(안쪽으로 기울어진 흰 판) + 처마 끝 네온 + 바닥 네온
    put(b, GEO.box, white, [s * 2.55, 3.95, 0], [0.9, 0.1, BLOCK + 0.02], [0, 0, -s * 0.25]);
    put(b, GEO.box, basic(CYAN), [s * 2.12, 3.84, 0], [0.04, 0.04, BLOCK + 0.02]);
    put(b, GEO.box, basic(CYAN), [s * 2.9, 0.03, 0], [0.05, 0.03, BLOCK + 0.004]);
    yield;
    if (i % 7 === 3) {
      boardingGate(b, s, T, i);
      yield;
      continue;
    }
    const k = (i + (s > 0 ? 1 : 0)) % 4;
    if (k === 0) gateDesk(b, s, T, i + (s > 0 ? 1 : 0));
    else if (k === 1) {
      bench(b, s * 2.1, -0.5, 0x5ad0ff);
      bench(b, s * 2.1, 0.55, 0x5ad0ff);
    } else if (k === 2) departBoard(b, s, T);
    else holoGlobe(b, s);
    // 천장 등(블록 하나 걸러)
    if ((i + (s > 0 ? 0 : 1)) % 2 === 0) {
      put(b, GEO.box, basic(0xe8f8ff), [s * 2.3, 3.72, -0.6], [0.4, 0.03, 0.4]);
      glowCard(b, s * 2.3, 3.6, -0.5, 1.2, CYAN, 0.35);
    }
    void r;
    yield;
  }
}

type MtProp = "torch" | "bags" | "pine" | "rocks" | "post" | "lantern" | "log";
const MT_CYCLE: MtProp[][] = [
  ["torch", "bags", "pine", "post", "lantern", "log"],
  ["torch", "rocks", "bags", "post", "rocks", "lantern"],
  ["lantern", "bags", "rocks", "post", "torch", "lantern"],
];

function* mountainBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  const v = st.escV ?? 0;
  const snow = v >= 2;
  ropeRail(b, v >= 1);
  yield;
  const land = i % 7 === 3;
  for (const s of [-1, 1]) {
    const side = s > 0 ? 1 : 0;
    // 비탈: 숲(v0 양옆 언덕) / 능선(v1 왼쪽은 높은 절벽, 오른쪽은 낭떠러지) / 정상(v2 낮은 눈 언덕)
    const open = s > 0 && (v === 1 || land);
    let top = { x: s * 3.2, y: 0 };
    if (!open) {
      const h = vp(v, [2.6, 3.6, 2.0]);
      const tilt = vp(v, [0.55, 0.28, 0.75]);
      top = slope(b, s, T, h, tilt, vp(v, [0x2a3a26, 0x3a3634, 0xdfe6f2]));
    } else if (!land) {
      // 낭떠러지: 길 밖이 어둡게 꺼지고 가장자리에 바위
      put(b, GEO.box, basic(0x0a0a12), [s * 5.4, 0.012, 0], [5, 0.02, BLOCK + 0.004]);
      boulders(b, s * 2.75, 0, r, snow, 3);
    }
    // 먼 산 능선(양 끝 높이가 같아 이어진다)
    const rv = (i + side * 2) % T.ridges!.length;
    put(b, GEO.plane, basic(0xffffff, { map: T.ridges![rv], alphaTest: 0.5 }), [s * 7.6, top.y + (open ? 1.0 : 2.0), 0], [BLOCK + 0.01, 5.2, 1], [0, (-s * Math.PI) / 2, 0]);
    yield;
    if (!open) {
      // 언덕 위 소나무(숲은 빽빽하고, 능선은 드문드문 작다)
      const n = vp(v, [4, 2, 3]);
      for (let k = 0; k < n; k++) {
        const kk = (0.8 + r() * 0.7) * (v === 1 ? 0.75 : 1);
        pine(b, top.x + s * (0.35 + r() * 2.2), top.y - 0.05, (r() - 0.5) * 2.2, kk, snow);
      }
      if (v === 1) boulders(b, top.x + s * 0.5, (r() - 0.5) * 1.2, r, false, 2);
    }
    yield;
    if (land) {
      if (s < 0) tunnelPortal(b, T);
      else ropeBridge(b, T);
      yield;
      continue;
    }
    const cyc = vp(v, MT_CYCLE);
    const k = cyc[(i + side * 2) % cyc.length];
    const z = (r() - 0.5) * 0.6;
    if (k === "torch") torch(b, s * 1.7, z);
    else if (k === "bags") droppedBags(b, s * 2.0, z, s);
    else if (k === "pine") pine(b, s * 2.25, 0, z, 0.75, snow);
    else if (k === "rocks") boulders(b, s * 2.1, z, r, snow, v === 1 ? 4 : 3);
    else if (k === "post") signpost(b, s * 1.9, -0.3, s, T);
    else if (k === "lantern") lantern(b, s * 2.25, z, s);
    else log(b, s * 2.15, z);
    yield;
  }
}

type LpProp = "cones" | "sign" | "drums" | "flood" | "truck" | "tank" | "weld" | "boxes";
const LP_CYCLE: LpProp[][] = [
  ["cones", "sign", "drums", "flood", "truck"],
  ["truck", "tank", "weld", "flood", "boxes", "truck"],
  ["flood", "tank", "sign", "truck", "boxes"],
  ["flood", "sign", "flood", "cones"],
];

function* launchBlock(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  const v = st.escV ?? 0;
  stanchions(b, st);
  yield;
  const land = i % 7 === 3;
  for (const s of [-1, 1]) {
    const side = s > 0 ? 1 : 0;
    // 철망 펜스(외곽은 위에 철조망까지)
    if (!(land && s > 0)) chainFence(b, s, T, v === 0);
    // 먼 발사탑: 블록 3개에 하나. 발사탑에 가까울수록 크고 가깝다
    if ((i + side * 2) % 3 === 0 && !(land && s < 0)) farTower(b, s, T, i + side, vp(v, [8.6, 8.2, 6.8, 7.4]), vp(v, [4.4, 5.0, 7.2, 6.6]));
    yield;
    if (land) {
      if (s < 0) launchRocket(b, T, v >= 2);
      else boardingArch(b, T);
      yield;
      continue;
    }
    const cyc = vp(v, LP_CYCLE);
    const k = cyc[(i + side * 2) % cyc.length];
    const z = (r() - 0.5) * 0.5;
    if (k === "cones") {
      barrier(b, s * 2.3, 0, T);
      trafficCone(b, s * 1.7, -0.7);
      trafficCone(b, s * 1.75, 0.8);
    } else if (k === "sign") {
      standSign(b, s * 2.1, -0.2, s, T);
      trafficCone(b, s * 1.65, 0.85);
    } else if (k === "drums") drums(b, s * 2.3, z);
    else if (k === "flood") floodTower(b, s * 2.65, z, s, v < 3); // 탑승 직전 구역은 바닥 빛을 바닥 그림에 넣었다
    else if (k === "truck") tugTruck(b, s * 2.3, z, s, T);
    else if (k === "tank") fuelTank(b, s * 2.4, 0, T);
    else if (k === "weld") weldCart(b, s * 2.3, z, s);
    else containers(b, s * 2.55, z, r);
    yield;
  }
}

/** 지구 탈출 블록 하나(정적 메시를 합치기 전 단계). 부르는 쪽이 sceneryBatch.ts의 batchBlocksJob으로 합친다 */
export function* escBlockJob(b: THREE.Group, st: Style, i: number, T: EscTex, r: () => number): Generator<void, void> {
  if (st.esc === "city") yield* cityBlock(b, st, i, T, r);
  else if (st.esc === "mountain") yield* mountainBlock(b, st, i, T, r);
  else if (st.esc === "launchpad") yield* launchBlock(b, st, i, T, r);
  else if (st.esc === "bunker") yield* bunkerBlock(b, st, i, T, r);
  else if (st.esc === "factory") yield* factoryBlock(b, st, i, T, r);
  else yield* portBlock(b, st, i, T, r);
}

// ───────── 줄 맨 앞 입구 ─────────

/** 줄 맨 앞 목적지 입구: 경고 띠 두른 문틀 + 빛이 새는 문 + 이름 간판 + 양옆 경광등 */
export function escGate(st: Style, t: Theme): THREE.Group {
  const g = new THREE.Group();
  const k = st.esc ?? "city";
  const wall = { city: 0x3a3442, mountain: 0x5a4632, bunker: 0x4a4e56, launchpad: 0x5a6070, factory: 0x46505c, spaceport: 0xe8eef6 }[k];
  const door = { city: 0xffc890, mountain: 0xffd8a0, bunker: 0xffe0a0, launchpad: 0xeef6ff, factory: 0xbff4ff, spaceport: 0xbff6ff }[k];
  const light = { city: EMBER, mountain: TORCH, bunker: WORK, launchpad: FLOOD, factory: CYAN, spaceport: CYAN }[k];
  put(g, GEO.box, toon(wall), [0, 1.7, -0.3], [5.2, 3.4, 0.6]);
  put(g, GEO.box, toon(shade(wall, -0.25)), [0, 3.45, -0.3], [5.4, 0.15, 0.7]);
  // 경고 띠 문틀
  const stripe = toonMap(hazardTexture("#1e1c1a", "#f2c230"));
  put(g, GEO.box, stripe, [0, 2.0, 0.02], [1.9, 0.14, 0.1]);
  for (const s of [-1, 1]) put(g, GEO.box, stripe, [s * 0.88, 1.0, 0.02], [0.14, 2.0, 0.1]);
  put(g, GEO.plane, basic(door), [0, 0.96, 0.03], [1.6, 1.9, 1]);
  const pool = new THREE.Mesh(GEO.plane, basic(light, { map: glow(), additive: true, opacity: 0.8 }));
  pool.position.set(0, 0.04, 0.9);
  pool.rotation.x = -Math.PI / 2;
  pool.scale.set(2.6, 2.6, 1);
  g.add(pool);
  // 이름 간판
  const name = plateTexture(t.name, t.arrivalTitle, 640, 176, "#14182a", "#ffffff", hex(st.laneEdge));
  put(g, GEO.plane, basic(0xffffff, { map: name }), [0, 2.75, 0.06], [2.8, 0.77, 1]);
  for (const s of [-1, 1]) {
    put(g, GEO.ballLo, basic(0xff4a3a), [s * 1.6, 3.0, 0.05], 0.1);
    const halo = new THREE.Mesh(GEO.plane, basic(ALARM, { map: glow(), additive: true, opacity: 0.55 }));
    halo.position.set(s * 1.6, 3.0, 0.15);
    halo.scale.set(1.2, 1.2, 1);
    g.add(halo);
  }
  return g;
}
