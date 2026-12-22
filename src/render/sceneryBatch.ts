import * as THREE from "three";
import { toon } from "./characters";

/**
 * 배경 블록 묶기: 테마의 텍스처를 한 장(아틀라스)으로 모으고, 블록 안의 정적 메시를 재질 세 개로 합친다.
 * - 불투명: 툰·발광·무광(basic) 재질을 한 셰이더로 그린다. 색과 스스로 내는 빛을 정점에 담는다(basic = 색 0 + 빛만)
 * - 도려내기: 간판·펜스처럼 알파로 잘라내는 것(불투명에 섞으면 화면 전체가 앞 픽셀 가려내기를 못 써서 따로 둔다)
 * - 반투명: 빛 번짐(가산)과 안개·연기(일반)를 곱한 알파 하나로 같이 그린다. 카메라를 보는 빛(billboard)도 여기 들어간다
 *
 * 카메라는 늘 줄 뒤(+z) 위에서 앞(-z)을 보므로, 어느 자리에서도 보일 수 없는 면(뒷면·바닥 쪽·바깥쪽)은 만들 때 뺀다.
 */

/** 타일 둘레 여백(px). 가장자리 색을 늘여 채워, 멀리서 작은 밉맵을 써도 옆 타일 색이 번지지 않는다 */
const PAD = 16;
const MAX_W = 2048;
/** 이만큼 삼각형을 처리할 때마다 yield한다 */
const TRI_CHUNK = 1500;

interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 한 번에 올리는 텍스처 넓이(px). 조각 하나는 나누지 않으므로 조금 넘을 수 있다 */
const UPLOAD_PX = 150_000;
/** World가 새 배경을 화면 밖에서 미리 그리는 프레임 수(블록을 두 개씩 그린다) */
const WARM_FRAMES = 7;
/** 배경을 한 번이라도 그린 렌더러(첫 화면 뒤부터 안다) */
let renderer: THREE.WebGLRenderer | null = null;

const align = (n: number) => Math.ceil(n / PAD) * PAD;

class Atlas {
  readonly tiles = new Map<THREE.Texture, Tile>();
  W = 1024;
  H = 0;
  white: Tile = { x: 0, y: 0, w: PAD, h: PAD };
  texture: THREE.Texture | null = null;
  /** 아직 한 장으로 합치지 않은 조각들(여백 포함). 한 번에 올리면 끊기므로 나눠 올린다 */
  private parts: { c: HTMLCanvasElement; x: number; y: number }[] = [];
  private sent = 0;
  private gpu: unknown = null;
  private frame = -1;
  /** 미리 그리는 프레임마다 올릴 넓이 */
  warmPx = UPLOAD_PX;

  /** 높이 순 선반 채우기로 자리를 정하고, 여백을 두른 조각을 텍스처마다 한 번씩 yield하며 만든다 */
  *build(texs: THREE.Texture[], anisotropy: number): Generator<void, void> {
    const items = texs.map((t) => {
      const c = t.image as HTMLCanvasElement;
      return { t, c, w: c.width, h: c.height };
    });
    items.sort((a, b) => b.h - a.h || b.w - a.w);
    const cells: { c: HTMLCanvasElement | null; w: number; h: number; tile: Tile }[] = items.map((it) => {
      const tile: Tile = { x: 0, y: 0, w: it.w, h: it.h };
      this.tiles.set(it.t, tile);
      return { c: it.c, w: it.w, h: it.h, tile };
    });
    cells.push({ c: null, w: PAD, h: PAD, tile: this.white });
    // 폭 두 가지 중 넓이가 작은 쪽
    let best = Infinity;
    for (const W of [1024, MAX_W]) {
      const H = this.shelve(cells, W);
      if (H <= MAX_W && W * H < best) {
        best = W * H;
        this.W = W;
      }
    }
    if (best === Infinity) this.W = MAX_W;
    this.H = this.shelve(cells, this.W);
    yield;
    for (const { c, tile: t } of cells) {
      const { w, h } = t;
      const canvas = document.createElement("canvas");
      canvas.width = w + PAD * 2;
      canvas.height = h + PAD * 2;
      const x = canvas.getContext("2d")!;
      this.parts.push({ c: canvas, x: t.x - PAD, y: t.y - PAD });
      if (!c) {
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, canvas.width, canvas.height);
        continue;
      }
      const r = PAD + w;
      const b = PAD + h;
      x.drawImage(c, PAD, PAD);
      // 여백: 네 변과 네 모서리의 마지막 픽셀을 늘인다
      x.imageSmoothingEnabled = false;
      x.drawImage(c, 0, 0, 1, h, 0, PAD, PAD, h);
      x.drawImage(c, w - 1, 0, 1, h, r, PAD, PAD, h);
      x.drawImage(c, 0, 0, w, 1, PAD, 0, w, PAD);
      x.drawImage(c, 0, h - 1, w, 1, PAD, b, w, PAD);
      x.drawImage(c, 0, 0, 1, 1, 0, 0, PAD, PAD);
      x.drawImage(c, w - 1, 0, 1, 1, r, 0, PAD, PAD);
      x.drawImage(c, 0, h - 1, 1, 1, 0, b, PAD, PAD);
      x.drawImage(c, w - 1, h - 1, 1, 1, r, b, PAD, PAD);
      yield;
    }
    // three에는 빈 자리(texStorage2D)만 잡게 하고, 내용은 upload가 조각별로 채운다
    const tex = new THREE.Texture({ width: this.W, height: this.H } as unknown as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.flipY = false;
    tex.mipmapsAutoUpdate = false;
    tex.source.dataReady = false;
    tex.needsUpdate = true;
    this.texture = tex;
  }

