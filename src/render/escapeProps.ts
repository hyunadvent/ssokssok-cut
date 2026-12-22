import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { OUTLINE, lineGeo, toon } from "./characters";
import { FONT, canvasTex, fitText, glow, rrect } from "./scenery";

/**
 * 2스테이지 끝 ~ 3스테이지(지구 탈출) 연출 소품.
 * - buildYeomra: 심판대 뒤에 앉은 거대한 염라대왕(환생 연출 포함)
 * - buildMeteor: 불꼬리를 단 운석(하늘의 거대 운석 / 줄 옆에 떨어지는 작은 운석)
 * - buildNewsTV: "거대 운석 충돌" 속보가 나오는 거리 대형 전광판
 *
 * 성능: 단색 부품은 정점 색으로 구워 뼈대(움직이는 묶음)마다 몸 1콜 + 외곽선 1콜로 합친다.
 * 원본 지오메트리는 모듈에서 한 번만 만들어 공유한다(외곽선 캐시 lineGeo가 늘어나지 않게).
 * scenery.ts는 이 파일보다 늦게 초기화될 수 있으므로 scenery 값은 함수 안에서만 쓴다.
 */

type V3 = [number, number, number];

// ───────── 공유 지오메트리·재질 ─────────

const lathe = (pts: number[][], seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

let geoCache: ReturnType<typeof makeGeo> | null = null;
function makeGeo() {
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    ball: new THREE.SphereGeometry(1, 16, 12),
    ballLo: new THREE.SphereGeometry(1, 10, 7),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
    cylLo: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 12),
    torus: new THREE.TorusGeometry(1, 0.08, 6, 28),
    capsule: new THREE.CapsuleGeometry(1, 4, 3, 8),
    disc: new THREE.CircleGeometry(1, 24),
    plane: new THREE.PlaneGeometry(1, 1),
    /** 염라대왕 곤룡포 몸통(앉은 자세. 아래쪽은 책상 뒤에 숨는다) */
    robe: lathe([[0, 1.1], [1.25, 1.1], [1.42, 1.5], [1.46, 2.3], [1.4, 2.9], [1.22, 3.3], [0.86, 3.6], [0, 3.72]], 26),
    /** 넓은 소매(어깨에서 아래로, 끝이 넓다) */
    sleeve: new THREE.CylinderGeometry(0.34, 0.54, 1.45, 14).translate(0, -0.78, 0),
    /** 수염: 위가 넓고 아래로 뾰족해지는 물방울(원점 = 턱) */
    beard: lathe([[0, -1.3], [0.2, -1.08], [0.4, -0.66], [0.52, -0.26], [0.5, 0.0], [0, 0.06]], 16),
    /** 익선관 정수리 덮개(머리 중심 기준, 단위 반지름) */
    hatCap: new THREE.SphereGeometry(1, 26, 10, 0, Math.PI * 2, 0, Math.PI * 0.36),
    /** 웃는 입(∪) */
    smile: new THREE.TorusGeometry(0.16, 0.035, 6, 14, Math.PI),
    /** 등롱 종이 통 */
    lampPaper: lathe([[0, -0.45], [0.22, -0.43], [0.36, -0.3], [0.4, 0], [0.36, 0.3], [0.22, 0.43], [0, 0.45]], 16),
    /** 운석 바위(울퉁불퉁하게 깎은 이십면체) */
    rock: rockGeometry(),
    core: new THREE.IcosahedronGeometry(0.9, 2),
    /** 운석 꼬리: 밑면이 원점, 끝이 +y로 1 */
    tail: new THREE.ConeGeometry(1, 1, 16, 1, true).translate(0, 0.5, 0),
  };
}
const GEO = () => (geoCache ??= makeGeo());

let vcToon: THREE.MeshToonMaterial | null = null;
/** 정점 색 툰 재질(모든 소품 공유) */
const VC = () => (vcToon ??= new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toon(0xffffff).gradientMap }));

/** 비색인 + 위치·법선만 남긴 복사본(서로 합칠 수 있게) */
function prep(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
  return g;
}

const tmpC = new THREE.Color();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/**
 * 부품 묶음: 단색 부품은 색을 정점에 구워 한 메시로, 외곽선도 한 메시로 합친다.
 * 재질을 직접 준 부품(빛나는 등롱 등)은 재질별로 따로 합친다
 */
class Kit {
  private body: THREE.BufferGeometry[] = [];
  private lines: THREE.BufferGeometry[] = [];
  private special = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private lineK: number;
  constructor(lineK = 2.2) {
    this.lineK = lineK;
  }
  /** 부모 좌표 안에서 부품을 놓는다(손에 든 소품처럼 기울어진 틀) */
  frame(pos: V3, rot: V3, fn: () => void) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(1, 1, 1));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    fn();
    this.stack.pop();
  }
  add(geo: THREE.BufferGeometry, color: number | THREE.Material, pos: V3, scale: number | V3 = 1, rot: V3 = [0, 0, 0], k = this.lineK) {
    const s = typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    const m = this.stack[this.stack.length - 1].clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), s));
    const g = prep(geo).applyMatrix4(m);
    if (typeof color === "number") {
      const n = g.getAttribute("position").count;
      const arr = new Float32Array(n * 3);
      tmpC.setHex(color);
      for (let i = 0; i < n * 3; i += 3) {
        arr[i] = tmpC.r;
        arr[i + 1] = tmpC.g;
        arr[i + 2] = tmpC.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      this.body.push(g);
    } else {
      let list = this.special.get(color);
      if (!list) this.special.set(color, (list = []));
      list.push(g);
    }
    if (k > 0) {
      // 부품 배율의 기하평균으로 외곽선 두께를 맞춘다(납작한 부품도 대략 같은 두께)
      const gm = Math.cbrt(Math.abs(s.x * s.y * s.z)) || 1;
      this.lines.push(prep(lineGeo(geo, +gm.toFixed(3), k)).applyMatrix4(m));
    }
  }
  /** 합친 메시를 parent에 붙인다. 만든 지오메트리는 owned에 모아 dispose 때 해제한다 */
  build(parent: THREE.Object3D, owned: THREE.BufferGeometry[]): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    const merge = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
      if (!list.length) return;
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) for (const g of list) g.dispose();
      owned.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      parent.add(mesh);
      out.push(mesh);
    };
    merge(this.body, VC());
    for (const [mat, list] of this.special) merge(list, mat);
    merge(this.lines, OUTLINE);
    return out;
  }
}

