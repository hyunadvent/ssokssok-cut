import * as THREE from "three";
import type { Game, GameEvent, Person, Side } from "../game/Game";
import type { Theme } from "../game/themes";
import { TUNING, diff } from "../config/tuning";
import { ARM_REST, PLAYER_SKINS, buildCharacter, disposeRig, setExpression, tickRig, type CharacterRig } from "./characters";
import { GROUND_TILE, SPAN, buildScenery, setAnisotropy, type Scenery } from "./scenery";

/** 슬롯 한 칸의 월드 간격. 줄은 -z(화면 위쪽)로 이어진다. */
/** 줄 간격(한 칸). 틈이 빈자리로 또렷이 보이게 사람 사이를 띄운다 */
export const SP = 1.3;
/** 틈 고리 높이: 틈 뒷사람과 앞사람 머리 사이 빈자리에 오게 한다(너무 높으면 원근 때문에 더 앞 칸처럼 보인다) */
const GAP_MARK_Y = 1.1;
const slotZ = (s: number) => -s * SP;
/** 고개 돌림(라디안): 정확히 옆(90°)을 본다. 위에서 내려다보면 옆얼굴(코·눈)이 그 방향으로 튀어나와 보인다 */
const HEAD_TURN = Math.PI / 2;
/** 고개와 함께 몸통도 살짝 튼다 */
const BODY_TURN = 0.3;

interface PersonView {
  rig: CharacterRig;
  z: number; // 현재 표시 z
  bob: number;
}

interface Flyer {
  rig: CharacterRig;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
}

