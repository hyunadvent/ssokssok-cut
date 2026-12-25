import * as THREE from "three";
import { makePhoenixWings, type PhoenixWings } from "./phoenix";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Look } from "../game/Game";
import { COSTUME_IDS, type CostumeId } from "../state/costumes";
import { GUEST_COLORS, GUEST_REST, GUEST_STYLE, costumeArm, costumeBody, costumeColors, costumeHead, costumeLeg, costumePillow, hasPillow, type Dress } from "./costumes";

/**
 * 2등신 치비 툰 캐릭터. 커다란 동그란 머리, 반짝이는 눈, 콩 모양 몸통, 짧은 팔다리.
 *
 * 성능: 모양마다 "키트" 지오메트리 하나를 만들어 돌려 쓴다. 키트 안에는 가까움·중간·멂 세 단계 모델이 차례로 들어 있고,
 * 그릴 때 인덱스 구간만 골라 그린다(단계가 바뀌어도 새로 만들거나 올릴 것이 없다). 색은 정점에 굽지 않고
 * 사람마다 가진 뼈대 텍스처 뒤쪽의 색판에서 읽는다. 그래서 줄 선 사람 모양 40가지로 모든 색 조합을 그린다.
 *
 * 방향: 얼굴은 -z를 본다. 뒤통수는 머리카락이 덮고 얼굴 쪽은 피부·눈이 드러나서,
 * 고개를 옆으로 돌리면 위·뒤에서 내려다봐도 얼굴(눈·코·볼)이 그 방향으로 보인다.
 */

export const SKIN = [0xffe4d2, 0xfdd5b8, 0xf1bd98, 0xd29a72, 0xa06e4e];
/** 머리 색 12가지: 자연색 6 + 백금·와인·흑청·민트·하늘·보라 */
export const HAIR = [
  0x3b2b25, 0x6e4632, 0xb8693c, 0xf0c674, 0xb8b2cc, 0xf283a8,
  0xf6e7c1, 0x9c3344, 0x22232e, 0x5cc2b0, 0x6b8fe0, 0x9466cc,
];
/** 하의 색 14가지 */
export const BOTTOM = [
  0x34466e, 0x45454f, 0x7a5a42, 0x9a9aa6, 0x2c6e69, 0xd6c19a, 0x5b3a78, 0x8c2f3e,
  0x2f5d8a, 0xb5523b, 0x3d5a3a, 0xe8e0d0, 0xd98aa8, 0xc9a227,
];
const SHOES = [0xffffff, 0xff6b6b, 0x3d3d4c, 0xffc93c, 0x6fa8ff, 0xff9ec4, 0x5cc98a, 0xb388eb, 0x8a5a3c, 0xff9f43];
const CAPS = [
  0xff6b6b, 0x4d96ff, 0xffd23f, 0x5cc98a, 0xffffff, 0xb388eb,
  0xff9f43, 0x2f3e74, 0xff8fc0, 0x5fd3c8, 0x2b2b35, 0xc89a6a,
];
const TIES = [0xff6b9a, 0xffd23f, 0x6fd3ff, 0xffffff, 0xb388eb];
/** 목도리 색 */
const SCARVES = [0xe8434f, 0xffc93c, 0x3f7fd8, 0x5cc98a, 0xf6f2e8, 0xb388eb, 0xff8fc0, 0x2b2b35];

// ───────── 재질 ─────────

let gradient: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  // 그림자 쪽도 밝게 두는 3단 셀 셰이딩. 단 사이 경계를 몇 텍셀에 걸쳐 살짝 풀어서
  // 둥근 면 위 명암 경계선이 계단처럼 깨지지 않게 한다(경계선은 안티앨리어싱이 안 되므로)
  const N = 64;
  const data = new Uint8Array(N * 4);
  const step = (x: number, e: number) => {
    const t = Math.min(1, Math.max(0, (x - e) / 0.045 + 0.5));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N;
    const v = 160 + 60 * step(x, 1 / 3) + 35 * step(x, 2 / 3);
    data.set([v, v, v, 255], i * 4);
  }
  gradient = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.LinearFilter;
  gradient.needsUpdate = true;
  return gradient;
}

const matCache = new Map<string, THREE.Material>();
export function toon(color: number, emissive = 0): THREE.MeshToonMaterial {
  const key = `t${color}_${emissive}`;
  let m = matCache.get(key) as THREE.MeshToonMaterial | undefined;
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), emissive });
    matCache.set(key, m);
  }
  return m;
}
/** 외곽선(뒤집은 껍질). 검정 대신 따뜻한 진갈색이라 스티커처럼 부드럽다 */
export const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x4a3236, side: THREE.BackSide });
export const OUTLINE_PLAYER = new THREE.MeshBasicMaterial({ color: 0x2a1c20, side: THREE.BackSide });
const SCREEN_MAT = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });

const shadowTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(40,20,30,0.42)");
  g.addColorStop(0.6, "rgba(40,20,30,0.22)");
  g.addColorStop(1, "rgba(40,20,30,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const SHADOW_MAT = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

/** 휴대폰 화면 불빛(머리에 가려도 번져 보이게 깊이 검사 없이 그린다) */
const PHONE_GLOW = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, "rgba(220,250,255,0.85)");
  g.addColorStop(0.35, "rgba(150,230,255,0.38)");
  g.addColorStop(1, "rgba(140,225,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
})();

// ───────── 기본 지오메트리 ─────────

const HEAD_R = 0.34;
/** 줄 선 사람(NPC) 가로 배율 */
const NPC_WIDTH = 1.12;
/** 바짓가랑이가 보이도록 윗몸(몸통·팔·머리)을 올리는 높이 */
const LIFT = 0.07;
/** 눈 좌우 위치(얼굴 파츠와 같은 값. 머리 파츠에서도 쓴다) */
const EYE_YAW_H = 0.35;
/** 거리별 모델 단계: 0 가까움(플레이어·바로 앞), 1 중간, 2 멂(외곽선 없음. 그림자 지도에도 이 모델을 쓴다) */
export type Lod = 0 | 1 | 2;
/** 단계별 둘레 분할 비율과 최솟값 */
const SEG_K = [0.85, 0.5, 0.34] as const;
const SEG_MIN = [6, 5, 4] as const;
/** 정수리 머리카락이 내려오는 각도. 먼 단계는 앞머리 조각이 각져서 생기는 틈을 덮도록 조금 더 내린다 */
const HAIR_TOP = [Math.PI * 0.34, Math.PI * 0.34, Math.PI * 0.41] as const;

function makeG(lod: Lod) {
  /** 둘레 분할 수 */
  const n = (seg: number, min: number = SEG_MIN[lod]) => Math.min(seg, Math.max(min, Math.round(seg * SEG_K[lod])));
  /** 높이 분할 수·굵기 분할 수처럼 작아도 되는 값 */
  const h = (seg: number, min = 2) => Math.min(seg, Math.max(min, Math.round(seg * SEG_K[lod])));
  /** 돌림 도형. 먼 단계는 윤곽 점도 하나 걸러 쓴다(양 끝은 남긴다) */
  const lathe = (pts: number[][], seg = 20) =>
    new THREE.LatheGeometry(pts.filter((_, i) => lod < 2 || i === 0 || i === pts.length - 1 || i % 2 === 1).map(([r, y]) => new THREE.Vector2(r, y)), n(seg, 6));
  return {
    head: new THREE.SphereGeometry(HEAD_R, n(28, 10), h(18, 6)),
    ball: new THREE.SphereGeometry(1, n(12, 6), h(9, 3)),
    /** 판다 배처럼 크게 보이는 둥근 면(각이 보이지 않게 조금 더 촘촘히) */
    smoothBall: new THREE.SphereGeometry(1, n(22, 8), h(14, 5)),
    smallBall: new THREE.SphereGeometry(1, n(8, 5), h(6, 3)),
    /** 윤기 조각용 아주 낮은 폴리곤 타원 */
    shineBall: new THREE.SphereGeometry(1, n(6, 5), h(4, 2)),
    arc: new THREE.TorusGeometry(0.04, 0.012, h(6, 3), n(14, 5), Math.PI),
    brow: new THREE.CapsuleGeometry(0.013, 0.055, h(2, 1), n(6, 4)),
    torso: lathe([
      [0, 0],
      [0.15, 0.004],
      [0.205, 0.035],
      [0.228, 0.1],
      [0.23, 0.2],
      [0.218, 0.3],
      [0.185, 0.375],
      [0.12, 0.425],
      [0, 0.44],
    ]),
    /** 바지 엉덩이: 허리에서 몸통 굵기로 내려와 가랑이 쪽으로 둥글게 모인다(아래로 넓어지면 치마처럼 보인다). 바짓가랑이는 다리 색으로 이어진다 */
    pants: lathe([
      [0, 0.055],
      [0.08, 0.058],
      [0.15, 0.075],
      [0.2, 0.105],
      [0.226, 0.145],
      [0.234, 0.19],
      [0.234, 0.215],
      [0.2, 0.23],
      [0, 0.23],
    ]),
    skirt: lathe([
      [0, 0],
      [0.29, 0],
      [0.3, 0.02],
      [0.235, 0.17],
      [0, 0.17],
    ]),
    /** 재킷·코트 자락: 곧게 내려오고 끝만 살짝 둥글다(아래로 퍼지면 치마처럼 보인다) */
    coatHem: lathe([
      [0, 0.02],
      [0.18, 0.02],
      [0.215, 0.032],
      [0.231, 0.065],
      [0.236, 0.16],
      [0, 0.16],
    ]),
    /** 마법사 로브: 몸통을 대신하는 한 벌 옷. 어깨에서 발목까지 이음선 없이 내려온다(신발 앞코만 보인다) */
    robe: lathe([
      [0, 0.02],
      [0.2, 0.02],
      [0.238, 0.035],
      [0.25, 0.07],
      [0.243, 0.15],
      [0.233, 0.24],
      [0.23, 0.355],
      [0.218, 0.455],
      [0.185, 0.53],
      [0.12, 0.58],
      [0, 0.595],
    ]),
    /** 정장 재킷(건달 두목): 몸통을 대신해 어깨에서 엉덩이 아래까지 곧게 내려온다. 바짓가랑이는 그 아래로 나온다 */
    jacket: lathe([
      [0, 0.105],
      [0.19, 0.105],
      [0.222, 0.118],
      [0.234, 0.148],
      [0.236, 0.24],
      [0.23, 0.355],
      [0.218, 0.455],
      [0.185, 0.53],
      [0.12, 0.58],
      [0, 0.595],
    ]),
    /** 한 벌 몸(판다·고양이): 어깨에서 엉덩이까지 이음선 없이 이어지고 가랑이 쪽으로 둥글게 모인다 */
    onesie: lathe([
      [0, 0.11],
      [0.08, 0.113],
      [0.15, 0.13],
      [0.198, 0.16],
      [0.222, 0.2],
      [0.229, 0.245],
      [0.23, 0.355],
      [0.218, 0.455],
      [0.185, 0.53],
      [0.12, 0.58],
      [0, 0.595],
    ]),
    hood: new THREE.TorusGeometry(0.15, 0.065, h(8, 4), n(18, 8)),
    band: new THREE.TorusGeometry(0.229, 0.028, h(6, 3), n(24, 8)),
    zip: new THREE.BoxGeometry(0.03, 0.3, 0.02),
    arm: new THREE.CapsuleGeometry(0.058, 0.1, h(4, 1), n(10, 4)).translate(0, -0.1, 0),
    /** 바짓가랑이(엉덩이 관절에서 발목까지) */
    leg: new THREE.CapsuleGeometry(0.07, 0.1, h(4, 1), n(12, 4)).translate(0, -0.12, 0),
    hairTop: new THREE.SphereGeometry(0.36, n(26, 10), h(7, 3), 0, Math.PI * 2, 0, HAIR_TOP[lod]),
    capDome: new THREE.SphereGeometry(0.373, n(26, 10), h(10, 4), 0, Math.PI * 2, 0, Math.PI * 0.46),
    capBrim: new THREE.CylinderGeometry(0.22, 0.22, 0.026, n(20, 7), 1, false, 0, Math.PI),
    tie: new THREE.TorusGeometry(0.055, 0.022, h(6, 3), n(12, 4)),
    ahoge: new THREE.TorusGeometry(0.075, 0.016, h(6, 3), n(12, 5), Math.PI * 1.15),
    cone: new THREE.ConeGeometry(0.1, 0.18, n(14, 5)),
    headband: new THREE.TorusGeometry(0.35, 0.03, h(6, 3), n(28, 10)),
    phone: new THREE.BoxGeometry(0.11, 0.18, 0.025),
    screenBox: new THREE.BoxGeometry(0.09, 0.15, 0.029),
    shadow: new THREE.PlaneGeometry(0.8, 0.8),
    /** 고양이 꼬리: 엉덩이에서 뒤로 나와 옆으로 휘며 올라간다(뒤에서 보는 카메라에 잘 보이게) */
    tail: (() => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.03, 0.02, 0.14),
        new THREE.Vector3(0.14, 0.16, 0.25),
        new THREE.Vector3(0.27, 0.36, 0.22),
        new THREE.Vector3(0.3, 0.5, 0.12),
      ]);
      return new THREE.TubeGeometry(curve, n(20, 6), 0.052, h(8, 4), false);
    })(),
    /** 마법사 모자: 넓은 챙 + 살짝 꺾인 고깔 */
    hatBrim: new THREE.CylinderGeometry(0.5, 0.52, 0.035, n(26, 10)),
    hatCone: new THREE.ConeGeometry(0.31, 0.62, n(20, 8)),
    hatBand: new THREE.TorusGeometry(0.3, 0.035, h(6, 3), n(24, 8)),
    /** 황금왕 망토 겉면(몸통 원점 기준): 어깨에서 발목 위까지 등 뒤로 퍼지는 반원통. 앞(-z)은 비워 둔다. 면이 바깥을 보도록 아래에서 위로 그린다 */
    kingCape: new THREE.LatheGeometry(
      [
        [0.38, -0.03],
        [0.4, -0.03],
        [0.35, 0.16],
        [0.28, 0.42],
        [0.212, 0.57],
        [0.195, 0.57],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      n(24, 8),
      -Math.PI * 0.46,
      Math.PI * 0.92,
    ).translate(0, 0, 0.03),
    /** 망토 안감: 안쪽을 보도록 위에서 아래로 그린다(앞에서 양옆으로 보인다) */
    kingCapeLining: new THREE.LatheGeometry(
      [
        [0.195, 0.57],
        [0.26, 0.42],
        [0.33, 0.16],
        [0.38, -0.03],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      n(24, 8),
      -Math.PI * 0.46,
      Math.PI * 0.92,
    ).translate(0, 0, 0.03),
    /** 황금왕 왕관 띠(머리 원점 기준): 두께 있는 금 고리 */
    crownBand: lathe([[0.262, 0.27], [0.27, 0.3], [0.268, 0.37], [0.258, 0.385], [0.245, 0.385], [0.246, 0.27]], 28),
    /** 황금왕 홀(손잡이 기준 위로 짧게) */
    scepter: new THREE.CylinderGeometry(0.02, 0.026, 0.46, n(8, 4)).translate(0, 0.09, 0),
    /** 마법사 지팡이(손잡이 기준 아래로 길게) */
    staff: new THREE.CylinderGeometry(0.026, 0.032, 0.95, n(8, 4)).translate(0, 0.12, 0),
    /** 도깨비 방망이: 손잡이에서 끝으로 갈수록 굵어지는 몽둥이 */
    club: lathe([[0, -0.1], [0.03, -0.1], [0.034, 0.12], [0.06, 0.34], [0.085, 0.52], [0.088, 0.6], [0.07, 0.67], [0, 0.69]], 10),
    /** 방망이에 박힌 뿔 같은 돌기(굵은 쪽에 엇갈려 박는다) */
    clubStuds: (() => {
      const list: THREE.BufferGeometry[] = [];
      const m = new THREE.Matrix4();
      for (let i = 0; i < 9; i++) {
        const y = 0.36 + (i % 3) * 0.1;
        const a = i * 2.4 + (i % 3) * 0.5;
        const r = y > 0.5 ? 0.085 : 0.07;
        const c = new THREE.ConeGeometry(0.02, 0.06, n(6, 3)).translate(0, 0.03, 0);
        // 원뿔 끝이 바깥을 향하게 눕힌 뒤 둘레 자리로 옮긴다
        m.makeRotationZ(-Math.PI / 2);
        c.applyMatrix4(m);
        m.makeRotationY(-a);
        c.applyMatrix4(m);
        c.translate(Math.cos(a) * r * 0.92, y, Math.sin(a) * r * 0.92);
        list.push(c);
      }
      return mergeGeometries(list, false);
    })(),
    /** 건달두목 중절모(모자 원점 = 챙 높이): 정수리가 움푹 들어간 몸통 + 가장자리가 살짝 들린 챙 + 띠. 셋 다 같은 원점이라 한꺼번에 기울일 수 있다 */
    fedoraCrown: lathe([[0.287, 0], [0.274, 0.1], [0.252, 0.215], [0.215, 0.262], [0.17, 0.256], [0.1, 0.212], [0, 0.218]], 28),
    fedoraBrim: lathe([[0.2, 0.012], [0.3, 0.004], [0.42, 0.016], [0.475, 0.045], [0.49, 0.06], [0.48, 0.062], [0.43, 0.036], [0.3, 0.026], [0.2, 0.03]], 30),
    fedoraBand: new THREE.CylinderGeometry(0.279, 0.288, 0.065, n(26, 10), 1, true).translate(0, 0.058, 0),
    /** 건달두목 넥타이 날(원점 = 매듭 바로 아래): 위가 좁고 아래로 넓어지다 끝이 뾰족하다 */
    necktie: (() => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.016, 0);
      sh.lineTo(0.016, 0);
      sh.lineTo(0.042, -0.175);
      sh.lineTo(0, -0.215);
      sh.lineTo(-0.042, -0.175);
      sh.closePath();
      // 다른 부품과 합칠 수 있게 인덱스 지오메트리로 바꾼다
      return mergeVertices(new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: false }).translate(0, 0, -0.008));
    })(),
    /** 퍼펙트맨 헬멧 고글(얼굴 앞쪽 눈높이를 감싸는 띠) */
    visor: new THREE.SphereGeometry(0.372, n(28, 8), h(6, 2), Math.PI * 1.5 - 0.95, 1.9, Math.PI / 2 - 0.19, 0.33),
    // 보안경 흰 테: 렌즈보다 사방으로 조금 넓고 살짝 뒤에 있어 렌즈 둘레로만 보인다
    visorRim: new THREE.SphereGeometry(0.372, n(28, 8), h(6, 2), Math.PI * 1.5 - 1.03, 2.06, Math.PI / 2 - 0.235, 0.42),
    /** 건달 선글라스 알 */
    lens: new THREE.BoxGeometry(0.15, 0.085, 0.03),
    /** 요원 선글라스 알: 아래가 둥근 각진 알(옆에서 봐도 두께가 보이게 살짝 두껍다) */
    agentLens: (() => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.075, 0.04);
      sh.lineTo(0.075, 0.04);
      sh.lineTo(0.07, -0.01);
      sh.quadraticCurveTo(0.06, -0.05, 0.0, -0.05);
      sh.quadraticCurveTo(-0.06, -0.05, -0.07, -0.01);
      sh.closePath();
      return mergeVertices(new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: false, curveSegments: h(4, 1) }).translate(0, 0, -0.012));
    })(),
    /** 요원 이어폰 꼬인 줄(귀 뒤에서 목깃 안으로 내려간다. 머리 원점 기준) */
    agentWire: (() => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = t * Math.PI * 2 * 4.5;
        pts.push(new THREE.Vector3(0.335 - t * 0.07 + Math.cos(a) * 0.014, -0.06 - t * 0.3, 0.07 + t * 0.06 + Math.sin(a) * 0.014));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n(48, 6), 0.0075, 3, false);
    })(),
    /** 고양이 후드 뒤 줄무늬(머리 뒤를 감싸는 짧은 호) */
    stripe: new THREE.TorusGeometry(0.362, 0.022, h(4, 3), n(10, 4), 0.75),
    /**
     * 영혼 소복: 어깨에서 엉덩이까지 한 벌로 내려와 다리 대신 가늘어지는 꼬리가 된다.
     * 꼬리는 아래로 갈수록 뒤(+z)로 흘러가고 끝이 옆으로 살짝 말린다(뒤에서 보는 카메라에 꼬리 모양이 읽히게)
     */
    soulRobe: (() => {
      const g = lathe(
        [
          [0, -0.335],
          [0.012, -0.32],
          [0.034, -0.29],
          [0.068, -0.25],
          [0.112, -0.2],
          [0.158, -0.14],
          [0.198, -0.08],
          [0.226, -0.02],
          [0.241, 0.04],
          [0.249, 0.1],
          [0.244, 0.17],
          [0.234, 0.26],
          [0.23, 0.355],
          [0.218, 0.455],
          [0.185, 0.53],
          [0.12, 0.58],
          [0, 0.595],
        ],
        22,
      );
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const k = Math.max(0, 0.06 - p.getY(i));
        p.setZ(i, p.getZ(i) + k * k * 1.9);
        p.setX(i, p.getX(i) + k * k * k * 2.6);
      }
      g.computeVertexNormals();
      return g;
    })(),
    /** 이마에 두르는 삼각건(위가 뾰족한 흰 천) */
    soulCloth: (() => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.085, 0);
      sh.lineTo(0.085, 0);
      sh.lineTo(0, 0.13);
      sh.closePath();
      return mergeVertices(new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false }).translate(0, -0.045, -0.007));
    })(),
    /** 호롱불 종이 등(위아래가 둥근 통) */
    lampPaper: lathe([[0, -0.07], [0.045, -0.067], [0.07, -0.045], [0.079, 0], [0.07, 0.045], [0.045, 0.067], [0, 0.07]], 14),
    lampCap: new THREE.CylinderGeometry(0.042, 0.05, 0.024, n(12, 5)),
    lampRing: new THREE.TorusGeometry(0.04, 0.009, h(5, 3), n(12, 5)),
    /** 우는 귀신 긴 머리: 정수리 덮개 + 얼굴 앞만 갈라지고 등 아래까지 늘어진 머리 장막 */
    veilCap: new THREE.SphereGeometry(0.374, n(22, 10), h(8, 3), 0, Math.PI * 2, 0, Math.PI * 0.52),
    veilCurtain: (() => {
      const g = new THREE.CylinderGeometry(0.372, 0.45, 0.96, n(26, 10), h(6, 2), true, Math.PI + 0.3, Math.PI * 2 - 0.6).translate(0, -0.48, 0);
      // 끝을 들쭉날쭉하게 잘라 머리카락 가닥처럼 보이게 한다
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y > -0.9) continue;
        const a = Math.atan2(p.getX(i), p.getZ(i));
        p.setY(i, y - 0.05 - (lod > 0 ? 0.05 : 0) - 0.06 * Math.abs(Math.sin(a * 7.3)) - 0.03 * Math.sin(a * 17));
      }
      g.computeVertexNormals();
      return g;
    })(),
    veilStrand: new THREE.CapsuleGeometry(0.036, 0.46, h(3, 1), n(6, 4)),
  };
}
export type BaseGeo = ReturnType<typeof makeG>;
const G_LODS = [makeG(0), makeG(1), makeG(2)] as const;
/** 지금 만드는 단계의 기본 지오메트리(키트를 만드는 동안만 바뀐다. 평소에는 0단계) */
let G = G_LODS[0];
let curLod: Lod = 0;
function withLod<T>(lod: Lod, fn: () => T): T {
  curLod = lod;
  G = G_LODS[lod];
  try {
    return fn();
  } finally {
    curLod = 0;
    G = G_LODS[0];
  }
}
/** 영혼 꼬리가 바래기 시작하는 높이와 끝 높이(몸통 파츠 좌표) */
const FADE_Y0 = 0.12;
const FADE_Y1 = -0.33;
const backCache = new Map<string, THREE.SphereGeometry>();
/** 뒤통수를 덮는 머리카락 껍질(+z 반구에서 양옆으로 조금 더). theta가 클수록 아래까지 내려온다 */
function hairBack(theta: number): THREE.SphereGeometry {
  const key = `${curLod}:${theta}`;
  let g = backCache.get(key);
  if (!g) {
    // 뒤통수만 덮고 옆으로는 조금만 감싼다(옆을 볼 때 얼굴이 가운데까지 보이게)
    g = new THREE.SphereGeometry(0.352, [20, 12, 8][curLod], [10, 6, 3][curLod], -0.4, Math.PI + 0.8, 0, theta);
    g.userData.hairBack = theta;
    backCache.set(key, g);
  }
  return g;
}

