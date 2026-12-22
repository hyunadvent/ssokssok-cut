import * as THREE from "three";

/**
 * 피닉스의 주인: 등 뒤 불꽃 날개·불티·부활 불기둥.
 * 날개는 깃털 한 장마다 잎 모양 띠라 그리기 1번, 불티도 1번이다. 일렁임·날갯짓은 셰이더가 해서 매 프레임 정점을 고치지 않는다.
 * 깃털은 반투명이 아니라 끝을 잘라 내는 방식이라 겹쳐 칠하는 비용이 없다(발열)
 */
export interface PhoenixWings {
  obj: THREE.Group;
  tick(dt: number): void;
  /** 질주처럼 세게 퍼덕일지 */
  setFast(on: boolean): void;
  /** 되살아나는 동안(sec초): 날개를 활짝 펴고 불기둥을 세운다 */
  flare(sec: number): void;
  dispose(): void;
}

/** 불기둥이 다 솟은 뒤 스러지는 여운(초) */
const FLARE_TAIL = 0.25;
const EMBERS = 14;
/** 날개를 기울이고 펼치는 중심 높이 */
const WING_Y = 0.48;
/** 깃털 하나를 길이 방향으로 나눈 수 */
const SEG = 7;

/** 날개 뼈대(오른쪽, 어깨 → 손목 → 끝). 양팔을 벌린 정도의 길이 */
function boneAt(t: number): [number, number] {
  const a = [0.05, 0.4];
  const b = [0.22, 0.68];
  const c = [0.37, 0.64];
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
}

