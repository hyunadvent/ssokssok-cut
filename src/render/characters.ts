import * as THREE from "three";
import type { Look } from "../game/Game";

/**
 * 2~2.5등신 로우폴리 툰 캐릭터. 공통 체형 하나에 파츠 메시와 색만 바꿔 조합한다.
 * glTF 리그 에셋이 준비되기 전까지 쓰는 절차적 버전이다(파츠 구성·색 규칙은 GDD와 같다).
 * 지오메트리는 전부 공유하고, 재질은 색상값별로 캐시해 드로우콜·메모리를 줄인다.
 */

export const SKIN = [0xffe0c4, 0xf5c9a3, 0xe0a97e, 0xb97c55, 0x8a5a3c];
export const HAIR = [0x2b2118, 0x5a3a22, 0xa0522d, 0xe8c07d, 0x9aa0a6, 0xd94f70];
export const BOTTOM = [0x2f3e5c, 0x3b3b3b, 0x6b4f3a, 0x8c8c8c, 0x1f5f5b, 0xc9b38f, 0x4a2c5e, 0x7a1f2b];

let gradient: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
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
export const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x1b1b24, side: THREE.BackSide });
export const OUTLINE_PLAYER = new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.BackSide });

// ── 공유 지오메트리 ──
const G = {
  head: new THREE.IcosahedronGeometry(0.3, 1),
  eye: new THREE.SphereGeometry(0.045, 6, 4),
  nose: new THREE.ConeGeometry(0.06, 0.14, 6),
  blush: new THREE.CircleGeometry(0.05, 8),
  arm: new THREE.CapsuleGeometry(0.06, 0.2, 2, 6),
  hand: new THREE.SphereGeometry(0.06, 6, 4),
  phone: new THREE.BoxGeometry(0.09, 0.15, 0.02),
  leg: new THREE.CapsuleGeometry(0.07, 0.12, 2, 6),
  tops: [
    new THREE.CylinderGeometry(0.2, 0.25, 0.36, 8), // 티셔츠
    new THREE.CylinderGeometry(0.22, 0.27, 0.38, 8), // 후드
    new THREE.BoxGeometry(0.42, 0.38, 0.3), // 재킷
    new THREE.CylinderGeometry(0.17, 0.32, 0.42, 8), // 원피스
    new THREE.CylinderGeometry(0.21, 0.24, 0.34, 6), // 니트
    new THREE.CylinderGeometry(0.22, 0.3, 0.46, 8), // 코트
  ],
  hood: new THREE.TorusGeometry(0.13, 0.05, 4, 8),
  bottoms: [
    new THREE.CylinderGeometry(0.24, 0.22, 0.16, 8), // 바지 허리
    new THREE.CylinderGeometry(0.25, 0.3, 0.18, 8), // 치마
    new THREE.CylinderGeometry(0.24, 0.24, 0.12, 8), // 반바지
    new THREE.CylinderGeometry(0.25, 0.25, 0.2, 8), // 와이드
  ],
  hairs: [
    new THREE.SphereGeometry(0.32, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), // 단발
    new THREE.SphereGeometry(0.33, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), // 장발 윗부분
    new THREE.SphereGeometry(0.31, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), // 짧은 머리
    new THREE.SphereGeometry(0.32, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), // 모자 겸용
    new THREE.SphereGeometry(0.32, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), // 올림머리
    new THREE.SphereGeometry(0.32, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), // 뾰족머리
  ],
  hairLong: new THREE.BoxGeometry(0.5, 0.42, 0.14),
  bun: new THREE.SphereGeometry(0.12, 6, 5),
  capBrim: new THREE.CylinderGeometry(0.2, 0.2, 0.03, 10, 1, false, 0, Math.PI),
  spike: new THREE.ConeGeometry(0.08, 0.2, 4),
  arrow: (() => {
    const s = new THREE.Shape();
    s.moveTo(0.16, 0);
    s.lineTo(-0.04, 0.12);
    s.lineTo(-0.04, 0.05);
    s.lineTo(-0.16, 0.05);
    s.lineTo(-0.16, -0.05);
    s.lineTo(-0.04, -0.05);
    s.lineTo(-0.04, -0.12);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  })(),
  shadow: new THREE.CircleGeometry(0.32, 12),
  ear: new THREE.SphereGeometry(0.1, 6, 4),
  tail: new THREE.CapsuleGeometry(0.04, 0.3, 2, 5),
};

