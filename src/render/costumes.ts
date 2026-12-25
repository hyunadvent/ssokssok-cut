/**
 * 코스프레 의상의 모양과 색. 고른 캐릭터의 얼굴·귀·꼬리·몸집은 두고 옷·모자·소품만 바꾼다.
 * 부품은 모두 몸 키트(characters.ts) 안에 합쳐 그리므로 의상을 입어도 그리기 호출은 늘지 않는다.
 * 의상 색은 c1~c8 칸에 담는다: 캐릭터 본래 색 칸(top·hair 등)은 헬멧·귀·꼬리가 그대로 쓴다.
 */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CostumeId } from "../state/costumes";
import type { BaseGeo, Lod, Parts, Slot, V3 } from "./characters";

/** 부품을 놓을 때 쓰는 characters.ts의 도구 묶음 */
export interface Dress {
  p: Parts;
  G: BaseGeo;
  lod: Lod;
  headR: number;
  hairBack(theta: number): THREE.BufferGeometry;
  bangs(p: Parts, n: number): void;
  onHead(yaw: number, y: number, r?: number): { pos: V3; rotY: number };
}

/** 색에 더하면 스스로 빛나 보인다(characters.ts의 SELF_LIT) */
const LIT = 0x1000000;

const COLORS: Record<CostumeId, Partial<Record<Slot, number>>> = {
  // c1 옷 바탕, c2 줄무늬·깃, c3 모자, c4 방울·달, c5 베개, c6 단추·무늬, c7 슬리퍼
  pajama: { c1: 0xb3c4f7, c2: 0xffffff, c3: 0x8490e6, c4: 0xffd766, c5: 0xfff4e2, c6: 0x5b5590, c7: 0xff9ec4 },
  // c1 옷·모자, c2 흰 털, c3 벨트·부츠, c4 금 버클·리본, c5 자루, c6 선물, c7 자루 끈
  santa: { c1: 0xe23a36, c2: 0xfffdf8, c3: 0x342a2a, c4: 0xffc93c, c5: 0xb98350, c6: 0x35a866, c7: 0xf4e3bd },
  // c1 탈·몸, c2 배·깃, c3 탈의 큰 눈, c4 더듬이 방울, c5 테두리·장갑·발, c6 탈 안쪽
  alien: { c1: 0x93e07c, c2: 0xb7a5f2, c3: 0x1d2a34, c4: 0xffdf6a + LIT, c5: 0x56b356, c6: 0x3c7a48 },
};
export const costumeColors = (id: CostumeId) => COLORS[id];

/** 손님(줄에 선 특별한 사람)만의 얼굴·머리 색: 산타는 흰 머리와 수염, 외계인은 진짜라서 얼굴도 초록 */
export const GUEST_COLORS: Record<CostumeId, Partial<Record<Slot, number>>> = {
  pajama: {},
  santa: { hair: 0xf4f1ee, shine: 0xffffff },
  alien: { skin: 0xc4f2a6, hair: 0x5aa860, shine: 0x7cc97c, blush: 0x8fd37e },
};
/** 손님의 평소 얼굴(characters.ts의 rest 번호): 졸린 눈, 방긋, 오므린 입 */
export const GUEST_REST: Record<CostumeId, number> = { pajama: 1, santa: 3, alien: 4 };
/** 손님 머리 모양(의상마다 한 가지라 모양을 하나씩만 미리 만든다) */
export const GUEST_STYLE: Record<CostumeId, string> = { pajama: "bob", santa: "buzz", alien: "short" };

// ───────── 의상 지오메트리(단계마다 처음 쓸 때 한 번) ─────────

/** 모자 반지름·덮는 각도·뒤로 젖힌 정도(앞이 들려 앞머리와 얼굴이 보인다) */
const HAT_R = 0.394;
const HAT_THETA = Math.PI * 0.4;
const HAT_TILT = 0.13;
/** 외계인 탈: 반지름, 얼굴 구멍 반각, 구멍을 아래로 숙인 정도 */
const MASK_R = 0.432;
const HOLE = Math.PI * 0.285;
const HOLE_DOWN = 0.2;

