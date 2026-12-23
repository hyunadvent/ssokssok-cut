import * as THREE from "three";
import { setExpression, setLod, tickRig, toon, type CharacterRig } from "./characters";
import { buildMeteor } from "./escapeProps";
import { canvasTex, glow } from "./scenery";

/**
 * 스테이지3 끝 → 스테이지4 시네마컷: 우주선 탑승 → 발사 → 지구를 떠남 → 화성 접근 → 착륙 → 내려서 기지 줄 발견.
 * 게임 장면과 따로 둔 작은 장면이다. World가 이것이 있는 동안 게임 장면 대신 그린다.
 * 화면이 세로로 길어 좌우가 좁으므로 볼거리는 가운데 세로로 놓는다.
 */

/** 장면이 바뀌는 시각(초) */
const CUT = { launch: 3.4, space: 7.4, mars: 10.6, land: 12.8, out: 15.6 } as const;
export const TRIP_SEC = 18.6;
/** 자막 [시각, 글] (빈 글이면 자막을 지운다) */
export const TRIP_CAPTIONS: [number, string][] = [
  [0.3, "드디어 우주선에 타요!"],
  [3.5, "3… 2… 1…"],
  [4.9, "발사!"],
  [7.6, "안녕, 지구야…"],
  [10.8, "7개월 뒤, 화성"],
  [13.0, "곧 착륙합니다"],
  [15.9, "화성 기지다! …그런데 또 줄이에요?"],
];
/** 소리 [시각, 이름] */
export const TRIP_SOUNDS: [number, "door" | "launch" | "twinkle" | "landing"][] = [
  [2.7, "door"],
  [4.4, "launch"],
  [7.6, "twinkle"],
  [10.8, "twinkle"],
  [13.0, "landing"],
  [15.7, "door"],
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const k = clamp(v);
  return k * k * (3 - 2 * k);
};
/** a초에서 b초 사이 진행(0~1, 부드럽게) */
const seg = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

function planetTexture(mars: boolean): THREE.CanvasTexture {
  return canvasTex(512, 256, (x, W, H) => {
    let s = mars ? 77 : 42;
    const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    x.fillStyle = mars ? "#d8683c" : "#3a8ae8";
    x.fillRect(0, 0, W, H);
    const blob = (cx: number, cy: number, rx: number, ry: number, c: string) => {
      x.fillStyle = c;
      for (const dx of [-W, 0, W]) {
        x.beginPath();
        x.ellipse(cx + dx, cy, rx, ry, 0.3, 0, Math.PI * 2);
        x.fill();
      }
    };
    if (mars) {
      for (let k = 0; k < 22; k++) blob(r() * W, r() * H, 20 + r() * 60, 8 + r() * 18, k % 2 ? "#b9522c" : "#ea8a58");
      for (let k = 0; k < 26; k++) {
        const cx = r() * W;
        const cy = 30 + r() * (H - 60);
        const q = 4 + r() * 12;
        blob(cx, cy, q, q, "#9a4224");
        blob(cx + 1.5, cy + 2, q * 0.75, q * 0.75, "#c86038");
      }
    } else {
      for (let k = 0; k < 9; k++) {
        const cx = r() * W;
        const cy = 50 + r() * (H - 100);
        for (let j = 0; j < 5; j++) blob(cx + (r() - 0.5) * 60, cy + (r() - 0.5) * 50, 14 + r() * 26, 10 + r() * 20, j % 2 ? "#5ac85a" : "#48b050");
      }
      for (let k = 0; k < 16; k++) blob(r() * W, r() * H, 20 + r() * 40, 4 + r() * 6, "rgba(255,255,255,0.75)");
    }
    // 극지방
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, W, mars ? 12 : 18);
    x.fillRect(0, H - (mars ? 10 : 18), W, 18);
  });
}

export interface MarsTrip {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  readonly t: number;
  update(dt: number): void;
  dispose(): void;
}

