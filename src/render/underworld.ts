import * as THREE from "three";
import { toon } from "./characters";
import { BLOCK, FONT, GEO, LANE, basic, bench, canvasTex, fitText, glow, hex, put, rrect, shade, stanchions, toonMap, type SceneLight, type Style } from "./scenery";

/**
 * 2스테이지 저승 배경 세 줄.
 * - 삼도천 다리(styx): 검은 강물 위 붉은 난간 나무다리. 난간마다 연등, 물 위에 연꽃등·나룻배·물안개, 블록 7개마다 홍살문
 * - 염라 심판정(yeomra): 붉은 기둥·단청 들보·창호지 불빛 벽·번(깃발), 북·업경대·향로·명부 책상
 * - 환생 접수처(rebirth): 청록 대리석 홀·접수 창구 번호판·번호표 발급기·맹파탕 솥, 블록 7개마다 윤회문
 *
 * 조명은 늘 밤이다(새 조명 없이 안개·반구광·emissive·가산 혼합 빛 판으로 분위기를 낸다).
 * 빛 번짐 판은 블록 안에서 재질별로 합쳐져 블록마다 그리기 호출 몇 개로 끝난다.
 *
 * scenery.ts와 서로 가져다 쓰므로, 이 파일의 최상위 코드에서는 scenery 값을 쓰지 않는다(함수 안에서만).
 */

export type UwKind = "styx" | "yeomra" | "rebirth";

export interface UwTex {
  deck?: THREE.CanvasTexture;
  plaque?: THREE.CanvasTexture;
  wall?: THREE.CanvasTexture;
  beam?: THREE.CanvasTexture;
  banners?: THREE.CanvasTexture[];
  drum?: THREE.CanvasTexture;
  mirror?: THREE.CanvasTexture;
  scroll?: THREE.CanvasTexture;
  halls?: THREE.CanvasTexture[];
  led?: THREE.CanvasTexture;
  mengpo?: THREE.CanvasTexture;
  ticket?: THREE.CanvasTexture;
  portal?: THREE.CanvasTexture;
}

/** 카메라 쪽(뒤 위)을 보도록 눕힌 각도: 빛 번짐 판이 납작해 보이지 않게 */
const CAM_TILT = -0.62;
/** 연등 색(빨강·주황·분홍) */
const LOTUS = [0xff5546, 0xffa04a, 0xff7ab0];

// ───────── 조명·스타일 ─────────

export function uwLight(id: UwKind): SceneLight {
  if (id === "yeomra") {
    // 붉은 횃불빛과 차가운 보랏빛 보조광이 엇갈린다
    return { hemiSky: 0xffc6b4, hemiGround: 0x4a1a2c, hemi: 1.42, sun: 0.85, sunColor: 0xffb878, fill: 0.85, fillColor: 0xb4a8ff, fog: 0x2a0e1e, fogNear: 9, fogFar: 23, exposure: 1, glow: 3 };
  }
  if (id === "rebirth") {
    return { hemiSky: 0xbaf2ff, hemiGround: 0x2a3a5c, hemi: 1.5, sun: 0.8, sunColor: 0xdcfff4, fill: 0.8, fillColor: 0xffd6f0, fog: 0x0e2632, fogNear: 9, fogFar: 23, exposure: 1, glow: 3 };
  }
  return { hemiSky: 0xaab6f2, hemiGround: 0x3a2c58, hemi: 1.5, sun: 0.72, sunColor: 0xc8d4ff, fill: 0.82, fillColor: 0xd8c8ff, fog: 0x151a3a, fogNear: 9, fogFar: 23, exposure: 1, glow: 3 };
}

export function uwStyle(id: UwKind, light: SceneLight): Style {
  const base = { kind: "uw" as const, uw: id, night: true, window: "none" as const, light, walls: [0x2a2440], awnings: [0xb8302a] };
  if (id === "yeomra") {
    return {
      ...base,
      ground: "court",
      lane: 0x8e1c26,
      laneEdge: 0xd9a441,
      side: 0x3a2228,
      sideLine: 0x281418,
      spot: 0xffc85a,
      trims: [0xb3262b, 0xd9a441, 0x2f7a6a],
      names: ["염라대왕", "명부전", "업경대"],
      belt: 0xb3262b,
      particles: { shape: "wisp", colors: [0xff9a4a, 0xffd36a, 0xff6a3a], size: 0.13, fall: -0.42, sway: 0.5 },
    };
  }
  if (id === "rebirth") {
    return {
      ...base,
      ground: "hall",
      lane: 0x4a3c8a,
      laneEdge: 0xf6d36a,
      side: 0x1c3e4c,
      sideLine: 0x15303c,
      spot: 0x7af0d8,
      trims: [0x5ad0c8, 0xf6d36a, 0xb48cf0],
      names: ["환생 접수처", "윤회문"],
      belt: 0x7a5ad8,
      particles: { shape: "wisp", colors: [0xfff3c0, 0x9ff0e0, 0xffc8e8], size: 0.17, fall: -0.16, sway: 0.45 },
    };
  }
  return {
    ...base,
    ground: "water",
    lane: 0x5a3a2e,
    laneEdge: 0x8a2a26,
    side: 0x0f1636,
    sideLine: 0x1c2a5a,
    spot: 0x8fe3c0,
    trims: [0xb8302a, 0xd9a441, 0x3a6a8a],
    names: ["삼도천"],
    belt: 0xb8302a,
    particles: { shape: "wisp", colors: [0x8fe8ff, 0xb8fff0, 0xc8b8ff], size: 0.21, fall: -0.22, sway: 0.6 },
  };
}

// ───────── 텍스처 ─────────

/** 칸마다 붙은 "여기 서세요" 발자국(1스테이지와 같은 모양, 색만 테마에 맞춘다) */
function footSpot(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: number) {
  x.save();
  x.translate(cx, cy);
  x.fillStyle = hex(color);
  x.globalAlpha = 0.42;
  x.beginPath();
  x.arc(0, 0, r, 0, Math.PI * 2);
  x.fill();
  x.globalAlpha = 0.85;
  x.fillStyle = "#ffffff";
  const k = r / 23;
  for (const sx of [-1, 1]) {
    x.beginPath();
    x.ellipse(sx * 7 * k, 3 * k, 5.5 * k, 9 * k, sx * 0.15, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.arc(sx * 7.5 * k, -10 * k, 3.6 * k, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
}

/** 구름무늬(소용돌이 세 개) */
function cloudSwirl(x: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  x.beginPath();
  for (const [dx, dy, r] of [[-0.9, 0.1, 0.55], [0, -0.25, 0.7], [0.9, 0.1, 0.55]] as const) {
    const ox = cx + dx * s;
    const oy = cy + dy * s;
    const rr = r * s;
    x.moveTo(ox + rr, oy);
    for (let a = 0; a < Math.PI * 3.2; a += 0.25) {
      const k = rr * (1 - a / (Math.PI * 3.6));
      x.lineTo(ox + Math.cos(a) * k, oy + Math.sin(a) * k);
    }
  }
  x.stroke();
}

/** 다리 상판: 가로로 놓인 나무 판자(블록 하나 길이), 칸 자리에 발자국 */
function deckTexture(): THREE.CanvasTexture {
  const PX = 100;
  const W = Math.round(3.1 * PX);
  const H = Math.round(BLOCK * PX);
  return canvasTex(W, H, (x) => {
    let s = 7;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const plank = H / 10;
    for (let k = 0; k < 10; k++) {
      const y = k * plank;
      x.fillStyle = hex(shade(0x6a4232, (r() - 0.5) * 0.16));
      x.fillRect(0, y, W, plank);
      // 나뭇결
      x.strokeStyle = "rgba(40,20,14,0.28)";
      x.lineWidth = 1.5;
      for (let g = 0; g < 4; g++) {
        const gy = y + 4 + r() * (plank - 8);
        x.beginPath();
        x.moveTo(0, gy);
        x.bezierCurveTo(W * 0.3, gy + (r() - 0.5) * 5, W * 0.6, gy + (r() - 0.5) * 5, W, gy + (r() - 0.5) * 3);
        x.stroke();
      }
      // 판자 틈 + 양 끝 못
      x.fillStyle = "rgba(20,10,8,0.75)";
      x.fillRect(0, y, W, 2.5);
      x.fillStyle = "#2a1a14";
      for (const nx of [14, W - 14]) {
        x.beginPath();
        x.arc(nx, y + plank / 2, 3, 0, Math.PI * 2);
        x.fill();
      }
    }
    // 가운데가 닳아 밝은 길(많은 영혼이 지나갔다)
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, "rgba(255,230,200,0)");
    g.addColorStop(0.5, "rgba(255,230,200,0.13)");
    g.addColorStop(1, "rgba(255,230,200,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    // 칸 자리: 블록 가운데와 양 끝(반씩)
    for (const cy of [0, H / 2, H]) footSpot(x, W / 2, cy, 0.36 * PX, 0x8fe3c0);
  });
}

/** 세로로 쓴 현판(검은 판 + 금 테두리 + 금 글씨) */
function plaqueTexture(text: string, w = 128, h = 360, bg = "#241418", fg = "#f2c862"): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#6a3a1e";
    rrect(x, 0, 0, w, h, 12);
    x.fill();
    x.fillStyle = bg;
    rrect(x, 10, 10, w - 20, h - 20, 8);
    x.fill();
    x.strokeStyle = fg;
    x.lineWidth = 4;
    rrect(x, 18, 18, w - 36, h - 36, 6);
    x.stroke();
    x.fillStyle = fg;
    x.textAlign = "center";
    x.textBaseline = "middle";
    const chars = [...text];
    const step = (h - 70) / chars.length;
    x.font = `700 ${Math.min(76, step * 0.86)}px ${FONT}`;
    chars.forEach((c, i) => x.fillText(c, w / 2, 36 + step * (i + 0.5)));
  });
}