// ───────── 파츠 합치기 ─────────

export type Slot = "skin" | "hair" | "shine" | "top" | "bottom" | "leg" | "line" | "shoe" | "acc" | "acc2" | "dark" | "white" | "blush" | "fade" | "lamp" | "lampDark" | "veil" | "gem" | "gem2" | "lining" | "camo" | "camo2" | "vest" | "c1" | "c2" | "c3" | "c4" | "c5" | "c6" | "c7";
export type V3 = [number, number, number];

/** 외곽선 두께(월드 단위). 부품 크기와 상관없이 같은 두께로 법선 방향으로 밀어낸다 */
export const OUTLINE_W = 0.019;

/**
 * 지오메트리를 법선 방향으로 d만큼 부풀린다(외곽선 껍질). 같은 자리의 정점들은 법선을 평균해서
 * 모서리(원통 뚜껑·상자)에서도 껍질이 갈라지지 않는다. 작은 부품은 크기의 35%까지만 두껍게 한다
 */
function inflate(g: THREE.BufferGeometry, d: number): THREE.BufferGeometry {
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const nor = g.getAttribute("normal") as THREE.BufferAttribute;
  g.computeBoundingSphere();
  const r = g.boundingSphere?.radius ?? 1;
  const w = Math.min(d, r * 0.35);
  const acc = new Map<string, THREE.Vector3>();
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`;
  const keys: string[] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    keys.push(k);
    let v = acc.get(k);
    if (!v) acc.set(k, (v = new THREE.Vector3()));
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
  }
  for (const v of acc.values()) v.normalize();
  for (let i = 0; i < pos.count; i++) {
    const n = acc.get(keys[i])!;
    pos.setXYZ(i, pos.getX(i) + n.x * w, pos.getY(i) + n.y * w, pos.getZ(i) + n.z * w);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}

const lineGeoCache = new Map<string, THREE.BufferGeometry>();
/** 따로 그리는 소품(휴대폰·지팡이 등)용 외곽선 지오메트리. 메시 배율 scale을 감안해 화면에서 같은 두께가 되게 한다 */
export function lineGeo(geo: THREE.BufferGeometry, scale = 1, k = 1): THREE.BufferGeometry {
  const key = `${geo.uuid}:${scale}:${k}`;
  let g = lineGeoCache.get(key);
  if (!g) lineGeoCache.set(key, (g = inflate(geo.clone(), (OUTLINE_W * k) / scale)));
  return g;
}

/** 부품 묶음 한 덩어리: 같은 자리 같은 법선의 정점을 합치고 넓이 없는 삼각형을 뺀 것 */
interface Chunk {
  slot: Slot;
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint16Array;
}
type Built = Chunk[];

/** 지오메트리 여러 개를 한 덩어리로 합친다. 외곽선은 재질이 한 색이라 법선이 달라도 자리만 같으면 합친다 */
function toChunk(slot: Slot, list: THREE.BufferGeometry[]): Chunk {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const g of list) {
    const P = g.getAttribute("position");
    const N = g.getAttribute("normal");
    const I = g.getIndex();
    const at = new Map<string, number>();
    const map = new Uint16Array(P.count);
    for (let i = 0; i < P.count; i++) {
      let k = `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`;
      if (slot !== "line") k += `,${Math.round(N.getX(i) * 50)},${Math.round(N.getY(i) * 50)},${Math.round(N.getZ(i) * 50)}`;
      let v = at.get(k);
      if (v === undefined) {
        at.set(k, (v = pos.length / 3));
        pos.push(P.getX(i), P.getY(i), P.getZ(i));
        nor.push(N.getX(i), N.getY(i), N.getZ(i));
      }
      map[i] = v;
    }
    const same = (a: number, b: number) => Math.abs(pos[a * 3] - pos[b * 3]) + Math.abs(pos[a * 3 + 1] - pos[b * 3 + 1]) + Math.abs(pos[a * 3 + 2] - pos[b * 3 + 2]) < 1e-5;
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = map[I ? I.getX(i) : i];
      const b = map[I ? I.getX(i + 1) : i + 1];
      const c = map[I ? I.getX(i + 2) : i + 2];
      if (same(a, b) || same(b, c) || same(a, c)) continue;
      idx.push(a, b, c);
    }
  }
  return { slot, pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) };
}

/** 머리를 덮는 껍질(머리카락·모자): 반지름, 정수리에서 내려오는 각도, 뒤통수만 덮는지 */
interface Shell {
  r: number;
  theta: number;
  back: boolean;
}
/** 머리 공·껍질의 원래 모양(반지름과 덮는 범위). 껍질이 아닌 것은 없음 */
function shellOf(geo: THREE.BufferGeometry): Shell | null {
  if (geo === G.head) return { r: HEAD_R, theta: Math.PI, back: false };
  if (geo === G.hairTop) return { r: 0.36, theta: HAIR_TOP[curLod], back: false };
  if (geo === G.capDome) return { r: 0.373, theta: Math.PI * 0.46, back: false };
  const t = geo.userData.hairBack as number | undefined;
  return t ? { r: 0.352, theta: t, back: true } : null;
}
/** 더 큰 껍질에 완전히 덮여 절대 보이지 않는 삼각형을 뺀다(머리 공의 절반 이상). 낮은 단계에서 살이 머리카락을 뚫고 나오는 것도 막는다 */
function cullCovered(geo: THREE.BufferGeometry, r: number, covers: Shell[], sink: boolean) {
  const over = covers.filter((c) => c.r > r + 1e-4);
  const I = geo.getIndex();
  if (!over.length || !I) return;
  const P = geo.getAttribute("position");
  const MARGIN = 0.07;
  const hit = (i: number, c: Shell, margin = MARGIN) => {
    const x = P.getX(i);
    const y = P.getY(i);
    const z = P.getZ(i);
    if (Math.acos(Math.min(1, Math.max(-1, y / Math.hypot(x, y, z)))) > c.theta - margin) return false;
    // 뒤통수 껍질은 옆으로 0.4라디안만큼 앞까지 감싼다
    return !c.back || Math.hypot(x, z) < 1e-4 || Math.atan2(z, Math.abs(x)) > -0.4 + margin;
  };
  const out: number[] = [];
  for (let i = 0; i < I.count; i += 3) {
    const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    if (!over.some((c) => t.every((k) => hit(k, c)))) out.push(...t);
  }
  geo.setIndex(out);
  if (!sink) return;
  // 낮은 단계의 껍질은 면 가운데가 안으로 꺼진다. 껍질 밑에 걸친 정점을 그보다 안쪽으로 당겨 살이 비치지 않게 한다
  const k = [1, 0.96, 0.92][curLod];
  for (let i = 0; i < P.count; i++) {
    const len = Math.hypot(P.getX(i), P.getY(i), P.getZ(i));
    let to = len;
    for (const c of over) if (hit(i, c, 0)) to = Math.min(to, c.r * k);
    if (to < len) P.setXYZ(i, (P.getX(i) * to) / len, (P.getY(i) * to) / len, (P.getZ(i) * to) / len);
  }
}

/** 머리 공 속에 완전히 묻힌 삼각형을 뺀다(머리에 반쯤 박은 앞머리·장식 공의 안쪽) */
function cullInside(geo: THREE.BufferGeometry) {
  const I = geo.getIndex();
  if (!I) return;
  const P = geo.getAttribute("position");
  // 낮은 단계는 머리 공이 각져서 면 가운데가 더 안쪽에 있다
  const r = [0.325, 0.305, 0.285][curLod];
  const inside = (i: number) => Math.hypot(P.getX(i), P.getY(i), P.getZ(i)) < r;
  const out: number[] = [];
  for (let i = 0; i < I.count; i += 3) {
    const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    if (!t.every(inside)) out.push(...t);
  }
  geo.setIndex(out);
}

/** 단계마다 이보다 작은 부품은 뺀다(반지름, 월드 단위) */
const SKIP_R = [0, 0.018, 0.04] as const;

export class Parts {
  map = new Map<Slot, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  /** 머리 부품이면 머리 공 속에 묻힌 삼각형을 뺀다 */
  inHead = false;
  /** 머리를 덮는 껍질들과, 그 밑에 깔릴 수 있는 지오메트리들 */
  private covers: Shell[] = [];
  private under: { geo: THREE.BufferGeometry; r: number; sink: boolean }[] = [];
  add(slot: Slot, geo: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1, outline = 0) {
    const s = typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    const big = Math.max(s.x, s.y, s.z);
    if (curLod > 0) {
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (geo.boundingSphere!.radius * big < SKIP_R[curLod]) return;
    }
    // 작은 공은 화면에서 몇 픽셀이라 덜 나눈 공으로 바꾼다
    if (geo === G.ball && big < [0.05, 0.07, 0.21][curLod]) geo = big < [0.015, 0.035, this.inHead ? 0.13 : 0.07][curLod] ? G.shineBall : G.smallBall;
    this.q.setFromEuler(this.e.set(rot[0], rot[1], rot[2]));
    this.m.compose(new THREE.Vector3(...pos), this.q, s);
    const g = this.push(slot, geo, this.m);
    // 머리 한가운데 놓인 머리 공·머리카락·모자는 서로 덮는 부분을 나중에 빼낸다
    const shell = Math.abs(pos[0]) + Math.abs(pos[1]) + Math.abs(pos[2]) < 0.012 && rot.every((v) => v === 0) && Math.min(s.x, s.y, s.z) >= 1 ? shellOf(geo) : null;
    if (shell) {
      const r = shell.r * Math.min(s.x, s.y, s.z);
      if (geo !== G.head) this.covers.push({ ...shell, r });
      this.under.push({ geo: g, r, sink: curLod > 0 });
    }
    // outline: 0이면 선 없음, 1 이상이면 기본 두께, 0~1이면 그만큼 얇게(예전 배율 값 1.05~1.2는 모두 기본 두께)
    if (outline > 0) {
      const l = this.pushLine(geo, this.m, outline >= 1 ? 1 : outline);
      if (shell && l) this.under.push({ geo: l, r: shell.r * Math.min(s.x, s.y, s.z), sink: false });
    }
  }
  /** 머리를 덮는 의상 모자·탈의 범위. 그 밑에 완전히 가리는 머리·머리카락 면을 뺀다 */
  cover(r: number, theta: number, back: boolean) {
    this.covers.push({ r, theta, back });
  }
  /** 다른 부품의 외곽선만 따로 넣는다(꼬리·소복처럼 몸 색과 선 모양이 다를 때) */
  line(geo: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1, k = 1) {
    const s = typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    this.q.setFromEuler(this.e.set(rot[0], rot[1], rot[2]));
    this.m.compose(new THREE.Vector3(...pos), this.q, s);
    this.pushLine(geo, this.m, k);
  }
  private pushLine(geo: THREE.BufferGeometry, m: THREE.Matrix4, k: number) {
    if (curLod === 2) return null; // 먼 단계는 외곽선이 없다
    const g = inflate(geo.clone().applyMatrix4(m), OUTLINE_W * k);
    let list = this.map.get("line");
    if (!list) this.map.set("line", (list = []));
    list.push(g);
    return g;
  }
  private push(slot: Slot, geo: THREE.BufferGeometry, m: THREE.Matrix4) {
    const g = geo.clone().applyMatrix4(m);
    let list = this.map.get(slot);
    if (!list) this.map.set(slot, (list = []));
    list.push(g);
    return g;
  }
  build(): Built {
    for (const u of this.under) cullCovered(u.geo, u.r, this.covers, u.sink);
    if (this.inHead) for (const list of this.map.values()) for (const g of list) cullInside(g);
    return [...this.map].map(([slot, list]) => toChunk(slot, list));
  }
}

/** 부품 묶음 캐시(단계·모양 키별). 키트를 만들 때만 쓰고, 미리 만들기가 끝나면 비운다 */
const partCache = new Map<string, Built>();
function cached(key: string, make: (p: Parts) => void): Built {
  const k = `${curLod}:${key}`;
  let built = partCache.get(k);
  if (!built) {
    const p = new Parts();
    make(p);
    built = p.build();
    partCache.set(k, built);
  }
  return built;
}

/** 머리 표면 위 한 점(yaw: 정면 0, +면 +x쪽). 표면에 붙이는 파츠 배치용 */
function onHead(yaw: number, y: number, r = HEAD_R): { pos: V3; rotY: number } {
  const h = Math.sqrt(Math.max(0, r * r - y * y));
  return { pos: [Math.sin(yaw) * h, y, -Math.cos(yaw) * h], rotY: Math.PI - yaw };
}

// ───────── 리그 ─────────

export type Expression = "normal" | "happy" | "angry" | "shock" | "yawn";

interface Face {
  // 모두 몸에 합쳐 그리는 뼈대다. visible을 끄면 크기 0으로 접힌다(그리기 호출은 늘지 않는다)
  eyes: THREE.Object3D; // 두 눈(눈동자+하이라이트). scale.y로 깜빡인다
  happy: THREE.Object3D; // ^^ 눈
  brows: THREE.Object3D; // 화난 눈썹
  browsShock: THREE.Object3D; // 놀란 눈썹
  mouth: THREE.Object3D;
  mouthO: THREE.Object3D;
  /** 일자 입(졸림·시큰둥·걱정 같은 평소 표정) */
  mouthFlat: THREE.Object3D;
}

/**
 * 줄 선 사람마다 다른 평소 얼굴(표정 "normal"일 때). 0 기본, 1 졸림, 2 시큰둥, 3 방긋, 4 뾰로통, 5 시무룩, 6 웃는 눈, 7 기본.
 * 얼굴 뼈대의 보이기·크기만 바꾼다
 */
export const REST_FACES = 8;

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group; // 몸통(흔들림·스쿼시)
  headPivot: THREE.Group; // 고개 회전
  armL: THREE.Object3D; // 어깨 기준 회전. rotation.x +면 앞으로 뻗는다, rotation.z는 바깥으로 벌린다(왼팔 -, 오른팔 +)
  armR: THREE.Object3D;
  phone: THREE.Mesh;
  arrow: THREE.Object3D; // (호환용) 시선 화살표는 쓰지 않는다
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  face: Face;
  /** 발밑 둥근 그림자 자리(그리기는 World가 모든 사람 것을 한 번에 한다) */
  blob: THREE.Object3D;
  /** 몸 전체를 한 번에 그리는 스키닝 메시(몸·외곽선). 부위는 뼈대로만 쓴다 */
  skinned: { body: THREE.SkinnedMesh; line: THREE.SkinnedMesh };
  /** 지금 그리는 거리 단계 */
  lod: Lod;
  /** 돌려 쓰는 모양 이름(바로 옆에 같은 모양이 서지 않게 비교한다) */
  kit: string;
  /**
   * 영혼(저승): 머리 위 호롱불·손에 든 호롱불·우는 귀신 긴 머리. 모두 스키닝 뼈대라 크기를 0으로 두면 사라진다(그리기 호출 증가 없음).
   * lampTop은 머리 위, lampHand는 오른손(호롱불을 들여다볼 때), veil은 귀신이 될 때만 보인다
   */
  soul?: { lampTop: THREE.Object3D; lampHand: THREE.Object3D; veil: THREE.Object3D | null };
  /** 빨간 도깨비(저승): 영혼처럼 손에 호롱불을 들 수 있지만 떠다니지 않고 머리 위 호롱불도 없다 */
  dokkaebi?: boolean;
  /** 검은 정장 요원(3스테이지 우주선 줄): 선글라스를 늘 쓰고 있다 */
  agent?: boolean;
  /** 캡·비니처럼 얼굴 위를 덮는 모자를 썼다(옆을 볼 때 턱을 끝까지 들어 얼굴이 보이게 한다) */
  hat?: boolean;
  state: { blinkT: number; blink: number; expr: Expression; exprT: number; seed: number; rest: number; eyeY: number };
  /** 황금왕 왕관 별빛(시간: sparkT) */
  sparkles?: THREE.Sprite[];
  /** 잠옷 의상의 베개(왼손). 팔을 번쩍 들면 접힌다 */
  pillow?: THREE.Object3D;
  /** 피닉스의 주인 불꽃 날개 */
  wings?: PhoenixWings;
  sparkT?: number;
}

export interface PlayerSkin {
  id: string;
  skin: number;
  top: number;
  bottom: number;
  hair: number;
  shoe: number;
  extra?: "cat" | "panda" | "muscle" | "thug" | "wizard" | "boss" | "perfect" | "king" | "commando" | "phoenix";
}

/** 팔 기본 자세(살짝 벌림) */
export const ARM_REST = 0.16;

/** 색에 더하면 조명을 덜 받아 살짝 스스로 빛나 보인다(피닉스의 주인 머리·금테) */
const SELF_LIT = 0x1000000;

/** 카메라가 보지 않는 레이어(뼈대로만 쓰는 메시) */
const HIDDEN_LAYER = 31;

// ───────── 재질: 뼈대 하나·색판 ─────────

/**
 * 뼈대 텍스처(12×12 텍셀) 배치: 앞 80텍셀은 뼈대 행렬 20개, 뒤는 사람마다 다른 색판이다.
 * 색을 정점에 굽지 않으므로 모양이 같으면 색이 달라도 지오메트리 하나를 같이 쓴다.
 * 색판의 a는 조명을 받는 정도(1 툰 명암, 0 원래 색 그대로: 눈·입·휴대폰 화면)
 */
const BONE_TEX = 12;
const PAL_AT = 80;
const PAL_MAX = BONE_TEX * BONE_TEX - PAL_AT;

/** 정점마다 뼈대 하나만 쓰므로 행렬 4개를 섞지 않고 하나만 읽는다(정점마다 텍스처 읽기 16번 → 4번) */
function oneBone(sh: { vertexShader: string }) {
  sh.vertexShader = sh.vertexShader
    .replace("#include <skinbase_vertex>", "mat4 boneMatX = getBoneMatrix( skinIndex.x );")
    .replace("#include <skinnormal_vertex>", "objectNormal = ( bindMatrixInverse * ( boneMatX * vec4( objectNormal, 0.0 ) ) ).xyz;")
    .replace("#include <skinning_vertex>", "transformed = ( bindMatrixInverse * ( boneMatX * vec4( transformed, 1.0 ) ) ).xyz;");
}

/** 몸 재질: 색은 색판에서 읽는다. skinIndex = (뼈대, 색 번호, 꼬리 바램 0~255, 뼈대) */
const BODY_MAT = (() => {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toonGradient() });
  m.onBeforeCompile = (sh) => {
    oneBone(sh);
    sh.vertexShader = sh.vertexShader.replace(
      "#include <color_vertex>",
      `int palI = ${PAL_AT} + int( skinIndex.y );
      vColor = texelFetch( boneTexture, ivec2( palI % ${BONE_TEX}, palI / ${BONE_TEX} ), 0 );
      if ( skinIndex.z > 0.0 ) vColor.rgb = mix( vColor.rgb, texelFetch( boneTexture, ivec2( ${PAL_AT % BONE_TEX}, ${Math.floor(PAL_AT / BONE_TEX)} ), 0 ).rgb, skinIndex.z / 255.0 );`,
    );
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight = mix( diffuseColor.rgb, outgoingLight, vColor.a );\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "person-body";
  return m;
})();

/** 외곽선이 가늘어지기 시작하는 거리와 다 사라지는 거리(카메라 앞 깊이). 먼 단계로 바뀔 때 선이 툭 사라지지 않게 한다 */
export const LINE_FADE = new THREE.Vector2(13.6, 14.7);
/** 몸에 합친 외곽선 재질. 소품이 쓰는 OUTLINE과 색은 같고, 멀어지면 선이 가늘어진다 */
function lineMat(src: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
  const m = src.clone();
  m.onBeforeCompile = (sh) => {
    oneBone(sh);
    sh.uniforms.lineFade = { value: LINE_FADE };
    sh.vertexShader = "uniform vec2 lineFade;\n" + sh.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float lineD = - ( viewMatrix * modelMatrix[ 3 ] ).z;
      transformed -= normal * ${(OUTLINE_W * 1.1).toFixed(4)} * smoothstep( lineFade.x, lineFade.y, lineD );`,
    );
  };
  m.customProgramCacheKey = () => "person-line";
  return m;
}
const LINE_MAT = lineMat(OUTLINE);
const LINE_MAT_PLAYER = lineMat(OUTLINE_PLAYER);
/** 그림자 지도용 재질(뼈대 하나만 읽는다) */
const DEPTH_MAT = (() => {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = oneBone;
  m.customProgramCacheKey = () => "person-depth";
  return m;
})();