  /**
   * 한 프레임에 한 번만 px만큼 올린다. 올리기 명령은 바로 돌아오고 비용은 GPU 쪽에서 나중에 들어서,
   * 걸린 시간으로는 나눌 수 없다. 프레임이 바뀌었는지는 렌더 횟수로 안다
   */
  uploadStep(r: THREE.WebGLRenderer, px: number) {
    const f = r.info.render.frame;
    if (f === this.frame) return;
    this.frame = f;
    this.upload(r, px);
  }

  /** 아직 올리지 않은 넓이(px) */
  remaining(): number {
    let n = 0;
    for (let i = this.sent; i < this.parts.length; i++) n += this.parts[i].c.width * this.parts[i].c.height;
    return n;
  }

  /** 조각을 px 픽셀 넘을 때까지 GPU에 올린다. 다 올리면 밉맵을 만든다 */
  upload(r: THREE.WebGLRenderer, px: number) {
    const tex = this.texture!;
    const props = r.properties as unknown as { get(o: object): { __webglTexture?: WebGLTexture } };
    let gpu = props.get(tex).__webglTexture;
    if (gpu && gpu === this.gpu && this.sent >= this.parts.length) return;
    if (!gpu) {
      r.initTexture(tex);
      gpu = props.get(tex).__webglTexture;
    }
    if (gpu !== this.gpu) {
      // 처음이거나 GPU 컨텍스트가 되살아나 새 텍스처가 된 경우: 처음부터 올린다
      this.gpu = gpu;
      this.sent = 0;
    }
    const gl = r.getContext() as WebGL2RenderingContext;
    const st = r.state as unknown as { bindTexture(t: number, x: unknown): void; unbindTexture(): void; pixelStorei(n: number, v: number | boolean): void };
    let done = 0;
    st.bindTexture(gl.TEXTURE_2D, gpu);
    st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    st.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    while (this.sent < this.parts.length && done < px) {
      const p = this.parts[this.sent++];
      gl.texSubImage2D(gl.TEXTURE_2D, 0, p.x, p.y, gl.RGBA, gl.UNSIGNED_BYTE, p.c);
      done += p.c.width * p.c.height;
    }
    if (this.sent >= this.parts.length) gl.generateMipmap(gl.TEXTURE_2D);
    st.unbindTexture();
  }

  private shelve(cells: { w: number; h: number; tile: Tile }[], W: number): number {
    let x = 0;
    let y = 0;
    let row = 0;
    for (const c of cells) {
      const cw = align(c.w) + PAD * 2;
      const ch = align(c.h) + PAD * 2;
      if (x + cw > W) {
        x = 0;
        y += row;
        row = 0;
      }
      c.tile.x = x + PAD;
      c.tile.y = y + PAD;
      x += cw;
      row = Math.max(row, ch);
    }
    return y + row;
  }
}

// ───────── 재질 ─────────

function solidHook(sh: { vertexShader: string; fragmentShader: string }) {
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec3 glowColor;\nvarying vec3 vGlow;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvGlow = glowColor;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vGlow;")
    .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vGlow * sampledDiffuseColor.rgb;");
}