let wingGeo: THREE.BufferGeometry | null = null;
function wingGeometry(): THREE.BufferGeometry {
  if (wingGeo) return wingGeo;
  const pos: number[] = [];
  const leaf: number[] = []; // (길이 방향 0~1, 폭 -1~1, 박자, 안쪽 층 1·바깥 층 0)
  const idx: number[] = [];
  const feather = (side: number, x: number, y: number, z: number, ang: number, len: number, wid: number, phase: number, layer: number) => {
    const dx = Math.sin(ang);
    const dy = Math.cos(ang);
    const at = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      // 잎 모양: 뿌리는 가늘고 가운데가 넓다가 끝이 뾰족하다. 끝은 위로 살짝 휜다
      const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.75);
      const bend = t * t * len * 0.16;
      for (const u of [-1, 0, 1]) {
        const px = x + dx * len * t + dy * w * u - dy * bend * 0.4;
        const py = y + dy * len * t - dx * w * u + bend;
        pos.push(side * px, py, z + (u === 0 ? 0.012 : 0));
        leaf.push(t, u, phase, layer);
      }
      if (i < SEG) for (const k of [0, 1]) {
        const v = at + i * 3 + k;
        idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3);
      }
    }
  };
  const deg = Math.PI / 180;
  for (const side of [-1, 1]) {
    // 바깥 깃털 8장: 끝쪽은 옆 위로 길게, 몸쪽으로 갈수록 아래로 짧게
    for (let i = 0; i < 8; i++) {
      const k = i / 7;
      const [x, y] = boneAt(1 - k * 0.85);
      feather(side, x, y, 0.004 * i, (62 + k * 104) * deg, 0.37 - k * 0.11, 0.052, i * 1.3 + side, 0);
    }
    // 가운데 층 6장
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      const [x, y] = boneAt(1 - k * 0.85);
      feather(side, x, y, 0.045 + 0.004 * i, (70 + k * 92) * deg, 0.21 - k * 0.05, 0.043, i * 1.7 + 4 + side, 0.55);
    }
    // 뼈대를 덮는 짧은 층 6장(가장 밝다)
    for (let i = 0; i < 6; i++) {
      const [x, y] = boneAt(1 - i / 5.6);
      feather(side, x, y + 0.02, 0.085 + 0.003 * i, (78 + i * 13) * deg, 0.11, 0.036, i * 2.1 + 8 + side, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("leaf", new THREE.Float32BufferAttribute(leaf, 4));
  g.setIndex(idx);
  g.translate(0, -WING_Y, 0);
  return (wingGeo = g);
}

const WING_VS = /* glsl */ `
attribute vec4 leaf;
uniform float uFlap;
uniform float uOpen;
uniform float uTime;
varying vec4 vLeaf;
void main() {
  vLeaf = leaf;
  vec3 p = position;
  float s = sign( p.x );
  // 불꽃 일렁임: 끝으로 갈수록 크게
  float tip = leaf.x * leaf.x;
  p.x += sin( uTime * 7.0 + leaf.z * 2.0 + leaf.x * 4.0 ) * 0.018 * tip;
  p.y += sin( uTime * 9.0 + leaf.z * 3.1 ) * 0.022 * tip;
  p *= uOpen;
  // 날갯짓: 등뼈를 축으로 뒤로 접었다 편다(뒤에서 보는 카메라에는 폭이 좁아졌다 넓어진다) + 끝이 오르내린다
  float d = abs( p.x );
  float a = 0.3 + uFlap * 0.3;
  p.y += d * d * uFlap * 0.3;
  p.x = s * d * cos( a );
  p.z += d * sin( a );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
}`;
const WING_FS = /* glsl */ `
uniform float uTime;
uniform float uGlow;
varying vec4 vLeaf;
void main() {
  float t = vLeaf.x;
  float u = abs( vLeaf.y );
  // 불길이 뿌리에서 끝으로 흐른다. 끝은 불꽃 혀처럼 들쭉날쭉 잘린다
  float flow = sin( t * 11.0 - uTime * 6.5 + vLeaf.z * 1.7 ) * 0.5 + sin( t * 23.0 - uTime * 10.0 + vLeaf.y * 3.0 + vLeaf.z ) * 0.3;
  if ( t + u * 0.12 > 0.93 + flow * 0.09 ) discard;
  float heat = 1.0 - t * 0.95 + flow * 0.13 - u * 0.2 + vLeaf.w * 0.2;
  vec3 c = mix( vec3( 0.66, 0.035, 0.012 ), vec3( 1.0, 0.17, 0.015 ), smoothstep( 0.0, 0.38, heat ) );
  c = mix( c, vec3( 1.0, 0.46, 0.03 ), smoothstep( 0.35, 0.72, heat ) );
  c = mix( c, vec3( 1.0, 0.83, 0.25 ), smoothstep( 0.78, 1.15, heat ) );
  // 깃털 테두리를 짙게 해 한 장씩 갈라져 보이게 한다
  c *= 1.0 - 0.5 * smoothstep( 0.72, 1.0, u );
  gl_FragColor = vec4( c * uGlow, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const EMBER_VS = /* glsl */ `
attribute vec4 seed;
uniform float uTime;
uniform float uPx;
varying float vA;
void main() {
  float k = fract( uTime * ( 0.45 + seed.z * 0.35 ) + seed.w );
  vec3 p = vec3( seed.x + sin( uTime * 3.0 + seed.w * 20.0 ) * 0.04, seed.y + k * 0.6, 0.16 + k * 0.1 );
  vA = sin( 3.14159 * k );
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * ( 0.03 + 0.025 * seed.z ) * ( 1.0 - k * 0.6 ) * projectionMatrix[1][1] / -mv.z;
}`;
const EMBER_FS = /* glsl */ `
varying float vA;
void main() {
  float d = length( gl_PointCoord - 0.5 ) * 2.0;
  float a = ( 1.0 - smoothstep( 0.35, 1.0, d ) ) * vA;
  gl_FragColor = vec4( mix( vec3( 1.0, 0.28, 0.02 ), vec3( 1.0, 0.8, 0.3 ), 1.0 - d ), a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PILLAR_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const PILLAR_FS = /* glsl */ `
uniform float uTime;
uniform float uK;
varying vec2 vUv;
void main() {
  // 밝은 거리에서도 하얗게 날아가지 않게 빛을 더하지 않고 불꽃 색을 그대로 칠한다
  float a = vUv.x * 6.28318;
  float y = vUv.y;
  float n = sin( a * 4.0 + sin( y * 7.0 - uTime * 9.0 ) * 1.3 ) * 0.5 + sin( a * 9.0 - y * 8.0 + uTime * 7.0 ) * 0.28 + sin( a * 3.0 + y * 15.0 - uTime * 17.0 ) * 0.22;
  // 처음 0.2 동안 솟아오르고, 0.78부터 위로 흩어지며 사라진다
  float top = min( 1.0, uK * 5.0 ) * ( 0.8 + n * 0.2 );
  float out1 = smoothstep( 0.78, 1.0, uK );
  float edge = top - y;
  float body = smoothstep( 0.0, 0.06, edge ) * smoothstep( out1 * 1.3 - 0.3, out1 * 1.3, y + n * 0.12 + 0.001 );
  // 불길 사이 빈틈: 위로 갈수록 갈래가 벌어진다
  body *= 1.0 - smoothstep( 0.1, 0.55, -n ) * smoothstep( 0.1, 0.8, y ) * 0.85;
  float heat = edge * 0.95 + n * 0.28;
  vec3 c = mix( vec3( 0.8, 0.05, 0.01 ), vec3( 1.0, 0.24, 0.015 ), smoothstep( -0.05, 0.2, heat ) );
  c = mix( c, vec3( 1.0, 0.5, 0.04 ), smoothstep( 0.2, 0.5, heat ) );
  c = mix( c, vec3( 1.0, 0.82, 0.25 ), smoothstep( 0.6, 1.0, heat ) );
  // 앞쪽 불길은 옅게 해 되살아나는 모습이 비쳐 보인다
  gl_FragColor = vec4( c, body * ( gl_FrontFacing ? 0.42 : 0.92 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let emberGeo: THREE.BufferGeometry | null = null;
function emberGeometry(): THREE.BufferGeometry {
  if (emberGeo) return emberGeo;
  const seed: number[] = [];
  for (let i = 0; i < EMBERS; i++) {
    const r = (n: number) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    const f = (n: number) => Math.abs(r(n));
    seed.push((i % 2 ? 1 : -1) * (0.16 + f(1) * 0.46), 0.42 + f(2) * 0.3, f(3), f(4));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(EMBERS * 3), 3));
  g.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 4));
  return (emberGeo = g);
}
let pillarGeo: THREE.BufferGeometry | null = null;
const size = new THREE.Vector2();

/** 몸통(body)에 붙인다. 원점은 발밑 */
export function makePhoenixWings(): PhoenixWings {
  const obj = new THREE.Group();
  const time = { value: 0 };
  const wingMat = new THREE.ShaderMaterial({ vertexShader: WING_VS, fragmentShader: WING_FS, side: THREE.DoubleSide, uniforms: { uTime: time, uFlap: { value: 0 }, uOpen: { value: 1 }, uGlow: { value: 1.12 } } });
  const wings = new THREE.Mesh(wingGeometry(), wingMat);
  wings.position.set(0, WING_Y, 0.25);
  // 게임 카메라는 뒤쪽 위에서 내려다본다: 그쪽으로 눕혀 날개가 납작해 보이지 않게 한다
  wings.rotation.x = -0.45;
  wings.frustumCulled = false;
  const emberMat = new THREE.ShaderMaterial({ vertexShader: EMBER_VS, fragmentShader: EMBER_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uPx: { value: 800 } } });
  const embers = new THREE.Points(emberGeometry(), emberMat);
  embers.position.z = 0.2;
  embers.frustumCulled = false;
  embers.renderOrder = 6;
  embers.onBeforeRender = (r) => {
    // 점 크기는 지금 그리는 화면(번짐 효과를 켜면 따로 그리는 판) 높이에 맞춘다
    const t = r.getRenderTarget();
    emberMat.uniforms.uPx.value = (t ? t.height : r.getDrawingBufferSize(size).y) / 2;
  };
  pillarGeo ??= new THREE.CylinderGeometry(0.68, 0.46, 3.2, 20, 1, true).translate(0, 1.6, 0);
  const pillarMat = new THREE.ShaderMaterial({ vertexShader: PILLAR_VS, fragmentShader: PILLAR_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: time, uK: { value: 1 } } });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.frustumCulled = false;
  pillar.renderOrder = 7;
  obj.add(wings, embers, pillar);

  let phase = 0;
  let fast = false;
  let flareSec = 1;
  let flareT = flareSec;
  /** 처음 몇 프레임은 투명한 불기둥을 그려 셰이더를 미리 만든다(부활 순간에 끊기지 않게) */
  let warm = 3;
  return {
    obj,
    setFast: (on) => (fast = on),
    flare(sec) {
      flareSec = sec + FLARE_TAIL;
      flareT = 0;
    },
    tick(dt) {
      time.value = (time.value + dt) % 1000;
      phase += dt * (fast ? 15 : 2.6);
      const u = wingMat.uniforms;
      u.uFlap.value = Math.sin(phase) * (fast ? 1 : 0.55);
      pillar.visible = flareT < flareSec || warm-- > 0;
      if (flareT < flareSec) {
        flareT = Math.min(flareSec, flareT + dt);
        const k = flareT / flareSec;
        pillarMat.uniforms.uK.value = k;
        // 확 펼쳤다가 제 크기로 돌아온다
        u.uOpen.value = 1 + 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.7;
        u.uGlow.value = 1.12 + 0.5 * (1 - k);
      } else {
        u.uOpen.value = 1;
        u.uGlow.value = 1.12;
      }
    },
    dispose() {
      wingMat.dispose();
      emberMat.dispose();
      pillarMat.dispose();
    },
  };
}