/** 가로 현판 */
function boardTexture(text: string, sub: string, w = 512, h = 176, bg = "#241418", fg = "#f2c862"): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#6a3a1e";
    rrect(x, 0, 0, w, h, 16);
    x.fill();
    x.fillStyle = bg;
    rrect(x, 12, 12, w - 24, h - 24, 10);
    x.fill();
    x.strokeStyle = fg;
    x.lineWidth = 4;
    rrect(x, 22, 22, w - 44, h - 44, 8);
    x.stroke();
    x.fillStyle = fg;
    x.textAlign = "center";
    x.textBaseline = "middle";
    fitText(x, text, w * 0.8, sub ? h * 0.42 : h * 0.5);
    x.fillText(text, w / 2, sub ? h * 0.42 : h / 2 + 4);
    if (sub) {
      x.globalAlpha = 0.85;
      fitText(x, sub, w * 0.74, h * 0.2, 600);
      x.fillText(sub, w / 2, h * 0.73);
      x.globalAlpha = 1;
    }
  });
}

/** 단청 들보: 청록 바탕에 붉은 꽃무늬·흰 테두리가 되풀이된다 */
function beamTexture(): THREE.CanvasTexture {
  return canvasTex(
    256,
    64,
    (x) => {
      x.fillStyle = "#2f7a6a";
      x.fillRect(0, 0, 256, 64);
      x.fillStyle = "#c8283a";
      x.fillRect(0, 0, 256, 7);
      x.fillRect(0, 57, 256, 7);
      x.fillStyle = "#f4efe0";
      x.fillRect(0, 7, 256, 3);
      x.fillRect(0, 54, 256, 3);
      for (let cx = 32; cx < 256; cx += 64) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          x.fillStyle = k % 2 ? "#3f8fd0" : "#f2a03a";
          x.beginPath();
          x.ellipse(cx + Math.cos(a) * 12, 32 + Math.sin(a) * 12, 8, 5, a, 0, Math.PI * 2);
          x.fill();
        }
        x.fillStyle = "#f4efe0";
        x.beginPath();
        x.arc(cx, 32, 9, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = "#c8283a";
        x.beginPath();
        x.arc(cx, 32, 5, 0, Math.PI * 2);
        x.fill();
      }
    },
    true,
  );
}

/** 심판정 벽: 단청 띠 아래 빛나는 창호지 문 두 짝, 아래는 나무 판벽 */
function courtWallTexture(): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * 3.5) / BLOCK);
  return canvasTex(W, H, (x) => {
    x.fillStyle = "#3a1a1c";
    x.fillRect(0, 0, W, H);
    // 위 단청 띠
    x.fillStyle = "#2f7a6a";
    x.fillRect(0, 0, W, 34);
    x.fillStyle = "#c8283a";
    x.fillRect(0, 34, W, 8);
    for (let cx = 20; cx < W; cx += 40) {
      x.fillStyle = "#f2a03a";
      x.beginPath();
      x.arc(cx, 17, 9, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#f4efe0";
      x.beginPath();
      x.arc(cx, 17, 4, 0, Math.PI * 2);
      x.fill();
    }
    // 창호 문 두 짝
    const dw = W * 0.38;
    const dTop = 70;
    const dH = H * 0.56;
    for (const dx of [W * 0.07, W * 0.55]) {
      x.fillStyle = "#1e0c0e";
      x.fillRect(dx - 6, dTop - 6, dw + 12, dH + 12);
      const g = x.createLinearGradient(0, dTop, 0, dTop + dH);
      g.addColorStop(0, "#ffe7b0");
      g.addColorStop(1, "#ffb066");
      x.fillStyle = g;
      x.fillRect(dx, dTop, dw, dH);
      // 띠살 무늬: 가로 세로 격자 + 가운데 띠
      x.strokeStyle = "#5a2a1a";
      x.lineWidth = 3;
      for (let gx = dx + dw / 6; gx < dx + dw - 2; gx += dw / 6) {
        x.beginPath();
        x.moveTo(gx, dTop);
        x.lineTo(gx, dTop + dH);
        x.stroke();
      }
      for (let gy = dTop + dH / 10; gy < dTop + dH - 2; gy += dH / 10) {
        x.beginPath();
        x.moveTo(dx, gy);
        x.lineTo(dx + dw, gy);
        x.stroke();
      }
      x.lineWidth = 6;
      x.strokeRect(dx, dTop + dH * 0.45, dw, dH * 0.1);
      // 문 너머 그림자(누군가 서성인다)
      x.fillStyle = "rgba(90,40,30,0.28)";
      x.beginPath();
      x.ellipse(dx + dw * 0.5, dTop + dH * 0.32, dw * 0.16, dH * 0.12, 0, 0, Math.PI * 2);
      x.fill();
      x.fillRect(dx + dw * 0.32, dTop + dH * 0.4, dw * 0.36, dH * 0.6);
    }
    // 아래 판벽
    x.fillStyle = "#4a2224";
    x.fillRect(0, dTop + dH + 14, W, H - dTop - dH - 14);
    x.strokeStyle = "#2a1012";
    x.lineWidth = 4;
    for (let px = 0; px < W; px += W / 4) x.strokeRect(px + 6, dTop + dH + 22, W / 4 - 12, H - dTop - dH - 34);
  });
}