/** hero: 플레이어와 같은 모습, crowd: 배웅하는 사람들과 화성에 먼저 와 줄 선 사람들(앞 절반/뒤 절반으로 나눠 쓴다) */
export function buildMarsTrip(hero: CharacterRig, crowd: CharacterRig[]): MarsTrip {
  const scene = new THREE.Scene();
  const bg = new THREE.Color(0x2a2040);
  scene.background = bg;
  const camera = new THREE.PerspectiveCamera(44, 0.5, 0.1, 400);
  const hemi = new THREE.HemisphereLight(0xffd8c0, 0x4a3a58, 1.6);
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.5);
  sun.position.set(6, 12, 10);
  scene.add(hemi, sun, camera);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const own = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const box = own(new THREE.BoxGeometry(1, 1, 1));
  const cyl = own(new THREE.CylinderGeometry(1, 1, 1, 24));
  const cone = own(new THREE.ConeGeometry(1, 1, 24));
  const ball = own(new THREE.SphereGeometry(1, 32, 20));
  const disc = own(new THREE.CircleGeometry(1, 32));
  const lineMat = mat(new THREE.MeshBasicMaterial({ color: 0x2a1c2c, side: THREE.BackSide }));
  const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material | number, pos: [number, number, number], sc: [number, number, number], rot: [number, number, number] = [0, 0, 0], line = 0) => {
    const o = new THREE.Mesh(g, typeof m === "number" ? toon(m) : m);
    o.position.set(...pos);
    o.scale.set(...sc);
    o.rotation.set(...rot);
    if (line) {
      const l = new THREE.Mesh(g, lineMat);
      l.scale.set(1 + line / sc[0], 1 + line / sc[1], 1 + line / sc[2]);
      o.add(l);
    }
    p.add(o);
    return o;
  };
  const addGlow = (p: THREE.Object3D, color: number, size: number, y = 0) => {
    const s = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: glow(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    s.scale.setScalar(size);
    s.position.y = y;
    p.add(s);
    return s;
  };

  // ── 우주선 방주 1호(첫 장면에 보이던 그 우주선: 흰 몸통·붉은 머리와 날개·둥근 창). 원점 = 착륙 다리 바닥 ──
  const ship = new THREE.Group();
  const hull = own(new THREE.LatheGeometry([[0, 1.1], [1.25, 1.1], [1.6, 2.2], [1.75, 4.2], [1.6, 6.4], [1.25, 7.8]].map(([r, y]) => new THREE.Vector2(r, y)), 32));
  add(ship, hull, 0xf4f6fa, [0, 0, 0], [1, 1, 1], [0, 0, 0], 0.05);
  const nose = own(new THREE.LatheGeometry([[1.27, 7.7], [1.05, 8.6], [0.6, 9.6], [0, 10.4]].map(([r, y]) => new THREE.Vector2(r, y)), 32));
  add(ship, nose, 0xe8483c, [0, 0, 0], [1, 1, 1], [0, 0, 0], 0.05);
  add(ship, cyl, 0xe8483c, [0, 5.9, 0], [1.68, 0.28, 1.68]);
  add(ship, cyl, 0x4a4e5c, [0, 0.95, 0], [0.95, 0.5, 0.95], [0, 0, 0], 0.05);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3 + Math.PI / 6;
    const fin = new THREE.Group();
    fin.rotation.y = a;
    add(fin, box, 0xe8483c, [0, 1.6, 1.75], [0.2, 2.1, 0.95], [-0.35, 0, 0], 0.05);
    add(fin, cyl, 0x4a4e5c, [0, 0.45, 2.15], [0.1, 0.7, 0.1]);
    add(fin, cyl, 0x4a4e5c, [0, 0.1, 2.15], [0.34, 0.2, 0.34], [0, 0, 0], 0.04);
    ship.add(fin);
  }
  add(ship, cyl, 0xffc23a, [0, 6.75, 1.48], [0.5, 0.16, 0.5], [Math.PI / 2 - 0.2, 0, 0], 0.03);
  add(ship, cyl, mat(new THREE.MeshBasicMaterial({ color: 0x9fe8ff })), [0, 6.76, 1.53], [0.38, 0.16, 0.38], [Math.PI / 2 - 0.2, 0, 0]);
  // 출입문: 안쪽 따뜻한 빛 + 옆으로 미끄러지는 문짝
  add(ship, box, 0xffc23a, [0, 2.55, 1.62], [1.2, 1.9, 0.12]);
  add(ship, box, mat(new THREE.MeshBasicMaterial({ color: 0xffe2a0 })), [0, 2.5, 1.66], [0.98, 1.7, 0.08]);
  const door = add(ship, box, 0xd4d8e2, [0, 2.5, 1.74], [1.02, 1.74, 0.08], [0, 0, 0], 0.03);
  // 분사 불꽃
  const flame = new THREE.Group();
  flame.position.y = 0.8;
  const fo = add(flame, cone, mat(new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, depthWrite: false })), [0, -1.6, 0], [0.8, 3.2, 0.8], [Math.PI, 0, 0]);
  const fi = add(flame, cone, mat(new THREE.MeshBasicMaterial({ color: 0xfff0a0 })), [0, -0.9, 0], [0.45, 1.8, 0.45], [Math.PI, 0, 0]);
  addGlow(flame, 0xffa040, 6, -1);
  ship.add(flame);
  // 문에서 땅까지 내려오는 발판
  const ramp = new THREE.Group();
  ramp.position.set(0, 1.62, 1.75);
  ramp.rotation.x = 0.42;
  add(ramp, box, 0x8a90a0, [0, 0, 1.98], [1.1, 0.12, 3.96], [0, 0, 0], 0.03);
  for (const sd of [-1, 1]) add(ramp, box, 0xffc23a, [sd * 0.55, 0.08, 1.98], [0.08, 0.12, 3.96]);
  ship.add(ramp);
  scene.add(ship);

  // ── 지구 발사장 ──
  const pad = new THREE.Group();
  add(pad, disc, 0x5c5a68, [0, -0.02, 0], [120, 120, 1], [-Math.PI / 2, 0, 0]);
  add(pad, disc, 0x8a8c98, [0, 0, 0], [6, 6, 1], [-Math.PI / 2, 0, 0]);
  add(pad, disc, 0xffc83c, [0, 0.01, 0], [4.4, 4.4, 1], [-Math.PI / 2, 0, 0]);
  add(pad, disc, 0x74767f, [0, 0.02, 0], [4.0, 4.0, 1], [-Math.PI / 2, 0, 0]);
  // 정비탑
  for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) add(pad, box, 0xffb02e, [3.5 + dx, 5.5, -1.2 + dz], [0.16, 11, 0.16]);
  for (let y = 1; y < 11; y += 1.4) add(pad, box, 0xffb02e, [3.5, y, -1.2], [1.2, 0.14, 1.2]);
  for (let i = -6; i <= 6; i++) add(pad, cone, i % 2 ? 0x3e3258 : 0x4c3e68, [i * 13, 4, -60 - Math.abs(i) * 2], [13, 14 + Math.abs(Math.sin(i * 2.3)) * 12, 9]);
  const meteors = [0, 1, 2].map((i) => {
    const m = buildMeteor(1.1 + i * 0.35);
    pad.add(m.root);
    return m;
  });
  scene.add(pad);

  // ── 우주 ──
  const space = new THREE.Group();
  const starPos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 220;
    starPos.set([Math.sin(a) * 160, y, -Math.abs(Math.cos(a)) * 160 - 10], i * 3);
  }
  const starGeo = own(new THREE.BufferGeometry());
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, mat(new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false })));
  stars.frustumCulled = false;
  space.add(stars);
  const planet = (mars: boolean, halo: number) => {
    const map = planetTexture(mars);
    texs.push(map);
    const g = new THREE.Group();
    const m = add(g, ball, mat(new THREE.MeshToonMaterial({ map, gradientMap: toon(0xffffff).gradientMap })), [0, 0, 0], [1, 1, 1], [0.2, 0, 0.25]);
    addGlow(g, halo, 3.1).renderOrder = -1;
    space.add(g);
    return { g, m };
  };
  const earth = planet(false, 0x5aa8ff);
  const mars = planet(true, 0xff8a5a);
  const killer = buildMeteor(1.6);
  space.add(killer.root);
  scene.add(space);

  // ── 화성 땅 ──
  const land = new THREE.Group();
  add(land, disc, 0xc8703f, [0, -0.02, 0], [160, 160, 1], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 14; i++) {
    const a = i * 1.37;
    add(land, ball, i % 2 ? 0xb8623a : 0xd88450, [Math.sin(a) * (14 + i * 2), -0.6, -16 - i * 3.4], [7 + (i % 4) * 2, 1.6 + (i % 3), 5]);
  }
  for (let i = 0; i < 16; i++) {
    const s = 0.16 + (i % 4) * 0.12;
    add(land, ball, 0x9a4e30, [(i % 2 ? 1 : -1) * (2.6 + ((i * 7) % 9) * 0.5), s * 0.4, 9 - i * 1.1], [s * 1.3, s, s]);
  }
  // 멀리 기지: 큰 돔 셋 + 깃대 간판
  const lit = mat(new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
  for (const [x, z, R] of [[-1.2, -26, 4.4], [5.4, -28, 3.2], [-7.4, -29, 3.0]] as const) {
    add(land, ball, 0xf0f2f6, [x, 0, z], [R, R * 0.92, R], [0, 0, 0], 0.08);
    add(land, cyl, 0xff8a3c, [x, 0.5, z], [R * 1.01, 0.3, R * 1.01]);
    for (const d of [-0.5, 0, 0.5]) add(land, ball, lit, [x + Math.sin(d) * R * 0.92, R * 0.42, z + Math.cos(d) * R * 0.82], [0.36, 0.36, 0.2]);
  }
  scene.add(land);

  // ── 사람들 ──
  const half = Math.ceil(crowd.length / 2);
  crowd.forEach((r, i) => {
    if (i < half) {
      // 발판 양옆에서 배웅(우주선 쪽으로 가는 주인공을 본다)
      const s = i % 2 ? 1 : -1;
      r.root.position.set(s * (1.55 + (i % 3) * 0.12), 0, 6.4 + Math.floor(i / 2) * 1.05);
      r.root.rotation.y = s * 1.1;
      pad.add(r.root);
    } else {
      // 화성 기지 앞 줄(기지를 보고 선 뒷모습)
      r.root.position.set(-1.2, 0, -7 - (i - half) * 1.5);
      land.add(r.root);
    }
    setLod(r, 1);
  });
  const shadow = mat(new THREE.MeshBasicMaterial({ color: 0x1a1020, transparent: true, opacity: 0.28, depthWrite: false }));
  const spot = add(scene, disc, shadow, [0, 0.03, 0], [0.34, 0.34, 1], [-Math.PI / 2, 0, 0]);
  for (const r of crowd) add(r.root, disc, shadow, [0, 0.03, 0], [0.34, 0.34, 1], [-Math.PI / 2, 0, 0]);
  scene.add(hero.root);

  // ── 연기·먼지: 공 하나씩 부풀며 사라진다 ──
  const puffs = Array.from({ length: 36 }, (_, i) => {
    const m = add(scene, ball, mat(new THREE.MeshToonMaterial({ color: 0xffffff, transparent: true, depthWrite: false, gradientMap: toon(0xffffff).gradientMap })), [0, -50, 0], [1, 1, 1]);
    m.visible = false;
    return { m, t: 1, life: 1, v: new THREE.Vector3(), i };
  });
  const puff = (x: number, y: number, z: number, out: number, up: number, size: number, color: number) => {
    const p = puffs.find((q) => q.t >= 1);
    if (!p) return;
    const a = Math.random() * Math.PI * 2;
    p.t = 0;
    p.life = 0.9 + Math.random() * 0.7;
    p.v.set(Math.sin(a) * out, up * (0.5 + Math.random()), Math.cos(a) * out);
    p.m.position.set(x + Math.sin(a) * 0.8, y, z + Math.cos(a) * 0.8);
    p.m.userData.size = size * (0.7 + Math.random() * 0.6);
    (p.m.material as THREE.MeshToonMaterial).color.setHex(color);
    p.m.visible = true;
  };

  // ── 장면이 바뀔 때 잠깐 어두워지는 막 ──
  const veilMat = mat(new THREE.MeshBasicMaterial({ color: 0x07060f, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  const veil = new THREE.Mesh(own(new THREE.PlaneGeometry(4, 4)), veilMat);
  veil.position.z = -0.5;
  veil.renderOrder = 999;
  camera.add(veil);

  let t = 0;
  let puffT = 0;
  const look = new THREE.Vector3();
  const run = (on: boolean) => {
    const a = on ? Math.sin(t * 17) * 0.95 : 0;
    hero.legL.rotation.x = a;
    hero.legR.rotation.x = -a;
    hero.armL.rotation.set(-a * 0.8, 0, -0.35);
    hero.armR.rotation.set(a * 0.8, 0, 0.35);
    return on ? Math.abs(Math.sin(t * 17)) * 0.07 : 0;
  };
  const cheer = (r: CharacterRig, ph: number) => {
    const w = Math.sin(t * 9 + ph) * 0.3;
    r.armL.rotation.set(0, 0, -2.5 - w);
    r.armR.rotation.set(0, 0, 2.5 + w);
  };
  /** 발판 위 높이(z는 우주선 기준) */
  const rampY = (z: number) => clamp((5.36 - z) / 3.6) * 1.68;

  function update(dt: number) {
    t += dt;
    const onPad = t < CUT.space;
    const onLand = t >= CUT.land;
    pad.visible = onPad;
    space.visible = !onPad && !onLand;
    land.visible = onLand;
    tickRig(hero, dt);
    for (const r of crowd) if (r.root.parent?.visible) tickRig(r, dt);

    let burn = 0;
    let shake = 0;
    let doorOpen = 0;
    let heroY = -100;
    const hp = hero.root.position;
    ship.rotation.set(0, 0, 0);
    ship.scale.setScalar(1);

    if (t < CUT.launch) {
      // 1) 배웅받으며 발판을 뛰어올라 문으로 들어간다
      bg.setHex(0x3a2848);
      const k = clamp((t - 0.2) / 2.4);
      const z = 12.6 + (1.7 - 12.6) * k;
      doorOpen = 1 - seg(t, 2.7, 3.1);
      ship.position.set(0, 0, 0);
      heroY = z > 1.75 || t < 2.65 ? rampY(z) + run(k < 1) : -100;
      hp.set(0, heroY, z);
      hero.root.rotation.y = 0;
      crowd.slice(0, half).forEach((r, i) => cheer(r, i));
      const e = seg(t, 0, 3.4);
      camera.position.set(1.5 - e * 0.9, 3.0 + e * 0.6, 18.4 - e * 3.4);
      look.set(0, 2.5 + e * 0.9, 0);
    } else if (t < CUT.space) {
      // 2) 점화 → 연기 → 솟아오름
      bg.setHex(0x3a2848);
      const lift = Math.max(0, t - 5.0);
      const y = lift * lift * 2.6;
      burn = seg(t, 4.4, 4.9);
      ship.position.set((Math.random() - 0.5) * 0.06 * burn, y, 0);
      shake = burn * (0.16 - Math.min(0.1, y * 0.004));
      const e = seg(t, 5.2, 7.2);
      camera.position.set(4.2, 2.2 + e * 3, 25);
      look.set(0, 5.2 + Math.max(0, y - 1.5) * 0.92, 0);
      if (burn > 0.2 && y < 14 && (puffT -= dt) <= 0) {
        puffT = 0.035;
        puff(0, 0.5, 0, 4.4, 0.9, 1.3, Math.random() < 0.3 ? 0xffd0a0 : 0xf4f0f4);
      }
      crowd.slice(0, half).forEach((r, i) => cheer(r, i));
    } else if (t < CUT.mars) {
      // 3) 멀어지는 지구. 거대 운석이 지구 쪽으로 스쳐 간다
      bg.setHex(0x0a0a22);
      const k = (t - CUT.space) / (CUT.mars - CUT.space);
      burn = 0.8;
      earth.g.visible = true;
      mars.g.visible = false;
      killer.root.visible = true;
      earth.g.position.set(-3 - k * 2, -9 - k * 7, -26 - k * 34);
      earth.g.scale.setScalar(11);
      earth.m.rotation.y = t * 0.12;
      killer.root.position.set(15 - k * 24, 17 - k * 24, -24 - k * 16);
      ship.position.set(-1.5 + k * 3.2, -5.6 + k * 5.6, 0);
      ship.rotation.set(-0.3, t * 0.25, -0.32);
      camera.position.set(0, 0, 25);
      look.set(0, 0, 0);
    } else if (t < CUT.land) {
      // 4) 화성이 커진다
      bg.setHex(0x120a1e);
      const k = (t - CUT.mars) / (CUT.land - CUT.mars);
      burn = 0.7;
      earth.g.visible = killer.root.visible = false;
      mars.g.visible = true;
      mars.g.position.set(0.6, 5.5, -46 + k * 22);
      mars.g.scale.setScalar(12);
      mars.m.rotation.y = t * 0.1;
      const s = 1 - k * 0.72;
      ship.scale.setScalar(s);
      ship.position.set(-1.8 + k * 1.8, -10 + k * 12, -k * 6);
      ship.rotation.set(-0.75, 0.3, -0.12);
      camera.position.set(0, 0, 25);
      look.set(0, 0, 0);
    } else if (t < CUT.out) {
      // 5) 꼬리부터 내려앉는다(닿을 때 살짝 눌렸다 펴진다)
      bg.setHex(0xe8a878);
      const k = clamp((t - CUT.land) / 1.9);
      const y = 17 * (1 - k) * (1 - k);
      burn = 1 - seg(t, 14.6, 14.9);
      ship.position.set(0, y, 0);
      ship.rotation.z = Math.sin(t * 3) * 0.04 * (1 - k);
      const sq = clamp((t - 14.65) / 0.5);
      ship.scale.set(1 + Math.sin(sq * Math.PI) * 0.06, 1 - Math.sin(sq * Math.PI) * 0.07, 1 + Math.sin(sq * Math.PI) * 0.06);
      if (t > 14.65) shake = 0.14 * (1 - sq);
      camera.position.set(3.4, 2.4, 25);
      look.set(0, 5 + y * 0.35, 0);
      if (burn > 0.05 && y < 9 && (puffT -= dt) <= 0) {
        puffT = 0.04;
        puff(0, 0.3, 0, 5.2, 0.5, 1.1, Math.random() < 0.5 ? 0xe8a878 : 0xd08a5a);
      }
    } else {
      // 6) 문이 열리고 내려와, 돌아서서 기지 앞 줄을 본다(카메라가 우주선 옆을 돌아 기지 쪽으로)
      bg.setHex(0xe8a878);
      doorOpen = seg(t, 15.7, 16.0);
      const k = clamp((t - 15.95) / 1.1);
      // 우주선은 왼쪽 뒤로 비켜 세워 기지와 줄이 가운데로 보이게 한다. 주인공은 우주선 문에서 앞으로 걸어 나온다
      ship.position.set(-5.2, 0, 1.5);
      ship.rotation.y = 0.95;
      const d = 1.9 + k * 4.6;
      heroY = rampY(d) + run(k > 0 && k < 1);
      hp.set(-5.2 + Math.sin(0.95) * d, k > 0 ? heroY : -100, 1.5 + Math.cos(0.95) * d);
      if (k <= 0) heroY = -100;
      hero.root.rotation.y = k < 1 ? 0.95 + Math.PI : 0.95 + Math.PI - seg(t, 17.05, 17.3) * (0.95 + Math.PI);
      if (k >= 1 && t > 17.3) {
        cheer(hero, 0);
        hp.y = heroY = Math.abs(Math.sin((t - 17.3) * 8)) * 0.28;
        if (hero.state.expr !== "happy") setExpression(hero, "happy", 9);
      }
      const e = seg(t, 15.6, 17.6);
      camera.position.set(0.6 - e * 0.5, 3.6 - e * 0.6, 17.4 - e * 3.4);
      look.set(-0.7, 2.0 + e * 0.3, -6);
    }

    hero.root.visible = heroY > -50;
    spot.visible = hero.root.visible;
    spot.position.set(hp.x, (t < CUT.launch ? rampY(hp.z) : 0) + 0.05, hp.z);
    door.position.x = doorOpen * 1.0;
    door.visible = doorOpen < 0.95;
    // 발판은 문이 닫히면 접힌다
    ramp.visible = doorOpen > 0.02;
    ramp.scale.z = Math.max(0.05, doorOpen);
    flame.visible = burn > 0.02;
    const f = burn * (1 + Math.sin(t * 47) * 0.12);
    flame.scale.set(0.8 + burn * 0.3, f, 0.8 + burn * 0.3);
    fo.rotation.y = t * 7;
    fi.rotation.y = -t * 9;
    meteors.forEach((m, i) => {
      const p = (t * 0.28 + i / 3) % 1;
      m.root.position.set(16 - i * 9 - p * 16, 34 - p * 34, -34 - i * 6);
      m.update(dt);
    });
    killer.update(dt);
    for (const p of puffs) {
      if (p.t >= 1) continue;
      p.t += dt / p.life;
      p.m.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - Math.min(0.9, dt * 1.6));
      p.m.scale.setScalar((p.m.userData.size as number) * (0.4 + p.t * 1.3));
      (p.m.material as THREE.MeshToonMaterial).opacity = 0.95 * (1 - p.t * p.t);
      // 다른 장면으로 넘어가면 남은 연기를 지운다
      if (p.t >= 1 || space.visible) {
        p.t = 1;
        p.m.visible = false;
      }
    }
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    camera.lookAt(look);
    let dim = 0;
    for (const c of Object.values(CUT)) dim = Math.max(dim, 1 - Math.abs(t - c) / 0.2);
    veilMat.opacity = clamp(dim);
  }
  update(0);

  return {
    scene,
    camera,
    get t() {
      return t;
    },
    update,
    dispose() {
      for (const m of meteors) m.dispose();
      killer.dispose();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const x of texs) x.dispose();
      scene.clear();
    },
  };
}

/** 화성 줄 첫 장면의 지평선: 붉은 언덕 사이 큰 기지 돔과 관제탑. 원점 = 바닥 가운데, 줄 쪽은 +z */
export function buildMarsHorizon(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    g.add(o);
  };
  // 부르는 쪽이 메시마다 지오메트리·재질을 해제하므로 toon 공유 재질은 복제해 쓴다
  const flat = (color: number) => new THREE.MeshBasicMaterial({ color, fog: false });
  const cel = (color: number) => {
    const m = toon(color).clone();
    m.fog = false;
    return m;
  };
  const ball = () => new THREE.SphereGeometry(1, 28, 16);
  const cyl = () => new THREE.CylinderGeometry(1, 1, 1, 24);
  for (let i = -5; i <= 5; i++) {
    add(ball(), flat(0xc47e58), i * 15 + 4, -2, -16, 15, 9 + Math.abs(Math.sin(i * 2.1)) * 7, 6);
    if (Math.abs(i) > 1) add(ball(), flat(0xb0643e), i * 12, -2, -4, 11, 6 + Math.abs(Math.cos(i * 1.7)) * 4, 5);
  }
  for (const [x, R, c] of [[0, 7.5, 0x3a8cff], [-11, 5, 0xff8a3c], [11.5, 5.4, 0xff8a3c]] as const) {
    add(ball(), cel(0xf0f2f6), x, 0, -6, R, R * 0.95, R);
    add(cyl(), cel(c), x, 0.9, -6, R * 1.01, 0.6, R * 1.01);
    for (const a of [-0.75, -0.25, 0.25, 0.75]) add(ball(), flat(0xffe2a0), x + Math.sin(a) * R * 0.9, R * 0.42, -6 + Math.cos(a) * R * 0.86, 0.62);
  }
  // 정문 불빛과 관제탑
  add(new THREE.BoxGeometry(1, 1, 1), flat(0xbdf4ff), 0, 1.8, 1.7, 2.8, 3.6, 0.3);
  add(cyl(), cel(0xe0e4ec), 6.2, 7, -9, 0.8, 14, 0.8);
  add(cyl(), flat(0x6ae8ff), 6.2, 14, -9, 2, 0.9, 2);
  add(cyl(), cel(0xf0f2f6), 6.2, 14.8, -9, 2.3, 0.5, 2.3);
  add(ball(), flat(0xff4a3a), 6.2, 16.2, -9, 0.4);
  return g;
}