// ───────── 키트: 모양 하나의 세 단계 모델 ─────────

/** 키트에 들어가는 부위 하나 */
interface PartDef {
  bone: number;
  /** 색 묶음 번호(같은 칸 이름이라도 팔·호롱불은 색이 다르다) */
  set: number;
  make: () => Built;
  /** 부위 좌표 → 뼈대 좌표(없으면 그대로) */
  rel?: THREE.Matrix4;
  /** 바래는 꼬리의 바탕색 칸(없으면 윗옷 색) */
  fade?: Slot;
}
/** 색 묶음: 몸, 팔, 호롱불, 귀신 머리, 휴대폰, 화면(조명 없음), 얼굴(조명 없음), 도깨비 방망이 */
const SET = { main: 0, arm: 1, lamp: 2, veil: 3, phone: 4, screen: 5, face: 6, club: 7 } as const;
type ColorSets = Partial<Record<number, Partial<Record<Slot, number>>>>;

interface Kit {
  key: string;
  geo: THREE.BufferGeometry;
  /** 단계별 인덱스 구간 [시작, 개수] */
  body: [number, number][];
  line: [number, number][];
  pal: { set: number; slot: Slot }[];
  refs: number;
  /** 줄 선 사람 모양은 계속 두고 돌려 쓴다. 플레이어 모양만 안 쓰면 치운다 */
  keep: boolean;
  /** GPU에 올렸는지(미리 올리기용) */
  up: boolean;
}
const kits = new Map<string, Kit>();
/** 안 쓰는 플레이어 모양을 몇 개까지 남길지 */
const KIT_SPARE = 2;

/** 키트 만들기. 단계 하나를 만들 때마다 쉬어 가서 여러 프레임에 나눌 수 있다 */
function* kitJob(key: string, defs: PartDef[], keep: boolean): Generator<void, Kit> {
  const pos: number[] = [];
  const nor: number[] = [];
  const skin: number[] = [];
  const idx: number[] = [];
  const pal: Kit["pal"] = [{ set: SET.main, slot: "fade" }];
  const body: [number, number][] = [];
  const line: [number, number][] = [];
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const put = (c: Chunk, d: PartDef) => {
    const slot = c.slot === "fade" ? (d.fade ?? "top") : c.slot;
    let color = 0;
    if (slot !== "line") {
      color = pal.findIndex((p, i) => i > 0 && p.set === d.set && p.slot === slot);
      if (color < 0) color = pal.push({ set: d.set, slot }) - 1;
    }
    const base = pos.length / 3;
    if (d.rel) nm.getNormalMatrix(d.rel);
    for (let i = 0; i < c.pos.length; i += 3) {
      let blend = 0;
      if (c.slot === "fade") {
        // 위(FADE_Y0)는 옷 색, 꼬리 끝(FADE_Y1)으로 갈수록 안개빛
        const t = Math.min(1, Math.max(0, (FADE_Y0 - c.pos[i + 1]) / (FADE_Y0 - FADE_Y1)));
        blend = Math.round(255 * t * t * (3 - 2 * t));
      }
      v.fromArray(c.pos, i);
      if (d.rel) v.applyMatrix4(d.rel);
      pos.push(v.x, v.y, v.z);
      v.fromArray(c.nor, i);
      if (d.rel) v.applyMatrix3(nm);
      v.normalize();
      nor.push(Math.round(v.x * 127), Math.round(v.y * 127), Math.round(v.z * 127), 0);
      skin.push(d.bone, color, blend, d.bone);
    }
    for (const i of c.idx) idx.push(base + i);
  };
  for (const lod of [0, 1, 2] as const) {
    const built = withLod(lod, () => defs.map((d) => d.make()));
    let at = idx.length;
    built.forEach((b, i) => b.forEach((c) => c.slot !== "line" && put(c, defs[i])));
    body.push([at, idx.length - at]);
    at = idx.length;
    built.forEach((b, i) => b.forEach((c) => c.slot === "line" && put(c, defs[i])));
    line.push([at, idx.length - at]);
    if (lod < 2) yield;
  }
  if (pal.length > PAL_MAX) throw new Error(`색판이 넘친다: ${key}`);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Int8BufferAttribute(nor, 4, true));
  geo.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(skin, 4));
  geo.setIndex(new THREE.Uint16BufferAttribute(idx, 1));
  // skinWeight는 두지 않는다: 없는 속성은 (0,0,0,1)로 읽혀, 뼈대 넷을 섞는 기본 셰이더(판정자 빛 외곽선)도 네 번째 뼈대 하나만 쓴다
  const kit: Kit = { key, geo, body, line, pal, refs: 0, keep, up: false };
  kits.set(key, kit);
  return kit;
}
function getKit(key: string, defs: () => PartDef[], keep: boolean): Kit {
  const k = kits.get(key);
  if (k) return k;
  const job = kitJob(key, defs(), keep);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

/** 부위 뼈대의 행렬을 그대로 쓰는 뼈대(부위 모델이 뼈대 좌표로 되어 있어 바인드 역행렬이 필요 없다). 뒤쪽에 색판을 담는다 */
const IDENTITY = new THREE.Matrix4();
class RigSkeleton extends THREE.Skeleton {
  constructor(bones: THREE.Object3D[], kit: Kit, sets: ColorSets) {
    super(bones as THREE.Bone[], bones.map(() => IDENTITY));
    const data = new Float32Array(BONE_TEX * BONE_TEX * 4);
    kit.pal.forEach((p, i) => {
      const hex = sets[p.set]?.[p.slot] ?? (i === 0 ? 0x8fa8e0 : 0xff00ff);
      tmpColor.setHex(hex).toArray(data, (PAL_AT + i) * 4);
      data[(PAL_AT + i) * 4 + 3] = p.set === SET.screen || p.set === SET.face ? 0 : hex >= SELF_LIT ? 0.45 : 1;
    });
    this.boneMatrices = data;
    this.boneTexture = new THREE.DataTexture(data, BONE_TEX, BONE_TEX, THREE.RGBAFormat, THREE.FloatType);
    this.boneTexture.needsUpdate = true;
  }
  override update() {
    const data = this.boneMatrices as Float32Array;
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      // 숨긴 부위(안 쓰는 표정·휴대폰)는 한 점으로 접는다
      if (b.visible) b.matrixWorld.toArray(data, i * 16);
      else data.fill(0, i * 16, i * 16 + 16);
    }
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}
const tmpColor = new THREE.Color();

const SKIN_SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0.62, 0), 0.95);
/** 뼈대와 키트로 몸·외곽선 메시를 만든다. 그리기 직전에 지금 단계의 인덱스 구간만 고른다 */
function skinify(root: THREE.Group, bones: THREE.Object3D[], kit: Kit, sets: ColorSets, outline: THREE.Material, lodOf: () => Lod) {
  const skeleton = new RigSkeleton(bones, kit, sets);
  const mk = (mat: THREE.Material, ranges: [number, number][]) => {
    const m = new THREE.SkinnedMesh(kit.geo, mat);
    m.boundingSphere = SKIN_SPHERE;
    m.bind(skeleton, IDENTITY);
    m.onBeforeRender = (_r, _s, _c, geo) => {
      const r = ranges[lodOf()];
      geo.setDrawRange(r[0], r[1]);
    };
    root.add(m);
    return m;
  };
  const body = mk(BODY_MAT, kit.body);
  // 해 그림자를 드리운다. 그림자 지도에는 늘 가장 가벼운 단계로 그린다
  body.castShadow = true;
  body.customDepthMaterial = DEPTH_MAT;
  body.onBeforeShadow = (_r, _s, _c, _sc, geo) => {
    geo.setDrawRange(kit.body[2][0], kit.body[2][1]);
  };
  kit.refs++;
  return { body, line: mk(outline, kit.line) };
}

/** 인물 하나를 치운다(장면에서 뺄 때). 모양은 다음 사람이 이어 쓴다 */
export function disposeRig(rig: CharacterRig) {
  const kit = kits.get(rig.kit);
  const sk = rig.skinned.body.skeleton;
  if (!sk.boneTexture) return; // 이미 치웠다
  sk.dispose();
  // 별빛 재질은 인물마다 복제했다(그림은 같이 쓴다)
  for (const sp of rig.sparkles ?? []) sp.material.dispose();
  rig.wings?.dispose();
  if (!kit) return;
  kit.refs--;
  const idle = [...kits.values()].filter((k) => !k.keep && k.refs <= 0);
  for (const k of idle.slice(0, Math.max(0, idle.length - KIT_SPARE))) {
    k.geo.dispose();
    kits.delete(k.key);
  }
}

/** 거리 단계를 바꾼다. 같은 버퍼에서 그리는 구간만 바뀐다. 먼 사람은 외곽선과 그림자가 없다 */
export function setLod(rig: CharacterRig, lod: Lod) {
  if (rig.lod === lod) return;
  rig.lod = lod;
  rig.skinned.line.visible = lod < 2;
  rig.skinned.body.castShadow = lod < 2;
}

/** 모든 사람의 발밑 둥근 그림자를 한 번에 그리는 묶음 */
export function makeBlobs(max: number): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(G.shadow, SHADOW_MAT, max);
  m.count = 0;
  m.frustumCulled = false;
  m.renderOrder = -1; // 틈 표시·이펙트보다 먼저(바닥에 붙은 그림자)
  return m;
}

function bangs(p: Parts, n: number) {
  // 이마를 넓게 덮는다: 가운데 조각들을 옆으로 벌리고, 관자놀이 쪽까지 한 조각씩 더 내려 옆머리와 이어지게 한다
  const yaws = n === 3 ? [-0.6, 0, 0.6] : n === 2 ? [-0.36, 0.36] : [-0.7, -0.24, 0.24, 0.7];
  for (const yw of yaws) {
    const { pos, rotY } = onHead(yw, 0.135, 0.33);
    p.add("hair", G.ball, pos, [0.25, rotY, 0], [0.125, 0.085, 0.06]);
  }
  for (const s of [-1, 1]) {
    const { pos, rotY } = onHead(s * 1.02, 0.07, 0.33);
    p.add("hair", G.ball, pos, [0.2, rotY, s * 0.35], [0.1, 0.12, 0.06]);
  }
}

/**
 * 머리카락 윤기: 뒤통수 위쪽을 따라 가운데가 굵고 양끝이 가늘어지는 하이라이트 조각들.
 * 뒤에서 내려다보는 카메라에 머리가 동그랗게 반짝여 보인다
 */
function shine(p: Parts, r: number, y: number) {
  // 하나로 이어진 굵고 부드러운 아치(⌒). 위·뒤에서 내려다보면 같은 높이 띠는 ⌣로 보이므로 양끝을 크게 내린다
  p.add("shine", shineArc(r, y), [0, 0, 0], [0, 0, 0], 1);
}