/** 번(긴 깃발): 아래가 제비 꼬리처럼 갈라진 천에 큰 글자 하나 */
function bannerTexture(ch: string, dark: boolean): THREE.CanvasTexture {
  return canvasTex(128, 400, (x) => {
    x.clearRect(0, 0, 128, 400);
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(128, 0);
    x.lineTo(128, 400);
    x.lineTo(64, 340);
    x.lineTo(0, 400);
    x.closePath();
    x.fillStyle = dark ? "#1c1418" : "#9a1c26";
    x.fill();
    x.strokeStyle = "#e2b04a";
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(12, 8);
    x.lineTo(116, 8);
    x.lineTo(116, 370);
    x.lineTo(64, 320);
    x.lineTo(12, 370);
    x.closePath();
    x.stroke();
    x.fillStyle = "#e2b04a";
    x.fillRect(0, 0, 128, 22);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `700 84px ${FONT}`;
    x.fillStyle = dark ? "#e2b04a" : "#fff1d8";
    x.fillText(ch, 64, 150);
    // 아래 구름무늬
    x.strokeStyle = dark ? "rgba(226,176,74,0.6)" : "rgba(255,241,216,0.6)";
    x.lineWidth = 4;
    cloudSwirl(x, 64, 250, 22);
  });
}

/** 북 가죽: 크림 바탕 + 삼태극 + 금 징 테두리 */
function drumTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.fillStyle = "#8e1c24";
    x.beginPath();
    x.arc(128, 128, 126, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#f4e6c6";
    x.beginPath();
    x.arc(128, 128, 104, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#e2b04a";
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      x.beginPath();
      x.arc(128 + Math.cos(a) * 115, 128 + Math.sin(a) * 115, 6, 0, Math.PI * 2);
      x.fill();
    }
    // 삼태극: 세 개의 쉼표 모양 소용돌이
    const cols = ["#c8283a", "#2e5fb8", "#f2c230"];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      x.fillStyle = cols[k];
      x.beginPath();
      x.arc(128, 128, 70, a, a + (Math.PI * 2) / 3);
      x.arc(128 + Math.cos(a + 2.1) * 35, 128 + Math.sin(a + 2.1) * 35, 35, a + 2.1 + Math.PI, a + 2.1, true);
      x.arc(128 + Math.cos(a) * 35, 128 + Math.sin(a) * 35, 35, a, a + Math.PI);
      x.closePath();
      x.fill();
    }
  });
}

/** 업경대 거울: 청록 빛이 소용돌이친다 */
function mirrorTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    const g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, "#e8fffb");
    g.addColorStop(0.45, "#7fe3d8");
    g.addColorStop(1, "#1f6a74");
    x.fillStyle = g;
    x.beginPath();
    x.arc(128, 128, 128, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "rgba(255,255,255,0.55)";
    x.lineWidth = 7;
    x.lineCap = "round";
    for (let k = 0; k < 3; k++) {
      x.beginPath();
      for (let a = 0; a < Math.PI * 2.4; a += 0.12) {
        const rr = 18 + a * 15;
        x.lineTo(128 + Math.cos(a + k * 2.1) * rr, 128 + Math.sin(a + k * 2.1) * rr * 0.85);
      }
      x.stroke();
    }
  });
}

/** 펼친 명부: 세로줄 글씨 흉내 + 붉은 도장 */
function scrollTexture(): THREE.CanvasTexture {
  return canvasTex(256, 160, (x) => {
    x.fillStyle = "#f1e4c4";
    x.fillRect(0, 0, 256, 160);
    x.fillStyle = "#8e6a3a";
    x.fillRect(0, 0, 14, 160);
    x.fillRect(242, 0, 14, 160);
    x.fillStyle = "rgba(40,24,20,0.85)";
    let s = 3;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let col = 228; col > 26; col -= 16) {
      let y = 14;
      while (y < 140) {
        const h = 6 + r() * 9;
        x.fillRect(col - 4, y, 8, h);
        y += h + 4;
      }
    }
    x.fillStyle = "#c8283a";
    x.fillRect(30, 108, 30, 30);
    x.fillStyle = "#f1e4c4";
    x.fillRect(36, 114, 18, 4);
    x.fillRect(36, 124, 18, 4);
  });
}

/** 환생 접수처 벽: 안내 포스터 두 장(번갈아 두 가지) */
function hallWallTexture(v: number): THREE.CanvasTexture {
  const W = 320;
  const H = Math.round((W * 3.6) / BLOCK);
  return canvasTex(W, H, (x) => {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1f5462");
    g.addColorStop(1, "#173c48");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    // 대리석 결
    x.strokeStyle = "rgba(200,255,250,0.08)";
    x.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      x.beginPath();
      x.moveTo(0, 40 + k * 70);
      x.bezierCurveTo(W * 0.3, 10 + k * 70, W * 0.6, 90 + k * 70, W, 50 + k * 70);
      x.stroke();
    }
    // 금 테두리 띠
    x.fillStyle = "#e8c35a";
    x.fillRect(0, 18, W, 6);
    x.fillRect(0, H - 60, W, 6);
    const posters =
      v === 0
        ? [
            { t: "다음 생 안내", lines: ["인간계 대기 약 49년", "축생계 바로 입장"], c: "#f6d36a" },
            { t: "번호표 필수", lines: ["번호표 없이", "새치기 금지"], c: "#ff8fa8" },
          ]
        : [
            { t: "맹파탕 안내", lines: ["한 그릇 드시면", "전생은 잊어요"], c: "#9ff0e0" },
            { t: "환생 접수", lines: ["창구에서", "번호를 불러요"], c: "#c8b4ff" },
          ];
    posters.forEach((p, i) => {
      const px = 20 + i * (W / 2);
      const pw = W / 2 - 40;
      const py = 70;
      const ph = H * 0.42;
      x.fillStyle = "#e8c35a";
      rrect(x, px - 5, py - 5, pw + 10, ph + 10, 10);
      x.fill();
      x.fillStyle = "#fbf6ea";
      rrect(x, px, py, pw, ph, 8);
      x.fill();
      x.fillStyle = p.c;
      rrect(x, px, py, pw, 46, 8);
      x.fill();
      x.fillStyle = "#1f2a3a";
      x.textAlign = "center";
      x.textBaseline = "middle";
      fitText(x, p.t, pw - 14, 26);
      x.fillText(p.t, px + pw / 2, py + 24);
      x.fillStyle = "#2a3446";
      p.lines.forEach((l, k) => {
        fitText(x, l, pw - 16, 17, 600);
        x.fillText(l, px + pw / 2, py + 82 + k * 30);
      });
      // 연꽃 그림
      x.fillStyle = p.c;
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k - 2) * 0.42;
        x.beginPath();
        x.ellipse(px + pw / 2 + Math.cos(a) * 16, py + ph - 40 + Math.sin(a) * 16, 9, 18, a + Math.PI / 2, 0, Math.PI * 2);
        x.fill();
      }
    });
    // 아래 걸레받이
    x.fillStyle = "#0f2a34";
    x.fillRect(0, H - 54, W, 54);
  });
}

/** 접수 창구 번호판: 붉은 숫자 '4444번'과 안내 글씨 */
function ledTexture(): THREE.CanvasTexture {
  return canvasTex(256, 96, (x) => {
    x.fillStyle = "#2a2f3a";
    rrect(x, 0, 0, 256, 96, 12);
    x.fill();
    x.fillStyle = "#0c0e14";
    rrect(x, 8, 8, 240, 80, 8);
    x.fill();
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.font = `700 20px ${FONT}`;
    x.fillStyle = "#cfe8ff";
    x.fillText("지금 번호", 20, 30);
    x.textAlign = "right";
    x.font = `700 50px ${FONT}`;
    x.shadowColor = "#ff3b3b";
    x.shadowBlur = 12;
    x.fillStyle = "#ff5a4a";
    x.fillText("4444", 236, 52);
    x.shadowBlur = 0;
    x.textAlign = "left";
    x.font = `600 16px ${FONT}`;
    x.fillStyle = "#8fa0b8";
    x.fillText("창구로 오세요", 20, 66);
  });
}