/** 구 표면 위 한 점(+z가 정면, yaw +면 +x쪽). rotY는 그 점에서 바깥을 보게 하는 회전 */
function onSphere(yaw: number, y: number, r: number, c: V3 = [0, 0, 0]): { pos: V3; rotY: number } {
  const h = Math.sqrt(Math.max(0, r * r - y * y));
  return { pos: [c[0] + Math.sin(yaw) * h, c[1] + y, c[2] + Math.cos(yaw) * h], rotY: yaw };
}

const damp = (a: number, b: number, k: number) => a + (b - a) * k;

// ───────── 염라대왕 ─────────

/** 명부 두루마리 종이(세로 글줄 + 붉은 도장) */
function scrollTexture(): THREE.CanvasTexture {
  return canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = "#f3e6c4";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#b88a4a";
    x.lineWidth = 6;
    x.strokeRect(10, 10, w - 20, h - 20);
    x.fillStyle = "#2a1d1a";
    x.font = `700 44px ${FONT}`;
    x.textAlign = "center";
    x.fillText("명", w - 50, 70);
    x.fillText("부", w - 50, 122);
    // 붓글씨처럼 보이는 세로 글줄
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let col = 0; col < 12; col++) {
      const cx = w - 100 - col * 33;
      let y = 30;
      while (y < h - 40) {
        const len = 8 + r() * 16;
        x.fillRect(cx - 9 + r() * 4, y, 14 + r() * 6, 4);
        x.fillRect(cx - 2, y - 2, 4, len);
        y += len + 8 + r() * 6;
      }
    }
    x.fillStyle = "#c8262a";
    rrect(x, 40, h - 92, 56, 56, 6);
    x.fill();
    x.fillStyle = "#f3e6c4";
    x.font = `700 26px ${FONT}`;
    x.fillText("閻羅", 68, h - 54);
  });
}

/** 책상 앞 현판 */
function plaqueTexture(): THREE.CanvasTexture {
  return canvasTex(512, 160, (x, w, h) => {
    x.fillStyle = "#1a0f12";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#e6b54a";
    x.lineWidth = 10;
    x.strokeRect(12, 12, w - 24, h - 24);
    x.lineWidth = 3;
    x.strokeRect(26, 26, w - 52, h - 52);
    x.fillStyle = "#ffd36a";
    fitText(x, "염라대왕", w - 90, 92, 700);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("염라대왕", w / 2, h / 2 + 4);
  });
}

/** 곤룡포 가슴·어깨의 금빛 용 무늬 원(보) */
function roundelTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (x, w) => {
    const c = w / 2;
    x.clearRect(0, 0, w, w);
    x.fillStyle = "#e2ac3a";
    x.beginPath();
    x.arc(c, c, 62, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#9a1022";
    x.beginPath();
    x.arc(c, c, 52, 0, Math.PI * 2);
    x.fill();
    // 똬리 튼 용(나선) + 구름 점
    x.strokeStyle = "#ffd36a";
    x.lineWidth = 7;
    x.lineCap = "round";
    x.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = t * Math.PI * 3.2;
      const r = 8 + t * 34;
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      if (i) x.lineTo(px, py);
      else x.moveTo(px, py);
    }
    x.stroke();
    x.fillStyle = "#ffd36a";
    x.beginPath();
    x.arc(c + 8, c - 2, 7, 0, Math.PI * 2);
    x.fill();
    for (const [px, py] of [[c - 30, c - 30], [c + 32, c + 28], [c - 34, c + 26]]) {
      x.beginPath();
      x.arc(px, py, 5, 0, Math.PI * 2);
      x.fill();
    }
  });
}

/** 뒤 병풍: 밤빛 일월오봉도(붉은 해·흰 달·다섯 봉우리·폭포·물결) */
function backdropTexture(): THREE.CanvasTexture {
  return canvasTex(1024, 640, (x, w, h) => {
    const sky = x.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#1a2a48");
    sky.addColorStop(1, "#2c4a5a");
    x.fillStyle = sky;
    x.fillRect(0, 0, w, h);
    // 해와 달
    x.fillStyle = "#e8402e";
    x.beginPath();
    x.arc(200, 150, 70, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#f2efe0";
    x.beginPath();
    x.arc(w - 200, 150, 64, 0, Math.PI * 2);
    x.fill();
    // 다섯 봉우리(가운데가 가장 높다)
    const peaks: [number, number, number][] = [[512, 120, 230], [300, 230, 190], [724, 230, 190], [110, 330, 150], [914, 330, 150]];
    for (const [px, top, half] of peaks) {
      x.fillStyle = "#1f5a52";
      x.beginPath();
      x.moveTo(px - half, h - 150);
      x.quadraticCurveTo(px - half * 0.4, top + 30, px, top);
      x.quadraticCurveTo(px + half * 0.4, top + 30, px + half, h - 150);
      x.closePath();
      x.fill();
      x.fillStyle = "#2f7a68";
      x.beginPath();
      x.moveTo(px - half * 0.25, h - 150);
      x.quadraticCurveTo(px - half * 0.1, top + 60, px, top + 18);
      x.quadraticCurveTo(px + half * 0.1, top + 60, px + half * 0.25, h - 150);
      x.closePath();
      x.fill();
    }
    // 폭포
    x.fillStyle = "#cfe8ee";
    for (const px of [400, 624]) x.fillRect(px - 8, 330, 16, 170);
    // 물결
    x.fillStyle = "#14304a";
    x.fillRect(0, h - 150, w, 150);
    x.strokeStyle = "#cfe8ee";
    x.lineWidth = 5;
    for (let row = 0; row < 4; row++) {
      const y = h - 130 + row * 36;
      for (let px = -40 + (row % 2) * 40; px < w + 40; px += 80) {
        x.beginPath();
        x.arc(px, y + 20, 30, Math.PI * 1.1, Math.PI * 1.9);
        x.stroke();
      }
    }
    // 양옆 붉은 소나무 줄기
    x.fillStyle = "#8a2a22";
    for (const px of [40, w - 40]) x.fillRect(px - 12, 260, 24, h - 260);
  });
}

/** 환생 빛살(가운데에서 뻗는 금빛 줄기) */
function raysTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x, w) => {
    const c = w / 2;
    x.save();
    x.translate(c, c);
    for (let i = 0; i < 16; i++) {
      x.rotate((Math.PI * 2) / 16);
      const g = x.createLinearGradient(0, 0, 0, -c);
      g.addColorStop(0, "rgba(255,250,220,0.9)");
      g.addColorStop(1, "rgba(255,220,120,0)");
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(-10 - (i % 2) * 6, -c);
      x.lineTo(10 + (i % 2) * 6, -c);
      x.closePath();
      x.fill();
    }
    x.restore();
  });
}