const shineCache = new Map<string, THREE.BufferGeometry>();
/** 뒤통수 표면을 따라가는 납작한 띠. 가운데가 넓고 양끝이 가늘어진다 */
function shineArc(r: number, y: number): THREE.BufferGeometry {
  const key = `${curLod}:${r}:${y}`;
  let g = shineCache.get(key);
  if (g) return g;
  const N = [14, 8, 4][curLod];
  const span = 0.5;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * 2 - 1; // -1..1
    const yaw = Math.PI + t * span;
    const a = Math.abs(t);
    const yc = y - a * a * 0.07;
    const half = 0.02 * Math.cos(a * Math.PI * 0.5) + 0.003; // 띠 반폭(높이 방향)
    for (const dy of [half, -half]) {
      const yy = yc + dy;
      const h = Math.sqrt(Math.max(0, r * r - yy * yy)) + 0.004;
      pos.push(Math.sin(yaw) * h, yy, -Math.cos(yaw) * h); // yaw=π → 뒤통수(+z, 얼굴은 -z)
      uv.push(i / N, dy > 0 ? 1 : 0);
    }
    if (i < N) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  shineCache.set(key, g);
  return g;
}

/** 입은 의상. guest는 줄에 선 특별한 손님(플레이어와 같은 옷에 손님만의 수염 등이 붙는다) */
interface Wear {
  id: CostumeId;
  guest: boolean;
  key: string;
}

/** 영혼 머리띠·삼각건을 두를 수 있는 머리 모양(모자·후드·헬멧은 빼고) */
const SOUL_BAND = new Set(["bob", "long", "short", "bun", "twin", "pony", "side", "buzz", "muscle", "thug"]);

/** 의상 부품(costumes.ts)에 넘기는 도구 */
const dress = (p: Parts): Dress => ({ p, G, lod: curLod, headR: HEAD_R, hairBack, bangs, onHead });

/** 머리 파츠(모양 키별 캐시). soul이면 흰 머리띠와 이마 삼각건을 두른다. 의상을 입으면 의상 모자가 대신한다 */
function headParts(style: string, soul = false, wear?: Wear): Built {
  const band = soul && SOUL_BAND.has(style) && !wear;
  return cached(`head:${style}${band ? ":soul" : ""}${wear?.key ?? ""}`, (p) => {
    p.inHead = true;
    if (band) {
      p.add("white", G.headband, [0, 0.135, 0.005], [Math.PI / 2 + 0.1, 0, 0], [1.06, 1.06, 1.25], 1.1);
      const f = onHead(0, 0.165, 0.4);
      p.add("white", G.soulCloth, f.pos, [0.42, f.rotY, 0], 1, 1.14);
      // 뒤통수 매듭 + 짧게 늘어진 끈 두 가닥(뒤에서 보는 카메라에 보인다)
      p.add("white", G.ball, [0, 0.1, 0.372], [0, 0, 0], [0.05, 0.04, 0.035], 1.15);
      if (curLod < 2) for (const sd of [-1, 1]) p.add("white", G.brow, [sd * 0.035, 0.04, 0.385], [0.25, 0, sd * 0.35], [1.9, 1.5, 1.2], 1.15);
    }
    // 화성 우주요원은 불투명한 헬멧이 머리를 통째로 덮으므로 머리 공·윤기·볼터치를 만들지 않는다
    const sealed = style === "trooper";
    if (!sealed) p.add("skin", G.head, [0, 0, 0], [0, 0, 0], 1, 1.085);
    if (!wear && !sealed && style !== "cap" && style !== "beanie" && style !== "cat" && style !== "panda" && style !== "wizard" && style !== "boss" && style !== "perfect" && style !== "king" && style !== "commando") shine(p, 0.362, 0.23);
    // 볼터치(얼굴을 다 덮는 헬멧은 뺀다. 낮은 단계에서 헬멧 면을 뚫고 나온다)
    if (!sealed && style !== "perfect") for (const s of [-1, 1]) {
      const b = onHead(s * 0.68, -0.1, HEAD_R + 0.002);
      p.add("blush", G.ball, b.pos, [0, b.rotY, 0], [0.058, 0.034, 0.01]);
    }
    if (wear) {
      costumeHead(dress(p), style, wear.id, wear.guest);
      return;
    }
    switch (style) {
      case "bob":
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.74), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        for (const s of [-1, 1]) p.add("hair", G.ball, [s * 0.3, -0.12, 0.1], [0, 0, s * 0.15], [0.1, 0.17, 0.15], 1.12);
        break;
      case "long":
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.8), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 2);
        p.add("hair", G.ball, [0, -0.32, 0.17], [0.15, 0, 0], [0.26, 0.3, 0.12], 1.08);
        for (const s of [-1, 1]) p.add("hair", G.ball, [s * 0.28, -0.2, 0.09], [0, 0, s * 0.1], [0.08, 0.2, 0.12], 1.12);
        break;
      case "phoenix":
      case "short":
        // 피닉스의 주인: 기본 머리에 얇은 금테(뒤로 갈수록 살짝 내려온다)
        if (style === "phoenix") p.add("acc", G.headband, [0, 0.21, 0.004], [Math.PI / 2 + 0.08, 0, 0], [0.835, 0.835, 0.55], 1.02);
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.6), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 4);
        for (const s of [-1, 1]) {
          const t = onHead(s * 1.4, -0.02, 0.33);
          p.add("hair", G.ball, t.pos, [0, t.rotY, s * 0.2], [0.07, 0.13, 0.06]);
        }
        p.add("hair", G.ahoge, [0.02, 0.4, 0.03], [0, Math.PI / 2, 0.6], 1);
        break;
      case "cap":
        p.add("hair", hairBack(Math.PI * 0.62), [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("acc", G.capDome, [0, 0, 0], [0, 0, 0], 1, 1.05);
        p.add("acc", G.capBrim, [0, 0.07, -0.22], [0.18, Math.PI / 2, 0], [1, 1, 1.15], 0.8);
        p.add("acc", G.ball, [0, 0.372, 0], [0, 0, 0], 0.035);
        break;
      case "bun":
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.66), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        p.add("hair", G.ball, [0, 0.34, 0.14], [0, 0, 0], 0.135, 1.1);
        p.add("acc", G.tie, [0, 0.27, 0.11], [Math.PI / 2 - 0.5, 0, 0], 1);
        break;
      case "twin":
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.68), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        for (const s of [-1, 1]) {
          p.add("hair", G.ball, [s * 0.37, -0.06, 0.19], [0, 0, s * 0.45], [0.1, 0.19, 0.1], 1.12);
          p.add("acc", G.tie, [s * 0.3, 0.08, 0.17], [0, Math.PI / 2, s * 0.5], 0.8);
        }
        break;
      case "pony":
        // 포니테일: 뒤통수 높이 묶어 아래로 늘어진 꼬리(뒤에서 보는 카메라에 잘 보인다)
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.64), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        p.add("acc", G.tie, [0, 0.17, 0.335], [0.35, 0, 0], 0.85);
        p.add("hair", G.ball, [0, 0.02, 0.425], [0.4, 0, 0], [0.105, 0.19, 0.1], 1);
        p.add("hair", G.ball, [0, -0.17, 0.45], [0.15, 0, 0], [0.075, 0.13, 0.075], 1);
        break;
      case "side": {
        // 옆가르마: 한쪽으로 크게 쓸어넘긴 앞머리 + 짧은 옆머리
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.7), [0, 0, 0], [0, 0, 0], 1, 1);
        const a = onHead(-0.3, 0.15, 0.33);
        p.add("hair", G.ball, a.pos, [0.25, a.rotY, -0.38], [0.24, 0.1, 0.07]);
        const b = onHead(0.62, 0.17, 0.33);
        p.add("hair", G.ball, b.pos, [0.25, b.rotY, 0.2], [0.13, 0.08, 0.06]);
        for (const sd of [-1, 1]) {
          const t = onHead(sd * 1.15, 0.02, 0.33);
          p.add("hair", G.ball, t.pos, [0, t.rotY, sd * 0.25], [0.09, 0.15, 0.07]);
        }
        break;
      }
      case "beanie":
        // 비니: 접어 올린 단 + 꼭대기 방울. 앞머리가 살짝 삐져나온다
        p.add("hair", hairBack(Math.PI * 0.62), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 2);
        p.add("acc", G.capDome, [0, 0.005, 0], [0, 0, 0], [1, 1.1, 1], 1);
        p.add("acc", G.headband, [0, 0.095, 0], [Math.PI / 2 + 0.04, 0, 0], [1.07, 1.07, 1.9], 1);
        p.add("white", G.ball, [0, 0.44, 0.01], [0, 0, 0], 0.075, 1);
        break;
      case "buzz":
        // 짧은 스포츠머리: 앞머리 없이 둥근 머리선 + 짧은 구레나룻
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.56), [0, 0, 0], [0, 0, 0], 1, 1);
        {
          const f = onHead(0, 0.2, 0.335);
          p.add("hair", G.ball, f.pos, [0.5, f.rotY, 0], [0.2, 0.06, 0.05]);
          for (const sd of [-1, 1]) {
            const t = onHead(sd * 1.25, 0.03, 0.33);
            p.add("hair", G.ball, t.pos, [0, t.rotY, 0], [0.05, 0.1, 0.05]);
          }
        }
        break;
      case "cat":
      case "panda": {
        // 동물 후드: 머리카락 대신 후드가 정수리와 뒤통수를 감싸고, 얼굴은 동그랗게 드러난다
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1.03, 1);
        p.add("hair", hairBack(Math.PI * 0.76), [0, 0, 0], [0, 0, 0], 1.04, 1);
        if (style === "cat") {
          // 뒤통수 호랑무늬 세 줄
          for (const [y, sc] of [[0.2, 0.86], [0.08, 0.99], [-0.05, 1.0]] as const) {
            const rr = Math.sqrt(Math.max(0, 0.375 * 0.375 - y * y)) / 0.362;
            p.add("acc", G.stripe, [0, y, 0], [Math.PI / 2, 0, Math.PI / 2 - 0.375], [rr * sc + 0.03, rr * sc + 0.03, 1]);
          }
          for (const s of [-1, 1]) {
            p.add("hair", G.cone, [s * 0.2, 0.33, 0.02], [0, 0, -s * 0.35], [1, 1, 0.75], 1.12);
            p.add("blush", G.cone, [s * 0.2, 0.325, -0.035], [0, 0, -s * 0.35], [0.55, 0.6, 0.2]);
          }
          // 수염
          for (const s of [-1, 1])
            for (const dy of [-0.075, -0.115]) {
              const w = onHead(s * 0.5, dy, HEAD_R + 0.004);
              p.add("dark", G.brow, w.pos, [0, w.rotY, Math.PI / 2 + s * (dy + 0.095) * 3], [0.7, 1.1, 0.5]);
            }
        } else {
          for (const s of [-1, 1]) p.add("acc", G.ball, [s * 0.24, 0.29, 0.02], [0, 0, 0], [0.11, 0.11, 0.07], 1.12);
          // 눈 주위 검은 무늬
          for (const s of [-1, 1]) {
            const e = onHead(s * 0.34, -0.015, HEAD_R + 0.001);
            p.add("acc", G.ball, e.pos, [0, e.rotY, -s * 0.5], [0.085, 0.1, 0.012]);
          }
        }
        break;
      }
      case "thug": {
        // 올백 머리 + 앞으로 솟은 앞머리 + 검은 선글라스
        p.add("hair", G.hairTop, [0, 0.005, 0], [0, 0, 0], 1.02, 1);
        p.add("hair", hairBack(Math.PI * 0.6), [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", G.ball, [0, 0.3, -0.16], [-0.5, 0, 0], [0.26, 0.11, 0.14], 1.1);
        p.add("hair", G.ball, [0, 0.36, -0.04], [-0.2, 0, 0], [0.22, 0.09, 0.18], 1.1);
        for (const sd of [-1, 1]) {
          const l = onHead(sd * EYE_YAW_H, -0.005, HEAD_R + 0.03);
          p.add("dark", G.lens, l.pos, [0, l.rotY, 0], 1, 1.18);
        }
        const br = onHead(0, 0.012, HEAD_R + 0.03);
        p.add("dark", G.zip, br.pos, [0, 0, Math.PI / 2], [1, 0.32, 1]);
        for (const sd of [-1, 1]) p.add("dark", G.zip, [sd * 0.3, 0.0, -0.14], [0, sd * 0.9, Math.PI / 2], [0.9, 0.55, 1]);
        break;
      }
      case "boss": {
        // 건달두목: 한쪽으로 비스듬히 눌러쓴 흰 중절모(검은 띠) + 짙고 굵은 눈썹. 모자 밑 옆·뒷머리만 보인다
        p.add("hair", hairBack(Math.PI * 0.6), [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", G.hairTop, [0, -0.01, 0], [0, 0, 0], 1.01, 1);
        const hatPos: V3 = [0.035, 0.235, 0.0];
        const hatRot: V3 = [0.06, 0.12, -0.24];
        p.add("top", G.fedoraBrim, hatPos, hatRot, 1, 1.08);
        p.add("top", G.fedoraCrown, hatPos, hatRot, 1, 1.06);
        p.add("dark", G.fedoraBand, hatPos, hatRot, [1.04, 1, 1.04]);
        for (const sd of [-1, 1]) {
          const b = onHead(sd * 0.3, 0.075, HEAD_R + 0.008);
          p.add("dark", G.brow, b.pos, [0, b.rotY, Math.PI / 2 - sd * 0.28], [1.6, 1.25, 1.2]);
        }
        break;
      }
      case "perfect": {
        // 퍼펙트맨: 전대물 히어로 헬멧(빨간 헬멧 + 검은 고글 + 금색 볏 + 이마 별 + 귀 장식)
        p.add("top", G.smoothBall, [0, 0.012, 0], [0, 0, 0], [0.366, 0.362, 0.366], 1.035);
        p.add("dark", G.visor, [0, 0, 0], [0, 0, 0], 1, 1.03);
        const hl = onHead(-0.32, 0.035, 0.378);
        p.add("white", G.ball, hl.pos, [0, hl.rotY, 0.15], [0.07, 0.011, 0.006]);
        p.add("acc", G.zip, [0, 0.372, 0.01], [Math.PI / 2, 0, 0], [1.3, 0.85, 2.4], 1.15);
        const st = onHead(0, 0.15, 0.37);
        p.add("acc", G.ball, st.pos, [0, st.rotY, 0], [0.055, 0.055, 0.02], 1.15);
        for (const sd of [-1, 1]) p.add("acc2", G.ball, [sd * 0.365, 0.0, 0.02], [0, 0, 0], [0.03, 0.085, 0.085], 1.1);
        break;
      }
      case "commando": {
        // 특전 사: 검은 복면(머리 전체) + 모래색 전투 헬멧(테두리 + 옆 귀덮개 + 앞 장비 받침) + 헬멧 위로 올린 고글 + 눈을 가린 검은 보안경
        p.add("acc", G.capDome, [0, 0.03, 0.005], [0, 0, 0], [1.06, 1.0, 1.06], 1.05);
        p.add("acc", G.headband, [0, 0.07, 0.005], [Math.PI / 2, 0, 0], [1.11, 1.11, 1.0], 1.06);
        for (const sd of [-1, 1]) p.add("vest", G.smoothBall, [sd * 0.37, -0.02, 0.03], [0, 0, 0], [0.05, 0.11, 0.12], 1.1);
        // 헬멧 위 고글: 모래색 끈 + 렌즈 두 알(검은 테)
        p.add("vest", G.headband, [0, 0.185, 0.0], [Math.PI / 2 - 0.12, 0, 0], [1.045, 1.045, 0.9]);
        for (const sd of [-1, 1]) {
          const g = onHead(sd * 0.3, 0.255, 0.405);
          p.add("acc2", G.smoothBall, g.pos, [-0.5, g.rotY, 0], [0.07, 0.05, 0.025], 1.12);
          p.add("white", G.smoothBall, g.pos, [-0.5, g.rotY, 0], [0.085, 0.064, 0.02]);
        }
        // 앞 장비 받침
        p.add("dark", G.lens, [0, 0.36, -0.2], [-0.7, 0, 0], [0.5, 0.75, 1.3], 1.1);
        // 눈을 가린 검은 보안경(한 장짜리) + 가는 반사광
        p.add("white", G.visorRim, [0, 0, 0], [0, 0, 0], [1.01, 1.01, 1.01], 1.025);
        p.add("acc2", G.visor, [0, 0, 0], [0, 0, 0], [1.02, 1.02, 1.02], 1.03);
        const hl = onHead(-0.32, 0.03, 0.385);
        p.add("white", G.ball, hl.pos, [0, hl.rotY, 0.15], [0.06, 0.009, 0.005]);
        break;
      }
      case "wizard": {
        // 앞머리 + 넓은 챙 모자 + 금색 띠 + 별. 모자 밑으로 정수리 머리를 깔아 앞머리와 챙 사이가 비지 않게 한다
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.66), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        p.add("acc2", G.hatBrim, [0, 0.235, 0.01], [0.06, 0, 0], 1, 1.06);
        p.add("acc2", G.hatCone, [0.02, 0.56, 0.05], [-0.18, 0, -0.18], 1, 1.06);
        p.add("acc", G.hatBand, [0, 0.29, 0.015], [Math.PI / 2 + 0.06, 0, 0], [0.98, 0.98, 1.4]);
        for (const [x, y, z, r] of [[-0.12, 0.5, -0.2, 0.045], [0.1, 0.66, -0.12, 0.032], [0.18, 0.42, -0.24, 0.028]] as const)
          p.add("acc", G.ball, [x, y, z], [0, 0, 0], r, 1.2);
        break;
      }
      case "dokkaebi": {
        // 뒤에서도 도깨비로 읽히게: 정수리에만 짧은 곱슬머리를 얹어 붉은 뒤통수가 보이고, 큰 뿔 두 개가 위로 솟는다
        for (const [yw, y, r] of [[0, 0.33, 0.1], [-0.8, 0.29, 0.085], [0.8, 0.29, 0.085], [2.3, 0.3, 0.09], [-2.3, 0.3, 0.09], [3.14, 0.31, 0.09]] as const) {
          const t = onHead(yw, y, 0.33);
          p.add("hair", G.ball, t.pos, [0, t.rotY, 0], [r, r * 0.8, r], 1.12);
        }
        for (const sd of [-1, 1]) {
          p.add("acc", G.cone, [sd * 0.17, 0.41, 0.02], [0, 0, -sd * 0.42], [0.62, 1.55, 0.62], 1.14);
          const b = onHead(sd * 0.34, 0.1, HEAD_R + 0.004);
          p.add("hair", G.brow, b.pos, [0, b.rotY, Math.PI / 2 + sd * 0.35], [1.8, 1.25, 1], 1.1);
          const f = onHead(sd * 0.2, -0.19, HEAD_R - 0.01);
          p.add("white", G.cone, f.pos, [0, f.rotY, 0], [0.16, 0.3, 0.16], 1.2);
        }
        // 뒤통수 가운데 곱슬 한 줌(빈 머리가 민둥해 보이지 않게)
        p.add("hair", G.ball, [0, 0.12, 0.33], [0, 0, 0], [0.09, 0.08, 0.06], 1.12);
        break;
      }
      case "king": {
        // 황금왕: 빨간 벨벳 위 금관(두꺼운 띠 + 위아래 진주 줄 + 다섯 끝 진주 + 앞 빨간 보석·옆 파랑/초록 보석) + 짧은 앞머리 + 망토 깃 위에서 끝나는 뒷머리
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        // 뒷머리는 망토 깃 위에서 끝낸다(망토를 가리지 않게). 양옆으로 튀어나온 머리 없이 둥글게
        p.add("hair", hairBack(Math.PI * 0.68), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 3);
        p.add("acc2", G.smoothBall, [0, 0.33, 0], [0, 0, 0], [0.24, 0.16, 0.24], 1.04);
        p.add("acc", G.crownBand, [0, 0, 0], [0, 0, 0], 1, 1.06);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + Math.PI; // 첫 끝이 얼굴 쪽(-z)
          const x = Math.sin(a) * 0.245;
          const z = Math.cos(a) * 0.245;
          p.add("acc", G.cone, [x, 0.45, z], [0, 0, 0], [0.62, 0.72, 0.62], 1.1);
          p.add("white", G.ball, [x * 1.02, 0.53, z * 1.02], [0, 0, 0], 0.032, 1.15);
          // 끝 사이 띠 위 보석: 앞은 크게 빨강, 나머지는 파랑·초록 번갈아
          const b = a + Math.PI / 5;
          const gx = Math.sin(a) * 0.272;
          const gz = Math.cos(a) * 0.272;
          p.add(i === 0 ? "acc2" : i % 2 ? "gem" : "gem2", G.ball, [gx, 0.33, gz], [0, a, 0], i === 0 ? [0.042, 0.042, 0.02] : [0.03, 0.03, 0.016], 1.15);
          // 띠 위·아래 진주 줄
          for (const t of [0, 0.5]) {
            const c = b + t * ((Math.PI * 2) / 5) - Math.PI / 5;
            p.add("white", G.ball, [Math.sin(c + 0.31) * 0.268, 0.385, Math.cos(c + 0.31) * 0.268], [0, 0, 0], 0.016);
            p.add("white", G.ball, [Math.sin(c + 0.31) * 0.27, 0.272, Math.cos(c + 0.31) * 0.27], [0, 0, 0], 0.014);
          }
        }
        // 정수리 금 구슬 + 작은 십자 장식
        p.add("acc", G.ball, [0, 0.49, 0], [0, 0, 0], 0.04, 1.12);
        p.add("acc", G.zip, [0, 0.55, 0], [0, 0, 0], [0.7, 0.28, 0.9], 1.12);
        p.add("acc", G.zip, [0, 0.565, 0], [0, 0, Math.PI / 2], [0.7, 0.18, 0.9], 1.12);
        break;
      }
      case "agent": {
        // 검은 정장 요원: 짧게 정돈한 옆가르마 머리 + 늘 쓰는 검은 선글라스(다리가 귀까지) + 오른쪽 귀 이어폰과 꼬인 줄
        p.add("hair", G.hairTop, [0, 0.004, 0], [0, 0, 0], 1.01, 1);
        p.add("hair", hairBack(Math.PI * 0.58), [0, 0, 0], [0, 0, 0], 1, 1);
        {
          // 이마 위로 단정하게 넘긴 앞머리(가르마 쪽이 조금 높다)
          const f = onHead(0.12, 0.2, 0.335);
          p.add("hair", G.ball, f.pos, [0.45, f.rotY, -0.12], [0.22, 0.07, 0.06]);
          const g = onHead(-0.42, 0.22, 0.33);
          p.add("hair", G.ball, g.pos, [0.4, g.rotY, 0.2], [0.11, 0.06, 0.05]);
          for (const sd of [-1, 1]) {
            const t = onHead(sd * 1.25, 0.02, 0.33);
            p.add("hair", G.ball, t.pos, [0, t.rotY, 0], [0.05, 0.11, 0.05]);
          }
        }
        // 선글라스: 두 알 + 가운데 다리 + 귀로 가는 다리
        for (const sd of [-1, 1]) {
          const l = onHead(sd * EYE_YAW_H, -0.008, HEAD_R + 0.03);
          p.add("dark", G.agentLens, l.pos, [0, l.rotY, 0], 1, 1.15);
          // 알 위 비스듬한 반사광
          const hl = onHead(sd * EYE_YAW_H - 0.05, 0.012, HEAD_R + 0.046);
          p.add("acc2", G.ball, hl.pos, [0, hl.rotY, 0.5], [0.032, 0.008, 0.004]);
        }
        {
          const br = onHead(0, 0.016, HEAD_R + 0.03);
          p.add("dark", G.zip, br.pos, [0, 0, Math.PI / 2], [1, 0.3, 1]);
          for (const sd of [-1, 1]) p.add("dark", G.zip, [sd * 0.318, 0.012, -0.12], [0, sd * 1.0, Math.PI / 2], [0.8, 0.62, 0.9]);
        }
        // 이어폰(오른쪽 귀) + 꼬인 줄
        p.add("acc", G.ball, [0.338, -0.04, 0.03], [0, 0, 0], [0.03, 0.036, 0.03], 1.1);
        p.add("acc", G.agentWire, [0, 0, 0], [0, 0, 0], 1);
        break;
      }
      case "trooper": {
        // 화성 우주요원: 크고 둥근 흰 헬멧 + 얼굴을 덮는 넓은 금빛 바이저 + 정수리 주황 줄 + 양옆 통신 귀마개 + 오른쪽 안테나(끝에 빨간 등)
        p.add("top", G.smoothBall, [0, 0.03, 0.01], [0, 0, 0], [0.4, 0.39, 0.4], 1.035);
        p.add("dark", G.visorRim, [0, 0.0, 0], [0, 0, 0], [1.1, 1.5, 1.1], 1.02);
        p.add("acc2", G.visor, [0, 0.0, 0], [0, 0, 0], [1.12, 1.6, 1.12], 1);
        for (const [yw, y, w, hh] of [[-0.42, 0.075, 0.085, 0.016], [-0.55, 0.03, 0.035, 0.011]] as const) {
          const hl = onHead(yw, y, 0.42);
          p.add("white", G.ball, hl.pos, [0, hl.rotY, 0.2], [w, hh, 0.006]);
        }
        // 정수리에서 뒤통수까지 이어지는 주황 줄(뒤에서도 우주요원으로 읽힌다)
        for (const a of [-0.55, -0.1, 0.35, 0.8, 1.25]) p.add("acc", G.ball, [0, 0.03 + Math.cos(a) * 0.385, 0.01 + Math.sin(a) * 0.395], [a, 0, 0], [0.06, 0.02, 0.11]);
        for (const sd of [-1, 1]) {
          p.add("vest", G.ball, [sd * 0.4, 0.0, 0.02], [0, 0, 0], [0.05, 0.12, 0.12], 1.1);
          p.add("acc", G.ball, [sd * 0.435, 0.0, 0.02], [0, 0, 0], [0.025, 0.06, 0.06]);
        }
        p.add("vest", G.zip, [0.415, 0.26, 0.04], [0, 0, -0.12], [0.6, 1.3, 1], 1.1);
        p.add("gem", G.ball, [0.435, 0.42, 0.04], [0, 0, 0], 0.042, 1.12);
        break;
      }
      case "muscle":
        p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], 1, 1);
        p.add("hair", hairBack(Math.PI * 0.55), [0, 0, 0], [0, 0, 0], 1, 1);
        bangs(p, 4);
        p.add("acc", G.headband, [0, 0.12, 0], [Math.PI / 2 + 0.05, 0, 0], [1, 1, 1.2]);
        // 머리띠 매듭(오른쪽 뒤)과 옆으로 휘날리는 리본 두 가닥
        p.add("acc", G.ball, [0.24, 0.13, 0.27], [0, 0, 0], [0.05, 0.05, 0.04], 1.15);
        p.add("acc", G.brow, [0.33, 0.08, 0.31], [0.3, 0, 1.0], [2.0, 2.0, 1.0], 1.15);
        p.add("acc", G.brow, [0.31, 0.01, 0.29], [0.3, 0, 0.55], [2.0, 2.2, 1.0], 1.15);
        break;
    }
  });
}