/** 윤회문 안쪽: 가운데로 빨려 드는 빛 소용돌이(가산 혼합용, 바깥은 투명) */
function portalTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    const g = x.createRadialGradient(128, 128, 4, 128, 128, 128);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(170,255,240,0.55)");
    g.addColorStop(1, "rgba(80,120,255,0.12)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(128, 128, 128, 0, Math.PI * 2);
    x.fill();
    x.lineCap = "round";
    for (let k = 0; k < 5; k++) {
      x.strokeStyle = `rgba(255,255,255,${0.35 + k * 0.08})`;
      x.lineWidth = 6 - k * 0.6;
      x.beginPath();
      for (let a = 0; a < Math.PI * 3; a += 0.1) {
        const rr = 120 - a * 12;
        x.lineTo(128 + Math.cos(a + k * 1.26) * rr, 128 + Math.sin(a + k * 1.26) * rr);
      }
      x.stroke();
    }
  });
}

function* uwTexturesImpl(kind: UwKind): Generator<void, UwTex> {
  if (kind === "styx") {
    const deck = deckTexture();
    yield;
    const plaque = plaqueTexture("삼도천");
    return { deck, plaque };
  }
  if (kind === "yeomra") {
    const wall = courtWallTexture();
    yield;
    const beam = beamTexture();
    const banners = [bannerTexture("업", false), bannerTexture("죄", true), bannerTexture("명", false), bannerTexture("판", true)];
    yield;
    const drum = drumTexture();
    const mirror = mirrorTexture();
    const scroll = scrollTexture();
    yield;
    const plaque = boardTexture("염라대왕", "명부전", 512, 176);
    return { wall, beam, banners, drum, mirror, scroll, plaque };
  }
  const halls = [hallWallTexture(0), hallWallTexture(1)];
  yield;
  const led = ledTexture();
  const mengpo = boardTexture("맹파탕", "한 그릇 드시면 다 잊어요", 384, 150, "#3a2418", "#ffe6b0");
  const ticket = boardTexture("번호표", "뽑고 기다려요", 256, 120, "#14323c", "#9ff0e0");
  yield;
  const plaque = boardTexture("윤회문", "육도로 가는 문", 512, 176, "#1c1a3a", "#f6d36a");
  const portal = portalTexture();
  return { halls, led, mengpo, ticket, plaque, portal };
}

export function* uwTextures(kind: UwKind): Generator<void, UwTex> {
  return yield* uwTexturesImpl(kind);
}

/** 저승 바닥: 강물(삼도천) / 전돌과 붉은 어도(심판정) / 청록 대리석과 보라 대기 카펫(환생 접수처) */
export function uwGroundTexture(st: Style, groundW: number, tile: number): THREE.CanvasTexture {
  const PX = 64;
  const W = groundW * PX;
  const H = Math.round(tile * PX);
  const X = (u: number) => (u + groundW / 2) * PX;
  return canvasTex(
    W,
    H,
    (x) => {
      let s = st.lane >>> 0;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      if (st.uw === "styx") {
        // 검은 강물: 옆으로 길게 늘어진 물결 + 별빛 같은 반짝임
        x.fillStyle = hex(st.side);
        x.fillRect(0, 0, W, H);
        for (let k = 0; k < 340; k++) {
          const px = r() * W;
          const py = r() * H;
          const len = 30 + r() * 120;
          x.strokeStyle = `rgba(${110 + r() * 60},${140 + r() * 60},255,${0.05 + r() * 0.12})`;
          x.lineWidth = 1.5 + r() * 2.5;
          x.beginPath();
          x.moveTo(px, py);
          x.quadraticCurveTo(px + len / 2, py - 3 - r() * 4, px + len, py);
          x.stroke();
        }
        for (let k = 0; k < 90; k++) {
          x.fillStyle = `rgba(200,230,255,${0.25 + r() * 0.4})`;
          x.fillRect(r() * W, r() * H, 2 + r() * 5, 1.5);
        }
        return;
      }
      if (st.uw === "yeomra") {
        // 전돌(어두운 붉은 돌) + 금빛 구름 새김
        x.fillStyle = hex(st.sideLine);
        x.fillRect(0, 0, W, H);
        const t = 0.65 * PX;
        for (let py = 0; py < H; py += t)
          for (let px = 0; px < W; px += t) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.14));
            x.fillRect(px + 2, py + 2, t - 4, t - 4);
          }
        x.strokeStyle = "rgba(217,164,65,0.22)";
        x.lineWidth = 2.5;
        for (let k = 0; k < 14; k++) {
          const left = r() < 0.5;
          cloudSwirl(x, left ? X(-1.9 - r() * 2.5) : X(1.9 + r() * 2.5), r() * H, 12 + r() * 8);
        }
        // 붉은 어도 + 금 테두리
        x.fillStyle = hex(st.lane);
        x.fillRect(X(-LANE + 0.04), 0, (LANE - 0.04) * 2 * PX, H);
        x.fillStyle = hex(st.laneEdge);
        for (const u of [-LANE + 0.1, LANE - 0.1]) x.fillRect(X(u) - 4, 0, 8, H);
        x.fillStyle = "rgba(217,164,65,0.55)";
        for (const u of [-LANE + 0.22, LANE - 0.22]) x.fillRect(X(u) - 1.5, 0, 3, H);
        // 어도 무늬: 금빛 연꽃 점
        x.fillStyle = "rgba(242,200,98,0.35)";
        for (let k = 0; k < 8; k++) {
          const cy = (k + 0.5) * (H / 8);
          for (const u of [-0.55, 0.55]) {
            x.beginPath();
            x.arc(X(u), cy, 5, 0, Math.PI * 2);
            x.fill();
          }
        }
      } else {
        // 청록 대리석 큰 판 + 금 구름무늬
        x.fillStyle = hex(st.sideLine);
        x.fillRect(0, 0, W, H);
        const t = 0.95 * PX;
        for (let py = 0; py < H; py += t)
          for (let px = 0; px < W; px += t) {
            x.fillStyle = hex(shade(st.side, (r() - 0.5) * 0.1));
            x.fillRect(px + 2, py + 2, t - 4, t - 4);
            // 윤이 나는 대각선 반사
            x.fillStyle = "rgba(220,255,250,0.05)";
            x.beginPath();
            x.moveTo(px + t * 0.2, py + 2);
            x.lineTo(px + t * 0.45, py + 2);
            x.lineTo(px + 2, py + t * 0.45);
            x.lineTo(px + 2, py + t * 0.2);
            x.fill();
          }
        x.strokeStyle = "rgba(246,211,106,0.25)";
        x.lineWidth = 2.5;
        for (let k = 0; k < 12; k++) {
          const left = r() < 0.5;
          cloudSwirl(x, left ? X(-1.9 - r() * 2.6) : X(1.9 + r() * 2.6), r() * H, 12 + r() * 8);
        }
        // 보라 대기 카펫 + 흰 점선 + 앞을 가리키는 화살표
        x.fillStyle = hex(st.lane);
        x.fillRect(X(-LANE + 0.04), 0, (LANE - 0.04) * 2 * PX, H);
        x.fillStyle = hex(st.laneEdge);
        for (const u of [-LANE + 0.1, LANE - 0.1]) x.fillRect(X(u) - 3, 0, 6, H);
        x.fillStyle = "rgba(255,255,255,0.7)";
        for (const u of [-LANE + 0.24, LANE - 0.24]) for (let py = 6; py < H; py += 24) x.fillRect(X(u) - 2.5, py, 5, 12);
        x.fillStyle = "rgba(255,255,255,0.16)";
        for (let k = 0; k < 4; k++) {
          const cy = (k + 0.25) * (H / 4);
          for (const u of [-0.7, 0.7]) {
            x.beginPath();
            x.moveTo(X(u), cy - 12);
            x.lineTo(X(u) + 10, cy + 4);
            x.lineTo(X(u) - 10, cy + 4);
            x.closePath();
            x.fill();
          }
        }
      }
      // 칸마다 발자국(줄 칸 간격과 맞는다)
      const slotPx = H / 4;
      for (let k = 0; k <= 4; k++) footSpot(x, X(0), k * slotPx, 0.36 * PX, st.spot);
    },
    true,
  );
}