function makeC(lod: Lod) {
  const K = [0.85, 0.5, 0.36][lod];
  const n = (seg: number, min = 4) => Math.max(min, Math.round(seg * K));
  const v2 = (pts: number[][]) => pts.map(([r, y]) => new THREE.Vector2(r, y));
  const lathe = (pts: number[][], seg = 22) => new THREE.LatheGeometry(v2(pts), n(seg, 6));
  /** 세로줄 무늬 돌림 도형: 바탕과 줄이 서로 다른 조각이라 겹쳐 그리지 않는다. on이면 줄, 아니면 바탕 */
  const stripes = (pts: number[][], count: number, on: boolean, w = 0.3) => {
    const step = (Math.PI * 2) / count;
    const seg = on || lod === 2 ? 1 : 2;
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) list.push(new THREE.LatheGeometry(v2(pts), seg, i * step + (on ? 0 : step * w), step * (on ? w : 1 - w)));
    return mergeGeometries(list, false);
  };
  const shirt = [[0, 0.1], [0.2, 0.1], [0.246, 0.112], [0.252, 0.14], [0.244, 0.24], [0.234, 0.355], [0.22, 0.455], [0.187, 0.53], [0.12, 0.58], [0, 0.595]];
  const leg = [[0, -0.19], [0.082, -0.19], [0.096, -0.178], [0.092, -0.1], [0.082, -0.01], [0.055, 0.035], [0, 0.045]];
  const sleeve = [[0, -0.185], [0.066, -0.185], [0.079, -0.17], [0.07, -0.08], [0.06, -0.01], [0.036, 0.034], [0, 0.044]];
  /** 영혼 소복 위에 덧대는 줄(윗몸만: 꼬리는 줄 없이 바랜다) */
  const soulTop = [[0.253, 0.05], [0.254, 0.1], [0.249, 0.17], [0.239, 0.26], [0.235, 0.355], [0.223, 0.455], [0.19, 0.53], [0.125, 0.582]];

  /** 길이 방향으로 가늘어지는 관(모자 꼬리). pick이 고른 마디만 남겨 가로줄 무늬를 만든다 */
  const taper = (pts: V3[], radii: number[], rings: number, seg: number, pick: (i: number) => boolean) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    const fr = curve.computeFrenetFrames(rings, false);
    const pos: number[] = [];
    const idx: number[] = [];
    const some: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const f = t * (radii.length - 1);
      const k = Math.min(radii.length - 2, Math.floor(f));
      const r = radii[k] + (radii[k + 1] - radii[k]) * (f - k);
      const c = curve.getPointAt(t);
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        v.copy(c).addScaledVector(fr.normals[i], Math.cos(a) * r).addScaledVector(fr.binormals[i], Math.sin(a) * r);
        pos.push(v.x, v.y, v.z);
        if (i === rings) continue;
        const [p0, p1] = [i * seg + j, i * seg + ((j + 1) % seg)];
        const quad = [p0, p1, p0 + seg, p1, p1 + seg, p0 + seg];
        idx.push(...quad);
        if (pick(i)) some.push(...quad);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setIndex(some);
    return g;
  };
  const tilt = (g: THREE.BufferGeometry) => g.rotateX(HAT_TILT);
  const domeH = Math.max(3, Math.round(9 * K));
  const domeStripe = (on: boolean) => {
    const count = 8;
    const step = (Math.PI * 2) / count;
    const w = 0.3;
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) list.push(new THREE.SphereGeometry(HAT_R, on || lod === 2 ? 1 : 2, domeH, i * step + (on ? 0 : step * w), step * (on ? w : 1 - w), 0, HAT_THETA));
    return tilt(mergeGeometries(list, false));
  };
  /** 모자 꼬리: 정수리에서 솟았다가 뒤 오른쪽으로 꺾여 늘어진다(뒤에서 보는 카메라에 방울이 보인다) */
  const TAIL: V3[] = [[0, 0.14, 0], [0.015, 0.33, 0.04], [0.12, 0.425, 0.15], [0.27, 0.35, 0.26], [0.35, 0.16, 0.29]];
  const TAIL_R = [0.3, 0.262, 0.165, 0.1, 0.055];
  const rings = [12, 8, 6][lod];
  const tail = (pick: (i: number) => boolean) => tilt(taper(TAIL, TAIL_R, rings, n(14, 6), pick));
  const band = (i: number) => (lod === 2 ? i % 2 === 1 : i % 4 === 2);

  // 외계인 탈: 극점이 얼굴 앞(-z)을 보게 눕힌 공에서 얼굴 자리를 뚫는다
  const face = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2 - HOLE_DOWN).translate(0, 0.012, 0.012);
  const rimR = MASK_R * Math.sin(HOLE);
  const rimY = MASK_R * Math.cos(HOLE);
  const inA = HOLE + 0.24;

  /** 베개: 네 귀퉁이가 살짝 뾰족한 폭신한 네모 */
  const pillow = (() => {
    const g = new THREE.SphereGeometry(1, n(20, 8), n(12, 6));
    g.deleteAttribute("uv");
    g.deleteAttribute("normal");
    const m = mergeVertices(g, 1e-4);
    const p = m.getAttribute("position");
    const sq = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);
    for (let i = 0; i < p.count; i++) {
      const x = sq(p.getX(i), 0.55);
      const y = sq(p.getY(i), 0.55);
      const pinch = 1 + 0.12 * Math.abs(x * y);
      p.setXYZ(i, x * 0.15 * pinch, y * 0.115 * pinch, sq(p.getZ(i), 0.9) * 0.062);
    }
    m.computeVertexNormals();
    return m;
  })();

  return {
    shirt: lathe(shirt),
    shirtA: stripes(shirt, 9, false),
    shirtB: stripes(shirt, 9, true),
    leg: lathe(leg, 14),
    legA: stripes(leg, 5, false),
    legB: stripes(leg, 5, true),
    sleeve: lathe(sleeve, 12),
    sleeveA: stripes(sleeve, 5, false),
    sleeveB: stripes(sleeve, 5, true),
    soulStripe: stripes(soulTop, 9, true),
    /** 산타 윗옷: 허리 아래가 살짝 퍼진다 */
    coat: lathe([[0, 0.1], [0.22, 0.1], [0.262, 0.115], [0.262, 0.15], [0.243, 0.24], [0.236, 0.355], [0.221, 0.455], [0.188, 0.53], [0.12, 0.58], [0, 0.595]]),
    furHem: new THREE.TorusGeometry(0.252, 0.036, n(8, 3), n(24, 8)).rotateX(Math.PI / 2),
    furNeck: new THREE.TorusGeometry(0.15, 0.055, n(8, 3), n(18, 7)).rotateX(Math.PI / 2 + 0.1),
    cuff: new THREE.TorusGeometry(0.062, 0.027, n(8, 3), n(14, 6)).rotateX(Math.PI / 2),
    bootFur: new THREE.TorusGeometry(0.068, 0.027, n(8, 3), n(14, 6)).rotateX(Math.PI / 2),
    boot: new THREE.CylinderGeometry(0.078, 0.074, 0.13, n(14, 6)),
    box: new THREE.BoxGeometry(1, 1, 1),
    /** 선물 자루(원점 = 배 가운데) */
    sack: lathe([[0, -0.175], [0.09, -0.17], [0.15, -0.12], [0.168, -0.03], [0.145, 0.06], [0.085, 0.13], [0.048, 0.158], [0.07, 0.195], [0.088, 0.215], [0, 0.2]], 18),
    sackTie: new THREE.TorusGeometry(0.05, 0.018, n(6, 3), n(14, 6)).rotateX(Math.PI / 2),
    pillow,
    dome: tilt(new THREE.SphereGeometry(HAT_R, n(26, 10), domeH, 0, Math.PI * 2, 0, HAT_THETA)),
    domeA: domeStripe(false),
    domeB: domeStripe(true),
    hatBand: tilt(new THREE.TorusGeometry(HAT_R * Math.sin(HAT_THETA) - 0.014, 0.046, n(9, 4), n(28, 10)).rotateX(Math.PI / 2).scale(1, 1.4, 1).translate(0, HAT_R * Math.cos(HAT_THETA), 0)),
    tail: tail(() => true),
    tailA: tail((i) => !band(i)),
    tailB: tail(band),
    mask: face(new THREE.SphereGeometry(MASK_R, n(30, 12), n(18, 7), 0, Math.PI * 2, HOLE, Math.PI - HOLE)),
    maskRim: face(new THREE.TorusGeometry(rimR, 0.03, n(8, 4), n(28, 11)).rotateX(Math.PI / 2).translate(0, rimY, 0)),
    /** 탈 테두리와 얼굴 사이를 막는 안쪽 받침판(비스듬히 봐도 속이 비어 보이지 않게) */
    maskLining: face(new THREE.LatheGeometry(v2([[rimR, rimY], [0.33 * Math.sin(inA), 0.33 * Math.cos(inA)]]), n(28, 11))),
    /** 더듬이 한 가닥(위로 가며 가늘어지고 끝이 바깥으로 휜다) */
    antenna: ([-1, 1] as const).map((s) => taper([[s * 0.12, 0.39, 0], [s * 0.135, 0.51, 0], [s * 0.18, 0.6, -0.01], [s * 0.25, 0.655, -0.02]], [0.026, 0.02, 0.017, 0.015], [6, 3, 2][lod], n(7, 3), () => true)),
  };
}
const made: (ReturnType<typeof makeC> | undefined)[] = [];
const C = (lod: Lod) => (made[lod] ??= makeC(lod));