/** 몸통 파츠 */
function bodyParts(top: number, bottom: number, extra: string): Built {
  return cached(`body:${top}:${bottom}:${extra}`, (p) => {
    const muscle = extra === "muscle";
    const dkb = extra === "dokkaebi";
    const agent = extra === "agent";
    const tw = muscle ? 1.28 : dkb ? 1.16 : extra === "panda" ? 1.08 : 1;
    const onesie = extra === "panda" || extra === "cat";
    if (extra !== "wizard" && extra !== "boss" && !agent && !onesie) p.add("top", G.torso, [0, 0.15, 0], [0, 0, 0], [tw, 1, 1], 1.075);
    if (onesie) p.add("top", G.onesie, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1], 1.075);
    else if (extra === "wizard" || extra === "boss" || agent) {
      // 로브·재킷이 몸통과 엉덩이를 한 덩어리로 덮는다
    } else if (top === 3) p.add("top", G.skirt, [0, 0.12, 0], [0, 0, 0], [1.05, 1, 1.05], 1.05);
    else if (bottom === 1) p.add("bottom", G.skirt, [0, 0.13, 0], [0, 0, 0], 1, 1.05);
    else p.add("bottom", G.pants, [0, 0.05, 0], [0, 0, 0], [tw * (bottom === 3 ? 1.06 : 1), 1, bottom === 3 ? 1.06 : 1], 1.06);
    switch (top) {
      case 1: // 후드티: 등 뒤 후드 + 끈
        p.add("top", G.hood, [0, 0.54, 0.12], [1.15, 0, 0], [1, 1, 1.1], 1.08);
        for (const s of [-1, 1]) p.add("white", G.brow, [s * 0.05, 0.47, -0.2], [0.2, 0, 0], [0.9, 1.1, 0.9]);
        break;
      case 2: // 재킷: 지퍼 + 칼라
        p.add("dark", G.zip, [0, 0.36, -0.226], [0.08, 0, 0]);
        for (const s of [-1, 1]) p.add("acc2", G.ball, [s * 0.08, 0.55, -0.12], [0, 0, s * 0.6], [0.09, 0.045, 0.06]);
        break;
      case 4: // 니트: 줄무늬
        p.add("acc2", G.band, [0, 0.27, 0], [Math.PI / 2, 0, 0], [1.005, 1.005, 1]);
        p.add("acc2", G.band, [0, 0.4, 0], [Math.PI / 2, 0, 0], [0.955, 0.955, 1]);
        break;
      case 5: // 코트: 길게 + 단추
        p.add("top", G.coatHem, [0, 0.1, 0], [0, 0, 0], 1, 1.05);
        for (const y of [0.42, 0.32, 0.22]) p.add("dark", G.ball, [0, y, -0.228], [0, 0, 0], 0.022);
        break;
      case 6: // 셔츠 + 넥타이
        for (const sd of [-1, 1]) p.add("white", G.ball, [sd * 0.065, 0.53, -0.14], [0, 0, sd * 0.7], [0.085, 0.04, 0.06], 1);
        p.add("acc", G.ball, [0, 0.49, -0.19], [0, 0, 0], [0.03, 0.027, 0.025], 1);
        p.add("acc", G.necktie, [0, 0.475, -0.214], [0.16, 0, 0], [0.85, 0.85, 1], 1);
        break;
      case 7: // 멜빵바지: 가슴판 + 어깨끈(앞뒤) + 단추. 하의 색
        p.add("bottom", G.zip, [0, 0.35, -0.226], [0.08, 0, 0], [5.2, 0.62, 1], 1);
        for (const sd of [-1, 1]) {
          p.add("bottom", G.zip, [sd * 0.085, 0.47, -0.205], [0.32, 0, 0], [1.2, 0.62, 1]);
          p.add("bottom", G.zip, [sd * 0.085, 0.42, 0.212], [-0.18, 0, 0], [1.2, 0.95, 1]);
          p.add("acc2", G.ball, [sd * 0.075, 0.42, -0.236], [0, 0, 0], 0.017);
        }
        break;
      case 8: // 목도리: 목에 두르고 등 뒤로 한 자락 늘어진다
        p.add("acc2", G.band, [0, 0.555, 0], [Math.PI / 2 + 0.08, 0, 0], [0.66, 0.66, 2.3], 1);
        p.add("acc2", G.ball, [0.075, 0.43, 0.185], [-0.2, 0, -0.12], [0.055, 0.13, 0.03], 1);
        p.add("acc2", G.ball, [0.075, 0.3, 0.2], [-0.1, 0, -0.12], [0.05, 0.035, 0.028]);
        break;
      case 9: // 패딩 조끼: 누빔 줄 세 개 + 높은 깃
        if (curLod < 2) for (const [y, r] of [[0.27, 1.01], [0.37, 0.985], [0.47, 0.93]] as const) p.add("top", G.band, [0, y, 0], [Math.PI / 2, 0, 0], [r, r, 1.5]);
        p.add("acc2", G.band, [0, 0.55, 0], [Math.PI / 2, 0, 0], [0.62, 0.62, 2.0], 1);
        p.add("dark", G.zip, [0, 0.38, -0.235], [0.06, 0, 0], [0.6, 1.0, 1]);
        break;
      default:
        break;
    }
    if (muscle) {
      // 민소매 위로 드러난 어깨 + 배 근육선
      for (const s of [-1, 1]) p.add("skin", G.ball, [s * 0.22, 0.5, 0], [0, 0, 0], [0.1, 0.09, 0.1]);
      p.add("dark", G.brow, [0, 0.3, -0.29], [0, 0, Math.PI / 2], [0.8, 1.2, 0.6]);
    }
    if (extra === "thug") {
      // 흰 셔츠 깃 + 금목걸이
      for (const sd of [-1, 1]) p.add("white", G.ball, [sd * 0.08, 0.54, -0.13], [0, 0, sd * 0.6], [0.1, 0.05, 0.07]);
      p.add("acc", G.band, [0, 0.47, -0.02], [Math.PI / 2 + 0.42, 0, 0], [0.94, 0.94, 1.3]);
      p.add("acc", G.ball, [0, 0.36, -0.235], [0, 0, 0], [0.05, 0.06, 0.03], 1.15);
    }
    if (extra === "boss") {
      // 흰 정장: 엉덩이까지 내려오는 재킷 자락 + 흰 셔츠 깃 + 검은 넥타이(매듭 + 아래로 넓어지는 끝이 뾰족한 날) + 빨간 행커치프 + 검은 단추
      p.add("top", G.jacket, [0, -0.005, 0], [0, 0, 0], 1, 1.075);
      p.add("white", G.ball, [0, 0.47, -0.17], [0.35, 0, 0], [0.1, 0.09, 0.055]);
      for (const sd of [-1, 1]) p.add("white", G.ball, [sd * 0.055, 0.525, -0.145], [0, 0, sd * 0.75], [0.07, 0.032, 0.05], 1.12);
      p.add("dark", G.ball, [0, 0.488, -0.2], [0, 0, 0], [0.034, 0.03, 0.028], 1.12);
      p.add("dark", G.necktie, [0, 0.475, -0.224], [0.14, 0, 0], 1, 1.12);
      p.add("acc2", G.ball, [-0.12, 0.415, -0.2], [0, 0.3, 0.4], [0.035, 0.022, 0.016], 1.1);
      p.add("dark", G.ball, [0, 0.2, -0.232], [0, 0, 0], 0.019);
    }
    if (agent) {
      // 검은 정장: 엉덩이까지 오는 재킷(어깨를 조금 넓게) + 흰 셔츠 V + 흰 깃 + 가는 검은 넥타이 + 앞섶 단추 둘. 등 가운데 트임선
      p.add("top", G.jacket, [0, -0.005, 0], [0, 0, 0], [1.06, 1, 1.03], 1.075);
      p.add("white", G.ball, [0, 0.47, -0.172], [0.35, 0, 0], [0.095, 0.09, 0.055]);
      for (const sd of [-1, 1]) {
        p.add("white", G.ball, [sd * 0.055, 0.525, -0.145], [0, 0, sd * 0.75], [0.07, 0.032, 0.05], 1.12);
        // 재킷 옷깃(셔츠 V 양옆으로 비스듬히 접힌 띠)
        p.add("acc2", G.zip, [sd * 0.068, 0.45, -0.214], [0.14, 0, -sd * 0.5], [1.3, 0.62, 1], 1.1);
      }
      p.add("dark", G.ball, [0, 0.488, -0.2], [0, 0, 0], [0.028, 0.026, 0.026], 1.12);
      p.add("dark", G.necktie, [0, 0.475, -0.224], [0.14, 0, 0], [0.68, 1, 1], 1.12);
      for (const y of [0.25, 0.17]) p.add("acc2", G.ball, [0, y, -0.244], [0, 0, 0], 0.016);
      p.add("acc2", G.zip, [0, 0.2, 0.243], [-0.05, 0, 0], [0.45, 0.42, 0.6]);
    }
    if (extra === "trooper") {
      // 둥글둥글한 흰 우주 장갑: 목 고리 + 가슴 계기판(버튼 셋) + 어깨판 + 주황 허리띠 + 등에 멘 산소통 두 개
      p.add("vest", G.band, [0, 0.555, 0], [Math.PI / 2, 0, 0], [0.78, 0.78, 2.2], 1.06);
      p.add("vest", G.lens, [0, 0.4, -0.235], [0.08, 0, 0], [1.25, 1.5, 1.6], 1.08);
      for (const [x, slot] of [[-0.05, "gem"], [0, "acc"], [0.05, "gem2"]] as const) p.add(slot, G.ball, [x, 0.415, -0.265], [0, 0, 0], 0.017);
      p.add("dark", G.lens, [0, 0.365, -0.262], [0.08, 0, 0], [0.8, 0.28, 0.4]);
      for (const sd of [-1, 1]) p.add("top", G.ball, [sd * 0.225, 0.51, 0], [0, 0, sd * 0.4], [0.115, 0.075, 0.13], 1.08);
      p.add("acc", G.band, [0, 0.225, 0], [Math.PI / 2, 0, 0], [1.05, 1.05, 1.2], 1.06);
      p.add("vest", G.lens, [0, 0.39, 0.235], [-0.05, 0, 0], [2.0, 2.9, 1.6], 1.08);
      for (const sd of [-1, 1]) {
        p.add("top", G.ball, [sd * 0.085, 0.39, 0.3], [0, 0, 0], [0.078, 0.165, 0.078], 1.08);
        p.add("acc", G.ball, [sd * 0.085, 0.41, 0.302], [0, 0, 0], [0.08, 0.03, 0.08]);
        p.add("vest", G.ball, [sd * 0.085, 0.555, 0.3], [0, 0, 0], [0.03, 0.03, 0.03], 1.1);
      }
    }
    if (extra === "perfect") {
      // 전대물 슈트: 가슴의 흰 V 무늬 + 금색 엠블럼 + 흰 벨트(금 버클) + 등의 흰 줄
      for (const sd of [-1, 1]) p.add("acc2", G.zip, [sd * 0.06, 0.445, -0.222], [0.1, 0, -sd * 0.6], [1.5, 0.72, 1], 1.1);
      p.add("acc", G.ball, [0, 0.335, -0.226], [0, 0, 0], [0.048, 0.048, 0.022], 1.15);
      p.add("acc2", G.band, [0, 0.275, 0], [Math.PI / 2, 0, 0], [1.04, 1.04, 0.85]);
      p.add("acc", G.ball, [0, 0.275, -0.25], [0, 0, 0], [0.045, 0.034, 0.02], 1.12);
      p.add("acc2", G.zip, [0, 0.38, 0.226], [-0.08, 0, 0], [1.3, 0.8, 1]);
    }
    if (extra === "commando") {
      // 특전 사: 모래색 위장복(올리브·갈색 무늬) + 올리브 방탄조끼(앞뒤 판·주머니·어깨끈) + 검은 허리띠 + 등에 멘 검은 소총
      const spots: [number, number, number, "camo" | "camo2"][] = [
        [-0.5, 0.42, 0.07, "camo"], [0.9, 0.2, 0.06, "camo2"], [2.2, 0.44, 0.06, "camo2"], [2.9, 0.18, 0.07, "camo"],
        [-1.6, 0.25, 0.06, "camo2"], [1.6, 0.36, 0.05, "camo"], [-2.5, 0.4, 0.06, "camo"], [0.1, 0.12, 0.055, "camo2"],
      ];
      for (const [a, y, r, slot] of spots) {
        const rr = y > 0.33 ? 0.222 : 0.232;
        p.add(slot, G.smoothBall, [Math.sin(a) * rr, y, -Math.cos(a) * rr], [0, -a, 0.6], [r, r * 0.7, 0.018]);
      }
      // 조끼 몸통(가슴을 두른 두꺼운 띠) + 앞판·뒤판
      p.add("vest", G.band, [0, 0.39, 0], [Math.PI / 2, 0, 0], [1.03, 1.03, 3.6], 1.06);
      p.add("vest", G.lens, [0, 0.38, -0.232], [0.08, 0, 0], [1.4, 2.1, 1.4], 1.08);
      p.add("vest", G.lens, [0, 0.38, 0.232], [-0.08, 0, 0], [1.4, 2.1, 1.4], 1.08);
      // 앞 주머니 세 개(뚜껑은 조금 짙게)
      for (const x of [-0.075, 0, 0.075]) {
        p.add("vest", G.lens, [x, 0.3, -0.262], [0.05, 0, 0], [0.42, 0.95, 1.3], 1.1);
        p.add("camo", G.lens, [x, 0.335, -0.275], [0.05, 0, 0], [0.44, 0.22, 0.6]);
      }
      // 어깨끈
      for (const sd of [-1, 1]) p.add("vest", G.lens, [sd * 0.1, 0.52, 0], [0, 0, 0], [0.42, 0.45, 15], 1.08);
      // 검은 허리띠 + 버클
      p.add("dark", G.band, [0, 0.235, 0], [Math.PI / 2, 0, 0], [1.03, 1.03, 1.1], 1.06);
      p.add("acc", G.lens, [0, 0.235, -0.24], [0, 0, 0], [0.35, 0.45, 0.6]);
      // 등에 비스듬히 멘 검은 소총(몸통·총열·탄창·개머리판) + 소총 끈
      const rz = 0.85;
      const gun = (dx: number, dy: number, sx: number, sy: number, sz: number) => {
        const c = Math.cos(rz);
        const s = Math.sin(rz);
        p.add("dark", G.lens, [dx * c - dy * s, 0.36 + dx * s + dy * c, 0.29], [0, 0, rz], [sx, sy, sz], 1.12);
      };
      gun(0, -0.04, 0.42, 6.2, 1.5); // 몸통+총열 한 덩어리(왼쪽 어깨 위에서 오른쪽 허리까지)
      gun(0.075, -0.02, 0.55, 0.95, 1.3); // 탄창(몸통 옆으로 튀어나옴)
      gun(-0.03, 0.2, 0.62, 1.3, 1.7); // 개머리판(어깨 위)
      p.add("vest", G.band, [0, 0.4, 0.02], [Math.PI / 2 + 0.2, 0, -rz + Math.PI / 2], [1.02, 1.02, 0.5]);
    }
    if (extra === "king") {
      // 금색 상의 + 흰 털 깃(검은 점 무늬) + 앞단 흰 털 + 빨간 허리띠·금 버클 + 등 뒤로 퍼지는 빨간 망토(안감도 빨강)
      p.add("acc2", G.kingCape, [0, 0, 0], [0, 0, 0], 1, 1.04);
      p.add("lining", G.kingCapeLining);
      p.add("white", G.band, [0, 0.535, 0], [Math.PI / 2, 0, 0], [0.98, 0.98, 2.4], 1.08);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        p.add("dark", G.ball, [Math.sin(a) * 0.236, 0.54 + (i % 2) * 0.02, Math.cos(a) * 0.236], [0, 0, 0], [0.014, 0.02, 0.01]);
      }
      p.add("white", G.zip, [0, 0.37, -0.228], [0.08, 0, 0], [2.6, 0.7, 1], 1.08);
      for (const y of [0.46, 0.36]) p.add("dark", G.ball, [0, y, -0.238], [0, 0, 0], [0.013, 0.02, 0.01]);
      p.add("acc2", G.band, [0, 0.235, 0], [Math.PI / 2, 0, 0], [1.03, 1.03, 1.1], 1.06);
      p.add("acc", G.ball, [0, 0.235, -0.24], [0, 0, 0], [0.05, 0.04, 0.02], 1.15);
      p.add("acc2", G.ball, [0, 0.235, -0.256], [0, 0, 0], [0.02, 0.018, 0.012]);
      // 망토를 여미는 금 장식(양 어깨 앞)
      for (const sd of [-1, 1]) p.add("acc", G.ball, [sd * 0.17, 0.52, -0.1], [0, 0, 0], 0.032, 1.15);
    }
    if (extra === "wizard") {
      // 길게 내려오는 망토 자락 + 금단추 + 등 뒤 별
      p.add("top", G.robe, [0, -0.005, 0], [0, 0, 0], 1, 1.075);
      for (const y of [0.44, 0.33, 0.22]) p.add("acc", G.ball, [0, y, -0.229], [0, 0, 0], 0.025);
      p.add("acc", G.ball, [0, 0.33, 0.235], [0, 0, 0], [0.06, 0.06, 0.02]);
    }
    if (extra === "cat") {
      // 배 무늬(윗몸에만: 엉덩이 선 위)
      p.add("white", G.ball, [0, 0.39, -0.2], [0, 0, 0], [0.13, 0.1, 0.05]);
    }
    if (extra === "cat") {
      p.add("top", G.tail, [0, 0.2, 0.18], [0, 0, 0], 1, 1);
      p.add("white", G.ball, [0.3, 0.71, 0.3], [0, 0, 0], 0.062, 1.15);
      // 등 줄무늬
      for (const y of [0.42, 0.3]) p.add("acc", G.band, [0, y, 0.012], [Math.PI / 2, 0, 0], [y > 0.4 ? 0.88 : 1.0, 0.75, 0.9]);
    }
    if (extra === "panda") {
      // 흰 몸에 동그랗게 나온 배(몸통과 같은 흰색으로 부풀리고, 가운데만 살짝 크림색)
      // 배는 윗몸에만(엉덩이 선 위). 옆으로 튀어나오지 않게 몸통 폭 안에서 앞으로만 살짝 부푼다
      p.add("top", G.smoothBall, [0, 0.39, -0.07], [0, 0, 0], [0.19, 0.12, 0.16]);
      p.add("white", G.smoothBall, [0, 0.39, -0.155], [0, 0, 0], [0.13, 0.095, 0.07]);
      // 팔과 이어지는 검은 어깨(진짜 판다처럼 어깨만 검다) + 동그란 흰 꼬리
      for (const sd of [-1, 1]) p.add("acc", G.ball, [sd * 0.17, 0.5, 0], [0, 0, sd * 0.5], [0.1, 0.085, 0.13], 1.08);
      p.add("acc", G.band, [0, 0.5, 0.01], [Math.PI / 2 + 0.12, 0, 0], [0.74, 0.8, 1.6]);
      p.add("top", G.ball, [0, 0.19, 0.235], [0, 0, 0], 0.07, 1.15);
    }
    if (dkb) {
      // 웃통을 벗은 붉은 몸 + 호피 허리 두르개(누런 바탕에 검은 줄무늬)와 굵은 허리띠
      for (const sd of [-1, 1]) p.add("skin", G.ball, [sd * 0.2, 0.5, 0], [0, 0, 0], [0.1, 0.09, 0.1]);
      p.add("dark", G.brow, [0, 0.33, -0.27], [0, 0, Math.PI / 2], [0.7, 1.1, 0.5]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        p.add("acc2", G.brow, [Math.sin(a) * 0.255, 0.1 + (i % 2) * 0.04, -Math.cos(a) * 0.255], [0, -a, 0.25], [1.6, 1.1, 0.8]);
      }
      p.add("acc2", G.band, [0, 0.235, 0], [Math.PI / 2, 0, 0], [1.08, 1.08, 1.3]);
    }
    if (muscle) {
      // 등 가운데 골(넓은 등판이 읽히게)
      p.add("acc2", G.brow, [0, 0.33, 0.272], [0.25, 0, 0], [0.6, 1.6, 0.4]);
    }
  });
}