// ───────── 소품 ─────────

/** 빛 번짐 판(가산 혼합, 카메라 쪽으로 기울임). 같은 색·세기는 블록 안에서 하나로 합쳐진다 */
function glowCard(b: THREE.Group, x: number, y: number, z: number, size: number, color: number, opacity = 0.7) {
  put(b, GEO.plane, basic(color, { map: glow(), additive: true, opacity }), [x, y, z], [size, size, 1], [CAM_TILT, 0, 0]);
}

/** 매다는 둥근 연등(금 뚜껑 + 술) */
function hangLamp(b: THREE.Group, x: number, y: number, z: number, color: number) {
  put(b, GEO.ball, toon(color, shade(color, -0.45)), [x, y, z], [0.15, 0.17, 0.15]);
  const gold = toon(0xd9a441);
  put(b, GEO.cylLo, gold, [x, y + 0.17, z], [0.06, 0.04, 0.06]);
  put(b, GEO.cylLo, gold, [x, y - 0.17, z], [0.06, 0.04, 0.06]);
  put(b, GEO.cone, toon(0xd9343a), [x, y - 0.27, z], [0.04, 0.14, 0.04]);
  glowCard(b, x, y, z + 0.05, 1.3, 0xffa060, 0.62);
}

/** 청사초롱(위 붉은 비단, 아래 푸른 비단) */
function cheongsa(b: THREE.Group, x: number, y: number, z: number) {
  put(b, GEO.cyl, toon(0xc8283a, 0x4a0a10), [x, y + 0.07, z], [0.12, 0.14, 0.12]);
  put(b, GEO.cyl, toon(0x2a4ab8, 0x0a1440), [x, y - 0.07, z], [0.12, 0.14, 0.12]);
  const gold = toon(0xd9a441);
  put(b, GEO.cylLo, gold, [x, y + 0.16, z], [0.13, 0.03, 0.13]);
  put(b, GEO.cylLo, gold, [x, y - 0.16, z], [0.13, 0.03, 0.13]);
  put(b, GEO.cone, toon(0xd9343a), [x, y - 0.26, z], [0.035, 0.12, 0.035]);
  glowCard(b, x, y, z + 0.05, 1.2, 0xffb070, 0.6);
}

/** 물 위에 뜬 연꽃등(연잎 + 꽃잎 여섯 장 + 촛불) */
function lotusFloat(b: THREE.Group, x: number, y: number, z: number, c: number) {
  put(b, GEO.cylLo, toon(0x2f5a46), [x, y, z], [0.28, 0.02, 0.28]);
  const petal = toon(c, shade(c, -0.55));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    put(b, GEO.ballLo, petal, [x + Math.cos(a) * 0.1, y + 0.07, z + Math.sin(a) * 0.1], [0.055, 0.1, 0.04], [Math.sin(a) * 0.55, -a, -Math.cos(a) * 0.55]);
  }
  put(b, GEO.ballLo, toon(0xfff0b0, 0x806020), [x, y + 0.1, z], 0.045);
  glowCard(b, x, y + 0.16, z, 0.95, 0xffc080, 0.55);
}

/** 나룻배와 삿갓 쓴 뱃사공(긴 삿대를 짚고 있다) */
function ferry(b: THREE.Group, x: number, y: number, z: number, s: number) {
  const hull = toon(0x3a2620);
  put(b, GEO.ball, hull, [x, y, z], [0.42, 0.24, 1.15]);
  put(b, GEO.torus, toon(0x5a3a2a), [x, y + 0.2, z], [0.4, 1.12, 1.6], [Math.PI / 2, 0, 0]);
  put(b, GEO.box, toon(0x4a3026), [x, y + 0.18, z - 0.25], [0.6, 0.04, 0.12]);
  // 뱃사공: 짙은 도포 + 삿갓(얼굴은 그늘에 가려 노란 눈만 빛난다)
  const bz = z + 0.55;
  put(b, GEO.cone, toon(0x2a2238), [x, y + 0.6, bz], [0.24, 0.8, 0.24]);
  put(b, GEO.ball, toon(0x1a1622), [x, y + 1.05, bz], 0.14);
  put(b, GEO.cone, toon(0xc8a86a), [x, y + 1.17, bz], [0.32, 0.14, 0.32]);
  for (const dz of [-0.05, 0.05]) put(b, GEO.ballLo, basic(0xfff3a0), [x - s * 0.12, y + 1.04, bz + dz], 0.022);
  put(b, GEO.cylLo, toon(0x6a4a32), [x - s * 0.18, y + 0.85, bz - 0.05], [0.022, 2.2, 0.022], [0.15, 0, s * 0.22]);
  // 뱃머리 등
  put(b, GEO.cylLo, toon(0x2a1a14), [x, y + 0.5, z - 0.95], [0.02, 0.6, 0.02]);
  hangLamp(b, x, y + 0.62, z - 1.05, 0xffa04a);
}

