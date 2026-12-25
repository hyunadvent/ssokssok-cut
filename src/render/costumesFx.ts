/**
 * 코스프레 효과: 잠옷은 졸음(Z)과 깃털, 산타는 눈과 선물 상자, 외계인은 초록 광선과 별.
 * 알갱이는 그림 여섯 칸을 한 장에 담은 점 묶음 하나로 그린다(살아 있을 때만 그리기 1번). 광선도 켜진 동안만 1번.
 * 버퍼는 처음에 한 번 만들어 계속 돌려 쓴다
 */
import * as THREE from "three";
import type { CostumeId } from "../state/costumes";

const MAX = 110;
const FEATHER = 0;
const ZZZ = 1;
const SNOW = 2;
const GIFT = 3;
const STAR = 4;
const GLOW = 5;
const CELL = 128;

function atlas(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = CELL * 4;
  c.height = CELL * 2;
  const x = c.getContext("2d")!;
  const cell = (i: number, draw: () => void) => {
    x.save();
    x.translate((i % 4) * CELL + CELL / 2, Math.floor(i / 4) * CELL + CELL / 2);
    x.lineJoin = x.lineCap = "round";
    draw();
    x.restore();
  };
  cell(FEATHER, () => {
    // 솜깃털: 한쪽이 불룩하고 끝이 갈라진 흰 깃, 휘어진 심
    x.rotate(0.45);
    x.beginPath();
    x.moveTo(-4, 40);
    x.bezierCurveTo(-30, 34, -40, 6, -30, -14);
    x.lineTo(-22, -8);
    x.bezierCurveTo(-28, -34, -8, -52, 16, -54);
    x.bezierCurveTo(34, -36, 34, -12, 24, 2);
    x.lineTo(17, -2);
    x.bezierCurveTo(22, 18, 14, 34, -4, 40);
    x.closePath();
    x.fillStyle = "#ffffff";
    x.strokeStyle = "#a9b3e4";
    x.lineWidth = 6;
    x.fill();
    x.stroke();
    x.lineWidth = 5;
    x.strokeStyle = "#c3caf0";
    x.beginPath();
    x.moveTo(-10, 58);
    x.quadraticCurveTo(-8, 6, 9, -34);
    x.stroke();
  });
  cell(ZZZ, () => {
    x.beginPath();
    x.moveTo(-28, -32);
    x.lineTo(28, -32);
    x.lineTo(-28, 32);
    x.lineTo(28, 32);
    x.strokeStyle = "#4b4a94";
    x.lineWidth = 34;
    x.stroke();
    x.strokeStyle = "#ffffff";
    x.lineWidth = 17;
    x.stroke();
  });
  cell(SNOW, () => {
    const arms = (w: number, col: string) => {
      x.strokeStyle = col;
      x.lineWidth = w;
      x.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const [dx, dy] = [Math.sin(a), Math.cos(a)];
        x.moveTo(0, 0);
        x.lineTo(dx * 44, dy * 44);
        for (const s of [-1, 1]) {
          x.moveTo(dx * 25, dy * 25);
          x.lineTo(dx * 25 + Math.sin(a + s * 0.8) * 16, dy * 25 + Math.cos(a + s * 0.8) * 16);
        }
      }
      x.stroke();
    };
    arms(20, "#6fa6dc");
    arms(10, "#ffffff");
  });
  cell(GIFT, () => {
    // 상자 몸은 흰색(알갱이 색을 곱해 빨강·초록이 된다), 리본은 노랑
    x.fillStyle = "#ffffff";
    x.strokeStyle = "#3a2222";
    x.lineWidth = 7;
    x.beginPath();
    x.rect(-38, -10, 76, 56);
    x.rect(-45, -26, 90, 22);
    x.fill();
    x.stroke();
    x.fillStyle = "#fff27a";
    x.fillRect(-9, -23, 18, 66);
    for (const s of [-1, 1]) {
      x.beginPath();
      x.ellipse(s * 17, -40, 17, 11, s * 0.45, 0, Math.PI * 2);
      x.fill();
      x.stroke();
    }
  });
  cell(STAR, () => {
    const star = (r: number, q: number) => {
      x.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const l = i % 2 ? q : r;
        x.lineTo(Math.sin(a) * l, -Math.cos(a) * l);
      }
      x.closePath();
    };
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 40);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(-60, -60, 120, 120);
    star(58, 13);
    x.fillStyle = "#ffffff";
    x.fill();
  });
  cell(GLOW, () => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 60);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(-64, -64, 128, 128);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = `
attribute vec4 aColor;
attribute vec4 aInfo; // 크기, 회전, 그림 칸, 더하기 혼합 정도
uniform float uH;
varying vec4 vC;
varying vec3 vI;
void main() {
  vC = aColor;
  vI = aInfo.yzw;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aInfo.x * uH * projectionMatrix[ 1 ][ 1 ] / - mv.z;
}`;
const FRAG = `
uniform sampler2D map;
varying vec4 vC;
varying vec3 vI;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos( vI.x );
  float s = sin( vI.x );
  p = vec2( c * p.x - s * p.y, s * p.x + c * p.y ) + 0.5;
  if ( p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 ) discard;
  vec2 cell = vec2( mod( vI.y, 4.0 ), floor( vI.y / 4.0 ) );
  vec4 t = texture2D( map, vec2( ( cell.x + p.x ) / 4.0, 1.0 - ( cell.y + p.y ) / 2.0 ) );
  gl_FragColor = vec4( t.rgb * vC.rgb, t.a * vC.a );
  if ( gl_FragColor.a < 0.01 ) discard;
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * ( 1.0 - vI.z ) );
}`;