/** 모자를 젖힌 만큼 같이 돌린 자리 */
const hatAt = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), HAT_TILT).toArray() as V3;

/** 탈 표면 위 한 점(yaw 정면 0, el 위로 든 각)과 그 면에 눕히는 회전 */
function onMask(yaw: number, el: number, r: number, roll = 0): { pos: V3; rot: V3 } {
  const d = new THREE.Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el));
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize();
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, d), up, d).multiply(new THREE.Matrix4().makeRotationZ(roll));
  const e = new THREE.Euler().setFromRotationMatrix(m);
  return { pos: [d.x * r, d.y * r + 0.012, d.z * r + 0.012], rot: [e.x, e.y, e.z] };
}

/** 머리: 모자(탈)와, 그 밖으로 보이는 캐릭터의 머리카락·귀·안경 */
export function costumeHead(d: Dress, style: string, id: CostumeId, guest: boolean) {
  const { p, G, onHead, lod } = d;
  const c = C(lod);
  const alien = id === "alien";
  const helmet = style === "perfect";
  const masked = style === "commando";
  if (alien) {
    p.cover(0.41, Math.PI * 0.2, false);
    p.cover(0.41, Math.PI * 0.8, true);
  } else p.cover(HAT_R - 0.004, HAT_THETA - HAT_TILT - 0.05, false);

  // ── 캐릭터 본래 머리(모자·왕관·머리띠는 의상 모자가 대신한다) ──
  if (helmet) {
    p.add("top", G.smoothBall, [0, 0.012, 0], [0, 0, 0], [0.366, 0.362, 0.366], alien ? 0 : 1.035);
    p.add("dark", G.visor, [0, 0, 0], [0, 0, 0], 1, 1.03);
    const hl = onHead(-0.32, 0.035, 0.378);
    p.add("white", G.ball, hl.pos, [0, hl.rotY, 0.15], [0.07, 0.011, 0.006]);
    if (!alien) for (const s of [-1, 1]) p.add("acc2", G.ball, [s * 0.365, -0.01, 0.02], [0, 0, 0], [0.03, 0.085, 0.085], 1.1);
  } else if (masked) {
    p.add("white", G.visorRim, [0, 0, 0], [0, 0, 0], 1.01, 1.025);
    p.add("acc2", G.visor, [0, 0, 0], [0, 0, 0], 1.02, 1.03);
    const hl = onHead(-0.32, 0.03, 0.385);
    p.add("white", G.ball, hl.pos, [0, hl.rotY, 0.15], [0.06, 0.009, 0.005]);
  } else {
    const animal = style === "cat" || style === "panda";
    const theta = { cat: 0.76, panda: 0.76, muscle: 0.55, thug: 0.6, boss: 0.6, wizard: 0.66, king: 0.68, bob: 0.74, buzz: 0.56 }[style] ?? 0.6;
    if (!alien) p.add("hair", d.hairBack(Math.PI * theta), [0, 0, 0], [0, 0, 0], animal ? 1.04 : 1, 1);
    if (alien || animal) p.add("hair", G.hairTop, [0, 0, 0], [0, 0, 0], animal ? 1.03 : 1, 1);
    const fringe = { short: 4, phoenix: 4, muscle: 4, wizard: 3, king: 3, bob: 3, cat: 0, panda: 0, thug: 0, boss: 0, buzz: 0 }[style] ?? 3;
    if (fringe) d.bangs(p, fringe);
    if (style === "short" || style === "phoenix")
      for (const s of [-1, 1]) {
        const t = onHead(s * 1.4, -0.02, 0.33);
        p.add("hair", G.ball, t.pos, [0, t.rotY, s * 0.2], [0.07, 0.13, 0.06]);
      }
    if (style === "bob" && !alien) for (const s of [-1, 1]) p.add("hair", G.ball, [s * 0.3, -0.12, 0.1], [0, 0, s * 0.15], [0.1, 0.17, 0.15], 1.12);
    if (animal) {
      // 귀는 모자·탈 밖으로 나온다
      const [ex, ey] = alien ? [0.27, 0.385] : [0.275, 0.365];
      for (const s of [-1, 1])
        if (style === "cat") {
          p.add("hair", G.cone, [s * ex, ey, 0.02], [0, 0, -s * 0.5], [1.1, 1.15, 0.8], 1.12);
          p.add("blush", G.cone, [s * ex, ey - 0.005, -0.04], [0, 0, -s * 0.5], [0.6, 0.7, 0.2]);
          for (const dy of [-0.075, -0.115]) {
            const w = onHead(s * 0.5, dy, d.headR + 0.004);
            p.add("dark", G.brow, w.pos, [0, w.rotY, Math.PI / 2 + s * (dy + 0.095) * 3], [0.7, 1.1, 0.5]);
          }
        } else {
          p.add("acc", G.ball, [s * (ex + 0.025), ey - 0.01, 0.02], [0, 0, 0], [0.115, 0.115, 0.075], 1.12);
          const e = onHead(s * 0.34, -0.015, d.headR + 0.001);
          p.add("acc", G.ball, e.pos, [0, e.rotY, -s * 0.5], [0.085, 0.1, 0.012]);
        }
      if (style === "cat" && !alien)
        for (const y of [0.03, -0.07]) {
          const rr = Math.sqrt(0.375 * 0.375 - y * y) / 0.362 + 0.03;
          p.add("acc", G.stripe, [0, y, 0], [Math.PI / 2, 0, Math.PI / 2 - 0.375], [rr, rr, 1]);
        }
    }
    if (style === "thug") {
      for (const s of [-1, 1]) {
        const l = onHead(s * 0.35, -0.005, d.headR + 0.03);
        p.add("dark", G.lens, l.pos, [0, l.rotY, 0], 1, 1.18);
        p.add("dark", G.zip, [s * 0.3, 0, -0.14], [0, s * 0.9, Math.PI / 2], [0.9, 0.55, 1]);
      }
      p.add("dark", G.zip, onHead(0, 0.012, d.headR + 0.03).pos, [0, 0, Math.PI / 2], [1, 0.32, 1]);
    }
    if (style === "boss")
      for (const s of [-1, 1]) {
        const b = onHead(s * 0.3, 0.075, d.headR + 0.008);
        p.add("dark", G.brow, b.pos, [0, b.rotY, Math.PI / 2 - s * 0.28], [1.6, 1.25, 1.2]);
      }
  }

  // ── 의상 모자 ──
  if (id === "pajama") {
    p.add("c3", c.domeA);
    p.add("c2", c.domeB);
    p.line(c.dome);
    p.add("c3", c.tailA);
    p.add("c2", c.tailB);
    p.line(c.tail);
    p.add("c2", c.hatBand, [0, 0, 0], [0, 0, 0], 1, 1);
    p.add("c4", G.smoothBall, hatAt(0.36, 0.12, 0.295), [0, 0, 0], 0.088, 1);
  } else if (id === "santa") {
    p.add("c1", c.dome, [0, 0, 0], [0, 0, 0], 1, 1);
    p.add("c1", c.tail, [0, 0, 0], [0, 0, 0], 1, 1);
    p.add("c2", c.hatBand, [0, 0, 0], [0, 0, 0], [1.01, 1, 1.01], 1);
    p.add("c2", G.smoothBall, hatAt(0.36, 0.12, 0.295), [0, 0, 0], 0.092, 1);
    if (guest) {
      // 산타 손님: 턱과 볼을 감싸는 흰 수염 + 콧수염
      for (const [yaw, y, w, h] of [[0, -0.255, 0.13, 0.12], [-0.52, -0.215, 0.105, 0.105], [0.52, -0.215, 0.105, 0.105], [-1, -0.13, 0.085, 0.11], [1, -0.13, 0.085, 0.11]] as const) {
        const b = onHead(yaw, y, 0.335);
        p.add("c2", G.ball, b.pos, [0, b.rotY, 0], [w, h, 0.075], 1);
      }
      for (const s of [-1, 1]) {
        const b = onHead(s * 0.16, -0.095, d.headR + 0.012);
        p.add("c2", G.ball, b.pos, [0, b.rotY, s * 0.35], [0.066, 0.03, 0.03], 0.7);
      }
    }
  } else {
    p.add("c1", c.mask, [0, 0, 0], [0, 0, 0], 1, 1);
    p.add("c6", c.maskLining);
    p.add("c5", c.maskRim, [0, 0, 0], [0, 0, 0], 1, 0.8);
    c.antenna.forEach((a, i) => {
      p.add("c5", a, [0, 0, 0], [0, 0, 0], 1, 0.8);
      p.add("c4", G.smoothBall, [(i ? 1 : -1) * 0.265, 0.68, -0.022], [0, 0, 0], 0.062, 1);
    });
    for (const s of [-1, 1]) {
      // 탈에 그려진 크고 검은 눈(얼굴 구멍 바로 위). 고개를 돌리면 함께 돌아 보는 쪽이 읽힌다
      const e = onMask(s * 0.5, 0.95, MASK_R, s * 0.5);
      p.add("c3", G.smoothBall, e.pos, e.rot, [0.07, 0.105, 0.026], 0.6);
      const h = onMask(s * 0.5 - 0.09, 1.03, MASK_R + 0.024);
      p.add("white", G.ball, h.pos, h.rot, [0.02, 0.026, 0.008]);
    }
    // 뒤통수 점무늬
    for (const [yaw, el, r] of [[2.7, 0.35, 0.06], [-2.6, 0.1, 0.045], [2.95, -0.12, 0.035]] as const) {
      const s = onMask(yaw, el, MASK_R - 0.003);
      p.add("c5", G.smoothBall, s.pos, s.rot, [r, r, 0.012]);
    }
  }
}

