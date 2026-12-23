import * as THREE from "three";
import { isEscapeTheme, isMarsTheme, isUnderworldTheme, type Theme } from "../game/themes";
import type { TimeOfDay } from "../game/Game";
import { toon } from "./characters";
import { batchBlocksJob, batchMaterials } from "./sceneryBatch";
import { uwBlockJob, uwGroundTexture, uwLight, uwStyle, uwTextures, type UwKind, type UwTex } from "./underworld";
import { escBlockJob, escGate, escGroundTexture, escKindOf, escLight, escStyle, escTextures, escVariantOf, type EscKind, type EscTex } from "./escape";
import { marsBlockJob, marsGate, marsGroundTexture, marsLight, marsOf, marsStyle, marsTextures, type MarsKind, type MarsTex } from "./mars";

/**
 * 테마별 배경(바닥·차단봉·가게·소품·입구). 길이 BLOCK짜리 블록 N개를 만들어 두고
 * World가 카메라를 따라 블록을 앞뒤로 돌려 쓴다(무한 스크롤).
 *
 * 성능: 테마의 텍스처를 아틀라스 한 장으로 모으고 블록 안의 정적 메시를 불투명·도려내기·반투명 셋으로 합친다(sceneryBatch.ts). 결과는 테마별로 캐시한다.
 * 텍스처는 캔버스에 직접 그린다(이미지 에셋 없음).
 */

export const BLOCK = 2.6; // 배경 블록 길이(처음 줄 간격 1.3 × 2로 잡았다. 줄 간격과는 따로 움직인다)
export const BLOCKS = 14;
export const SPAN = BLOCK * BLOCKS;
/** 바닥 텍스처 한 장이 덮는 길이(줄 네 칸). 바닥은 이 길이 단위로 맞춰 움직인다 */
export const GROUND_TILE = BLOCK * 2;
const GROUND_W = 16;
export const LANE = 1.2; // 줄 서는 길 반폭
const WALL = 2.3; // 가게 앞면 x

export const FONT = "'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";

export interface SceneLight {
  hemiSky: number;
  hemiGround: number;
  hemi: number;
  sun: number;
  sunColor: number;
  fill: number;
  /** 보조광 색(기본 차가운 흰색) */
  fillColor?: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  exposure: number;
  /** 줄 주변만 밝히는 가로등 빛(저녁·밤에 사람을 잘 보이게) */
  glow?: number;
  glowColor?: number;
}

export interface Particles {
  tex: THREE.Texture;
  colors: number[];
  size: number;
  fall: number; // 떨어지는 속도(음수면 떠오름)
  sway: number;
}

export interface Scenery {
  blocks: THREE.Group[]; // userData.baseZ 보유
  ground: THREE.Mesh;
  light: SceneLight;
  particles: Particles | null;
  /** 줄 맨 앞 입구(도착 연출) */
  makeGate: () => THREE.Group;
}

let aniso = 4;
export function setAnisotropy(n: number) {
  aniso = Math.max(1, Math.min(8, n));
}

// ───────── 도우미 ─────────

export function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
export function shade(c: number, k: number): number {
  const col = new THREE.Color(c);
  if (k >= 0) col.lerp(new THREE.Color(0xffffff), k);
  else col.lerp(new THREE.Color(0x000000), -k);
  return col.getHex();
}

export function rrect(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, r: number) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

function heart(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.beginPath();
  x.moveTo(cx, cy + s * 0.35);
  x.bezierCurveTo(cx - s, cy - s * 0.4, cx - s * 0.45, cy - s * 1.05, cx, cy - s * 0.45);
  x.bezierCurveTo(cx + s * 0.45, cy - s * 1.05, cx + s, cy - s * 0.4, cx, cy + s * 0.35);
  x.fill();
}

export function star(x: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  x.closePath();
  x.fill();
}

/** 결정적 난수(테마·블록별로 늘 같은 배치) */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function fitText(x: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = 700) {
  let s = size;
  do {
    x.font = `${weight} ${s}px ${FONT}`;
    s -= 2;
  } while (x.measureText(text).width > maxW && s > 10);
}

// ───────── 공유 지오메트리 ─────────

export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 8),
  ball: new THREE.SphereGeometry(1, 14, 10),
  ballLo: new THREE.SphereGeometry(1, 8, 6),
  cone: new THREE.ConeGeometry(1, 1, 14),
  pyramid: new THREE.ConeGeometry(1, 1, 4),
  torus: new THREE.TorusGeometry(1, 0.08, 6, 20),
  awning: new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true, Math.PI / 2, Math.PI / 2),
  disc: new THREE.CircleGeometry(1, 20),
};

type Mat = THREE.Material;
const basicCache = new Map<string, THREE.MeshBasicMaterial>();
export function basic(color: number, opts: { map?: THREE.Texture; transparent?: boolean; opacity?: number; additive?: boolean; alphaTest?: number } = {}): THREE.MeshBasicMaterial {
  const key = `${color}_${opts.map?.uuid ?? ""}_${opts.opacity ?? 1}_${opts.additive ? 1 : 0}_${opts.alphaTest ?? 0}`;
  let m = basicCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      ...(opts.map ? { map: opts.map } : {}),
      transparent: opts.transparent || (opts.opacity ?? 1) < 1 || !!opts.additive,
      opacity: opts.opacity ?? 1,
      depthWrite: !opts.additive && (opts.opacity ?? 1) >= 1,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      alphaTest: opts.alphaTest ?? 0,
      side: THREE.DoubleSide,
      // 반투명 양면은 기본이면 뒷면·앞면 두 번 그리며 매번 셰이더를 다시 확인한다. 한 번에 그린다
      forceSinglePass: true,
    });
    basicCache.set(key, m);
  }
  return m;
}
const mapCache = new Map<string, THREE.MeshToonMaterial>();
export function toonMap(map: THREE.Texture, opts: { side?: THREE.Side; emissive?: number; alphaTest?: number } = {}): THREE.MeshToonMaterial {
  const key = `${map.uuid}_${opts.side ?? 0}_${opts.emissive ?? 0}_${opts.alphaTest ?? 0}`;
  let m = mapCache.get(key);
  if (!m) {
    const base = toon(0xffffff);
    m = new THREE.MeshToonMaterial({
      color: 0xffffff,
      map,
      gradientMap: base.gradientMap,
      side: opts.side ?? THREE.FrontSide,
      alphaTest: opts.alphaTest ?? 0,
      transparent: false,
    });
    if (opts.emissive) {
      m.emissive.setHex(0xffffff);
      m.emissiveMap = map;
      m.emissiveIntensity = opts.emissive;
    }
    mapCache.set(key, m);
  }
  return m;
}

/** 메시 하나 만들어 parent에 붙이기 */
export function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: Mat, pos: [number, number, number], scale: number | [number, number, number] = 1, rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (typeof scale === "number") m.scale.setScalar(scale);
  else m.scale.set(...scale);
  m.rotation.set(...rot);
  parent.add(m);
  return m;
}

const VC_TOON = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toon(0xffffff).gradientMap });

/** 한쪽 면만 있는 얇은 지오메트리 */
const OPEN_GEO = new Set<THREE.BufferGeometry>([GEO.plane, GEO.disc, GEO.awning]);

/** 작은 부품용 거친 지오메트리(가까이서도 몇 픽셀 차이라 눈에 띄지 않는다) */
const SMALL = {
  ball: new THREE.SphereGeometry(1, 10, 7),
  ballLo: new THREE.SphereGeometry(1, 7, 5),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 6),
  wire: new THREE.CylinderGeometry(1, 1, 1, 3),
};
/** 빛 번짐 판: 네 귀퉁이는 늘 투명하므로 팔각형으로 잘라 칠하는 넓이를 22% 줄인다 */
const GLOW_CARD = (() => {
  const a = 0.485;
  const t = a * Math.tan(Math.PI / 8);
  const pts = [[a, -t], [a, t], [t, a], [-t, a], [-a, t], [-a, -t], [-t, -a], [t, -a]];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x, y, 0]), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0, 1]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x + 0.5, y + 0.5]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  return g;
})();
function detail(g: THREE.BufferGeometry, m: THREE.Matrix4, mat: THREE.Material): THREE.BufferGeometry {
  if (g === GEO.plane) return glowTex && (mat as THREE.MeshBasicMaterial).map === glowTex ? GLOW_CARD : g;
  const e = m.elements;
  const r = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
  if (g === GEO.ball) return r < 0.13 && Math.hypot(e[4], e[5], e[6]) < 0.13 ? SMALL.ball : g;
  if (g === GEO.ballLo) return r < 0.055 ? SMALL.ballLo : g;
  if (g === GEO.cyl) return r < 0.1 ? SMALL.cyl : g;
  if (g === GEO.cylLo) return r < 0.01 ? SMALL.wire : r < 0.03 ? SMALL.cylLo : g;
  return g;
}

// ───────── 테마 스타일 ─────────

type Ground = "paver" | "carpet" | "park" | "night" | "tile" | "water" | "court" | "hall" | "esc" | "mars";
type Kind = "shops" | "booths" | "restroom" | "uw" | "esc" | "mars";

export interface Style {
  kind: Kind;
  /** 저승 줄(삼도천·염라 심판정·환생 접수처) */
  uw?: UwKind;
  /** 지구 탈출 줄(운석 경보 도시·산길 대피로·동굴 비밀 기지·야외 발사장 등) */
  esc?: EscKind;
  /** 지구 탈출 줄의 구역 안 변형(0부터. 테마 id 끝 숫자 2→1, 3→2, 4→3) */
  escV?: number;
  /** 화성 줄(사막·바위 협곡·얼음 지대·기지)과 구역 안 변형 */
  mars?: MarsKind;
  marsV?: number;
  ground: Ground;
  lane: number;
  laneEdge: number;
  side: number;
  sideLine: number;
  spot: number;
  walls: number[];
  trims: number[];
  awnings: number[];
  names: string[];
  belt: number;
  night: boolean;
  window: "food" | "goods" | "tv" | "none";
  light: SceneLight;
  particles?: { shape: "petal" | "heart" | "confetti" | "sparkle" | "bubble" | "wisp" | "dot"; colors: number[]; size: number; fall: number; sway: number };
}

const DAY: SceneLight = {
  hemiSky: 0xfff6ee,
  hemiGround: 0xc7b3c9,
  hemi: 1.55,
  sun: 1.55,
  sunColor: 0xfff0dc,
  fill: 0.55,
  fog: 0xffe3c2,
  fogNear: 11,
  fogFar: 24,
  exposure: 1,
};