interface Bit {
  on: boolean;
  cell: number;
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grav: number;
  /** 초마다 남는 속도 비율 */
  drag: number;
  sway: number;
  size: number;
  rot: number;
  spin: number;
  phase: number;
  /** 반짝이며 커졌다 작아진다 */
  twinkle: boolean;
  /** 바닥에 닿으면 한 번 튄다 */
  bounce: boolean;
  add: number;
  alpha: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const GIFT_COLORS = [0xff5a52, 0x3fbf72, 0x5aa2ff, 0xff8fc4];
const STAR_COLORS = [0xfff3a0, 0xd8ffb8, 0xffffff];
/** 광선 색: 안전 틈의 초록(0x22c55e)보다 훨씬 밝은 연둣빛. 바닥 자리 표시 없이 하늘에서 비스듬히 플레이어만 비춘다 */
const BEAM_COLOR = 0xc9ff8a;

export class CostumeFx {
  readonly points: THREE.Points;
  readonly beam: THREE.Mesh;
  private bits: Bit[] = [];
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private info: THREE.BufferAttribute;
  private live = 0;
  private next = 0;
  private beamT = 0;
  private beamDur = 1;
  private beamPeak = 0;
  private c = new THREE.Color();

  /** beamMat: 틈 광선과 같은 종류의 재질(같은 셰이더를 쓴다) */
  constructor(beamMat: THREE.MeshBasicMaterial) {
    const geo = new THREE.BufferGeometry();
    const attr = (name: string, n: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(MAX * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr("position", 3);
    this.col = attr("aColor", 4);
    this.info = attr("aInfo", 4);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas() }, uH: { value: 400 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    this.points.visible = false;
    this.points.onBeforeRender = (r) => {
      mat.uniforms.uH.value = r.domElement.height / 2;
      mat.uniformsNeedUpdate = true;
    };
    for (let i = 0; i < MAX; i++)
      this.bits.push({ on: false, cell: 0, t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grav: 0, drag: 1, sway: 0, size: 0, rot: 0, spin: 0, phase: 0, twinkle: false, bounce: false, add: 0, alpha: 1 });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.6, 3.4, 20, 1, true).translate(0, 1.7, 0), beamMat);
    beamMat.color.setHex(BEAM_COLOR);
    this.beam.renderOrder = 4;
    this.beam.visible = false;
  }

  clear() {
    for (const b of this.bits) b.on = false;
    this.live = 0;
    this.beamT = 0;
    this.points.visible = this.beam.visible = false;
  }

  private emit(cell: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: number, o: Partial<Bit> = {}) {
    // 빈자리부터 차례로 쓰고, 꽉 차면 가장 오래전에 쓴 자리를 덮는다
    const i = this.next;
    this.next = (i + 1) % MAX;
    const b = this.bits[i];
    if (!b.on) this.live++;
    b.on = true;
    b.cell = cell;
    b.t = 0;
    b.life = life;
    b.x = x;
    b.y = y;
    b.z = z;
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.size = size;
    b.grav = o.grav ?? 0;
    b.drag = o.drag ?? 1;
    b.sway = o.sway ?? 0;
    b.rot = o.rot ?? 0;
    b.spin = o.spin ?? 0;
    b.phase = Math.random() * 6.28;
    b.twinkle = !!o.twinkle;
    b.bounce = !!o.bounce;
    b.add = o.add ?? 0;
    b.alpha = o.alpha ?? 1;
    this.c.setHex(color);
    this.col.setXYZW(i, this.c.r, this.c.g, this.c.b, 0);
  }