/**
 * 염라대왕. 원점 = 단(바닥) 가운데, +z를 본다(줄이 +z에서 다가온다).
 * 폭 약 7(단), 깊이 약 4.2, 책상 높이 약 2.5, 앉은 왕 꼭대기(익선관 날개) 약 6.2.
 */
export function buildYeomra(): { root: THREE.Group; update(dt: number, mode: "idle" | "judge" | "rebirth"): void; dispose(): void } {
  const G = GEO();
  const root = new THREE.Group();
  root.name = "yeomra";
  const owned: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const RED = 0xa8141f;
  const GOLD = 0xe2ac3a;
  const LACQ = 0x1c1416;
  const ROBE = 0xb5162b;
  const SKIN = 0xffd9bf;
  const HAIR = 0x1a1418;

  // ── 단·책상·병풍·등롱(정적) ──
  const st = new Kit(2.4);
  st.add(G.box, 0x4e161b, [0, 0.225, -0.2], [7, 0.45, 4.2]);
  st.add(G.box, GOLD, [0, 0.46, -0.2], [7.08, 0.06, 4.28], [0, 0, 0], 0);
  st.add(G.box, 0x5e1a20, [0, 0.11, 2.2], [3.2, 0.22, 0.6]);
  // 병풍 틀
  st.add(G.box, 0x4a1015, [0, 2.85, -2.12], [6.9, 4.5, 0.16]);
  for (const sd of [-1, 1]) st.add(G.box, 0x4a1015, [sd * 1.15, 2.85, -2.02], [0.08, 4.2, 0.04], [0, 0, 0], 0);
  // 책상: 붉은 옻칠 몸 + 검은 상판 + 금 테두리 + 받침
  st.add(G.box, 0x2a0e12, [0, 0.54, 0.55], [5.8, 0.18, 1.7]);
  st.add(G.box, RED, [0, 1.47, 0.55], [5.6, 1.7, 1.5]);
  st.add(G.box, LACQ, [0, 2.4, 0.55], [5.9, 0.16, 1.72]);
  for (const y of [2.22, 0.72]) st.add(G.box, GOLD, [0, y, 1.31], [5.4, 0.07, 0.04], [0, 0, 0], 0);
  for (const sd of [-1, 1]) {
    st.add(G.box, GOLD, [sd * 2.67, 1.47, 1.31], [0.07, 1.55, 0.04], [0, 0, 0], 0);
    st.add(G.ballLo, GOLD, [sd * 2.95, 2.4, 1.41], 0.1);
    // 앞면 금 원 장식
    st.add(G.disc, GOLD, [sd * 1.85, 1.45, 1.305], 0.34, [0, 0, 0], 0);
    st.add(G.disc, 0x7a0e18, [sd * 1.85, 1.45, 1.31], 0.24, [0, 0, 0], 0);
  }
  // 책상 위: 벼루 + 장부 더미
  st.add(G.box, 0x15151a, [1.55, 2.53, 0.95], [0.55, 0.1, 0.38]);
  st.add(G.box, 0x2a3a6a, [2.3, 2.56, 0.5], [0.7, 0.16, 0.9]);
  st.add(G.box, 0x6a3a20, [2.32, 2.71, 0.48], [0.66, 0.14, 0.86], [0, 0.08, 0]);
  st.add(G.box, 0x2a3a6a, [2.28, 2.85, 0.52], [0.62, 0.14, 0.82], [0, -0.06, 0]);
  // 두루마리 손잡이(종이는 아래에서 그림 판으로)
  // 종이 판과 같은 기울기(뒤쪽이 높은 독서대 모양)로 양 끝에 하나씩
  const SC: V3 = [-0.55, 2.58, 1.0];
  for (const sd of [-1, 1]) {
    st.add(G.cyl, 0x6a3a20, [SC[0] + sd * 1.05, SC[1], SC[2]], [0.07, 0.9, 0.07], [-(Math.PI / 2 - 0.5), 0, 0]);
    for (const e of [-1, 1]) st.add(G.ballLo, GOLD, [SC[0] + sd * 1.05, SC[1] + e * Math.sin(0.5) * 0.47, SC[2] - e * Math.cos(0.5) * 0.47], 0.08, [0, 0, 0], 0);
  }
  // 등롱 기둥 두 개(앞 모서리) + 걸개
  const lampMat = toon(0xffc860, 0xc07a1a);
  const lampPos: V3[] = [];
  for (const sd of [-1, 1]) {
    const px = sd * 3.25;
    st.add(G.cylLo, 0x2a0e12, [px, 0.55, 1.5], [0.22, 0.2, 0.22]);
    st.add(G.cylLo, 0x3a1218, [px, 2.85, 1.5], [0.07, 4.6, 0.07]);
    st.add(G.box, 0x3a1218, [px - sd * 0.32, 5.1, 1.5], [0.7, 0.08, 0.08]);
    st.add(G.ballLo, GOLD, [px, 5.18, 1.5], 0.1);
    const lx = px - sd * 0.6;
    const ly = 4.35;
    st.add(G.cylLo, 0x3a1218, [lx, 4.95, 1.5], [0.015, 0.3, 0.015], [0, 0, 0], 0);
    st.add(G.cylLo, 0x2a1210, [lx, ly + 0.47, 1.5], [0.2, 0.08, 0.2]);
    st.add(G.lampPaper, lampMat, [lx, ly, 1.5], [1, 1.05, 1]);
    st.add(G.torus, GOLD, [lx, ly, 1.5], [0.41, 0.41, 0.6], [Math.PI / 2, 0, 0], 0);
    st.add(G.cylLo, 0x2a1210, [lx, ly - 0.47, 1.5], [0.18, 0.08, 0.18]);
    st.add(G.cone, 0xc8262a, [lx, ly - 0.72, 1.5], [0.08, 0.4, 0.08], [Math.PI, 0, 0]);
    lampPos.push([lx, ly, 1.5]);
  }
  st.build(root, owned);

  // 그림 판들(병풍·현판·명부)
  const backTex = backdropTexture();
  const plaqueTex = plaqueTexture();
  const scrollTex = scrollTexture();
  const roundTex = roundelTexture();
  texs.push(backTex, plaqueTex, scrollTex, roundTex);
  const grad = toon(0xffffff).gradientMap;
  const mapMat = (map: THREE.Texture, emissive: number, transparent = false) => {
    const m = new THREE.MeshToonMaterial({ color: 0xffffff, map, gradientMap: grad, transparent, alphaTest: transparent ? 0.5 : 0 });
    m.emissive.setHex(0xffffff);
    m.emissiveMap = map;
    m.emissiveIntensity = emissive;
    mats.push(m);
    return m;
  };
  const panel = (mat: THREE.Material, pos: V3, w: number, h: number, rot: V3 = [0, 0, 0], parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(G.plane, mat);
    m.position.set(...pos);
    m.scale.set(w, h, 1);
    m.rotation.set(...rot);
    parent.add(m);
    return m;
  };
  panel(mapMat(backTex, 0.3), [0, 2.85, -2.025], 6.6, 4.2);
  panel(mapMat(plaqueTex, 0.45), [0, 1.55, 1.312], 2.3, 0.72);
  panel(mapMat(scrollTex, 0.3), [SC[0], SC[1] - 0.01, SC[2]], 2.1, 0.8, [-Math.PI / 2 + 0.5, 0, 0]);

  // 등롱 불빛 번짐
  const lampGlowMat = new THREE.SpriteMaterial({ map: glow(), color: 0xffb050, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 });
  mats.push(lampGlowMat);
  const lampGlows = lampPos.map((p) => {
    const s = new THREE.Sprite(lampGlowMat);
    s.position.set(...p);
    s.scale.setScalar(2.6);
    s.renderOrder = 3;
    root.add(s);
    return s;
  });

  // ── 왕(앉은 몸: 숨쉬기로 위아래로 살짝 움직인다) ──
  const king = new THREE.Group();
  king.position.set(0, 0, -0.75);
  root.add(king);

  const bk = new Kit(2.4);
  bk.add(G.robe, ROBE, [0, 0, 0]);
  // 둥근 깃(단령) + 흰 동정 + 금 옥대
  bk.add(G.torus, 0x2a0e14, [0, 3.56, 0.04], [0.8, 0.8, 1.6], [Math.PI / 2 - 0.16, 0, 0]);
  bk.add(G.torus, 0xfaf4e6, [0, 3.62, 0.06], [0.66, 0.66, 1.0], [Math.PI / 2 - 0.16, 0, 0], 0);
  bk.add(G.torus, GOLD, [0, 2.62, 0], [1.44, 1.44, 1.3], [Math.PI / 2, 0, 0]);
  for (const a of [-0.5, 0, 0.5]) bk.add(G.box, 0x6fc2a0, [Math.sin(a) * 1.48, 2.62, Math.cos(a) * 1.48], [0.2, 0.14, 0.05], [0, a, 0], 0);
  bk.build(king, owned);
  const roundMat = mapMat(roundTex, 0.35, true);
  panel(roundMat, [0, 2.95, 1.415], 0.95, 0.95, [-0.12, 0, 0], king);
  for (const sd of [-1, 1]) panel(roundMat, [sd * 1.3, 3.52, 0.4], 0.55, 0.55, [-0.6, sd * 0.3, 0], king);

  // ── 머리(고개 돌림 뼈대) ──
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 3.7, 0);
  headPivot.rotation.order = "YXZ";
  king.add(headPivot);
  const HR = 0.95;
  const HC: V3 = [0, 0.82, 0];
  const hk = new Kit(2.2);
  hk.add(G.ball, SKIN, HC, HR);
  // 머리카락: 조금 크고 뒤로 물린 검은 공이 얼굴 둘레를 감싼다
  hk.add(G.ball, HAIR, [0, HC[1] + 0.03, -0.09], HR * 1.02, [0, 0, 0], 0);
  for (const sd of [-1, 1]) hk.add(G.ballLo, SKIN, [sd * 0.93, HC[1] - 0.05, 0.05], [0.14, 0.2, 0.1], [0, 0, 0], 1.5);
  // 눈(작고 매서운 눈) + 하이라이트
  for (const sd of [-1, 1]) {
    const e = onSphere(sd * 0.36, -0.03, HR + 0.004, HC);
    hk.add(G.ball, 0x2a1d22, e.pos, [0.1, 0.13, 0.04], [0, e.rotY, 0], 0);
    const hl = onSphere(sd * 0.36 + 0.04, 0.02, HR + 0.03, HC);
    hk.add(G.ballLo, 0xffffff, hl.pos, 0.035, [0, 0, 0], 0);
    // 굵게 치켜 올라간 눈썹(안쪽이 낮다)
    const b = onSphere(sd * 0.36, 0.2, HR + 0.01, HC);
    hk.add(G.capsule, HAIR, b.pos, [0.05, 0.06, 0.04], [0, b.rotY, Math.PI / 2 + sd * 0.3], 1);
    // 볼터치
    const c = onSphere(sd * 0.72, -0.24, HR + 0.002, HC);
    hk.add(G.ballLo, 0xff9aa2, c.pos, [0.14, 0.08, 0.02], [0, c.rotY, 0], 0);
  }
  const nose = onSphere(0, -0.13, HR + 0.02, HC);
  hk.add(G.ballLo, 0xf4c2a4, nose.pos, [0.09, 0.08, 0.07], [0, 0, 0], 1);
  // 팔자 콧수염 + 긴 수염
  for (const sd of [-1, 1]) {
    const m = onSphere(sd * 0.2, -0.27, HR + 0.03, HC);
    hk.add(G.capsule, HAIR, m.pos, [0.05, 0.05, 0.04], [0, m.rotY, Math.PI / 2 - sd * 0.5], 1.2);
  }
  hk.add(G.beard, HAIR, [0, 0.1, 0.85], [1, 1, 0.55], [-0.5, 0, 0]);
  // 익선관: 정수리 덮개 + 금 띠 + 뒤로 솟은 둥근 뒷부분 + 위로 선 매미 날개 둘
  hk.add(G.hatCap, 0x15121a, HC, HR * 1.06);
  const rimY = Math.cos(Math.PI * 0.36) * HR * 1.06;
  const rimR = Math.sin(Math.PI * 0.36) * HR * 1.06;
  hk.add(G.torus, GOLD, [0, HC[1] + rimY, 0], [rimR, rimR, 1.2], [Math.PI / 2, 0, 0]);
  hk.add(G.ball, 0x15121a, [0, HC[1] + 0.78, -0.34], [0.62, 0.55, 0.55]);
  for (const sd of [-1, 1]) {
    hk.add(G.ball, 0x15121a, [sd * 0.5, HC[1] + 1.12, -0.62], [0.36, 0.44, 0.06], [0.1, 0, -sd * 0.32]);
    hk.add(G.ballLo, GOLD, [sd * 0.3, HC[1] + 0.85, -0.12], 0.06, [0, 0, 0], 0);
  }
  hk.build(headPivot, owned);
  // 입(평소 굳게 다문 일자 입 / 환생 때 웃는 입)은 따로 둬서 바꿔 보인다
  const mouthP = onSphere(0, -0.4, HR + 0.01, HC);
  const mouthMat = toon(0x5a1e22);
  const mouthFlat = new THREE.Mesh(G.capsule, mouthMat);
  mouthFlat.position.set(...mouthP.pos);
  mouthFlat.scale.set(0.03, 0.035, 0.03);
  mouthFlat.rotation.set(0, 0, Math.PI / 2);
  const mouthSmile = new THREE.Mesh(G.smile, mouthMat);
  mouthSmile.position.set(mouthP.pos[0], mouthP.pos[1] + 0.06, mouthP.pos[2]);
  mouthSmile.rotation.set(-0.3, 0, Math.PI);
  mouthSmile.visible = false;
  headPivot.add(mouthFlat, mouthSmile);

  // ── 팔: 어깨 기준. rotation.x가 음수면 앞(+z)으로 뻗는다 ──
  const REST_X = -1.15;
  const arms: THREE.Group[] = [];
  for (const sd of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(sd * 1.3, 3.28, 0);
    arm.rotation.set(REST_X, 0, sd * 0.12);
    king.add(arm);
    const ak = new Kit(2.4);
    ak.add(G.ball, ROBE, [0, 0, 0], 0.44, [0, 0, 0], 0);
    ak.add(G.sleeve, ROBE, [0, 0, 0]);
    ak.add(G.cylLo, 0xfaf4e6, [0, -1.52, 0], [0.47, 0.12, 0.47]);
    ak.add(G.ball, SKIN, [0, -1.66, 0], 0.27);
    // 손에 든 소품은 손 위치에서 몸 기준으로 세운 틀 안에 놓는다
    ak.frame([0, -1.66, 0], [-REST_X, 0, -sd * 0.12], () => {
      if (sd > 0) {
        // 홀(笏): 상아빛 납작한 판
        ak.add(G.box, 0xefe2c2, [0, 0.42, 0.12], [0.3, 1.05, 0.07], [-0.15, 0, 0]);
        ak.add(G.box, GOLD, [0, -0.06, 0.12], [0.32, 0.1, 0.08], [-0.15, 0, 0], 0);
      } else {
        // 붓: 나무 자루 + 검은 붓끝(아래)
        ak.add(G.cylLo, 0x7a4a26, [0, 0.12, 0.16], [0.05, 1.0, 0.05], [0.15, 0, 0]);
        ak.add(G.cylLo, GOLD, [0, -0.38, 0.09], [0.065, 0.08, 0.065], [0.15, 0, 0], 0);
        ak.add(G.cone, 0x15121a, [0, -0.55, 0.06], [0.07, 0.28, 0.07], [Math.PI + 0.15, 0, 0]);
      }
    });
    ak.build(arm, owned);
    arms.push(arm);
  }
  const [armBrush, armTablet] = arms; // -x 손에 붓, +x 손에 홀

  // ── 환생 빛(빛살 판 + 금빛·흰빛 번짐) ──
  const raysMat = new THREE.MeshBasicMaterial({ map: raysTexture(), color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, opacity: 0 });
  texs.push(raysMat.map!);
  mats.push(raysMat);
  const rays = new THREE.Mesh(G.plane, raysMat);
  rays.position.set(0, 4.0, -0.9);
  rays.renderOrder = 4;
  king.add(rays);
  const auraGold = new THREE.SpriteMaterial({ map: glow(), color: 0xffd76a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const auraWhite = new THREE.SpriteMaterial({ map: glow(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  mats.push(auraGold, auraWhite);
  const aura1 = new THREE.Sprite(auraGold);
  const aura2 = new THREE.Sprite(auraWhite);
  // 몸 앞에 두어 몸통에 가리지 않고 왕을 빛으로 감싼다
  aura1.position.set(0, 3.9, 1.8);
  aura2.position.set(0, 3.9, 2.0);
  aura1.renderOrder = aura2.renderOrder = 5;
  aura1.visible = aura2.visible = rays.visible = false;
  king.add(aura1, aura2);

  let t = 0;
  let auraK = 0;
  let rebirthT = 0;
  return {
    root,
    update(dt: number, mode: "idle" | "judge" | "rebirth") {
      t += dt;
      const k = 1 - Math.exp(-dt * 6);
      // 숨쉬기
      king.position.y = Math.sin(t * 1.6) * 0.03;
      let tx = REST_X + Math.sin(t * 1.3) * 0.06; // 붓 팔
      let tz = -0.12 + Math.sin(t * 0.9) * 0.04;
      let ux = REST_X; // 홀 팔
      let uz = 0.12;
      let hy = Math.sin(t * 0.45) * 0.06;
      let hx = 0;
      if (mode === "judge") {
        // 홀을 높이 치켜들고 붓으로 앞을 가리킨다. 고개를 숙여 내려다본다
        ux = -2.35 + Math.sin(t * 5) * 0.04;
        uz = 0.22;
        tx = -1.75;
        tz = -0.05;
        hx = 0.14;
        hy = 0;
      } else if (mode === "rebirth") {
        // 두 팔을 높이 벌려 든다
        ux = tx = -2.85;
        uz = 0.55;
        tz = -0.55;
        hx = -0.12;
        hy = 0;
      }
      armBrush.rotation.x = damp(armBrush.rotation.x, tx, k);
      armBrush.rotation.z = damp(armBrush.rotation.z, tz, k);
      armTablet.rotation.x = damp(armTablet.rotation.x, ux, k);
      armTablet.rotation.z = damp(armTablet.rotation.z, uz, k);
      headPivot.rotation.y = damp(headPivot.rotation.y, hy, k);
      headPivot.rotation.x = damp(headPivot.rotation.x, hx, k);
      mouthSmile.visible = mode === "rebirth";
      mouthFlat.visible = !mouthSmile.visible;
      // 환생 빛: 1.5초 동안 커지고, 다른 모드면 빠르게 사라진다
      if (mode === "rebirth") {
        rebirthT += dt;
        auraK = Math.min(1, rebirthT / 1.5);
      } else {
        rebirthT = 0;
        auraK = Math.max(0, auraK - dt * 2.5);
      }
      const e = auraK * auraK * (3 - 2 * auraK);
      const on = auraK > 0.001;
      aura1.visible = aura2.visible = rays.visible = on;
      if (on) {
        const pulse = 1 + Math.sin(t * 9) * 0.05;
        aura1.scale.setScalar((2 + e * 16) * pulse);
        aura2.scale.setScalar((1 + e * 8) * pulse);
        auraGold.opacity = Math.min(1, e * 1.4);
        auraWhite.opacity = e;
        rays.scale.setScalar(2 + e * 14);
        rays.rotation.z = t * 0.5;
        raysMat.opacity = e * 0.85;
      }
      // 등롱 불빛 일렁임
      const fl = 1 + Math.sin(t * 7.3) * 0.05 + Math.sin(t * 13.1) * 0.03;
      for (const g of lampGlows) g.scale.setScalar(2.6 * fl * (1 + e * 0.4));
    },
    dispose() {
      root.removeFromParent();
      for (const g of owned) g.dispose();
      for (const m of mats) m.dispose();
      for (const x of texs) x.dispose();
    },
  };
}

// ───────── 운석 ─────────

/** 울퉁불퉁한 바위: 이십면체 정점을 사인 잡음으로 밀고 당긴다(비색인이라 면마다 각이 져 보인다) */
function rockGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute("position");
  const v = new THREE.Vector3();
  const cols = new Float32Array(p.count * 3);
  const dark = new THREE.Color(0x3a2420);
  const light = new THREE.Color(0x7a4632);
  const hot = new THREE.Color(0xc8461c);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n =
      Math.sin(v.x * 3.1 + 1.7) * Math.sin(v.y * 2.7 + 0.3) * Math.sin(v.z * 3.3 + 2.1) +
      0.55 * Math.sin(v.x * 6.3 + v.y * 2.1 + 0.4) * Math.sin(v.z * 5.7 - v.y * 1.3) +
      0.25 * Math.sin(v.x * 11 + v.z * 9 + 1.1);
    const r = 1 + n * 0.17;
    v.multiplyScalar(r);
    p.setXYZ(i, v.x, v.y, v.z);
    // 높은 곳은 밝은 바위, 낮은 곳은 짙은 바위, 속불(코어) 가장자리는 달궈진 주황
    const c = r < 0.95 ? hot : dark.clone().lerp(light, Math.min(1, Math.max(0, (r - 0.95) / 0.25)));
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

let meteorMats: ReturnType<typeof makeMeteorMats> | null = null;
/** 운석 재질(모든 운석 공유). 하늘 높이 떠 있어도 보이게 안개를 받지 않는다 */
function makeMeteorMats() {
  const tailTex = canvasTex(64, 256, (x, w, h) => {
    // 위(꼬리 끝)는 투명, 아래(밑면 = 운석 쪽)는 밝다. 세로 줄무늬로 불길 결을 낸다
    for (let px = 0; px < w; px++) {
      const k = 0.6 + 0.4 * Math.sin(px * 0.6) * Math.sin(px * 0.23 + 1);
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.55, `rgba(255,255,255,${(0.35 * k).toFixed(3)})`);
      g.addColorStop(1, `rgba(255,255,255,${k.toFixed(3)})`);
      x.fillStyle = g;
      x.fillRect(px, 0, 1, h);
    }
  });
  tailTex.wrapS = THREE.RepeatWrapping;
  const add = (color: number, opacity = 1) =>
    new THREE.MeshBasicMaterial({ map: tailTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  const sprite = (color: number, opacity = 1) => new THREE.SpriteMaterial({ map: glow(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const rock = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toon(0xffffff).gradientMap, emissive: 0x2a0a04, fog: false });
  const line = new THREE.MeshBasicMaterial({ color: 0x2a1210, side: THREE.BackSide, fog: false });
  return {
    tailTex,
    outer: add(0xff5a1a, 0.9),
    inner: add(0xffd070),
    core: new THREE.MeshBasicMaterial({ color: 0xff8a2a, fog: false }),
    rock,
    line,
    glow: sprite(0xff7a2a, 0.9),
    ember: sprite(0xffc060),
  };
}

/**
 * 불타는 운석. 원점 = 바위 가운데, 바위 반지름 ≈ size. 꼬리는 +x+y(위·뒤)로 뻗고 운석은 -x-y로 떨어진다.
 * 꼬리 길이 ≈ 5.5×size. 재질·지오메트리는 공유하므로 dispose는 장면에서 빼기만 한다.
 */
export function buildMeteor(size: number): { root: THREE.Group; update(dt: number): void; dispose(): void } {
  const G = GEO();
  const M = (meteorMats ??= makeMeteorMats());
  const root = new THREE.Group();
  root.name = "meteor";
  const body = new THREE.Group();
  body.scale.setScalar(size);
  root.add(body);
  const rock = new THREE.Mesh(G.rock, M.rock);
  rock.add(new THREE.Mesh(lineGeo(G.rock, 1, 3), M.line));
  body.add(rock);
  rock.add(new THREE.Mesh(G.core, M.core));

  // 꼬리: +y 원뿔을 z축으로 -45° 눕혀 +x+y를 향하게. 바깥 주황 + 안쪽 노랑 두 겹
  const tail = new THREE.Group();
  tail.rotation.z = -Math.PI / 4;
  body.add(tail);
  const outer = new THREE.Mesh(G.tail, M.outer);
  outer.scale.set(0.95, 5.5, 0.95);
  const inner = new THREE.Mesh(G.tail, M.inner);
  inner.scale.set(0.6, 3.4, 0.6);
  outer.renderOrder = inner.renderOrder = 4;
  tail.add(outer, inner);

  const headGlow = new THREE.Sprite(M.glow);
  headGlow.scale.setScalar(3.6);
  headGlow.renderOrder = 5;
  body.add(headGlow);
  // 꼬리를 따라 흘러가는 불씨
  const embers: THREE.Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Sprite(M.ember);
    s.userData.ph = i / 5;
    s.userData.off = (i % 2 ? 1 : -1) * (0.2 + (i % 3) * 0.15);
    s.renderOrder = 5;
    tail.add(s);
    embers.push(s);
  }

  let t = Math.random() * 10;
  const spin = new THREE.Vector3(0.7 + Math.random() * 0.6, 0.4, 0.9).normalize();
  const update = (dt: number) => {
    t += dt;
    rock.rotateOnAxis(spin, dt * 0.8);
    const f = 1 + Math.sin(t * 23) * 0.07 + Math.sin(t * 37 + 1) * 0.05;
    outer.scale.set(0.95 * (1 + Math.sin(t * 17) * 0.05), 5.5 * f, 0.95);
    inner.scale.set(0.6, 3.4 * (2 - f), 0.6);
    outer.rotation.y = t * 2.3;
    inner.rotation.y = -t * 3.1;
    headGlow.scale.setScalar(3.6 * (1 + Math.sin(t * 29) * 0.08));
    for (const s of embers) {
      const p = (t * 0.9 + s.userData.ph) % 1;
      s.position.set(s.userData.off * (0.4 + p), 1 + p * 4.2, s.userData.off * 0.5);
      s.scale.setScalar(0.5 * (1 - p) + 0.05);
    }
  };
  update(0);
  return {
    root,
    update,
    dispose() {
      root.removeFromParent();
    },
  };
}

// ───────── 뉴스 전광판 ─────────

const TICKER =
  "◆ 국제우주청 발표: 거대 운석 지구 충돌 확실   ◆ 시민 여러분은 침착하게 우주선 탑승 줄로 이동하세요   ◆ 새치기 금지! 검은 정장 요원이 지켜보고 있습니다   ◆ 탑승은 줄 선 순서대로   ";

/** 전광판 본 화면(남은 시간만 1초마다 다시 그린다) */
/** 바뀌지 않는 화면(남은 시간 숫자와 LIVE 점 깜빡임은 작은 판이 따로 그린다) */
function drawNews(x: CanvasRenderingContext2D, w: number, h: number) {
  const bg = x.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b1a3a");
  bg.addColorStop(1, "#163a78");
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  // 은은한 격자
  x.strokeStyle = "rgba(120,170,255,0.08)";
  x.lineWidth = 2;
  for (let px = 0; px < w; px += 48) {
    x.beginPath();
    x.moveTo(px, 0);
    x.lineTo(px, h);
    x.stroke();
  }
  // 그림: 지구 + 불꼬리 달고 다가오는 운석
  const ex = 880;
  const ey = 300;
  const eg = x.createRadialGradient(ex, ey, 60, ex, ey, 130);
  eg.addColorStop(0, "rgba(120,200,255,0.5)");
  eg.addColorStop(1, "rgba(120,200,255,0)");
  x.fillStyle = eg;
  x.fillRect(ex - 140, ey - 140, 280, 280);
  x.fillStyle = "#2f7fe0";
  x.beginPath();
  x.arc(ex, ey, 92, 0, Math.PI * 2);
  x.fill();
  x.save();
  x.beginPath();
  x.arc(ex, ey, 92, 0, Math.PI * 2);
  x.clip();
  x.fillStyle = "#4cc46a";
  for (const [cx, cy, rx, ry] of [[850, 260, 40, 28], [905, 330, 34, 40], [930, 250, 18, 14], [835, 340, 20, 16]]) {
    x.beginPath();
    x.ellipse(cx, cy, rx, ry, 0.4, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
  const mx = 735;
  const my = 135;
  const tg = x.createLinearGradient(mx - 130, my - 110, mx, my);
  tg.addColorStop(0, "rgba(255,120,40,0)");
  tg.addColorStop(1, "rgba(255,200,80,0.95)");
  x.fillStyle = tg;
  x.beginPath();
  x.moveTo(mx - 20, my + 28);
  x.lineTo(mx - 170, my - 120);
  x.lineTo(mx + 28, my - 20);
  x.closePath();
  x.fill();
  x.fillStyle = "#8a4a2a";
  x.beginPath();
  x.arc(mx, my, 36, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#ff8a3a";
  x.beginPath();
  x.arc(mx + 10, my + 8, 10, 0, Math.PI * 2);
  x.arc(mx - 12, my - 6, 7, 0, Math.PI * 2);
  x.fill();

  // 속보 배지 + LIVE
  x.fillStyle = "#e5282e";
  rrect(x, 40, 34, 170, 76, 12);
  x.fill();
  x.fillStyle = "#ffffff";
  x.textBaseline = "middle";
  x.textAlign = "center";
  x.font = `700 48px ${FONT}`;
  x.fillText("속보", 125, 74);
  x.textAlign = "left";
  x.font = `700 30px ${FONT}`;
  x.fillStyle = "#ff4a4a";
  x.beginPath();
  x.arc(240, 72, 10, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#ffffff";
  x.fillText("LIVE", 260, 74);

  // 헤드라인(흰 띠 위 검은 글씨) + 부제(남색 띠 위 노란 글씨)
  x.fillStyle = "#ffffff";
  rrect(x, 32, 140, 660, 112, 10);
  x.fill();
  x.fillStyle = "#101828";
  fitText(x, "거대 운석, 곧 지구 충돌", 620, 76, 700);
  x.fillText("거대 운석, 곧 지구 충돌", 52, 198);
  x.fillStyle = "#0a1c44";
  rrect(x, 32, 262, 660, 70, 8);
  x.fill();
  x.fillStyle = "#ffd84a";
  fitText(x, "시민 여러분은 우주선 탑승 줄로 대피하세요", 620, 38, 700);
  x.fillText("시민 여러분은 우주선 탑승 줄로 대피하세요", 52, 298);

  // 남은 시간
  x.fillStyle = "rgba(0,0,0,0.35)";
  rrect(x, 32, 352, 460, 66, 8);
  x.fill();
  x.fillStyle = "#cfe0ff";
  x.font = `700 30px ${FONT}`;
  x.fillText("충돌까지", 52, 386);

  // 아래 자막 띠의 왼쪽 꼬리표(글자 흐름은 따로 움직이는 판이 그린다)
  x.fillStyle = "#e5282e";
  x.fillRect(0, h - 66, 200, 66);
  x.fillStyle = "#ffffff";
  x.font = `700 34px ${FONT}`;
  x.textAlign = "center";
  x.fillText("긴급 뉴스", 100, h - 32);
  x.textAlign = "left";
}

/** 화면에서 남은 시간 숫자가 놓이는 자리(화면 캔버스 px) */
const CLOCK = { x: 192, y: 356, w: 292, h: 58 };
function drawClock(x: CanvasRenderingContext2D, screen: HTMLCanvasElement, left: number) {
  const p2 = (n: number) => String(Math.floor(n)).padStart(2, "0");
  x.drawImage(screen, CLOCK.x, CLOCK.y, CLOCK.w, CLOCK.h, 0, 0, CLOCK.w, CLOCK.h);
  x.fillStyle = "#ff6a5a";
  x.textAlign = "left";
  x.textBaseline = "middle";
  x.font = `700 40px ${FONT}`;
  x.fillText(`${p2(left / 3600)}:${p2((left % 3600) / 60)}:${p2(left % 60)}`, 200 - CLOCK.x, 387 - CLOCK.y);
}

/**
 * 거리 대형 뉴스 전광판. 원점 = 바닥 가운데, 화면은 +z를 본다.
 * 테두리 폭 6.2 × 높이 3.6(화면 5.8 × 3.2), 테두리 아래가 y 0.9, 꼭대기 약 4.75(경광등 포함).
 */
export function buildNewsTV(): { root: THREE.Group; update(dt: number): void; dispose(): void } {
  const G = GEO();
  const root = new THREE.Group();
  root.name = "newsTV";
  const owned: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const CY = 2.7;
  const SW = 5.8;
  const SH = 3.2;
  const kit = new Kit(2.2);
  // 다리 + 받침
  for (const sd of [-1, 1]) {
    kit.add(G.box, 0x4a4f5c, [sd * 2.2, 0.5, -0.05], [0.28, 1.0, 0.28]);
    kit.add(G.box, 0x30333c, [sd * 2.2, 0.06, -0.05], [0.8, 0.12, 0.9]);
  }
  // 테두리(검은 몸통) + 앞 테 + 뒤 덮개
  kit.add(G.box, 0x23262e, [0, CY, -0.05], [6.2, 3.6, 0.3]);
  kit.add(G.box, 0x3a3e4a, [0, CY - 1.86, 0.04], [6.3, 0.14, 0.24]);
  kit.add(G.box, 0x3a3e4a, [0, CY + 1.86, 0.04], [6.3, 0.14, 0.24]);
  kit.add(G.box, 0x30333c, [0, CY, -0.3], [5.4, 3.0, 0.24]);
  // 꼭대기 경광등 받침
  for (const sd of [-1, 1]) kit.add(G.cylLo, 0x30333c, [sd * 2.7, CY + 1.98, 0], [0.14, 0.1, 0.14]);
  kit.build(root, owned);
  // 경광등(번갈아 깜빡임)
  const beacons = [-1, 1].map((sd) => {
    const m = new THREE.Mesh(G.ballLo, toon(0xff3a3a, 0xc01010));
    m.position.set(sd * 2.7, CY + 2.14, 0);
    m.scale.setScalar(0.14);
    root.add(m);
    return m;
  });
  const beaconGlowMat = new THREE.SpriteMaterial({ map: glow(), color: 0xff4a3a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  mats.push(beaconGlowMat);
  const beaconGlows = beacons.map((b) => {
    const s = new THREE.Sprite(beaconGlowMat);
    s.position.copy(b.position);
    s.scale.setScalar(1.1);
    s.renderOrder = 3;
    root.add(s);
    return s;
  });

  // 본 화면
  const CW = 1024;
  const CH = 565;
  let left = 72 * 3600;
  let blink = true;
  const screenTex = canvasTex(CW, CH, (x, w, h) => drawNews(x, w, h));
  texs.push(screenTex);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  mats.push(screenMat);
  const screen = new THREE.Mesh(G.plane, screenMat);
  screen.position.set(0, CY, 0.11);
  screen.scale.set(SW, SH, 1);
  root.add(screen);
  // 자주 바뀌는 것만 작은 판으로 덮는다: 남은 시간(1초마다 작은 텍스처만 다시 올림), LIVE 점(어두운 점을 보였다 숨김)
  const at = (px: number, py: number): [number, number, number] => [(px / CW - 0.5) * SW, CY + (0.5 - py / CH) * SH, 0.116];
  const clockTex = canvasTex(CLOCK.w, CLOCK.h, (x) => drawClock(x, screenTex.image as HTMLCanvasElement, left));
  texs.push(clockTex);
  const clockMat = new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false });
  mats.push(clockMat);
  const clock = new THREE.Mesh(G.plane, clockMat);
  clock.position.set(...at(CLOCK.x + CLOCK.w / 2, CLOCK.y + CLOCK.h / 2));
  clock.scale.set((CLOCK.w / CW) * SW, (CLOCK.h / CH) * SH, 1);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x7a1a1a, toneMapped: false });
  mats.push(dotMat);
  const dot = new THREE.Mesh(G.disc, dotMat);
  dot.position.set(...at(240, 72));
  dot.scale.setScalar((10.6 / CW) * SW);
  dot.visible = !blink;
  root.add(clock, dot);

  // 아래 자막 흐름: 긴 글자 띠를 반복 텍스처로 두고 offset만 움직인다
  const TW = 4096;
  const TH = 96;
  const tickTex = canvasTex(TW, TH, (x, w, h) => {
    x.fillStyle = "#101626";
    x.fillRect(0, 0, w, h);
    x.fillStyle = "#ffffff";
    fitText(x, TICKER, w - 20, 70, 700);
    x.textBaseline = "middle";
    // 띠 길이에 맞게 글자 간격을 벌려 이음매 없이 이어지게 한다
    const tw = x.measureText(TICKER).width;
    x.save();
    x.scale(w / tw, 1);
    x.fillText(TICKER, 0, h / 2 + 4);
    x.restore();
  }, true);
  tickTex.wrapT = THREE.ClampToEdgeWrapping;
  texs.push(tickTex);
  const tickW = SW * (1 - 200 / CW);
  const tickH = SH * (66 / CH);
  tickTex.repeat.set(tickW / tickH / (TW / TH), 1);
  const tickMat = new THREE.MeshBasicMaterial({ map: tickTex, toneMapped: false });
  mats.push(tickMat);
  const ticker = new THREE.Mesh(G.plane, tickMat);
  ticker.position.set(-SW / 2 + (SW * 200) / CW + tickW / 2, CY - SH / 2 + tickH / 2, 0.115);
  ticker.scale.set(tickW, tickH, 1);
  root.add(ticker);

  // 화면 둘레로 번지는 푸른 빛
  const haloMat = new THREE.MeshBasicMaterial({ map: glow(), color: 0x6a9cff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  mats.push(haloMat);
  const halo = new THREE.Mesh(G.plane, haloMat);
  halo.position.set(0, CY, -0.45);
  halo.scale.set(10, 6.5, 1);
  halo.renderOrder = 2;
  root.add(halo);

  let t = 0;
  let redraw = 0;
  let clockDirty = false;
  return {
    root,
    update(dt: number) {
      t += dt;
      redraw += dt;
      if (redraw >= 0.5) {
        redraw = 0;
        blink = !blink;
        dot.visible = !blink;
        if (blink) {
          left = Math.max(0, left - 1);
          clockDirty = true;
        }
      }
      if (!root.visible) return; // 아직 숨어 있는 동안에는 시간만 흐른다
      tickTex.offset.x = (tickTex.offset.x + dt * 0.035) % 1;
      if (clockDirty) {
        clockDirty = false;
        drawClock((clockTex.image as HTMLCanvasElement).getContext("2d")!, screenTex.image as HTMLCanvasElement, left);
        clockTex.needsUpdate = true;
      }
      // 화면 미세 깜빡임 + 경광등 번갈아
      const fl = 0.94 + Math.sin(t * 31) * 0.03 + Math.sin(t * 7) * 0.03;
      screenMat.color.setScalar(fl);
      clockMat.color.setScalar(fl);
      const on = Math.sin(t * 6) > 0;
      beacons[0].visible = beaconGlows[0].visible = on;
      beacons[1].visible = beaconGlows[1].visible = !on;
    },
    dispose() {
      root.removeFromParent();
      for (const g of owned) g.dispose();
      for (const m of mats) m.dispose();
      for (const x of texs) x.dispose();
    },
  };
}