function styleFor(t: Theme): Style {
  if (t.id === "styx" || t.id === "yeomra" || t.id === "rebirth") return uwStyle(t.id, uwLight(t.id));
  const mk = marsOf(t.id);
  if (mk) return marsStyle(mk.kind, marsLight(mk.kind, mk.v), mk.v);
  const ek = escKindOf(t.id);
  if (ek) {
    const v = escVariantOf(t.id);
    return escStyle(ek, escLight(ek, v), v);
  }
  switch (t.id) {
    case "idol":
      return {
        kind: "shops",
        ground: "carpet",
        lane: 0xf9c9de,
        laneEdge: 0xffffff,
        side: 0xe2d6f7,
        sideLine: 0xcfc0ee,
        spot: 0xff5fa2,
        walls: [0xffd6e8, 0xd9ccff, 0xc8ecff, 0xfff0b8, 0xffc2d4],
        trims: [0xff5fa2, 0x7a5cff, 0x4fb8ff, 0xffb700, 0xff7aa8],
        awnings: [0xff5fa2, 0x7a5cff, 0x4fd1ff, 0xffc93c],
        names: ["POP-UP", "굿즈샵", "포토카드", "앨범 가게", "응원봉", "팬카페"],
        belt: 0xff5fa2,
        night: false,
        window: "goods",
        light: { ...DAY, hemiSky: 0xfff2fb, hemiGround: 0xc9b8e8, fog: 0xeadfff },
        particles: { shape: "heart", colors: [0xff7ab6, 0xffffff, 0xb79cff], size: 0.16, fall: 0.35, sway: 0.5 },
      };
    case "amusement":
      return {
        kind: "booths",
        ground: "park",
        lane: 0xfff0d2,
        laneEdge: 0xffd08a,
        side: 0x9ad97f,
        sideLine: 0x7cc663,
        spot: 0xff6b6b,
        walls: [0xffffff, 0xfff4d6, 0xe8f6ff, 0xffe8ee],
        trims: [0xff6b6b, 0x4d96ff, 0xffc93c, 0x6bcb77, 0xb388eb],
        awnings: [0xff6b6b, 0x4d96ff, 0xffc93c, 0xb388eb, 0x6bcb77],
        names: ["츄러스", "솜사탕", "팝콘", "기념품", "풍선", "아이스크림"],
        belt: 0x4d96ff,
        night: false,
        window: "none",
        light: { ...DAY, hemiSky: 0xf4fbff, hemiGround: 0xa9d39a, fog: 0xd6f1ff },
        particles: { shape: "confetti", colors: [0xff6b6b, 0xffd93d, 0x4d96ff, 0x6bcb77, 0xb388eb], size: 0.13, fall: 0.5, sway: 0.8 },
      };
    case "blackfriday":
      return {
        kind: "shops",
        ground: "night",
        lane: 0x3b3e5a,
        laneEdge: 0xffd23f,
        side: 0x4c5070,
        sideLine: 0x5d6285,
        spot: 0xffd23f,
        walls: [0x3a3d5c, 0x4a3f5f, 0x2f4a5e, 0x51405a],
        trims: [0xff3d6e, 0x3de2ff, 0xffd23f, 0x9c6bff],
        awnings: [0xe63946, 0x3d5aff, 0xffb703, 0x9c6bff],
        names: ["SALE", "최대 90%", "1+1 특가", "OPEN 6AM", "가전 할인", "타임 세일"],
        belt: 0xe63946,
        night: true,
        window: "tv",
        light: {
          hemiSky: 0x9aa0d8,
          hemiGround: 0x4a3a5a,
          hemi: 1.35,
          sun: 0.75,
          sunColor: 0xc8d0ff,
          fill: 0.7,
          fog: 0x1f2138,
          fogNear: 10,
          fogFar: 22,
          exposure: 1,
        },
        particles: { shape: "sparkle", colors: [0xffe36a, 0xff6fa8, 0x7ae7ff], size: 0.12, fall: 0.15, sway: 0.3 },
      };
    case "toilet":
      return {
        kind: "restroom",
        ground: "tile",
        lane: 0x7cc3dd,
        laneEdge: 0xffffff,
        side: 0xf3fbfa,
        sideLine: 0xd4e9e6,
        spot: 0xffc93c,
        walls: [0xdff3f0, 0xe8f1fb],
        trims: [0x3f88c5, 0xf26d8f, 0x5cbcae],
        awnings: [0x3f88c5],
        names: ["화장실", "남", "여", "청소 중"],
        belt: 0x3f88c5,
        night: false,
        window: "none",
        // 흰 타일이라 낮 조명을 조금 낮춰 과노출을 막는다
        light: { ...DAY, hemi: 1.2, sun: 1.3, fill: 0.45, hemiSky: 0xeef6ff, hemiGround: 0xa9c4cc, sunColor: 0xfff6ea, fog: 0xd8eeea },
        particles: { shape: "bubble", colors: [0xbfeaff, 0xffffff], size: 0.15, fall: -0.3, sway: 0.4 },
      };
    default:
      return {
        kind: "shops",
        ground: "paver",
        lane: 0xf4e4c9,
        laneEdge: 0xe0c49c,
        side: 0xe3a585,
        sideLine: 0xcd8c6c,
        spot: 0xff8a3d,
        walls: [0xfff1dc, 0xffd9c2, 0xd8efe6, 0xfde6a8, 0xf8d4d8],
        trims: [0xe86a4f, 0x2f8f83, 0xf2a541, 0xc85a7c, 0x6a7fd4],
        awnings: [0xe86a4f, 0x2fa38f, 0xf2a541, 0xc85a7c],
        names: ["원조 국밥", "갓 구운 빵", "카페 쏙쏙", "수제 버거", "떡볶이", "솥밥 정식"],
        belt: 0xe86a4f,
        night: false,
        window: "food",
        light: { ...DAY },
        particles: { shape: "petal", colors: [0xffc4d6, 0xffffff, 0xffe0a8], size: 0.12, fall: 0.3, sway: 0.7 },
      };
  }
}

// ───────── 바닥 ─────────