/** 영혼 몸: 소복 한 벌이 꼬리로 이어진다. 외곽선은 윗몸에만(꼬리 끝은 선 없이 안개처럼 바랜다) */
function soulBodyParts(extra: string): Built {
  return cached(`soulbody:${extra}`, (p) => {
    const tw = extra === "muscle" ? 1.28 : extra === "panda" ? 1.08 : 1;
    p.add("fade", G.soulRobe, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1]);
    p.line(G.robe, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1]);
    // 여민 깃(V)과 허리끈
    if (curLod < 2) for (const sd of [-1, 1]) p.add("acc2", G.zip, [sd * 0.055, 0.45, -0.222 * tw], [0.12, 0, -sd * 0.62], [1.7, 0.75, 1], 1.1);
    p.add("acc2", G.band, [0, 0.2, 0], [Math.PI / 2, 0, 0], [1.07 * tw, 1.07, 0.75]);
    p.add("acc2", G.ball, [0.08 * tw, 0.2, -0.235], [0, 0, 0.4], [0.05, 0.035, 0.03], 1.12);
  });
}

/** 호롱불(원점 = 매다는 고리 위. 아래로 매달린다) */
function lanternParts(): Built {
  return cached("lantern", (p) => {
    if (curLod < 2) p.add("lampDark", G.lampRing, [0, -0.025, 0], [0, 0, 0], 1);
    p.add("lampDark", G.lampCap, [0, -0.062, 0], [0, 0, 0], 1, 1.18);
    p.add("lamp", G.lampPaper, [0, -0.14, 0], [0, 0, 0], [1, 1.05, 1], 1.1);
    if (curLod === 2) return;
    p.add("acc", G.lampRing, [0, -0.14, 0], [Math.PI / 2, 0, 0], [2.0, 2.0, 1.2]);
    p.add("lampDark", G.lampCap, [0, -0.218, 0], [Math.PI, 0, 0], [0.9, 1, 0.9], 1.18);
    p.add("acc", G.cone, [0, -0.28, 0], [0, 0, 0], [0.32, 0.5, 0.32]);
  });
}
/** 호롱불 종이 등 가운데(빛 번짐 위치) */
export const LAMP_CENTER = new THREE.Vector3(0, -0.14, 0);

/** 우는 귀신 긴 머리(머리 회전을 따라간다) */
function veilParts(): Built {
  return cached("veil", (p) => {
    p.add("veil", G.veilCap, [0, 0.005, 0.005]);
    p.add("veil", G.veilCurtain, [0, 0.02, 0.01]);
    // 얼굴을 반쯤 덮는 앞머리 가닥
    for (const sd of [-1, 1]) p.add("veil", G.veilStrand, [sd * 0.105, -0.12, -0.335], [-0.12, 0, sd * 0.05], [1, 1, 0.8]);
    p.add("shine", shineArc(0.384, 0.24));
  });
}

function armParts(big: boolean, wear?: Wear): Built {
  return cached(`arm:${big ? 1 : 0}${wear?.id ?? ""}`, (p) => {
    const s = big ? 1.45 : 1;
    if (wear) return costumeArm(dress(p), wear.id, s);
    p.add("top", G.arm, [0, 0, 0], [0, 0, 0], s, 1);
    p.add("skin", G.ball, [0, -0.2 * s, 0], [0, 0, 0], 0.068 * s, 1.14);
  });
}

function legParts(knee = false): Built {
  return cached(knee ? "leg:knee" : "leg", (p) => {
    p.add("leg", G.leg, [0, 0, 0], [0, 0, 0], 1, 1);
    // 특전 사: 검은 무릎 보호대
    if (knee) p.add("dark", G.smoothBall, [0, -0.13, -0.05], [0, 0, 0], [0.068, 0.066, 0.045], 1.1);
    // 신발: 바짓단 아래로 앞코가 나온 둥근 운동화
    p.add("shoe", G.ball, [0, -0.215, -0.035], [0, 0, 0], [0.088, 0.058, 0.118], 1.12);
  });
}

// ── 얼굴 파츠(모든 인물 공통이라 한 번만 굽는다) ──
const EYE_Y = -0.015;
const EYE_YAW = 0.35;
function eyePos(s: number, y = EYE_Y, r = HEAD_R + 0.012) {
  return onHead(s * EYE_YAW, y, r);
}
/** 얼굴 부위(뼈대 좌표). 먼 단계는 눈만 남긴다: 고개 방향을 읽는 데 필요한 것만 */
function faceParts(kind: "eyes" | "goldEyes" | "happy" | "angry" | "shock" | "mouth" | "mouthO" | "mouthFlat"): Built {
  return cached(`face:${kind}`, (p) => {
    if (curLod === 2 && kind !== "eyes" && kind !== "goldEyes") return;
    /** 눈 자리 기준 좌표(눈 높이를 원점으로) */
    const eyeAt = (s: number) => {
      const e = eyePos(s);
      const base = new THREE.Matrix4().compose(new THREE.Vector3(e.pos[0], 0, e.pos[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e.rotY, 0)), new THREE.Vector3(1, 1, 1));
      const at = (lx: number, ly: number, lz: number) => new THREE.Vector3(lx, ly, lz).applyMatrix4(base).toArray() as V3;
      return { rotY: e.rotY, at };
    };
    switch (kind) {
      case "eyes": // 눈동자 + 하이라이트 두 개
      case "goldEyes": // 황금왕: 모양은 똑같고 눈동자 색만 노랑
        for (const s of [-1, 1]) {
          const { rotY, at } = eyeAt(s);
          p.add(kind === "goldEyes" ? "acc" : "dark", G.ball, at(0, 0, 0), [0, rotY, 0], [0.06, 0.08, 0.02]);
          p.add("white", G.smallBall, at(0.018 * s, 0.03, 0.017), [0, 0, 0], 0.021);
          if (curLod === 0) p.add("white", G.smallBall, at(-0.017 * s, -0.028, 0.017), [0, 0, 0], 0.011);
        }
        break;
      case "happy":
        for (const s of [-1, 1]) {
          const e = eyePos(s, EYE_Y - 0.01);
          p.add("dark", G.arc, [e.pos[0], 0, e.pos[2]], [0, e.rotY, 0]);
        }
        break;
      case "angry":
      case "shock": {
        const [angle, y] = kind === "angry" ? [-0.45, 0.075] : [0.15, 0.11];
        for (const s of [-1, 1]) {
          const bw = onHead(s * 0.3, y, HEAD_R + 0.006);
          p.add("dark", G.brow, bw.pos, [0, bw.rotY, Math.PI / 2 + s * angle]);
        }
        break;
      }
      case "mouth":
        p.add("dark", G.arc);
        break;
      case "mouthO": // 뼈대가 0.03배쯤으로 줄여 그린다
        p.add("blush", G.smallBall);
        break;
      case "mouthFlat":
        p.add("dark", G.brow);
        break;
    }
  });
}
const FACE_COLORS = { dark: 0x2a1d22, white: 0xffffff, acc: 0xf2b417, blush: 0x8a3a44 };

/** 줄 선 사람 머리 모양 10가지 */
const HAIR_STYLES = ["bob", "long", "short", "cap", "bun", "twin", "pony", "side", "beanie", "buzz"];

export interface BuildOpts {
  angry?: boolean;
  /** 영혼(저승): 다리 대신 바래는 꼬리, 창백한 얼굴, 이마 삼각건, 머리 위 호롱불 */
  soul?: boolean;
  /** 빨간 도깨비(저승 줄): 붉은 피부·뿔·송곳니·호피 두르개·방망이. 다리로 서 있고 손 호롱불만 든다 */
  dokkaebi?: boolean;
  /** 검은 정장 요원(3스테이지 우주선 줄): 검은 정장·흰 셔츠·가는 넥타이·검은 선글라스·이어폰. 영혼 모드와 같이 쓰지 않는다 */
  agent?: boolean;
  /** 화성 우주요원(4스테이지): 흰 우주 장갑·금빛 바이저 헬멧·산소통. 요원과 규칙이 같다 */
  trooper?: boolean;
  /** 플레이어가 입은 의상 */
  costume?: CostumeId | null;
  /** 특별한 손님(새치기 도감): 그 의상을 입고 줄에 선 사람 */
  guest?: CostumeId | null;
  /** 되도록 피할 모양 이름(바로 앞뒤 사람) */
  avoid?: string[];
}

