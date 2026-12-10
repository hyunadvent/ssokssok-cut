import type { Theme } from "../game/themes";

/** 공유 카드: 테마 줄, 새치기 수, 칭호, 들킨 상대, 뒤에 쌓인 추격 군중을 한 장에 그린다 */
export interface ShareCardData {
  theme: Theme;
  count: number;
  score: number;
  title: string;
  summary: string;
  crowd: number;
  daily: boolean;
  /** 게임 장면 캡처(돌아선 플레이어 + 화난 군중). 없으면 2D 군중으로 그린다 */
  scene?: HTMLCanvasElement;
}

/** 공유 카드 위쪽 장면 영역 높이 */
export const SHARE_SCENE_H = 600;

const W = 720;
const H = 960;
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const SKIN = ["#ffdcbc", "#f3c39b", "#d9a17a", "#b97c55", "#8a5a3c"];
const HAIR = ["#2b2118", "#5a3b22", "#a86b3c", "#e2c27a", "#7a7a7a", "#d65a5a"];
const FONT = `"Toss Product Sans", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 줄 단위로 감싸 그린다(한글은 글자 단위로 끊되 단어가 들어가면 단어 단위) */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lh;
      line = w;
    } else line = t;
  }
  if (line) ctx.fillText(line, x, y);
}

/** 화난 사람 얼굴 하나 */
function angryHead(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, i: number, top: string) {
  // 몸
  ctx.fillStyle = top;
  round(ctx, x - r * 0.9, y + r * 0.7, r * 1.8, r * 1.6, r * 0.5);
  ctx.fill();
  // 얼굴
  ctx.fillStyle = SKIN[i % SKIN.length];
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // 머리카락
  ctx.fillStyle = HAIR[(i * 7) % HAIR.length];
  ctx.beginPath();
  ctx.arc(x, y - r * 0.15, r * 1.02, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  // 화난 눈썹과 눈
  ctx.strokeStyle = "#2b2118";
  ctx.lineWidth = Math.max(2, r * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y - r * 0.2);
  ctx.lineTo(x - r * 0.15, y);
  ctx.moveTo(x + r * 0.55, y - r * 0.2);
  ctx.lineTo(x + r * 0.15, y);
  ctx.stroke();
  ctx.fillStyle = "#2b2118";
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y + r * 0.18, r * 0.09, 0, Math.PI * 2);
  ctx.arc(x + r * 0.3, y + r * 0.18, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  // 입(ㅅ)
  ctx.beginPath();
  ctx.moveTo(x - r * 0.22, y + r * 0.55);
  ctx.lineTo(x, y + r * 0.42);
  ctx.lineTo(x + r * 0.22, y + r * 0.55);
  ctx.stroke();
}

export function drawShareCard(d: ShareCardData): string {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const t = d.theme;

  // 배경
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, hex(t.sky));
  g.addColorStop(1, hex(t.ground));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (d.scene) {
    // 위쪽: 게임 장면 그대로(플레이어 포즈 + 화난 군중)
    ctx.drawImage(d.scene, 0, 0, W, SHARE_SCENE_H);
    // 아래 정보 카드와 자연스럽게 이어지도록 장면 아래를 테마 색으로 흐린다
    const fade = ctx.createLinearGradient(0, SHARE_SCENE_H - 140, 0, SHARE_SCENE_H);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(25,31,40,0.35)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, SHARE_SCENE_H - 140, W, 140);
  } else {
    // 캡처가 없으면 2D 군중(뒤로 갈수록 작게)
    const n = Math.max(4, Math.min(30, d.crowd));
    const rows = [
      { y: 470, r: 46, k: 7 },
      { y: 385, r: 38, k: 8 },
      { y: 315, r: 31, k: 9 },
    ];
    let drawn = 0;
    for (let ri = rows.length - 1; ri >= 0; ri--) {
      const row = rows[ri];
      const inRow = Math.min(row.k, Math.max(0, n - rows.slice(0, ri).reduce((a, r) => a + r.k, 0)));
      for (let j = 0; j < inRow; j++) {
        const x = W / 2 + (j - (inRow - 1) / 2) * row.r * 2.05 + (ri % 2) * row.r * 0.5;
        angryHead(ctx, x, row.y, row.r, drawn + j * 3 + ri, hex(t.topColors[(drawn + j) % t.topColors.length]));
      }
      drawn += inRow;
    }
  }

  // 로고: 왼쪽 위, 게임 타이틀과 같은 흰 글씨 + 진한 외곽선
  ctx.textAlign = "left";
  ctx.font = `700 60px ${FONT}`;
  ctx.lineJoin = "round";
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#191f28";
  ctx.strokeText("쏙쏙 새치기", 40, 92);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("쏙쏙 새치기", 40, 92);
  ctx.font = `700 28px ${FONT}`;
  const tag = d.daily ? `오늘의 줄 · ${t.name}` : `${t.name} 줄`;
  const tagW = ctx.measureText(tag).width + 36;
  ctx.fillStyle = "rgba(25,31,40,0.72)";
  round(ctx, 40, 116, tagW, 48, 24);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(tag, 58, 150);

  // 아래 정보 카드
  const top = SHARE_SCENE_H - 56;
  ctx.fillStyle = "#ffffff";
  round(ctx, 32, top, W - 64, H - top - 32, 36);
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = "#191f28";
  ctx.font = `700 112px ${FONT}`;
  ctx.fillText(`${d.count.toLocaleString("ko-KR")}명`, W / 2 - 40, top + 118);
  // 칭호 배지(숫자 오른쪽)
  ctx.font = `700 30px ${FONT}`;
  const tw = ctx.measureText(d.title).width + 48;
  const numW = (() => {
    ctx.save();
    ctx.font = `700 112px ${FONT}`;
    const w = ctx.measureText(`${d.count.toLocaleString("ko-KR")}명`).width;
    ctx.restore();
    return w;
  })();
  const bx = Math.min(W - 56 - tw, W / 2 - 40 + numW / 2 + 16);
  ctx.fillStyle = hex(t.accent);
  round(ctx, bx, top + 56, tw, 54, 27);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(d.title, bx + tw / 2, top + 94);

  ctx.font = `600 32px ${FONT}`;
  ctx.fillStyle = "#4e5968";
  ctx.fillText(`새치기 성공 · ${d.score.toLocaleString("ko-KR")}점`, W / 2, top + 172);

  ctx.fillStyle = "#333d4b";
  ctx.font = `500 28px ${FONT}`;
  wrap(ctx, d.summary, W / 2, top + 228, W - 140, 40);

  return c.toDataURL("image/png");
}