interface CrowdMember {
  rig: CharacterRig;
  phase: number;
  ox: number;
  row: number;
}

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  private game!: Game;
  private views = new Map<number, PersonView>(); // person.id -> view
  private player!: CharacterRig;
  private playerSkinId = "basic";
  private flyers: Flyer[] = [];
  private crowd: CrowdMember[] = [];
  private props = new THREE.Group();
  private ground: THREE.Mesh | null = null;
  private scenery!: Scenery;
  private swayers: THREE.Object3D[] = [];
  private motes: THREE.Points | null = null;
  private moteV: number[] = [];
  private gapMarkers = new Map<number, THREE.Mesh>();
  private ticketMeshes = new Map<number, THREE.Object3D>();
  private gate = new THREE.Group();
  private sparkles: THREE.Points;
  private glow: THREE.Mesh;

  // 플레이어 이동 연출
  private pz = 0; // 표시 z
  private px = 0;
  private moveFrom = 0;
  private moveTo = 0;
  private moveT = 1;
  private moveSide: Side = "left";
  private moveDur = TUNING.moveSec;
  private camZ = 0;
  private shake = 0;
  private time = 0;
  private caughtT = -1;
  private arrivalT = -1;
  private theme!: Theme;
  private crowdNear = 0;
  private squash = 0;
  private punch = 0;
  private nudgeT = 1;
  private nudgeSide: Side = "left";
  private caughtById = -1;
  private caughtSide: Side | null = null;
  /** 들켰을 때 플레이어가 끼어들다 붙잡히는 위치(판정자 옆). 연출 진행도 0..1 */
  private caughtZ = 0;
  private caughtFromZ = 0;
  private caughtFromX = 0;
  private caughtMoveT = 1;
  private exclaim: THREE.Sprite;
  /** 처음 세 틈: 틈 뒷사람(판정자) 머리 위에 보는 쪽을 알려 주는 표시 */
  private hintGapIds = new Set<number>();
  private hintCount = 0;
  private hintSprites = new Map<number, THREE.Sprite>();
  private hintMats = {
    left: World.hintMat("left"),
    right: World.hintMat("right"),
    phone: World.hintMat("phone"),
  };
  static readonly HINT_GAPS = 3;
  private hemi = new THREE.HemisphereLight(0xfff6ee, 0xc7b3c9, 1.55);
  private sun = new THREE.DirectionalLight(0xfff0dc, 1.55);
  private fill = new THREE.DirectionalLight(0xe6efff, 0.55);
  /** 카메라 배치(플레이어 기준). 플레이어가 화면 높이 약 75%에 오도록 맞춘 값 */
  cam = { y: 5.6, back: 4.2, ahead: 3.0, lookY: 0.4, fov: 48 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 조명: 위·앞에서 비추는 주광(옆으로 돌린 얼굴이 밝게 보이게) + 카메라 쪽 보조광 + 하늘/바닥 반사광
    this.scene.add(this.hemi, this.sun, this.fill, this.sun.target);
    this.sun.position.set(-2.5, 9, -4);
    this.fill.position.set(2, 4, 8);

    setAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.props, this.gate);

    // 반짝이(황금 티켓·Perfect)
    const sp = new THREE.BufferGeometry();
    const N = 40;
    sp.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.sparkles = new THREE.Points(sp, new THREE.PointsMaterial({ color: 0xffe066, size: 0.09, transparent: true, opacity: 0 }));
    this.scene.add(this.sparkles);
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false }));
    this.scene.add(this.glow);

    // 들켰을 때 머리 위에 뜨는 "!"
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    x.fillStyle = "#f04452";
    x.beginPath();
    x.arc(64, 64, 58, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#fff";
    x.font = "bold 96px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("!", 64, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.exclaim = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    this.exclaim.scale.setScalar(0.55);
    this.exclaim.renderOrder = 40;
    this.exclaim.visible = false;
    this.scene.add(this.exclaim);
  }

  /** 시선 표시 텍스처: 보는 쪽 화살표(좌·우) 또는 휴대폰(안전) */
  private static hintMat(kind: "left" | "right" | "phone"): THREE.SpriteMaterial {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const x = c.getContext("2d")!;
    const pill = (fill: string) => {
      x.fillStyle = "rgba(42,29,34,0.9)";
      x.beginPath();
      x.roundRect(6, 10, 244, 108, 54);
      x.fill();
      x.fillStyle = fill;
      x.beginPath();
      x.roundRect(14, 18, 228, 92, 46);
      x.fill();
    };
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "700 34px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    if (kind === "phone") {
      pill("#4cd964");
      x.fillStyle = "#2a2a36";
      x.beginPath();
      x.roundRect(40, 34, 34, 60, 8);
      x.fill();
      x.fillStyle = "#bff0ff";
      x.fillRect(46, 42, 22, 40);
      x.fillStyle = "#ffffff";
      x.fillText("어디든 OK", 158, 66);
    } else {
      pill("#ffffff");
      const d = kind === "left" ? -1 : 1;
      // 굵은 화살표(보는 쪽)
      x.save();
      x.translate(128, 64);
      x.scale(d, 1);
      x.fillStyle = "#ff8a3d";
      x.beginPath();
      x.moveTo(98, 0);
      x.lineTo(52, -38);
      x.lineTo(52, -16);
      x.lineTo(-30, -16);
      x.lineTo(-30, 16);
      x.lineTo(52, 16);
      x.lineTo(52, 38);
      x.closePath();
      x.fill();
      // 눈(보는 중)
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.ellipse(-68, 0, 26, 18, 0, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "#2a1d22";
      x.lineWidth = 5;
      x.stroke();
      x.fillStyle = "#2a1d22";
      x.beginPath();
      x.arc(-60, 0, 10, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  }

  /**
   * 튜토리얼 안내: 바로 다음 틈에 시선 표시가 떠 있으면 눌러야 할 쪽을 돌려준다.
   * 판정자가 보는 쪽의 반대편, 휴대폰을 보면 양쪽 다. 표시가 없으면 null.
   */
  tapGuide(): Side | "both" | null {
    const g = this.game;
    if (!g || g.phase !== "playing" || this.caughtSide) return null;
    const target = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    if (!target) return null;
    const sp = this.hintSprites.get(target.id);
    if (!sp || !sp.visible) return null;
    const judge = g.persons.get(target.slot - 1);
    if (!judge || judge.nextGaze) return null; // 곧 고개를 돌릴 때는 섣불리 알려 주지 않는다
    if (judge.gaze === "phone") return "both";
    if (judge.gaze === "left") return "right";
    if (judge.gaze === "right") return "left";
    return null;
  }

  private dropHint(id: number, sp: THREE.Sprite) {
    this.scene.remove(sp);
    for (const m of Object.values(sp.userData.mats as Record<string, THREE.Material>)) m.dispose();
    this.hintSprites.delete(id);
  }

  /** 시선 표시: 처음 세 틈만, 틈 뒷사람 머리 위에 보는 쪽을 띄운다 */
  private syncHints() {
    const g = this.game;
    for (const [id, sp] of this.hintSprites) {
      const gap = g.gaps.find((x) => x.id === id);
      const judge = gap ? g.persons.get(gap.slot - 1) : undefined;
      const v = judge ? this.views.get(judge.id) : undefined;
      if (!gap || !judge || !v || g.phase !== "playing" || this.caughtSide) {
        if (!gap) {
          this.dropHint(id, sp);
        } else sp.visible = false;
        continue;
      }
      const kind = judge.gaze === "left" || judge.gaze === "right" ? judge.gaze : judge.gaze === "phone" ? "phone" : null;
      if (!kind) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      sp.material = (sp.userData.mats as Record<string, THREE.SpriteMaterial>)[kind];
      const dx = kind === "left" ? -0.22 : kind === "right" ? 0.22 : 0;
      const bob = Math.sin(this.time * 6) * 0.03;
      sp.position.set(v.rig.root.position.x + dx, 1.72 + bob, v.z);
      // 고개를 돌리려는 중이면 깜빡여 곧 바뀐다는 걸 알린다
      sp.material.opacity = judge.nextGaze ? 0.45 + 0.55 * Math.abs(Math.sin(this.time * 14)) : 1;
    }
    for (const id of this.hintGapIds) {
      if (this.hintSprites.has(id)) continue;
      // 틈마다 재질을 따로 둬서 한 표시의 깜빡임이 다른 표시에 번지지 않게 한다
      const mats = { left: this.hintMats.left.clone(), right: this.hintMats.right.clone(), phone: this.hintMats.phone.clone() };
      const sp = new THREE.Sprite(mats.left);
      sp.userData.mats = mats;
      sp.scale.set(0.78, 0.39, 1);
      sp.renderOrder = 26;
      sp.visible = false;
      this.scene.add(sp);
      this.hintSprites.set(id, sp);
      this.hintGapIds.delete(id);
    }
  }

  /** 앞에 틈이 없을 때 터치: 살짝 비켰다 돌아오는 헛걸음 */
  nudge(side: Side) {
    this.nudgeSide = side;
    this.nudgeT = 0;
  }

  setPlayerSkin(id: string) {
    this.playerSkinId = id;
    if (this.player) {
      this.release(this.player);
      this.player = this.makePlayer();
      this.scene.add(this.player.root);
    }
  }

  private makePlayer(): CharacterRig {
    const skin = PLAYER_SKINS[this.playerSkinId] ?? PLAYER_SKINS.basic;
    const look = { hair: 2, top: 1, bottom: 0, skin: 0, hairColor: 0, topColor: 0, bottomColor: 0, height: 1 };
    return buildCharacter(look, [skin.top], skin);
  }

  attach(game: Game) {
    // 이전 판 정리
    for (const v of this.views.values()) this.release(v.rig);
    this.views.clear();
    for (const f of this.flyers) this.release(f.rig);
    this.flyers = [];
    for (const c of this.crowd) this.release(c.rig);
    this.crowd = [];
    for (const m of this.gapMarkers.values()) {
      this.scene.remove(m);
      this.scene.remove(m.userData.floor as THREE.Mesh);
    }
    this.gapMarkers.clear();
    for (const m of this.ticketMeshes.values()) this.scene.remove(m);
    this.ticketMeshes.clear();
    for (const [id, sp] of this.hintSprites) this.dropHint(id, sp);
    this.hintGapIds.clear();
    this.hintCount = 0;

    this.game = game;
    if (this.player) this.release(this.player);
    this.player = this.makePlayer();
    this.scene.add(this.player.root);
    this.pz = slotZ(game.playerSlot);
    this.moveFrom = this.moveTo = this.pz;
    this.moveT = 1;
    this.camZ = this.pz;
    this.caughtT = -1;
    this.caughtById = -1;
    this.caughtSide = null;
    this.exclaim.visible = false;
    this.arrivalT = -1;
    this.applyTheme(game.theme);
    game.on((e) => this.onEvent(e));
  }

  private onEvent(e: GameEvent) {
    switch (e.type) {
      case "gapSpawn":
        if (this.hintCount < World.HINT_GAPS) {
          this.hintCount++;
          this.hintGapIds.add(e.gap.id);
        }
        break;
      case "cut": {
        this.startMove(e.side, e.toSlot, TUNING.moveSec);
        for (const per of e.passed) this.dropView(per.id); // 제친 사람은 추격 군중으로 합류
        if (e.perfect) this.burst(0xffe066);
        setExpression(this.player, "happy", e.perfect ? 0.9 : 0.55);
        this.shake = e.perfect ? 0.06 : 0.03;
        this.squash = 1;
        this.punch = e.perfect ? 1 : 0.5;
        break;
      }
      case "rushBlast": {
        this.startMove(e.side, e.toSlot, 0.09);
        const v = this.views.get(e.person.id);
        if (v) {
          this.views.delete(e.person.id);
          const dir = e.side === "left" ? 1 : -1; // 반대쪽으로 날린다
          setExpression(v.rig, "shock");
          this.flyers.push({
            rig: v.rig,
            v: new THREE.Vector3(dir * (3 + Math.random() * 3), 5 + Math.random() * 3, -2 - Math.random() * 2),
            spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
            t: 0,
          });
        }
        this.shake = 0.08;
        break;
      }
      case "rushStart":
        this.burst(0xffd23f);
        break;
      case "caught":
        this.caughtById = e.by.id;
        this.caughtSide = e.side; // 누른 쪽으로 틈을 향해 가다가 판정자 옆에서 붙잡힌다
        this.caughtFromZ = this.pz;
        this.caughtFromX = this.px;
        this.caughtZ = slotZ(e.by.slot) + SP * 0.4;
        this.caughtMoveT = 0;
        this.moveT = 1;
        this.caughtT = 0;
        this.shake = 0.15;
        setExpression(this.player, "shock");
        break;
      case "nunchiOver":
        setExpression(this.player, "shock");
        this.caughtT = 0;
        this.shake = 0.15;
        break;
      case "revive":
        setExpression(this.player, "normal");
        for (const v of this.views.values()) if (v.rig.state.expr !== "normal") setExpression(v.rig, "normal");
        this.caughtT = -1;
        this.caughtById = -1;
        this.caughtSide = null;
        this.exclaim.visible = false;
        break;
      case "arrival":
        this.arrivalT = 0;
        this.showGate(true);
        break;
      case "newLine":
        for (const v of this.views.values()) this.release(v.rig);
        this.views.clear();
        for (const c of this.crowd) this.release(c.rig);
        this.crowd = [];
        this.arrivalT = -1;
        this.showGate(false);
        this.applyTheme(e.theme);
        break;
    }
  }

  private startMove(side: Side, toSlot: number, dur: number) {
    this.moveFrom = this.pz;
    this.moveTo = slotZ(toSlot);
    this.moveT = 0;
    this.moveSide = side;
    this.moveDur = dur;
  }

  // ───────── 테마 ─────────

  private applyTheme(theme: Theme) {
    this.theme = theme;
    const sc = buildScenery(theme);
    this.scenery = sc;
    const L = sc.light;
    this.scene.background = new THREE.Color(L.fog);
    this.scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    this.hemi.intensity = L.hemi;
    this.sun.color.setHex(L.sunColor);
    this.sun.intensity = L.sun;
    this.fill.intensity = L.fill;
    this.renderer.toneMappingExposure = L.exposure;
    // 배경 블록 교체
    this.props.clear();
    this.swayers = [];
    for (const b of sc.blocks) {
      this.props.add(b);
      b.traverse((o) => {
        if (o.userData.sway !== undefined) this.swayers.push(o);
      });
    }
    if (this.ground) this.scene.remove(this.ground);
    this.ground = sc.ground;
    this.scene.add(this.ground);
    // 떠다니는 꽃잎·하트·색종이
    if (this.motes) {
      this.scene.remove(this.motes);
      this.motes.geometry.dispose();
      this.motes = null;
    }
    const P = sc.particles;
    if (P) {
      const N = 46;
      const pos = new Float32Array(N * 3);
      const col = new Float32Array(N * 3);
      this.moteV = [];
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const side = i % 2 ? 1 : -1;
        pos[i * 3] = side * (1.4 + Math.random() * 1.6);
        pos[i * 3 + 1] = Math.random() * 3.2;
        pos[i * 3 + 2] = this.camZ + 4 - Math.random() * 20;
        c.setHex(P.colors[i % P.colors.length]);
        col.set([c.r, c.g, c.b], i * 3);
        this.moteV.push(Math.random() * 6, 0.6 + Math.random() * 0.8);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      this.motes = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ map: P.tex, size: P.size, vertexColors: true, transparent: true, alphaTest: 0.2, depthWrite: false, fog: true }),
      );
      this.motes.userData = { fall: P.fall, sway: P.sway };
      this.motes.frustumCulled = false;
      this.scene.add(this.motes);
    }
  }

  private updateMotes(dt: number) {
    const m = this.motes;
    if (!m) return;
    const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute;
    const { fall, sway } = m.userData as { fall: number; sway: number };
    for (let i = 0; i < pos.count; i++) {
      const ph = (this.moteV[i * 2] += dt * 1.6);
      const sp = this.moteV[i * 2 + 1];
      let y = pos.getY(i) - fall * sp * dt;
      let z = pos.getZ(i);
      const x = pos.getX(i) + Math.sin(ph) * sway * dt;
      if (y < 0) y += 3.2;
      if (y > 3.2) y -= 3.2;
      // 카메라를 따라 앞뒤로 돌려 쓴다
      if (z > this.camZ + 4) z -= 20;
      if (z < this.camZ - 16) z += 20;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  private showGate(on: boolean) {
    this.gate.clear();
    if (!on) return;
    // 줄 맨 앞(목적지 입구). 앞사람들은 이미 입장한 것으로 보고 화면에서 뺀다.
    const frontZ = slotZ(this.game.playerSlot) - SP * 3.2;
    const g = this.scenery.makeGate();
    g.position.z = frontZ - 0.3;
    this.gate.add(g);
  }

  // ───────── 인물 뷰 ─────────

  private obtain(per: Person): CharacterRig {
    // 지오메트리·재질은 공유하므로 인물 하나는 가벼운 Object3D 묶음이다.
    // 화면 밖(뒤로 지나간) 인물은 release로 장면에서 빼서 개수를 일정하게 유지한다.
    const rig = buildCharacter(per.look, this.theme.topColors);
    this.scene.add(rig.root);
    return rig;
  }
  /** 장면에서 빼고 인물별로 구운 지오메트리를 해제한다 */
  private release(rig: CharacterRig) {
    this.scene.remove(rig.root);
    disposeRig(rig);
  }
  private dropView(id: number) {
    const v = this.views.get(id);
    if (v) {
      this.release(v.rig);
      this.views.delete(id);
    }
  }

  // ───────── 매 프레임 ─────────

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 세로 화면 기준. 가로가 넓으면 시야각을 줄인다.
    this.camera.fov = w / h > 0.75 ? this.cam.fov * 0.82 : this.cam.fov;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    const g = this.game;
    this.time += dt;

    // 플레이어 이동: 터치한 쪽으로 반 발짝 비켰다가 틈으로 들어온다(약 0.15초)
    if (this.caughtSide && this.caughtMoveT <= 1) {
      // 들킴: 옆으로 비켜 틈 쪽으로 달려가다가 판정자 옆에서 멈춘다(슬로모션 중이라 천천히 보인다)
      this.caughtMoveT = Math.min(1.01, this.caughtMoveT + dt / 0.28);
      const t = Math.min(1, this.caughtMoveT);
      const ez = 1 - (1 - t) * (1 - t);
      const ex = Math.min(1, t * 2.2);
      const sideX = this.caughtSide === "left" ? -0.62 : 0.62;
      this.pz = this.caughtFromZ + (this.caughtZ - this.caughtFromZ) * ez;
      this.px = this.caughtFromX + (sideX - this.caughtFromX) * (1 - (1 - ex) * (1 - ex));
    } else if (this.caughtSide) {
      // 붙잡힌 자세 유지
      this.pz = this.caughtZ;
    } else if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + dt / this.moveDur);
      const t = this.moveT;
      const e = t * t * (3 - 2 * t);
      this.pz = this.moveFrom + (this.moveTo - this.moveFrom) * e;
      this.px = (this.moveSide === "left" ? -1 : 1) * 0.62 * Math.sin(Math.PI * t);
    } else {
      // 틈 메우기로 꼬리가 한 칸 앞으로 걸을 때 플레이어도 따라 걷는다
      const target = slotZ(g.playerSlot);
      this.pz += (target - this.pz) * Math.min(1, dt / (TUNING.gapFillSec * 0.45));
      this.px *= 0.8;
    }
    let nx = 0;
    if (this.nudgeT < 1) {
      this.nudgeT = Math.min(1, this.nudgeT + dt / 0.16);
      nx = (this.nudgeSide === "left" ? -1 : 1) * 0.18 * Math.sin(Math.PI * this.nudgeT);
    }
    const pr = this.player.root;
    pr.position.set(this.px + nx, 0, this.pz);
    // 끼어들 때 몸을 납작하게 눌렀다 튕기는 스쿼시
    this.squash = Math.max(0, this.squash - dt * 6);
    const sq = Math.sin(this.squash * Math.PI) * 0.18;
    this.player.body.scale.set(1 + sq, 1 - sq, 1 + sq);
    // 비켜 나가는 쪽으로 몸을 기울인다
    if (this.caughtSide) {
      // 붙잡혀 몸이 뒤로 젖혀진다
      const k = Math.min(1, this.caughtMoveT);
      this.player.body.rotation.z = (this.caughtSide === "left" ? 1 : -1) * 0.3 * (1 - k);
      this.player.body.rotation.x = 0.35 * k;
    } else {
      this.player.body.rotation.z = this.moveT < 1 ? (this.moveSide === "left" ? 1 : -1) * 0.25 * Math.sin(Math.PI * this.moveT) : 0;
      this.player.body.rotation.x = 0;
    }
    const walking = (this.caughtSide ? this.caughtMoveT < 1 : this.moveT < 1) || (!this.caughtSide && Math.abs(slotZ(g.playerSlot) - this.pz) > 0.02);
    this.animateWalk(this.player, walking, 1.6);
    tickRig(this.player, dt);
    if (this.caughtSide) {
      // 붙잡혀 버둥거린다: 두 팔을 위로
      this.player.armL.rotation.set(0, 0, -2.4 - Math.sin(this.time * 22) * 0.3);
      this.player.armR.rotation.set(0, 0, 2.4 + Math.sin(this.time * 22 + 1) * 0.3);
    } else if (!walking) {
      this.player.armL.rotation.set(0, 0, -ARM_REST);
      this.player.armR.rotation.set(0, 0, ARM_REST);
      this.player.body.position.y = Math.sin(this.time * 2.4) * 0.006;
    }
    if (g.phase === "rush") {
      this.player.body.position.y = Math.abs(Math.sin(this.time * 18)) * 0.08;
      this.glow.visible = true;
      (this.glow.material as THREE.MeshBasicMaterial).opacity = 0.25 + Math.sin(this.time * 20) * 0.1;
      this.glow.position.set(this.px, 0.6, this.pz);
    } else {
      this.glow.visible = false;
    }
    if (this.caughtT >= 0) {
      this.caughtT += dt;
      this.player.body.rotation.z = Math.sin(this.caughtT * 30) * 0.08 * Math.max(0, 1 - this.caughtT);
    }

    // 카메라: 줄 뒤쪽 위에서 앞을 내려다본다. 플레이어가 화면 높이 약 75% 지점에 오도록.
    this.camZ += (this.pz - this.camZ) * Math.min(1, dt * 12);
    let camY = this.cam.y;
    let lookAhead = this.cam.ahead;
    let lookY = this.cam.lookY;
    if (this.arrivalT >= 0) {
      this.arrivalT += dt;
      const k = Math.min(1, this.arrivalT / 1.2);
      // 도착: 카메라를 낮추고 입구 간판까지 올려다본다
      const e = k * k * (3 - 2 * k);
      camY -= e * 2.2;
      lookAhead += e * 0.6;
      lookY += e * 1.3;
    }
    this.shake *= Math.pow(0.001, dt);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    this.punch = Math.max(0, this.punch - dt * 5);
    const baseFov = this.camera.aspect > 0.75 ? this.cam.fov * 0.82 : this.cam.fov;
    const fov = baseFov - this.punch * 2.2 - (this.caughtT >= 0 ? Math.min(1, this.caughtT * 3) * 6 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(sx, camY + sy, this.camZ + this.cam.back);
    this.camera.lookAt(0, lookY, this.camZ - lookAhead);

    // 바닥·배경 블록 재배치(무한 스크롤). 바닥은 무늬 한 장 길이 단위로 맞춰 움직여 무늬가 미끄러지지 않는다
    if (this.ground) this.ground.position.z = Math.round((this.camZ - 22) / GROUND_TILE) * GROUND_TILE;
    const span = SPAN;
    for (const o of this.props.children) {
      const base = o.userData.baseZ as number;
      const rel = ((base - this.camZ - 6) % span + span) % span;
      o.position.z = this.camZ + 6 - span + rel;
    }
    for (const o of this.swayers) o.rotation.z = Math.sin(this.time * 1.3 + (o.userData.sway as number)) * 0.06;
    this.updateMotes(dt);

    this.syncPersons(dt);
    this.syncGaps();
    this.syncHints();
    this.syncCrowd(dt);
    this.updateFlyers(dt);
    this.updateSparkles(dt);
  }

  /** 종종걸음: 다리·팔을 번갈아 흔들고 몸이 통통 튄다 */
  private animateWalk(rig: CharacterRig, walking: boolean, speed: number) {
    const ph = this.time * 14 * speed;
    const a = walking ? Math.sin(ph) * 0.6 : 0;
    rig.legL.rotation.x += (a - rig.legL.rotation.x) * 0.4;
    rig.legR.rotation.x += (-a - rig.legR.rotation.x) * 0.4;
    if (walking) {
      rig.armL.rotation.x = -a * 0.7;
      rig.armR.rotation.x = a * 0.7;
      rig.body.position.y = Math.abs(Math.sin(ph)) * 0.045;
    }
  }

  private syncPersons(dt: number) {
    const g = this.game;
    const seen = new Set<number>();
    const minSlot = g.playerSlot + 1;
    const judges = new Set<number>();
    for (const gap of g.gaps) judges.add(gap.slot - 1);
    for (const per of g.persons.values()) {
      if (per.slot < minSlot) continue;
      if (g.phase === "arrival") continue; // 입장 연출 중에는 앞줄을 비운다
      seen.add(per.id);
      let v = this.views.get(per.id);
      const tz = slotZ(per.slot);
      if (!v) {
        const rig = this.obtain(per);
        v = { rig, z: tz, bob: Math.random() * 10 };
        this.views.set(per.id, v);
      }
      // 걸어가기(틈 생성·메우기)
      const walking = Math.abs(tz - v.z) > 0.01;
      v.z += (tz - v.z) * Math.min(1, dt / 0.09);
      v.rig.root.position.set(Math.sin(per.id * 12.9898) * 0.06, 0, v.z);
      this.animateWalk(v.rig, walking, 1);
      this.poseHead(v, per, dt, judges.has(per.slot), walking);
      tickRig(v.rig, dt);
      if (per.id === this.caughtById) {
        // 들킨 상대가 끼어드는 플레이어 쪽(옆 뒤)으로 몸을 돌려 붙잡는다
        const r = v.rig.root.rotation;
        const face = this.caughtSide === "right" ? -Math.PI * 0.75 : Math.PI * 0.75;
        r.y += (face - r.y) * Math.min(1, dt * 14);
        v.rig.headPivot.rotation.y *= 0.7;
        v.rig.body.rotation.y *= 0.7;
        v.rig.armL.rotation.set(1.45, 0, -0.25); // 두 팔을 앞으로 뻗어 붙잡는다
        v.rig.armR.rotation.set(1.45, 0, 0.25);
        if (v.rig.state.expr !== "angry") setExpression(v.rig, "angry");
        this.exclaim.visible = true;
        this.exclaim.position.set(v.rig.root.position.x, 1.75 + Math.abs(Math.sin(this.time * 12)) * 0.08, v.z);
      } else if (v.rig.root.rotation.y !== 0) {
        v.rig.root.rotation.y = 0;
      }
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.release(v.rig);
        this.views.delete(id);
      }
    }
  }

  private poseHead(v: PersonView, per: Person, dt: number, _judge: boolean, walking: boolean) {
    const rig = v.rig;
    let yaw = 0;
    let pitch = 0;
    let tilt = 0;
    // 시선 화살표는 쓰지 않는다: 얼굴(코·눈) 방향만 보고 판단하게 한다
    rig.arrow.visible = false;
    rig.phone.visible = per.phone;
    if (!walking) rig.armL.rotation.set(0, 0, -ARM_REST); // 붙잡기 자세 등을 되돌린다
    rig.armL.rotation.z = -ARM_REST;
    if (per.gaze === "phone") {
      // 휴대폰을 몸 옆 앞으로 들고 고개를 푹 숙여 들여다본다. 엄지로 화면을 넘기듯 손이 까딱인다
      // 폰은 머리 오른쪽 옆까지 들어 올려, 뒤·위에서 보는 카메라에 화면이 보이게 한다
      pitch = 0.55;
      yaw = -0.55;
      const scroll = Math.max(0, Math.sin(v.bob * 3.1 + per.id)) ** 6 * 0.12;
      rig.armR.rotation.set(1.9 + scroll, 0, 0.72);
      rig.armL.rotation.set(0.9, 0, 0.5); // 왼손은 배 앞에 가볍게
      tilt = Math.sin(v.bob * 1.3 + per.id) * 0.04;
    } else {
      if (!walking) rig.armR.rotation.x = 0;
      rig.armR.rotation.z = ARM_REST;
      if (per.gaze === "left" || per.gaze === "right") yaw = per.gaze === "left" ? HEAD_TURN : -HEAD_TURN;
      if (per.nextGaze) {
        // 예고 동작: 고개를 새 방향으로 살짝 돌리며 머리를 떤다
        const k = 1 - Math.max(0, per.telegraphT) / TUNING.telegraphSec;
        const toward = per.nextGaze === "left" ? HEAD_TURN : -HEAD_TURN;
        yaw = yaw + (toward - yaw) * 0.35 * k;
        tilt = Math.sin(this.time * 40) * 0.05;
      }
    }
    const hp = rig.headPivot.rotation;
    hp.y += (yaw - hp.y) * Math.min(1, dt * 30);
    hp.x += (pitch - hp.x) * Math.min(1, dt * 20);
    hp.z = tilt;
    // 몸통도 보는 쪽으로 살짝 튼다(실루엣으로도 방향이 읽히게)
    const bodyYaw = Math.max(-1, Math.min(1, yaw / HEAD_TURN)) * BODY_TURN * (per.gaze === "phone" ? 0 : 1);
    rig.body.rotation.y += (bodyYaw - rig.body.rotation.y) * Math.min(1, dt * 20);
    v.bob += dt;
    // 숨쉬기: 몸이 살짝 부풀었다 줄어든다
    if (!walking) rig.body.position.y = 0;
    const br = Math.sin(v.bob * 2.4) * 0.012;
    rig.body.scale.set(1 - br * 0.5, 1 + br, 1 - br * 0.5);
  }

  // 틈 표시: 줄에 가려지지 않게 머리 위 높이에 떠 있는 고리로, 항상 위에 그린다
  private gapMat = new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  private safeMat = new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  private goldMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  private gapGeo = new THREE.RingGeometry(0.22, 0.34, 24);
  // 바닥 표시: 틈 자리 바닥에 빛나는 원(사람에게는 가려진다)
  private floorGeo = new THREE.RingGeometry(0.18, 0.42, 28);
  private floorMats = {
    gap: new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.75, depthWrite: false }),
    safe: new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.75, depthWrite: false }),
    gold: new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8, depthWrite: false }),
  };
  private ticketGeo = new THREE.BoxGeometry(0.34, 0.2, 0.02);
  private ticketMat = new THREE.MeshBasicMaterial({ color: 0xffb800, depthTest: false });

  private syncGaps() {
    const g = this.game;
    const seen = new Set<number>();
    for (const gap of g.gaps) {
      seen.add(gap.id);
      let m = this.gapMarkers.get(gap.id);
      if (!m) {
        m = new THREE.Mesh(this.gapGeo, gap.golden ? this.goldMat : this.gapMat);
        m.renderOrder = 20;
        this.scene.add(m);
        const floor = new THREE.Mesh(this.floorGeo, gap.golden ? this.floorMats.gold : this.floorMats.gap);
        floor.rotation.x = -Math.PI / 2;
        this.scene.add(floor);
        m.userData.floor = floor;
        this.gapMarkers.set(gap.id, m);
        if (gap.golden) {
          const tk = new THREE.Mesh(this.ticketGeo, this.ticketMat);
          this.scene.add(tk);
          this.ticketMeshes.set(gap.id, tk);
        }
      }
      const z = slotZ(gap.slot);
      m.position.set(0, GAP_MARK_Y, z);
      m.quaternion.copy(this.camera.quaternion);
      const open = Math.min(1, gap.age / TUNING.gapOpenSec);
      // 메워지기 직전에는 고리가 빠르게 깜빡여 남은 시간을 알린다
      const hold = TUNING.gapOpenSec + diff("gapHoldSec", g.count);
      const late = gap.age > hold * 0.7;
      const pulse = (0.6 + 0.4 * open) * (1 + Math.sin(this.time * (late ? 26 : 10)) * 0.08);
      m.scale.setScalar(pulse);
      const judge = g.persons.get(gap.slot - 1);
      if (!gap.golden) m.material = judge?.gaze === "phone" ? this.safeMat : this.gapMat;
      const floor = m.userData.floor as THREE.Mesh;
      floor.position.set(0, 0.02, z);
      floor.scale.setScalar(0.5 + 0.5 * open);
      if (!gap.golden) floor.material = judge?.gaze === "phone" ? this.floorMats.safe : this.floorMats.gap;
      const tk = this.ticketMeshes.get(gap.id);
      if (tk) {
        tk.renderOrder = 21;
        tk.position.set(0, GAP_MARK_Y + 0.55 + Math.sin(this.time * 5) * 0.06, z);
        tk.rotation.y = this.time * 3;
      }
    }
    for (const [id, m] of this.gapMarkers) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        this.scene.remove(m.userData.floor as THREE.Mesh);
        this.gapMarkers.delete(id);
        const tk = this.ticketMeshes.get(id);
        if (tk) {
          this.scene.remove(tk);
          this.ticketMeshes.delete(id);
        }
      }
    }
  }

  /** 분노한 추격 군중: 새치기할수록 길어지고, 눈치 바가 찰수록 다가온다. 화면 하단 영역에만 보인다. */
  private syncCrowd(dt: number) {
    const g = this.game;
    const want = Math.min(8, g.crowd);
    while (this.crowd.length < want) {
      const i = this.crowd.length;
      const look = {
        hair: (i * 5) % 6,
        top: (i * 3) % 6,
        bottom: i % 4,
        skin: (i * 2) % 5,
        hairColor: (i * 7) % 6,
        topColor: (i * 3) % 10,
        bottomColor: (i * 5) % 8,
        height: 1,
      };
      const rig = buildCharacter(look, this.theme.topColors, undefined, { angry: true });
      this.scene.add(rig.root);
      const row = i < 5 ? 0 : 1;
      rig.root.scale.setScalar(0.85);
      this.crowd.push({ rig, phase: Math.random() * 6, ox: [0, -0.62, 0.62, -1.15, 1.15, -0.32, 0.32, 0][i] ?? 0, row });
    }
    while (this.crowd.length > want) {
      const c = this.crowd.pop()!;
      this.release(c.rig);
    }
    const target = g.phase === "over" && g.overReason === "nunchi" ? 1.15 : g.nunchiActive ? g.nunchi : 0;
    this.crowdNear += (target - this.crowdNear) * Math.min(1, dt * 6);
    // 카메라 기준: 뒤로 약 2.6이면 화면 밖, 1.4~2.0이면 화면 하단 15% 영역에 머리가 보인다
    const dist = 2.6 - 1.3 * this.crowdNear; // 플레이어 뒤 거리
    for (const c of this.crowd) {
      c.phase += dt * (6 + this.crowdNear * 8);
      const jump = Math.abs(Math.sin(c.phase)) * (0.08 + this.crowdNear * 0.15);
      c.rig.root.position.set(c.ox, jump, this.camZ + dist + c.row * 0.45);
      this.animateWalk(c.rig, true, 1.2);
      // 주먹을 머리 위로 흔든다
      c.rig.armL.rotation.set(0, 0, -2.5 - Math.sin(c.phase * 1.3) * 0.35);
      c.rig.armR.rotation.set(0, 0, 2.5 + Math.sin(c.phase * 1.1) * 0.35);
      tickRig(c.rig, dt);
    }
  }

  private updateFlyers(dt: number) {
    for (const f of this.flyers) {
      f.t += dt;
      f.v.y -= 14 * dt;
      f.rig.root.position.addScaledVector(f.v, dt);
      f.rig.root.rotation.x += f.spin.x * dt;
      f.rig.root.rotation.z += f.spin.z * dt;
    }
    this.flyers = this.flyers.filter((f) => {
      if (f.t > 1.6) {
        this.release(f.rig);
        return false;
      }
      return true;
    });
  }

  private sparkV: number[] = [];
  private sparkT = 0;
  private burst(color: number) {
    const pos = this.sparkles.geometry.getAttribute("position") as THREE.BufferAttribute;
    this.sparkV = [];
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, this.px, 0.9, this.pz);
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 2.5;
      this.sparkV.push(Math.cos(a) * s, 2 + Math.random() * 3, Math.sin(a) * s);
    }
    pos.needsUpdate = true;
    (this.sparkles.material as THREE.PointsMaterial).color.setHex(color);
    this.sparkT = 0.6;
  }
  private updateSparkles(dt: number) {
    const mat = this.sparkles.material as THREE.PointsMaterial;
    if (this.sparkT <= 0) {
      mat.opacity = 0;
      return;
    }
    this.sparkT -= dt;
    mat.opacity = Math.max(0, this.sparkT / 0.6);
    const pos = this.sparkles.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      this.sparkV[i * 3 + 1] -= 9 * dt;
      pos.setXYZ(i, pos.getX(i) + this.sparkV[i * 3] * dt, pos.getY(i) + this.sparkV[i * 3 + 1] * dt, pos.getZ(i) + this.sparkV[i * 3 + 2] * dt);
    }
    pos.needsUpdate = true;
  }

  /** 화면 좌표(0..1)로 투영: 말풍선 배치용 */
  project(slot: number, y = 1.5): { x: number; y: number } {
    const v = new THREE.Vector3(0, y, slotZ(slot)).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }
  playerScreen(): { x: number; y: number } {
    const v = new THREE.Vector3(this.px, 0.5, this.pz).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