/** 화성 기지 입장 안내 전광판: 정원이 정해져 있어 다 못 들어간다는 것을 알린다. 원점 = 바닥 가운데, 화면은 +z를 본다 */
export function buildCapacityBoard(): { root: THREE.Group; update(dt: number): void; dispose(): void } {
  const root = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const put = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const o = new THREE.Mesh(box, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    root.add(o);
    return o;
  };
  for (const s of [-1, 1]) put(toon(0x8a90a0), s * 2.1, 0.6, -0.05, 0.24, 1.2, 0.24);
  put(toon(0xeef0f4), 0, 2.7, -0.06, 6.1, 3.5, 0.28);
  put(toon(0xff8a3c), 0, 4.5, -0.02, 6.2, 0.16, 0.34);
  const tex = canvasTex(1024, 560, (x, W, H) => {
    x.fillStyle = "#101c38";
    x.fillRect(0, 0, W, H);
    x.textAlign = "center";
    x.textBaseline = "middle";
    const font = (px: number) => (x.font = `700 ${px}px 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif`);
    x.fillStyle = "#2a9ad8";
    x.fillRect(0, 0, W, 112);
    x.fillStyle = "#ffffff";
    font(64);
    x.fillText("화성 기지 입장 안내", W / 2, 60);
    x.fillStyle = "#ffd84a";
    font(118);
    x.fillText("정원 1,000명", W / 2, 208);
    x.fillStyle = "#cfe6ff";
    font(58);
    x.fillText("지금 대기 2,000명", W / 2, 326);
    x.fillStyle = "#e0402e";
    x.fillRect(0, H - 150, W, 150);
    x.fillStyle = "#ffffff";
    font(56);
    x.fillText("자리가 차면 문을 닫아요!", W / 2, H - 74);
  });
  const screen = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  put(screen, 0, 2.7, 0.09, 5.7, 3.12, 0.02);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xff4a3a });
  const lamps = [-1, 1].map((s) => put(lamp, s * 2.7, 4.7, 0, 0.26, 0.26, 0.26));
  let t = 0;
  return {
    root,
    update(dt) {
      t += dt;
      lamps[0].visible = Math.sin(t * 6) > 0;
      lamps[1].visible = !lamps[0].visible;
      screen.color.setScalar(0.96 + Math.sin(t * 23) * 0.04);
    },
    dispose() {
      root.removeFromParent();
      box.dispose();
      tex.dispose();
      screen.dispose();
      lamp.dispose();
    },
  };
}