/** 영혼 꼬리 끝이 바래 가는 색(저승 안개빛) */
const SOUL_MIST = 0x8ea6dc;

/** 뼈대 번호. 순서는 buildCharacter의 bones와 같다 */
const B = { legL: 0, legR: 1, body: 2, armL: 3, armR: 4, head: 5, phone: 6, eyes: 7, happy: 8, brows: 9, browsShock: 10, mouth: 11, mouthO: 12, mouthFlat: 13, lampTop: 14, lampHand: 15, veil: 16 } as const;

/** 베개 뼈대는 맨 끝에 붙는다: 영혼이 된 플레이어는 호롱불 두 개 다음 */
const pillowBone = (soul: boolean) => (soul ? B.veil : B.lampTop);

/** 지오메트리를 정하는 값(색은 빼고) */
interface Shape {
  key: string;
  style: string;
  extra?: string;
  top: number;
  /** 0 바지, 1 치마, 3 통바지(반바지는 바지와 같은 모양에 다리만 살색) */
  bottom: number;
  player: boolean;
  soul: boolean;
  dk: boolean;
  ag: boolean;
  wear?: Wear;
}

/**
 * 줄 선 사람 모양 묶음: 머리 10가지 × 옷차림 4가지 = 40가지. 상의 10가지가 네 번씩 고르게 들어간다.
 * 색·키·피부는 사람마다 그대로 다르므로, 같은 모양이 돌아와도 다른 사람으로 보인다
 */
const OUTFITS = 4;
function outfit(hair: number, j: number): { top: number; bottom: number } {
  const top = (hair * 7 + 9 + [0, 3, 5, 8][j]) % 10;
  return { top, bottom: top === 3 ? 0 : [0, 1, 3, 0][j] };
}

function shapeOf(look: Look, player: PlayerSkin | undefined, opts: BuildOpts): Shape {
  const dk = !!opts.dokkaebi && !player;
  const tr = !!opts.trooper && !player && !dk;
  // 우주요원도 요원처럼 정해진 차림 한 벌이다(ag)
  const ag = (!!opts.agent || tr) && !player && !dk;
  const soul = !!opts.soul && !dk && !ag;
  const extra = dk ? "dokkaebi" : tr ? "trooper" : ag ? "agent" : player?.extra;
  const id = player ? opts.costume : dk || ag || soul ? null : opts.guest;
  const wear: Wear | undefined = id ? { id, guest: !player, key: `:${player ? "c" : "g"}-${id}` } : undefined;
  const mk = (top: number, bottom: number): Shape => {
    const style = extra ?? (wear?.guest ? GUEST_STYLE[wear.id] : player ? "short" : HAIR_STYLES[look.hair % HAIR_STYLES.length]);
    // 영혼은 소복 한 벌이라 옷차림이 모양에 들어가지 않는다
    const key = `${player ? "p" : "n"}:${soul ? "soul:" : ""}${style}${soul || wear ? "" : `:${top}:${bottom}`}${wear?.key ?? ""}`;
    return { key, style, extra, top, bottom, player: !!player, soul, dk, ag, wear };
  };
  // 피닉스의 주인은 기본 캐릭터와 같은 옷(후드티)을 입는다
  if (player) return mk(extra && extra !== "phoenix" ? 0 : 1, 0);
  if (dk) return mk(0, 1);
  if (ag) return mk(0, 0);
  if (soul || wear) return mk(0, 0);
  // 원래 옷차림과 꼭 같은 것이 묶음에 있으면 그것을, 없으면 옷 번호로 하나를 고른다. 앞뒤 사람과 모양이 겹치면 다음 옷차림으로 넘긴다
  const hair = look.hair % HAIR_STYLES.length;
  let j = 0;
  while (j < OUTFITS && (outfit(hair, j).top !== look.top || (look.bottom % 2 === 1 && outfit(hair, j).bottom !== look.bottom))) j++;
  if (j === OUTFITS) j = (look.top * 3 + look.bottom) % OUTFITS;
  for (let n = 0; ; n++) {
    const o = outfit(hair, (j + n) % OUTFITS);
    const s = mk(o.top, o.bottom);
    if (n === OUTFITS - 1 || !opts.avoid?.includes(s.key)) return s;
  }
}

const relOf = (pos: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));

/** 이 모양을 이루는 부위들 */
function kitDefs(s: Shape): PartDef[] {
  const { extra, soul, dk, ag, player, wear } = s;
  const muscle = extra === "muscle";
  const defs: PartDef[] = [];
  const add = (bone: number, set: number, make: () => Built, rel?: THREE.Matrix4, fade?: Slot) => defs.push({ bone, set, make, rel, fade });
  // 줄 선 사람은 몸통만 옆으로 조금 통통하게(머리는 동그랗게 둔다)
  const bodyRel = relOf([0, LIFT, 0], [0, 0, 0], [player ? 1 : NPC_WIDTH, 1, 1]);
  if (wear) add(B.body, SET.main, () => cached(`body:${wear.id}:${extra ?? ""}:${soul}`, (p) => costumeBody(dress(p), wear.id, extra ?? "", soul)), bodyRel, "c1");
  else add(B.body, SET.main, () => (soul ? soulBodyParts(extra ?? "") : bodyParts(s.top, s.bottom, extra ?? "")), bodyRel);
  // 영혼은 다리가 없다
  if (!soul) for (const b of [B.legL, B.legR]) add(b, SET.main, () => (wear ? cached(`leg:${wear.id}`, (p) => costumeLeg(dress(p), wear.id)) : legParts(extra === "commando")));
  for (const b of [B.armL, B.armR]) add(b, SET.arm, () => armParts(muscle || dk, wear));
  add(B.head, SET.main, () => headParts(s.style, soul, wear));
  if (hasPillow(wear?.id, extra)) add(pillowBone(soul), SET.main, () => cached("pillow", (p) => costumePillow(dress(p))));
  // 퍼펙트맨은 헬멧이, 특전 사는 복면·보안경이 얼굴을 덮으므로 눈·입이 없다. 요원은 눈이 선글라스 밖으로 삐져나오지 않게 눈이 없다
  if (extra !== "perfect" && extra !== "commando" && extra !== "trooper") {
    if (!ag) {
      add(B.eyes, SET.face, () => faceParts(extra === "king" ? "goldEyes" : "eyes"));
      add(B.happy, SET.face, () => faceParts("happy"));
    }
    add(B.brows, SET.face, () => faceParts("angry"));
    add(B.browsShock, SET.face, () => faceParts("shock"));
    add(B.mouth, SET.face, () => faceParts("mouth"));
    add(B.mouthO, SET.face, () => faceParts("mouthO"));
    add(B.mouthFlat, SET.face, () => faceParts("mouthFlat"));
  }
  if (!player && !soul && !dk) {
    // 휴대폰 본체·외곽선·화면(폰을 보는 사람만 펼친다)
    add(B.phone, SET.phone, () => [toChunk("dark", [G.phone]), ...(curLod < 2 ? [toChunk("line", [lineGeo(G_LODS[0].phone, 1.7, 0.8)])] : [])]);
    add(B.phone, SET.screen, () => [toChunk("lamp", [G.screenBox])]);
  }
  if (dk) {
    // 도깨비 방망이(왼손): 굵은 끝이 어깨 위로 솟게 비스듬히 든다
    add(
      B.armL,
      SET.club,
      () =>
        cached("club", (p) => {
          p.add("hair", G.club, [0, 0, 0], [0, 0, 0], 1, 1);
          if (curLod < 2) p.add("white", G.clubStuds);
        }),
      relOf([-0.03, -0.22, -0.04], [-0.25, 0, -0.32]),
    );
  }
  if (soul || dk) {
    add(B.lampTop, SET.lamp, lanternParts);
    add(B.lampHand, SET.lamp, lanternParts);
    if (!player && !dk) add(B.veil, SET.veil, veilParts);
  }
  return defs;
}

/** 미리 만들 줄 사람 모양 종류 */
export type KitMode = "queue" | "soul" | "special" | "guest";
/** 줄 선 사람 모양을 하나씩 나눠 만든다. 새로 만든 지오메트리를 돌려주면 World가 GPU에 올린다(이미 있으면 건너뛴다) */
export function* npcKits(mode: KitMode): Generator<THREE.BufferGeometry | null> {
  const base: Look = { hair: 0, top: 0, bottom: 0, skin: 0, hairColor: 0, topColor: 0, bottomColor: 0, height: 1 };
  const shapes: Shape[] = [];
  if (mode === "special") shapes.push(shapeOf(base, undefined, { dokkaebi: true }), shapeOf(base, undefined, { agent: true }), shapeOf(base, undefined, { trooper: true }));
  else if (mode === "guest") for (const guest of COSTUME_IDS) shapes.push(shapeOf(base, undefined, { guest }));
  else
    for (let j = 0; j < (mode === "soul" ? 1 : OUTFITS); j++)
      for (let hair = 0; hair < HAIR_STYLES.length; hair++) shapes.push(shapeOf({ ...base, hair, ...outfit(hair, j) }, undefined, { soul: mode === "soul" }));
  for (const s of shapes) {
    let kit = kits.get(s.key);
    if (!kit) {
      const job = kitJob(s.key, kitDefs(s), true);
      for (;;) {
        const r = job.next();
        if (r.done) {
          kit = kits.get(s.key) ?? r.value;
          break;
        }
        yield null;
      }
    }
    if (!kit.up) {
      kit.up = true;
      yield kit.geo;
    }
  }
}
/** 미리 만들기가 끝나면 재료(부위별 조각)를 비운다. 플레이어 모양을 바꾸면 그때 필요한 것만 다시 만든다 */
export function trimParts() {
  partCache.clear();
}