function blendHook(sh: { vertexShader: string; fragmentShader: string }) {
  // billboard.xy: 카메라 쪽 평면에서 밀 거리, z: 1이면 가산 혼합
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec3 billboard;\nvarying float vAdd;")
    .replace("#include <project_vertex>", "#include <project_vertex>\n\tvAdd = billboard.z;\n\tmvPosition.xy += billboard.xy;\n\tgl_Position = projectionMatrix * mvPosition;");
  // 안개 끝에 가까운 빛은 서서히 사라지게 해, 안개 너머 블록을 숨길 때 툭 꺼지지 않는다
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vAdd;")
    .replace("#include <premultiplied_alpha_fragment>", "#ifdef USE_FOG\n\tgl_FragColor.a *= 1.0 - smoothstep( 0.92, 1.0, fogFactor );\n#endif\n#include <premultiplied_alpha_fragment>\n\tgl_FragColor.a *= 1.0 - vAdd;");
}

export interface BatchMats {
  solid: THREE.MeshToonMaterial;
  cut: THREE.MeshToonMaterial;
  blend: THREE.MeshBasicMaterial;
}

export function batchMaterials(map: THREE.Texture): BatchMats {
  const mk = (alphaTest: number) => {
    const m = new THREE.MeshToonMaterial({ color: 0xffffff, map, vertexColors: true, gradientMap: toon(0xffffff).gradientMap, alphaTest });
    m.onBeforeCompile = solidHook;
    m.customProgramCacheKey = () => "scenery-solid";
    return m;
  };
  const blend = new THREE.MeshBasicMaterial({ color: 0xffffff, map, vertexColors: true, transparent: true, depthWrite: false, premultipliedAlpha: true });
  blend.onBeforeCompile = blendHook;
  blend.customProgramCacheKey = () => "scenery-blend";
  return { solid: mk(0), cut: mk(0.5), blend };
}

// ───────── 합치기 ─────────

