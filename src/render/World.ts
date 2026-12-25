import { type CostumeId } from "../state/costumes";
import * as THREE from "three";
import type { Game, GameEvent, Person, Side, TimeOfDay } from "../game/Game";
import { isEscapeTheme, isMarsTheme, isUnderworldTheme, type Theme } from "../game/themes";
import { TUNING } from "../config/tuning";
import { Bloom } from "./bloom";
import { graphics, onGraphics, type GraphicsSettings } from "./graphics";
import { ARM_REST, LAMP_CENTER, PLAYER_SKINS, buildCharacter, disposeRig, makeBlobs, npcKits, setExpression, setLod, tickRig, toon, trimParts, type CharacterRig, type KitMode, type Lod } from "./characters";
import { CostumeFx } from "./costumesFx";
import { buildMeteor, buildNewsTV, buildYeomra } from "./escapeProps";
import { buildCapacityBoard, buildMarsHorizon, buildMarsTrip, type MarsTrip } from "./marsTrip";
import { GROUND_TILE, SPAN, buildScenery, materialVariants, sceneryCached, sceneryJob, sceneryKey, setAnisotropy, trimSceneryCache, type SceneLight, type Scenery } from "./scenery";

/** 슬롯 한 칸의 월드 간격. 줄은 -z(화면 위쪽)로 이어진다. */
/**
 * 줄 간격(한 칸). 틈이 빈자리로 또렷이 보이게 사람 사이를 띄운다.
 * 1.3에서는 앞 3~6칸 판정자의 머리가 바로 뒷사람에게 절반쯤 가려져 고개 방향이 잘 안 보였다(2026-12-20 측정: 가장 덜 보이는 판정자 머리 40~45%).
 * 1.5 + 조금 더 높은 카메라(cam)에서 55~60%, 앞 2·3칸은 100%·80%까지 보인다. 더 벌리면 사람이 작아지고 먼 틈이 HUD 밑으로 들어간다
 */
export let SP = 1.5;
const slotZ = (s: number) => -s * SP;
/** 개발 모드 시험용: 줄 간격을 바꿔 본다(판 도중에도 다음 프레임부터 반영) */
export function setLineSpacing(v: number) {
  SP = v;
}
/**
 * 사람 모델 단계를 바꾸는 거리(카메라 앞 깊이). 게임 카메라에서 앞 n칸 사람의 깊이는 약 8.3 + 1.19n이다(카메라가 다가간 동안은 1칸쯤 더 가깝다).
 * 바로 앞 1칸만(다가간 동안은 2칸) 가까운 모델, 5~6칸까지 중간 모델, 7칸부터 먼 모델. 칸 번호가 아니라 화면에 보이는 거리로 정해 카메라가 다가가는 동안 하나씩 바뀐다.
 * 외곽선은 먼 모델로 바뀌기 전에 이미 가늘어져 있다(characters의 LINE_FADE)
 */
const LOD_NEAR = 9.9;
const LOD_FAR = 14.9;
/** 경계에서 왔다 갔다 하지 않게 가까운 쪽으로 돌아올 때는 이만큼 더 가까워야 한다 */
const LOD_HYST = 0.2;
function lodFor(depth: number, cur: Lod): Lod {
  if (depth > LOD_FAR - (cur === 2 ? LOD_HYST : 0)) return 2;
  return depth > LOD_NEAR - (cur >= 1 ? LOD_HYST : 0) ? 1 : 0;
}
/** 이보다 앞은 안개에 완전히 묻혀 그리지 않는다 */
const FAR_SLOTS = 11; // 이보다 먼 사람은 안개 속이라 그리지 않는다
/** 저승에서 남은 인원이 이만큼 이하면 염라대왕이 보이기 시작한다 */
const YEOMRA_FROM = 80;
/** 염라대왕이 이보다 멀면 이 거리(안개 끝자락)에서 기다린다 */
// 가장 먼 틈(gapMaxAhead칸)의 앞사람까지 책상 앞에 보이게 한다(틈이 염라대왕 뒤에 숨지 않게)
const yeomraFar = () => (TUNING.gapMaxAhead + 1) * SP + 3.0;
/** 환생 전 염라대왕과 대사를 주고받는 시간(초). main의 전환 시각도 이만큼 늦춘다 */
export const REBIRTH_TALK_SEC = 4.4;
/** 속보 전광판이 하늘로 올라가 사라지는 시간(초) */
const NEWS_HIDE_SEC = 1.1;
/** 속보 전광판이 땅에서 솟아오르는 시간(초) */
const NEWS_SHOW_SEC = 0.7;
/** 지구 탈출 첫 장면: 안개 너머로 이어 세우는 사람 수, 우주선 앞에 머무는 시간, 흘러 내려오는 시간(초) */
const FLY_LINE = 34;
const FLY_HOLD = 1.2;
const FLY_SEC = 4.2;
/** 첫 장면 시작 때 카메라를 이만큼 높이 들고, 시선을 이만큼 들어 지평선(산·발사장)을 본다 */
const FLY_CAM_UP = 1.2;
const FLY_LOOK_UP = 5;
/** 첫 장면에서 바라보는 곳을 이만큼 더 멀리(우주선 쪽) 둔다: 내려다보지 않고 지평선을 본다 */
const FLY_LOOK_FAR = 30;
/** 산 능선·발사장이 서 있는 거리(줄 끝에서 더 앞) */
const FLY_HORIZON = 50; // 카메라가 그리는 거리(far 80) 안에 들어오게

/** 줄 끝 지평선: 겹겹의 산 능선과 그 너머 발사장(불 켜진 발사탑 사이 우주선). 안개를 받지 않아 아주 멀리서도 보인다 */
function buildHorizon(): THREE.Group {
  const g = new THREE.Group();
  const layers: [number, number, number][] = [
    [0x4a3c62, 0, 1],
    [0x30284a, 7, 1.25],
  ];
  for (const [color, dz, hs] of layers) {
    const mat = new THREE.MeshBasicMaterial({ color, fog: false });
    for (let i = -6; i <= 6; i++) {
      if (i === 0) continue; // 가운데는 고개(발사장이 보이는 골짜기)
      const h = (Math.abs(i) === 1 ? 9 : 16 + Math.abs(Math.sin(i * 2.3 + dz)) * 22) * hs;
      const r = 14 + Math.abs(Math.cos(i * 1.7)) * 10;
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat);
      m.position.set(i * 17 + Math.sin(i) * 5, h / 2 - 4, -dz - Math.abs(Math.sin(i * 3.1)) * 4);
      m.rotation.y = i;
      g.add(m);
    }
  }
  // 산 사이 고개 너머 발사장: 가운데 골짜기 뒤에 우주선과 발사탑, 탐조등 빛
  const rocket = buildRocket();
  rocket.scale.setScalar(1.1); // 멀리 있는 느낌이 나게 작게
  rocket.position.set(0, 5, -12);
  g.add(rocket);
  const beam = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (const [x, rz] of [[-9, 0.35], [9, -0.35], [-4, 0.12]] as const) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 3.2, 40, 12, 1, true), beam);
    b.position.set(x, 24, -12);
    b.rotation.z = rz;
    g.add(b);
  }
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false });
  for (let i = 0; i < 9; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), lamp);
    l.position.set(-12 + i * 3, 6 + (i % 3) * 0.6, -10);
    g.add(l);
  }
  return g;
}

/** 탈출 우주선(방주 1호): 발사대 위 흰 몸통·붉은 머리·날개, 옆 정비탑. 원점 = 발사대 바닥 가운데 */
function buildRocket(): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    g.add(m);
    return m;
  };
  const white = toon(0xf2f4f8);
  const red = toon(0xe8483c);
  const steel = toon(0x7a8090);
  const dark = toon(0x3a3e4a);
  add(new THREE.CylinderGeometry(5, 5.6, 1.2, 28), steel.clone(), 0, 0.6, 0);
  add(new THREE.CylinderGeometry(1.7, 1.9, 9.5, 24), white, 0, 6.2, 0);
  add(new THREE.CylinderGeometry(1.72, 1.72, 0.7, 24), red.clone(), 0, 8.6, 0);
  add(new THREE.ConeGeometry(1.7, 3.6, 24), red.clone(), 0, 12.75, 0);
  add(new THREE.CylinderGeometry(1.1, 1.6, 1.2, 20), dark, 0, 1.6, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(new THREE.BoxGeometry(0.24, 3, 1.7), red.clone(), Math.sin(a) * 2, 3, Math.cos(a) * 2, a);
  }
  // 둥근 창(줄 쪽 +z를 본다) — 불 켜진 하늘색
  const glass = new THREE.MeshBasicMaterial({ color: 0x8fe0ff });
  for (const y of [9.9, 7.2]) add(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18), glass.clone(), 0, y, 1.76, 0, Math.PI / 2);
  // 정비탑과 탑승 다리
  const tower = toon(0xffc23a);
  add(new THREE.BoxGeometry(0.9, 15, 0.9), tower, 4.3, 7.5, -0.6);
  add(new THREE.BoxGeometry(2.6, 0.3, 0.8), tower.clone(), 2.9, 7.2, -0.2);
  // 줄이 올라가는 탑승 경사로(우주선 발치에서 줄 쪽으로)
  add(new THREE.BoxGeometry(1.4, 0.2, 5), steel.clone(), 0, 0.9, 5.2, 0, 0.12);
  // 엔진 아래 은은한 불빛
  const glow = new THREE.MeshBasicMaterial({ color: 0xffb35a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  add(new THREE.SphereGeometry(1.3, 16, 10), glow, 0, 1.0, 0);
  // 멀리서도 또렷하게: 안개를 받지 않는다
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) (m.material as THREE.MeshToonMaterial).fog = false;
  });
  return g;
}

/** 하늘 거대 운석 높이(카메라를 올려다볼수록 이만큼씩 더 높인다) */
const SKY_METEOR_Y = 2.1;
const SKY_METEOR_LIFT = 3;
/** 타이틀·결과 쇼케이스 카메라 시야각 */
const SHOW_FOV = 38;
/** 쇼케이스에서 줄은 오른쪽으로, 플레이어는 왼쪽으로 비켜 선다 */
const SHOW_LINE_X = 0.62;
const SHOW_PLAYER_X = -0.28;
/** 고개 돌림(라디안): 정확히 옆(90°)을 본다. 위에서 내려다보면 옆얼굴(코·눈)이 그 방향으로 튀어나와 보인다 */
/** 옆을 볼 때 고개 각도. 90°보다 더 돌려 얼굴이 뒤쪽 카메라를 향해 조금 더 보이게 한다 */
const HEAD_TURN = Math.PI * 0.52; // 몸을 BODY_TURN만큼 같이 돌리므로 합쳐서 약 125°
/** 고개와 함께 몸통도 살짝 튼다 */
const BODY_TURN = 0.55;
/** 옆을 볼 때 턱을 드는 최대 각도(사람마다 0~이 값 사이) */
const CHIN_UP = 0.3;
/** 폰·호롱불을 든 오른팔을 바깥으로 벌리는 각도(라디안). 손에 든 것이 머리 옆으로 나와 뒤에서 보인다 */
const PHONE_ARM_OUT = 1.05;
/** 사람 id로 정해지는 0..1 값(같은 사람은 늘 같은 정도로 든다) */
const chinRand = (id: number) => {
  const x = Math.sin(id * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 틈 빛기둥: 아래는 진하고 위로 갈수록 사라지는 세로 그라데이션 */
const BEAM_TEX = canvasTex(4, 64, (x) => {
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.55, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0.9)");
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 64);
});

/**
 * 바닥 틈 자리: 채도 높은 굵은 고리 + 진한 바깥선 + 흰 안쪽선 + 은은하게 찬 가운데.
 * 크림·분홍처럼 밝은 바닥에서도, 어두운 밤 바닥에서도 또렷하게 보이도록 색을 직접 굽는다
 */
function spotTex(fill: string, edge: string): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    const c = 128;
    const g = x.createRadialGradient(c, c, 10, c, c, 92);
    g.addColorStop(0, fill.replace("A", "0.45"));
    g.addColorStop(1, fill.replace("A", "0.2"));
    x.fillStyle = g;
    x.beginPath();
    x.arc(c, c, 92, 0, Math.PI * 2);
    x.fill();
    x.lineWidth = 30;
    x.strokeStyle = edge;
    x.beginPath();
    x.arc(c, c, 104, 0, Math.PI * 2);
    x.stroke();
    x.lineWidth = 6;
    x.strokeStyle = "rgba(20,30,60,0.55)";
    x.beginPath();
    x.arc(c, c, 121, 0, Math.PI * 2);
    x.stroke();
    x.strokeStyle = "rgba(255,255,255,0.95)";
    x.beginPath();
    x.arc(c, c, 88, 0, Math.PI * 2);
    x.stroke();
  });
}

/** 황금 티켓 */
const TICKET_TEX = canvasTex(256, 144, (x) => {
  const notch = (cx: number) => {
    x.beginPath();
    x.arc(cx, 72, 16, 0, Math.PI * 2);
    x.fill();
  };
  x.fillStyle = "#7a4a00";
  x.beginPath();
  x.roundRect(4, 8, 248, 128, 18);
  x.fill();
  const g = x.createLinearGradient(0, 12, 0, 132);
  g.addColorStop(0, "#fff1a8");
  g.addColorStop(0.5, "#ffc928");
  g.addColorStop(1, "#f29b00");
  x.fillStyle = g;
  x.beginPath();
  x.roundRect(12, 16, 232, 112, 12);
  x.fill();
  x.globalCompositeOperation = "destination-out";
  notch(4);
  notch(252);
  x.globalCompositeOperation = "source-over";
  x.strokeStyle = "rgba(122,74,0,0.6)";
  x.setLineDash([6, 6]);
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(184, 24);
  x.lineTo(184, 120);
  x.stroke();
  x.setLineDash([]);
  x.fillStyle = "#7a4a00";
  x.font = "700 40px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("TICKET", 98, 74);
  // 별
  x.save();
  x.translate(214, 72);
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 9 : 22;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  x.closePath();
  x.fill();
  x.restore();
});

/** 무지개 티켓: 초록 틈 한쪽에 떠 있다 */
const RAINBOW_TICKET_TEX = canvasTex(256, 144, (x) => {
  const notch = (cx: number) => {
    x.beginPath();
    x.arc(cx, 72, 16, 0, Math.PI * 2);
    x.fill();
  };
  x.fillStyle = "#3b2a6b";
  x.beginPath();
  x.roundRect(4, 8, 248, 128, 18);
  x.fill();
  x.save();
  x.beginPath();
  x.roundRect(12, 16, 232, 112, 12);
  x.clip();
  const cols = ["#ff5a5a", "#ffa630", "#ffe14d", "#4cd964", "#3fa9ff", "#9b6bff"];
  cols.forEach((c, i) => {
    x.fillStyle = c;
    x.fillRect(12, 16 + (112 / cols.length) * i, 232, 112 / cols.length + 1);
  });
  x.restore();
  x.globalCompositeOperation = "destination-out";
  notch(4);
  notch(252);
  x.globalCompositeOperation = "source-over";
  // 가운데 흰 별
  x.save();
  x.translate(128, 72);
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 17 : 40;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  x.closePath();
  x.fillStyle = "#fff";
  x.strokeStyle = "#3b2a6b";
  x.lineWidth = 6;
  x.stroke();
  x.fill();
  x.restore();
});

/** 소매치기 머리 위 경고판: 노란 삼각형 느낌표와 '소매치기' 글씨 */
const THIEF_WARN_MAT = (() => {
  const t = canvasTex(256, 224, (x) => {
    x.lineJoin = "round";
    // 삼각형 경고 표지
    x.beginPath();
    x.moveTo(128, 10);
    x.lineTo(206, 140);
    x.lineTo(50, 140);
    x.closePath();
    x.fillStyle = "#ffd43b";
    x.strokeStyle = "#2a1c20";
    x.lineWidth = 12;
    x.fill();
    x.stroke();
    x.fillStyle = "#2a1c20";
    x.font = "700 92px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("!", 128, 92);
    // 이름표
    x.fillStyle = "#e5283d";
    x.beginPath();
    x.roundRect(16, 154, 224, 62, 31);
    x.fill();
    x.strokeStyle = "#2a1c20";
    x.lineWidth = 8;
    x.stroke();
    x.fillStyle = "#ffffff";
    x.font = "700 42px sans-serif";
    x.fillText("소매치기", 128, 187);
  });
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
})();

/** 새치기 진상 머리 위 표지: 빨간 말풍선에 '새치기!'와 핏대. 한눈에 '걷어찰 사람'으로 보이게 */
const CUTTER_TAG_MAT = (() => {
  const t = canvasTex(320, 200, (x) => {
    x.lineJoin = "round";
    x.fillStyle = "#e5283d";
    x.strokeStyle = "#2a1c20";
    x.lineWidth = 12;
    x.beginPath();
    x.roundRect(14, 14, 292, 124, 40);
    x.moveTo(140, 136);
    x.lineTo(160, 186);
    x.lineTo(184, 136);
    x.fill();
    x.stroke();
    x.fillStyle = "#e5283d";
    x.fillRect(146, 126, 34, 16); // 꼬리 이음새의 선을 지운다
    x.fillStyle = "#ffffff";
    x.font = "700 68px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("새치기!", 160, 78);
  });
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
})();
/** 새치기 진상 발밑 경고 고리(빨갛게 깜빡인다) */
const CUTTER_RING_GEO = new THREE.RingGeometry(0.42, 0.62, 32);
/** 걷어찰 때 '뻥!' 만화 효과(노란 별 터짐) */
const KICK_POW_MAT = (() => {
  const t = canvasTex(256, 256, (x) => {
    x.translate(128, 128);
    x.beginPath();
    for (let i = 0; i < 24; i++) {
      const r = i % 2 ? 72 : 124;
      const a = (i / 24) * Math.PI * 2;
      x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.closePath();
    x.fillStyle = "#ffd23f";
    x.strokeStyle = "#2a1c20";
    x.lineWidth = 10;
    x.lineJoin = "round";
    x.fill();
    x.stroke();
    x.fillStyle = "#e5283d";
    x.font = "700 78px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.strokeStyle = "#ffffff";
    x.lineWidth = 10;
    x.strokeText("뻥!", 0, 4);
    x.fillText("뻥!", 0, 4);
  });
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
})();
/** 새치기당한 사람 머리 위 '?!'(Perfect일 때만) */
const HUH_MAT = (() => {
  const t = canvasTex(256, 160, (x) => {
    x.font = "700 120px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    x.strokeStyle = "#2a1c20";
    x.lineWidth = 16;
    x.strokeText("?!", 128, 84);
    x.fillStyle = "#ffffff";
    x.fillText("?!", 128, 84);
  });
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
})();
/** 새치기당한 사람이 놀라 휘청이는 시간(초). 끝나면 장면에서 뺀다(뒤따르는 군중과 따로) */
const STAGGER_SEC = 0.45;
/** 코스프레를 본 사람의 몸짓(하품·환호·사진 찍기)은 조금 더 길게 보여 준다 */
const REACT_SEC = 0.8;
/** 반응하는 사람이 따라 나와 서는 자리(플레이어 뒤쪽으로) */
const REACT_DZ = 0.45;
/** 외계인 손님이 하늘에서 줄 앞쪽까지 내려오는 시간(초) */
const LAND_SEC = 2.1;
/** 손님은 안개에 묻혀 갈 때까지 조금 더 멀리까지 그린다 */
const GUEST_FAR = 14;
/** 새치기 진상 옷: 형광 분홍·호피 노랑·형광 초록처럼 줄 선 사람들과 확 다른 튀는 색 */
const CUTTER_TOPS = [0xff2fa8, 0x39ff6a, 0xb04bff];

/** 소매치기 생김새: 검은 후드티·검은 모자(기존 캐릭터 빌더로 만든다) */
const THIEF_LOOK = { hair: 3, top: 0, bottom: 0, skin: 2, hairColor: 0, topColor: 0, bottomColor: 1, height: 1.02 };
const THIEF_TOPS = [0x23232e];

/** 화난 군중 머리 위 분노 마크(빨간 핏대) */
const ANGER_MAT = (() => {
  const t = canvasTex(128, 128, (x) => {
    x.lineCap = "round";
    x.translate(64, 64);
    for (let i = 0; i < 4; i++) {
      x.save();
      x.rotate((i * Math.PI) / 2 + Math.PI / 4);
      x.beginPath();
      x.moveTo(14, -26);
      x.quadraticCurveTo(12, -12, 26, -14);
      x.strokeStyle = "#ffffff";
      x.lineWidth = 22;
      x.stroke();
      x.strokeStyle = "#ff2e4a";
      x.lineWidth = 12;
      x.stroke();
      x.restore();
    }
  });
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
})();

/** 호롱불·귀신불 빛 번짐(가산 혼합 점: 줄 전체를 그리기 호출 하나로) */
const LAMP_TEX = canvasTex(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.16, "rgba(255,255,255,0.8)");
  g.addColorStop(0.42, "rgba(255,255,255,0.24)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
});

/** 우는 귀신 눈물 한 방울 */
const TEAR_MAT = (() => {
  const t = canvasTex(32, 48, (x) => {
    x.beginPath();
    x.moveTo(16, 2);
    x.bezierCurveTo(22, 16, 29, 24, 29, 32);
    x.arc(16, 32, 13, 0, Math.PI);
    x.bezierCurveTo(3, 24, 10, 16, 16, 2);
    const g = x.createLinearGradient(0, 0, 0, 46);
    g.addColorStop(0, "#d9f4ff");
    g.addColorStop(1, "#5ab8f0");
    x.fillStyle = g;
    x.fill();
    x.strokeStyle = "rgba(20,40,90,0.7)";
    x.lineWidth = 2.5;
    x.stroke();
    x.fillStyle = "rgba(255,255,255,0.9)";
    x.beginPath();
    x.ellipse(11, 31, 3, 5, 0.3, 0, Math.PI * 2);
    x.fill();
  });
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false });
})();

/** 우는 귀신 머리 위 흐느낌 글씨 */
const SOB_MAT = (() => {
  const t = canvasTex(256, 112, (x) => {
    x.font = "700 64px 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    x.lineWidth = 14;
    x.strokeStyle = "rgba(16,20,48,0.92)";
    x.strokeText("흐윽…", 128, 58);
    x.fillStyle = "#cfe8ff";
    x.fillText("흐윽…", 128, 58);
  });
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false });
})();

/** 유모차 부품(전환 연출에서만 쓴다. 지오메트리는 한 번만 만든다) */
const STROLLER_GEO = {
  ball: new THREE.SphereGeometry(1, 18, 12),
  hood: new THREE.SphereGeometry(1, 18, 10, 0, Math.PI, 0, Math.PI / 2),
  rim: new THREE.TorusGeometry(1, 0.06, 6, 28),
  bar: new THREE.CylinderGeometry(1, 1, 1, 8),
  wheel: new THREE.CylinderGeometry(1, 1, 0.5, 16),
  box: new THREE.BoxGeometry(1, 1, 1),
};

/** 뒤에서만 보이는 인물의 얼굴을 접는다 */
function hideFace(rig: CharacterRig) {
  const f = rig.face;
  f.eyes.visible = f.happy.visible = f.brows.visible = f.browsShock.visible = f.mouth.visible = f.mouthO.visible = f.mouthFlat.visible = false;
}

/** 다음 테마 만들기에 프레임마다 쓰는 시간(ms) */
const WARM_BUDGET_MS = 2;
/** 셰이더 준비(만들기·첫 사용)에 한 프레임에 쓰는 시간(ms). 하나는 나누지 못하므로 조금 넘을 수 있다 */
const PROGRAM_BUDGET_MS = 1;
/**
 * 빛 번짐은 밤 장면에서만 쓴다. 낮·저녁은 바닥이 밝아 화면이 뿌옇게 보여서 바로 그린다.
 * 저승은 스테이지 내내 어두워 켜 두면 폰이 뜨거워지므로 쓰지 않고, 등불 빛 그림을 넓고 진하게 그려 대신한다(scenery의 halo)
 */
const bloomIn = (theme: Theme, time: TimeOfDay) => time === "night" && !isUnderworldTheme(theme) && !isMarsTheme(theme);
/** 한 프레임에 새로 만드는 인물 수(가까운 4칸 안은 제한 없음) */
const MAKE_PER_FRAME = 4;

/** 화질 단계별 해상도 배율(World.adaptQuality) */
const QUALITY_RATIO = [1.5, 1.25, 1, 1, 1, 0.8];
/** 화질을 판단하는 프레임 수, 그중 셈에서 빼는 느린 프레임 수, 바꾼 뒤 건너뛰는 프레임 수 */
const QUALITY_WINDOW = 45;
const QUALITY_DROP = 6;
const QUALITY_SKIP = 20;
const QUALITY_KEY = "ssk-quality";
function saveQuality(q: number) {
  try {
    localStorage.setItem(QUALITY_KEY, JSON.stringify({ q, at: Date.now() }));
  } catch {
    /* 저장소를 못 쓰면 다음 실행에서 다시 맞춘다 */
  }
}
/** 지난번 화질 단계. 하루가 지났으면 한 단계 높여 다시 시험한다(뜨거웠을 때 낮춘 화질이 계속 남지 않게) */
function loadQuality(): number {
  try {
    const v = JSON.parse(localStorage.getItem(QUALITY_KEY) ?? "null") as { q?: number; at?: number } | null;
    const q = Math.floor(Number(v?.q));
    if (!v || !(q > 0)) return 0;
    const old = Date.now() - (v.at ?? 0) > 86_400_000;
    return Math.max(0, Math.min(QUALITY_RATIO.length - 1, old ? q - 1 : q));
  } catch {
    return 0;
  }
}
const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
/** 꽃잎 재질이 처음부터 map을 갖게 해 셰이더가 바뀌지 않게 한다 */
const MOTE_DUMMY = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
MOTE_DUMMY.needsUpdate = true;

/** 임시 장면에서 조명·조명 타깃이 아닌 것(미리 올리는 블록·바닥) */
function isWarmItem(o: THREE.Object3D) {
  return !(o as THREE.Light).isLight && o.type !== "Object3D";
}

export type Showcase = "title" | "win" | "lose" | null;

interface PersonView {
  rig: CharacterRig;
  z: number; // 현재 표시 z
  bob: number;
  /** 우는 귀신으로 변한 정도(0..1, 긴 머리가 자라나듯 커진다) */
  ghostK?: number;
  /** 빨간 도깨비로 만든 뷰인지(사람이 도깨비로 바뀌면 다시 만든다) */
  dk?: boolean;
  /** 특별한 손님으로 만든 뷰인지(줄 선 사람이 손님으로 바뀌면 다시 만든다) */
  guest: CostumeId | null;
  /** 손님 머리 옆 효과를 다시 띄울 때까지(초) */
  hintT: number;
}