  private zzz(x: number, y: number, z: number, i: number) {
    this.emit(ZZZ, x, y, z, rnd(0.15, 0.4) * (i % 2 ? 1 : -1), rnd(0.45, 0.7), rnd(0, 0.3), rnd(0.2, 0.3), rnd(0.9, 1.3), i % 2 ? 0xffffff : 0xcfd6ff, { sway: 0.5, rot: rnd(-0.3, 0.3) });
  }
  private feather(x: number, y: number, z: number, v = 1) {
    this.emit(FEATHER, x, y, z, rnd(-1.3, 1.3) * v, rnd(0.5, 1.7) * v, rnd(-0.6, 1.1) * v, rnd(0.18, 0.28), rnd(0.9, 1.5), 0xffffff, { grav: -1.5, drag: 0.16, sway: 0.7, rot: rnd(0, 6.28), spin: rnd(-2.5, 2.5) });
  }
  private snow(x: number, y: number, z: number) {
    this.emit(SNOW, x, y, z, rnd(-0.3, 0.3), rnd(-0.9, -0.45), rnd(-0.1, 0.4), rnd(0.13, 0.22), rnd(0.9, 1.5), 0xffffff, { sway: 0.5, rot: rnd(0, 1), spin: rnd(-1.5, 1.5) });
  }
  private gift(x: number, y: number, z: number, dir: number) {
    this.emit(GIFT, x, y, z, dir * rnd(0.7, 1.4), rnd(2.6, 3.5), rnd(0.2, 0.9), rnd(0.28, 0.36), 1.05, GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)], { grav: -8, spin: -dir * rnd(1.5, 4), rot: rnd(-0.3, 0.3), bounce: true });
  }
  private star(x: number, y: number, z: number, r: number) {
    const a = rnd(0, 6.28);
    const d = r * Math.sqrt(Math.random());
    this.emit(STAR, x + Math.cos(a) * d, y + rnd(-0.6, 0.7), z + Math.sin(a) * d, Math.cos(a) * 0.35, rnd(0.1, 0.5), Math.sin(a) * 0.35, rnd(0.18, 0.36), rnd(0.55, 1), STAR_COLORS[Math.floor(Math.random() * 3)], { twinkle: true, add: 0.45, spin: rnd(-1, 1) });
  }

  /** 하늘에서 광선을 내려 비춘다. tilt: 뒤·옆에서 비스듬히 들어와 앞줄 얼굴을 가리지 않는다(처음 화면에서는 곧게) */
  shine(x: number, y: number, z: number, sec: number, peak: number, tilt: number) {
    this.beamT = this.beamDur = sec;
    this.beamPeak = peak;
    this.beam.position.set(x, y, z);
    this.beam.rotation.set(0.12 * Math.abs(tilt), 0, -0.52 * tilt);
  }

  /**
   * 의상 효과 한 번. 지나온 자리(z0 → z1, 앞이 -z)에 뿌리고, k는 양(0.5 질주, 1 새치기, 1.6 Perfect).
   * side: 옆으로 비켜 간 쪽(-1 왼쪽, 1 오른쪽)
   */
  trail(id: CostumeId, x: number, y: number, z0: number, z1: number, k: number, side: number) {
    const n = (v: number) => Math.max(1, Math.round(v * k));
    // 절반은 지나온 길 위에, 절반은 착지한 자리 양옆에 뿌린다. 지나온 길은 곧 화면 아래로 빠지고, 앞줄 쪽은 얼굴이 가려지므로 비운다
    const put = (i: number, y0: number, y1: number, f: (x: number, y: number, z: number) => void) => {
      const s = i % 4 < 2 ? 1 : -1;
      if (i % 2) f(x + s * rnd(0.1, 0.6), y + rnd(y0, y1), z1 + (z0 - z1) * rnd(0.15, 0.7));
      else f(x + s * rnd(0.4, 0.95), y + rnd(y0, y1), z1 + rnd(-0.15, 0.7));
    };
    if (id === "pajama") {
      for (let i = 0, m = n(4); i < m; i++) put(i, 0.5, 0.95, (a, b, c) => this.zzz(a, b, c, i));
      for (let i = 0, m = n(9); i < m; i++) put(i, 0.4, 1, (a, b, c) => this.feather(a, b, c));
    } else if (id === "santa") {
      for (let i = 0, m = n(11); i < m; i++) put(i, 0.8, 1.7, (a, b, c) => this.snow(a, b, c));
      for (let i = 0, m = n(1.3); i < m; i++) this.gift(x + (i % 2 ? 0.25 : -0.25) * side, y + 0.5, z1 + 0.25, i % 2 ? side : -side);
    } else {
      for (let i = 0, m = n(10); i < m; i++) put(i, 0.1, 0.8, (a, b, c) => this.star(a, b, c, 0.25));
      if (k >= 0.9) this.shine(x, y, z1, k > 1.2 ? 0.6 : 0.42, k > 1.2 ? 0.6 : 0.45, side);
    }
  }

  /** 옷장에서 입어 볼 때·손님을 만났을 때: 한 사람 둘레에 넉넉히 터뜨린다 */
  pop(id: CostumeId, x: number, y: number, z: number, k = 1, beamTilt = 0) {
    const n = (v: number) => Math.round(v * k);
    if (id === "pajama") {
      for (let i = 0; i < n(4); i++) this.zzz(x + (i % 2 ? 1 : -1) * rnd(0.35, 0.7), y + rnd(0.8, 1.35), z + rnd(-0.1, 0.4), i);
      for (let i = 0; i < n(16); i++) this.feather(x + rnd(-0.25, 0.25), y + rnd(0.6, 1.2), z + rnd(-0.2, 0.3), 1.35);
    } else if (id === "santa") {
      for (let i = 0; i < n(20); i++) this.snow(x + rnd(-1.1, 1.1), y + rnd(1, 2.3), z + rnd(-0.6, 0.6));
      for (let i = 0; i < n(4); i++) this.gift(x + (i % 2 ? 0.25 : -0.25), y + 0.5, z + rnd(-0.1, 0.2), i % 2 ? 1 : -1);
    } else {
      for (let i = 0; i < n(18); i++) this.star(x, y + 0.85, z, 0.95);
      this.shine(x, y, z, 1.1, 0.6, beamTilt);
    }
  }

  /** 줄에 선 손님이 한눈에 띄게 머리 옆에 가끔 하나씩 띄운다 */
  hint(id: CostumeId, x: number, y: number, z: number) {
    if (id === "pajama") this.zzz(x + 0.3, y + 0.1, z, 1);
    else if (id === "santa") for (let i = 0; i < 2; i++) this.snow(x + rnd(-0.5, 0.5), y + 0.3, z + rnd(-0.3, 0.3));
    else this.star(x, y, z, 0.5);
  }

  /** 멀리 안개 너머에서 반짝: 손님이 줄에 섰다 */
  glimmer(id: CostumeId, x: number, y: number, z: number) {
    const color = id === "pajama" ? 0xaab8ff : id === "santa" ? 0xff8a80 : 0xd6ff9a;
    this.emit(GLOW, x, y, z, 0, 0, 0, 1.9, 1.2, color, { twinkle: true, add: 0.7, alpha: 0.7 });
    this.emit(STAR, x, y + 0.2, z, 0, 0, 0, 1.2, 1.2, 0xffffff, { twinkle: true, add: 0.6, spin: 1.2 });
  }

  /** 사진 찍는 불빛(외계인을 본 사람) */
  flash(x: number, y: number, z: number) {
    this.emit(STAR, x, y, z, 0, 0, 0, 0.75, 0.3, 0xffffff, { twinkle: true, add: 0.5 });
    this.emit(GLOW, x, y, z, 0, 0, 0, 0.65, 0.3, 0xdff4ff, { twinkle: true, add: 0.8 });
  }

  update(dt: number) {
    if (this.beamT > 0) {
      this.beamT -= dt;
      const t = 1 - Math.max(0, this.beamT) / this.beamDur;
      this.beam.visible = this.beamT > 0;
      // 확 켜졌다가 가늘어지며 꺼진다
      const w = Math.min(1, t * 7) * (1 - 0.35 * t);
      this.beam.scale.set(w, 1, w);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = this.beamPeak * Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.2);
    } else this.beam.visible = false;
    this.points.visible = this.live > 0;
    if (!this.live) return;
    for (let i = 0; i < MAX; i++) {
      const b = this.bits[i];
      if (b.on) {
        b.t += dt;
        if (b.t >= b.life) {
          b.on = false;
          this.live--;
        }
      }
      if (!b.on) {
        this.info.setX(i, 0);
        this.col.setW(i, 0);
        continue;
      }
      const k = b.t / b.life;
      if (b.drag < 1) {
        const d = Math.pow(b.drag, dt);
        b.vx *= d;
        b.vz *= d;
        b.vy *= d;
      }
      b.vy += b.grav * dt;
      b.x += (b.vx + Math.sin(b.t * 5 + b.phase) * b.sway) * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.bounce && b.y < 0.16 && b.vy < 0) {
        b.y = 0.16;
        b.vy *= -0.45;
        b.vx *= 0.6;
        b.spin *= -0.5;
      }
      b.rot += b.spin * dt;
      const grow = b.twinkle ? Math.sin(Math.PI * k) : Math.min(1, b.t * 9);
      this.pos.setXYZ(i, b.x, b.y, b.z);
      this.info.setXYZW(i, b.size * grow, b.rot, b.cell, b.add);
      this.col.setW(i, b.alpha * Math.min(1, (1 - k) * 3.2));
    }
    this.pos.needsUpdate = this.col.needsUpdate = this.info.needsUpdate = true;
  }
}