function groundTexture(st: Style): THREE.CanvasTexture {
  if (st.uw) return uwGroundTexture(st, GROUND_W, GROUND_TILE);
  if (st.esc) return escGroundTexture(st, GROUND_W, GROUND_TILE);
  if (st.mars) return marsGroundTexture(st, GROUND_W, GROUND_TILE);
  const PX = 64; // 1유닛당 픽셀
  const W = GROUND_W * PX;
  const H = Math.round(GROUND_TILE * PX);
  return canvasTex(
    W,
    H,
    (x) => {
      const X = (u: number) => (u + GROUND_W / 2) * PX;
      const r = rng(st.ground.length * 977 + st.lane);
      // 옆 보도
      x.fillStyle = hex(st.side);
      x.fillRect(0, 0, W, H);
      x.strokeStyle = hex(st.sideLine);
      x.lineWidth = 3;
      if (st.ground === "paver") {
        // 벽돌 보도(엇갈림 쌓기)
        const bw = 0.5 * PX;
        const bh = 0.25 * PX;
        for (let row = 0; row * bh < H; row++) {
          const off = row % 2 ? bw / 2 : 0;
          for (let px = -bw; px < W + bw; px += bw) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.12));
            x.fillRect(px + off + 1.5, row * bh + 1.5, bw - 3, bh - 3);
          }
        }
      } else if (st.ground === "carpet") {
        // 마름모 타일
        const s = 0.6 * PX;
        for (let py = 0; py < H + s; py += s)
          for (let px = 0; px < W + s; px += s) {
            x.fillStyle = hex(shade(st.side, ((px / s + py / s) % 2) * 0.12));
            x.beginPath();
            x.moveTo(px, py - s / 2);
            x.lineTo(px + s / 2, py);
            x.lineTo(px, py + s / 2);
            x.lineTo(px - s / 2, py);
            x.fill();
          }
        x.fillStyle = "rgba(255,255,255,0.85)";
        for (let i = 0; i < 26; i++) star(x, r() * W, r() * H, 5 + r() * 5);
      } else if (st.ground === "park") {
        // 잔디 + 꽃
        for (let i = 0; i < 900; i++) {
          x.strokeStyle = hex(shade(st.side, (r() - 0.6) * 0.25));
          const px = r() * W;
          const py = r() * H;
          x.beginPath();
          x.moveTo(px, py);
          x.lineTo(px + (r() - 0.5) * 6, py - 7 - r() * 6);
          x.stroke();
        }
        const flowers = [0xffffff, 0xffe066, 0xff9ec4, 0xffb86b];
        for (let i = 0; i < 70; i++) {
          const px = r() * W;
          const py = r() * H;
          if (Math.abs(px / PX - GROUND_W / 2) < LANE + 0.35) continue;
          x.fillStyle = hex(flowers[i % flowers.length]);
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2;
            x.beginPath();
            x.arc(px + Math.cos(a) * 4, py + Math.sin(a) * 4, 3.4, 0, Math.PI * 2);
            x.fill();
          }
          x.fillStyle = "#ffcf3f";
          x.beginPath();
          x.arc(px, py, 2.6, 0, Math.PI * 2);
          x.fill();
        }
      } else if (st.ground === "night") {
        // 젖은 아스팔트 + 네온 반사
        for (let i = 0; i < 1400; i++) {
          x.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.05})`;
          x.fillRect(r() * W, r() * H, 2, 2);
        }
        const neon = ["rgba(255,61,110,0.16)", "rgba(61,226,255,0.14)", "rgba(255,210,63,0.13)"];
        for (let i = 0; i < 10; i++) {
          const left = r() < 0.5;
          const px = left ? X(-1.6 - r() * 1.2) : X(1.6 + r() * 1.2);
          x.fillStyle = neon[i % 3];
          x.beginPath();
          x.ellipse(px, r() * H, 18 + r() * 26, 60 + r() * 80, 0, 0, Math.PI * 2);
          x.fill();
        }
      } else {
        // 욕실 타일
        const s = 0.42 * PX;
        for (let py = 0; py < H; py += s)
          for (let px = 0; px < W; px += s) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.04));
            x.fillRect(px + 2, py + 2, s - 4, s - 4);
          }
      }

      // 연석 띠
      for (const sgn of [-1, 1]) {
        x.fillStyle = hex(shade(st.laneEdge, -0.05));
        x.fillRect(X(sgn * LANE) - 0.09 * PX, 0, 0.18 * PX, H);
      }
      // 줄 서는 길
      x.fillStyle = hex(st.lane);
      x.fillRect(X(-LANE + 0.08), 0, (LANE - 0.08) * 2 * PX, H);
      if (st.ground === "paver") {
        // 큰 돌판
        const s = 0.6 * PX;
        x.strokeStyle = hex(shade(st.lane, -0.08));
        x.lineWidth = 2;
        for (let py = 0; py <= H; py += s) {
          x.beginPath();
          x.moveTo(X(-LANE + 0.08), py);
          x.lineTo(X(LANE - 0.08), py);
          x.stroke();
        }
        for (const u of [-0.4, 0.4]) {
          x.beginPath();
          x.moveTo(X(u), 0);
          x.lineTo(X(u), H);
          x.stroke();
        }
      } else if (st.ground === "carpet") {
        // 레드카펫 느낌의 점선 테두리
        x.fillStyle = "rgba(255,255,255,0.9)";
        for (const u of [-LANE + 0.2, LANE - 0.2]) for (let py = 6; py < H; py += 22) x.fillRect(X(u) - 3, py, 6, 10);
        x.fillStyle = "rgba(255,95,162,0.25)";
        for (let i = 0; i < 10; i++) heart(x, X((r() - 0.5) * 1.6), r() * H, 7 + r() * 5);
      } else if (st.ground === "park") {
        // 흙길 + 자갈
        for (let i = 0; i < 260; i++) {
          x.fillStyle = hex(shade(st.lane, -0.06 - r() * 0.08));
          x.beginPath();
          x.arc(X((r() - 0.5) * 2.1), r() * H, 1.5 + r() * 2.5, 0, Math.PI * 2);
          x.fill();
        }
      } else if (st.ground === "night") {
        // 노란 유도선
        x.fillStyle = "rgba(255,210,63,0.75)";
        for (const u of [-LANE + 0.16, LANE - 0.16]) x.fillRect(X(u) - 3, 0, 6, H);
      } else {
        // 미끄럼 방지 매트 줄무늬
        x.strokeStyle = hex(shade(st.lane, -0.1));
        x.lineWidth = 3;
        for (let py = 0; py < H; py += 12) {
          x.beginPath();
          x.moveTo(X(-LANE + 0.2), py);
          x.lineTo(X(LANE - 0.2), py);
          x.stroke();
        }
      }
    },
    true,
  );
}

// ───────── 가게 앞면 ─────────

function facadeTexture(st: Style, wall: number, trim: number, seed: number, hUnits: number): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * hUnits) / BLOCK);
  const U = W / BLOCK; // 1유닛 픽셀
  return canvasTex(W, H, (x) => {
    const r = rng(seed);
    const yOf = (u: number) => H - u * U; // 바닥에서 u 높이
    x.fillStyle = hex(wall);
    x.fillRect(0, 0, W, H);
    // 벽 질감: 벽돌 줄 또는 세로 판자
    if (seed % 2) {
      x.strokeStyle = hex(shade(wall, -0.06));
      x.lineWidth = 2;
      for (let py = 0; py < H; py += 14) {
        x.beginPath();
        x.moveTo(0, py);
        x.lineTo(W, py);
        x.stroke();
      }
    } else {
      x.fillStyle = hex(shade(wall, 0.12));
      for (let px = 0; px < W; px += 26) x.fillRect(px, 0, 3, H);
    }
    // 처마 장식
    x.fillStyle = hex(trim);
    x.fillRect(0, 0, W, 12);
    x.fillStyle = "#ffffff";
    x.fillRect(0, 12, W, 5);
    for (let px = 6; px < W; px += 20) {
      x.beginPath();
      x.arc(px + 4, 17, 6, 0, Math.PI);
      x.fill();
    }

    // 위층 창문(커튼·화분)
    const winY = yOf(hUnits - 0.35);
    const winH = (hUnits - 2.4) * U;
    if (winH > 30) {
      for (const cx of [0.27, 0.73]) {
        const ww = 0.62 * U;
        const px = cx * W - ww / 2;
        const py = winY;
        x.fillStyle = "#ffffff";
        rrect(x, px - 6, py - 6, ww + 12, winH + 12, 10);
        x.fill();
        const g = x.createLinearGradient(0, py, 0, py + winH);
        g.addColorStop(0, st.night ? "#ffe9a8" : "#bfe7ff");
        g.addColorStop(1, st.night ? "#ffc861" : "#e8f6ff");
        x.fillStyle = g;
        rrect(x, px, py, ww, winH, 6);
        x.fill();
        // 커튼
        x.fillStyle = hex(shade(trim, 0.45));
        x.beginPath();
        x.moveTo(px, py);
        x.quadraticCurveTo(px + ww * 0.32, py + winH * 0.5, px + ww * 0.08, py + winH);
        x.lineTo(px, py + winH);
        x.fill();
        x.beginPath();
        x.moveTo(px + ww, py);
        x.quadraticCurveTo(px + ww * 0.68, py + winH * 0.5, px + ww * 0.92, py + winH);
        x.lineTo(px + ww, py + winH);
        x.fill();
        // 창살
        x.fillStyle = "#ffffff";
        x.fillRect(px + ww / 2 - 2, py, 4, winH);
        // 화분 상자
        x.fillStyle = hex(shade(trim, -0.15));
        rrect(x, px - 4, py + winH + 2, ww + 8, 14, 4);
        x.fill();
        const fc = ["#ff7a9a", "#ffd23f", "#ffffff", "#ff9f43"];
        for (let k = 0; k < 6; k++) {
          x.fillStyle = "#5bbf6a";
          x.beginPath();
          x.arc(px + 6 + (k * (ww - 4)) / 6, py + winH, 7, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = fc[(k + seed) % fc.length];
          x.beginPath();
          x.arc(px + 6 + (k * (ww - 4)) / 6, py + winH - 4, 4, 0, Math.PI * 2);
          x.fill();
        }
      }
    }

    // 1층: 진열창 + 문
    const shopTop = yOf(1.2);
    const doorW = 0.62 * U;
    const doorX = seed % 3 === 0 ? 0.1 * W : W - doorW - 0.1 * W;
    const winX = seed % 3 === 0 ? doorX + doorW + 0.12 * U : 0.08 * W;
    const winW = W - doorW - 0.2 * W - 0.12 * U;
    // 진열창
    x.fillStyle = hex(shade(trim, -0.2));
    rrect(x, winX - 6, shopTop - 6, winW + 12, 1.05 * U + 12, 8);
    x.fill();
    const wg = x.createLinearGradient(0, shopTop, 0, shopTop + 1.05 * U);
    wg.addColorStop(0, st.night ? "#3b3f7a" : "#cfeeff");
    wg.addColorStop(1, st.night ? "#7a5aa8" : "#fdfcf6");
    x.fillStyle = wg;
    rrect(x, winX, shopTop, winW, 1.05 * U, 6);
    x.fill();
    // 진열품
    const shelfY = shopTop + 0.72 * U;
    x.fillStyle = hex(shade(trim, 0.3));
    x.fillRect(winX + 4, shelfY, winW - 8, 6);
    const items = Math.max(3, Math.floor(winW / 34));
    for (let k = 0; k < items; k++) {
      const cx = winX + ((k + 0.5) * winW) / items;
      if (st.window === "food") {
        // 빵·케이크
        x.fillStyle = ["#e9a35a", "#f6d6a8", "#ff9fb8", "#c97a3f"][(k + seed) % 4];
        x.beginPath();
        x.ellipse(cx, shelfY - 9, 13, 10, 0, Math.PI, 0);
        x.fill();
        x.fillStyle = "rgba(255,255,255,0.7)";
        x.fillRect(cx - 7, shelfY - 13, 4, 2);
        x.fillStyle = ["#ff6b6b", "#fff", "#ffd23f"][k % 3];
        x.beginPath();
        x.arc(cx + 2, shelfY - 40, 9, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = "#ffffff";
        x.fillRect(cx - 9, shelfY - 33, 18, 12);
      } else if (st.window === "goods") {
        // 포스터·인형
        x.fillStyle = ["#ff5fa2", "#7a5cff", "#4fd1ff", "#ffd84f"][(k + seed) % 4];
        rrect(x, cx - 12, shelfY - 52, 24, 32, 3);
        x.fill();
        x.fillStyle = "#ffffff";
        heart(x, cx, shelfY - 36, 7);
        x.fillStyle = ["#ffe0ef", "#fff6c9"][k % 2];
        x.beginPath();
        x.arc(cx, shelfY - 9, 9, 0, Math.PI * 2);
        x.fill();
      } else if (st.window === "tv") {
        x.fillStyle = "#15172a";
        rrect(x, cx - 15, shelfY - 34, 30, 22, 3);
        x.fill();
        x.fillStyle = ["#3de2ff", "#ff3d6e", "#ffd23f"][(k + seed) % 3];
        x.fillRect(cx - 12, shelfY - 31, 24, 16);
        x.fillStyle = "#ff3d6e";
        rrect(x, cx - 14, shelfY - 58, 28, 16, 4);
        x.fill();
        x.fillStyle = "#ffffff";
        x.font = `700 11px ${FONT}`;
        x.textAlign = "center";
        x.fillText("-90%", cx, shelfY - 46);
      }
    }
    // 유리 반사
    x.fillStyle = "rgba(255,255,255,0.35)";
    x.beginPath();
    x.moveTo(winX + winW * 0.15, shopTop);
    x.lineTo(winX + winW * 0.32, shopTop);
    x.lineTo(winX + winW * 0.12, shopTop + 1.05 * U);
    x.lineTo(winX - 0.0, shopTop + 1.05 * U);
    x.fill();
    // 문
    const dTop = yOf(1.15);
    x.fillStyle = hex(shade(trim, -0.1));
    rrect(x, doorX - 5, dTop - 5, doorW + 10, H - dTop + 5, 10);
    x.fill();
    x.fillStyle = hex(shade(trim, 0.15));
    rrect(x, doorX, dTop, doorW, H - dTop, 8);
    x.fill();
    x.fillStyle = st.night ? "#ffe28a" : "#d6f1ff";
    rrect(x, doorX + doorW * 0.18, dTop + 12, doorW * 0.64, 0.42 * U, 6);
    x.fill();
    x.fillStyle = "#ffd23f";
    x.beginPath();
    x.arc(doorX + doorW * 0.8, dTop + 0.62 * U, 5, 0, Math.PI * 2);
    x.fill();
    // OPEN 팻말
    x.fillStyle = "#ffffff";
    rrect(x, doorX + doorW * 0.2, dTop + 0.5 * U, doorW * 0.5, 16, 4);
    x.fill();
    x.fillStyle = hex(trim);
    x.font = `700 11px ${FONT}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("OPEN", doorX + doorW * 0.45, dTop + 0.5 * U + 8);
    void r;
  });
}