/** 몸통. soul이면 다리 대신 꼬리로 이어지는 소복 모양에 의상 장식만 얹는다 */
export function costumeBody(d: Dress, id: CostumeId, extra: string, soul: boolean) {
  const { p, G, lod } = d;
  const c = C(lod);
  const tw = extra === "muscle" ? 1.28 : extra === "panda" ? 1.08 : 1;
  if (soul) {
    p.add("fade", G.soulRobe, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1]);
    p.line(G.robe, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1]);
  }
  if (id === "pajama") {
    if (soul) p.add("c2", c.soulStripe, [0, -0.005, 0], [0, 0, 0], [tw, 1, 1]);
    else {
      p.add("c1", c.shirtA, [0, 0, 0], [0, 0, 0], [tw, 1, 1]);
      p.add("c2", c.shirtB, [0, 0, 0], [0, 0, 0], [tw, 1, 1]);
      p.line(c.shirt, [0, 0, 0], [0, 0, 0], [tw, 1, 1]);
    }
    for (const s of [-1, 1]) p.add("c2", G.ball, [s * 0.075, 0.535, -0.135], [0.1, 0, s * 0.6], [0.095, 0.042, 0.06], 1);
    p.add("c2", G.band, [0, 0.56, 0.02], [Math.PI / 2 + 0.1, 0, 0], [0.62, 0.62, 1.4], 1);
    for (const y of [0.42, 0.31, 0.2]) p.add("c6", G.ball, [0, y, y > 0.4 ? -0.228 : -0.248], [0, 0, 0], 0.024);
    // 가슴 주머니의 달
    p.add("c4", G.ball, [0.115 * tw, 0.4, -0.203], [0, -0.45, 0], [0.036, 0.036, 0.014], 0.6);
  } else if (id === "santa") {
    if (!soul) p.add("c1", c.coat, [0, 0, 0], [0, 0, 0], [tw, 1, 1], 1);
    p.add("c2", c.furHem, [0, soul ? 0.085 : 0.128, 0], [0, 0, 0], [tw, 1, 1], 1);
    p.add("c2", c.furNeck, [0, 0.555, 0], [0, 0, 0], [tw, 1, 1], 1);
    p.add("c2", G.zip, [0, 0.345, -0.232], [0.05, 0, 0], [2.3, 1.05, 1.5]);
    p.add("c3", G.band, [0, 0.265, 0], [Math.PI / 2, 0, 0], [1.04 * tw, 1.04, 1.35], 1);
    p.add("c4", c.box, [0, 0.265, -0.262], [0, 0, 0], [0.105, 0.085, 0.03], 1);
    p.add("c3", c.box, [0, 0.265, -0.274], [0, 0, 0], [0.058, 0.042, 0.016]);
    if (extra !== "phoenix") {
      // 선물 자루(등 왼쪽: 고양이 꼬리는 오른쪽으로 휜다) + 입구로 삐져나온 선물
      p.add("c5", c.sack, [-0.15, 0.36, 0.355], [0.1, 0, 0.22], 1, 1);
      p.add("c7", c.sackTie, [-0.186, 0.51, 0.372], [0.1, 0, 0.22], 1, 0.7);
      p.add("c6", c.box, [-0.2, 0.605, 0.38], [0.2, 0.5, 0.35], [0.1, 0.1, 0.1], 0.8);
      p.add("c4", c.box, [-0.2, 0.605, 0.38], [0.2, 0.5, 0.35], [0.106, 0.106, 0.026]);
    }
  } else {
    if (!soul) p.add("c1", G.onesie, [0, -0.005, 0], [0, 0, 0], [1.05 * tw, 1, 1.05], 1);
    p.add("c2", G.smoothBall, [0, 0.33, -0.15], [0, 0, 0], [0.145 * tw, 0.155, 0.112]);
    p.add("c2", c.furNeck, [0, 0.545, 0], [0, 0, 0], [1.12 * tw, 1, 1.12], 1);
    // 등 지퍼와 점무늬
    p.add("c6", G.zip, [0, 0.35, soul ? 0.233 : 0.24], [-0.04, 0, 0], [0.8, 1.05, 1]);
    p.add("c4", G.ball, [0, 0.48, 0.242], [0, 0, 0], [0.022, 0.03, 0.014], 0.6);
    for (const [a, y, r] of [[2.35, 0.42, 0.05], [-2.4, 0.27, 0.058], [2.2, 0.2, 0.036]] as const)
      p.add("c5", G.smoothBall, [Math.sin(a) * 0.232 * tw, y, -Math.cos(a) * 0.232], [0, -a, 0], [r, r, 0.016]);
  }
  if (extra === "thug") {
    // 금목걸이: 목 뒤에서 가슴 앞으로 늘어진다
    p.add("acc", G.band, [0, 0.475, -0.04], [Math.PI / 2 - 0.42, 0, 0], [1, 1.05, 0.9], 0.6);
    p.add("acc", G.ball, [0, 0.345, -0.27], [0, 0, 0], [0.045, 0.052, 0.026], 1.15);
  }
  if (soul) return;
  if (extra === "cat") {
    p.add("top", G.tail, [0, 0.2, 0.2], [0, 0, 0], 1, 1);
    p.add("white", G.ball, [0.3, 0.71, 0.32], [0, 0, 0], 0.062, 1.15);
  }
  if (extra === "panda") p.add("top", G.ball, [0, 0.19, 0.27], [0, 0, 0], 0.07, 1.15);
}