/** 자라는 임시 버퍼(한 장면을 만드는 동안 블록끼리 돌려 쓴다) */
class Bucket {
  n = 0;
  ni = 0;
  pos = new Float32Array(4096 * 3);
  nor = new Int8Array(4096 * 4);
  uv = new Uint16Array(4096 * 2);
  col = new Uint16Array(4096 * 4);
  /** 불투명: 스스로 내는 빛 */
  glow = new Uint16Array(4096 * 4);
  /** 반투명: 카메라 평면으로 밀 거리 + 가산 여부 */
  bb = new Float32Array(4096 * 3);
  idx = new Uint16Array(8192);
  reset() {
    this.n = this.ni = 0;
  }
  reserve(v: number, i: number) {
    const grow = <T extends Float32Array | Int8Array | Uint16Array>(a: T, need: number): T => {
      if (a.length >= need) return a;
      const b = new (a.constructor as new (n: number) => T)(Math.max(need, a.length * 2));
      b.set(a);
      return b;
    };
    const nv = this.n + v;
    this.pos = grow(this.pos, nv * 3);
    this.nor = grow(this.nor, nv * 4);
    this.uv = grow(this.uv, nv * 2);
    this.col = grow(this.col, nv * 4);
    this.glow = grow(this.glow, nv * 4);
    this.bb = grow(this.bb, nv * 3);
    this.idx = grow(this.idx, this.ni + i);
  }
  geometry(blend: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute("position", new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2, true));
    g.setAttribute("color", new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true));
    if (blend) g.setAttribute("billboard", new THREE.BufferAttribute(this.bb.slice(0, n * 3), 3));
    else {
      g.setAttribute("normal", new THREE.BufferAttribute(this.nor.slice(0, n * 4), 4, true));
      g.setAttribute("glowColor", new THREE.BufferAttribute(this.glow.slice(0, n * 4), 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingBox();
    if (blend) g.boundingBox!.expandByScalar(this.maxBB());
    g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
    return g;
  }
  private maxBB() {
    let m = 0;
    for (let i = 0; i < this.n; i++) m = Math.max(m, Math.abs(this.bb[i * 3]), Math.abs(this.bb[i * 3 + 1]));
    return m * Math.SQRT2;
  }
}

type AnyMat = THREE.MeshToonMaterial & THREE.MeshBasicMaterial;

export interface BatchOptions {
  anisotropy: number;
  /** 한쪽 면만 있는 얇은 지오메트리(양면 재질이면 뒷면을 따로 만든다) */
  open: Set<THREE.BufferGeometry>;
  /** 화면에서 작게 보이는 부품을 더 거친 지오메트리로 바꾼다 */
  detail: (g: THREE.BufferGeometry, m: THREE.Matrix4, mat: THREE.Material) => THREE.BufferGeometry;
}

/** 합치기 전 블록들을 받아 합친 블록들을 돌려준다. 텍스처 한 장·삼각형 TRI_CHUNK개마다 yield한다 */
export function* batchBlocksJob(raw: THREE.Group[], opt: BatchOptions): Generator<void, { blocks: THREE.Group[]; sources: THREE.Texture[] }> {
  const texs = new Set<THREE.Texture>();
  for (const b of raw)
    b.traverse((o) => {
      const map = ((o as THREE.Mesh).material as AnyMat | undefined)?.map;
      if (map) texs.add(map);
    });
  const atlas = new Atlas();
  yield* atlas.build([...texs], opt.anisotropy);
  const mats = batchMaterials(atlas.texture!);
  const w = new Writer(atlas, opt);
  const blocks: THREE.Group[] = [];
  for (const b of raw) {
    // 합치는 동안에도 프레임마다 텍스처를 조금씩 올린다
    const job = mergeBlock(b, w, mats);
    let step = job.next();
    while (!step.done) {
      if (renderer) atlas.uploadStep(renderer, UPLOAD_PX);
      yield;
      step = job.next();
    }
    const out = step.value;
    // 남은 텍스처는 미리 그리는 동안 나눠 올리고, 이미 화면에 올랐으면(live: 첫 장면·GPU 컨텍스트 복구) 그리기 직전에 모두 올린다
    out.traverse((c) => {
      c.onBeforeRender = (r) => {
        renderer = r;
        if (out.userData.live) atlas.upload(r, Infinity);
        else atlas.uploadStep(r, atlas.warmPx);
      };
    });
    blocks.push(out);
    yield;
  }
  atlas.warmPx = Math.max(UPLOAD_PX, atlas.remaining() / WARM_FRAMES);
  return { blocks, sources: [...texs] };
}

function* mergeBlock(raw: THREE.Group, w: Writer, mats: BatchMats): Generator<void, THREE.Group> {
  raw.updateMatrixWorld(true);
  const out = new THREE.Group();
  out.userData = { ...raw.userData, receiversReady: true };
  // 흔들리는 묶음(userData.sway)은 제 원점을 가진 채 따로 합친다
  const roots: THREE.Object3D[] = [raw];
  raw.traverse((o) => {
    if (o !== raw && o.userData.sway !== undefined) roots.push(o);
  });
  const bounds = new THREE.Box3();
  const inv = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  for (const root of roots) {
    const sway = root !== raw;
    const meshes: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D) => {
      for (const c of o.children) {
        if (c.userData.sway !== undefined) continue;
        if ((c as THREE.Mesh).isMesh) meshes.push(c as THREE.Mesh);
        walk(c);
      }
    };
    if ((root as THREE.Mesh).isMesh) meshes.push(root as THREE.Mesh);
    walk(root);
    inv.copy(root.matrixWorld).invert();
    w.begin(sway);
    let since = 0;
    for (const mesh of meshes) {
      m.multiplyMatrices(inv, mesh.matrixWorld);
      since += w.add(mesh, m);
      if (since > TRI_CHUNK) {
        since = 0;
        yield;
      }
    }
    let parent: THREE.Object3D = out;
    if (sway) {
      parent = new THREE.Group();
      parent.userData = { ...root.userData };
      parent.position.copy(root.position);
      parent.rotation.copy(root.rotation);
      parent.scale.copy(root.scale);
      out.add(parent);
    }
    for (const [bk, mat, recv] of [
      [w.solid, mats.solid, false],
      [w.recv, mats.solid, true],
      [w.cut, mats.cut, false],
      [w.blend, mats.blend, false],
    ] as const) {
      if (!bk.ni) continue;
      const mesh = new THREE.Mesh(bk.geometry(mat === mats.blend), mat);
      mesh.receiveShadow = recv;
      // 블록 안에서 움직이지 않는다(블록이 움직이면 부모 행렬만 곱한다)
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      const box = mesh.geometry.boundingBox!.clone();
      if (sway) box.translate(root.position).expandByScalar(0.25);
      bounds.union(box);
    }
    yield;
  }
  out.userData.bounds = bounds;
  return out;
}