function signTexture(text: string, bg: number, fg = 0xffffff, w = 512, h = 128, night = false): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = hex(shade(bg, -0.25));
    rrect(x, 2, 2, w - 4, h - 4, h * 0.22);
    x.fill();
    x.fillStyle = hex(bg);
    rrect(x, 8, 8, w - 16, h - 16, h * 0.18);
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.22)";
    rrect(x, 16, 14, w - 32, (h - 28) * 0.42, h * 0.12);
    x.fill();
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, text, w * 0.84, h * 0.56);
    if (night) {
      x.shadowColor = hex(fg);
      x.shadowBlur = 16;
    }
    x.fillStyle = "rgba(0,0,0,0.18)";
    x.fillText(text, w / 2 + 2, h / 2 + 5);
    x.fillStyle = hex(fg);
    x.fillText(text, w / 2, h / 2 + 3);
  });
}

/** 동그란 돌출 간판(카메라 쪽을 본다) */
function bladeTexture(text: string, bg: number, night: boolean): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.arc(128, 128, 124, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = hex(bg);
    x.beginPath();
    x.arc(128, 128, 112, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "rgba(255,255,255,0.25)";
    x.beginPath();
    x.ellipse(110, 80, 70, 36, -0.4, 0, Math.PI * 2);
    x.fill();
    x.textAlign = "center";
    x.textBaseline = "middle";
    const lines = text.length > 4 && text.includes(" ") ? text.split(" ") : [text];
    if (night) {
      x.shadowColor = "#ffffff";
      x.shadowBlur = 14;
    }
    x.fillStyle = "#ffffff";
    if (lines.length === 1) {
      fitText(x, text, 190, 78);
      x.fillText(text, 128, 134);
    } else {
      fitText(x, lines.reduce((a, b) => (a.length > b.length ? a : b)), 190, 62);
      x.fillText(lines[0], 128, 96);
      x.fillText(lines.slice(1).join(" "), 128, 166);
    }
  });
}

function stripeTexture(a: number, b: number, n = 6): THREE.CanvasTexture {
  return canvasTex(
    64,
    128,
    (x, w, h) => {
      for (let i = 0; i < n; i++) {
        x.fillStyle = hex(i % 2 ? b : a);
        x.fillRect(0, (i * h) / n, w, h / n + 1);
      }
    },
    true,
  );
}

/** 차양 끝단의 물결 장식(알파) */
function scallopTexture(a: number, b: number): THREE.CanvasTexture {
  return canvasTex(
    256,
    32,
    (x, w, h) => {
      x.clearRect(0, 0, w, h);
      const n = 8;
      for (let i = 0; i < n; i++) {
        x.fillStyle = hex(i % 2 ? b : a);
        x.fillRect((i * w) / n, 0, w / n + 1, h * 0.45);
        x.beginPath();
        x.arc(((i + 0.5) * w) / n, h * 0.45, w / n / 2, 0, Math.PI);
        x.fill();
      }
    },
    true,
  );
}

function particleTexture(shape: NonNullable<Style["particles"]>["shape"]): THREE.CanvasTexture {
  return canvasTex(64, 64, (x) => {
    x.clearRect(0, 0, 64, 64);
    x.fillStyle = "#ffffff";
    if (shape === "dot") {
      // 불씨·먼지: 가운데가 밝고 가장자리가 흐려지는 작은 점
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 28);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.45, "rgba(255,255,255,0.75)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.beginPath();
      x.arc(32, 32, 28, 0, Math.PI * 2);
      x.fill();
    } else if (shape === "wisp") {
      // 도깨비불: 밝은 심지 + 둥근 빛 번짐(위로 살짝 뾰족한 불꽃)
      const g = x.createRadialGradient(32, 36, 0, 32, 34, 30);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.3, "rgba(255,255,255,0.85)");
      g.addColorStop(0.65, "rgba(255,255,255,0.35)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(32, 2);
      x.bezierCurveTo(46, 20, 60, 34, 54, 48);
      x.arc(32, 44, 22, 0.2, Math.PI - 0.2);
      x.bezierCurveTo(4, 34, 18, 20, 32, 2);
      x.fill();
    } else if (shape === "heart") heart(x, 32, 38, 26);
    else if (shape === "sparkle") {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, "rgba(255,255,255,0.8)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      x.fillStyle = "#ffffff";
      star(x, 32, 32, 22);
    } else if (shape === "bubble") {
      x.strokeStyle = "rgba(255,255,255,0.95)";
      x.lineWidth = 5;
      x.beginPath();
      x.arc(32, 32, 24, 0, Math.PI * 2);
      x.stroke();
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.fill();
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(23, 22, 6, 0, Math.PI * 2);
      x.fill();
    } else if (shape === "confetti") {
      rrect(x, 18, 8, 28, 48, 6);
      x.fill();
    } else {
      // 꽃잎
      x.beginPath();
      x.ellipse(32, 32, 16, 26, 0.5, 0, Math.PI * 2);
      x.fill();
    }
  });
}

function glowTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.35, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
}
let glowTex: THREE.Texture | null = null;
export const glow = () => (glowTex ??= glowTexture());

/**
 * 저승은 빛 번짐 후처리 없이 화면에 바로 그린다. 그러면 반투명 빛이 화면 색(감마) 그대로 섞여 가장자리가 훨씬 어두워 보이므로,
 * 투명도를 SOFT 제곱해 후처리를 쓸 때처럼 넓고 진하게 만든다
 */