export function buildCharacter(look: Look, topColors: number[], player?: PlayerSkin, opts: BuildOpts = {}): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const outline = player ? OUTLINE_PLAYER : OUTLINE;
  const shape = shapeOf(look, player, opts);
  const seed = (look.hair * 7 + look.top * 13 + look.skin * 3 + look.hairColor * 5 + look.topColor * 11 + look.bottomColor * 17) | 0;

  const skinC = player ? player.skin : SKIN[look.skin];
  const topC = player ? player.top : topColors[look.topColor % topColors.length];
  const botC = player ? player.bottom : BOTTOM[look.bottomColor];
  const hairC = player ? player.hair : HAIR[look.hairColor];
  const { dk, ag, soul, extra, style, top: topIdx, wear } = shape;
  const muscle = extra === "muscle";
  // 원피스·치마·반바지는 다리가 살색
  const bare = topIdx === 3 || shape.bottom === 1 || (!player && !ag && shape.bottom === 0 && look.bottom === 2);
  const blushC = new THREE.Color(skinC).lerp(new THREE.Color(0xff7f93), 0.55).getHex();

  const colors: Record<string, number> = {
    skin: skinC,
    hair: hairC,
    top: topC,
    bottom: botC,
    shoe: player ? player.shoe : SHOES[seed % SHOES.length],
    acc:
      extra === "panda"
        ? 0x2b2b35
        : extra === "cat"
          ? 0xd9741c
        : muscle
          ? 0xff5a5a
        : extra === "thug" || extra === "wizard" || extra === "boss"
          ? 0xffc93c
        : extra === "king"
          ? 0xffd23c
          : style === "cap" || style === "beanie"
            ? CAPS[(seed >> 1) % CAPS.length]
            : TIES[(seed >> 2) % TIES.length],
    acc2: 0xffffff,
    leg: bare ? skinC : botC,
    white: extra === "cat" ? 0xfff3e0 : 0xffffff,
    dark: 0x2a1d22,
    blush: blushC,
    shine: new THREE.Color(hairC).offsetHSL(0, 0.04, 0.12).getHex(),
  };
  if (!player && topIdx === 2) colors.acc2 = topC === 0xffffff ? 0xdddddd : 0xffffff;
  if (!player && topIdx === 4) colors.acc2 = 0xfffaf0;
  if (!player && topIdx === 6) colors.acc = TIES[(seed >> 2) % TIES.length] === 0xffffff ? 0x3f7fd8 : TIES[(seed >> 2) % TIES.length];
  if (!player && topIdx === 7) colors.acc2 = 0xffd23f;
  if (!player && topIdx === 8) colors.acc2 = SCARVES[(seed >> 3) % SCARVES.length] === topC ? SCARVES[((seed >> 3) + 1) % SCARVES.length] : SCARVES[(seed >> 3) % SCARVES.length];
  if (!player && topIdx === 9) colors.acc2 = new THREE.Color(topC).offsetHSL(0, 0, -0.12).getHex();
  if (muscle) colors.acc2 = 0x7a40c0;
  if (extra === "wizard") colors.acc2 = 0x4b33b8;
  if (extra === "king") {
    colors.acc2 = 0xd8283a;
    colors.white = 0xfffaf0;
    colors.dark = 0x1f1a22;
    colors.gem = 0x3d8bff;
    colors.gem2 = 0x22c47a;
    colors.lining = 0xff5a6a;
  }
  if (extra === "phoenix") {
    colors.hair = hairC + SELF_LIT;
    colors.shine = 0xffe27a + SELF_LIT;
    colors.acc = 0xffd54a + SELF_LIT;
  }
  if (extra === "thug") colors.dark = 0x15151c;
  if (extra === "perfect") {
    colors.acc = 0xffc531;
    colors.acc2 = 0xeef1f6;
    colors.dark = 0x151826;
  }
  if (extra === "commando") {
    // 모래색 헬멧, 올리브 조끼, 위장 무늬 두 색, 검은 장비
    colors.acc = 0xcbb68c;
    colors.vest = 0x6f6c45;
    colors.camo = 0x8e8a5c;
    colors.camo2 = 0xa47f5c;
    colors.dark = 0x1d1e22;
    colors.white = 0xf2f2f2;
    colors.acc2 = 0x56606e; // 보안경 렌즈(복면보다 밝은 회청색)
    colors.blush = colors.skin; // 복면 위에는 볼터치가 없다
  }
  if (extra === "boss") {
    colors.dark = 0x17171d;
    colors.acc2 = 0xd8343a;
  }
  if (extra === "panda") {
    colors.leg = 0x2b2b35;
    colors.white = 0xfff7ef;
  }
  if (extra === "cat") colors.leg = topC;
  if (dk) {
    // 붉은 피부(맨몸·맨다리), 검은 곱슬머리, 상아빛 뿔, 호피 두르개
    const red = [0xe0402e, 0xd23a2a, 0xea5236][seed % 3];
    colors.skin = colors.top = colors.leg = red;
    colors.blush = new THREE.Color(red).lerp(new THREE.Color(0x8a1414), 0.45).getHex();
    colors.hair = 0x221416;
    colors.shine = 0x4a3236;
    colors.bottom = 0xf0a632;
    colors.acc = 0xf6e7bc;
    colors.acc2 = 0x231a16;
  }
  if (extra === "trooper") {
    // 흰 장갑 + 회색 관절 + 주황 포인트 + 금빛 바이저. 장갑(손·신발)은 회색
    colors.top = colors.bottom = colors.leg = 0xf4f6fa;
    colors.skin = colors.shoe = 0x6a7286;
    colors.vest = 0xa8b0c0;
    colors.acc = 0xff7a2a;
    colors.acc2 = 0xffb62e;
    colors.gem = 0xff3a3a;
    colors.gem2 = 0x3ad07a;
    colors.dark = 0x2a3044;
    colors.white = 0xffffff;
  } else if (ag) {
    // 검은 정장(밤 조명에서도 형태가 읽히게 순검정보다 살짝 밝게), 짙은 머리, 검은 구두, 살색 이어폰
    const suit = [0x24252d, 0x1f2028, 0x2a2a33][seed % 3];
    colors.top = colors.bottom = colors.leg = suit;
    colors.hair = [0x1c1618, 0x2a211c, 0x3b2b25][(seed >> 1) % 3];
    colors.shine = new THREE.Color(colors.hair).offsetHSL(0, 0.04, 0.12).getHex();
    colors.shoe = 0x15151a;
    colors.dark = 0x0f0f14;
    colors.white = 0xffffff;
    colors.acc = 0xd6dbe2;
    colors.acc2 = 0x4a4d5c;
  }
  if (wear) Object.assign(colors, costumeColors(wear.id), wear.guest ? GUEST_COLORS[wear.id] : undefined);
  if (soul) {
    // 핏기 없는 창백한 얼굴, 꼬리는 안개빛으로 바랜다
    colors.skin = new THREE.Color(skinC).lerp(new THREE.Color(0xe6eefa), 0.5).getHex();
    colors.blush = new THREE.Color(colors.blush).lerp(new THREE.Color(0xc6d2f0), 0.6).getHex();
    colors.fade = new THREE.Color(wear ? colors.c1 : topC).lerp(new THREE.Color(SOUL_MIST), 0.85).getHex();
    if (!wear) {
      colors.acc2 = new THREE.Color(topC).lerp(new THREE.Color(0x8a90a8), 0.3).getHex();
      colors.white = 0xffffff;
    }
  }

  // 발밑 둥근 그림자 자리: 그리기는 World가 모든 사람 것을 한 번에 한다
  const blob = new THREE.Object3D();
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  blob.scale.setScalar((muscle ? 1.2 : 1) * (soul ? 0.7 : 1));
  root.add(blob);
  root.userData.blob = blob;

  // 다리(엉덩이 기준 회전)
  const legL = new THREE.Object3D();
  const legR = new THREE.Object3D();
  const wide = player ? 1 : NPC_WIDTH;
  const legX = 0.09 * wide * (muscle ? 1.2 : 1);
  legL.position.set(-legX, 0.2 + LIFT, 0);
  legR.position.set(legX, 0.2 + LIFT, 0);
  body.add(legL, legR);

  // 팔(어깨 기준 회전)
  const armColors = dk || ag ? { ...colors } : { ...colors, top: muscle ? skinC : extra === "panda" ? 0x2b2b35 : topC, skin: extra === "panda" ? 0x2b2b35 : extra === "commando" ? 0xc9a46e : skinC };
  const armL = new THREE.Object3D();
  const armR = new THREE.Object3D();
  const ax = (muscle ? 0.29 : dk ? 0.25 : ag ? 0.215 : 0.205) * wide;
  armL.position.set(-ax, 0.5 + LIFT, 0);
  armR.position.set(ax, 0.5 + LIFT, 0);
  armL.rotation.z = -ARM_REST;
  armR.rotation.z = ARM_REST;
  body.add(armL, armR);

  // 휴대폰(오른손). 팔을 앞으로 들면 화면이 위를 향해 카메라에서 보이고, 화면 불빛이 머리 너머로 번진다
  const phone = new THREE.Mesh(G.phone, toon(0x23232e));
  phone.position.set(0, -0.25, -0.03);
  phone.rotation.x = -0.25;
  phone.scale.setScalar(1.7);
  const phoneLine = new THREE.Mesh(lineGeo(G.phone, 1.7, 0.8), outline);
  phone.add(phoneLine);
  // 화면은 본체를 앞뒤로 뚫고 나온 얇은 판 하나(양면): 뒤에서 보는 카메라에도, 들여다보는 얼굴 쪽에도 밝게 보인다
  const screen = new THREE.Mesh(G.screenBox, SCREEN_MAT);
  phone.add(screen);
  const glow = new THREE.Sprite(PHONE_GLOW);
  glow.position.set(0, 0, 0.03);
  // 화면 불빛을 크게 번지게 해 모자 쓴 사람도 "폰을 본다"가 한눈에 보이게 한다(머리 옆까지 밝아진다)
  glow.scale.setScalar(0.4);
  glow.renderOrder = 5;
  phone.add(glow);
  phone.visible = false;
  armR.add(phone);
  // 본체·외곽선·화면은 몸에 합쳐 그리고(kitDefs) 여기서는 뼈대와 불빛만 남긴다
  phone.layers.set(HIDDEN_LAYER);
  phone.remove(phoneLine, screen);

  // 마법사 지팡이(왼손): 나무 막대 + 끝에서 빛나는 구슬
  if (extra === "wizard") {
    const staff = new THREE.Mesh(G.staff, toon(0x8a5a32));
    staff.position.set(-0.04, -0.2, -0.05);
    staff.rotation.set(-0.12, 0, -0.18);
    const staffLine = new THREE.Mesh(lineGeo(G.staff), outline);
    staff.add(staffLine);
    const orb = new THREE.Mesh(G.ball, toon(0x8fe3ff, 0x2a7fd0));
    orb.position.y = 0.62;
    orb.scale.setScalar(0.09);
    const orbLine = new THREE.Mesh(lineGeo(G.ball, 0.09), outline);
    orb.add(orbLine);
    staff.add(orb);
    armL.add(staff);
  }

  // 황금왕 홀(왼손): 짧은 금 막대를 몸 바깥 앞쪽으로 세워 든다(몸통과 겹치지 않게) + 끝의 빨간 보석·금 받침
  if (extra === "king") {
    const gold = toon(0xffc531);
    const scepter = new THREE.Mesh(G.scepter, gold);
    scepter.position.set(-0.02, -0.21, -0.04);
    scepter.rotation.set(-0.55, 0, 0.42);
    const sl = new THREE.Mesh(lineGeo(G.scepter), outline);
    scepter.add(sl);
    const cup = new THREE.Mesh(G.cone, gold);
    cup.position.y = 0.33;
    cup.rotation.x = Math.PI;
    cup.scale.set(0.55, 0.4, 0.55);
    scepter.add(cup);
    const orb = new THREE.Mesh(G.ball, toon(0xff4058, 0x8a1020));
    orb.position.y = 0.38;
    orb.scale.setScalar(0.06);
    const orbLine = new THREE.Mesh(lineGeo(G.ball, 0.06), outline);
    orb.add(orbLine);
    scepter.add(orb);
    const tip = new THREE.Mesh(G.ball, gold);
    tip.position.y = 0.45;
    tip.scale.setScalar(0.025);
    scepter.add(tip);
    armL.add(scepter);
  }

  // 머리
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.88 + LIFT;
  headPivot.rotation.order = "YXZ"; // 고개를 돌린 뒤 그 방향 기준으로 끄덕인다(옆을 보며 턱을 들 수 있게)
  body.add(headPivot);

  // 황금왕: 왕관 둘레에서 별빛이 번갈아 반짝인다(tickRig가 깜빡이게 한다). 의상 모자를 쓰면 왕관이 없으니 별빛도 없다
  let sparkles: THREE.Sprite[] | undefined;
  if (extra === "king" && !wear) {
    sparkles = [];
    const spots: V3[] = [[-0.3, 0.52, -0.12], [0.27, 0.6, -0.08], [0.05, 0.7, -0.2], [-0.12, 0.4, -0.3], [0.32, 0.38, 0.1], [-0.22, 0.66, 0.15]];
    spots.forEach((pos, i) => {
      const sp = new THREE.Sprite(sparkleMaterial().clone());
      sp.position.set(...pos);
      sp.userData.phase = i * 1.7;
      sp.userData.size = i % 2 ? 0.11 : 0.15;
      sp.scale.setScalar(0);
      sp.renderOrder = 6;
      headPivot.add(sp);
      sparkles!.push(sp);
    });
  }

  // 피닉스의 주인: 등 뒤 불꽃 날개(몸을 따라 움직인다)
  let wings: PhoenixWings | undefined;
  if (extra === "phoenix") {
    wings = makePhoenixWings();
    wings.obj.position.y = LIFT;
    body.add(wings.obj);
  }

  // 영혼: 머리 위 호롱불(몸 뼈대) + 오른손 호롱불(들여다볼 때만) + 우는 귀신 긴 머리(줄 선 영혼만)
  const extraBones: THREE.Object3D[] = [];
  let soulParts: CharacterRig["soul"];
  if (soul || dk) {
    const lampTop = new THREE.Object3D();
    lampTop.position.set(0, 1.72 + LIFT + (wear ? 0.08 : 0), 0.04); // 의상 모자는 높아서 조금 더 띄운다
    lampTop.scale.setScalar(0.85);
    body.add(lampTop);
    const lampHand = new THREE.Object3D();
    // 손끝에 매달아 팔 밖으로 내민다: 팔을 벌리면 머리 옆으로 나와 뒤에서 보는 카메라에도 불빛이 보인다
    lampHand.position.set(0, -0.34, -0.03);
    lampHand.scale.setScalar(0.85);
    armR.add(lampHand);
    extraBones.push(lampTop, lampHand);
    let veil: THREE.Object3D | null = null;
    if (!player && !dk) {
      veil = new THREE.Object3D();
      headPivot.add(veil);
      extraBones.push(veil);
    }
    soulParts = { lampTop, lampHand, veil };
  }

  // 잠옷 의상의 베개: 왼손에 귀퉁이를 잡고 늘어뜨린다
  let pillow: THREE.Object3D | undefined;
  if (hasPillow(wear?.id, extra)) {
    pillow = new THREE.Object3D();
    const k = muscle ? 1.45 : 1;
    pillow.position.set(-0.035, -0.2 * k - 0.1, -0.02);
    pillow.rotation.set(0.1, 0.5, 0.35);
    armL.add(pillow);
    extraBones.push(pillow);
  }

  // 얼굴(뼈대만. 모델은 몸에 합쳐져 있고 visible로 펼치고 접는다)
  const eyes = new THREE.Object3D();
  eyes.position.y = EYE_Y;
  const happy = new THREE.Object3D();
  happy.position.y = EYE_Y - 0.01;
  happy.visible = false;
  const brows = new THREE.Object3D();
  brows.visible = false;
  const browsShock = new THREE.Object3D();
  browsShock.visible = false;
  const mp = onHead(0, -0.135, HEAD_R + 0.006);
  const mouth = new THREE.Object3D();
  mouth.position.set(...mp.pos);
  mouth.rotation.set(0.35, Math.PI, Math.PI);
  mouth.scale.setScalar(0.62);
  const mouthO = new THREE.Object3D();
  mouthO.position.set(...mp.pos);
  mouthO.scale.set(0.034, 0.042, 0.015);
  mouthO.rotation.y = Math.PI;
  mouthO.visible = false;
  const mouthFlat = new THREE.Object3D();
  mouthFlat.position.set(...mp.pos);
  mouthFlat.rotation.set(0, Math.PI, Math.PI / 2);
  mouthFlat.scale.set(0.9, 0.75, 0.9);
  mouthFlat.visible = false;
  headPivot.add(eyes, happy, brows, browsShock, mouth, mouthO, mouthFlat);

  const arrow = new THREE.Object3D();
  arrow.visible = false;
  root.add(arrow);

  // 플레이어는 카메라에 가까워 크게 보이므로 조금 작게 둔다
  // 크기는 고르게만 바꾼다(가로만 늘리면 머리가 타원으로 눌려 보인다)
  root.scale.setScalar(player ? 0.94 : look.height * (dk ? 1.1 : ag ? 1.08 : 1));

  const kit = getKit(shape.key, () => kitDefs(shape), !player);
  const sets: ColorSets = {
    [SET.main]: colors,
    [SET.arm]: armColors,
    [SET.lamp]: { lamp: 0xffe9a8, lampDark: 0x3a1a1c, acc: 0xd8443a },
    [SET.veil]: { veil: 0x16131c, shine: 0x5a6688 },
    [SET.phone]: { dark: 0x23232e },
    [SET.screen]: { lamp: SCREEN_MAT.color.getHex() },
    [SET.face]: FACE_COLORS,
    [SET.club]: { hair: 0x7a4626, white: 0xf6e7bc },
  };
  // 순서는 B와 같다
  const bones = [legL, legR, body, armL, armR, headPivot, phone, eyes, happy, brows, browsShock, mouth, mouthO, mouthFlat, ...extraBones];
  const skinned = skinify(root, bones, kit, sets, player ? LINE_MAT_PLAYER : LINE_MAT, () => rig.lod);
  // 크기 0인 뼈대에 묶인 정점은 한 점으로 모여 보이지 않는다
  if (soulParts) {
    if (dk) soulParts.lampTop.scale.setScalar(0);
    soulParts.lampHand.scale.setScalar(0);
    soulParts.veil?.scale.setScalar(0);
  }

  const rig: CharacterRig = {
    root,
    body,
    headPivot,
    armL,
    armR,
    phone,
    arrow,
    legL,
    legR,
    face: { eyes, happy, brows, browsShock, mouth, mouthO, mouthFlat },
    blob,
    skinned,
    lod: 0,
    kit: kit.key,
    state: { blinkT: 1 + (seed % 37) / 10, blink: 0, expr: "normal", exprT: 0, seed, rest: player || extra ? 0 : ((seed * 2654435761) >>> 0) % REST_FACES, eyeY: 1 },
    sparkles,
    wings,
    pillow,
  };
  rig.soul = soulParts;
  if (style === "cap" || style === "beanie" || wear) rig.hat = true;
  if (wear?.guest) rig.state.rest = GUEST_REST[wear.id];
  if (dk) rig.dokkaebi = true;
  if (ag) {
    rig.agent = true;
    // 무뚝뚝한 일자 입(눈은 선글라스에 가린다)
    rig.state.rest = 2;
  }
  if (opts.angry) setExpression(rig, "angry");
  else if (rig.state.rest) setExpression(rig, "normal");
  return rig;
}

/** 표정 바꾸기. sec를 주면 그 시간 뒤 원래(normal)로 돌아온다 */
export function setExpression(rig: CharacterRig, expr: Expression, sec = 0) {
  const f = rig.face;
  rig.state.expr = expr;
  rig.state.exprT = sec;
  const happy = expr === "happy";
  f.eyes.visible = !happy;
  f.eyes.scale.set(1, 1, 1);
  f.happy.visible = happy;
  f.brows.visible = expr === "angry";
  f.browsShock.visible = expr === "shock";
  f.mouth.visible = expr === "normal" || expr === "happy" || expr === "angry";
  // 화나면 입꼬리가 내려간다(∩). 호의 가운데가 머리 속으로 파묻히지 않게 기울기도 뒤집는다
  f.mouth.rotation.z = expr === "angry" ? 0 : Math.PI;
  f.mouth.rotation.x = expr === "angry" ? -0.45 : 0.35;
  f.mouth.scale.setScalar(happy ? 0.85 : 0.62);
  f.mouthO.visible = expr === "shock" || expr === "yawn";
  f.mouthO.scale.set(0.034, 0.042, 0.015);
  f.mouthFlat.visible = false;
  f.mouthFlat.scale.set(0.9, 0.75, 0.9);
  rig.state.eyeY = 1;
  if (expr === "yawn") {
    // 하품: 눈을 가늘게 감고 입을 크게 벌린다
    rig.state.eyeY = 0.14;
    f.eyes.scale.y = 0.14;
    f.mouthO.scale.set(0.066, 0.085, 0.02);
  }
  if (expr !== "normal") return;
  // 평소 얼굴
  switch (rig.state.rest) {
    case 1: // 졸림: 반쯤 감은 눈 + 일자 입
      rig.state.eyeY = 0.45;
      f.eyes.scale.y = 0.45;
      f.mouth.visible = false;
      f.mouthFlat.visible = true;
      break;
    case 2: // 시큰둥: 살짝 내리깐 눈 + 짧은 일자 입
      rig.state.eyeY = 0.6;
      f.eyes.scale.y = 0.6;
      f.mouth.visible = false;
      f.mouthFlat.visible = true;
      f.mouthFlat.scale.set(0.9, 0.55, 0.9);
      break;
    case 3: // 방긋: 크게 웃는 입
      f.mouth.scale.setScalar(0.85);
      break;
    case 4: // 뾰로통: 작게 오므린 입
      f.mouth.visible = false;
      f.mouthO.visible = true;
      f.mouthO.scale.set(0.02, 0.022, 0.012);
      break;
    case 5: // 시무룩: 작게 내려간 입꼬리(∩)
      f.mouth.rotation.z = 0;
      f.mouth.rotation.x = -0.45;
      f.mouth.scale.setScalar(0.5);
      break;
    case 6: // 웃는 눈(^^)
      f.eyes.visible = false;
      f.happy.visible = true;
      f.mouth.scale.setScalar(0.75);
      break;
  }
}

let sparkleMat: THREE.SpriteMaterial | null = null;
/** 네 갈래 별빛(가운데가 밝고 끝이 가늘다). 처음 쓸 때 한 번 그린다 */
function sparkleMaterial(): THREE.SpriteMaterial {
  if (sparkleMat) return sparkleMat;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 18);
  glow.addColorStop(0, "rgba(255,255,240,1)");
  glow.addColorStop(0.4, "rgba(255,236,150,0.7)");
  glow.addColorStop(1, "rgba(255,220,100,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#fffbe6";
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 ? 4 : 31;
    g.lineTo(32 + Math.sin(a) * r, 32 - Math.cos(a) * r);
  }
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sparkleMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  return sparkleMat;
}

/** 매 프레임: 눈 깜빡임·표정 복귀 */
export function tickRig(rig: CharacterRig, dt: number) {
  const st = rig.state;
  rig.wings?.tick(dt);
  if (rig.pillow) {
    // 팔을 번쩍 들면(애교·만세) 베개가 얼굴을 덮으므로 접었다가 내리면 다시 편다
    const to = Math.abs(rig.armL.rotation.z) > 1.3 ? 0 : 1;
    rig.pillow.scale.setScalar(rig.pillow.scale.x + (to - rig.pillow.scale.x) * Math.min(1, dt * 16));
  }
  if (rig.sparkles) {
    // 별빛마다 박자를 엇갈려 잠깐 커졌다 사라진다(빙글 돌며)
    const t = (rig.sparkT = (rig.sparkT ?? 0) + dt);
    for (const sp of rig.sparkles) {
      const k = Math.max(0, Math.sin(t * 2.4 + sp.userData.phase));
      sp.scale.setScalar(sp.userData.size * k * k * k);
      sp.material.rotation = t * 1.5 + sp.userData.phase;
    }
  }
  if (st.exprT > 0) {
    st.exprT -= dt;
    if (st.exprT <= 0) setExpression(rig, "normal");
  }
  if (st.expr === "happy" || !rig.face.eyes.visible) return;
  st.blinkT -= dt;
  if (st.blinkT <= 0) {
    st.blink = 0.13;
    st.seed = (st.seed * 1103515245 + 12345) & 0x7fffffff;
    st.blinkT = 1.8 + (st.seed % 1000) / 250; // 1.8~5.8초마다
  }
  let sy = 1;
  if (st.blink > 0) {
    st.blink -= dt;
    sy = 0.12;
  }
  rig.face.eyes.scale.y = Math.min(sy, st.eyeY);
}

export const PLAYER_SKINS: Record<string, PlayerSkin> = {
  basic: { id: "basic", skin: 0xffe4d2, top: 0x3fb8f0, bottom: 0x2b3352, hair: 0x4a3022, shoe: 0xff5a5f },
  cat: { id: "cat", skin: 0xffe4d2, top: 0xf8a145, bottom: 0xf8a145, hair: 0xf8a145, shoe: 0xfff3e0, extra: "cat" },
  panda: { id: "panda", skin: 0xffe9dc, top: 0xffffff, bottom: 0xffffff, hair: 0xffffff, shoe: 0x2b2b35, extra: "panda" },
  muscle: { id: "muscle", skin: 0x7ccf5a, top: 0x8a4fd0, bottom: 0x3b3170, hair: 0x2e5a26, shoe: 0xffffff, extra: "muscle" },
  thug: { id: "thug", skin: 0xf6cfae, top: 0x2b2b35, bottom: 0x2b2b35, hair: 0x1c1618, shoe: 0xffffff, extra: "thug" },
  boss: { id: "boss", skin: 0xf2c4a0, top: 0xf6f2e8, bottom: 0xf6f2e8, hair: 0x1c1618, shoe: 0x1f1f26, extra: "boss" },
  // 퍼펙트맨은 헬멧이 얼굴을 덮어 피부가 손에만 보인다: 흰 장갑이 되게 피부색을 흰색으로
  perfect: { id: "perfect", skin: 0xf4f6fa, top: 0xe8323e, bottom: 0xe8323e, hair: 0x151826, shoe: 0xf4f6fa, extra: "perfect" },
  commando: { id: "commando", skin: 0x303238, top: 0xcdb89c, bottom: 0xcdb89c, hair: 0x24252b, shoe: 0x9a8360, extra: "commando" },
  wizard: { id: "wizard", skin: 0xffe4d2, top: 0x6a4be0, bottom: 0x4b33b8, hair: 0x8a5a3c, shoe: 0x3b2a6e, extra: "wizard" },
  king: { id: "king", skin: 0xffe4d2, top: 0xffc531, bottom: 0xfff3dc, hair: 0x7fd0ff, shoe: 0x8a1f2a, extra: "king" },
  phoenix: { id: "phoenix", skin: 0xffe4d2, top: 0x25262e, bottom: 0x1b1c23, hair: 0xffa51f, shoe: 0x17171c, extra: "phoenix" },
};
