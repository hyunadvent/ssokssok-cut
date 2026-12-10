import * as THREE from "three";
import type { Game, GameEvent, Person, Side } from "../game/Game";
import type { Theme } from "../game/themes";
import { TUNING, diff } from "../config/tuning";
import { ARROW_GEO, ARROW_MATS, PLAYER_SKINS, buildCharacter, toon, type CharacterRig } from "./characters";

/** 슬롯 한 칸의 월드 간격. 줄은 -z(화면 위쪽)로 이어진다. */
export const SP = 1.0;
const slotZ = (s: number) => -s * SP;
const HEAD_TURN = 1.15;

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
  private ground!: THREE.Mesh;
  private sidewalkL!: THREE.Mesh;
  private sidewalkR!: THREE.Mesh;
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
  private exclaim: THREE.Sprite;
  /** 카메라 배치(플레이어 기준). 플레이어가 화면 높이 약 75%에 오도록 맞춘 값 */
  cam = { y: 4.4, back: 4.8, ahead: 3.22, lookY: 0.4, fov: 48 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a70, 1.6);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(3, 8, 4);
    this.scene.add(sun);

    // 바닥(플레이어를 따라 이동)
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 120), new THREE.MeshLambertMaterial({ color: 0xcccccc }));
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground);
    const swGeo = new THREE.PlaneGeometry(2.2, 120);
    this.sidewalkL = new THREE.Mesh(swGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.sidewalkL.rotation.x = -Math.PI / 2;
    this.sidewalkL.position.set(-2.3, 0.005, 0);
    this.sidewalkR = this.sidewalkL.clone();
    this.sidewalkR.material = this.sidewalkL.material;
    this.sidewalkR.position.x = 2.3;
    this.scene.add(this.sidewalkL, this.sidewalkR, this.props, this.gate);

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

  /** 앞에 틈이 없을 때 터치: 살짝 비켰다 돌아오는 헛걸음 */
  nudge(side: Side) {
    this.nudgeSide = side;
    this.nudgeT = 0;
  }

  setPlayerSkin(id: string) {
    this.playerSkinId = id;
    if (this.player) {
      this.scene.remove(this.player.root);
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
    for (const f of this.flyers) this.scene.remove(f.rig.root);
    this.flyers = [];
    for (const c of this.crowd) this.scene.remove(c.rig.root);
    this.crowd = [];
    for (const m of this.gapMarkers.values()) this.scene.remove(m);
    this.gapMarkers.clear();
    for (const m of this.ticketMeshes.values()) this.scene.remove(m);
    this.ticketMeshes.clear();

    this.game = game;
    if (this.player) this.scene.remove(this.player.root);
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
      case "cut": {
        this.startMove(e.side, e.toSlot, TUNING.moveSec);
        for (const per of e.passed) this.dropView(per.id); // 제친 사람은 추격 군중으로 합류
        if (e.perfect) this.burst(0xffe066);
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
        this.caughtSide = e.side; // 비켜 나가다 걸린 자세로 멈춘다
        this.caughtT = 0;
        this.shake = 0.15;
        break;
      case "nunchiOver":
        this.caughtT = 0;
        this.shake = 0.15;
        break;
      case "revive":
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
        for (const c of this.crowd) this.scene.remove(c.rig.root);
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
    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.sky, 9, 19);
    (this.ground.material as THREE.MeshLambertMaterial).color.setHex(theme.ground);
    (this.sidewalkL.material as THREE.MeshLambertMaterial).color.setHex(theme.sidewalk);
    // 양옆 소품: 건물·가판대 블록을 테마 색으로
    this.props.clear();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const awning = new THREE.BoxGeometry(1, 0.08, 0.6);
    for (let i = 0; i < 18; i++) {
      for (const side of [-1, 1]) {
        const c = theme.propColors[(i + (side > 0 ? 1 : 0)) % theme.propColors.length];
        const h = 1.6 + ((i * 37 + side * 11) % 5) * 0.35;
        const b = new THREE.Mesh(box, toon(c));
        b.scale.set(1.4, h, 1.9);
        b.position.set(side * 3.4, h / 2, -i * 2.2);
        b.userData.baseZ = -i * 2.2;
        this.props.add(b);
        const a = new THREE.Mesh(awning, toon(0xffffff));
        a.scale.set(1.5, 1, 1);
        a.position.set(side * 2.55, 1.3, -i * 2.2);
        a.rotation.z = side * -0.35;
        a.userData.baseZ = -i * 2.2;
        this.props.add(a);
        if (i % 2 === 0) this.addDecor(theme, side, -i * 2.2, i);
      }
    }
  }

  /** 테마별 양옆 장식(포스터·풍선·세일 현수막·화장실 표지판) */
  private addDecor(theme: Theme, side: number, z: number, i: number) {
    const add = (m: THREE.Object3D) => {
      m.userData.baseZ = z;
      this.props.add(m);
    };
    switch (theme.decor) {
      case "poster": {
        const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), toon(theme.accent, 0x331133));
        poster.position.set(side * 2.68, 2.1, z);
        poster.rotation.y = (-side * Math.PI) / 2;
        add(poster);
        break;
      }
      case "balloon": {
        const g = new THREE.Group();
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 4), toon(0x555555));
        stick.position.y = 0.45;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), toon(theme.propColors[i % theme.propColors.length], 0x222222));
        ball.position.y = 1.0;
        ball.scale.y = 1.15;
        g.add(stick, ball);
        g.position.set(side * 2.5, 1.6, z + 0.5);
        add(g);
        break;
      }
      case "sale": {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), toon(theme.accent, 0x440000));
        banner.position.set(side * 2.68, 2.3, z);
        banner.rotation.y = (-side * Math.PI) / 2;
        add(banner);
        break;
      }
      case "sign": {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.5), toon(theme.accent, 0x001133));
        sign.position.set(side * 2.66, 2.2, z);
        add(sign);
        break;
      }
      default:
        break;
    }
  }

  private showGate(on: boolean) {
    this.gate.clear();
    if (!on) return;
    const t = this.theme;
    // 줄 맨 앞(목적지 입구). 앞사람들은 이미 입장한 것으로 보고 화면에서 뺀다.
    const frontZ = slotZ(this.game.playerSlot) - SP * 3.2;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 0.5), toon(t.propColors[0]));
    wall.position.set(0, 1.3, frontZ - 0.3);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.7, 0.55), toon(0xfff4d6, 0x332200));
    door.position.set(0, 0.85, frontZ - 0.25);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 0.2), toon(t.accent));
    sign.position.set(0, 2.35, frontZ + 0.05);
    this.gate.add(wall, door, sign);
  }

  // ───────── 인물 뷰 ─────────

  private obtain(per: Person): CharacterRig {
    // 지오메트리·재질은 공유하므로 인물 하나는 가벼운 Object3D 묶음이다.
    // 화면 밖(뒤로 지나간) 인물은 release로 장면에서 빼서 개수를 일정하게 유지한다.
    const rig = buildCharacter(per.look, this.theme.topColors);
    this.scene.add(rig.root);
    return rig;
  }
  private release(rig: CharacterRig) {
    this.scene.remove(rig.root);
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
    if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + dt / this.moveDur);
      const t = this.moveT;
      const e = t * t * (3 - 2 * t);
      this.pz = this.moveFrom + (this.moveTo - this.moveFrom) * e;
      this.px = (this.moveSide === "left" ? -1 : 1) * 0.62 * Math.sin(Math.PI * t);
    } else {
      // 틈 메우기로 꼬리가 한 칸 앞으로 걸을 때 플레이어도 따라 걷는다
      const target = slotZ(g.playerSlot);
      this.pz += (target - this.pz) * Math.min(1, dt / (TUNING.gapFillSec * 0.45));
      if (this.caughtSide) this.px += ((this.caughtSide === "left" ? -0.55 : 0.55) - this.px) * Math.min(1, dt * 18);
      else this.px *= 0.8;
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
    this.player.body.rotation.z = this.moveT < 1 ? (this.moveSide === "left" ? 1 : -1) * 0.25 * Math.sin(Math.PI * this.moveT) : 0;
    const walking = this.moveT < 1 || Math.abs(slotZ(g.playerSlot) - this.pz) > 0.02;
    this.animateWalk(this.player, walking, 1.6);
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
    if (this.arrivalT >= 0) {
      this.arrivalT += dt;
      const k = Math.min(1, this.arrivalT / 1.2);
      camY += k * 0.8;
      lookAhead -= k * 2.5;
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
    this.camera.lookAt(0, this.cam.lookY, this.camZ - lookAhead);

    // 바닥·소품 재배치(무한 스크롤)
    this.ground.position.z = this.camZ - 30;
    this.sidewalkL.position.z = this.sidewalkR.position.z = this.camZ - 30;
    const span = 18 * 2.2;
    for (const o of this.props.children) {
      const base = o.userData.baseZ as number;
      const rel = ((base - this.camZ - 6) % span + span) % span;
      o.position.z = this.camZ + 6 - span + rel;
    }

    this.syncPersons(dt);
    this.syncGaps();
    this.syncCrowd(dt);
    this.updateFlyers(dt);
    this.updateSparkles(dt);
  }

  private animateWalk(rig: CharacterRig, walking: boolean, speed: number) {
    const a = walking ? Math.sin(this.time * 14 * speed) * 0.5 : 0;
    rig.legL.rotation.x += (a - rig.legL.rotation.x) * 0.4;
    rig.legR.rotation.x += (-a - rig.legR.rotation.x) * 0.4;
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
      this.poseHead(v, per, dt, judges.has(per.slot));
      if (per.id === this.caughtById) {
        // 들킨 상대가 뒤돌아 플레이어를 노려본다
        const r = v.rig.root.rotation;
        r.y += (Math.PI - r.y) * Math.min(1, dt * 14);
        v.rig.headPivot.rotation.y *= 0.7;
        v.rig.arrow.visible = false;
        v.rig.armR.rotation.x = -1.6; // 손가락질
        this.exclaim.visible = true;
        this.exclaim.position.set(v.rig.root.position.x, 2.4 + Math.abs(Math.sin(this.time * 12)) * 0.08, v.z);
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

  private poseHead(v: PersonView, per: Person, dt: number, judge: boolean) {
    const rig = v.rig;
    let yaw = 0;
    let pitch = 0;
    let tilt = 0;
    const arrow = rig.arrow;
    arrow.visible = true;
    // 판정자(틈 바로 뒷사람)의 화살표는 크고 진하게, 나머지는 작고 흐리게
    arrow.material = judge ? ARROW_MATS.normal : ARROW_MATS.dim;
    const as = judge ? 1.25 : 0.85;
    arrow.scale.set(as, as, as);
    arrow.position.y = judge ? 1.62 : 1.45;
    arrow.renderOrder = judge ? 30 : 10;
    rig.phone.visible = per.phone;
    if (per.gaze === "phone") {
      pitch = 0.5;
      yaw = 0.25;
      arrow.visible = false;
      rig.armR.rotation.x = -1.1;
      rig.armR.rotation.z = 0.25;
    } else {
      rig.armR.rotation.x = 0;
      rig.armR.rotation.z = -0.25;
      if (per.gaze === "front") {
        arrow.visible = false;
      } else {
        yaw = per.gaze === "left" ? HEAD_TURN : -HEAD_TURN;
        arrow.scale.x = per.gaze === "left" ? -as : as;
      }
      if (per.nextGaze) {
        // 예고 동작: 고개를 새 방향으로 살짝 돌리고 화살표가 깜빡인다
        const k = 1 - Math.max(0, per.telegraphT) / TUNING.telegraphSec;
        const toward = per.nextGaze === "left" ? HEAD_TURN : -HEAD_TURN;
        yaw = yaw + (toward - yaw) * 0.35 * k;
        tilt = Math.sin(this.time * 40) * 0.05;
        if (judge) arrow.material = Math.floor(this.time * 20) % 2 === 0 ? ARROW_MATS.telegraph : ARROW_MATS.normal;
      }
    }
    const hp = rig.headPivot.rotation;
    hp.y += (yaw - hp.y) * Math.min(1, dt * 30);
    hp.x += (pitch - hp.x) * Math.min(1, dt * 20);
    hp.z = tilt;
    v.bob += dt;
    rig.body.position.y = Math.sin(v.bob * 2.2) * 0.008;
  }

  // 틈 표시: 줄에 가려지지 않게 머리 위 높이에 떠 있는 고리로, 항상 위에 그린다
  private gapMat = new THREE.MeshBasicMaterial({ color: 0x3fd0ff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  private safeMat = new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  private discMat = new THREE.MeshBasicMaterial({ color: 0x191f28, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
  private discGeo = new THREE.CircleGeometry(0.22, 24);
  private goldMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  private gapGeo = new THREE.RingGeometry(0.22, 0.34, 24);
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
        // 고리 안: 틈 뒷사람의 시선 화살표(이 틈의 판정 기준)
        const disc = new THREE.Mesh(this.discGeo, this.discMat);
        disc.renderOrder = 21;
        m.add(disc);
        const ar = new THREE.Mesh(ARROW_GEO, ARROW_MATS.normal);
        ar.renderOrder = 22;
        ar.position.z = 0.001;
        ar.name = "arrow";
        m.add(ar);
        this.scene.add(m);
        this.gapMarkers.set(gap.id, m);
        if (gap.golden) {
          const tk = new THREE.Mesh(this.ticketGeo, this.ticketMat);
          this.scene.add(tk);
          this.ticketMeshes.set(gap.id, tk);
        }
      }
      const z = slotZ(gap.slot);
      m.position.set(0, 2.0, z);
      m.quaternion.copy(this.camera.quaternion);
      const open = Math.min(1, gap.age / TUNING.gapOpenSec);
      // 메워지기 직전에는 고리가 빠르게 깜빡여 남은 시간을 알린다
      const hold = TUNING.gapOpenSec + diff("gapHoldSec", g.count);
      const late = gap.age > hold * 0.7;
      const pulse = (0.6 + 0.4 * open) * (1 + Math.sin(this.time * (late ? 26 : 10)) * 0.08);
      m.scale.setScalar(pulse);
      const judge = g.persons.get(gap.slot - 1);
      const ar = m.getObjectByName("arrow") as THREE.Mesh;
      if (!gap.golden) m.material = judge?.gaze === "phone" ? this.safeMat : this.gapMat;
      if (!judge || judge.gaze === "phone" || judge.gaze === "front") {
        ar.visible = false;
      } else {
        ar.visible = true;
        ar.scale.set(judge.gaze === "left" ? -1 : 1, 1, 1);
        ar.material = judge.nextGaze && Math.floor(this.time * 20) % 2 === 0 ? ARROW_MATS.telegraph : ARROW_MATS.normal;
      }
      const tk = this.ticketMeshes.get(gap.id);
      if (tk) {
        tk.renderOrder = 21;
        tk.position.set(0, 2.0 + Math.sin(this.time * 5) * 0.06, z);
        tk.rotation.y = this.time * 3;
      }
    }
    for (const [id, m] of this.gapMarkers) {
      if (!seen.has(id)) {
        this.scene.remove(m);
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
      const rig = buildCharacter(look, this.theme.topColors);
      rig.arrow.visible = false;
      // 화난 얼굴: 머리를 붉게
      const head = rig.headPivot.children[0] as THREE.Mesh;
      head.material = toon(0xff8a7a);
      this.scene.add(rig.root);
      const row = i < 5 ? 0 : 1;
      rig.root.scale.setScalar(0.85);
      this.crowd.push({ rig, phase: Math.random() * 6, ox: [0, -0.62, 0.62, -1.15, 1.15, -0.32, 0.32, 0][i] ?? 0, row });
    }
    while (this.crowd.length > want) {
      const c = this.crowd.pop()!;
      this.scene.remove(c.rig.root);
    }
    const target = g.phase === "over" && g.overReason === "nunchi" ? 1.15 : g.nunchiActive ? g.nunchi : 0;
    this.crowdNear += (target - this.crowdNear) * Math.min(1, dt * 6);
    // 카메라 기준: 뒤로 약 2.6이면 화면 밖, 1.4~2.0이면 화면 하단 15% 영역에 머리가 보인다
    const dist = 2.6 - 1.3 * this.crowdNear; // 플레이어 뒤 거리
    for (const c of this.crowd) {
      c.phase += dt * (6 + this.crowdNear * 8);
      const jump = Math.abs(Math.sin(c.phase)) * (0.08 + this.crowdNear * 0.15);
      c.rig.root.position.set(c.ox, jump, this.camZ + dist + c.row * 0.45);
      c.rig.armL.rotation.z = 0.25 + Math.sin(c.phase * 1.3) * 0.9; // 주먹 흔들기
      c.rig.armR.rotation.z = -0.25 - Math.sin(c.phase * 1.1) * 0.9;
      this.animateWalk(c.rig, true, 1.2);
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
        this.scene.remove(f.rig.root);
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