/** 저승 영혼이 떠 있는 높이(꼬리 끝이 바닥에 닿지 않게) */
const SOUL_FLOAT = 0.24;
/** 리그를 띄운다: 발밑 그림자는 바닥에 남긴다 */
function floatRig(rig: CharacterRig, y: number) {
  rig.root.position.y = y;
  const s = rig.root.scale.y || 1;
  rig.blob.position.y = 0.012 - y / s;
  // 높이 뜰수록 그림자가 작고 옅어진다
  const k = Math.max(0.35, 1 - y * 0.9);
  rig.blob.scale.setScalar(0.7 * k);
}

interface Flyer {
  id: number;
  rig: CharacterRig;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
}

/** 마법사 '파랑새 마법'의 새: 플레이어 옆에서 줄 앞쪽으로 날아간다 */
interface Bird {
  obj: THREE.Group;
  wings: THREE.Object3D[];
  x: number;
  z0: number;
  z1: number;
  t: number;
}
const BIRD_SEC = 1.3;
/** 새 지오메트리·외곽선 재질은 모든 새가 같이 쓴다 */
const BIRD_BALL = new THREE.SphereGeometry(1, 10, 7);
const BIRD_LINE = new THREE.MeshBasicMaterial({ color: 0x2a1c20, side: THREE.BackSide });
function makeBird(): { obj: THREE.Group; wings: THREE.Object3D[] } {
  const obj = new THREE.Group();
  const part = (color: number, pos: [number, number, number], scale: [number, number, number], parent: THREE.Object3D = obj) => {
    const m = new THREE.Mesh(BIRD_BALL, toon(color));
    m.position.set(...pos);
    m.scale.set(...scale);
    const l = new THREE.Mesh(BIRD_BALL, BIRD_LINE);
    l.scale.setScalar(1.14);
    m.add(l);
    parent.add(m);
    return m;
  };
  part(0x4fb6ff, [0, 0, 0], [0.13, 0.11, 0.17]);
  part(0x4fb6ff, [0, 0.07, -0.15], [0.09, 0.09, 0.09]);
  part(0xffffff, [0, -0.03, -0.04], [0.09, 0.07, 0.12]);
  part(0xffb02e, [0, 0.06, -0.25], [0.03, 0.025, 0.05]);
  part(0x3b8fe0, [0, 0.03, 0.18], [0.06, 0.025, 0.09]);
  const wings: THREE.Object3D[] = [];
  for (const sd of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sd * 0.1, 0.05, 0);
    part(0x2f9cf0, [sd * 0.13, 0, 0], [0.14, 0.025, 0.09], pivot);
    obj.add(pivot);
    wings.push(pivot);
  }
  obj.scale.setScalar(1.8);
  return { obj, wings };
}

interface CrowdMember {
  rig: CharacterRig;
  phase: number;
  ox: number;
  row: number;
  anger: THREE.Sprite;
}

/** 애교 자세: 팔을 앞으로 모아 들어 손이 볼에 닿게 */
const AEGYO_ARM_X = -0.45;
const AEGYO_ARM_Z = 2.85;