const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false });
const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0x1b1b24 });
const ARROW_MAT = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthTest: false });
const ARROW_DIM_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthTest: false });
const ARROW_TELE_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false });
const PHONE_MAT = new THREE.MeshBasicMaterial({ color: 0x9fe3ff });
const BLUSH_MAT = new THREE.MeshBasicMaterial({ color: 0xff8a8a, transparent: true, opacity: 0.6 });

function withOutline(mesh: THREE.Mesh, scale: number, mat: THREE.Material): THREE.Mesh {
  const o = new THREE.Mesh(mesh.geometry, mat);
  o.scale.setScalar(scale);
  mesh.add(o);
  return mesh;
}

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group; // 몸통(흔들림)
  headPivot: THREE.Group; // 고개 회전
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  phone: THREE.Mesh;
  arrow: THREE.Mesh; // 머리 위 시선 화살표
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  topMesh: THREE.Mesh;
}

export interface PlayerSkin {
  id: string;
  skin: number;
  top: number;
  bottom: number;
  hair: number;
  extra?: "cat" | "panda" | "muscle";
}

export function buildCharacter(look: Look, topColors: number[], player?: PlayerSkin): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const outlineMat = player ? OUTLINE_PLAYER : OUTLINE;
  const ow = player ? 1.14 : 1.07; // 플레이어는 외곽선을 두껍게

  const skinC = player ? player.skin : SKIN[look.skin];
  const topC = player ? player.top : topColors[look.topColor % topColors.length];
  const botC = player ? player.bottom : BOTTOM[look.bottomColor];
  const hairC = player ? player.hair : HAIR[look.hairColor];

  const shadow = new THREE.Mesh(G.shadow, SHADOW_MAT);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  root.add(shadow);

  // 다리
  const legL = new THREE.Mesh(G.leg, toon(botC));
  legL.position.set(-0.1, 0.13, 0);
  const legR = new THREE.Mesh(G.leg, toon(botC));
  legR.position.set(0.1, 0.13, 0);
  body.add(legL, legR);

  const bottomIdx = player ? 0 : look.bottom;
  const bottom = withOutline(new THREE.Mesh(G.bottoms[bottomIdx], toon(botC)), ow, outlineMat);
  bottom.position.y = 0.3;
  body.add(bottom);

  const topIdx = player ? (player.extra === "muscle" ? 2 : 1) : look.top;
  const topMesh = withOutline(new THREE.Mesh(G.tops[topIdx], toon(topC)), ow, outlineMat);
  topMesh.position.y = 0.55;
  if (player?.extra === "muscle") topMesh.scale.set(1.35, 1.05, 1.2);
  body.add(topMesh);
  if (topIdx === 1) {
    const hood = new THREE.Mesh(G.hood, toon(topC));
    hood.position.set(0, 0.74, 0.14);
    hood.rotation.x = Math.PI / 2.4;
    body.add(hood);
  }

  // 팔
  const armMat = toon(player?.extra === "muscle" ? skinC : topC);
  const armL = new THREE.Mesh(G.arm, armMat);
  armL.position.set(-0.27, 0.55, 0);
  armL.rotation.z = 0.25;
  const armR = new THREE.Mesh(G.arm, armMat);
  armR.position.set(0.27, 0.55, 0);
  armR.rotation.z = -0.25;
  if (player?.extra === "muscle") {
    armL.scale.setScalar(1.6);
    armR.scale.setScalar(1.6);
    armL.position.x = -0.38;
    armR.position.x = 0.38;
  }
  const handL = new THREE.Mesh(G.hand, toon(skinC));
  handL.position.y = -0.16;
  armL.add(handL);
  const handR = new THREE.Mesh(G.hand, toon(skinC));
  handR.position.y = -0.16;
  armR.add(handR);
  body.add(armL, armR);

  const phone = new THREE.Mesh(G.phone, PHONE_MAT);
  phone.position.set(0, -0.2, -0.05);
  phone.visible = false;
  armR.add(phone);

  // 머리
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.98;
  body.add(headPivot);
  const head = withOutline(new THREE.Mesh(G.head, toon(skinC)), ow, outlineMat);
  head.scale.set(1, 0.95, 1);
  headPivot.add(head);

  // 얼굴은 -z(앞)를 본다. 코와 눈을 앞으로 치우쳐서 고개를 돌리면 옆에서 잘 보인다.
  const eyeL = new THREE.Mesh(G.eye, EYE_MAT);
  eyeL.position.set(-0.11, 0.02, -0.27);
  const eyeR = new THREE.Mesh(G.eye, EYE_MAT);
  eyeR.position.set(0.11, 0.02, -0.27);
  const nose = new THREE.Mesh(G.nose, toon(skinC));
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, -0.05, -0.33);
  const blushL = new THREE.Mesh(G.blush, BLUSH_MAT);
  blushL.position.set(-0.18, -0.07, -0.24);
  blushL.rotation.y = Math.PI + 0.5;
  const blushR = new THREE.Mesh(G.blush, BLUSH_MAT);
  blushR.position.set(0.18, -0.07, -0.24);
  blushR.rotation.y = Math.PI - 0.5;
  headPivot.add(eyeL, eyeR, nose, blushL, blushR);

  // 머리카락 / 테마 의상
  if (player?.extra === "cat" || player?.extra === "panda") {
    const earC = player.extra === "panda" ? 0x1b1b24 : player.top;
    for (const x of [-0.18, 0.18]) {
      const ear = withOutline(new THREE.Mesh(G.ear, toon(earC)), 1.12, outlineMat);
      ear.position.set(x, 0.25, 0.02);
      ear.scale.set(1, player.extra === "cat" ? 1.4 : 1, 0.6);
      headPivot.add(ear);
    }
    if (player.extra === "panda") {
      for (const x of [-0.11, 0.11]) {
        const patch = new THREE.Mesh(G.blush, toon(0x1b1b24));
        patch.position.set(x, 0.02, -0.285);
        patch.rotation.y = Math.PI;
        patch.scale.set(1.2, 1.5, 1);
        headPivot.add(patch);
      }
    } else {
      const tail = new THREE.Mesh(G.tail, toon(player.top));
      tail.position.set(0, 0.35, 0.28);
      tail.rotation.x = -0.9;
      body.add(tail);
    }
  } else {
    const hairIdx = player ? 2 : look.hair;
    const hm = toon(hairC);
    const hair = withOutline(new THREE.Mesh(G.hairs[hairIdx], hm), 1.05, outlineMat);
    hair.position.y = 0.02;
    hair.rotation.x = 0.25; // 뒤통수 쪽을 더 덮는다
    headPivot.add(hair);
    if (hairIdx === 1) {
      const back = new THREE.Mesh(G.hairLong, hm);
      back.position.set(0, -0.12, 0.2);
      headPivot.add(back);
    } else if (hairIdx === 3) {
      const brim = new THREE.Mesh(G.capBrim, hm);
      brim.position.set(0, 0.1, -0.2);
      brim.rotation.y = Math.PI / 2;
      headPivot.add(brim);
    } else if (hairIdx === 4) {
      const bun = new THREE.Mesh(G.bun, hm);
      bun.position.set(0, 0.3, 0.12);
      headPivot.add(bun);
    } else if (hairIdx === 5) {
      for (let i = 0; i < 5; i++) {
        const sp = new THREE.Mesh(G.spike, hm);
        const a = (i / 5) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 0.14, 0.3, Math.sin(a) * 0.14 + 0.04);
        sp.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
        headPivot.add(sp);
      }
    }
  }

  // 시선 화살표(머리 위). 얼굴 방향만으로 부족할 때를 위한 보조 표시.
  const arrow = new THREE.Mesh(G.arrow, ARROW_MAT);
  arrow.rotation.x = -Math.PI / 2.6;
  arrow.position.y = 1.48;
  arrow.renderOrder = 10;
  arrow.visible = !player;
  root.add(arrow);

  // 플레이어는 카메라에 가까워 크게 보이므로 조금 작게 둔다
  const s = player ? 0.9 : look.height;
  root.scale.setScalar(s);

  return { root, body, headPivot, armL, armR, phone, arrow, legL, legR, topMesh };
}

export const ARROW_GEO = G.arrow;
export const ARROW_MATS = { normal: ARROW_MAT, telegraph: ARROW_TELE_MAT, dim: ARROW_DIM_MAT };

export const PLAYER_SKINS: Record<string, PlayerSkin> = {
  basic: { id: "basic", skin: 0xffe0c4, top: 0x3182f6, bottom: 0x2b2d42, hair: 0x2b2118 },
  cat: { id: "cat", skin: 0xffe0c4, top: 0xf6a04d, bottom: 0xf6a04d, hair: 0xf6a04d, extra: "cat" },
  panda: { id: "panda", skin: 0xffffff, top: 0xffffff, bottom: 0x1b1b24, hair: 0x1b1b24, extra: "panda" },
  muscle: { id: "muscle", skin: 0x6cc24a, top: 0x7b3fa0, bottom: 0x7b3fa0, hair: 0x234d20, extra: "muscle" },
};