const SOFT = 0.66;
export const soft = (a: number) => Math.pow(a, SOFT);
let haloTex: THREE.Texture | null = null;
/** 저승 등불 둘레 빛: glow와 같은 모양에 투명도만 바꾸고, 테두리가 원으로 보이지 않게 끝을 한 번 더 줄였다. 저승 세 줄이 같이 쓴다 */
export const halo = () =>
  (haloTex ??= canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 62);
    const at = (t: number) => (t < 0.35 ? 0.9 - (0.55 * t) / 0.35 : (0.35 * (1 - t)) / 0.65);
    for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, `rgba(255,255,255,${(soft(at(i / 16)) * (1 - (i / 16) ** 3)).toFixed(3)})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  }));

// ───────── 소품 ─────────

/** 줄 서기 차단봉(크롬 기둥 + 띠) */
export function stanchions(b: THREE.Group, st: Style) {
  const chrome = toon(st.night ? 0xb8c0e0 : 0xd9dde6);
  const beltMat = toon(st.belt);
  for (const s of [-1, 1]) {
    const x = s * (LANE - 0.12);
    for (const z of [BLOCK / 2, -BLOCK / 2 + 0.001]) {
      if (z < 0) continue;
      put(b, GEO.cyl, chrome, [x, 0.02, z], [0.13, 0.04, 0.13]);
      put(b, GEO.cyl, chrome, [x, 0.38, z], [0.028, 0.74, 0.028]);
      put(b, GEO.ball, chrome, [x, 0.77, z], 0.05);
    }
    // 띠: 블록 길이만큼(다음 블록 기둥까지), 살짝 처진다
    put(b, GEO.box, beltMat, [x, 0.68, 0], [0.025, 0.07, BLOCK - 0.08]);
    put(b, GEO.box, toon(shade(st.belt, 0.35)), [x, 0.705, 0], [0.027, 0.014, BLOCK - 0.08]);
  }
}

function lamp(b: THREE.Group, st: Style, x: number, z: number) {
  const pole = toon(st.night ? 0x2b2d42 : 0x3c5a56);
  put(b, GEO.cylLo, pole, [x, 0.08, z], [0.12, 0.16, 0.12]);
  put(b, GEO.cylLo, pole, [x, 1.25, z], [0.035, 2.4, 0.035]);
  put(b, GEO.torus, pole, [x, 2.2, z], [0.12, 0.12, 0.12], [Math.PI / 2, 0, 0]);
  put(b, GEO.ball, basic(st.night ? 0xfff4c8 : 0xfff6dc), [x, 2.55, z], [0.17, 0.2, 0.17]);
  put(b, GEO.cone, pole, [x, 2.78, z], [0.2, 0.14, 0.2]);
  if (st.night) {
    // 카메라를 보는 빛 번짐 + 바닥 빛 웅덩이(둘 다 블록의 반투명 묶음에 합쳐진다)
    const g = put(b, GEO.plane, basic(0xffd98a, { map: glow(), additive: true }), [x, 2.55, z], 2.3);
    g.userData.billboard = true;
    put(b, GEO.disc, basic(0xffd98a, { map: glow(), additive: true, opacity: 0.85 }), [x, 0.03, z], 2.2, [-Math.PI / 2, 0, 0]);
  }
}

function tree(b: THREE.Group, x: number, z: number, r: () => number, green = 0x7fcf6b) {
  const pot = toon(0xc98a5a);
  put(b, GEO.box, pot, [x, 0.16, z], [0.5, 0.32, 0.5]);
  put(b, GEO.box, toon(0xe0a878), [x, 0.33, z], [0.56, 0.05, 0.56]);
  put(b, GEO.cylLo, toon(0x8a5a3a), [x, 0.7, z], [0.06, 0.8, 0.06]);
  const leaf = toon(green);
  const leaf2 = toon(shade(green, 0.18));
  put(b, GEO.ball, leaf, [x, 1.3, z], [0.42, 0.38, 0.42]);
  put(b, GEO.ball, leaf2, [x + 0.18, 1.5, z - 0.08], 0.26);
  put(b, GEO.ball, leaf, [x - 0.16, 1.55, z + 0.1], 0.24);
  put(b, GEO.ball, leaf2, [x, 1.66, z], 0.2);
  // 열매·꽃 포인트
  const dot = toon([0xff7a8a, 0xffd23f, 0xffffff][Math.floor(r() * 3)]);
  for (let k = 0; k < 4; k++) put(b, GEO.ballLo, dot, [x + (r() - 0.5) * 0.6, 1.2 + r() * 0.45, z - 0.2 - r() * 0.15], 0.04);
}

function flowerPot(b: THREE.Group, x: number, z: number, c: number) {
  put(b, GEO.cylLo, toon(0xd9825b), [x, 0.14, z], [0.16, 0.28, 0.16]);
  put(b, GEO.ball, toon(0x6cc26a), [x, 0.36, z], [0.2, 0.16, 0.2]);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    put(b, GEO.ballLo, toon(c), [x + Math.cos(a) * 0.12, 0.44, z + Math.sin(a) * 0.12], 0.05);
  }
}

export function bench(b: THREE.Group, x: number, z: number, c: number) {
  const wood = toon(c);
  const leg = toon(0x4a4a58);
  put(b, GEO.box, wood, [x, 0.3, z], [0.36, 0.06, 0.9]);
  put(b, GEO.box, wood, [x + Math.sign(x) * 0.16, 0.5, z], [0.05, 0.28, 0.9]);
  for (const dz of [-0.36, 0.36]) put(b, GEO.box, leg, [x, 0.14, z + dz], [0.3, 0.28, 0.05]);
}

/** 입간판(카메라 쪽을 본다) */
function aBoard(b: THREE.Group, x: number, z: number, text: string, bg: number) {
  const tex = canvasTex(160, 200, (c) => {
    c.fillStyle = "#8a5a3a";
    rrect(c, 0, 0, 160, 200, 14);
    c.fill();
    c.fillStyle = "#2f3b36";
    rrect(c, 12, 12, 136, 176, 8);
    c.fill();
    c.fillStyle = "#ffffff";
    c.textAlign = "center";
    fitText(c, text, 120, 30);
    c.fillText(text, 80, 58);
    c.fillStyle = hex(bg);
    c.fillRect(30, 76, 100, 4);
    c.fillStyle = "#ffe27a";
    c.font = `700 22px ${FONT}`;
    c.fillText("오늘만", 80, 116);
    c.fillStyle = "#ff9fb8";
    heart(c, 80, 158, 16);
  });
  put(b, GEO.plane, toonMap(tex, { side: THREE.DoubleSide }), [x, 0.42, z], [0.46, 0.6, 1], [-0.12, 0, 0]);
  put(b, GEO.box, toon(0x8a5a3a), [x, 0.4, z - 0.12], [0.44, 0.58, 0.03], [0.2, 0, 0]);
}

/** 축하 화환(아이돌 테마) */
function wreath(b: THREE.Group, x: number, z: number, c: number, r: () => number) {
  const leg = toon(0xc9b28a);
  for (const dx of [-0.16, 0.16]) put(b, GEO.cylLo, leg, [x + dx, 0.55, z + 0.05], [0.02, 1.1, 0.02], [0.08, 0, dx * 0.4]);
  const ring = toon(c);
  put(b, GEO.torus, ring, [x, 1.25, z], [0.32, 0.32, 0.9]);
  put(b, GEO.disc, toon(0xffffff), [x, 1.25, z - 0.01], 0.24, [0, 0, 0]);
  const fl = [0xffffff, 0xffd6e8, 0xfff4b8, shade(c, 0.4)];
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    put(b, GEO.ballLo, toon(fl[k % fl.length]), [x + Math.cos(a) * 0.32, 1.25 + Math.sin(a) * 0.32, z + 0.02], 0.07 + r() * 0.02);
  }
  put(b, GEO.box, toon(0xffffff), [x, 0.75, z + 0.02], [0.08, 0.6, 0.01]);
  put(b, GEO.box, toon(c), [x - 0.1, 0.8, z + 0.03], [0.06, 0.5, 0.01], [0, 0, 0.1]);
}

function balloonBunch(b: THREE.Group, x: number, z: number, colors: number[], r: () => number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  // 다발째 흔들리므로 따로 합쳐진다(다발마다 그리기 호출 하나)
  g.userData.sway = r() * 6;
  put(g, GEO.cylLo, toon(0x6a6a7a), [0, 0.1, 0], [0.08, 0.2, 0.08]);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const bx = Math.cos(a) * 0.2;
    const bz = Math.sin(a) * 0.2;
    const by = 1.75 + (k % 2) * 0.2;
    const dir = new THREE.Vector3(bx, by - 0.2, bz);
    const line = new THREE.Mesh(GEO.cylLo, toon(0xffffff));
    line.scale.set(0.006, dir.length(), 0.006);
    line.position.set(bx / 2, (by + 0.2) / 2, bz / 2);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(line);
    const col = colors[(k + Math.floor(r() * 5)) % colors.length];
    const bal = put(g, GEO.ball, toon(col), [bx, by, bz], [0.17, 0.2, 0.17]);
    // 반짝이는 점: 풍선 색 30% + 흰빛 70%를 미리 섞어 불투명으로 그린다
    put(bal, GEO.ballLo, toon(new THREE.Color(col).multiplyScalar(0.3).getHex(), new THREE.Color(0.7, 0.7, 0.7).getHex()), [-0.35, 0.35, 0.6], 0.22);
  }
  b.add(g);
}

function cart(b: THREE.Group, x: number, z: number, st: Style) {
  const m = toon(0xc0c6da);
  put(b, GEO.box, m, [x, 0.42, z], [0.5, 0.3, 0.7]);
  put(b, GEO.box, toon(0xe63946), [x, 0.6, z + 0.3], [0.5, 0.04, 0.05]);
  for (const dz of [-0.25, 0.25]) for (const dx of [-0.18, 0.18]) put(b, GEO.cylLo, toon(0x2b2d42), [x + dx, 0.06, z + dz], [0.06, 0.04, 0.06], [0, 0, Math.PI / 2]);
  // 상자들
  put(b, GEO.box, toon(0xd9a46a), [x, 0.66, z - 0.05], [0.36, 0.22, 0.4]);
  put(b, GEO.box, toon(st.trims[1]), [x, 0.84, z - 0.05], [0.24, 0.16, 0.26]);
}

function wetSign(b: THREE.Group, x: number, z: number) {
  const tex = canvasTex(128, 160, (c) => {
    c.fillStyle = "#ffd23f";
    c.beginPath();
    c.moveTo(64, 4);
    c.lineTo(124, 156);
    c.lineTo(4, 156);
    c.closePath();
    c.fill();
    c.fillStyle = "#2b2d42";
    c.textAlign = "center";
    c.font = `700 26px ${FONT}`;
    c.fillText("미끄러워요", 64, 118);
    c.beginPath();
    c.arc(64, 64, 16, 0, Math.PI * 2);
    c.fill();
  });
  const mat = toonMap(tex, { side: THREE.DoubleSide, alphaTest: 0.5 });
  put(b, GEO.plane, mat, [x, 0.36, z], [0.5, 0.62, 1], [-0.25, 0, 0]);
  put(b, GEO.pyramid, toon(0xf2c230), [x, 0.33, z - 0.1], [0.24, 0.62, 0.12], [0, Math.PI / 4, 0]);
}

/** 휴지 탑(화장실 테마) */
function paperStack(b: THREE.Group, x: number, z: number) {
  const roll = toon(0xffffff);
  const core = toon(0xc9b28a);
  const rows = [3, 2, 1];
  rows.forEach((n, row) => {
    for (let k = 0; k < n; k++) {
      const px = x + (k - (n - 1) / 2) * 0.2;
      const py = 0.09 + row * 0.17;
      put(b, GEO.cyl, roll, [px, py, z], [0.09, 0.16, 0.09]);
      put(b, GEO.disc, core, [px, py + 0.081, z], 0.03, [-Math.PI / 2, 0, 0]);
    }
  });
}

/** 커다란 막대 사탕(놀이공원 테마, 카메라를 본다) */
let swirlTex: THREE.Texture | null = null;
function lollipop(b: THREE.Group, x: number, z: number, c: number) {
  swirlTex ??= canvasTex(128, 128, (cx) => {
    cx.fillStyle = "#ffffff";
    cx.beginPath();
    cx.arc(64, 64, 62, 0, Math.PI * 2);
    cx.fill();
    cx.strokeStyle = "#ff6b9a";
    cx.lineWidth = 12;
    cx.beginPath();
    for (let a = 0; a < Math.PI * 7; a += 0.1) cx.lineTo(64 + Math.cos(a) * a * 2.7, 64 + Math.sin(a) * a * 2.7);
    cx.stroke();
  });
  put(b, GEO.cylLo, toon(0xffffff), [x, 0.6, z], [0.03, 1.2, 0.03]);
  put(b, GEO.disc, toonMap(swirlTex, { side: THREE.DoubleSide }), [x, 1.35, z], 0.3, [-0.2, 0, 0]);
  put(b, GEO.cyl, toon(c), [x, 1.35, z - 0.03], [0.31, 0.04, 0.31], [Math.PI / 2 - 0.2, 0, 0]);
  put(b, GEO.box, toon(c), [x, 1.06, z + 0.02], [0.1, 0.06, 0.02]);
}

/** 꽃밭(놀이공원 테마) */
function flowerBed(b: THREE.Group, x: number, z: number, r: () => number) {
  put(b, GEO.cyl, toon(0xffffff), [x, 0.08, z], [0.42, 0.16, 0.42]);
  put(b, GEO.cyl, toon(0x6a4a3a), [x, 0.165, z], [0.38, 0.02, 0.38]);
  const fl = [0xff6b9a, 0xffd23f, 0xffffff, 0xb388eb, 0xff9f43];
  for (let k = 0; k < 9; k++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.3;
    put(b, GEO.ballLo, toon(0x5cbf5a), [x + Math.cos(a) * d, 0.22, z + Math.sin(a) * d], [0.08, 0.06, 0.08]);
    put(b, GEO.ballLo, toon(fl[k % fl.length]), [x + Math.cos(a) * d, 0.29, z + Math.sin(a) * d], 0.045);
  }
}

/** 가게 건물 한 채(앞면 텍스처 + 지붕 + 차양 + 간판 + 돌출 간판) */
function shop(b: THREE.Group, st: Style, s: number, i: number, tex: ThemeTex) {
  const v = (i + (s > 0 ? 1 : 0)) % tex.facades.length;
  const h = tex.heights[v];
  const D = 2.2;
  const cx = s * (WALL + D / 2);
  const wall = st.walls[(i + (s > 0 ? 2 : 0)) % st.walls.length];
  const trim = st.trims[(i + (s > 0 ? 1 : 0)) % st.trims.length];
  // 몸체
  put(b, GEO.box, toon(shade(wall, -0.04)), [cx, h / 2, 0], [D, h, BLOCK - 0.06]);
  // 앞면(텍스처). 왼쪽 가게는 +x, 오른쪽은 -x를 본다
  put(b, GEO.plane, toonMap(tex.facades[v], { emissive: st.night ? 0.28 : 0 }), [s * (WALL - 0.002), h / 2, 0], [BLOCK - 0.06, h, 1], [0, (-s * Math.PI) / 2, 0]);
  // 지붕(위에서 보인다): 테두리 + 실외기·물탱크
  put(b, GEO.box, toon(shade(trim, 0.1)), [cx, h + 0.06, 0], [D + 0.12, 0.12, BLOCK + 0.02]);
  put(b, GEO.box, toon(st.night ? 0x2a2c44 : shade(wall, 0.25)), [cx, h + 0.13, 0], [D - 0.2, 0.04, BLOCK - 0.25]);
  if (i % 2 === 0) {
    put(b, GEO.box, toon(0xe8ecf2), [cx + s * 0.4, h + 0.32, 0.4], [0.5, 0.36, 0.5]);
    put(b, GEO.cylLo, toon(0x9aa3b5), [cx + s * 0.4, h + 0.32, 0.66], [0.15, 0.02, 0.15], [Math.PI / 2, 0, 0]);
  } else {
    put(b, GEO.cyl, toon(st.night ? 0x5a5f8a : 0x8fc7e8), [cx + s * 0.3, h + 0.45, -0.4], [0.3, 0.6, 0.3]);
    put(b, GEO.cone, toon(st.night ? 0x40446a : 0x6aa8cc), [cx + s * 0.3, h + 0.85, -0.4], [0.32, 0.22, 0.32]);
  }
  // 처마 밑 꽃줄(가게 앞면을 따라)
  // 차양
  const aw = st.awnings[(i + (s > 0 ? 1 : 2)) % st.awnings.length];
  const awTex = tex.stripes.get(aw)!;
  const awMat = toonMap(awTex, { side: THREE.DoubleSide });
  const awn = put(b, GEO.awning, awMat, [s * WALL, 1.22, 0], [1.1, BLOCK - 0.5, 1.1], [Math.PI / 2, 0, 0]);
  // 오른쪽 가게는 같은 차양을 y축으로 뒤집어 -x로 내민다(Rx 다음 Ry)
  if (s > 0) awn.rotation.set(Math.PI / 2, Math.PI, 0, "YXZ");
  put(b, GEO.plane, toonMap(tex.scallops.get(aw)!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [s * (WALL - 0.55), 1.17, 0], [BLOCK - 0.5, 0.13, 1], [0, Math.PI / 2, 0]);
  // 간판(앞면 위)
  const name = st.names[(i * 2 + (s > 0 ? 1 : 0)) % st.names.length];
  const signMat = st.night ? basic(0xffffff, { map: tex.signs.get(name)!, alphaTest: 0.5 }) : toonMap(tex.signs.get(name)!, { side: THREE.DoubleSide, alphaTest: 0.5 });
  put(b, GEO.box, toon(shade(trim, -0.3)), [s * (WALL - 0.03), 1.98, 0], [0.06, 0.52, 2.0]);
  put(b, GEO.plane, signMat, [s * (WALL - 0.065), 1.98, 0], [1.92, 0.46, 1], [0, (-s * Math.PI) / 2, 0]);
  // 돌출 간판: 줄 쪽으로 튀어나와 카메라를 본다
  const bz = BLOCK * 0.32;
  const by = Math.min(h - 0.55, 2.4);
  put(b, GEO.box, toon(0x4a4a58), [s * (WALL - 0.18), by + 0.29, bz], [0.36, 0.035, 0.035]);
  const blade = put(b, GEO.disc, st.night ? basic(0xffffff, { map: tex.blades.get(name)!, alphaTest: 0.5 }) : toonMap(tex.blades.get(name)!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [s * (WALL - 0.3), by, bz], 0.25, [-0.25, 0, 0]);
  void blade;
  // 꽃줄 장식(삼각 깃발)
  if (st.kind === "shops" && (i + (s > 0 ? 1 : 0)) % 2 === 0) {
    const n = 7;
    for (let k = 0; k < n; k++) {
      const z = BLOCK / 2 - 0.25 - (k * (BLOCK - 0.5)) / (n - 1);
      const sag = Math.sin((k / (n - 1)) * Math.PI) * 0.14;
      put(b, GEO.pyramid, toon(st.trims[k % st.trims.length]), [s * (WALL - 0.03), h - 0.32 - sag, z], [0.13, 0.2, 0.02], [Math.PI, Math.PI / 4, 0]);
    }
  }
  if (st.night) {
    // 네온 띠(가게 윗선)
    put(b, GEO.box, basic(trim), [s * (WALL - 0.02), h - 0.05, 0], [0.04, 0.05, BLOCK - 0.1]);
  }
}

/** 놀이공원 매점 부스(줄무늬 뾰족 지붕) */
function booth(b: THREE.Group, st: Style, s: number, i: number, tex: ThemeTex, r: () => number) {
  const cx = s * (WALL + 0.6);
  const z = (r() - 0.5) * 0.4;
  const c = st.awnings[(i + (s > 0 ? 2 : 0)) % st.awnings.length];
  const wall = st.walls[i % st.walls.length];
  put(b, GEO.box, toon(wall), [cx, 0.7, z], [1.4, 1.4, 1.6]);
  put(b, GEO.box, toon(shade(c, 0.2)), [cx - s * 0.66, 0.55, z], [0.12, 0.12, 1.6]);
  // 판매창
  put(b, GEO.plane, basic(0x5a4a6a), [cx - s * 0.701, 0.98, z], [1.1, 0.5, 1], [0, (-s * Math.PI) / 2, 0]);
  // 지붕
  const roof = put(b, GEO.pyramid, toonMap(tex.stripes.get(c)!, { side: THREE.DoubleSide }), [cx, 1.82, z], [1.25, 0.85, 1.35], [0, Math.PI / 4, 0]);
  void roof;
  put(b, GEO.ball, toon(0xffd23f), [cx, 2.3, z], 0.08);
  put(b, GEO.cylLo, toon(0xffffff), [cx, 2.48, z], [0.012, 0.3, 0.012]);
  put(b, GEO.plane, toon(c), [cx + 0.1, 2.56, z], [0.2, 0.13, 1]);
  // 이름판(카메라를 본다)
  const name = st.names[(i * 2 + (s > 0 ? 1 : 0)) % st.names.length];
  put(b, GEO.plane, toonMap(tex.signs.get(name)!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [cx - s * 0.1, 1.45, z + 0.82], [1.2, 0.3, 1]);
  // 차양
  put(b, GEO.plane, toonMap(tex.scallops.get(c)!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [cx - s * 0.74, 1.3, z], [1.6, 0.16, 1], [0, Math.PI / 2, 0]);
}

/** 화장실 복도 벽(타일 + 칸 문 + 세면대) */
function restroomWall(b: THREE.Group, st: Style, s: number, i: number, tex: ThemeTex) {
  const h = 2.7;
  const cx = s * (WALL + 0.3);
  put(b, GEO.box, toon(0xcfe7e4), [cx, h / 2, 0], [0.6, h, BLOCK]);
  put(b, GEO.plane, toonMap(tex.facades[(i + (s > 0 ? 1 : 0)) % tex.facades.length]), [s * (WALL - 0.002), h / 2, 0], [BLOCK, h, 1], [0, (-s * Math.PI) / 2, 0]);
  put(b, GEO.box, toon(0x9fc9c4), [cx, h + 0.04, 0], [0.7, 0.08, BLOCK + 0.01]);
  // 걸린 표지판(카메라를 본다)
  if (i % 2 === 0) {
    const name = st.names[(i / 2 + (s > 0 ? 1 : 0)) % st.names.length];
    put(b, GEO.box, toon(0x9aa3b5), [s * (WALL - 0.45), 2.5, 0.3], [0.02, 0.25, 0.02]);
    put(b, GEO.plane, toonMap(tex.signs.get(name)!, { side: THREE.DoubleSide, alphaTest: 0.5 }), [s * (WALL - 0.45), 2.25, 0.3], [0.9, 0.24, 1]);
  }
  // 세면대 + 거울
  if (i % 3 === 1) {
    put(b, GEO.box, toon(0xffffff), [s * (WALL - 0.22), 0.8, -0.6], [0.44, 0.12, 0.6]);
    put(b, GEO.cylLo, toon(0xffffff), [s * (WALL - 0.22), 0.45, -0.6], [0.1, 0.6, 0.1]);
    put(b, GEO.cylLo, toon(0xc0c6da), [s * (WALL - 0.08), 0.98, -0.6], [0.025, 0.2, 0.025]);
  }
}

// ───────── 블록 조립 ─────────

interface ThemeTex {
  /** 저승 줄 전용 텍스처 */
  uw?: UwTex;
  /** 지구 탈출 줄 전용 텍스처 */
  esc?: EscTex;
  /** 화성 줄 전용 텍스처 */
  mars?: MarsTex;
  facades: THREE.CanvasTexture[];
  heights: number[];
  signs: Map<string, THREE.CanvasTexture>;
  blades: Map<string, THREE.CanvasTexture>;
  stripes: Map<number, THREE.CanvasTexture>;
  scallops: Map<number, THREE.CanvasTexture>;
}

function restroomFacade(st: Style, v: number): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * 2.7) / BLOCK);
  const U = W / BLOCK;
  return canvasTex(W, H, (x) => {
    // 벽 타일
    const s = 0.3 * U;
    for (let py = 0; py < H; py += s)
      for (let px = 0; px < W; px += s) {
        x.fillStyle = hex(shade(st.walls[v % st.walls.length], ((px / s + py / s) % 2) * 0.03));
        x.fillRect(px + 1, py + 1, s - 2, s - 2);
      }
    // 허리 띠 타일
    x.fillStyle = hex(st.trims[v % st.trims.length]);
    x.fillRect(0, H - 1.0 * U, W, 0.12 * U);
    // 칸 문 2개
    const doorC = [0x7fb7d6, 0xf3a6b8, 0x8fd0c4][v % 3];
    for (const k of [0, 1]) {
      const dx = (0.12 + k * 0.5) * W;
      const dw = 0.36 * W;
      const dTop = H - 2.0 * U;
      x.fillStyle = hex(shade(doorC, -0.2));
      rrect(x, dx - 4, dTop - 4, dw + 8, 2.0 * U + 4, 8);
      x.fill();
      x.fillStyle = hex(doorC);
      rrect(x, dx, dTop, dw, 2.0 * U - 0.12 * U, 6);
      x.fill();
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.fillRect(dx + 6, dTop + 6, 6, 1.6 * U);
      // 사용 중 표시
      const busy = (v + k) % 2 === 0;
      x.fillStyle = busy ? "#f04452" : "#2fbf71";
      x.beginPath();
      x.arc(dx + dw * 0.78, dTop + 0.95 * U, 7, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#ffffff";
      x.font = `700 13px ${FONT}`;
      x.textAlign = "center";
      x.fillText(busy ? "사용 중" : "비었음", dx + dw * 0.5, dTop + 0.5 * U);
    }
  });
}

/** 테마 텍스처를 한 장씩 만든다(만들 때마다 yield → 프레임을 나눠 진행) */
function* buildTexturesJob(st: Style, t: Theme): Generator<void, ThemeTex> {
  const heights = [3.1, 3.7, 2.9, 3.4];
  if (st.uw) {
    const uw = yield* uwTextures(st.uw);
    return { uw, facades: [], heights, signs: new Map(), blades: new Map(), stripes: new Map(), scallops: new Map() };
  }
  if (st.mars) {
    const mars = yield* marsTextures(st.mars, st.marsV ?? 0);
    return { mars, facades: [], heights, signs: new Map(), blades: new Map(), stripes: new Map(), scallops: new Map() };
  }
  if (st.esc) {
    const esc = yield* escTextures(st.esc, st.escV ?? 0);
    return { esc, facades: [], heights, signs: new Map(), blades: new Map(), stripes: new Map(), scallops: new Map() };
  }
  const facades: THREE.CanvasTexture[] = [];
  if (st.kind === "restroom") {
    for (const v of [0, 1, 2]) {
      facades.push(restroomFacade(st, v));
      yield;
    }
  } else {
    for (let v = 0; v < heights.length; v++) {
      facades.push(facadeTexture(st, st.walls[v % st.walls.length], st.trims[v % st.trims.length], v * 7 + t.id.length, heights[v]));
      yield;
    }
  }
  const signs = new Map<string, THREE.CanvasTexture>();
  const blades = new Map<string, THREE.CanvasTexture>();
  for (let k = 0; k < st.names.length; k++) {
    const n = st.names[k];
    const bg = st.trims[k % st.trims.length];
    signs.set(n, signTexture(n, bg, 0xffffff, 512, 128, st.night));
    yield;
    if (st.kind === "shops") {
      blades.set(n, bladeTexture(n, st.awnings[(k + 1) % st.awnings.length], st.night));
      yield;
    }
  }
  const stripes = new Map<number, THREE.CanvasTexture>();
  const scallops = new Map<number, THREE.CanvasTexture>();
  for (const c of st.awnings) {
    stripes.set(c, stripeTexture(c, 0xffffff));
    scallops.set(c, scallopTexture(c, 0xffffff));
    yield;
  }
  return { facades, heights, signs, blades, stripes, scallops };
}

/** 블록 하나를 합치기 전 상태로 만든다 */
function* buildBlockJob(st: Style, i: number, tex: ThemeTex): Generator<void, THREE.Group> {
  const b = new THREE.Group();
  const r = rng(i * 7919 + st.lane);
  if (st.uw && tex.uw) {
    yield* uwBlockJob(b, st, i, tex.uw, r);
    return b;
  }
  if (st.mars && tex.mars) {
    yield* marsBlockJob(b, st, i, tex.mars, r);
    return b;
  }
  if (st.esc && tex.esc) {
    yield* escBlockJob(b, st, i, tex.esc, r);
    return b;
  }
  stanchions(b, st);
  for (const s of [-1, 1]) {
    yield;
    if (st.kind === "shops") shop(b, st, s, i, tex);
    else if (st.kind === "booths") booth(b, st, s, i, tex, r);
    else restroomWall(b, st, s, i, tex);
    yield;

    // 보도 소품: 블록마다 번갈아
    const px = s * 1.78;
    const k = (i + (s > 0 ? 1 : 0)) % 4;
    if (st.kind === "restroom") {
      if (k === 0) wetSign(b, s * 1.6, 0.2);
      else if (k === 1) paperStack(b, s * 1.85, -0.3);
      else if (k === 2) flowerPot(b, s * 2.0, -0.4, 0xffffff);
      else bench(b, s * 1.95, 0.1, 0x7fb7d6);
      continue;
    }
    if (st.kind === "booths") {
      if (k === 0) balloonBunch(b, s * 1.7, 0.6, st.awnings, r);
      else if (k === 1) tree(b, s * 1.85, -0.5, r, 0x6cc56a);
      else if (k === 2) bench(b, s * 1.9, 0.2, 0xff9f6b);
      else lamp(b, st, s * 1.5, 0.9);
      if (k % 2 === 0) lollipop(b, s * 1.62, -0.75, st.awnings[(i + k) % st.awnings.length]);
      else flowerBed(b, s * 1.7, 0.75, r);
      continue;
    }
    if (k === 0) lamp(b, st, s * 1.5, 0.9);
    else if (k === 1) {
      if (st.window === "goods") wreath(b, px, 0, st.trims[i % st.trims.length], r);
      else if (st.window === "tv") cart(b, px, 0.1, st);
      else tree(b, px, 0, r);
    } else if (k === 2) {
      if (st.window === "food") aBoard(b, s * 1.6, 0.5, st.names[i % st.names.length], st.trims[i % st.trims.length]);
      else if (st.window === "goods") balloonBunch(b, s * 1.7, 0.4, st.trims, r);
      else cart(b, px, -0.3, st);
    } else {
      bench(b, s * 1.9, 0, st.night ? 0x6a5a8a : 0xb07a4f);
    }
    // 벽 앞 작은 화분
    if ((i + (s > 0 ? 0 : 1)) % 3 === 0) flowerPot(b, s * (WALL - 0.2), -BLOCK * 0.38, st.trims[(i + 2) % st.trims.length]);
  }
  return b;
}

/** 줄 맨 앞 목적지 입구 */
function buildGate(st: Style, t: Theme): THREE.Group {
  const g = new THREE.Group();
  const wall = st.walls[0];
  const trim = st.trims[0];
  put(g, GEO.box, toon(wall), [0, 1.6, -0.3], [5.2, 3.2, 0.6]);
  put(g, GEO.box, toon(shade(trim, 0.1)), [0, 3.25, -0.3], [5.4, 0.15, 0.7]);
  // 문(빛이 새어 나온다)
  put(g, GEO.box, toon(shade(trim, -0.15)), [0, 0.95, 0.0], [1.6, 1.9, 0.1]);
  put(g, GEO.plane, basic(0xfff1c4), [0, 0.92, 0.06], [1.36, 1.78, 1]);
  const light = new THREE.Mesh(GEO.plane, basic(0xffe9a0, { map: glow(), additive: true, opacity: 0.8 }));
  light.position.set(0, 0.04, 0.9);
  light.rotation.x = -Math.PI / 2;
  light.scale.set(2.4, 2.4, 1);
  g.add(light);
  // 큰 간판
  const tex = signTexture(t.name, trim, 0xffffff, 768, 160, st.night);
  put(g, GEO.box, toon(shade(trim, -0.3)), [0, 2.45, 0.05], [3.4, 0.78, 0.08]);
  put(g, GEO.plane, st.night ? basic(0xffffff, { map: tex, alphaTest: 0.5 }) : toonMap(tex, { alphaTest: 0.5 }), [0, 2.45, 0.1], [3.3, 0.7, 1]);
  // 양옆 풍선 + 화분
  for (const s of [-1, 1]) {
    const r = rng(s > 0 ? 3 : 5);
    balloonBunch(g, s * 1.9, 0.5, st.trims, r);
    flowerPot(g, s * 1.15, 0.35, st.trims[1]);
  }
  // 차양 끝 물결 장식
  put(g, GEO.plane, toonMap(scallopTexture(st.awnings[0], 0xffffff), { side: THREE.DoubleSide, alphaTest: 0.5 }), [0, 1.98, 0.12], [2.2, 0.2, 1]);
  return g;
}

const cache = new Map<string, Scenery>();

// ───────── 시간대(낮 → 노을 → 밤) ─────────

function mixHex(a: number, b: number, k: number): number {
  const ca = new THREE.Color(a);
  return ca.lerp(new THREE.Color(b), k).getHex();
}

/**
 * 테마 고유 색은 살리면서 시간대 분위기를 입힌다.
 * 밤에도 줄 선 사람이 잘 보이도록 반구광·보조광은 크게 줄이지 않고, 대신 안개·하늘을 어둡게 해 대비를 만든다.
 */
function timeLight(L: SceneLight, time: TimeOfDay, nativeNight: boolean): SceneLight {
  if (nativeNight) {
    // 원래 밤 테마(블랙프라이데이): 새벽 오픈런 → 보랏빛 저녁 → 깊은 밤으로 바깥 하늘과 조명 색만 바꾼다
    if (time === "day") return { ...L, fog: 0x3b4378, hemiSky: 0xc4ccff, hemi: L.hemi * 1.08, sunColor: 0xdfe4ff, glow: 1.6, glowColor: 0xdfe8ff };
    if (time === "dusk") return { ...L, fog: 0x3e2050, hemiSky: 0xe0a8e6, hemiGround: 0x5a3060, sunColor: 0xff9ad6, glow: 2.6, glowColor: 0xff9ed8 };
    return { ...L, fog: 0x12132a, hemi: L.hemi * 0.95, sun: L.sun * 1.25, sunColor: 0xffd9a0, glow: 3.2, glowColor: 0xfff0d0 };
  }
  if (time === "day") return L;
  if (time === "dusk") {
    // 노을: 하늘·역광만 주황으로 물들이고, 바닥·사람의 고유색은 살린다
    return {
      ...L,
      hemiSky: mixHex(L.hemiSky, 0xffd2b8, 0.45),
      hemiGround: mixHex(L.hemiGround, 0x9a7ab0, 0.35),
      hemi: L.hemi * 0.92,
      sun: L.sun * 0.95,
      sunColor: 0xffa060,
      fill: L.fill * 1.1,
      fillColor: 0xd8ccff,
      // 먼 쪽은 진한 노을빛 안개로 덮여 화면 위쪽이 주황·분홍으로 물든다
      fog: mixHex(L.fog, 0xf27a5e, 0.85),
      fogNear: L.fogNear - 4,
      fogFar: L.fogFar - 3,
      exposure: L.exposure,
      glow: 2.6,
      glowColor: 0xffc890,
    };
  }
  // 밤: 바닥·벽은 어둡게(styleAt에서 색을 낮춘다). 사람은 가로등 불빛처럼 따뜻한 빛을 앞·위에서 받아 얼굴이 또렷하게 보인다
  // (조명을 새로 달지 않고 기존 빛의 세기·색만 바꾼다: 셰이더 재컴파일·픽셀 비용 그대로)
  return {
    ...L,
    hemiSky: mixHex(L.hemiSky, 0xffe2c0, 0.5),
    hemiGround: mixHex(L.hemiGround, 0x3a3460, 0.75),
    hemi: L.hemi * 0.7,
    sun: L.sun * 0.62,
    sunColor: 0xffd9a0,
    fill: L.fill * 1.1,
    fillColor: 0xffe6c4,
    fog: mixHex(L.fog, 0x121634, 0.95),
    fogNear: L.fogNear - 2,
    fogFar: L.fogFar - 1,
    exposure: L.exposure,
    glow: 7,
    glowColor: 0xffe2b0,
  };
}

/** 색을 밤빛으로 가라앉힌다(어두운 남색 쪽으로 섞기) */
const dusky = (c: number, k: number, to = 0x23264a) => mixHex(c, to, k);

function styleAt(t: Theme, time: TimeOfDay): Style {
  const st = styleFor(t);
  // 저승·지구 탈출·화성은 시간대가 없다
  if (st.uw || st.esc || st.mars) return st;
  const light = timeLight(st.light, time, st.night);
  if (time === "day" || st.night) return { ...st, light };
  if (time === "dusk") {
    // 노을빛이 살짝 도는 바닥(색은 거의 그대로). 가로등·간판·창문은 노을부터 켜진다
    return {
      ...st,
      night: true,
      light,
      lane: dusky(st.lane, 0.1, 0x7a4a6a),
      side: dusky(st.side, 0.14, 0x7a4a6a),
      sideLine: dusky(st.sideLine, 0.14, 0x7a4a6a),
    };
  }
  // 밤: 바닥·벽·차양은 어둡게 가라앉히고, 간판·창문·가로등이 켜진다.
  // 밤 전용 테마가 아니면 떠다니는 입자는 반딧불 같은 반짝이로 바꾼다
  return {
    ...st,
    night: true,
    light,
    lane: dusky(st.lane, 0.7, 0x1f2244),
    laneEdge: dusky(st.laneEdge, 0.45),
    side: dusky(st.side, 0.7),
    sideLine: dusky(st.sideLine, 0.62),
    walls: st.walls.map((c) => dusky(c, 0.55)),
    awnings: st.awnings.map((c) => dusky(c, 0.3)),
    particles: st.particles ? { ...st.particles, shape: "sparkle", colors: [0xfff3a8, 0xffd36a, 0xbfe8ff], size: Math.max(0.1, st.particles.size * 0.8) } : st.particles,
  };
}

export function sceneryKey(t: Theme, time: TimeOfDay): string {
  // 저승·지구 탈출은 시간대와 관계없이 한 장면을 쓴다(미리 만든 배경을 다시 만들지 않게)
  if (isUnderworldTheme(t)) return `${t.id}:uw`;
  if (isEscapeTheme(t)) return `${t.id}:esc`;
  if (isMarsTheme(t)) return `${t.id}:mars`;
  return `${t.id}:${time}`;
}

export function sceneryCached(t: Theme, time: TimeOfDay): Scenery | null {
  return cache.get(sceneryKey(t, time)) ?? null;
}

/**
 * 장면을 조금씩 만든다. 텍스처 한 장·블록 하나마다 yield하므로, 부르는 쪽이 프레임마다 시간 예산 안에서 next()를 부른다.
 * 끝나면 캐시에 넣고 돌려준다.
 */
export function* sceneryJob(t: Theme, time: TimeOfDay = "day"): Generator<void, Scenery> {
  const key = sceneryKey(t, time);
  const hit = cache.get(key);
  if (hit) return hit;
  const st = styleAt(t, time);
  const tex = yield* buildTexturesJob(st, t);
  const raw: THREE.Group[] = [];
  for (let i = 0; i < BLOCKS; i++) {
    const b = yield* buildBlockJob(st, i, tex);
    b.userData.baseZ = -i * BLOCK;
    raw.push(b);
    yield;
  }
  const { blocks, sources } = yield* batchBlocksJob(raw, { anisotropy: aniso, open: OPEN_GEO, detail });
  dropSources(sources);
  yield;
  const gt = groundTexture(st);
  const reps = (SPAN * 2) / GROUND_TILE;
  gt.repeat.set(1, reps);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_W, SPAN * 2), toonMap(gt));
  ground.rotation.x = -Math.PI / 2;
  // 화면 밖 넓은 바닥(보도 바깥)
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(60, SPAN * 2), toon(shade(st.side, -0.08)));
  outer.position.z = -0.01;
  // 바닥은 다른 불투명 물체 뒤에, 바깥 바닥은 그보다 뒤에 그려 가려진 곳을 두 번 칠하지 않는다
  ground.renderOrder = 1;
  outer.renderOrder = 2;
  ground.add(outer);
  if (st.uw === "styx") {
    // 삼도천: 바닥은 다리 아래로 낮게 깔린 검은 강물이고, 옆으로 천천히 흘러간다(World가 텍스처를 민다)
    ground.userData.baseY = -0.6;
    ground.userData.flow = 0.012;
  }
  const p = st.particles;
  const sc: Scenery = {
    blocks,
    ground,
    light: st.light,
    particles: p ? { tex: particleTexture(p.shape), colors: p.colors, size: p.size, fall: p.fall, sway: p.sway } : null,
    makeGate: () => (st.esc ? escGate(st, t) : st.mars ? marsGate(st, t) : buildGate(st, t)),
  };
  cache.set(key, sc);
  return sc;
}

/** 아틀라스에 옮겨 그린 원본 텍스처와 그 재질을 버린다(모든 테마가 같이 쓰는 것은 남긴다) */
function dropSources(sources: THREE.Texture[]) {
  const drop = new Set(sources);
  if (glowTex) drop.delete(glowTex);
  if (haloTex) drop.delete(haloTex);
  if (swirlTex) drop.delete(swirlTex);
  for (const c of [basicCache, mapCache] as Map<string, THREE.MeshBasicMaterial | THREE.MeshToonMaterial>[])
    for (const [k, m] of c) if (m.map && drop.has(m.map)) c.delete(k);
  for (const t of drop) {
    const c = t.image as HTMLCanvasElement;
    c.width = c.height = 0;
  }
}

/** 한 번에 다 만든다(첫 화면 등 멈춰도 되는 때만) */
export function buildScenery(t: Theme, time: TimeOfDay = "day"): Scenery {
  const job = sceneryJob(t, time);
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
}

const SHARED_GEO = new Set<THREE.BufferGeometry>(Object.values(GEO));

/**
 * 배경 재질이 만들 수 있는 셰이더 변형을 하나씩 담은 견본 메시 목록. 타이틀에서 한 번 컴파일해 두고 해제하지 않는다.
 * 이 재질들이 살아 있는 동안 three가 프로그램을 지우지 않으므로, 테마를 오가도 셰이더를 다시 컴파일하지 않는다.
 */
let variants: THREE.Mesh[] | null = null;
export function materialVariants(): THREE.Mesh[] {
  if (variants) return variants;
  const dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummy.needsUpdate = true;
  dummy.userData.shared = true;
  const b = batchMaterials(dummy);
  const list: THREE.Material[] = [VC_TOON, toon(0xffffff), toonMap(dummy)];
  for (const map of [undefined, dummy]) {
    for (const alphaTest of [0, 0.5]) {
      list.push(basic(0xffffff, { map, alphaTest }));
      list.push(basic(0xffffff, { map, alphaTest, additive: true, opacity: 0.6 }));
    }
  }
  // 셰이더는 정점 색이 3칸인지 4칸인지, 법선이 있는지로도 갈린다: 합친 배경은 실제와 같은 모양으로 견본을 만든다(투명 묶음은 법선이 없다)
  const plain = new THREE.PlaneGeometry(0.1, 0.1);
  const merged = plain.clone();
  const n = plain.getAttribute("position").count;
  merged.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  merged.setAttribute("glowColor", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  merged.setAttribute("billboard", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const flat = merged.clone().deleteAttribute("normal");
  return (variants = [new THREE.Mesh(merged, b.solid), new THREE.Mesh(merged, b.cut), new THREE.Mesh(flat, b.blend), ...list.map((m) => new THREE.Mesh(plain, m))]);
}

/** 장면 하나가 가진 지오메트리·텍스처·텍스처 재질을 GPU에서 해제한다(공유 지오메트리·단색 재질은 남긴다) */
function disposeScenery(sc: Scenery) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const visit = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh && !(o as THREE.Points).isPoints) return;
    if (m.geometry && !SHARED_GEO.has(m.geometry)) geos.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const map = (mat as THREE.MeshBasicMaterial).map;
      if (map) {
        mats.add(mat);
        texs.add(map);
      }
    }
  };
  for (const b of sc.blocks) b.traverse(visit);
  sc.ground.traverse(visit);
  if (glowTex) texs.delete(glowTex); // 모든 테마가 같이 쓰는 빛 번짐 텍스처는 남긴다
  if (sc.particles) texs.add(sc.particles.tex);
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
  for (const [k, m] of basicCache) if (mats.has(m)) basicCache.delete(k);
  for (const [k, m] of mapCache) if (mats.has(m)) mapCache.delete(k);
}

/** 캐시에서 keep에 없는 장면을 해제한다(지금 테마와 다음 테마만 남긴다) */
export function trimSceneryCache(keep: string[]) {
  for (const [k, sc] of cache) {
    if (keep.includes(k)) continue;
    disposeScenery(sc);
    cache.delete(k);
  }
}