/** 어깨빵 돌진 연출이 남아 있는 시간(초) */
const SHOVE_FX_SEC = 0.55;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  private game!: Game;
  private views = new Map<number, PersonView>(); // person.id -> view
  private player!: CharacterRig;
  private playerSkinId = "basic";
  private flyers: Flyer[] = [];
  private birds: Bird[] = [];
  /** 날아간 새는 두었다가 다시 쓴다 */
  private birdPool: { obj: THREE.Group; wings: THREE.Object3D[] }[] = [];
  /** 모든 사람의 발밑 둥근 그림자(그리기 호출 하나) */
  private blobs = makeBlobs(96);
  /** 줄 선 사람 모양을 미리 만들어 올리는 일. 끝나면 null */
  private kitJob: Generator<THREE.BufferGeometry | null> | null = null;
  private kitsDone = false;
  private kitWait = 0;
  // 어깨빵 돌진 연출: 속도선, 발밑 흙먼지, 앞쪽 충격파 고리
  private shoveT = SHOVE_FX_SEC;
  private shoving = false;
  private dashLines: { m: THREE.Mesh; x: number; y: number; off: number; speed: number }[] = [];
  private dashPuffs: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
  private dashRings: THREE.Mesh[] = [];
  private puffAcc = 0;
  private crowd: CrowdMember[] = [];
  private props = new THREE.Group();
  private ground: THREE.Mesh | null = null;
  private swayers: THREE.Object3D[] = [];
  private motes: THREE.Points | null = null;
  private moteV: number[] = [];
  private gapMarkers = new Map<number, THREE.Mesh>();
  private ticketMeshes = new Map<number, THREE.Object3D>();
  /** 무지개 티켓(틈 id → 메시) */
  private rainbowMeshes = new Map<number, THREE.Mesh>();
  /** 소매치기(틈 id → 캐릭터·경고판). 틈이 사라지면 fleeing으로 옮겨 옆으로 달아나게 한다 */
  private thieves = new Map<number, { rig: CharacterRig; warn: THREE.Sprite; dir: number }>();
  private fleeing: { rig: CharacterRig; warn: THREE.Sprite; dir: number; t: number; got: boolean }[] = [];
  /** 반짝이를 무지개색으로 바꿔 가며 그릴지 */
  private sparkRainbow = false;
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
  /** 피닉스 부활이 시작된 시각과 길이(초) */
  private riseAt = 0;
  private riseDur = 1;
  /** 애교부리기: 경과 시간과 길이(aegyoT >= aegyoDur면 끝) */
  private aegyoT = 1;
  private aegyoDur = 0;
  /** 애교할 때 카메라 쪽으로 돌아서는 정도(0~1) */
  private aegyoTurn = 0;
  private theme!: Theme;
  private crowdNear = 0;
  private crowdDist = 2.6;
  private squash = 0;
  private punch = 0;
  private nudgeT = 1;
  private nudgeSide: Side = "left";
  private caughtById = -1;
  private caughtSide: Side | "center" | null = null;
  /** 들킨 방식(저승 연출: 귀신·슬라이딩) */
  private caughtHow: "side" | "ghost" | "slide" | null = null;
  /** 들켰을 때 플레이어가 끼어들다 붙잡히는 위치(판정자 옆). 연출 진행도 0..1 */
  private caughtZ = 0;
  private caughtFromZ = 0;
  private caughtFromX = 0;
  /** 새치기 진상이 붙잡기 시작한 시각(벌린 팔을 오므리는 연출) */
  private caughtAt = 0;
  private caughtMoveT = 1;
  private exclaim: THREE.Sprite;
  /**
   * 튜토리얼: 틈 뒷사람(판정자) 머리 옆에 보는 쪽을 알려 주는 눈 아이콘. 판 누적 beginner.eyeUntil명 전까지 새 틈마다 띄우고, 인원이 늘수록 흐려진다.
   * 처음 세 틈(guideIds)은 이동 화살표·터치 안내·튜토리얼 단계도 함께 맡는다
   */
  private hintGapIds = new Set<number>();
  private guideIds = new Set<number>();
  private hintCount = 0;
  private hintSprites = new Map<number, THREE.Sprite>();
  private tmpEye = new THREE.Vector3();
  private hintMats = {
    left: World.hintMat("left"),
    right: World.hintMat("right"),
    phone: World.hintMat("phone"),
  };
  static readonly HINT_GAPS = 3;
  /** 처음 여섯 틈은 튜토리얼을 꺼도 틈 뒷사람 외곽선을 초록으로 빛낸다 */
  static readonly GLOW_GAPS = 6;
  private glowCount = 0;
  private glowGapIds = new Set<number>();
  /** 빛나는 판정자와 그 외곽선 재질(바닥 틈 색과 맞춘다: 폰을 보면 초록, 아니면 파랑) */
  private glowRigs = new Map<CharacterRig, THREE.Material>();
  private static glowMat(color: number) {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    // 외곽선을 법선 방향으로 더 밀어 두껍게 그린다(평소 외곽선은 가늘어 빛이 잘 안 보인다)
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed += normal * 0.035;");
    };
    m.customProgramCacheKey = () => "glow-outline";
    return m;
  }
  /** 초록 틈(폰을 보는 판정자): 양쪽 다 안전 */
  private static readonly GLOW_SAFE = World.glowMat(0x22e55e);
  /** 보통 틈: 바닥 파란 틈과 같은 색. 옆을 보는 판정자가 초록으로 빛나 "안전"으로 읽히지 않게 한다 */
  private static readonly GLOW_GAP = World.glowMat(0x1fa8ff);
  private hintsOn = true;
  private hemi = new THREE.HemisphereLight(0xfff6ee, 0xc7b3c9, 1.55);
  private sun = new THREE.DirectionalLight(0xfff0dc, 1.55);
  private fill = new THREE.DirectionalLight(0xe6efff, 0.55);
  /** 저녁·밤에 줄 주변만 밝히는 빛. 카메라를 따라 움직인다 */
  /** 배경·안개는 객체를 하나만 두고 값만 바꾼다(테마 전환 때 할당·셰이더 재컴파일 없음) */
  private bg = new THREE.Color(0xffffff);
  private fogObj = new THREE.Fog(0xffffff, 10, 40);
  /** 다음 테마를 GPU에 미리 올리는 임시 장면(본 장면과 조명 종류·개수·안개가 같아야 같은 셰이더를 쓴다) */
  private warmScene = new THREE.Scene();
  private warm: { key: string; job: Generator<void, Scenery> | null; sc: Scenery | null; stage: "build" | "compile" | "compiling" | "upload" | "ready"; tex: THREE.Texture[]; objs: THREE.Object3D[]; i: number; bloom: boolean; programs: Generator<void> | null } | null = null;
  /** GPU 업로드까지 끝난 장면 키 */
  private warmed = new Set<string>();
  private themeKey = "";
  private pendingTheme: { theme: Theme; time: TimeOfDay } | null = null;
  /** 타이틀·결과 화면: 플레이어가 카메라 쪽으로 돌아서서 보인다 */
  private showcaseKind: Showcase = null;
  /** 0 = 게임 카메라, 1 = 쇼케이스 카메라(부드럽게 오간다) */
  private sc = 0;
  private cheerT = 1;
  /** 쇼케이스 카메라: 거리·내려다보는 각도(setShowcaseFrame으로 계산) */
  private show = { y: 1.6, d: 8, pitch: 0.2 };
  private rushFov = 0;
  /** 카메라 배치(플레이어 기준). 플레이어가 화면 높이 약 75%에 오도록 맞춘 값 */
  // 줄 간격 SP 1.5에 맞춘 값(예전 SP 1.3: y 5.6, back 4.2, ahead 3.0, fov 48). 조금 더 위에서 내려다봐 앞사람 머리가 덜 겹친다
  cam = { y: 6.4, back: 4.0, ahead: 3.8, lookY: 0.4, fov: 52 };

  // ───── 저승 ─────
  /** 지금 줄이 저승인지(사람을 영혼으로 그린다) */
  private uw = false;
  /** 지구 탈출 줄(특별 판정자를 검은 정장 요원으로 그린다) */
  private esc = false;
  /** 새치기 NPC가 옆에서 뛰어드는 연출(사람 id → 튀어나온 쪽·경과) */
  private cutIn = new Map<number, { side: "left" | "right"; t: number }>();
  /** 호롱불·귀신불 빛(줄 전체를 점 하나로) */
  private lampGlow: THREE.Points;
  private ghostFx = new Map<number, { tears: THREE.Sprite[]; sob: THREE.Sprite }>();
  /** 귀신에게 들켰을 때 화면이 잠깐 푸르게 어두워지는 정도(0..1) */
  private ghostDim = 0;
  private baseLight: SceneLight | null = null;
  /** 가운데 미끄러지기 이동 중 */
  private moveSlide = false;
  private slidePuffT = 0;
  /** 새 세계로 영혼이 내려오는 연출 진행(1이면 끝) */
  private soulFall = 1;
  /** 1000명 돌파 → 유모차 전환 연출 */
  private stroller: { root: THREE.Group; wheels: THREE.Object3D[]; t: number; hit: boolean; fly: THREE.Vector3; flyV: THREE.Vector3; spin: number } | null = null;
  private stxPull = 0;
  private yPull = 0;
  /** 저승 끝: 줄 끝에 앉은 염라대왕(남은 인원이 적어지면 안개 속에서 떠오른다) */
  private yeomra: { root: THREE.Group; update(dt: number, mode: "idle" | "judge" | "rebirth"): void; dispose(): void; z: number; rise: number } | null = null;
  /** 이 칸보다 앞사람은 염라대왕 너머라 그리지 않는다 */
  private yeomraCut = Infinity;
  /** 첫 장면 동안 안개를 걷어 두었는지 */
  private flyFog = false;
  /** 환생 연출 진행(초). main의 STX 시각과 맞춘다: 1.2초 빛, 2.0초 검은 화면 */
  private rebirthT = -1;
  /** 화성(4스테이지) 줄인지 */
  private mars = false;
  /** 우주선 타고 화성에 가는 시네마컷(있는 동안 게임 장면 대신 그린다) */
  private trip: MarsTrip | null = null;
  private tripRigs: CharacterRig[] = [];
  /** 스테이지3을 넘긴 뒤 시네마컷 전까지 제자리에서 기뻐한다(초, 음수면 아님) */
  private boardT = -1;
  /** 다음 세계 시작에 뉴스 장면을 깐다(환생 직후) */
  private newsPending = false;
  /** 지구 탈출: 속보 전광판, 하늘의 거대 운석, 줄 옆에 떨어지는 작은 운석 */
  private newsTV: { root: THREE.Group; update(dt: number): void; dispose(): void } | null = null;
  private skyMeteor: { root: THREE.Group; update(dt: number): void; dispose(): void } | null = null;
  private meteors: { m: { root: THREE.Group; update(dt: number): void; dispose(): void }; v: THREE.Vector3 }[] = [];
  private meteorT = 3;
  /** '시작하기'를 기다리며 속보를 올려다본다 */
  private newsWatch = false;
  /** 새치기 진상 걷어차기(초). -1이면 안 찬다 */
  private kickT = -1;
  private kickSide: "left" | "right" = "left";
  private pows: { s: THREE.Sprite; t: number }[] = [];
  /** 방금 제친 사람: 놀란 표정으로 플레이어가 지나간 반대쪽으로 휘청인다. dir: 밀려나는 쪽(-1 왼쪽, 1 오른쪽) */
  private staggers: { id: number; rig: CharacterRig; t: number; dur: number; dir: number; x0: number; z0: number; /** 반응하며 나올 자리 */ z1: number; huh: THREE.Sprite | null; react: CostumeId | "met" | null; flashed: boolean }[] = [];
  /** 지구 탈출 첫 장면(우주선 → 줄 → 시작 자리) */
  private fly: { t: number; startZ: number; ship: THREE.Group; rigs: CharacterRig[]; done: (() => void) | null } | null = null;
  /** 속보 전광판이 내려가는 중(초). -1이면 그대로 서 있다 */
  private newsHideT = -1;
  private newsBaseY = 0;
  /** 속보 전광판이 땅에서 솟아오른 지 몇 초(-1이면 아직 숨김: 첫 장면 동안 카메라가 지나가며 가리지 않게) */
  private newsShowT = -1;
  private ghostDimApplied = false;

  private warmSun: THREE.DirectionalLight | null = null;
  /** 빛 번짐(블룸) 후처리. 켤 때 처음 만든다 */
  private bloom: Bloom | null = null;
  private bloomOn = false;
  private bloomScene = false;
  /** 동적 해상도를 바닥까지 내려도 느리면 이번 실행 동안 빛 번짐을 쉰다(설정값은 그대로) */
  private bloomRest = false;
  private shadowRest = false;
  /** 그림자 지도는 한 프레임 걸러 다시 그린다(사람을 한 번 더 그리는 일이라 비싸고, 1/30초 늦은 그림자는 눈에 띄지 않는다) */
  private shadowTick = 0;
  private restShadow(on: boolean) {
    this.shadowRest = on;
    this.shadowTick = 0;
    if (!on) this.renderer.shadowMap.needsUpdate = true;
    for (const l of [this.sun, this.warmSun!]) if (l) l.shadow.intensity = on ? 0 : 1;
  }

  private applyGraphics(g: GraphicsSettings) {
    const r = this.renderer;
    if (r.shadowMap.enabled !== g.shadow) {
      r.shadowMap.enabled = g.shadow;
      this.sun.castShadow = g.shadow;
      this.warmSun!.castShadow = g.shadow;
      // 그림자 유무가 바뀌면 셰이더를 다시 만든다(처음 화면에서만 바꾸므로 한 번 멈칫해도 괜찮다)
      const seen = new Set<THREE.Material>();
      for (const root of [this.scene, this.warmScene])
        root.traverse((o) => {
          const m = (o as THREE.Mesh).material;
          for (const mm of Array.isArray(m) ? m : m ? [m] : []) if (!seen.has(mm)) (seen.add(mm), (mm.needsUpdate = true));
        });
    }
    this.bloomOn = g.bloom;
    this.saver = g.motion === "saver";
    if (g.bloom) this.ensureBloom();
    // 설정에서 바꾸면 쉬던 그림자·빛 번짐도 다시 켜 본다(여전히 느리면 곧 다시 쉰다)
    this.qualityDone = false;
    this.slowFrom = 0;
    this.setQuality(Math.min(this.quality, 2));
  }

  private ensureBloom() {
    if (this.bloom) return;
    const r = this.renderer;
    // 가로등·호롱불·네온·반짝이처럼 흰색을 넘게 밝은 것(빛 스프라이트가 겹친 곳·발광체)만 은은하게 번진다.
    // 낮의 밝은 바닥·벽은 문턱(1.0) 아래라 번지지 않는다
    this.bloom = new Bloom(r, this.scene, this.camera, 0.55, 0.6, 1.0);
    this.syncBloom();
    // 번짐 단계 셰이더(밝은 부분 고르기·흐리기·합치기)를 지금 한 번 그려 만들어 둔다. 처음 밤 장면에 들어설 때 멈추지 않게
    const au = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    this.bloom.render();
    r.shadowMap.autoUpdate = au;
  }

  private syncBloom() {
    const c = this.renderer.domElement;
    this.bloom?.setSize(c.width, c.height);
  }

  /** 그림자 상자를 카메라가 보는 줄 쪽으로 옮긴다(빛 방향은 그대로라 명암은 바뀌지 않는다) */
  private followSun() {
    if (!this.renderer.shadowMap.enabled) return;
    const fz = this.pz - 3.5;
    this.sun.position.set(this.px - 2.5, 9, fz - 4);
    this.sun.target.position.set(this.px, 0, fz);
    this.sun.target.updateMatrixWorld();
  }

  /** 바닥처럼 얇고 낮은 판만 그림자를 받게 한다(모든 소품이 받으면 픽셀마다 그림자 계산이 늘어난다) */
  private markReceivers(root: THREE.Object3D) {
    if (root.userData.receiversReady) {
      // 배경 블록은 만들 때 미리 정해 둔다. live: 화면에 올랐으니 텍스처를 남김없이 올리라는 표시
      root.userData.live = true;
      return;
    }
    const box = new THREE.Box3();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (o === this.ground || o.parent === this.ground) {
        m.receiveShadow = true;
        return;
      }
      box.setFromObject(m);
      const h = box.max.y - box.min.y;
      m.receiveShadow = h < 0.3 && box.max.y < 0.45 && box.min.x < 1.6 && box.max.x > -1.6;
    });
  }

  constructor(canvas: HTMLCanvasElement) {
    // 캐릭터 외곽이 계단처럼 보이지 않게 안티앨리어싱을 늘 켜고, 해상도는 1.5배까지만 올린다(2배보다 픽셀 44% 적음).
    // 느린 폰은 adaptQuality가 더 낮춘다.
    const dpr = window.devicePixelRatio || 1;
    // 게임 화면 뒤에는 비칠 것이 없다: 불투명한 캔버스로 만들어 브라우저가 화면을 합칠 때 섞는 일을 덜어 준다.
    // three는 늘 투명한 캔버스를 요청하므로 직접 만들어 넘긴다(못 만들면 three에 맡긴다)
    const context =
      canvas.getContext("webgl2", { alpha: false, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }) ?? undefined;
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, powerPreference: "high-performance" });
    // 셰이더 오류 검사는 처음 쓰는 순간마다 GPU 답을 기다리게 해서 멈칫한다: 개발 중에만 켠다
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.dpr = dpr;
    this.quality = loadQuality();
    this.ratio = this.ratioFor(this.quality);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 조명: 위·앞에서 비추는 주광(옆으로 돌린 얼굴이 밝게 보이게) + 카메라 쪽 보조광 + 하늘/바닥 반사광
    this.scene.add(this.hemi, this.sun, this.fill, this.sun.target);
    this.scene.background = this.bg;
    this.scene.fog = this.fogObj;
    {
      const wh = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
      const ws = new THREE.DirectionalLight(0xffffff, 1);
      const wf = new THREE.DirectionalLight(0xffffff, 1);
      this.warmScene.add(wh, ws, wf, ws.target, wf.target);
      this.warmScene.fog = this.fogObj;
      this.warmSun = ws;
    }
    this.sun.position.set(-2.5, 9, -4);
    this.fill.position.set(2, 4, 8);

    // 해 그림자: 줄 선 사람만 드리우고 바닥·다리 바닥판이 받는다. 그림자 상자는 카메라 앞 줄을 따라간다
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // render()가 필요할 때만 갱신을 켠다
    for (const l of [this.sun, this.warmSun!]) {
      l.shadow.mapSize.set(1024, 1024);
      const c = l.shadow.camera;
      c.left = -6.5;
      c.right = 6.5;
      c.top = 10;
      c.bottom = -10;
      c.near = 1;
      c.far = 32;
      c.updateProjectionMatrix();
      l.shadow.bias = -0.0008;
      l.shadow.normalBias = 0.03;
    }
    const q0 = this.quality;
    this.scene.add(this.blobs);
    this.scene.onBeforeRender = () => this.syncBlobs();
    this.applyGraphics(graphics());
    this.setQuality(q0); // 지난번에 이 기기에 맞춰 둔 화질로 시작한다
    onGraphics((g) => this.applyGraphics(g));

    setAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.props);

    // 반짝이(황금 티켓·Perfect)
    const sp = new THREE.BufferGeometry();
    const N = 40;
    sp.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.sparkles = new THREE.Points(sp, new THREE.PointsMaterial({ color: 0xffe066, size: 0.09, transparent: true, opacity: 0 }));
    this.scene.add(this.sparkles, this.costumeFx.points, this.costumeFx.beam);
    this.buildDashFx();
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false }));
    this.scene.add(this.glow);
    {
      const N = 40;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      geo.setDrawRange(0, 0);
      this.lampGlow = new THREE.Points(geo, new THREE.PointsMaterial({ map: LAMP_TEX, size: 0.66, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      this.lampGlow.frustumCulled = false;
      this.lampGlow.renderOrder = 8;
      this.scene.add(this.lampGlow);
    }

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
      // 시선 아이콘만: 동그란 말풍선 안의 눈이 보는 쪽을 흘겨본다(화살표처럼 '누르라는 쪽'으로 읽히지 않게)
      x.clearRect(0, 0, 256, 128);
      const d = kind === "left" ? -1 : 1;
      const cx = 128;
      // 옆에서 본 눈: 보는 쪽이 둥글고 반대쪽이 뾰족한 아몬드 모양 + 보는 쪽에 몰린 큰 눈동자(방향이 한눈에 읽힌다)
      const tip = cx - d * 50;
      const front = cx + d * 40;
      const eye = () => {
        x.beginPath();
        x.moveTo(tip, 64);
        x.quadraticCurveTo(cx - d * 4, 16, front - d * 6, 30);
        x.quadraticCurveTo(front + d * 10, 64, front - d * 6, 98);
        x.quadraticCurveTo(cx - d * 4, 112, tip, 64);
        x.closePath();
      };
      x.lineJoin = "round";
      // 바깥 흰 테두리(어떤 바닥에서도 읽히게)
      eye();
      x.strokeStyle = "rgba(255,255,255,0.95)";
      x.lineWidth = 22;
      x.stroke();
      eye();
      x.fillStyle = "#ffffff";
      x.fill();
      // 눈동자(눈 모양 안쪽만)
      x.save();
      eye();
      x.clip();
      x.fillStyle = "#2a1d22";
      x.beginPath();
      x.ellipse(front - d * 18, 64, 21, 30, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(front - d * 12, 52, 8, 0, Math.PI * 2);
      x.fill();
      x.beginPath();
      x.arc(front - d * 24, 76, 4, 0, Math.PI * 2);
      x.fill();
      x.restore();
      eye();
      x.strokeStyle = "#2a1d22";
      x.lineWidth = 9;
      x.stroke();
      // 속눈썹 두 가닥(귀엽게)
      x.lineCap = "round";
      x.lineWidth = 7;
      x.beginPath();
      x.moveTo(cx + d * 4, 24);
      x.lineTo(cx + d * 10, 8);
      x.moveTo(cx + d * 22, 27);
      x.lineTo(cx + d * 32, 13);
      x.stroke();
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
    return this.guideTarget()?.guide ?? null;
  }

  private guideTarget(): { slot: number; guide: Side | "both" } | null {
    const g = this.game;
    if (!g || g.phase !== "playing" || this.caughtSide || this.moveT < 1 || !this.guideIds.size) return null;
    const target = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    if (!target) return null;
    const sp = this.hintSprites.get(target.id);
    if (!sp || !sp.visible || !this.guideIds.has(target.id)) return null;
    if (target.kind === "ghost") return null; // 귀신 틈은 화면의 '가운데!' 안내가 맡는다
    const judge = g.persons.get(target.slot - 1);
    if (!judge || judge.nextGaze) return null; // 곧 고개를 돌릴 때는 섣불리 알려 주지 않는다
    if (judge.gaze === "phone") return { slot: target.slot, guide: "both" };
    if (judge.gaze === "left") return { slot: target.slot, guide: "right" };
    if (judge.gaze === "right") return { slot: target.slot, guide: "left" };
    return null;
  }

  /**
   * 튜토리얼 이동 화살표: 플레이어가 누를 쪽으로 비켜 나가 틈 뒷사람 옆을 지나 틈으로 들어가는 길을
   * 화면 좌표(0..1) 점 네 개로 돌려준다. 휴대폰을 보면 양쪽 길을 다 돌려준다
   */
  guidePaths(): { x: number; y: number }[][] {
    const t = this.guideTarget();
    if (!t) return [];
    const sides: Side[] = t.guide === "both" ? ["left", "right"] : [t.guide];
    const gz = slotZ(t.slot);
    const y = 0.06;
    const pr = (x: number, z: number) => {
      const v = tmpV.set(x, y, z).project(this.camera);
      return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
    };
    return sides.map((side) => {
      const s = side === "left" ? -1 : 1;
      // 틈 뒷사람을 가리지 않게 줄 바깥으로 크게 돌아 틈 원 테두리 바로 바깥에서 멈춘다(원 안까지 들어가면 뒷사람을 가리키는 것처럼 보인다)
      return [pr(this.px + s * 0.45, this.pz - 0.1), pr(s * 1.55, this.pz - SP * 0.45), pr(s * 1.6, gz + SP * 0.15), pr(s * 1.15, gz)];
    });
  }

  /** 튜토리얼 안내 단계(1..3). 안내할 틈이 다 지나갔으면 null */
  tutorialStep(): number | null {
    if (!this.hintsOn) return null;
    const live = [...this.guideIds].filter((id) => this.hintSprites.has(id) || this.hintGapIds.has(id)).length;
    if (this.hintCount >= World.HINT_GAPS && live === 0) return null;
    return Math.min(World.HINT_GAPS, Math.max(1, this.hintCount - live + 1));
  }

  /** 튜토리얼 끄기: 눈 아이콘을 바로 거두고, 이후 틈에도 띄우지 않는다 */
  setHints(on: boolean) {
    this.hintsOn = on;
    if (on) return;
    for (const [id, sp] of this.hintSprites) this.dropHint(id, sp);
    this.hintGapIds.clear();
    this.guideIds.clear();
  }

  /** 외곽선 재질을 빛 재질로 바꾸거나(mat) 되돌린다(null). 원래 재질은 메시마다 기억해 둔다 */
  private setGlow(rig: CharacterRig, mat: THREE.Material | null) {
    const on = !!mat;
    let lines = rig.root.userData.glowLines as { m: THREE.Mesh; orig: THREE.Material }[] | undefined;
    if (!lines) {
      if (!on) return;
      lines = [];
      rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        const mat = m.material as THREE.MeshBasicMaterial | undefined;
        if (m.isMesh && mat && !Array.isArray(mat) && mat.side === THREE.BackSide && mat.isMeshBasicMaterial) lines!.push({ m, orig: mat });
      });
      rig.root.userData.glowLines = lines;
    }
    for (const l of lines) l.m.material = mat ?? l.orig;
  }

  /** 처음 여섯 틈의 틈 뒷사람 외곽선을 맥동시킨다. 색은 바닥 틈과 같다(폰을 보면 초록, 옆을 보면 파랑) */
  private syncGlow() {
    const g = this.game;
    const want = new Map<CharacterRig, THREE.Material>();
    if (g && g.phase === "playing" && !this.caughtSide) {
      for (const gap of g.gaps) {
        if (!this.glowGapIds.has(gap.id) || gap.slot <= g.playerSlot) continue;
        const judge = g.persons.get(gap.slot - 1);
        const v = judge ? this.views.get(judge.id) : undefined;
        if (v && judge) want.set(v.rig, judge.gaze === "phone" ? World.GLOW_SAFE : World.GLOW_GAP);
      }
    }
    for (const r of this.glowRigs.keys()) if (!want.has(r)) this.setGlow(r, null);
    for (const [r, m] of want) if (this.glowRigs.get(r) !== m) this.setGlow(r, m);
    this.glowRigs = want;
    if (want.size) {
      const pulse = Math.sin(this.time * 7);
      (World.GLOW_SAFE as THREE.MeshBasicMaterial).color.setHSL(0.38, 0.85, 0.5 + 0.18 * pulse);
      (World.GLOW_GAP as THREE.MeshBasicMaterial).color.setHSL(0.56, 1, 0.55 + 0.15 * pulse);
    }
  }

  private dropHint(id: number, sp: THREE.Sprite) {
    this.scene.remove(sp);
    for (const m of Object.values(sp.userData.mats as Record<string, THREE.Material>)) m.dispose();
    this.hintSprites.delete(id);
    this.guideIds.delete(id);
  }

  /** 시선 표시: 틈 뒷사람 머리 옆에 보는 쪽을 띄운다(처음 세 틈은 진하게, 그 뒤로는 eyeUntil명까지 점점 흐리게) */
  private syncHints() {
    const g = this.game;
    const B = TUNING.beginner;
    const until = Math.max(1, B.eyeUntil);
    const fade = g.count >= until ? 0 : 1 - (1 - Math.min(1, Math.max(0, B.eyeMinOpacity))) * (g.count / until);
    for (const [id, sp] of this.hintSprites) {
      const gap = g.gaps.find((x) => x.id === id);
      const judge = gap ? g.persons.get(gap.slot - 1) : undefined;
      const v = judge ? this.views.get(judge.id) : undefined;
      const guide = this.guideIds.has(id);
      if (!gap || !judge || !v || g.phase !== "playing" || this.caughtSide || (!guide && fade <= 0)) {
        if (!gap || (!guide && fade <= 0)) {
          this.dropHint(id, sp);
        } else sp.visible = false;
        continue;
      }
      const kind = judge.ghost ? null : judge.gaze === "left" || judge.gaze === "right" ? judge.gaze : judge.gaze === "phone" ? "phone" : null;
      if (!kind) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      sp.material = (sp.userData.mats as Record<string, THREE.SpriteMaterial>)[kind];
      // 눈 아이콘은 그 사람이 보는 쪽 머리 옆, 그 사람 눈과 같은 높이에 띄운다
      const dx = kind === "left" ? -0.82 : kind === "right" ? 0.82 : 0;
      v.rig.headPivot.getWorldPosition(this.tmpEye);
      const eyeY = this.tmpEye.y - 0.015 * v.rig.root.scale.y;
      const bob = kind === "phone" ? Math.sin(this.time * 6) * 0.03 : 0;
      sp.position.set(v.rig.root.position.x + dx, (kind === "phone" ? 1.72 : eyeY) + bob, v.z);
      sp.scale.set(kind === "phone" ? 0.78 : 0.9, kind === "phone" ? 0.39 : 0.45, 1);
      // 고개를 돌리려는 중이면 깜빡여 곧 바뀐다는 걸 알린다
      const a = guide ? 1 : fade;
      sp.material.opacity = a * (judge.nextGaze ? 0.45 + 0.55 * Math.abs(Math.sin(this.time * 14)) : 1);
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

  /** 플레이어가 입은 의상(없으면 null). 캐릭터 위에 겹쳐 입는다 */
  private playerCostume: CostumeId | null = null;
  /** 의상을 갈아입힌다. show면 옷장에서 입어 볼 때처럼 의상 효과를 한 번 보여 준다 */
  setPlayerCostume(id: CostumeId | null, show = false) {
    if (id !== this.playerCostume) {
      this.playerCostume = id;
      if (this.player) this.setPlayerSkin(this.playerSkinId);
    }
    if (!show) return;
    this.cheer();
    // 다른 옷을 이어서 입어 보면 앞 옷의 효과는 바로 걷는다
    this.costumeFx.clear();
    this.fxQueue.length = 0;
    if (id) this.fxQueue.push({ kind: "show", id });
  }

  // ───── 코스프레 효과·손님 ─────
  private costumeFx = new CostumeFx(World.beamMat(0xffffff));
  /** 이번 프레임에 터뜨릴 효과. 자리가 정해진 뒤(update 끝)에 터뜨린다 */
  private fxQueue: ({ kind: "show"; id: CostumeId } | { kind: "trail"; id: CostumeId; z0: number; k: number; side: number } | { kind: "met"; id: CostumeId; person: number } | { kind: "far"; id: CostumeId; slot: number })[] = [];
  /** 하늘에서 내려오는 외계인 손님(사람 id, 경과 초, 떠난 자리) */
  private landing: { id: number; t: number; x0: number; z0: number } | null = null;

  /** 의상을 입고 지나갈 때의 효과를 예약한다. z0: 떠난 자리 */
  private costumeTrail(k: number, side: number, z0 = this.moveFrom) {
    if (this.playerCostume) this.fxQueue.push({ kind: "trail", id: this.playerCostume, z0, k, side });
  }

  private flushCostumeFx(dt: number) {
    const fx = this.costumeFx;
    for (const q of this.fxQueue) {
      const p = this.player.root.position;
      if (q.kind === "show") fx.pop(q.id, p.x, p.y, p.z);
      else if (q.kind === "trail") fx.trail(q.id, 0, this.uw ? 0.2 : 0, q.z0, this.moveTo, q.k, q.side);
      else if (q.kind === "far") fx.glimmer(q.id, 0, 1.2, slotZ(q.slot));
      else {
        const rig = this.staggers.find((s) => s.id === q.person)?.rig ?? this.flyers.find((f) => f.id === q.person)?.rig;
        // 손님은 곧 화면 밖으로 밀려나므로 플레이어 바로 뒤에서 터뜨린다
        fx.pop(q.id, rig?.root.position.x ?? 0, 0, Math.min(rig?.root.position.z ?? p.z, this.moveTo + 0.9), 0.9, 1);
      }
    }
    this.fxQueue.length = 0;
    fx.update(dt);
  }

  /** 손님을 지나쳤다: 놀라는 대신 활짝 웃으며 손을 흔들고, 그 의상의 효과가 크게 터진다 */
  private meetGuest(id: CostumeId, person: number) {
    const s = this.staggers.find((x) => x.id === person);
    if (s) {
      s.react = "met";
      s.dur = REACT_SEC + 0.25;
      // 플레이어 옆까지 따라 나와 인사한다. 뒤이어 제친 사람이 있으면 반대쪽에 선다
      if (s !== this.staggers[this.staggers.length - 1]) s.dir = -s.dir;
      s.z1 = this.moveTo + REACT_DZ;
      setExpression(s.rig, "happy", 2);
    } else {
      const f = this.flyers.find((x) => x.id === person);
      if (f) setExpression(f.rig, "happy", 2);
    }
    this.fxQueue.push({ kind: "met", id, person });
    this.punch = Math.max(this.punch, 0.8);
  }

  setPlayerSkin(id: string) {
    const changed = id !== this.playerSkinId;
    this.playerSkinId = id;
    if (this.player) {
      this.release(this.player);
      this.player = this.makePlayer();
      this.scene.add(this.player.root);
    }
    if (changed && this.showcaseKind === "title") this.cheer();
  }

  /** 타이틀·결과 화면 연출. null이면 게임 카메라로 돌아간다 */
  showcase(kind: Showcase) {
    this.showcaseKind = kind;
    if (!this.player) return;
    if (kind === "win" || kind === "title") setExpression(this.player, "happy", kind === "win" ? 0 : 0.8);
    else if (kind === "lose") setExpression(this.player, "shock");
    else setExpression(this.player, "normal");
    if (kind) this.cheer();
    // 들킴으로 끝났으면 판정자 옆으로 밀려난 자리를 풀고 제자리(줄 가운데)로 돌아와 선다
    if (kind && this.caughtSide) {
      this.caughtSide = null;
      this.caughtMoveT = 1;
      this.moveT = 1;
      this.player.body.rotation.z = 0;
    }
  }

  /**
   * 쇼케이스 화면에서 플레이어가 들어갈 화면 영역(위·아래, 0=맨 위 ~ 1=맨 아래).
   * 발끝이 bottom, 머리끝이 top에 오도록 카메라 거리와 각도를 푼다.
   */
  setShowcaseFrame(top: number, bottom: number) {
    const H = 1.3; // 플레이어 키(폴짝 뛰는 여유 포함)
    const y = this.show.y;
    const t = Math.tan(THREE.MathUtils.degToRad(SHOW_FOV / 2));
    const nb = 1 - 2 * bottom;
    const nt = 1 - 2 * top;
    // 거리 d를 이분 탐색: 발끝을 nb에 맞춘 각도에서 머리끝이 nt에 오게
    const headNdc = (d: number) => {
      const pitch = Math.atan(y / d) + Math.atan(nb * t);
      return { pitch, ndc: -Math.tan(Math.atan((y - H) / d) - pitch) / t };
    };
    let lo = 2.5;
    let hi = 30;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (headNdc(mid).ndc > nt) lo = mid;
      else hi = mid;
    }
    const d = (lo + hi) / 2;
    this.show = { y, d, pitch: headNdc(d).pitch };
  }

  /** 캐릭터를 고르면 폴짝 뛰며 손을 흔든다 */
  cheer() {
    this.cheerT = 0;
    if (this.player && this.showcaseKind !== "lose") setExpression(this.player, "happy", this.showcaseKind === "win" ? 0 : 0.8);
  }

  private makePlayer(): CharacterRig {
    const skin = PLAYER_SKINS[this.playerSkinId] ?? PLAYER_SKINS.basic;
    const look = { hair: 2, top: 1, bottom: 0, skin: 0, hairColor: 0, topColor: 0, bottomColor: 0, height: 1 };
    return buildCharacter(look, [skin.top], skin, { soul: this.uw, costume: this.playerCostume });
  }

  /** 효과 재질(틈 표시·티켓·느낌표·분노 마크·새·휴대폰 등)의 셰이더·텍스처·지오메트리를 첫 판 전에 GPU에 올린다 */
  private fxWarmed = false;
  private fxJob: Generator<void> | null = null;
  /** 효과 견본. 화면에 넣지 않고, 빛 번짐용 셰이더를 만들 때 다시 쓴다 */
  private fxKit: THREE.Group | null = null;
  private warmEffects() {
    if (this.fxWarmed) return;
    this.fxWarmed = true;
    const kit = new THREE.Group();
    for (const k of ["gap", "safe", "gold", "ghost", "dk"] as const) {
      kit.add(new THREE.Mesh(this.beamGeo, this.markMats[k].beam), new THREE.Mesh(this.spotGeo, this.markMats[k].spot));
    }
    kit.add(new THREE.Mesh(this.ticketGeo, this.ticketMat), new THREE.Mesh(this.ticketGeo, this.rainbowMat), new THREE.Sprite(CUTTER_TAG_MAT));
    for (const m of Object.values(this.hintMats)) kit.add(new THREE.Sprite(m));
    kit.add(new THREE.Sprite(ANGER_MAT));
    kit.add(...materialVariants());
    // 1000명 돌파 때 나오는 유모차 지붕(양면 재질은 여기뿐이다)
    const hood = toon(0xffa9c2).clone();
    hood.side = THREE.DoubleSide;
    kit.add(new THREE.Mesh(STROLLER_GEO.hood, hood));
    const bird = makeBird().obj;
    kit.add(bird);
    const rig = buildCharacter({ hair: 1, top: 1, bottom: 1, skin: 1, hairColor: 1, topColor: 1, bottomColor: 1, height: 1 }, this.theme?.topColors ?? [0xffffff], undefined, { angry: true });
    rig.phone.visible = true;
    kit.add(rig.root);
    // 틈 앞 사람을 빛내는 외곽선(첫 틈에서 처음 쓴다)
    const line = rig.skinned.line;
    for (const mat of [World.GLOW_SAFE, World.GLOW_GAP]) {
      const m = new THREE.SkinnedMesh(line.geometry, mat);
      m.bind(line.skeleton, line.bindMatrix);
      m.boundingSphere = line.boundingSphere;
      kit.add(m);
    }
    kit.position.set(0, 0, this.camZ - 3);
    kit.traverse((o) => (o.frustumCulled = false));
    this.fxKit = kit;
    const world = this;
    this.fxJob = (function* () {
      yield* world.programJob([{ roots: [world.scene, kit], lights: world.scene, bloom: false }]);
      // 1×1 픽셀만 그려 지오메트리·텍스처를 올리고 바로 뺀다
      const ex = world.exclaim.visible;
      world.exclaim.visible = true;
      const bits = world.costumeFx.points;
      const bv = bits.visible;
      bits.visible = true;
      world.scene.add(kit);
      world.pixelRender(world.scene);
      world.scene.remove(kit);
      bits.visible = bv;
      world.exclaim.visible = ex;
      disposeRig(rig);
      yield;
      // 밤·저승(빛 번짐)에서 쓸 셰이더도 처음 화면에 있는 동안 만들어 둔다
      if (world.bloomOn && world.bloom) yield* world.programJob([{ roots: [world.scene, kit], lights: world.scene, bloom: true }]);
    })();
  }

  attach(game: Game) {
    this.warmEffects();
    // 이전 판 정리
    for (const v of this.views.values()) this.release(v.rig);
    this.views.clear();
    this.clearStaggers();
    for (const f of this.flyers) this.release(f.rig);
    this.flyers = [];
    for (const b of this.birds) this.dropBird(b);
    this.birds = [];
    this.shoveT = SHOVE_FX_SEC;
    this.shoving = false;
    this.updateDashFx(0);
    for (const c of this.crowd) this.release(c.rig);
    this.crowd = [];
    for (const m of this.gapMarkers.values()) {
      this.scene.remove(m);
      this.scene.remove(m.userData.floor as THREE.Mesh);
    }
    this.gapMarkers.clear();
    for (const m of this.ticketMeshes.values()) this.scene.remove(m);
    this.ticketMeshes.clear();
    for (const m of this.rainbowMeshes.values()) this.scene.remove(m);
    this.rainbowMeshes.clear();
    for (const th of [...this.thieves.values(), ...this.fleeing]) {
      this.release(th.rig);
      this.scene.remove(th.warn);
    }
    this.thieves.clear();
    this.fleeing = [];
    for (const [id, sp] of this.hintSprites) this.dropHint(id, sp);
    this.hintGapIds.clear();
    this.guideIds.clear();
    this.hintCount = 0;
    for (const r of this.glowRigs.keys()) this.setGlow(r, null);
    this.glowRigs.clear();
    this.glowGapIds.clear();
    this.glowCount = 0;
    this.clearGhostFx();
    this.endStroller();
    // 지난 판의 염라대왕·속보·운석을 걷는다(남아 있으면 새 판 줄 앞사람이 염라대왕 너머로 숨는다)
    this.endYeomra();
    this.clearEscapeFx();
    this.endFly();
    this.endTrip();
    this.rebirthT = -1;
    this.newsPending = false;
    this.soulFall = 1;
    this.moveSlide = false;
    this.ghostDim = 0;
    this.caughtHow = null;
    this.landing = null;
    this.fxQueue.length = 0;
    this.costumeFx.clear();

    this.game = game;
    this.uw = isUnderworldTheme(game.theme);
    this.esc = isEscapeTheme(game.theme);
    this.mars = isMarsTheme(game.theme);
    if (this.esc) this.setupEscapeFx(false);
    this.cutIn.clear();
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
    this.applyTheme(game.theme, game.timeOfDay);
    this.prewarmNext();
    game.on((e) => this.onEvent(e));
  }

  private onEvent(e: GameEvent) {
    switch (e.type) {
      case "gapSpawn":
        if (this.glowCount < World.GLOW_GAPS) {
          this.glowCount++;
          this.glowGapIds.add(e.gap.id);
        }
        if (this.hintsOn && this.hintCount < World.HINT_GAPS) {
          this.hintCount++;
          this.hintGapIds.add(e.gap.id);
          this.guideIds.add(e.gap.id);
        } else if (this.hintsOn && this.game && this.game.count < TUNING.beginner.eyeUntil) this.hintGapIds.add(e.gap.id);
        break;
      case "cut": {
        this.startMove(e.side, e.toSlot, TUNING.moveSec);
        this.moveSlide = !!e.slide;
        this.slidePuffT = 0;
        // 제친 사람: 바로 사라지지 않고 놀라 휘청인 뒤 빠진다(추격 군중은 따로 그린다). 지나간 쪽 반대로 밀려난다
        e.passed.forEach((per, i) => this.stagger(per.id, e.side === "left" ? 1 : -1, e.perfect && i === e.passed.length - 1, i === e.passed.length - 1));
        if (e.perfect) this.burst(0xffe066);
        this.costumeTrail(e.perfect ? 1.6 : 1, e.side === "left" ? -1 : 1);
        setExpression(this.player, "happy", e.perfect ? 0.9 : 0.55);
        this.shake = e.perfect ? 0.06 : 0.03;
        this.squash = 1;
        this.punch = e.perfect ? 1 : 0.5;
        break;
      }
      case "guestSpawn":
        // 외계인은 무지개 질주가 끝난 하늘에서 줄 앞쪽으로 내려오고, 다른 손님은 안개 너머에서 한 번 반짝인다
        if (e.guest === "alien") this.landing = { id: e.person.id, t: 0, x0: 0.75, z0: this.moveTo - 4.6 };
        else this.fxQueue.push({ kind: "far", id: e.guest, slot: e.person.slot });
        break;
      case "guestMet":
        this.meetGuest(e.guest, e.person.id);
        break;
      case "cutterIn":
        // 새치기 NPC: 튀어나온 쪽 옆에서 폴짝 뛰어 내 바로 앞에 선다
        this.cutIn.set(e.person.id, { side: e.side, t: 0 });
        this.shake = Math.max(this.shake, 0.04);
        break;
      case "cutterFling": {
        // 가운데 버튼: 끼어든 사람을 그가 들어온 쪽으로 날려 버린다
        this.cutIn.delete(e.person.id);
        const v = this.views.get(e.person.id);
        if (v) {
          this.views.delete(e.person.id);
          const dir = e.side === "left" ? -1 : 1;
          setExpression(v.rig, "shock");
          this.flyers.push({
            id: e.person.id,
            rig: v.rig,
            v: new THREE.Vector3(dir * (7 + Math.random() * 2), 3.4 + Math.random(), -1.5 - Math.random()),
            spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
            t: 0,
          });
        }
        this.shake = 0.12;
        this.punch = 0.8;
        this.burst(0xff9a3c, false);
        // 플레이어가 그쪽으로 발을 뻗어 걷어차고, 맞은 자리에 '뻥!'이 터진다
        this.kickT = 0;
        this.kickSide = e.side;
        const pow = new THREE.Sprite(KICK_POW_MAT);
        pow.position.set((e.side === "left" ? -0.35 : 0.35) + this.px, 1.0, this.pz - SP * 0.75);
        pow.renderOrder = 9;
        pow.scale.setScalar(0.01);
        this.scene.add(pow);
        this.pows.push({ s: pow, t: 0 });
        break;
      }
      case "cutterCaught":
        // 끼어든 새치기 NPC를 두고 옮기려다 붙잡힘: 그 NPC가 돌아서서 옆으로 빠지는 플레이어를 붙잡는다
        this.cutIn.delete(e.by.id);
        this.caughtById = e.by.id;
        this.caughtSide = e.side;
        this.caughtHow = "side";
        this.caughtAt = this.time;
        this.caughtFromZ = this.pz;
        this.caughtFromX = this.px;
        this.caughtZ = slotZ(e.by.slot) + SP * 0.4;
        this.moveSlide = false;
        this.caughtMoveT = 0;
        this.moveT = 1;
        this.caughtT = 0;
        this.shake = 0.15;
        setExpression(this.player, "shock");
        break;
      case "rushBlast": {
        this.startMove(e.side, e.toSlot, 0.09);
        const v = this.views.get(e.person.id);
        if (v) {
          this.views.delete(e.person.id);
          const dir = e.side === "left" ? 1 : -1; // 반대쪽으로 날린다
          setExpression(v.rig, this.flyFace);
          this.flyers.push({
            id: e.person.id,
            rig: v.rig,
            // 옆으로 빠르게 튕겨 화면 밖으로 사라진다(질주하는 카메라에 따라잡혀 플레이어를 가리지 않게)
            v: new THREE.Vector3(dir * (8 + Math.random() * 2.5), 3 + Math.random() * 1.2, -3 - Math.random() * 2),
            spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
            t: 0,
          });
        }
        this.shake = 0.08;
        this.punch = 0.6;
        this.burst(0xffd23f, this.game.rushKind === "rainbow");
        this.costumeTrail(0.5, e.side === "left" ? -1 : 1);
        break;
      }
      case "skillShove": {
        // 어깨빵: 틈까지 앞사람들을 양옆으로 튕겨 내며 밀고 들어간다
        this.startMove("left", e.toSlot, 0.22);
        let i = 0;
        for (const per of e.passed) {
          const v = this.views.get(per.id);
          if (!v) continue;
          this.views.delete(per.id);
          const dir = i++ % 2 === 0 ? -1 : 1;
          setExpression(v.rig, this.flyFace);
          this.flyers.push({
            id: per.id,
            rig: v.rig,
            v: new THREE.Vector3(dir * (7 + Math.random() * 2.5), 3.4 + Math.random() * 1.2, -2 - Math.random() * 2),
            spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
            t: 0,
          });
        }
        setExpression(this.player, "happy", 0.8);
        this.startDashFx();
        this.shake = 0.14;
        this.punch = 1;
        this.squash = 1;
        this.burst(0xffd23f);
        this.costumeTrail(e.perfect || e.boss ? 1.6 : 1, 1);
        break;
      }
      case "skillBird": {
        const { obj, wings } = this.birdPool.pop() ?? makeBird();
        const x = (e.side === "left" ? -1 : 1) * 0.95;
        obj.position.set(x, 1.4, this.pz);
        this.scene.add(obj);
        this.birds.push({ obj, wings, x, z0: this.pz, z1: this.pz - TUNING.birdRange * SP - 2, t: 0 });
        this.burst(0x8fe3ff);
        this.punch = 0.6;
        break;
      }
      case "pickpocket": {
        // 털린 쪽 소매치기는 코인을 챙겨 잽싸게 달아난다(틈이 사라질 때 fleeing으로 옮겨지며 got 표시)
        // 들어간 틈은 이미 줄에서 빠졌다: 그 틈의 소매치기가 털어 간 쪽
        for (const id of [...this.thieves.keys()]) if (!this.game.gaps.some((x) => x.id === id)) this.fleeFrom(id, true);
        this.punch = Math.max(this.punch, 0.5);
        break;
      }
      case "rainbowTicket":
        this.burst(0xffffff, true);
        this.punch = Math.max(this.punch, 0.6);
        break;
      case "phoenixReady":
        this.burst(0xff8a1e);
        break;
      case "rushStart":
        this.burst(e.kind === "phoenix" ? 0xff8a1e : 0xffd23f, e.kind === "rainbow");
        this.punch = 1;
        break;
      case "caught":
        this.caughtById = e.by.id;
        this.caughtSide = e.side; // 누른 쪽으로 틈을 향해 가다가 판정자 옆에서 붙잡힌다(가운데면 판정자 발밑까지 미끄러지다 발목을 잡힌다)
        this.caughtHow = e.how;
        this.caughtFromZ = this.pz;
        this.caughtFromX = this.px;
        this.caughtZ = slotZ(e.by.slot) + SP * (e.side === "center" ? 0.62 : 0.4);
        this.moveSlide = false;
        // 우는 귀신에게 들키면 화면이 잠깐 푸르게 어두워진다
        if (e.how === "ghost") this.ghostDim = 1;
        this.caughtMoveT = 0;
        this.moveT = 1;
        this.caughtT = 0;
        this.shake = 0.15;
        setExpression(this.player, "shock");
        break;
      case "pardon": {
        // 들켰지만 애교로 넘어간다: 플레이어는 제자리에서 애교, 판정자는 웃으며 봐준다
        this.aegyoT = 0;
        this.aegyoDur = e.duration;
        setExpression(this.player, "happy", e.duration);
        const v = this.views.get(e.by.id);
        if (v) setExpression(v.rig, "happy", e.duration);
        this.burst(0xff8fc0);
        this.punch = 0.5;
        break;
      }
      case "nunchiOver":
        setExpression(this.player, "shock");
        this.caughtT = 0;
        this.shake = 0.15;
        break;
      case "phoenix":
      case "revive":
        setExpression(this.player, "normal");
        for (const v of this.views.values()) if (v.rig.state.expr !== "normal") setExpression(v.rig, "normal");
        this.caughtT = -1;
        this.aegyoT = this.aegyoDur;
        this.caughtById = -1;
        this.caughtSide = null;
        this.caughtHow = null;
        this.ghostDim = 0;
        this.exclaim.visible = false;
        if (e.type === "phoenix") {
          // 피닉스 부활: 불기둥이 솟는 동안 날개를 활짝 펴고 떠오른다. 끝나면 rushStart가 온다
          this.player.wings?.flare(e.duration);
          setExpression(this.player, "happy", e.duration + 0.5);
          this.riseAt = this.time;
          this.riseDur = e.duration;
          this.shake = 0.14;
          this.burst(0xff8a1e);
        }
        break;
      case "stageClear":
        if (e.to?.id === "escape") this.startRebirth();
        else if (e.to?.id === "mars") {
          this.boardT = 0;
          this.newsPending = true;
          setExpression(this.player, "happy", 9);
        }
        else if (e.to) this.startStroller();
        break;
      case "stageStart":
        this.enterStage(e.theme);
        break;
      case "themeChange":
        // 줄에 선 사람들과 추격 군중은 그대로 두고 배경·조명만 바꾼다.
        // 다음 테마가 GPU까지 준비됐으면 바로 바꾸고, 덜 됐으면 준비되는 프레임에 바꾼다(연출만 늦어지고 규칙은 그대로)
        if (this.warmed.has(sceneryKey(e.theme, e.time))) {
          this.applyTheme(e.theme, e.time);
          this.prewarmNext();
        } else {
          this.pendingTheme = { theme: e.theme, time: e.time };
          this.startWarm(e.theme, e.time);
        }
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

  /** 다음 테마 배경을 미리 만들어 둬서, 줄이 바뀌는 순간 끊기지 않게 한다(buildScenery는 캐시된다) */
  private prewarmNext() {
    const g = this.game;
    if (!g) return;
    this.startWarm(g.nextTheme, g.nextTimeOfDay);
  }

  private applyTheme(theme: Theme, time: TimeOfDay = "day") {
    this.theme = theme;
    this.pendingTheme = null;
    // 미리 만들어 둔 장면을 쓴다(없으면 한 번에 만든다: 첫 화면·판 시작처럼 멈춰도 되는 때)
    const sc = sceneryCached(theme, time) ?? buildScenery(theme, time);
    this.themeKey = sceneryKey(theme, time);
    this.uw = isUnderworldTheme(theme);
    this.esc = isEscapeTheme(theme);
    this.mars = isMarsTheme(theme);
    const L = sc.light;
    this.baseLight = L;
    this.bg.setHex(L.fog);
    this.fogObj.color.setHex(L.fog);
    this.fogObj.near = L.fogNear;
    this.fogObj.far = L.fogFar;
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    // 줄 위 점광원(PointLight)은 모든 픽셀 계산을 늘려 뺐다. 저녁·밤에 사람이 어둡지 않게 그만큼 반구광을 올린다
    this.hemi.intensity = L.hemi + (L.glow ?? 0) * 0.07;
    this.sun.color.setHex(L.sunColor);
    this.sun.intensity = L.sun;
    this.fill.intensity = L.fill;
    this.fill.color.setHex(L.fillColor ?? 0xe6efff);
    this.renderer.toneMappingExposure = L.exposure;
    this.bloomScene = bloomIn(theme, time);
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
    this.markReceivers(this.ground);
    for (const b of sc.blocks) this.markReceivers(b);
    // 떠다니는 꽃잎·하트·색종이: Points 하나를 계속 쓰고 텍스처·색·크기만 바꾼다
    const P = sc.particles;
    const m = this.ensureMotes();
    m.visible = !!P;
    if (P) {
      const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute;
      const col = m.geometry.getAttribute("color") as THREE.BufferAttribute;
      const c = tmpColor;
      for (let i = 0; i < pos.count; i++) {
        const side = i % 2 ? 1 : -1;
        pos.setXYZ(i, side * (1.4 + Math.random() * 1.6), Math.random() * 3.2, this.camZ + 4 - Math.random() * 20);
        c.setHex(P.colors[i % P.colors.length]);
        col.setXYZ(i, c.r, c.g, c.b);
        this.moteV[i * 2] = Math.random() * 6;
        this.moteV[i * 2 + 1] = 0.6 + Math.random() * 0.8;
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      const mat = m.material as THREE.PointsMaterial;
      mat.map = P.tex;
      mat.size = P.size;
      m.userData.fall = P.fall;
      m.userData.sway = P.sway;
    }
    // 지금 테마와 다음 테마(미리 만드는 중)만 남기고 나머지 장면은 GPU에서 해제한다
    const keep = [this.themeKey];
    if (this.warm) keep.push(this.warm.key);
    trimSceneryCache(keep);
    for (const k of this.warmed) if (!keep.includes(k)) this.warmed.delete(k);
    this.warmed.add(this.themeKey); // 화면에 올라간 장면은 다음 프레임에 업로드된다
  }

  private ensureMotes(): THREE.Points {
    if (this.motes) return this.motes;
    const N = 46;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.moteV = new Array(N * 2).fill(0);
    const m = new THREE.Points(geo, new THREE.PointsMaterial({ map: MOTE_DUMMY, size: 0.1, vertexColors: true, transparent: true, alphaTest: 0.2, depthWrite: false, fog: true }));
    m.userData = { fall: 0, sway: 0 };
    m.frustumCulled = false;
    this.scene.add(m);
    this.motes = m;
    return m;
  }

  // ───────── 다음 테마 미리 준비(만들기 → 셰이더 컴파일 → GPU 업로드) ─────────

  /** 다음 테마 배경을 프레임마다 조금씩 만들고 GPU에 올려 둔다. 줄이 바뀌는 순간에는 바꿔 끼우기만 한다 */
  private startWarm(theme: Theme, time: TimeOfDay) {
    const key = sceneryKey(theme, time);
    if (key === this.themeKey || this.warmed.has(key) || this.warm?.key === key) return;
    this.clearWarmScene();
    this.warm = { key, job: sceneryJob(theme, time), sc: null, stage: "build", tex: [], objs: [], i: 0, bloom: bloomIn(theme, time), programs: null };
  }

  private clearWarmScene() {
    for (const o of [...this.warmScene.children]) if (isWarmItem(o)) this.warmScene.remove(o);
  }

  /** 한 번이라도 쓸 준비를 마친 셰이더 */
  private readyPrograms = new WeakSet<object>();
  /**
   * 셰이더를 프레임마다 조금씩 준비한다: 만들기 → GPU가 다 만들 때까지 기다리기 → 첫 사용(변수 위치 읽기).
   * compileAsync는 한 번에 다 만들고, 재질마다 마지막 셰이더만 다 됐는지 봐서 덜 된 것을 쓰다가 멈춘다(빛 번짐용은 재질마다 하나씩 더 있다)
   */
  private *programJob(sets: { roots: THREE.Object3D[]; lights: THREE.Scene; bloom: boolean }[]): Generator<void> {
    const r = this.renderer;
    const seen = new Set<string>();
    const jobs: { o: THREE.Object3D; lights: THREE.Scene; bloom: boolean }[] = [];
    for (const { roots, lights, bloom } of sets)
      for (const root of roots)
        root.traverse((o) => {
          const m = o as THREE.SkinnedMesh & THREE.InstancedMesh;
          if (!m.material) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          const key = [mats.map((x) => x.uuid), m.isSkinnedMesh, m.isInstancedMesh, m.geometry?.getAttribute("color")?.itemSize, !!m.geometry?.getAttribute("normal"), bloom].join();
          if (seen.has(key)) return;
          seen.add(key);
          jobs.push({ o, lights, bloom });
        });
    let t0 = performance.now();
    const over = () => performance.now() - t0 > PROGRAM_BUDGET_MS;
    for (const { o, lights, bloom } of jobs) {
      // 자식까지 한꺼번에 만들지 않게 이 물체 하나만 훑게 한다
      const one = Object.create(o) as THREE.Object3D;
      one.traverse = (f) => f(o);
      one.traverseVisible = () => undefined;
      const prev = r.getRenderTarget();
      if (bloom && this.bloom) r.setRenderTarget(this.bloom.target);
      r.compile(one, this.camera, lights);
      if (bloom && this.bloom) r.setRenderTarget(prev);
      if (over()) {
        yield;
        t0 = performance.now();
      }
    }
    type Program = { program?: WebGLProgram; isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown };
    const left = () => ((r.info.programs ?? []) as unknown as Program[]).filter((p) => p.program && !this.readyPrograms.has(p));
    // 답이 오지 않는 기기에서 끝없이 기다리지 않게 5초쯤에서 그친다
    for (let i = 0; i < 300 && left().some((p) => !p.isReady()); i++) yield;
    t0 = performance.now();
    for (const p of left()) {
      if (!p.program) continue;
      p.getUniforms();
      p.getAttributes();
      this.readyPrograms.add(p);
      if (over()) {
        yield;
        t0 = performance.now();
      }
    }
  }

  /** 나중에 나타나는 소품을 미리 준비하는 일(세계마다 한 번) */
  private propJob: Generator<void> | null = null;
  private propFor = "";
  /** 셰이더를 만들어 둔 소품 세계. 그 재질을 들고 있어 three가 셰이더를 지우지 않는다 */
  private propSeen = new Set<string>();
  private propKeep: THREE.Material[] = [];
  /** 미리 만들어 둔 염라대왕(줄 끝에 나타날 때 꺼내 쓴다) */
  private yeomraReady: ReturnType<typeof buildYeomra> | null = null;

  /**
   * 세계에 들어선 직후(검은 화면) 그 세계에서 나중에 나타날 소품과 다음 세계의 소품을 준비한다.
   * 처음 나타나는 순간에 만들면 모양·그림·셰이더를 한꺼번에 준비하느라 0.1초쯤 멈칫한다(저승 끝 염라대왕은 판 도중에 나타난다)
   */
  private *prepareProps(stage: string): Generator<void> {
    if (stage !== "underworld") {
      this.yeomraReady?.dispose();
      this.yeomraReady = null;
    }
    const kit: THREE.Object3D[] = [];
    const boards = new Set<THREE.Object3D>();
    if (stage === "underworld" && !this.yeomra) {
      this.yeomraReady ??= buildYeomra();
      yield;
    }
    if (!this.propSeen.has(stage)) {
      const board = (root: THREE.Object3D) => (boards.add(root), root);
      const makers =
        stage === "underworld"
          ? [() => buildMeteor(1).root, () => board(buildNewsTV().root), buildHorizon]
          : stage === "escape"
            ? [() => board(buildCapacityBoard().root), buildMarsHorizon]
            : [];
      for (const make of makers) {
        kit.push(make());
        yield;
      }
    }
    const king = this.yeomraReady?.root;
    const roots = king ? [king, ...kit] : kit;
    if (!roots.length) return;
    const sets = [{ roots, lights: this.scene, bloom: false }];
    // 저승은 빛 번짐을 쓰지 않으므로 그 셰이더도 만들지 않는다
    if (stage !== "underworld" && this.bloomOn && this.bloom) sets.push({ roots, lights: this.scene, bloom: true });
    yield* this.programJob(sets);
    // 견본은 재질만 남긴다. 전광판 견본의 큰 그림은 놓아준다(셰이더는 그림이 있는지만 따진다)
    for (const root of kit)
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
        if (!m) return;
        if (m.map && boards.has(root)) m.map = MOTE_DUMMY;
        this.propKeep.push(m);
      });
    this.propSeen.add(stage);
    if (!king) return;
    // 염라대왕 그림과 모양을 GPU에 올린다. 다음 배경을 올리는 중이면 끝나기를 기다린다(같은 임시 장면을 쓴다)
    const tex = new Set<THREE.Texture>();
    king.traverse((o) => {
      const map = ((o as THREE.Mesh).material as { map?: THREE.Texture | null } | undefined)?.map;
      if (map) tex.add(map);
    });
    for (const t of tex) {
      this.renderer.initTexture(t);
      yield;
    }
    while (this.warm?.stage === "upload") yield;
    if (this.yeomraReady?.root !== king) return;
    const culled: THREE.Object3D[] = [];
    king.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    king.position.set(0, 0, this.camZ - 3);
    this.warmScene.add(king);
    this.pixelRender(this.warmScene);
    this.warmScene.remove(king);
    for (const o of culled) o.frustumCulled = true;
  }

  /** update에서 부른다: 장면 만들기를 시간 예산 안에서 진행 */
  private stepWarm() {
    if (this.fxJob) {
      if (this.fxJob.next().done) this.fxJob = null;
      return;
    }
    const stage = this.game?.stage.id ?? "";
    if (stage !== this.propFor) {
      this.propFor = stage;
      this.propJob = this.prepareProps(stage);
    }
    if (this.propJob) {
      if (this.propJob.next().done) this.propJob = null;
      return;
    }
    const w = this.warm;
    if (!w) return;
    if (w.stage === "compiling") {
      if (w.programs!.next().done) {
        w.programs = null;
        w.stage = "upload";
      }
      return;
    }
    if (w.stage === "build") {
      const t0 = performance.now();
      while (performance.now() - t0 < WARM_BUDGET_MS) {
        const r = w.job!.next();
        if (r.done) {
          w.sc = r.value;
          w.job = null;
          w.stage = "compile";
          break;
        }
      }
      return;
    }
    if (w.stage === "compile") {
      const sc = w.sc!;
      if (sc.ground.parent) {
        // 이미 화면에 올라간 장면이면 할 일이 없다
        this.finishWarm(w);
        return;
      }
      const tex = new Set<THREE.Texture>();
      const objs: THREE.Object3D[] = [...sc.blocks, sc.ground];
      for (const o of objs) {
        this.warmScene.add(o);
        o.traverse((x) => {
          const mm = (x as THREE.Mesh).material;
          if (!mm) return;
          for (const mat of Array.isArray(mm) ? mm : [mm]) {
            const map = (mat as THREE.MeshBasicMaterial).map;
            if (map) tex.add(map);
          }
        });
      }
      w.tex = [...tex];
      w.objs = objs;
      w.stage = "compiling";
      const sets = [{ roots: objs, lights: this.warmScene, bloom: false }];
      // 빛 번짐 장면은 렌더 타깃에 그려 셰이더가 따로 하나씩 더 생긴다(톤 매핑·색 공간이 달라서).
      // 다음 장면이 그렇다면 새 배경과 지금 줄 선 사람·효과까지 그 셰이더도 미리 만든다
      if (w.bloom && this.bloomOn && this.bloom) {
        sets.push({ roots: objs, lights: this.warmScene, bloom: true }, { roots: this.fxKit ? [this.scene, this.fxKit] : [this.scene], lights: this.scene, bloom: true });
      }
      w.programs = this.programJob(sets);
    }
  }

  /** render 직전에 부른다: 텍스처 1장 또는 블록 2개씩 GPU에 올린다(1×1 픽셀만 그려 비용이 거의 없다) */
  private uploadWarm() {
    const w = this.warm;
    if (!w || w.stage !== "upload") return;
    const r = this.renderer;
    if (w.tex.length) {
      r.initTexture(w.tex.pop()!);
      return;
    }
    if (w.i >= w.objs.length) {
      this.finishWarm(w);
      return;
    }
    const chunk = w.objs.slice(w.i, w.i + 2);
    w.i += 2;
    for (const o of this.warmScene.children) if (isWarmItem(o)) o.visible = chunk.includes(o);
    for (const o of chunk) o.position.set(0, 0, this.camZ - 3);
    this.pixelRender(this.warmScene);
    for (const o of chunk) o.visible = true;
  }

  /**
   * 1×1 픽셀만 그려 지오메트리·텍스처를 GPU에 올린다. 그림자 지도는 1×1로 줄지 않고 통째로 다시 그려지므로
   * 이때는 갱신을 건너뛴다(셰이더는 그림자 켠 상태 그대로 만들어진다)
   */
  private pixelRender(scene: THREE.Scene) {
    const r = this.renderer;
    const au = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setScissorTest(true);
    r.setScissor(0, 0, 1, 1);
    r.render(scene, this.camera);
    r.setScissorTest(false);
    r.shadowMap.autoUpdate = au;
  }

  private finishWarm(w: NonNullable<World["warm"]>) {
    for (const o of w.objs) {
      if (o.parent === this.warmScene) this.warmScene.remove(o);
      o.visible = true;
    }
    this.warmed.add(w.key);
    w.stage = "ready";
    this.warm = null;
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

  // ───────── 인물 뷰 ─────────

  private obtain(per: Person): CharacterRig {
    // 지오메트리·재질은 공유하므로 인물 하나는 가벼운 Object3D 묶음이다.
    // 화면 밖(뒤로 지나간) 인물은 release로 장면에서 빼서 개수를 일정하게 유지한다.
    // 모양은 미리 만든 묶음에서 고른다. 바로 앞뒤 사람과 같은 모양은 피한다
    const avoid: string[] = [];
    for (const d of [-1, 1]) {
      const near = this.game.persons.get(per.slot + d);
      const nv = near && this.views.get(near.id);
      if (nv) avoid.push(nv.rig.kit);
    }
    const cutter = !!per.cutter;
    const rig = buildCharacter(per.look, cutter ? [CUTTER_TOPS[per.id % CUTTER_TOPS.length]] : this.theme.topColors, undefined, {
      soul: this.uw,
      dokkaebi: this.uw && per.dokkaebi,
      agent: this.esc && per.dokkaebi,
      trooper: this.mars && per.dokkaebi,
      guest: per.guest,
      angry: cutter,
      avoid,
    });
    if (cutter) this.dressCutter(rig, per.cutter === "left" ? -1 : 1);
    this.scene.add(rig.root);
    return rig;
  }
  /** 새치기 진상 꾸미기: 머리 위 '새치기!' 표지, 발밑 빨간 고리, 늘 화난 얼굴과 허리에 손 올린 거만한 자세 */
  private dressCutter(rig: CharacterRig, side: number) {
    const tag = new THREE.Sprite(CUTTER_TAG_MAT);
    tag.scale.set(0.8, 0.5, 1);
    // 머리 위에 두면 바로 앞사람(다음 틈의 판정자) 얼굴을 가린다: 들어온 쪽 어깨 옆에 낮게 띄운다
    // 진상도 다른 사람처럼 앞(우주선 쪽)을 보고 서 있다: 뒷모습 + 벌린 팔로 막는다
    tag.position.set(side * 0.85, 1.15, 0.3);
    tag.renderOrder = 8;
    tag.name = "cutterTag";
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const ring = new THREE.Mesh(CUTTER_RING_GEO, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.name = "cutterRing";
    rig.root.add(tag, ring);
    rig.root.userData.cutter = { tag, ring, ringMat };
    setExpression(rig, "angry", 9999);
  }

  /** 장면에서 빼고 인물별로 구운 지오메트리를 해제한다 */
  private release(rig: CharacterRig) {
    (rig.root.userData.cutter as { ringMat: THREE.Material } | undefined)?.ringMat.dispose();
    this.scene.remove(rig.root);
    disposeRig(rig);
  }
  /** 제친 사람을 views에서 떼어 STAGGER_SEC초 동안 놀란 반응을 보인 뒤 뺀다. 플레이어 뒤쪽이라 앞사람을 가리지 않는다 */
  private stagger(id: number, dir: number, huh: boolean, last = false) {
    const v = this.views.get(id);
    if (!v) return;
    this.views.delete(id);
    // 코스프레를 본 사람은 의상마다 다르게 반응한다: 잠옷 하품, 산타 환호, 외계인 사진 찍기
    const react = this.playerCostume;
    const dur = react ? REACT_SEC : STAGGER_SEC;
    setExpression(v.rig, react === "pajama" ? "yawn" : react === "santa" ? "happy" : "shock", dur);
    if (react) v.rig.phone.visible = false; // 보던 폰은 내린다
    if (react === "alien" && !v.rig.soul) {
      v.rig.phone.visible = true;
      for (const o of v.rig.phone.children) o.visible = false; // 번짐 그림은 빼서 그리기 호출을 늘리지 않는다
    }
    setLod(v.rig, 1); // 스쳐 지나가는 0.45초라 중간 모델이면 된다
    let sp: THREE.Sprite | null = null;
    if (huh) {
      sp = new THREE.Sprite(HUH_MAT);
      sp.position.set(0, 2.05, 0);
      sp.scale.set(0.01, 0.01, 1);
      sp.renderOrder = 9;
      v.rig.root.add(sp);
    }
    this.staggers.push({ id, rig: v.rig, t: 0, dur, dir, x0: v.rig.root.position.x, z0: v.rig.root.position.z, z1: last ? this.moveTo + REACT_DZ : v.rig.root.position.z - 0.4, huh: sp, react, flashed: false });
  }
  /** 날아가는 사람의 표정(코스프레 중에는 의상에 맞춰) */
  private get flyFace(): "yawn" | "happy" | "shock" {
    return this.playerCostume === "pajama" ? "yawn" : this.playerCostume === "santa" ? "happy" : "shock";
  }
  /** 코스프레 반응 몸짓. k: 0~1 */
  private poseReact(s: World["staggers"][number], k: number) {
    const { rig, dir } = s;
    const out = 1 - Math.pow(1 - Math.min(1, k / 0.35), 3);
    // 마지막으로 제친 사람은 플레이어 옆까지 따라 나온다: 제자리에 두면 카메라가 지나가 몸짓이 화면 밖으로 나간다
    rig.root.position.x = s.x0 + dir * 0.92 * out;
    rig.root.position.z = s.z0 + (s.z1 - s.z0) * out;
    const on = Math.min(1, k / 0.2) * Math.min(1, (1 - k) / 0.15);
    const hp = rig.headPivot.rotation;
    if (s.react === "pajama") {
      // 하품이 옮았다: 고개를 젖혀 입을 벌리고 한 팔로 기지개, 한 손은 입으로
      hp.set(1.05 * on, dir * 0.5 * on, 0);
      rig.body.rotation.x = 0.16 * on;
      rig.body.rotation.z = -dir * 0.1 * on;
      const up = 2.75 + Math.sin(this.time * 7) * 0.08;
      rig.armL.rotation.set(0, 0, dir > 0 ? -2.55 * on : -up * on);
      rig.armR.rotation.set(0, 0, dir > 0 ? up * on : 2.55 * on);
      (dir > 0 ? rig.armL : rig.armR).rotation.x = 0.75 * on;
      rig.body.scale.set(1 - 0.05 * on, 1 + 0.09 * on, 1 - 0.05 * on);
    } else if (s.react === "alien") {
      // 외계인이다! 몸을 플레이어 쪽으로 틀고 폰을 높이 들어 찰칵
      rig.root.rotation.y = dir * 0.55 * on;
      hp.set(0.15 * on, dir * 0.2 * on, 0);
      rig.armR.rotation.set(2.35 * on, 0, 0.35);
      rig.armL.rotation.set(0, 0, -0.16 - 2.1 * on);
      rig.body.rotation.x = -0.12 * on;
      if (!s.flashed && k > 0.35) {
        s.flashed = true;
        if (!rig.soul) this.costumeFx.flash(rig.root.position.x + 0.2, 1.45, rig.root.position.z - 0.3);
      }
    } else {
      // 산타다! / 만난 손님: 플레이어(손님은 카메라)를 보며 폴짝폴짝 두 손을 흔든다
      const met = s.react === "met";
      rig.root.rotation.y = met ? Math.PI * 0.85 * Math.min(1, k / 0.25) * dir : 0;
      hp.set(0.35 * on, met ? 0 : dir * 0.9 * on, Math.sin(this.time * 12) * 0.08);
      rig.body.rotation.set(0, 0, Math.sin(this.time * 14) * 0.08);
      rig.body.position.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.2;
      const w = Math.sin(this.time * 24) * 0.3;
      rig.armL.rotation.set(0, 0, -2.45 * on - w);
      rig.armR.rotation.set(0, 0, 2.45 * on - w);
    }
  }
  private updateStaggers(dt: number) {
    for (let i = this.staggers.length - 1; i >= 0; i--) {
      const s = this.staggers[i];
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      if (s.react) {
        this.poseReact(s, k);
        tickRig(s.rig, dt);
        if (s.huh) {
          const a = Math.min(1, k / 0.15);
          s.huh.scale.set(0.62 * a, 0.39 * a, 1);
          s.huh.visible = k < 0.6;
        }
        if (k >= 1) {
          s.huh?.removeFromParent();
          this.release(s.rig);
          this.staggers.splice(i, 1);
        }
        continue;
      }
      // 휙 밀렸다가 비틀거리며 멈춘다: 옆으로 0.5 밀리고, 옆·뒤로 젖혔다 돌아오며 두 팔을 번쩍 든다
      const push = 1 - Math.pow(1 - Math.min(1, k / 0.6), 3);
      s.rig.root.position.x = s.x0 + s.dir * 0.5 * push;
      s.rig.body.rotation.z = -s.dir * 0.35 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
      s.rig.body.rotation.x = -0.25 * Math.sin(Math.min(1, k * 1.2) * Math.PI);
      s.rig.armL.rotation.z = -2.2 * Math.sin(k * Math.PI);
      s.rig.armR.rotation.z = 2.2 * Math.sin(k * Math.PI);
      if (s.huh) {
        const a = Math.min(1, k / 0.25);
        s.huh.scale.set(0.62 * a, 0.39 * a, 1);
      }
      tickRig(s.rig, dt);
      if (k >= 1) {
        s.huh?.removeFromParent();
        this.release(s.rig);
        this.staggers.splice(i, 1);
      }
    }
  }
  private clearStaggers() {
    for (const s of this.staggers) {
      s.huh?.removeFromParent();
      this.release(s.rig);
    }
    this.staggers.length = 0;
  }
  private dropView(id: number) {
    const v = this.views.get(id);
    if (v) {
      this.release(v.rig);
      this.views.delete(id);
    }
  }

  // ───────── 매 프레임 ─────────

  /**
   * 화질 단계. 0 해상도 1.5배 → 1 1.25배 → 2 1배 → 3 빛 번짐 쉬기 → 4 그림자 쉬기 → 5 0.8배.
   * 느리면 1~2초 안에 내려가고, 기기에 저장해 다음 실행은 그 단계에서 시작한다. 판 도중에는 다시 올리지 않는다(오르내리며 끊기지 않게).
   */
  private quality = 0;
  private dpr = 1;
  private ratio = 1;
  private frameTimes = new Float32Array(QUALITY_WINDOW);
  private frameN = -QUALITY_SKIP;
  /** 절전: 해상도를 1배까지만 쓴다(그리는 횟수는 main이 줄인다) */
  private saver = false;
  private ratioFor(q: number) {
    return Math.min(this.dpr, QUALITY_RATIO[q], this.saver ? 1 : Infinity);
  }
  adaptQuality(frameMs: number) {
    if (frameMs > 100 || this.qualityDone) return; // 탭 전환·멈춤은 셈에서 뺀다
    if (this.frameN < 0) {
      this.frameN++;
      return;
    }
    this.frameTimes[this.frameN++] = frameMs;
    if (this.frameN < QUALITY_WINDOW) return;
    this.frameN = 0;
    // 가끔 튄 프레임(테마 교체 등)은 화질로 풀 일이 아니므로 가장 느린 몇 개를 빼고 평균을 낸다
    this.frameTimes.sort();
    const keep = QUALITY_WINDOW - QUALITY_DROP;
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += this.frameTimes[i];
    const avg = sum / keep;
    const last = QUALITY_RATIO.length - 1;
    if (this.quality >= last) {
      // 끝까지 낮췄는데 처음과 속도가 같으면 화질 탓이 아니다(저전력 모드의 30장 제한 등): 그림자·빛 번짐은 되살린다
      this.qualityDone = true;
      if (this.slowFrom && avg > this.slowFrom * 0.92) {
        this.setQuality(2);
        saveQuality(2);
      }
      return;
    }
    if (avg <= 19) return;
    this.slowFrom ||= avg;
    let q = this.quality + (avg > 27 && this.quality < 2 ? 2 : 1);
    // 해도 달라지지 않는 단계는 건너뛴다(배율이 낮은 화면의 해상도, 낮 장면의 빛 번짐, 꺼 둔 그림자)
    while (q < last && !this.qualityHelps(q)) q++;
    this.setQuality(Math.min(q, last));
    saveQuality(this.quality);
  }
  /** 처음 느리다고 잰 프레임 시간(ms) */
  private slowFrom = 0;
  /** 이번 실행에서는 더 조절하지 않는다 */
  private qualityDone = false;
  private qualityHelps(q: number): boolean {
    if (q === 3) return this.bloomOn && this.bloomScene;
    if (q === 4) return this.renderer.shadowMap.enabled;
    return this.ratioFor(q) < this.ratio;
  }
  private setQuality(q: number) {
    this.quality = q;
    this.frameN = -QUALITY_SKIP; // 바꾼 직후 프레임은 재지 않는다
    this.bloomRest = q >= 3;
    if (this.shadowRest !== q >= 4) this.restShadow(q >= 4);
    const ratio = this.ratioFor(q);
    if (ratio === this.ratio) return;
    this.ratio = ratio;
    this.renderer.setPixelRatio(ratio); // 캔버스 크기도 함께 바뀐다
    this.syncBloom();
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.syncBloom();
    this.camera.aspect = w / h;
    // 세로 화면 기준. 가로가 넓으면 시야각을 줄인다.
    this.camera.fov = w / h > 0.75 ? this.cam.fov * 0.82 : this.cam.fov;
    this.camera.updateProjectionMatrix();
  }

  /** 목표 깃발(최고 기록·다음 칭호): 그 사람을 제치면 목표 인원에 닿는 줄 사람 머리 위에 꽂는다 */
  private goalFlags: { kind: "best" | "title"; count: number; sprite: THREE.Sprite }[] = [];

  setGoals(goals: { count: number; label: string; kind: "best" | "title" }[]) {
    for (const f of this.goalFlags) {
      this.scene.remove(f.sprite);
      f.sprite.material.map?.dispose();
      f.sprite.material.dispose();
    }
    this.goalFlags = goals.map((g) => {
      const best = g.kind === "best";
      const tex = canvasTex(256, 160, (x) => {
        // 깃대
        x.fillStyle = "#3d2b1f";
        x.fillRect(30, 10, 8, 146);
        // 깃발 천(최고 기록 = 빨강, 칭호 = 보라)
        x.fillStyle = best ? "#f04452" : "#7a5cff";
        x.strokeStyle = "rgba(25,31,40,0.9)";
        x.lineWidth = 6;
        x.beginPath();
        x.moveTo(38, 14);
        x.lineTo(246, 14);
        x.lineTo(222, 54);
        x.lineTo(246, 94);
        x.lineTo(38, 94);
        x.closePath();
        x.fill();
        x.stroke();
        x.fillStyle = "#fff";
        x.textAlign = "center";
        x.textBaseline = "middle";
        let size = 40;
        x.font = `bold ${size}px sans-serif`;
        while (x.measureText(g.label).width > 170 && size > 24) x.font = `bold ${(size -= 2)}px sans-serif`;
        x.fillText(g.label, 132, 56);
      });
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sprite.scale.set(0.8, 0.5, 1);
      sprite.center.set(0.13, 0); // 깃대 아래 끝이 기준점
      sprite.renderOrder = 39;
      sprite.visible = false;
      this.scene.add(sprite);
      return { kind: g.kind, count: g.count, sprite };
    });
  }

  /** 넘어선 목표 깃발을 치운다 */
  clearGoal(kind: "best" | "title") {
    const f = this.goalFlags.find((x) => x.kind === kind);
    if (f) f.count = -1;
  }

  private syncGoals() {
    if (!this.goalFlags.length) return;
    const g = this.game;
    const show = this.sc < 0.05 && (g.phase === "playing" || g.phase === "rush" || g.phase === "ready");
    // 플레이어 앞사람을 가까운 순서로 세며, 제쳤을 때 누적 인원이 목표에 닿는 사람을 찾는다
    const ahead: Person[] = [];
    if (show) for (const per of g.persons.values()) if (per.slot > g.playerSlot && per.slot - g.playerSlot <= FAR_SLOTS) ahead.push(per);
    ahead.sort((a, b) => a.slot - b.slot);
    for (const f of this.goalFlags) {
      const i = f.count - g.count - 1;
      const per = show && f.count > g.count ? ahead[i] : undefined;
      const v = per && this.views.get(per.id);
      if (!v || !v.rig.root.visible) {
        f.sprite.visible = false;
        continue;
      }
      f.sprite.visible = true;
      // 판정자 머리 옆 눈 아이콘과 겹치지 않게 머리 위로 높이 띄우고, 살짝 펄럭인다
      f.sprite.position.set(v.rig.root.position.x, 2.05 + Math.sin(this.time * 3 + f.count) * 0.03, v.z);
    }
  }

  /** moveDt: 플레이어 이동에 쓰는 시간. 화면 멈춤·슬로 중에도 터치한 이동은 바로 보이게 실제 시간을 넘긴다 */
  update(dt: number, moveDt = dt) {
    const g = this.game;
    this.time += dt;
    this.stepWarm();
    this.stepKits();
    if (this.trip) {
      this.trip.update(dt);
      return;
    }
    if (this.pendingTheme && this.warmed.has(sceneryKey(this.pendingTheme.theme, this.pendingTheme.time))) {
      this.applyTheme(this.pendingTheme.theme, this.pendingTheme.time);
      this.prewarmNext();
    }
    // 1000명이 가까워지면 다음 세계 첫 배경을 미리 만들어 둔다(전환 검은 화면에 끊기지 않게)
    if (!this.warm && g.phase !== "over" && g.stageCount >= TUNING.stageLength - 100) {
      const nt = g.nextStageTheme;
      if (nt) this.startWarm(nt, g.timeOfDay);
    }
    this.updateGhostDim(dt);

    // 플레이어 이동: 터치한 쪽으로 반 발짝 비켰다가 틈으로 들어온다(약 0.15초)
    if (this.caughtSide && this.caughtMoveT <= 1) {
      // 들킴: 옆으로 비켜 틈 쪽으로 달려가다가 판정자 옆에서 멈춘다(슬로모션 중이라 천천히 보인다)
      this.caughtMoveT = Math.min(1.01, this.caughtMoveT + dt / 0.28);
      const t = Math.min(1, this.caughtMoveT);
      const ez = 1 - (1 - t) * (1 - t);
      const ex = Math.min(1, t * 2.2);
      const sideX = this.caughtSide === "left" ? -0.62 : this.caughtSide === "right" ? 0.62 : 0;
      this.pz = this.caughtFromZ + (this.caughtZ - this.caughtFromZ) * ez;
      this.px = this.caughtFromX + (sideX - this.caughtFromX) * (1 - (1 - ex) * (1 - ex));
    } else if (this.caughtSide) {
      // 붙잡힌 자세 유지
      this.pz = this.caughtZ;
    } else if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + moveDt / this.moveDur);
      const t = this.moveT;
      // 출발이 빠른 곡선: 터치한 다음 프레임부터 눈에 띄게 움직인다(첫 프레임 약 30%)
      const e = 1 - (1 - t) * (1 - t) * (1 - t);
      this.pz = this.moveFrom + (this.moveTo - this.moveFrom) * e;
      // 가운데 슬라이딩은 옆으로 비키지 않고 판정자 다리 사이로 곧장 미끄러져 들어간다
      this.px = this.moveSlide ? Math.sin(Math.PI * t * 2) * 0.03 : (this.moveSide === "left" ? -1 : 1) * 0.62 * Math.sin(Math.PI * t);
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
    if (this.uw) floatRig(this.player, SOUL_FLOAT * (this.moveSlide && this.moveT < 1 ? 0.35 : 1) + Math.sin(this.time * 2.1) * 0.04);
    // 끼어들 때 몸을 납작하게 눌렀다 튕기는 스쿼시
    this.squash = Math.max(0, this.squash - dt * 6);
    const sq = Math.sin(this.squash * Math.PI) * 0.18;
    this.player.body.scale.set(1 + sq, 1 - sq, 1 + sq);
    // 비켜 나가는 쪽으로 몸을 기울인다
    if (this.caughtSide) {
      // 붙잡혀 몸이 뒤로 젖혀진다
      const k = Math.min(1, this.caughtMoveT);
      if (this.caughtSide === "center") {
        // 발목을 잡혀 앞으로 꼬꾸라진다
        this.player.body.rotation.z = 0;
        this.player.body.rotation.x = 0.55 * (1 - k) - 0.75 * k;
      } else {
        this.player.body.rotation.z = (this.caughtSide === "left" ? 1 : -1) * 0.3 * (1 - k);
        this.player.body.rotation.x = 0.35 * k;
      }
    } else if (this.moveSlide && this.moveT < 1) {
      // 슬라이딩: 몸을 뒤로 눕혀 미끄러진다
      const s = Math.sin(Math.PI * this.moveT);
      this.player.body.rotation.z = 0;
      this.player.body.rotation.x = 0.85 * Math.sqrt(s);
    } else {
      this.player.body.rotation.z = this.moveT < 1 ? (this.moveSide === "left" ? 1 : -1) * 0.25 * Math.sin(Math.PI * this.moveT) : 0;
      this.player.body.rotation.x = 0;
    }
    if (this.shoving && this.moveT >= 1) this.shoving = false;
    this.player.body.rotation.y = 0;
    if (this.shoving) {
      const s = Math.sin(Math.PI * this.moveT);
      this.player.body.rotation.x = -0.4 * Math.min(1, this.moveT * 4);
      this.player.body.rotation.y = 0.55;
      this.player.body.rotation.z = 0.12 * s;
    }
    const walking = (this.caughtSide ? this.caughtMoveT < 1 : this.moveT < 1) || (!this.caughtSide && Math.abs(slotZ(g.playerSlot) - this.pz) > 0.02);
    this.animateWalk(this.player, walking, 1.6);
    this.player.wings?.setFast(g.phase === "rush");
    tickRig(this.player, dt);
    if (this.shoving) {
      // 어깨빵: 앞쪽 팔은 몸에 붙여 어깨를 세우고, 뒤쪽 팔은 뒤로 젖힌다
      this.player.armL.rotation.set(-0.5, 0, -0.35);
      this.player.armR.rotation.set(0.9, 0, 0.5);
    } else if (this.caughtSide) {
      // 붙잡혀 버둥거린다: 두 팔을 위로
      this.player.armL.rotation.set(0, 0, -2.4 - Math.sin(this.time * 22) * 0.3);
      this.player.armR.rotation.set(0, 0, 2.4 + Math.sin(this.time * 22 + 1) * 0.3);
    } else if (this.moveSlide && this.moveT < 1) {
      // 슬라이딩: 두 팔을 뒤로 뻗어 바닥을 짚고, 발밑에서 저승 안개가 피어오른다
      this.player.armL.rotation.set(-1.15, 0, -0.55);
      this.player.armR.rotation.set(-1.15, 0, 0.55);
      this.player.body.position.y = -0.06 * Math.sin(Math.PI * this.moveT);
      this.slidePuffT -= dt;
      if (this.slidePuffT <= 0) {
        this.slidePuffT = 0.018;
        this.spawnPuff(this.px + (Math.random() - 0.5) * 0.4, 0.12, this.pz + 0.2, (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.6, 1.2 + Math.random(), 0xbfd4ff);
      }
    } else if (!walking) {
      this.player.armL.rotation.set(0, 0, -ARM_REST);
      this.player.armR.rotation.set(0, 0, ARM_REST);
      this.player.body.position.y = Math.sin(this.time * 2.4) * 0.006;
    }
    if (g.phase === "rise") {
      // 두 팔을 벌리고 천천히 떠올랐다가 질주 직전에 내려온다
      const k = Math.min(1, (this.time - this.riseAt) / Math.max(0.01, this.riseDur));
      const up = Math.sin(Math.PI * k) ** 0.7;
      this.player.body.position.y = up * 0.42;
      this.player.armL.rotation.set(0, 0, -ARM_REST - up * 1.35);
      this.player.armR.rotation.set(0, 0, ARM_REST + up * 1.35);
    }
    if (g.phase === "rush") {
      this.player.body.position.y = Math.abs(Math.sin(this.time * 18)) * 0.08;
      this.glow.visible = true;
      const gm = this.glow.material as THREE.MeshBasicMaterial;
      gm.opacity = 0.25 + Math.sin(this.time * 20) * 0.1;
      // 무지개 질주: 몸을 감싼 빛이 무지개색으로 바뀌어 간다
      if (g.rushKind === "rainbow") gm.color.setHSL((this.time * 1.5) % 1, 1, 0.6);
      else gm.color.setHex(g.rushKind === "phoenix" ? 0xff9a2a : 0xffd23f);
      this.glow.position.set(this.px, 0.6, this.pz);
    } else {
      this.glow.visible = false;
    }
    if (this.aegyoT < this.aegyoDur) {
      // 애교: 카메라 쪽으로 휙 돌아서서 두 손을 볼에 대고, 몸을 좌우로 흔들며 콩콩 뛴다
      this.aegyoT += dt;
      const t = this.aegyoT;
      this.aegyoTurn = Math.max(0, Math.min(1, t / 0.12, (this.aegyoDur - t) / 0.12));
      const wig = Math.sin(t * 11);
      this.player.armL.rotation.set(AEGYO_ARM_X, 0, -AEGYO_ARM_Z + wig * 0.08);
      this.player.armR.rotation.set(AEGYO_ARM_X, 0, AEGYO_ARM_Z + wig * 0.08);
      this.player.body.rotation.z = wig * 0.17;
      this.player.body.position.y = Math.abs(Math.sin(t * 11)) * 0.05;
    }
    if (this.aegyoT >= this.aegyoDur) this.aegyoTurn = 0;
    if (this.caughtT >= 0) {
      this.caughtT += dt;
      this.player.body.rotation.z = Math.sin(this.caughtT * 30) * 0.08 * Math.max(0, 1 - this.caughtT);
    }

    this.updateStroller(dt);
    this.updateStory(dt);
    this.updateKick(dt);
    this.updateStaggers(dt);
    if (this.soulFall < 1) {
      // 새 세계: 영혼이 된 플레이어가 위에서 빙글빙글 천천히 내려와 줄 끝에 선다
      this.soulFall = Math.min(1, this.soulFall + dt / 1.0);
      const k = this.soulFall;
      const e = 1 - (1 - k) * (1 - k) * (1 - k);
      pr.position.y += (1 - e) * 3;
      this.player.body.rotation.y = (1 - e) * Math.PI * 3;
      this.player.armL.rotation.set(0, 0, -0.9 - Math.sin(this.time * 6) * 0.2 * (1 - e));
      this.player.armR.rotation.set(0, 0, 0.9 + Math.sin(this.time * 6) * 0.2 * (1 - e));
      if (k >= 1) this.burst(0xbfe6ff);
    }

    // 카메라: 줄 뒤쪽 위에서 앞을 내려다본다. 플레이어가 화면 높이 약 75% 지점에 오도록.
    this.camZ += (this.pz - this.camZ) * Math.min(1, dt * 12);
    // 지구 탈출 첫 장면: 줄 끝 우주선에서 출발해 줄을 따라 시작 자리로 흘러 내려온다(1이면 우주선 앞, 0이면 제자리)
    const flyF = this.updateFly(dt);
    if (flyF > 0) this.camZ = this.pz + (this.fly!.startZ - this.pz) * flyF;
    // 유모차 연출: 옆길이 보이게 카메라를 살짝 뒤로 당긴다
    this.stxPull += ((this.stroller && this.stroller.t < 2 ? 1 : 0) - this.stxPull) * Math.min(1, dt * 3);
    // 환생·속보 장면: 카메라를 뒤로 빼고 위를 올려다봐 큰 모습이 화면에 들어오게 한다.
    // 염라대왕이 보여도 줄을 다 새치기하기 전에는 구도를 바꾸지 않는다(플레이 중에 화면이 멀어지면 헷갈린다)
    const yTarget = this.rebirthT >= 0 ? 1 : this.newsWatch ? 0.95 : 0;
    this.yPull += (yTarget - this.yPull) * Math.min(1, dt * 2.5);
    const camY = this.cam.y + this.stxPull * 1.1 + this.yPull * 0.6 + flyF * FLY_CAM_UP;
    const lookAhead = this.cam.ahead;
    const lookY = this.cam.lookY + this.yPull * 2.6 + flyF * FLY_LOOK_UP;
    // 첫 장면 동안에는 멀리(우주선 쪽) 바라보고, 안개도 걷어 길게 선 줄이 보이게 한다
    const lookFar = flyF * FLY_LOOK_FAR;
    if (flyF > 0 && this.baseLight) {
      this.fogObj.near = this.baseLight.fogNear + flyF * 14;
      this.fogObj.far = this.baseLight.fogFar + flyF * 34;
      this.flyFog = true;
    } else if (this.flyFog && this.baseLight) {
      this.fogObj.near = this.baseLight.fogNear;
      this.fogObj.far = this.baseLight.fogFar;
      this.flyFog = false;
    }
    this.shake *= Math.pow(0.001, dt);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    this.punch = Math.max(0, this.punch - dt * 5);
    // 질주 중에는 시야가 넓어져 앞으로 쏟아지는 느낌을 준다
    this.rushFov += ((g.phase === "rush" ? 1 : 0) - this.rushFov) * Math.min(1, dt * 6);
    const baseFov = this.camera.aspect > 0.75 ? this.cam.fov * 0.82 : this.cam.fov;
    this.sc += ((this.showcaseKind ? 1 : 0) - this.sc) * Math.min(1, dt * 5);
    const k = this.sc * this.sc * (3 - 2 * this.sc);
    const fov = (baseFov - this.punch * 2.2 + this.rushFov * 9 - (this.caughtT >= 0 ? Math.min(1, this.caughtT * 3) * 6 : 0)) * (1 - k) + SHOW_FOV * k;
    // 첫 장면: 줄 뒤 멀리서 우주선까지 보므로 그리는 거리를 잠시 늘린다
    // 멀어지는 동안 우주선이 툭 잘려 사라지지 않게 첫 장면 내내 넉넉히 그린다(우주선은 안개를 받지 않는다)
    const far = this.fly ? 170 : 80;
    if (Math.abs(this.camera.fov - fov) > 0.01 || this.camera.far !== far) {
      this.camera.far = far;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    // 쇼케이스: 플레이어 앞에서, 패널 위 빈 곳에 플레이어가 서 있도록 계산한 거리·각도로 본다
    const sh = this.show;
    const showLook = sh.y - sh.d * Math.tan(sh.pitch);
    const cx = SHOW_PLAYER_X * k * k * (3 - 2 * k);
    this.camera.position.set(sx * (1 - k) + cx + Math.sin(flyF * Math.PI) * 1.8, (camY + sy) * (1 - k) + sh.y * k, this.camZ + (this.cam.back + this.stxPull * 2.2 + this.yPull * 2.4) * (1 - k) + sh.d * k);
    this.camera.lookAt(cx, lookY * (1 - k) + showLook * k, this.camZ - (lookAhead + lookFar) * (1 - k));

    // 바닥·배경 블록 재배치(무한 스크롤). 바닥은 무늬 한 장 길이 단위로 맞춰 움직여 무늬가 미끄러지지 않는다
    if (this.ground) {
      this.ground.position.z = Math.round((this.camZ - 22) / GROUND_TILE) * GROUND_TILE;
      // 삼도천 강물은 다리 아래로 낮게 깔리고 옆으로 천천히 흘러간다
      this.ground.position.y = (this.ground.userData.baseY as number | undefined) ?? 0;
      const flow = this.ground.userData.flow as number | undefined;
      if (flow) {
        const map = (this.ground.material as THREE.MeshToonMaterial).map;
        if (map) map.offset.x = (this.time * flow) % 1;
      }
    }
    const span = SPAN;
    this.camera.getWorldDirection(tmpV);
    const eye = this.camera.position;
    for (const o of this.props.children) {
      const base = o.userData.baseZ as number;
      const rel = ((base - this.camZ - 6) % span + span) % span;
      o.position.z = this.camZ + 6 - span + rel;
      // 통째로 안개 끝 너머인 블록은 바탕색과 똑같아 보이므로 그리지 않는다
      const bb = o.userData.bounds as THREE.Box3 | undefined;
      if (!bb) continue;
      const near = ((tmpV.x > 0 ? bb.min.x : bb.max.x) - eye.x) * tmpV.x + ((tmpV.y > 0 ? bb.min.y : bb.max.y) - eye.y) * tmpV.y + ((tmpV.z > 0 ? bb.min.z : bb.max.z) + o.position.z - eye.z) * tmpV.z;
      o.visible = near < this.fogObj.far;
    }
    for (const o of this.swayers) o.rotation.z = Math.sin(this.time * 1.3 + (o.userData.sway as number)) * 0.06;
    this.updateMotes(dt);

    this.syncPersons(dt);
    this.syncGoals();
    this.syncGaps();
    this.syncThieves(dt);
    this.syncHints();
    this.syncGlow();
    this.syncCrowd(dt);
    this.syncGhostFx();
    this.updateFlyers(dt);
    this.updateBirds(dt);
    this.updateSparkles(dt);
    this.updateDashFx(dt);
    this.poseShowcase(dt);
    this.flushCostumeFx(dt);
  }

  /** 타이틀·결과: 카메라 쪽으로 돌아서서 손 흔들기(좋은 기록) 또는 머쓱하게 머리 긁기 */
  private poseShowcase(dt: number) {
    const k = this.sc;
    const pr = this.player.root;
    const ks = k * k * (3 - 2 * k);
    pr.rotation.y = Math.PI * Math.max(ks, this.aegyoTurn);
    pr.position.x += SHOW_PLAYER_X * ks;
    const showing = k > 0.02;
    for (const c of this.crowd) c.rig.root.visible = !showing;
    for (const f of this.flyers) f.rig.root.visible = !showing;
    if (!showing) return;
    this.exclaim.visible = false;
    const p = this.player;
    p.body.rotation.set(0, 0, 0);
    this.cheerT = Math.min(1, this.cheerT + dt / 0.55);
    const hop = this.cheerT < 1 ? Math.sin(Math.PI * this.cheerT) * 0.32 : 0;
    const t = this.time;
    if (this.showcaseKind === "lose") {
      // 머쓱: 고개를 갸웃하고 오른손으로 뒤통수를 긁는다
      p.body.position.y = hop * 0.4;
      p.headPivot.rotation.set(0.12, 0, 0.2 + Math.sin(t * 2) * 0.03);
      p.armR.rotation.set(0, 0, 2.7 + Math.sin(t * 10) * 0.12);
      p.armL.rotation.set(0, 0, -ARM_REST);
    } else {
      const big = this.showcaseKind === "win";
      p.body.position.y = hop + (big ? Math.abs(Math.sin(t * 5)) * 0.05 : Math.sin(t * 2.4) * 0.01);
      p.headPivot.rotation.set(0, Math.sin(t * 1.3) * 0.15, Math.sin(t * 2.6) * 0.06);
      // 손 흔들기(신기록이면 두 팔을 번쩍)
      p.armR.rotation.set(0, 0, 2.5 + Math.sin(t * 9) * 0.35);
      p.armL.rotation.set(0, 0, big ? -2.5 - Math.sin(t * 9 + 1) * 0.35 : -ARM_REST - (this.cheerT < 1 ? 0.6 : 0));
    }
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

  /** 플레이어·카메라가 크게 움직이는 중인지. 아니면(줄에서 틈을 기다리면) main이 화면을 덜 자주 그린다. 제친 사람의 작은 반응은 세지 않는다 */
  get moving(): boolean {
    return (
      this.moveT < 1 ||
      this.nudgeT < 1 ||
      !!this.caughtSide ||
      this.aegyoT < this.aegyoDur ||
      this.soulFall < 1 ||
      this.rebirthT >= 0 ||
      this.kickT >= 0 ||
      !!this.stroller ||
      !!this.fly ||
      !!this.trip ||
      this.boardT >= 0 ||
      !!this.landing ||
      this.punch > 0 ||
      this.shake > 0.02 ||
      this.rushFov > 0.02 ||
      Math.abs(this.camZ - this.pz) > 0.1 ||
      Math.abs(slotZ(this.game.playerSlot) - this.pz) > 0.02
    );
  }

  /** 카메라 앞 깊이(모델 단계를 고르는 거리). 카메라 뒤면 음수 */
  private viewDepth(p: THREE.Vector3): number {
    const e = this.camera.matrixWorldInverse.elements;
    return -(e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]);
  }

  /** 발밑 그림자를 한 묶음으로 모은다(렌더러가 장면 행렬을 갱신한 바로 뒤에 부른다) */
  private syncBlobs() {
    const m = this.blobs;
    let n = 0;
    for (const o of this.scene.children) {
      const b = o.visible ? (o.userData.blob as THREE.Object3D | undefined) : undefined;
      if (b?.visible && n < m.instanceMatrix.count) m.setMatrixAt(n++, b.matrixWorld);
    }
    m.count = n;
    if (n) m.instanceMatrix.needsUpdate = true;
  }

  /** 모양 묶음을 올리는 데만 쓰는 작은 장면(삼각형 하나만 그린다) */
  private kitScene = new THREE.Scene();
  private kitMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(undefined, new THREE.MeshBasicMaterial());
  /**
   * 줄 선 사람 모양을 프레임마다 조금씩 만들고 GPU에 올린다. 지금 스테이지 것부터 만들고, 이어서 다른 스테이지 것도 만들어 둔다.
   * 판 도중에는 드문드문 해서 렉이 되지 않게 한다
   */
  private stepKits() {
    if (this.kitsDone) return;
    const busy = this.game.phase === "playing" || this.game.phase === "rush";
    if (busy && ++this.kitWait < 8) return;
    this.kitWait = 0;
    this.kitJob ??= (function* (first: KitMode): Generator<THREE.BufferGeometry | null> {
      // 잠옷 손님은 판 초반에 나온다: 손님 셋을 맨 먼저 준비한다
      yield* npcKits("guest");
      yield* npcKits(first);
      yield* npcKits("special");
      yield* npcKits(first === "soul" ? "queue" : "soul");
    })(this.uw ? "soul" : "queue");
    const r = this.kitJob.next();
    if (r.done) {
      this.kitsDone = true;
      this.kitJob = null;
      trimParts();
      return;
    }
    if (!r.value) return;
    // 그리기 직전에 지오메트리의 모든 속성이 올라간다: 삼각형 하나만 1×1 픽셀에 그린다
    r.value.setDrawRange(0, 3);
    this.kitMesh.geometry = r.value;
    this.kitMesh.frustumCulled = false;
    this.kitScene.add(this.kitMesh);
    this.pixelRender(this.kitScene);
  }

  private syncPersons(dt: number) {
    const g = this.game;
    const seen = new Set<number>();
    const minSlot = g.playerSlot + 1;
    const judges = new Set<number>();
    // 틈이 벌어질수록 앞사람은 조금 앞으로, 뒷사람(판정자)은 조금 뒤로 물러나 빈자리가 또렷해진다
    const spread = new Map<number, number>();
    for (const gap of g.gaps) {
      judges.add(gap.slot - 1);
      const open = Math.min(1, gap.age / TUNING.gapOpenSec);
      spread.set(gap.slot + 1, (spread.get(gap.slot + 1) ?? 0) - 0.24 * open);
      spread.set(gap.slot - 1, (spread.get(gap.slot - 1) ?? 0) + 0.16 * open);
    }
    let made = 0;
    for (const per of g.persons.values()) {
      if (per.slot < minSlot) continue;
      let v = this.views.get(per.id);
      const tz = slotZ(per.slot) + (spread.get(per.slot) ?? 0);
      // 튜토리얼 첫 틈처럼 줄 선 사람이 도깨비(또는 특별한 손님)로 바뀌면 그 자리에서 새로 만든다
      if (v && (!!v.dk !== ((this.uw || this.esc || this.mars) && per.dokkaebi) || v.guest !== per.guest)) {
        this.dropView(per.id);
        v = undefined;
      }
      if (!v) {
        // 안개 너머 사람은 아직 만들지 않는다. 한 프레임에 여러 명이 필요하면(판 시작·질주) 가까운 쪽부터 몇 명씩 나눠 만든다
        const relNew = per.slot - g.playerSlot;
        const land = this.landing?.id === per.id;
        if ((relNew > FAR_SLOTS && !land) || (made >= MAKE_PER_FRAME && relNew > 4 && !land)) continue;
        made++;
        const rig = this.obtain(per);
        v = { rig, z: tz, bob: Math.random() * 10, dk: (this.uw || this.esc || this.mars) && per.dokkaebi, guest: per.guest, hintT: 0 };
        this.views.set(per.id, v);
        rig.root.position.set(0, 0, tz);
      }
      seen.add(per.id);
      // 거리별 모델: 가까운 줄은 자세히, 멀어질수록 가볍게, 안개 너머는 그리지 않는다
      const rel = per.slot - g.playerSlot;
      // 타이틀·결과에서는 바로 뒷사람 머리가 플레이어 머리에 겹쳐 모자처럼 보이므로 잠깐 비켜 둔다
      v.rig.root.visible = rel <= (per.guest ? GUEST_FAR : FAR_SLOTS) && !(this.sc > 0.5 && rel <= 1) && per.slot <= this.yeomraCut;
      setLod(v.rig, lodFor(this.viewDepth(v.rig.root.position), v.rig.lod));
      // 걸어가기(틈 생성·메우기)
      const walking = Math.abs(tz - v.z) > 0.04;
      v.z += (tz - v.z) * Math.min(1, dt / 0.09);
      // 쇼케이스에서는 줄이 오른쪽으로 비켜 서고 플레이어는 왼쪽으로 나와, 머리가 겹치지 않는다
      const ks = this.sc * this.sc * (3 - 2 * this.sc);
      v.rig.root.position.set(Math.sin(per.id * 12.9898) * 0.06 + SHOW_LINE_X * ks, 0, v.z);
      const ci = this.cutIn.get(per.id);
      if (ci) {
        // 새치기 NPC 뛰어들기: 옆(±1.7)에서 줄 가운데로 폴짝
        ci.t += dt;
        const k = Math.min(1, ci.t / 0.28);
        const e = 1 - (1 - k) * (1 - k);
        v.rig.root.position.x += (ci.side === "left" ? -1.7 : 1.7) * (1 - e);
        v.rig.root.position.y = Math.sin(k * Math.PI) * 0.4;
        if (k >= 1) this.cutIn.delete(per.id);
      }
      const cu = v.rig.root.userData.cutter as { tag: THREE.Sprite; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial } | undefined;
      if (cu) {
        // 진상: 앞을 본 채(뒷모습) 양팔을 쫙 벌리고 뒷사람을 막아선다(옆으로 빠지면 이 팔에 붙잡힌다). 표지는 통통, 발밑 고리는 깜빡
        const b = Math.abs(Math.sin(this.time * 7));
        cu.tag.position.y = 1.15 + b * 0.08;
        cu.ringMat.opacity = 0.45 + b * 0.5;
        cu.ring.scale.setScalar(1 + b * 0.15);
      }
      // 저승: 영혼은 바닥에서 살짝 떠서 저마다 다른 박자로 둥실거린다
      if (v.rig.soul && !v.rig.dokkaebi) floatRig(v.rig, SOUL_FLOAT + Math.sin(this.time * 2.1 + per.id * 1.7) * 0.045);
      this.animateWalk(v.rig, walking, 1);
      this.poseHead(v, per, dt, judges.has(per.slot), walking);
      this.syncSoul(v, per, dt);
      tickRig(v.rig, dt);
      if (cu && this.caughtById !== per.id) {
        // 진상 자세는 고개·표정 처리 뒤에 덮어쓴다(붙잡는 연출 중에는 그쪽 동작을 그대로 둔다)
        v.rig.root.rotation.y = 0;
        const wave = Math.sin(this.time * 9) * 0.12;
        v.rig.armL.rotation.set(0, 0, -1.5 - wave);
        v.rig.armR.rotation.set(0, 0, 1.5 + wave);
        v.rig.body.rotation.z = Math.sin(this.time * 9) * 0.06;
        if (v.rig.state.expr !== "angry") setExpression(v.rig, "angry", 9999);
      }
      if (per.id === this.caughtById) {
        // 들킨 상대가 끼어드는 플레이어 쪽(옆 뒤)으로 몸을 돌려 붙잡는다. 가운데로 미끄러지다 들키면 뒤돌아 허리를 숙여 발목을 잡는다
        const r = v.rig.root.rotation;
        const center = this.caughtSide === "center";
        const face = center ? Math.PI : this.caughtSide === "right" ? -Math.PI * 0.75 : Math.PI * 0.75;
        r.y += (face - r.y) * Math.min(1, dt * 14);
        v.rig.headPivot.rotation.y *= 0.7;
        v.rig.body.rotation.y *= 0.7;
        if (this.caughtHow === "ghost") {
          // 우는 귀신: 울음을 뚝 그치고 두 팔을 늘어뜨린 채 플레이어를 내려다본다
          v.rig.armL.rotation.set(0.15, 0, -0.12);
          v.rig.armR.rotation.set(0.15, 0, 0.12);
          v.rig.headPivot.rotation.x += (0.42 - v.rig.headPivot.rotation.x) * Math.min(1, dt * 10);
          v.rig.body.rotation.z = 0;
          if (v.rig.state.expr !== "normal") setExpression(v.rig, "normal");
        } else if (center) {
          v.rig.body.rotation.x = -0.45;
          v.rig.headPivot.rotation.x = 0.35;
          v.rig.armL.rotation.set(1.05, 0, -0.18);
          v.rig.armR.rotation.set(1.05, 0, 0.18);
          if (v.rig.state.expr !== "angry") setExpression(v.rig, "angry");
        } else if (v.rig.root.userData.cutter) {
          // 새치기 진상: 벌리고 있던 두 팔을 플레이어 쪽으로 확 오므려 끌어안듯 붙잡는다
          const k = Math.min(1, (this.time - this.caughtAt) / 0.22);
          const e2 = 1 - (1 - k) * (1 - k);
          v.rig.armL.rotation.set(1.3 * e2, 0, -1.5 + 1.35 * e2);
          v.rig.armR.rotation.set(1.3 * e2, 0, 1.5 - 1.35 * e2);
          v.rig.body.rotation.z = 0;
          v.rig.body.rotation.x = -0.12 * e2;
          if (v.rig.state.expr !== "angry") setExpression(v.rig, "angry", 9999);
        } else {
          v.rig.armL.rotation.set(1.45, 0, -0.25); // 두 팔을 앞으로 뻗어 붙잡는다
          v.rig.armR.rotation.set(1.45, 0, 0.25);
          if (v.rig.state.expr !== "angry") setExpression(v.rig, "angry");
        }
        this.exclaim.visible = true;
        this.exclaim.position.set(v.rig.root.position.x, 1.75 + Math.abs(Math.sin(this.time * 12)) * 0.08, v.z);
      } else if (v.rig.root.rotation.y !== 0) {
        v.rig.root.rotation.y = 0;
        v.rig.body.rotation.x = 0;
      }
      if (per.guest) this.updateGuest(v, per, dt);
    }
    if (this.landing && !seen.has(this.landing.id)) this.landing = null;
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.release(v.rig);
        this.views.delete(id);
      }
    }
  }

  /** 특별한 손님: 머리 옆에 의상 효과를 가끔 띄운다. 외계인은 빙글 돌며 하늘에서 제자리로 내려온다 */
  private updateGuest(v: PersonView, per: Person, dt: number) {
    const root = v.rig.root;
    const L = this.landing;
    if (L?.id === per.id) {
      L.t += dt;
      const k = Math.min(1, L.t / LAND_SEC);
      const hold = Math.min(1, k / 0.22);
      const go = Math.max(0, (k - 0.22) / 0.78);
      const e = go * go * (3 - 2 * go);
      root.visible = this.sc < 0.02;
      // 플레이어 앞 하늘에 나타나 손을 흔들고, 줄 위를 날아 안개 속 제자리에 내려앉는다
      const y = 2.35 + (1 - hold) * 2.2;
      root.position.set(L.x0 * (1 - e) + root.position.x * e, y * (1 - e * e) + Math.sin(this.time * 5) * 0.06 * (1 - e), L.z0 + (v.z - L.z0) * e);
      root.rotation.y = Math.PI * (1 - e) + Math.PI * 2 * (1 - hold);
      v.rig.blob.visible = k > 0.95;
      v.rig.armR.rotation.set(0, 0, k < 0.6 ? 2.5 + Math.sin(this.time * 14) * 0.35 : 1.1);
      v.rig.armL.rotation.set(0, 0, -1.1);
      setLod(v.rig, lodFor(this.viewDepth(root.position), v.rig.lod));
      this.costumeFx.shine(root.position.x, root.position.y - 0.25, root.position.z, 0.3, 0.5, 0);
      v.hintT -= dt;
      if (v.hintT <= 0) {
        v.hintT = 0.07;
        this.costumeFx.hint(per.guest!, root.position.x, root.position.y + 0.7, root.position.z);
      }
      if (k >= 1) {
        this.landing = null;
        v.rig.blob.visible = true;
        root.rotation.y = 0;
        this.fxQueue.push({ kind: "far", id: per.guest!, slot: per.slot });
      }
      return;
    }
    v.hintT -= dt;
    if (v.hintT > 0 || !root.visible || this.sc > 0.02 || per.slot - this.game.playerSlot > 9) return;
    v.hintT = 0.55;
    v.rig.headPivot.getWorldPosition(tmpV);
    this.costumeFx.hint(per.guest!, tmpV.x, tmpV.y + 0.45, tmpV.z);
  }

  private poseHead(v: PersonView, per: Person, dt: number, _judge: boolean, walking: boolean) {
    const rig = v.rig;
    let yaw = 0;
    let pitch = 0;
    let tilt = 0;
    // 시선 화살표는 쓰지 않는다: 얼굴(코·눈) 방향만 보고 판단하게 한다
    rig.arrow.visible = false;
    rig.phone.visible = per.phone && !rig.soul;
    if (!walking) rig.armL.rotation.set(0, 0, -ARM_REST); // 붙잡기 자세 등을 되돌린다
    rig.armL.rotation.z = -ARM_REST;
    if (rig.soul && per.ghost) {
      // 우는 귀신: 고개를 푹 숙이고 두 손으로 눈물을 훔치며 어깨를 들썩인다
      const sob = Math.max(0, Math.sin(v.bob * 5.2 + per.id)) ** 3;
      const rub = Math.sin(v.bob * 9 + per.id) * 0.1;
      rig.armL.rotation.set(-0.42 + rub, 0, -2.72 - sob * 0.12);
      rig.armR.rotation.set(-0.42 - rub, 0, 2.72 + sob * 0.12);
      const hp = rig.headPivot.rotation;
      hp.y += (0 - hp.y) * Math.min(1, dt * 12);
      hp.x += (0.42 + sob * 0.08 - hp.x) * Math.min(1, dt * 12);
      hp.z = Math.sin(v.bob * 1.4) * 0.05;
      rig.body.rotation.y += (0 - rig.body.rotation.y) * Math.min(1, dt * 12);
      rig.body.rotation.z = Math.sin(v.bob * 31) * 0.025 * (0.4 + sob);
      v.bob += dt;
      if (!walking) rig.body.position.y = sob * 0.035;
      rig.body.scale.set(1, 1, 1);
      return;
    }
    if (per.gaze === "phone" && rig.soul) {
      // 저승 초록 틈: 호롱불을 오른손에 내려 들고 고개를 숙여 불빛을 멍하니 들여다본다
      // 폰 자세처럼 팔을 바깥으로 벌려 호롱불이 머리 옆으로 나온다(머리 아래에 두면 뒤에서 머리에 가려 안 보인다)
      pitch = 0.5;
      yaw = -0.5;
      const sway = Math.sin(v.bob * 1.7 + per.id) * 0.05;
      rig.armR.rotation.set(1.62 + sway, 0, PHONE_ARM_OUT);
      rig.armL.rotation.set(1.4, 0, 0.92);
      // 등은 늘 아래로 매달린다(팔이 든 만큼 되돌린다)
      rig.soul.lampHand.rotation.set(-rig.armR.rotation.x, 0, -rig.armR.rotation.z + sway * 2);
      tilt = Math.sin(v.bob * 1.3 + per.id) * 0.04;
    } else if (per.gaze === "phone") {
      // 휴대폰을 몸 옆 앞으로 들고 고개를 푹 숙여 들여다본다. 엄지로 화면을 넘기듯 손이 까딱인다
      // 폰은 머리 오른쪽 옆까지 들어 올려, 뒤·위에서 보는 카메라에 화면이 보이게 한다
      pitch = 0.55;
      yaw = -0.55;
      const scroll = Math.max(0, Math.sin(v.bob * 3.1 + per.id)) ** 6 * 0.12;
      // 팔을 바깥으로 크게 벌려 폰이 머리 실루엣 밖(오른쪽 옆)에 나오게 한다. 모자를 써도 화면이 가리지 않는다
      rig.armR.rotation.set(1.85 + scroll, 0, PHONE_ARM_OUT);
      rig.armL.rotation.set(1.55, 0, 0.95); // 왼손도 폰 쪽으로 뻗어 두 손으로 든다
      tilt = Math.sin(v.bob * 1.3 + per.id) * 0.04;
    } else {
      if (!walking) rig.armR.rotation.x = 0;
      rig.armR.rotation.z = ARM_REST;
      if (per.gaze === "left" || per.gaze === "right") {
        yaw = per.gaze === "left" ? HEAD_TURN : -HEAD_TURN;
        // 옆을 볼 때 턱을 살짝 들어, 위에서 내려다보는 카메라에 얼굴이 더 넓게 보이게 한다
        // 턱을 드는 정도는 사람마다 다르다: 0(오늘 처음, 들지 않음) ~ 0.3(지금 기본값). 회전 순서가 YXZ라 + 가 턱을 드는 쪽
        // 모자(캡·비니)는 챙·접힌 단이 얼굴을 덮어서, 늘 끝까지 들어 눈·볼이 보이게 한다
        pitch = CHIN_UP * (rig.hat ? 1 : chinRand(per.id));
      }
      if (per.nextGaze) {
        // 예고 동작: 고개를 새 방향으로 살짝 돌리며 머리를 떤다
        // 예고 시간 동안 천천히 새 방향으로 끝까지 돌아간다(새 때문에 기다리는 사람은 차례가 오면 돌린다)
        const k = Math.min(1, Math.max(0, 1 - per.telegraphT / TUNING.telegraphSec));
        const e = k * k * (3 - 2 * k);
        const toward = per.nextGaze === "left" ? HEAD_TURN : -HEAD_TURN;
        yaw = yaw + (toward - yaw) * e;
        tilt = Math.sin(this.time * 26) * 0.04 * Math.sin(Math.PI * k);
      }
    }
    const hp = rig.headPivot.rotation;
    hp.y += (yaw - hp.y) * Math.min(1, dt * 21);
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

  // 틈 표시: 바닥에 빛나는 자리 + 낮은 빛기둥. 깊이 검사를 켜 둬서 앞뒤 사람 몸 위에 덮이지 않는다
  private static beamMat(color: number) {
    // 밝은 바닥에서 하얗게 바래지 않게 덧셈 대신 일반 혼합으로 색을 입힌다
    return new THREE.MeshBasicMaterial({ color, map: BEAM_TEX, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  }
  private static spotMat(fill: string, edge: string) {
    return new THREE.MeshBasicMaterial({ map: spotTex(fill, edge), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }
  private markMats = {
    gap: { beam: World.beamMat(0x1fa8ff), spot: World.spotMat("rgba(31,168,255,A)", "#16a2ff") },
    safe: { beam: World.beamMat(0x22c55e), spot: World.spotMat("rgba(34,197,94,A)", "#1fc75a") },
    gold: { beam: World.beamMat(0xffb800), spot: World.spotMat("rgba(255,184,0,A)", "#ffb300") },
    // 우는 귀신 틈: 푸른 보랏빛(좌우로는 못 들어간다는 것을 색으로도 구별)
    ghost: { beam: World.beamMat(0xa98bff), spot: World.spotMat("rgba(160,130,255,A)", "#9a7cff") },
    // 도깨비 앞 틈: 붉은 주황(들어가면 눈치 바가 절반 찬다). 호롱불을 들여다보는 도깨비면 초록이 먼저다
    dk: { beam: World.beamMat(0xff5a3a), spot: World.spotMat("rgba(255,90,58,A)", "#ff4d2e") },
  };
  private beamGeo = new THREE.CylinderGeometry(0.4, 0.46, 1.25, 20, 1, true).translate(0, 0.625, 0);
  // 바닥 틈 자리: 앞뒤 사람에 가려지지 않게 양옆으로 길게 늘린 타원(가로 2.1 × 세로 1.1)
  private spotGeo = new THREE.PlaneGeometry(2.1, 1.1);
  private ticketGeo = new THREE.PlaneGeometry(0.62, 0.35);
  private ticketMat = new THREE.MeshBasicMaterial({ map: TICKET_TEX, transparent: true, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true });
  private rainbowMat = new THREE.MeshBasicMaterial({ map: RAINBOW_TICKET_TEX, transparent: true, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true });

  private syncGaps() {
    const g = this.game;
    const seen = new Set<number>();
    for (const gap of g.gaps) {
      seen.add(gap.id);
      let m = this.gapMarkers.get(gap.id);
      const kind = gap.golden ? "gold" : gap.kind === "ghost" ? "ghost" : g.persons.get(gap.slot - 1)?.gaze === "phone" ? "safe" : gap.kind === "dokkaebi" ? "dk" : "gap";
      const mats = this.markMats[kind];
      if (!m) {
        m = new THREE.Mesh(this.beamGeo, mats.beam);
        m.renderOrder = 3;
        this.scene.add(m);
        const floor = new THREE.Mesh(this.spotGeo, mats.spot);
        floor.rotation.x = -Math.PI / 2;
        floor.renderOrder = 2;
        this.scene.add(floor);
        m.userData.floor = floor;
        this.gapMarkers.set(gap.id, m);
        if (gap.golden) {
          const tk = new THREE.Mesh(this.ticketGeo, this.ticketMat);
          tk.renderOrder = 21;
          this.scene.add(tk);
          this.ticketMeshes.set(gap.id, tk);
        }
        if (gap.rainbow) {
          const rb = new THREE.Mesh(this.ticketGeo, this.rainbowMat);
          rb.renderOrder = 21;
          this.scene.add(rb);
          this.rainbowMeshes.set(gap.id, rb);
        }
      }
      // 쇼케이스(타이틀·결과) 중에는 줄이 옆으로 비켜서므로 틈 표시를 숨긴다
      const hide = this.sc > 0.02;
      m.visible = !hide;
      (m.userData.floor as THREE.Mesh).visible = !hide;
      const tkm = this.ticketMeshes.get(gap.id);
      if (tkm) tkm.visible = !hide;
      const z = slotZ(gap.slot);
      const open = Math.min(1, gap.age / TUNING.gapOpenSec);
      const ease = 1 - (1 - open) * (1 - open);
      // 메워지기 직전에는 빠르게 깜빡여 남은 시간을 알린다
      const hold = g.gapLife + gap.extraLife;
      const late = gap.age > hold * 0.7;
      const pulse = 1 + Math.sin(this.time * (late ? 26 : 8)) * (late ? 0.12 : 0.06);
      m.material = mats.beam;
      m.position.set(0, 0.01, z);
      m.scale.set(ease * pulse, 0.3 + 0.7 * ease, ease * pulse);
      (m.material as THREE.MeshBasicMaterial).opacity = late ? 0.35 + 0.4 * Math.abs(Math.sin(this.time * 13)) : 0.75;
      const floor = m.userData.floor as THREE.Mesh;
      floor.material = mats.spot;
      floor.position.set(0, 0.025, z);
      floor.scale.setScalar((0.55 + 0.45 * ease) * pulse);
      (floor.material as THREE.MeshBasicMaterial).opacity = late ? 0.5 + 0.5 * Math.abs(Math.sin(this.time * 13)) : 1;
      const rb = this.rainbowMeshes.get(gap.id);
      if (rb) {
        // 틈 옆, 티켓이 놓인 쪽 허리 높이에 떠서 빙글 돈다
        rb.visible = !hide;
        rb.position.set((gap.rainbow === "left" ? -1 : 1) * 0.62, 0.95 + Math.sin(this.time * 5 + 1) * 0.07, z);
        rb.quaternion.copy(this.camera.quaternion);
        rb.rotateY(Math.sin(this.time * 3) * 0.5);
        rb.scale.setScalar(ease * 1.05 * (1 + Math.sin(this.time * 9) * 0.05));
      }
      const tk = this.ticketMeshes.get(gap.id);
      if (tk) {
        tk.position.set(0, 1.05 + Math.sin(this.time * 5) * 0.07, z);
        tk.quaternion.copy(this.camera.quaternion);
        tk.rotateY(Math.sin(this.time * 3) * 0.5);
        tk.scale.setScalar(ease * (1 + Math.sin(this.time * 9) * 0.05));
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
        const rb = this.rainbowMeshes.get(id);
        if (rb) {
          this.scene.remove(rb);
          this.rainbowMeshes.delete(id);
        }
      }
    }
  }

  // ───────── 저승: 영혼·우는 귀신·호롱불 ─────────

  /** 영혼 한 명: 귀신으로 변하는 정도(긴 머리가 흘러내린다)와 호롱불(머리 위 / 손에 든 것) */
  private syncSoul(v: PersonView, per: Person, dt: number) {
    const s = v.rig.soul;
    if (!s) return;
    v.ghostK = Math.max(0, Math.min(1, (v.ghostK ?? 0) + (per.ghost ? dt / 0.4 : -dt / 0.3)));
    const k = v.ghostK;
    if (s.veil) {
      const e = k * k * (3 - 2 * k);
      s.veil.scale.set(k > 0 ? 0.9 + 0.1 * e : 0, e, k > 0 ? 0.9 + 0.1 * e : 0);
    }
    // 귀신이 되면 머리 위 호롱불이 꺼지고(귀신불이 맴돈다), 초록 틈 영혼은 호롱불을 손에 내려 든다
    s.lampTop.scale.setScalar(per.phone || k > 0.5 || v.rig.dokkaebi ? 0 : 0.85);
    s.lampHand.scale.setScalar(per.phone ? 0.85 : 0);
  }

  /** 우는 귀신: 볼을 타고 떨어지는 눈물과 머리 위 '흐윽…'. 들킨 귀신은 울음을 뚝 그친다 */
  private syncGhostFx() {
    const live = new Set<number>();
    for (const [id, v] of this.views) {
      const k = v.ghostK ?? 0;
      if (k < 0.3 || !v.rig.root.visible || this.sc > 0.02) continue;
      live.add(id);
      let fx = this.ghostFx.get(id);
      if (!fx) {
        const tears = [0, 1, 2, 3].map(() => {
          const t = new THREE.Sprite(TEAR_MAT);
          t.renderOrder = 12;
          this.scene.add(t);
          return t;
        });
        const sob = new THREE.Sprite(SOB_MAT);
        sob.renderOrder = 32;
        this.scene.add(sob);
        fx = { tears, sob };
        this.ghostFx.set(id, fx);
      }
      const crying = id !== this.caughtById;
      const hp = v.rig.headPivot;
      fx.tears.forEach((t, i) => {
        const side = i % 2 ? 1 : -1;
        const ph = (this.time * 1.5 + i * 0.41 + id * 0.13) % 1;
        tmpV.set(side * 0.21, -0.07, -0.24);
        hp.localToWorld(tmpV);
        t.visible = crying;
        t.position.set(tmpV.x + side * ph * 0.1, tmpV.y - ph * ph * 0.6, tmpV.z);
        const sc = 0.09 * Math.min(1, ph * 6) * k;
        t.scale.set(sc * 0.68, sc, 1);
      });
      hp.getWorldPosition(tmpV);
      fx.sob.visible = crying;
      fx.sob.position.set(tmpV.x + Math.sin(this.time * 2 + id) * 0.05, tmpV.y + 0.64 + Math.abs(Math.sin(this.time * 5.2 + id)) * 0.05, tmpV.z);
      const ss = 0.66 * k;
      fx.sob.scale.set(ss, ss * 0.4375, 1);
    }
    for (const [id, fx] of this.ghostFx) if (!live.has(id)) this.dropGhostFx(id, fx);
  }

  private dropGhostFx(id: number, fx: { tears: THREE.Sprite[]; sob: THREE.Sprite }) {
    for (const t of fx.tears) this.scene.remove(t);
    this.scene.remove(fx.sob);
    this.ghostFx.delete(id);
  }

  private clearGhostFx() {
    for (const [id, fx] of this.ghostFx) this.dropGhostFx(id, fx);
  }

  /**
   * 호롱불 빛: 줄 선 영혼·플레이어·군중의 등불 자리마다 가산 혼합 점 하나(줄 전체가 그리기 호출 1개).
   * 들킨 판정자의 등불은 붉게 타오르고, 우는 귀신은 등불 대신 푸른 귀신불 두 개가 머리를 맴돈다
   */
  private syncLampGlow() {
    const geo = this.lampGlow.geometry;
    if (!this.uw) {
      geo.setDrawRange(0, 0);
      return;
    }
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const col = geo.getAttribute("color") as THREE.BufferAttribute;
    const N = pos.count;
    let n = 0;
    const near = this.fogObj.near;
    const far = this.fogObj.far;
    const cam = this.camera.position;
    const add = (p: THREE.Vector3, c: number, gain: number) => {
      if (n >= N) return;
      // 안개 너머 등불은 흐리게(안개를 받지 않는 재질이라 직접 줄인다)
      const f = 1 - 0.75 * Math.min(1, Math.max(0, (p.distanceTo(cam) - near) / (far - near)));
      tmpColor.setHex(c).multiplyScalar(gain * f);
      pos.setXYZ(n, p.x, p.y, p.z);
      col.setXYZ(n, tmpColor.r, tmpColor.g, tmpColor.b);
      n++;
    };
    const lampOf = (rig: CharacterRig): THREE.Vector3 | null => {
      const s = rig.soul;
      if (!s || !rig.root.visible) return null;
      const o = s.lampHand.scale.x > 0.01 ? s.lampHand : s.lampTop.scale.x > 0.01 ? s.lampTop : null;
      return o ? o.localToWorld(tmpV.copy(LAMP_CENTER)) : null;
    };
    const flick = (id: number) => 0.9 + 0.1 * Math.sin(this.time * 13 + id * 2.3) * Math.sin(this.time * 7.1 + id);
    const pl = lampOf(this.player);
    if (pl) add(pl, 0xffc070, flick(0));
    for (const [id, v] of this.views) {
      if (!v.rig.soul || !v.rig.root.visible) continue;
      const gk = v.ghostK ?? 0;
      if (gk > 0.3) {
        v.rig.headPivot.getWorldPosition(tmpV2);
        for (let i = 0; i < 2; i++) {
          const a = this.time * 2.4 + i * Math.PI + id;
          tmpV3.set(tmpV2.x + Math.cos(a) * 0.52, tmpV2.y + 0.12 + Math.sin(this.time * 3 + i) * 0.12, tmpV2.z + Math.sin(a) * 0.52);
          add(tmpV3, 0x6fd6ff, gk * 0.95);
        }
        continue;
      }
      const p = lampOf(v.rig);
      if (!p) continue;
      if (id === this.caughtById && this.caughtHow !== "ghost") {
        // 들킴: 등불이 붉게 확 타오른다(점 두 개를 겹쳐 더 밝게)
        const fl = 1.3 + 0.3 * Math.sin(this.time * 24);
        add(p, 0xff3a22, fl);
        add(p, 0xff7a30, fl * 0.6);
      } else if (v.rig.soul.lampHand.scale.x > 0.01) add(p, 0xffe68a, 1.25 * flick(id));
      else add(p, 0xffb35a, 0.95 * flick(id));
    }
    for (const c of this.crowd) {
      const p = lampOf(c.rig);
      if (p) add(p, 0xff6a4a, 0.85);
    }
    geo.setDrawRange(0, n);
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** 우는 귀신에게 들킨 순간: 조명이 푸르게 확 어두워졌다가 1.6초에 걸쳐 돌아온다 */
  private updateGhostDim(dt: number) {
    const L = this.baseLight;
    if (!L || (this.ghostDim <= 0 && !this.ghostDimApplied)) return;
    const k = this.ghostDim;
    this.ghostDim = Math.max(0, this.ghostDim - dt / 1.6);
    const e = k * k;
    this.hemi.intensity = (L.hemi + (L.glow ?? 0) * 0.07) * (1 - 0.45 * e);
    this.sun.intensity = L.sun * (1 - 0.5 * e);
    tmpColor.setHex(L.fog).lerp(tmpColor2.setHex(0x0b1d48), 0.75 * e);
    this.bg.copy(tmpColor);
    this.fogObj.color.copy(tmpColor);
    this.ghostDimApplied = k > 0;
  }

  /** 새 세계 시작: 줄·군중·표시를 모두 걷고 새 배경·영혼 플레이어로 바꾼다(전환 검은 화면 중) */
  private enterStage(theme: Theme) {
    const g = this.game;
    this.endStroller();
    for (const v of this.views.values()) this.release(v.rig);
    this.views.clear();
    this.clearStaggers();
    for (const f of this.flyers) this.release(f.rig);
    this.flyers = [];
    for (const c of this.crowd) this.release(c.rig);
    this.crowd = [];
    for (const th of [...this.thieves.values(), ...this.fleeing]) {
      this.release(th.rig);
      this.scene.remove(th.warn);
    }
    this.thieves.clear();
    this.fleeing = [];
    for (const [id, sp] of this.hintSprites) this.dropHint(id, sp);
    this.hintGapIds.clear();
    this.guideIds.clear();
    this.hintCount = 0;
    for (const r of this.glowRigs.keys()) this.setGlow(r, null);
    this.glowRigs.clear();
    this.glowGapIds.clear();
    this.glowCount = 0;
    this.clearGhostFx();
    this.ghostDim = 0;
    this.applyTheme(theme, g.timeOfDay);
    this.prewarmNext();
    this.release(this.player);
    this.player = this.makePlayer();
    this.scene.add(this.player.root);
    this.pz = slotZ(g.playerSlot);
    this.moveFrom = this.moveTo = this.pz;
    this.moveT = 1;
    this.px = 0;
    this.camZ = this.pz;
    this.caughtT = -1;
    this.caughtById = -1;
    this.caughtSide = null;
    this.caughtHow = null;
    this.exclaim.visible = false;
    this.moveSlide = false;
    this.shake = 0;
    this.crowdNear = 0;
    this.crowdDist = 2.6;
    this.soulFall = this.uw ? 0 : 1;
    this.endYeomra();
    this.clearEscapeFx();
    this.endTrip();
    if (this.esc) this.setupEscapeFx(this.newsPending);
    else if (this.mars && this.newsPending) this.setBoard(buildCapacityBoard());
    this.newsPending = false;
    this.rebirthT = -1;
  }

  // ───────── 1000명 돌파: 유모차 전환 연출(main의 STX 시각과 맞춘다: 1.2초 부딪힘, 2.0초 검은 화면) ─────────

  private startStroller() {
    this.endStroller();
    const root = new THREE.Group();
    const line = new THREE.MeshBasicMaterial({ color: 0x2a1c20, side: THREE.BackSide });
    const hoodMat = toon(0xffa9c2).clone();
    hoodMat.side = THREE.DoubleSide;
    const G = STROLLER_GEO;
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material | number, pos: [number, number, number], scale: [number, number, number], rot: [number, number, number] = [0, 0, 0], outline = 1.07) => {
      const m = new THREE.Mesh(geo, typeof mat === "number" ? toon(mat) : mat);
      m.position.set(...pos);
      m.scale.set(...scale);
      m.rotation.set(...rot);
      if (outline) {
        const l = new THREE.Mesh(geo, line);
        l.scale.setScalar(outline);
        m.add(l);
      }
      root.add(m);
      return m;
    };
    // 바구니(민트) + 흰 테두리 + 분홍 지붕과 리본
    part(G.ball, 0x8fdcc8, [0, 0.78, 0], [0.62, 0.36, 0.44]);
    part(G.rim, 0xffffff, [0, 0.98, 0], [0.58, 0.42, 1.4], [Math.PI / 2, 0, 0], 0);
    part(G.hood, hoodMat, [0.12, 0.96, 0], [0.5, 0.5, 0.45], [0, Math.PI / 2, 0], 1.05);
    part(G.ball, 0xff6f9a, [0.12, 1.47, 0], [0.09, 0.06, 0.05]);
    for (const sd of [-1, 1]) part(G.ball, 0xff6f9a, [0.12, 1.45, sd * 0.09], [0.06, 0.05, 0.08], [0, 0, 0], 1.12);
    // 손잡이
    for (const sz of [-0.28, 0.28]) part(G.bar, 0xc9cdd8, [0.66, 1.15, sz], [0.032, 0.7, 0.032], [0, 0, -0.5], 0);
    part(G.bar, 0x3a3a48, [0.84, 1.46, 0], [0.05, 0.66, 0.05], [Math.PI / 2, 0, 0]);
    // X자 다리
    for (const sz of [-0.3, 0.3]) for (const r of [-0.62, 0.62]) part(G.bar, 0xc9cdd8, [0, 0.42, sz], [0.028, 0.78, 0.028], [0, 0, r], 0);
    // 바퀴(노란 바퀴통)
    const wheels: THREE.Object3D[] = [];
    for (const wx of [-0.4, 0.4]) {
      for (const wz of [-0.36, 0.36]) {
        wheels.push(part(G.wheel, 0x3a3a48, [wx, 0.17, wz], [0.17, 0.22, 0.17], [Math.PI / 2, 0, 0]));
        part(G.ball, 0xffd23f, [wx, 0.17, wz * 1.17], [0.06, 0.06, 0.03], [0, 0, 0], 0);
      }
    }
    // 아기 대신 장난감·짐: 곰 인형 + 기저귀 가방
    part(G.ball, 0xc98a52, [-0.12, 1.07, 0.04], [0.16, 0.15, 0.15]);
    for (const sd of [-1, 1]) part(G.ball, 0xc98a52, [-0.12 + sd * 0.12, 1.2, 0.04], [0.055, 0.055, 0.04]);
    part(G.ball, 0xf2d2a8, [-0.12, 1.03, 0.17], [0.065, 0.05, 0.04], [0, 0, 0], 0);
    for (const sd of [-1, 1]) part(G.ball, 0x2a1d22, [-0.12 + sd * 0.055, 1.1, 0.165], [0.018, 0.022, 0.012], [0, 0, 0], 0);
    part(G.box, 0xffe08a, [0.74, 1.04, 0.3], [0.24, 0.2, 0.1], [0, 0, -0.1]);
    part(G.ball, 0xff8fb0, [0.74, 1.05, 0.355], [0.04, 0.04, 0.01], [0, 0, 0], 0);
    root.scale.setScalar(1.05);
    root.position.set(4.4, 0, this.pz + 0.05);
    this.scene.add(root);
    this.stroller = { root, wheels, t: 0, hit: false, fly: new THREE.Vector3(), flyV: new THREE.Vector3(), spin: 0 };
    root.userData.mats = [line, hoodMat];
  }

  private updateStroller(dt: number) {
    const s = this.stroller;
    if (!s) return;
    s.t += dt;
    const t = s.t;
    const p = this.player;
    const HIT = 1.2;
    const STEP_X = 0.5;
    const spinWheels = (speed: number) => {
      for (const w of s.wheels) w.rotation.y += (speed * dt) / 0.17;
    };
    if (!s.hit) {
      // 0~0.6초: 줄 밖으로 한 발 나서며 기지개, 0.85초부터 다가오는 소리에 고개를 돌려 놀란다
      const k = Math.min(1, t / 0.6);
      this.px = STEP_X * k * k * (3 - 2 * k);
      p.root.position.x = this.px;
      if (t < 0.85) {
        const a = Math.min(1, t / 0.35);
        p.armL.rotation.set(0, 0, -ARM_REST - (2.6 - ARM_REST) * a);
        p.armR.rotation.set(0, 0, ARM_REST + (2.6 - ARM_REST) * a);
        p.headPivot.rotation.x = -0.25 * a;
      } else {
        p.headPivot.rotation.x *= 0.8;
        p.headPivot.rotation.y += (-1.25 - p.headPivot.rotation.y) * Math.min(1, dt * 12);
        p.armL.rotation.set(0, 0, -0.95);
        p.armR.rotation.set(0, 0, 0.95);
        if (p.state.expr !== "shock") setExpression(p, "shock");
      }
      const from = 4.4;
      const to = STEP_X + 0.75;
      const sx = t < 0.6 ? from : from - ((t - 0.6) / 0.6) * (from - to);
      s.root.position.set(sx, Math.abs(Math.sin(t * 22)) * 0.025, this.pz + 0.05);
      if (t >= 0.6) spinWheels((from - to) / 0.6);
      if (t >= HIT) {
        s.hit = true;
        s.fly.copy(p.root.position);
        s.flyV.set(-1.4, 8.6, -1.6);
        this.burst(0xffffff);
        this.shake = 0.24;
        this.punch = 1;
        for (const v of this.views.values()) setExpression(v.rig, "shock", 1.6);
      }
    } else {
      // 플레이어는 빙글빙글 하늘로 날아가고, 유모차는 멀쩡히 굴러간다
      s.flyV.y -= 9 * dt;
      s.fly.addScaledVector(s.flyV, dt);
      s.spin += dt * 13;
      p.root.position.copy(s.fly);
      p.root.rotation.set(s.spin * 0.55, 0, s.spin);
      p.armL.rotation.set(0, 0, -2.3 - Math.sin(this.time * 24) * 0.35);
      p.armR.rotation.set(0, 0, 2.3 + Math.sin(this.time * 24 + 1) * 0.35);
      s.root.position.x -= 3.4 * dt;
      s.root.position.y = Math.abs(Math.sin(t * 18)) * 0.02;
      spinWheels(3.4);
    }
  }

  private endStroller() {
    const s = this.stroller;
    if (!s) return;
    this.scene.remove(s.root);
    for (const m of s.root.userData.mats as THREE.Material[]) m.dispose();
    this.stroller = null;
    if (this.player) this.player.root.rotation.set(0, 0, 0);
  }

  // ───────── 저승 끝(염라대왕·환생) → 지구 탈출(속보·운석) ─────────

  /** 남은 인원이 적어지면 줄 끝에 염라대왕을 앉히고, 환생·속보·운석을 움직인다 */
  private updateStory(dt: number) {
    const g = this.game;
    const left = TUNING.stageLength - g.stageCount;
    if (g.stage.id === "underworld" && left <= YEOMRA_FROM && !this.showcaseKind) {
      if (!this.yeomra) {
        const y = this.takeYeomra();
        this.yeomra = { ...y, z: 0, rise: 0 };
        this.scene.add(y.root);
      }
      const ym = this.yeomra;
      // 줄 끝(이번 세계 마지막 사람 바로 너머)에 앉는다. 너무 멀면 안개 끝자락에서 기다린다
      // 남은 인원의 마지막 사람 자리는 틈만큼 뒤로 밀려 있으니 실제 사람 위치로 센다
      const last = this.lastPersonSlot(Math.max(0, left));
      const end = this.rebirthT >= 0 ? slotZ(g.playerSlot + 1) - 2.3 : Math.max(slotZ(last + 1) - 2.3, this.pz - yeomraFar());
      // 다가올 때는 부드럽게, 물러나야 할 때(플레이어가 앞으로 감)는 바로 물러난다: 늦게 물러나면 먼 틈의 앞사람이 책상에 가려진다
      ym.z = ym.rise === 0 ? end : Math.min(end, ym.z + (end - ym.z) * Math.min(1, dt * 4));
      ym.rise = Math.min(1, ym.rise + dt / 2.2);
      const e = 1 - (1 - ym.rise) * (1 - ym.rise);
      ym.root.position.set(0, (e - 1) * 7, ym.z);
      // 안개 끝자락에서 기다리는 동안에는 단 앞까지만 줄을 그린다(사람이 책상 속에 서 있지 않게)
      this.yeomraCut = this.rebirthT >= 0 ? g.playerSlot : Math.min(last, Math.floor(-(ym.z + 2.6) / SP));
      ym.update(dt, this.rebirthT >= REBIRTH_TALK_SEC + 0.7 ? "rebirth" : this.rebirthT >= 0 || left <= 8 ? "judge" : "idle");
    } else if (this.yeomra && this.rebirthT < 0) {
      // 저승 끝자락이 아닌데 남아 있으면(새 판·처음 화면) 걷는다
      this.endYeomra();
    }
    if (this.rebirthT >= 0) this.updateRebirth(dt);
    this.updateBoarding(dt);
    if (this.newsTV) {
      this.newsTV.update(dt);
      if (this.newsShowT >= 0 && this.newsHideT < 0 && this.newsShowT < NEWS_SHOW_SEC) {
        // 속보: 전광판이 땅에서 쑥 솟아오른다(살짝 튀었다가 자리 잡음)
        this.newsShowT += dt;
        const k = Math.min(1, this.newsShowT / NEWS_SHOW_SEC);
        const c = 1.7;
        const e = 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
        this.newsTV.root.position.y = this.newsBaseY - 6 * (1 - e);
        this.newsTV.root.visible = true;
      }
      if (this.newsHideT >= 0) {
        // 시작하면 전광판이 하늘로 쑥 올라가며 사라진다(줄 앞을 가리지 않게)
        this.newsHideT += dt;
        const k = Math.min(1, this.newsHideT / NEWS_HIDE_SEC);
        this.newsTV.root.position.y = this.newsBaseY + k * k * 9;
        if (k >= 1) {
          this.newsTV.dispose();
          this.newsTV = null;
          this.newsHideT = -1;
        }
      }
    }
    if (this.skyMeteor) {
      // 거대 운석: 하늘 멀리 늘 같은 자리에 떠 있고, 탈출이 가까워질수록 조금씩 커지며 내려온다
      const k = Math.min(1, g.stageCount / TUNING.stageLength);
      // 카메라가 줄을 내려다봐 하늘이 거의 안 보이므로, 화면 위쪽 끝(먼 안개 너머)에 걸리게 카메라 기울기를 따라 높이를 맞춘다
      // 첫 장면(우주선 쪽을 볼 때)에는 지평선을 가리지 않게 왼쪽 위로 비켜 둔다
      const ff = this.fly ? 1 - Math.min(1, Math.max(0, (this.fly.t - FLY_HOLD) / FLY_SEC)) : 0;
      this.skyMeteor.root.position.set(-2.4 + k * 1.2 - ff * 9, SKY_METEOR_Y + this.yPull * SKY_METEOR_LIFT - k * 0.6 + ff * 9, this.camZ - 34);
      this.skyMeteor.root.scale.setScalar(1 + k * 0.6);
      this.skyMeteor.update(dt);
    }
    if (this.esc) this.updateMeteors(dt);
    if (this.newsWatch && this.player && this.soulFall >= 1) {
      // 속보 전광판을 올려다본다
      const hp = this.player.headPivot;
      hp.rotation.x += (-0.42 - hp.rotation.x) * Math.min(1, dt * 5);
      hp.rotation.y += (0 - hp.rotation.y) * Math.min(1, dt * 5);
      if (this.player.state.expr !== "shock") setExpression(this.player, "shock");
    }
  }

  /** 플레이어 앞 n번째 사람의 슬롯(틈은 건너뛴다). 아직 만들어지지 않은 사람은 한 칸씩 이어 있다고 본다 */
  private lastPersonSlot(n: number): number {
    const p = this.game.playerSlot;
    if (n <= 0) return p;
    const ahead: number[] = [];
    for (const per of this.game.persons.values()) if (per.slot > p) ahead.push(per.slot);
    ahead.sort((a, b) => a - b);
    if (ahead.length >= n) return ahead[n - 1];
    return (ahead.length ? ahead[ahead.length - 1] : p) + (n - ahead.length);
  }

  private startRebirth() {
    this.endStroller();
    if (!this.yeomra) {
      // 질주 등으로 한꺼번에 넘어 아직 안 앉았으면 바로 앞에 앉힌다
      const y = this.takeYeomra();
      this.yeomra = { ...y, z: slotZ(this.game.playerSlot + 1) - 2.3, rise: 1 };
      this.scene.add(y.root);
    } else {
      this.yeomra.rise = 1;
    }
    this.rebirthT = 0;
    this.newsPending = true;
    for (const v of this.views.values()) setExpression(v.rig, "shock", 1.6);
  }

  /** 염라대왕이 내려다보며 판결(0~0.7초) → 금빛 환생 빛(0.7초~): 플레이어가 빛이 되어 떠오른다 */
  private updateRebirth(dt: number) {
    this.rebirthT += dt;
    const t = this.rebirthT;
    const p = this.player;
    if (!p) return;
    if (t < REBIRTH_TALK_SEC + 0.7) {
      p.headPivot.rotation.x += (-0.5 - p.headPivot.rotation.x) * Math.min(1, dt * 8);
      if (p.state.expr !== "shock") setExpression(p, "shock");
      return;
    }
    const k = Math.min(1, (t - REBIRTH_TALK_SEC - 0.7) / 1.3);
    const e = k * k;
    p.root.position.y = e * 2.6;
    p.root.rotation.y = e * Math.PI * 4;
    p.armL.rotation.set(0, 0, -2.4);
    p.armR.rotation.set(0, 0, 2.4);
    if (p.state.expr !== "happy") setExpression(p, "happy");
    this.glow.visible = true;
    this.glow.position.set(this.px, 0.6 + e * 2.6, this.pz);
    const gm = this.glow.material as THREE.MeshBasicMaterial;
    gm.color.setHex(0xfff2b0);
    gm.opacity = 0.35 + k * 0.5;
    if (t - dt < REBIRTH_TALK_SEC + 1.2 && t >= REBIRTH_TALK_SEC + 1.2) {
      this.burst(0xfff2b0);
      this.shake = 0.12;
      this.punch = 1;
    }
  }

  private takeYeomra(): ReturnType<typeof buildYeomra> {
    const y = this.yeomraReady ?? buildYeomra();
    this.yeomraReady = null;
    return y;
  }

  private endYeomra() {
    if (this.yeomra) {
      if (this.game.stage.id === "underworld" && !this.yeomraReady) {
        // 저승에서 다시 하는 판이면 치우지 않고 넣어 둔다
        this.yeomra.root.removeFromParent();
        this.yeomraReady = this.yeomra;
      } else this.yeomra.dispose();
      this.yeomra = null;
    }
    this.yeomraCut = Infinity;
    if (this.player) this.player.root.rotation.set(0, 0, 0);
  }

  /** 지구 탈출 세계: 하늘의 거대 운석(늘), 처음 내려올 때만 줄 앞 속보 전광판 */
  private setupEscapeFx(news: boolean) {
    this.skyMeteor = buildMeteor(3.2);
    this.scene.add(this.skyMeteor.root);
    if (news) this.setBoard(buildNewsTV());
    this.meteorT = 3 + Math.random() * 3;
  }

  /** 줄 앞에 큰 전광판을 숨겨 세워 둔다(watchNews(true) 때 땅에서 솟아오른다) */
  private setBoard(tv: NonNullable<World["newsTV"]>) {
    this.newsTV = tv;
    // 줄 앞 거리 전광판: 위쪽 하늘에 거대 운석이 함께 보이게 조금 작게, 오른쪽으로 비켜 세운다
    this.newsTV.root.position.set(0.6, 0.2, this.pz - 8.5);
    this.newsBaseY = 0.2;
    this.newsHideT = -1;
    this.newsShowT = -1;
    this.newsTV.root.visible = false;
    this.newsTV.root.scale.setScalar(0.8);
    this.newsTV.root.rotation.y = -0.12;
    this.scene.add(this.newsTV.root);
  }

  // ───────── 스테이지3 끝: 우주선을 타고 화성으로(시네마컷) ─────────

  /** main: 화면이 어두울 때 부른다. 게임 장면 대신 시네마컷을 그리기 시작한다 */
  startTrip() {
    this.endTrip();
    const hero = this.makePlayer();
    const looks = [...this.game.persons.values()].map((p) => p.look);
    for (let i = 0; looks.length && i < 16; i++) this.tripRigs.push(buildCharacter(looks[i % looks.length], this.theme.topColors));
    this.trip = buildMarsTrip(hero, this.tripRigs);
    // 뒤에 나올 장면(화성 착륙)의 셰이더까지 화면이 어두울 때 함께 만들기 시작한다
    this.renderer.compile(this.trip.scene, this.trip.camera);
    this.tripRigs.push(hero);
    this.boardT = -1;
  }

  /** 시네마컷이 흐른 시간(초). 없으면 -1 */
  get tripTime(): number {
    return this.trip?.t ?? -1;
  }

  endTrip() {
    this.boardT = -1;
    if (!this.trip) return;
    for (const r of this.tripRigs) disposeRig(r);
    this.tripRigs = [];
    this.trip.dispose();
    this.trip = null;
  }

  /** 1,000명을 넘긴 순간: 두 팔 들고 폴짝폴짝 */
  private updateBoarding(dt: number) {
    if (this.boardT < 0) return;
    this.boardT += dt;
    const p = this.player;
    p.root.position.y = Math.abs(Math.sin(this.boardT * 9)) * 0.3;
    p.armL.rotation.set(0, 0, -2.5);
    p.armR.rotation.set(0, 0, 2.5);
  }

  private clearEscapeFx() {
    this.newsTV?.dispose();
    this.newsTV = null;
    this.newsHideT = -1;
    this.skyMeteor?.dispose();
    this.skyMeteor = null;
    for (const m of this.meteors) m.m.dispose();
    this.meteors = [];
    this.newsWatch = false;
  }

  /**
   * 지구 탈출 첫 장면: 아주 멀리 줄 끝에 우주선이 서 있고, 카메라가 우주선 앞에서 줄을 따라 흘러 내려와 시작 자리에 선다.
   * 줄은 실제 앞사람(안개 안쪽) 너머로 이 장면에서만 보이는 사람들을 이어 세운다. 끝나면 done을 부른다
   */
  flyIn(done: () => void) {
    this.endFly();
    const g = this.game;
    const looks = [...g.persons.values()].map((p) => p.look);
    const rigs: CharacterRig[] = [];
    if (looks.length) {
      for (let i = 0; i < FLY_LINE; i++) {
        const slot = g.playerSlot + FAR_SLOTS + 1 + i;
        const rig = buildCharacter(looks[i % looks.length], this.theme.topColors);
        setLod(rig, 2);
        hideFace(rig); // 카메라가 앞에서 지나가므로 얼굴을 그리면 모두 카메라를 쳐다보는 것처럼 보인다
        rig.root.position.set(Math.sin(slot * 12.9898) * 0.06, 0, slotZ(slot));
        rig.root.rotation.y = Math.PI;
        this.scene.add(rig.root);
        rigs.push(rig);
      }
    }
    // 우주선은 도시가 아니라 저 멀리 산 너머 발사장에 있다: 줄 끝 지평선 위로 산 능선과 발사대 불빛만 보인다
    const lineEnd = slotZ(g.playerSlot + FAR_SLOTS + FLY_LINE);
    const ship = this.mars ? buildMarsHorizon() : buildHorizon();
    ship.position.set(0, 0, lineEnd - FLY_HORIZON);
    this.scene.add(ship);
    // 카메라는 줄 끝 몇 명 뒤에서 출발한다: 화면 아래쪽엔 줄 끝 사람들이, 그 너머로 우주선이 보인다
    this.fly = { t: 0, startZ: lineEnd + 26, ship, rigs, done };
  }

  /** 걷어차기: 0.4초 동안 한 발을 앞으로 높이 차올리며 몸을 뒤로 젖힌다. '뻥!'은 크게 튀어나왔다가 사라진다 */
  private updateKick(dt: number) {
    for (let i = this.pows.length - 1; i >= 0; i--) {
      const p = this.pows[i];
      p.t += dt;
      const k = p.t / 0.5;
      p.s.scale.setScalar((k < 0.25 ? (k / 0.25) * 1.25 : 1.25 - (k - 0.25) * 0.4) * 1.1);
      p.s.material.rotation = Math.sin(p.t * 30) * 0.08;
      p.s.position.y += dt * 0.6;
      if (k >= 1) {
        p.s.removeFromParent();
        this.pows.splice(i, 1);
      }
    }
    if (this.kickT < 0 || !this.player) return;
    this.kickT += dt;
    const p = this.player;
    const k = Math.min(1, this.kickT / 0.4);
    const up = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - Math.max(0, (k - 0.6) / 0.4));
    const leg = this.kickSide === "left" ? p.legL : p.legR;
    leg.rotation.x = 1.5 * up;
    leg.rotation.z = (this.kickSide === "left" ? -0.5 : 0.5) * up;
    p.body.rotation.x = -0.25 * up;
    p.armL.rotation.set(0, 0, -1.2 * up - 0.1);
    p.armR.rotation.set(0, 0, 1.2 * up + 0.1);
    if (k >= 1) {
      this.kickT = -1;
      leg.rotation.set(0, 0, 0);
      p.body.rotation.x = 0;
    }
  }

  /** 첫 장면을 건너뛴다(화면을 누르면) */
  skipFly() {
    if (this.fly && this.fly.t < FLY_HOLD + FLY_SEC - 0.4) this.fly.t = FLY_HOLD + FLY_SEC - 0.4;
  }

  get flying(): boolean {
    return !!this.fly;
  }

  /** 첫 장면 진행: 카메라가 우주선 앞에 머물렀다가(FLY_HOLD) 부드럽게 시작 자리로 온다(FLY_SEC). 우주선 쪽 비율을 돌려준다 */
  private updateFly(dt: number): number {
    const f = this.fly;
    if (!f) return 0;
    f.t += dt;
    const k = Math.min(1, Math.max(0, (f.t - FLY_HOLD) / FLY_SEC));
    const e = k * k * (3 - 2 * k);
    for (const r of f.rigs) {
      tickRig(r, dt);
      setLod(r, lodFor(this.viewDepth(r.root.position), r.lod));
    }
    if (k >= 1) {
      const done = f.done;
      this.endFly();
      done?.();
      return 0;
    }
    return 1 - e;
  }

  private endFly() {
    const f = this.fly;
    if (!f) return;
    for (const r of f.rigs) {
      r.root.removeFromParent();
      disposeRig(r);
    }
    f.ship.removeFromParent();
    f.ship.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.fly = null;
  }

  /** 염라대왕 머리 위 화면 좌표(0..1). 없으면 null(대사 말풍선 위치) */
  yeomraScreen(): { x: number; y: number } | null {
    if (!this.yeomra) return null;
    const v = this.yeomra.root.position.clone();
    v.y += 5.4;
    v.z -= 0.75;
    v.project(this.camera);
    return { x: (v.x + 1) / 2, y: Math.max(0.1, (1 - v.y) / 2) };
  }

  /** 플레이어 머리 위 화면 좌표(0..1, 지금 카메라 기준) */
  headScreen(y = 1.6): { x: number; y: number } {
    const v = new THREE.Vector3(this.px, y, this.pz).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /** main: 시작하기를 누를 때까지 속보를 올려다본다 */
  watchNews(on: boolean) {
    this.newsWatch = on && (this.esc || this.mars);
    if (on && this.newsTV && this.newsShowT < 0) {
      this.newsShowT = 0;
      this.shake = Math.max(this.shake, 0.06);
    }
    if (!on && this.newsTV && this.newsHideT < 0) this.newsHideT = 0;
    if (!on && this.player) {
      this.player.headPivot.rotation.x = 0;
      setExpression(this.player, "normal");
    }
  }

  /** 줄 양옆으로 가끔 작은 운석이 비스듬히 떨어져 흙먼지를 일으킨다(규칙과 상관없는 볼거리) */
  private updateMeteors(dt: number) {
    const g = this.game;
    const live = (g.phase === "playing" || g.phase === "rush" || g.phase === "ready") && !this.showcaseKind;
    this.meteorT -= dt;
    if (live && this.meteorT <= 0 && this.meteors.length < 3) {
      this.meteorT = 2.5 + Math.random() * 4.5;
      const side = Math.random() < 0.5 ? -1 : 1;
      const m = buildMeteor(0.32 + Math.random() * 0.18);
      // 운석은 -x로 떨어지게 만들어져 있다: 왼쪽에 떨어질 것은 좌우를 뒤집어 +x로 떨어뜨린다
      m.root.scale.x = side < 0 ? -1 : 1;
      const landX = side * (1.3 + Math.random() * 0.9); // 줄 옆 인도(건물 벽 안쪽)
      // 카메라가 줄을 내려다봐 높은 하늘은 안 보인다: 화면 위 끝 바로 위에서 떨어뜨려 떨어지는 모습이 0.7초쯤 보이게
      const sx = landX + side * 1.4;
      m.root.position.set(sx, 5.5, this.pz - 2 - Math.random() * 7);
      this.scene.add(m.root);
      this.meteors.push({ m, v: new THREE.Vector3(-side * 1.4, -5.5, 0) });
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const it = this.meteors[i];
      it.m.root.position.addScaledVector(it.v, dt);
      it.m.update(dt);
      if (it.m.root.position.y <= 0.1) {
        const q = it.m.root.position;
        for (let j = 0; j < 7; j++) this.spawnPuff(q.x, 0.15, q.z, (Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2.4, j % 2 ? 0xffa24a : 0x8a7a6a);
        if (Math.abs(q.z - this.pz) < 10) this.shake = Math.max(this.shake, 0.07);
        it.m.dispose();
        this.meteors.splice(i, 1);
      }
    }
  }

  /** 발밑 안개·흙먼지 한 덩이(어깨빵 흙먼지와 같은 묶음을 돌려 쓴다) */
  private spawnPuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number) {
    const p = this.dashPuffs.find((q) => q.t >= 1);
    if (!p) return;
    p.t = 0;
    p.m.position.set(x, y, z);
    p.v.set(vx, vy, vz);
    (p.m.material as THREE.MeshBasicMaterial).color.setHex(color);
  }

  /** 소매치기: 초록 틈 옆, 기다리는 쪽에 서서 손을 비비며 플레이어를 쳐다본다. 머리 위에 경고판 */
  private syncThieves(dt: number) {
    const g = this.game;
    const hide = this.sc > 0.02;
    for (const gap of g.gaps) {
      if (!gap.thief) continue;
      let th = this.thieves.get(gap.id);
      if (!th) {
        const rig = buildCharacter(THIEF_LOOK, THIEF_TOPS, undefined, { angry: true });
        this.scene.add(rig.root);
        const warn = new THREE.Sprite(THIEF_WARN_MAT);
        warn.renderOrder = 31;
        this.scene.add(warn);
        th = { rig, warn, dir: gap.thief === "left" ? -1 : 1 };
        this.thieves.set(gap.id, th);
      }
      const z = slotZ(gap.slot);
      const open = Math.min(1, gap.age / TUNING.gapOpenSec);
      const ease = 1 - (1 - open) * (1 - open);
      th.dir = gap.thief === "left" ? -1 : 1;
      const { rig, warn, dir } = th;
      rig.root.visible = warn.visible = !hide;
      // 줄 옆에 비켜 서서 카메라(플레이어) 쪽을 비스듬히 본다
      rig.root.position.set(dir * (0.9 + 0.25 * (1 - ease)), 0, z + 0.15);
      rig.root.rotation.y = dir < 0 ? -Math.PI * 0.75 : Math.PI * 0.75;
      // 두 손을 앞으로 모아 비빈다
      const rub = Math.sin(this.time * 18) * 0.25;
      rig.armL.rotation.set(-1.1 + rub, 0, -0.35);
      rig.armR.rotation.set(-1.1 - rub, 0, 0.35);
      rig.body.position.y = Math.abs(Math.sin(this.time * 6)) * 0.03;
      tickRig(rig, dt);
      const bob = Math.sin(this.time * 6) * 0.05;
      warn.position.set(dir * 0.9, 2.25 + bob, z + 0.15);
      const pulse = 1 + Math.max(0, Math.sin(this.time * 9)) * 0.12;
      warn.scale.set(0.95 * ease * pulse, 0.83 * ease * pulse, 1);
    }
    // 틈이 사라진 소매치기는 옆으로 달아난다
    for (const id of [...this.thieves.keys()]) if (!g.gaps.some((x) => x.id === id)) this.fleeFrom(id, false);
    for (const f of this.fleeing) {
      f.t += dt;
      const speed = f.got ? 5 : 3;
      f.rig.root.position.x += f.dir * speed * dt;
      f.rig.root.rotation.y = f.dir < 0 ? -Math.PI / 2 : Math.PI / 2;
      this.animateWalk(f.rig, true, f.got ? 1.8 : 1.2);
      tickRig(f.rig, dt);
      f.warn.position.x = f.rig.root.position.x;
      f.warn.scale.multiplyScalar(Math.max(0, 1 - dt * 5));
    }
    this.fleeing = this.fleeing.filter((f) => {
      if (f.t < 0.9) return true;
      this.release(f.rig);
      this.scene.remove(f.warn);
      return false;
    });
  }

  private fleeFrom(id: number, got: boolean) {
    const th = this.thieves.get(id);
    if (!th) return;
    this.thieves.delete(id);
    if (got) setExpression(th.rig, "happy", 1);
    this.fleeing.push({ ...th, t: 0, got });
  }

  /** 분노한 추격 군중: 새치기할수록 길어지고, 눈치 바가 찰수록 다가온다. 화면 하단 영역에만 보인다. */
  private syncCrowd(dt: number) {
    const g = this.game;
    // 화면에 세우는 군중은 4명까지. 규칙상 군중 수(g.crowd)는 그대로다
    const want = Math.min(4, g.crowd);
    while (this.crowd.length < want) {
      const i = this.crowd.length;
      const look = {
        hair: (i * 5) % 10,
        top: (i * 3) % 10,
        bottom: i % 4,
        skin: (i * 2) % 5,
        hairColor: (i * 7) % 12,
        topColor: (i * 3) % 16,
        bottomColor: (i * 5) % 14,
        height: 1,
      };
      const rig = buildCharacter(look, this.theme.topColors, undefined, { angry: true, soul: this.uw });
      this.scene.add(rig.root);
      // 가운데 줄(플레이어 바로 뒤)은 비워 둔다: 카메라와 플레이어 사이를 막지 않고 양옆에서 몰려든다
      const row = i < 4 ? 0 : 1;
      rig.root.scale.setScalar(0.85);
      // 발밑 그림자는 화면 밖이라 그리지 않는다
      rig.blob.visible = false;
      // 군중은 뒤통수만 보이므로 얼굴 메시도 끈다(공유 카드에서 돌려세울 때만 다시 켠다)
      hideFace(rig);
      const anger = new THREE.Sprite(ANGER_MAT);
      anger.renderOrder = 30;
      anger.position.set(0.22, 1.42, 0);
      rig.root.add(anger);
      this.crowd.push({ rig, phase: Math.random() * 6, ox: [-0.74, 0.74, -1.28, 1.28, -0.42, 0.42][i] ?? 0, row, anger });
    }
    while (this.crowd.length > want) {
      const c = this.crowd.pop()!;
      this.release(c.rig);
    }
    // 첫 새치기 뒤로는 군중 머리가 화면 맨 아래에 살짝 보이고, 눈치가 찰수록 다가온다
    const over = g.phase === "over" && g.overReason === "nunchi";
    const target = over ? 1.15 : g.nunchiActive ? g.nunchi : 0;
    this.crowdNear += (target - this.crowdNear) * Math.min(1, dt * 6);
    // 플레이어 뒤 거리: 2.6이면 화면 밖, 1.45면 화면 맨 아래에 머리끝만, 0.6이면 바로 뒤에 바짝
    const wantDist = g.nunchiActive || over ? 1.3 - 0.72 * this.crowdNear : 2.6;
    this.crowdDist += (wantDist - this.crowdDist) * Math.min(1, dt * 4);
    const dist = this.crowdDist;
    for (const c of this.crowd) {
      // 다가오면 카메라에 붙어 크게 보이므로 가까운 모델, 물러나 있으면(화면 끝) 중간 모델
      setLod(c.rig, dist < 1.1 ? 0 : 1);
      c.phase += dt * (6 + this.crowdNear * 8);
      const jump = Math.abs(Math.sin(c.phase)) * (0.08 + this.crowdNear * 0.15);
      c.rig.root.position.set(c.ox, jump, this.camZ + dist + c.row * 0.7);
      if (c.rig.soul) floatRig(c.rig, jump + SOUL_FLOAT);
      this.animateWalk(c.rig, true, 1.2);
      // 주먹을 머리 위로 흔든다
      c.rig.armL.rotation.set(0, 0, -2.5 - Math.sin(c.phase * 1.3) * 0.35);
      c.rig.armR.rotation.set(0, 0, 2.5 + Math.sin(c.phase * 1.1) * 0.35);
      // 분노 마크가 맥박치듯 커졌다 작아진다
      const beat = Math.max(0, Math.sin(c.phase * 0.9));
      c.anger.scale.setScalar(0.26 + beat * beat * 0.1 + this.crowdNear * 0.06);
      tickRig(c.rig, dt);
    }
  }

  private dropBird(b: Bird) {
    this.scene.remove(b.obj);
    this.birdPool.push({ obj: b.obj, wings: b.wings });
  }

  private updateBirds(dt: number) {
    for (const b of this.birds) {
      b.t += dt;
      const k = Math.min(1, b.t / BIRD_SEC);
      // 사람들 머리 위를 일정한 속도로 스쳐 지나간다(지나가는 순서대로 고개가 돌아간다)
      b.obj.position.set(b.x + Math.sin(b.t * 7) * 0.08, 1.5 + Math.sin(Math.PI * k) * 0.5 + Math.sin(b.t * 14) * 0.05, b.z0 + (b.z1 - b.z0) * k);
      const flap = Math.sin(b.t * 34) * 0.9;
      b.wings[0].rotation.z = flap;
      b.wings[1].rotation.z = -flap;
      b.obj.rotation.z = (b.x < 0 ? 1 : -1) * 0.15;
      b.obj.scale.setScalar(1.8 * Math.min(1, b.t * 6) * (k > 0.88 ? (1 - k) / 0.12 : 1));
    }
    this.birds = this.birds.filter((b) => {
      if (b.t < BIRD_SEC) return true;
      this.dropBird(b);
      return false;
    });
  }

  private updateFlyers(dt: number) {
    for (const f of this.flyers) {
      f.t += dt;
      f.v.y -= 14 * dt;
      f.rig.root.position.addScaledVector(f.v, dt);
      f.rig.root.rotation.x += f.spin.x * dt;
      f.rig.root.rotation.z += f.spin.z * dt;
      f.rig.root.scale.setScalar(Math.max(0.01, 1 - Math.max(0, f.t - 0.45) / 0.45));
    }
    this.flyers = this.flyers.filter((f) => {
      if (f.t > 0.9) {
        this.release(f.rig);
        return false;
      }
      return true;
    });
  }

  private buildDashFx() {
    const lineGeo = new THREE.BoxGeometry(0.09, 0.09, 2.2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff7a00 : 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
      m.visible = false;
      m.renderOrder = 5;
      this.scene.add(m);
      const side = i % 2 === 0 ? -1 : 1;
      this.dashLines.push({ m, x: side * (0.45 + Math.random() * 0.6), y: 0.25 + Math.random() * 1.3, off: Math.random(), speed: 2.2 + Math.random() * 1.6 });
    }
    const puffGeo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xcdb68e, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      this.scene.add(m);
      this.dashPuffs.push({ m, v: new THREE.Vector3(), t: 1 });
    }
    const ringGeo = new THREE.RingGeometry(0.62, 0.8, 36);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: i ? 0xffffff : 0xffd23f, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
      m.visible = false;
      m.renderOrder = 6;
      this.scene.add(m);
      this.dashRings.push(m);
    }
  }
  private startDashFx() {
    this.shoveT = 0;
    this.shoving = true;
    this.puffAcc = 0;
  }
  private updateDashFx(dt: number) {
    const active = this.shoveT < SHOVE_FX_SEC;
    if (active) this.shoveT += dt;
    const t = this.shoveT;
    const fade = Math.max(0, 1 - t / SHOVE_FX_SEC);
    // 속도선: 플레이어 양옆을 앞에서 뒤로 빠르게 스쳐 간다
    for (const l of this.dashLines) {
      const on = active && t < SHOVE_FX_SEC * 0.8;
      l.m.visible = on;
      if (!on) continue;
      l.off = (l.off + dt * l.speed) % 1;
      l.m.position.set(this.px + l.x, l.y, this.pz - 2.2 + l.off * 4.4);
      (l.m.material as THREE.MeshBasicMaterial).opacity = fade * Math.min(1, Math.sin(Math.PI * l.off) * 2);
    }
    // 흙먼지: 달리는 동안 발밑에서 뒤로 뭉게뭉게 퍼진다
    if (active && this.shoving) {
      this.puffAcc += dt * 60;
      while (this.puffAcc >= 1) {
        this.puffAcc--;
        const p = this.dashPuffs.find((q) => q.t >= 1);
        if (!p) break;
        p.t = 0;
        (p.m.material as THREE.MeshBasicMaterial).color.setHex(0xcdb68e);
        p.m.position.set(this.px + (Math.random() - 0.5) * 0.5, 0.08, this.pz + 0.15);
        p.v.set((Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 0.9, 1.6 + Math.random() * 1.6);
      }
    }
    for (const p of this.dashPuffs) {
      if (p.t >= 1) {
        p.m.visible = false;
        continue;
      }
      p.t = Math.min(1, p.t + dt / 0.5);
      p.m.visible = p.t < 1;
      p.m.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(Math.pow(0.05, dt));
      p.m.scale.setScalar(0.08 + p.t * 0.26);
      (p.m.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - p.t);
    }
    // 충격파: 앞을 향해 고리 두 개가 차례로 퍼진다
    this.dashRings.forEach((m, i) => {
      const rt = (t - i * 0.09) / 0.32;
      const on = active && rt > 0 && rt < 1;
      m.visible = on;
      if (!on) return;
      m.position.set(this.px, 0.85, this.pz - 0.8 - rt * 0.9);
      m.scale.setScalar(0.35 + rt * 1.5);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - rt);
    });
  }

  private sparkV: number[] = [];
  private sparkT = 0;
  private burst(color: number, rainbow = false) {
    this.sparkRainbow = rainbow;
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
    if (this.sparkRainbow) mat.color.setHSL((this.time * 3) % 1, 1, 0.6);
    const pos = this.sparkles.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      this.sparkV[i * 3 + 1] -= 9 * dt;
      pos.setXYZ(i, pos.getX(i) + this.sparkV[i * 3] * dt, pos.getY(i) + this.sparkV[i * 3 + 1] * dt, pos.getZ(i) + this.sparkV[i * 3 + 2] * dt);
    }
    pos.needsUpdate = true;
  }

  /** 화면 좌표(0..1)로 투영: 말풍선 배치용 */
  project(slot: number, y = 1.5): { x: number; y: number } {
    const v = tmpV.set(0, y, slotZ(slot)).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }
  /**
   * 카메라가 플레이어를 다 따라온 뒤의 화면 좌표(0..1). 게임 카메라는 플레이어 기준으로 늘 같은 자리에 오므로
   * 새치기 직후(카메라가 아직 따라오기 전)에도 착지한 플레이어 머리 위 자리를 미리 알 수 있다
   */
  restScreen(y = 1.6): { x: number; y: number } {
    const cam = this.camera.clone();
    cam.position.set(0, this.cam.y, this.cam.back);
    cam.lookAt(0, this.cam.lookY, -this.cam.ahead);
    cam.updateMatrixWorld();
    const v = new THREE.Vector3(0, y, 0).project(cam);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /**
   * 공유 카드용 장면 캡처: 돌아선 플레이어 뒤로 화난 군중이 주먹을 흔드는 모습을 렌더링해 캔버스로 돌려준다.
   * 게임 캔버스를 잠깐 그 크기로 바꿔 그린 뒤 바로 복사하고 되돌린다
   */
  snapshot(w: number, h: number): HTMLCanvasElement {
    const r = this.renderer;
    const size = r.getSize(new THREE.Vector2());
    const ratio = r.getPixelRatio();
    const cam = new THREE.PerspectiveCamera(36, w / h, 0.1, 80);
    const z = this.pz;
    const px = this.player.root.position.x;
    cam.position.set(px, 1.45, z + 4.6);
    cam.lookAt(px, 0.72, z - 0.6);
    // 군중을 플레이어 뒤(줄 쪽)로 옮겨 카메라를 보게 세운다
    const saved = this.crowd.map((c) => ({ p: c.rig.root.position.clone(), r: c.rig.root.rotation.y, v: c.rig.root.visible }));
    const lineVis: [THREE.Object3D, boolean][] = [];
    for (const v of this.views.values()) {
      if (v.z > z - SP * 3.5) {
        lineVis.push([v.rig.root, v.rig.root.visible]);
        v.rig.root.visible = false;
      }
    }
    const slots = [
      [-0.62, -1.15],
      [0.62, -1.15],
      [0, -1.6],
      [-1.15, -1.75],
      [1.15, -1.75],
      [-0.4, -2.3],
    ];
    this.crowd.forEach((c, i) => {
      const [x, dz] = slots[i] ?? [0, -2.6];
      c.rig.root.visible = true;
      c.rig.root.position.set(px + x, 0.05, z + dz);
      c.rig.root.rotation.y = Math.PI;
      c.rig.headPivot.rotation.set(-0.05, 0, 0);
      setExpression(c.rig, "angry");
      setLod(c.rig, 0);
    });
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    if (!this.shadowRest) r.shadowMap.needsUpdate = true;
    r.render(this.scene, cam);
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    out.getContext("2d")!.drawImage(r.domElement, 0, 0, w, h);
    r.setPixelRatio(ratio);
    r.setSize(size.x, size.y, false);
    this.crowd.forEach((c, i) => {
      c.rig.root.position.copy(saved[i].p);
      c.rig.root.rotation.y = saved[i].r;
      c.rig.root.visible = saved[i].v;
      hideFace(c.rig);
    });
    for (const [o, vis] of lineVis) o.visible = vis;
    r.render(this.scene, this.camera);
    return out;
  }

  playerScreen(): { x: number; y: number } {
    const v = tmpV.set(this.px, 0.5, this.pz).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  render() {
    this.uploadWarm();
    if (this.trip) {
      const cam = this.trip.camera;
      if (cam.aspect !== this.camera.aspect) {
        cam.aspect = this.camera.aspect;
        cam.updateProjectionMatrix();
      }
      this.renderer.render(this.trip.scene, cam);
      return;
    }
    this.followSun();
    // 호롱불 빛은 이번 프레임 뼈대 위치에서 잡는다: 장면 행렬을 먼저 갱신하고 렌더러가 다시 갱신하지 않게 한다
    this.scene.updateMatrixWorld();
    this.syncLampGlow();
    this.scene.matrixWorldAutoUpdate = false;
    if (!this.shadowRest && this.shadowTick++ % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    if (this.bloomOn && this.bloomScene && !this.bloomRest && this.bloom) this.bloom.render();
    else this.renderer.render(this.scene, this.camera);
    this.scene.matrixWorldAutoUpdate = true;
  }
}