const c1 = new THREE.Color();
const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tC = new THREE.Vector3();
const u16 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);

/** 메시 하나를 알맞은 묶음에 쓴다 */
class Writer {
  solid = new Bucket();
  recv = new Bucket();
  cut = new Bucket();
  blend = new Bucket();
  private atlas: Atlas;
  private opt: BatchOptions;
  private P = new Float32Array(3072);
  private N = new Float32Array(3072);
  private map = new Int32Array(1024);
  private sway = false;
  constructor(atlas: Atlas, opt: BatchOptions) {
    this.atlas = atlas;
    this.opt = opt;
  }
  begin(sway: boolean) {
    this.sway = sway;
    this.solid.reset();
    this.recv.reset();
    this.cut.reset();
    this.blend.reset();
  }

  /** 처리한 삼각형 수를 돌려준다 */
  add(mesh: THREE.Mesh, m: THREE.Matrix4): number {
    const mat = mesh.material as AnyMat;
    const isToon = !!mat.isMeshToonMaterial;
    const isBlend = mat.transparent;
    const map = mat.map as THREE.Texture | null;
    const geo = this.opt.detail(mesh.geometry, m, mat);
    const e = m.elements;
    const gp = geo.getAttribute("position").array as Float32Array;
    const gn = geo.getAttribute("normal").array as Float32Array;
    const gu = geo.getAttribute("uv").array as Float32Array;
    const nv = gp.length / 3;
    if (this.map.length < nv) {
      this.P = new Float32Array(nv * 3);
      this.N = new Float32Array(nv * 3);
      this.map = new Int32Array(nv);
    }
    const { P, N, map: vm } = this;
    const bb = mesh.userData.billboard === true;
    // 법선은 역전치 행렬로(배율이 축마다 달라도 맞게)
    const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1;
    const sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6] || 1;
    const sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10] || 1;
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < nv; i++) {
      const j = i * 3;
      const x = gp[j];
      const y = gp[j + 1];
      const z = gp[j + 2];
      const wx = bb ? e[12] : e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = bb ? e[13] : e[1] * x + e[5] * y + e[9] * z + e[13];
      P[j] = wx;
      P[j + 1] = wy;
      P[j + 2] = bb ? e[14] : e[2] * x + e[6] * y + e[10] * z + e[14];
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      const nx = gn[j] / sx;
      const ny = gn[j + 1] / sy;
      const nz = gn[j + 2] / sz;
      const ax = e[0] * nx + e[4] * ny + e[8] * nz;
      const ay = e[1] * nx + e[5] * ny + e[9] * nz;
      const az = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = 127 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
      N[j] = ax * l;
      N[j + 1] = ay * l;
      N[j + 2] = az * l;
    }
    // 바닥처럼 얇고 낮은 판만 그림자를 받는다(다리 상판)
    const recv = isToon && !!map && maxY - minY < 0.3 && maxY < 0.45 && minX < 1.6 && maxX > -1.6;
    const bk = isBlend ? this.blend : mat.alphaTest > 0 ? this.cut : recv ? this.recv : this.solid;

    // 색·빛
    const c = mat.color;
    const additive = isBlend && mat.blending === THREE.AdditiveBlending ? 1 : 0;
    const open = this.opt.open.has(mesh.geometry);
    // 속이 빈 덩어리(빛기둥·연기)는 앞뒤 두 겹으로 겹쳐 그리는 대신, 앞면만 두 겹만큼 진하게 그린다
    let op = isBlend ? mat.opacity : 1;
    if (isBlend && !open) op = additive ? op * 2 : 1 - (1 - op) * (1 - op);
    const a = u16(op);
    let cr = u16(c.r);
    let cg = u16(c.g);
    let cb = u16(c.b);
    let gr = 0;
    let gg = 0;
    let gb = 0;
    if (!isBlend) {
      if (isToon) {
        c1.copy(mat.emissive).multiplyScalar(mat.emissiveIntensity);
        gr = u16(c1.r);
        gg = u16(c1.g);
        gb = u16(c1.b);
      } else {
        gr = cr;
        gg = cg;
        gb = cb;
        cr = cg = cb = 0;
      }
    }

    // 텍스처 자리
    const t = map ? this.atlas.tiles.get(map)! : this.atlas.white;
    const u0 = (map ? t.x : t.x + t.w / 2) / this.atlas.W;
    // 아틀라스는 위아래를 뒤집지 않고 올리므로 v가 아래로 자란다
    const v0 = (map ? t.y + t.h : t.y + t.h / 2) / this.atlas.H;
    const us = map ? t.w / this.atlas.W : 0;
    const vs = map ? -t.h / this.atlas.H : 0;

    const gi = geo.index!.array;
    const nt = gi.length / 3;
    const passes = !isBlend && mat.side === THREE.DoubleSide && open ? 2 : 1;
    // 반투명 판은 한 면만 그리므로 카메라 쪽을 보게 뒤집는다
    const away = isBlend && open && !bb && this.facesAway(P, gi[0] * 3, gi[1] * 3, gi[2] * 3);
    bk.reserve(nv * passes, gi.length * passes);
    for (let pass = 0; pass < passes; pass++) {
      const flip = pass === 1 || away;
      const sgn = flip ? -1 : 1;
      for (let i = 0; i < nv; i++) vm[i] = -1;
      for (let k = 0; k < nt; k++) {
        const i0 = gi[k * 3];
        const i1 = gi[k * 3 + (flip ? 2 : 1)];
        const i2 = gi[k * 3 + (flip ? 1 : 2)];
        if (!isBlend && this.hidden(P, i0 * 3, i1 * 3, i2 * 3)) continue;
        for (const i of [i0, i1, i2]) {
          let o = vm[i];
          if (o < 0) {
            o = vm[i] = bk.n++;
            const j = i * 3;
            const o3 = o * 3;
            const o4 = o * 4;
            bk.pos[o3] = P[j];
            bk.pos[o3 + 1] = P[j + 1];
            bk.pos[o3 + 2] = P[j + 2];
            bk.uv[o * 2] = u16(u0 + gu[i * 2] * us);
            bk.uv[o * 2 + 1] = u16(v0 + gu[i * 2 + 1] * vs);
            bk.col[o4] = cr;
            bk.col[o4 + 1] = cg;
            bk.col[o4 + 2] = cb;
            bk.col[o4 + 3] = a;
            if (isBlend) {
              bk.bb[o3] = bb ? gp[j] * Math.sqrt(sx) : 0;
              bk.bb[o3 + 1] = bb ? gp[j + 1] * Math.sqrt(sy) : 0;
              bk.bb[o3 + 2] = additive;
            } else {
              bk.nor[o4] = N[j] * sgn;
              bk.nor[o4 + 1] = N[j + 1] * sgn;
              bk.nor[o4 + 2] = N[j + 2] * sgn;
              bk.glow[o4] = gr;
              bk.glow[o4 + 1] = gg;
              bk.glow[o4 + 2] = gb;
            }
          }
          bk.idx[bk.ni++] = o;
        }
      }
    }
    return nt * passes;
  }

  /** 게임 카메라 자리(블록 뒤쪽 위)에서 뒷면이 보이는 판인지 */
  private facesAway(P: Float32Array, a: number, b: number, c: number): boolean {
    tA.fromArray(P, a);
    tB.fromArray(P, b).sub(tA);
    tC.fromArray(P, c).sub(tA);
    return tB.cross(tC).dot(tC.set(0, 6, 10).sub(tA)) < 0;
  }

  /**
   * 카메라가 어디 있어도 보이지 않는 면인지. 카메라는 늘 블록보다 +z 쪽, 높이 1.2 이상, |x| 2 안쪽에 있다.
   * 법선과 (카메라 - 면)의 내적이 항상 0 이하인 면만 뺀다
   */
  private hidden(P: Float32Array, a: number, b: number, c: number): boolean {
    const ux = P[b] - P[a];
    const uy = P[b + 1] - P[a + 1];
    const uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a];
    const vy = P[c + 1] - P[a + 1];
    const vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-12) return true; // 넓이 없는 삼각형(구 꼭대기)
    nx /= l;
    ny /= l;
    nz /= l;
    if (this.sway) return nz < -0.35 && ny < 0.1 && -nz > Math.abs(nx) + 0.15;
    if (ny > 0.01) return false;
    if (ny < -0.01 && Math.max(P[a + 1], P[b + 1], P[c + 1]) > 1.2) return false;
    // 길 양옆 물건의 바깥쪽 면은 옆으로도 볼 수 없다
    const px = P[a];
    const outward = Math.abs(px) > 2 && Math.min(Math.abs(P[b]), Math.abs(P[c])) > 2 && nx * px >= 0;
    return nz + (outward ? 0 : Math.abs(nx)) <= 0.001;
  }
}