/** 물가 바위와 갈대 */
function reedRock(b: THREE.Group, x: number, y: number, z: number, r: () => number) {
  const rock = toon(0x2a2a3a);
  put(b, GEO.ball, rock, [x, y + 0.05, z], [0.4, 0.22, 0.32]);
  put(b, GEO.ball, toon(0x34344a), [x + 0.28, y + 0.03, z + 0.2], [0.22, 0.14, 0.2]);
  const reed = toon(0x4a6a52);
  for (let k = 0; k < 7; k++) {
    const rx = x + (r() - 0.5) * 0.6;
    const rz = z + (r() - 0.5) * 0.5;
    const h = 0.5 + r() * 0.5;
    put(b, GEO.cylLo, reed, [rx, y + h / 2, rz], [0.012, h, 0.012], [(r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3]);
    put(b, GEO.ballLo, toon(0x8a6a4a), [rx, y + h, rz], [0.025, 0.07, 0.025]);
  }
}

/** 물에 박힌 낡은 말뚝 */
function piles(b: THREE.Group, x: number, y: number, z: number) {
  const wood = toon(0x3a2a28);
  for (const [dx, dz, h] of [[0, 0, 0.9], [0.25, 0.3, 0.6], [-0.2, 0.45, 0.75]] as const) {
    put(b, GEO.cylLo, wood, [x + dx, y + h / 2, z + dz], [0.07, h, 0.07]);
    put(b, GEO.cylLo, toon(0x4a3a36), [x + dx, y + h + 0.01, z + dz], [0.075, 0.02, 0.075]);
  }
}

/**
 * 홍살문: 다리 양옆 난간 밖에 한 짝씩 선다(붉은 두 기둥 + 가로대 + 위로 솟은 붉은 살 + 태극).
 * 줄 위를 가로지르면 카메라(가운데)에서 앞사람 머리를 가리므로, 가운데(|x| < 1.3) 위로는 아무것도 지나가지 않는다
 */
function hongsalmun(b: THREE.Group, T: UwTex) {
  const red = toon(0xb3262b);
  const gold = toon(0xd9a441);
  for (const s of [-1, 1]) {
    const xi = s * 1.47;
    const xo = s * 2.75;
    const xm = (xi + xo) / 2;
    for (const x of [xi, xo]) {
      put(b, GEO.cyl, red, [x, 1.6, 0], [0.1, 3.6, 0.1]);
      put(b, GEO.box, toon(0x3a3444), [x, x === xo ? -0.35 : 0.06, 0], [0.3, x === xo ? 0.6 : 0.12, 0.3]);
    }
    put(b, GEO.box, red, [xm, 2.95, 0], [1.5, 0.1, 0.12]);
    put(b, GEO.box, red, [xm, 3.22, 0], [1.5, 0.08, 0.1]);
    for (let k = -2; k <= 2; k++) {
      put(b, GEO.box, red, [xm + k * 0.27, 3.46, 0], [0.035, 0.46, 0.035]);
      put(b, GEO.cone, gold, [xm + k * 0.27, 3.74, 0], [0.04, 0.1, 0.04]);
    }
    // 가운데 태극 + 삼지창
    put(b, GEO.disc, toon(0xc8283a), [xm, 3.46, 0.065], 0.17);
    put(b, GEO.disc, toon(0x2e5fb8), [xm + 0.035, 3.42, 0.07], 0.085);
    put(b, GEO.cylLo, gold, [xm, 3.86, 0], [0.022, 0.46, 0.022]);
    for (const dx of [-0.07, 0, 0.07]) put(b, GEO.cone, gold, [xm + dx, 4.12, 0], [0.022, 0.11, 0.022]);
    hangLamp(b, xm, 2.6, 0.02, 0xff5546);
  }
  // 바깥 기둥에 단 세로 현판(왼쪽)
  put(b, GEO.plane, toonMap(T.plaque!, { emissive: 0.25 }), [-2.75, 1.9, 0.12], [0.3, 0.85, 1]);
}

// ───────── 블록 ─────────

function* styxBlock(b: THREE.Group, i: number, T: UwTex, r: () => number): Generator<void, void> {
  const wood = toon(0x4a2c24);
  const red = toon(0xa8302a);
  const redDark = toon(0x6e1e1c);
  const gold = toon(0xd9a441);
  // 다리 상판(두께) + 판자 무늬 + 옆 붉은 멍에
  put(b, GEO.box, wood, [0, -0.17, 0], [3.16, 0.34, BLOCK + 0.004]);
  put(b, GEO.plane, toonMap(T.deck!), [0, 0.003, 0], [3.1, BLOCK, 1], [-Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) put(b, GEO.box, redDark, [s * 1.6, -0.14, 0], [0.1, 0.3, BLOCK + 0.004]);
  if (i % 3 === 0) for (const s of [-1, 1]) put(b, GEO.cyl, toon(0x2a2232), [s * 1.3, -0.62, 0], [0.16, 0.9, 0.16]);
  yield;
  for (const s of [-1, 1]) {
    const x = s * 1.47;
    // 난간: 기둥 둘(블록 끝 + 가운데) + 위·아래 가로대 + 살대
    for (const z of [BLOCK / 2, 0]) {
      put(b, GEO.box, redDark, [x, 0.05, z], [0.17, 0.1, 0.17]);
      put(b, GEO.box, red, [x, 0.46, z], [0.11, 0.84, 0.11]);
      put(b, GEO.box, gold, [x, 0.9, z], [0.15, 0.04, 0.15]);
      put(b, GEO.ball, gold, [x, 0.98, z], 0.06);
    }
    put(b, GEO.box, red, [x, 0.8, 0], [0.075, 0.07, BLOCK]);
    put(b, GEO.box, toon(0xd2543e), [x, 0.838, 0], [0.078, 0.012, BLOCK]);
    put(b, GEO.box, red, [x, 0.36, 0], [0.05, 0.05, BLOCK]);
    for (const z of [-BLOCK * 0.25, BLOCK * 0.25]) put(b, GEO.box, redDark, [x, 0.58, z], [0.035, 0.42, 0.035]);
    // 연등: 가운데 기둥을 높여 갈고리 끝에 매단다
    put(b, GEO.box, red, [x, 1.2, 0], [0.07, 0.6, 0.07]);
    put(b, GEO.box, wood, [x - s * 0.15, 1.5, 0], [0.34, 0.035, 0.035]);
    put(b, GEO.cylLo, toon(0x2a1a1a), [x - s * 0.29, 1.43, 0], [0.008, 0.12, 0.008]);
    hangLamp(b, x - s * 0.29, 1.2, 0, LOTUS[(i + (s > 0 ? 1 : 0)) % LOTUS.length]);
    // 물에 비친 등불(다리 바로 바깥 물 위에 길게)
    put(b, GEO.plane, basic(0xff9a50, { map: glow(), additive: true, opacity: 0.42 }), [s * 1.95, -0.585, 0.15], [0.55, 1.7, 1], [-Math.PI / 2, 0, 0]);
    yield;
    // 강 위 소품(블록마다 바뀐다)
    const k = (i + (s > 0 ? 2 : 0)) % 5;
    const wx = s * (2.3 + r() * 0.9);
    const wy = -0.58;
    if (k === 0) {
      lotusFloat(b, wx, wy, (r() - 0.5) * 1.2, LOTUS[i % 3]);
      lotusFloat(b, wx + s * 0.7, wy, (r() - 0.5) * 1.2 - 0.6, LOTUS[(i + 1) % 3]);
    } else if (k === 1 && i % 2 === 0) ferry(b, s * 3.1, wy, (r() - 0.5) * 0.6, s);
    else if (k === 2) reedRock(b, wx, wy, (r() - 0.5) * 1.4, r);
    else if (k === 3) lotusFloat(b, wx, wy, (r() - 0.5) * 1.6, LOTUS[(i + 2) % 3]);
    else piles(b, s * (2.0 + r() * 0.5), wy, (r() - 0.5) * 1.2);
    // 물안개 띠
    put(b, GEO.plane, basic(0xb8c8ff, { map: glow(), opacity: 0.2 }), [s * (2.4 + r() * 0.8), -0.4, (r() - 0.5) * 1.2], [3.4, 1.5, 1], [-Math.PI / 2, 0, 0]);
  }
  if (i % 7 === 3) hongsalmun(b, T);
}

function* courtBlock(b: THREE.Group, i: number, T: UwTex, r: () => number): Generator<void, void> {
  const pillar = toon(0xb3262b);
  const gold = toon(0xd9a441);
  for (const s of [-1, 1]) {
    const x = s * 1.78;
    // 붉은 기둥: 주춧돌 + 금 띠 + 단청 주두 + 기둥 사이 단청 들보
    put(b, GEO.box, toon(0x5e5258), [x, 0.08, 0], [0.42, 0.16, 0.42]);
    put(b, GEO.cyl, pillar, [x, 1.62, 0], [0.15, 3.1, 0.15]);
    put(b, GEO.cyl, gold, [x, 0.26, 0], [0.17, 0.06, 0.17]);
    put(b, GEO.cyl, gold, [x, 2.9, 0], [0.165, 0.05, 0.165]);
    put(b, GEO.box, toon(0x2f7a6a), [x, 3.22, 0], [0.42, 0.22, 0.42]);
    put(b, GEO.box, gold, [x, 3.35, 0], [0.46, 0.04, 0.46]);
    put(b, GEO.box, toonMap(T.beam!), [x, 3.05, 0], [0.18, 0.34, BLOCK]);
    // 기둥에 매단 청사초롱
    put(b, GEO.box, toon(0x2a1418), [x - s * 0.2, 2.42, 0], [0.4, 0.03, 0.03]);
    cheongsa(b, x - s * 0.36, 2.1, 0);
    yield;
    // 뒤 벽(창호 불빛) + 처마
    put(b, GEO.box, toon(0x2a1418), [s * 2.78, 1.8, 0], [0.24, 3.6, BLOCK + 0.004]);
    put(b, GEO.plane, toonMap(T.wall!, { emissive: 0.38 }), [s * 2.655, 1.75, 0], [BLOCK, 3.5, 1], [0, (-s * Math.PI) / 2, 0]);
    put(b, GEO.box, toon(0x24242e), [s * 2.5, 3.7, 0], [0.9, 0.12, BLOCK + 0.02], [0, 0, -s * 0.28]);
    put(b, GEO.box, toon(0x2f7a6a), [s * 2.62, 3.5, 0], [0.12, 0.16, BLOCK + 0.02]);
    // 번(깃발): 블록마다 번갈아, 카메라 쪽으로 비스듬히
    const v = (i + (s > 0 ? 1 : 0)) % 4;
    if ((i + (s > 0 ? 1 : 0)) % 2 === 0) {
      put(b, GEO.cylLo, toon(0x2a1418), [s * 2.3, 2.95, 0.6], [0.02, 0.02, 0.02]);
      put(b, GEO.plane, toonMap(T.banners![v], { side: THREE.DoubleSide, alphaTest: 0.5 }), [s * 2.3, 2.0, 0.6], [0.46, 1.6, 1], [0, -s * 0.9, 0]);
    }
    // 소품
    const k = (i + (s > 0 ? 2 : 0)) % 4;
    const px = s * 2.12;
    const pz = (r() - 0.5) * 0.5 - 0.55;
    if (k === 0) drum(b, px, pz, s, T);
    else if (k === 1) mirrorStand(b, px, pz, s, T);
    else if (k === 2) incense(b, px, pz);
    else judgeDesk(b, px, pz, s, T);
    yield;
  }
  // 블록 7개마다 높이 건 '염라대왕' 현판(옆벽, 카메라 쪽으로)
  if (i % 7 === 3) {
    put(b, GEO.plane, toonMap(T.plaque!, { side: THREE.DoubleSide, emissive: 0.3 }), [-2.42, 2.95, 0.3], [1.5, 0.52, 1], [0, 0.9, 0]);
  }
}

function drum(b: THREE.Group, x: number, z: number, s: number, T: UwTex) {
  const wood = toon(0x4a2a1e);
  for (const dz of [-0.28, 0.28]) put(b, GEO.box, wood, [x, 0.55, z + dz], [0.08, 1.1, 0.08]);
  put(b, GEO.box, wood, [x, 0.06, z], [0.5, 0.12, 0.7]);
  put(b, GEO.cyl, toon(0xb3262b), [x, 1.0, z], [0.36, 0.34, 0.36], [0, 0, Math.PI / 2]);
  const face = toonMap(T.drum!, { side: THREE.DoubleSide });
  for (const d of [-1, 1]) {
    put(b, GEO.disc, face, [x + d * 0.172, 1.0, z], 0.34, [0, (d * Math.PI) / 2, 0]);
    put(b, GEO.torus, toon(0xd9a441), [x + d * 0.17, 1.0, z], [0.35, 0.35, 0.35], [0, Math.PI / 2, 0]);
  }
  // 북채
  put(b, GEO.cylLo, toon(0x8a5a32), [x - s * 0.3, 0.75, z + 0.3], [0.025, 0.5, 0.025], [0.3, 0, s * 0.5]);
}

function mirrorStand(b: THREE.Group, x: number, z: number, s: number, T: UwTex) {
  put(b, GEO.box, toon(0x5e5258), [x, 0.12, z], [0.5, 0.24, 0.5]);
  put(b, GEO.box, toon(0x4a2a1e), [x, 0.6, z], [0.14, 0.8, 0.14]);
  const ry = -s * 0.75;
  put(b, GEO.disc, toonMap(T.mirror!, { emissive: 0.75, side: THREE.DoubleSide }), [x, 1.3, z], 0.4, [0, ry, 0]);
  put(b, GEO.torus, toon(0xd9a441), [x, 1.3, z], [0.42, 0.42, 0.42], [0, ry, 0]);
  // 거울 위 불꽃 장식 + 청록 빛
  put(b, GEO.cone, toon(0xd9a441), [x, 1.8, z], [0.08, 0.18, 0.08]);
  glowCard(b, x - s * 0.1, 1.3, z + 0.1, 1.5, 0x6ff0e0, 0.5);
}

function incense(b: THREE.Group, x: number, z: number) {
  const bronze = toon(0x8a6a3a);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    put(b, GEO.cylLo, bronze, [x + Math.cos(a) * 0.16, 0.18, z + Math.sin(a) * 0.16], [0.03, 0.36, 0.03]);
  }
  put(b, GEO.ball, bronze, [x, 0.5, z], [0.26, 0.2, 0.26]);
  put(b, GEO.torus, toon(0xb08a4a), [x, 0.62, z], [0.24, 0.24, 0.6], [Math.PI / 2, 0, 0]);
  put(b, GEO.ball, toon(0x6a5030), [x, 0.68, z], [0.16, 0.1, 0.16]);
  // 피어오르는 향 연기(흐린 구름 세 덩이)
  const smoke = basic(0xd6cce6, { opacity: 0.22 });
  put(b, GEO.ball, smoke, [x + 0.02, 0.98, z], [0.14, 0.18, 0.14]);
  put(b, GEO.ball, smoke, [x - 0.06, 1.3, z - 0.04], [0.18, 0.2, 0.18]);
  put(b, GEO.ball, smoke, [x + 0.05, 1.65, z + 0.02], [0.24, 0.22, 0.24]);
  glowCard(b, x, 0.62, z + 0.1, 0.9, 0xff8a40, 0.5);
}

function judgeDesk(b: THREE.Group, x: number, z: number, s: number, T: UwTex) {
  const wood = toon(0x3a1e18);
  put(b, GEO.box, wood, [x, 0.5, z], [0.6, 0.06, 0.9]);
  for (const dx of [-0.24, 0.24]) for (const dz of [-0.38, 0.38]) put(b, GEO.box, wood, [x + dx, 0.25, z + dz], [0.06, 0.5, 0.06]);
  put(b, GEO.plane, toonMap(T.scroll!, { side: THREE.DoubleSide }), [x, 0.535, z], [0.5, 0.7, 1], [-Math.PI / 2, 0, (s * Math.PI) / 2]);
  // 말린 두루마리 더미 + 붓
  const paper = toon(0xf1e4c4);
  const end = toon(0x8e1c24);
  for (let k = 0; k < 3; k++) {
    put(b, GEO.cylLo, paper, [x + s * 0.1, 0.6 + k * 0.07, z + 0.55 - k * 0.04], [0.035, 0.42, 0.035], [Math.PI / 2, 0, 0]);
    put(b, GEO.cylLo, end, [x + s * 0.1, 0.6 + k * 0.07, z + 0.76 - k * 0.04], [0.04, 0.02, 0.04], [Math.PI / 2, 0, 0]);
  }
  put(b, GEO.cylLo, toon(0x2a1a14), [x - s * 0.18, 0.58, z - 0.25], [0.012, 0.22, 0.012], [0, 0, s * 1.2]);
}

/** 윤회문: 양옆 벽 앞에 선 둥근 금빛 문. 안쪽은 소용돌이 빛, 둘레에 육도를 뜻하는 빛구슬 여섯. 줄 위는 비워 둔다 */
const RING = new THREE.TorusGeometry(1, 0.08, 8, 44);
const SIX_REALMS = [0xfff2b0, 0xff9ec0, 0xff5a4a, 0x7ad87a, 0xb48cf0, 0x9a2a3a];
function rebirthGate(b: THREE.Group, s: number, T: UwTex) {
  const x = s * 2.3;
  const cy = 1.75;
  const ry = -s * 0.85;
  const cos = Math.cos(ry);
  const sin = Math.sin(ry);
  // 링 평면 위 점(u: 가로, v: 세로) → 월드 좌표
  const at = (u: number, v: number, w = 0): [number, number, number] => [x + u * cos + w * sin, cy + v, -u * sin + w * cos];
  put(b, GEO.box, toon(0xd9a441), [x, 0.08, 0], [1.1, 0.16, 0.6], [0, ry, 0]);
  put(b, RING, toon(0xd9a441, 0x4a3010), at(0, 0), 1.05, [0, ry, 0]);
  put(b, RING, toon(0xf6e6a0, 0x605020), at(0, 0), 0.88, [0, ry, 0]);
  put(b, GEO.disc, basic(0x7af0e0, { map: T.portal!, additive: true, opacity: 0.85 }), at(0, 0, -0.02), 0.86, [0, ry, 0]);
  SIX_REALMS.forEach((c, k) => {
    const a = Math.PI / 2 + (k / SIX_REALMS.length) * Math.PI * 2;
    const p = at(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0.05);
    put(b, GEO.ball, toon(c, shade(c, -0.4)), p, 0.11);
    glowCard(b, p[0], p[1], p[2] + 0.05, 0.7, c, 0.55);
  });
  put(b, GEO.plane, toonMap(T.plaque!, { side: THREE.DoubleSide, emissive: 0.3 }), at(0, 1.42, 0.02), [1.2, 0.42, 1], [0, ry, 0]);
  glowCard(b, x - s * 0.2, cy, 0.3, 2.6, 0x7af0e0, 0.35);
}

function* hallBlock(b: THREE.Group, st: Style, i: number, T: UwTex, r: () => number): Generator<void, void> {
  stanchions(b, st);
  yield;
  for (const s of [-1, 1]) {
    // 뒤 벽(안내 포스터) + 흰 대리석 기둥(블록 하나 걸러)
    put(b, GEO.box, toon(0x123038), [s * 2.95, 1.8, 0], [0.24, 3.6, BLOCK + 0.004]);
    put(b, GEO.plane, toonMap(T.halls![(i + (s > 0 ? 1 : 0)) % 2], { emissive: 0.22 }), [s * 2.825, 1.8, 0], [BLOCK, 3.6, 1], [0, (-s * Math.PI) / 2, 0]);
    if (i % 2 === 0) {
      put(b, GEO.cyl, toon(0xe8f0f2), [s * 2.55, 1.7, BLOCK / 2], [0.15, 3.4, 0.15]);
      put(b, GEO.box, toon(0xd9a441), [s * 2.55, 3.45, BLOCK / 2], [0.4, 0.12, 0.4]);
      put(b, GEO.box, toon(0xd9a441), [s * 2.55, 0.06, BLOCK / 2], [0.38, 0.12, 0.38]);
    }
    yield;
    if (i % 7 === 3) {
      rebirthGate(b, s, T);
      continue;
    }
    const k = (i + (s > 0 ? 1 : 0)) % 4;
    const x = s * 2.08;
    if (k === 0) {
      // 접수 창구: 책상 + 유리 칸막이 + 번호판
      put(b, GEO.box, toon(0xe8e0f0), [x, 0.48, 0], [0.7, 0.96, 1.8]);
      put(b, GEO.box, toon(0xd9a441), [x, 0.98, 0], [0.76, 0.04, 1.86]);
      put(b, GEO.plane, basic(0xbff4ff, { opacity: 0.22 }), [x - s * 0.3, 1.35, 0], [1.7, 0.72, 1], [0, (s * Math.PI) / 2, 0]);
      put(b, GEO.box, toon(0x2a2f3a), [x, 2.05, 0], [0.12, 0.42, 0.95]);
      put(b, GEO.plane, basic(0xffffff, { map: T.led! }), [x - s * 0.065, 2.05, 0], [0.9, 0.34, 1], [0, (-s * Math.PI) / 2, 0]);
      glowCard(b, x - s * 0.2, 2.05, 0.1, 1.1, 0xff6a5a, 0.35);
    } else if (k === 1) {
      // 번호표 발급기
      put(b, GEO.box, toon(0x5ad0c8), [x, 0.62, 0.2], [0.42, 1.24, 0.38]);
      put(b, GEO.box, toon(0xf6d36a), [x, 1.27, 0.2], [0.46, 0.06, 0.42]);
      put(b, GEO.plane, basic(0xc8fff4), [x - s * 0.212, 0.95, 0.2], [0.26, 0.2, 1], [0, (-s * Math.PI) / 2, 0]);
      put(b, GEO.plane, basic(0xffffff), [x - s * 0.22, 0.6, 0.2], [0.12, 0.18, 1], [0.2, (-s * Math.PI) / 2, 0]);
      put(b, GEO.plane, toonMap(T.ticket!, { side: THREE.DoubleSide, emissive: 0.3 }), [x, 1.62, 0.2], [0.56, 0.26, 1], [0, -s * 0.8, 0]);
      glowCard(b, x - s * 0.2, 0.95, 0.3, 0.8, 0x9ff0e0, 0.45);
    } else if (k === 2) {
      bench(b, s * 2.0, -0.2, 0xb48cf0);
      bench(b, s * 2.0, 0.85, 0xb48cf0);
    } else {
      // 맹파탕 솥: 장작불 위 큰 솥 + 김 + 국자 + 간판
      put(b, GEO.box, toon(0x4a3a3a), [x, 0.18, 0], [0.7, 0.36, 0.7]);
      for (let w = 0; w < 3; w++) put(b, GEO.cylLo, toon(0x6a4028), [x + (w - 1) * 0.15, 0.4, 0.1], [0.04, 0.5, 0.04], [Math.PI / 2, 0, (w - 1) * 0.4]);
      glowCard(b, x, 0.45, 0.25, 1.0, 0xff8a30, 0.7);
      put(b, GEO.ball, toon(0x2a2430), [x, 0.82, 0], [0.42, 0.32, 0.42]);
      put(b, GEO.torus, toon(0x3a3440), [x, 1.02, 0], [0.4, 0.4, 0.8], [Math.PI / 2, 0, 0]);
      put(b, GEO.disc, toon(0xd8b4f0, 0x40305a), [x, 1.03, 0], 0.38, [-Math.PI / 2, 0, 0]);
      const steam = basic(0xf0eaff, { opacity: 0.24 });
      put(b, GEO.ball, steam, [x, 1.3, 0], [0.22, 0.2, 0.22]);
      put(b, GEO.ball, steam, [x + 0.08, 1.62, -0.05], [0.28, 0.22, 0.28]);
      put(b, GEO.ball, steam, [x - 0.05, 1.95, 0.04], [0.34, 0.26, 0.34]);
      put(b, GEO.cylLo, toon(0x8a6a4a), [x - s * 0.2, 1.15, 0.2], [0.02, 0.6, 0.02], [0.4, 0, s * 0.5]);
      put(b, GEO.plane, toonMap(T.mengpo!, { side: THREE.DoubleSide, emissive: 0.3 }), [x, 2.35, -0.1], [1.0, 0.39, 1], [0, -s * 0.8, 0]);
    }
    // 떠 있는 빛구슬 장식
    if ((i + (s > 0 ? 1 : 0)) % 3 === 0) {
      const c = SIX_REALMS[(i + (s > 0 ? 2 : 0)) % SIX_REALMS.length];
      const oy = 2.6 + r() * 0.4;
      put(b, GEO.ballLo, toon(c, shade(c, -0.4)), [s * 1.62, oy, -0.6], 0.08);
      glowCard(b, s * 1.62, oy, -0.55, 0.7, c, 0.5);
    }
  }
}

/** 저승 블록 하나(정적 메시를 합치기 전 단계). 부르는 쪽이 mergeStaticJob으로 합친다 */
export function* uwBlockJob(b: THREE.Group, st: Style, i: number, T: UwTex, r: () => number): Generator<void, void> {
  if (st.uw === "styx") yield* styxBlock(b, i, T, r);
  else if (st.uw === "yeomra") yield* courtBlock(b, i, T, r);
  else yield* hallBlock(b, st, i, T, r);
}