/** 팔(어깨 원점). s는 근육 팔 배율 */
export function costumeArm(d: Dress, id: CostumeId, s: number) {
  const { p, G, lod } = d;
  const c = C(lod);
  if (id === "alien") {
    p.add("c1", c.sleeve, [0, 0, 0], [0, 0, 0], s, 1);
    p.add("c5", G.ball, [0, -0.205 * s, 0], [0, 0, 0], 0.076 * s, 1.14);
    return;
  }
  p.add("skin", G.ball, [0, -0.21 * s, 0], [0, 0, 0], 0.066 * s, 1.14);
  if (id === "pajama") {
    p.add("c1", c.sleeveA, [0, 0, 0], [0, 0, 0], s);
    p.add("c2", c.sleeveB, [0, 0, 0], [0, 0, 0], s);
    p.line(c.sleeve, [0, 0, 0], [0, 0, 0], s);
  } else {
    p.add("c1", c.sleeve, [0, 0, 0], [0, 0, 0], s, 1);
    p.add("c2", c.cuff, [0, -0.165 * s, 0], [0, 0, 0], s, 1);
  }
}

/** 다리와 신발(엉덩이 원점) */
export function costumeLeg(d: Dress, id: CostumeId) {
  const { p, G, lod } = d;
  const c = C(lod);
  if (id === "pajama") {
    p.add("c1", c.legA);
    p.add("c2", c.legB);
    p.line(c.leg);
    // 폭신한 슬리퍼 + 발등 방울
    p.add("c7", G.ball, [0, -0.218, -0.042], [0, 0, 0], [0.094, 0.052, 0.128], 1.12);
    p.add("c2", G.ball, [0, -0.182, -0.115], [0, 0, 0], 0.038, 1);
  } else if (id === "santa") {
    p.add("c1", G.leg, [0, 0, 0], [0, 0, 0], 1.04, 1);
    p.add("c3", c.boot, [0, -0.165, 0], [0, 0, 0], 1, 1);
    p.add("c2", c.bootFur, [0, -0.1, 0], [0, 0, 0], 1, 1);
    p.add("c3", G.ball, [0, -0.215, -0.04], [0, 0, 0], [0.09, 0.06, 0.122], 1.12);
  } else {
    p.add("c1", G.leg, [0, 0, 0], [0, 0, 0], 1.1, 1);
    p.add("c5", G.ball, [0, -0.213, -0.045], [0, 0, 0], [0.102, 0.062, 0.135], 1.12);
  }
}

/** 베개(왼손 원점 아래로 늘어뜨려 든다) */
export function costumePillow(d: Dress) {
  const { p, G, lod } = d;
  const c = C(lod);
  p.add("c5", c.pillow, [0, 0, 0], [0, 0, 0], 1, 1);
  for (const [x, y] of [[-0.075, 0.045], [0.07, 0.05], [0, -0.005], [-0.08, -0.055], [0.08, -0.05]])
    for (const s of [-1, 1]) p.add("c3", G.ball, [x, y, s * 0.052], [0, 0, 0], [0.021, 0.021, 0.012]);
}

/** 이 캐릭터가 베개를 드는지(왼손에 지팡이·홀이 있으면 들지 않는다) */
export const hasPillow = (id: CostumeId | undefined, extra: string | undefined) => id === "pajama" && extra !== "wizard" && extra !== "king";

