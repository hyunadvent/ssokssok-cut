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
}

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

  // 추격 군중(아래쪽, 뒤로 갈수록 작게)
  const n = Math.max(4, Math.min(30, d.crowd));
  const rows = [
    { y: H - 120, r: 46, k: 7 },
    { y: H - 205, r: 38, k: 8 },
    { y: H - 275, r: 31, k: 9 },
    { y: H - 330, r: 25, k: 10 },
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

  // 위 카드
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  round(ctx, 48, 56, W - 96, 520, 36);
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = "#4e5968";
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(d.daily ? `오늘의 줄 · ${t.name}` : `${t.name} 줄`, W / 2, 122);

  ctx.fillStyle = "#191f28";
  ctx.font = `700 150px ${FONT}`;
  ctx.fillText(`${d.count.toLocaleString("ko-KR")}명`, W / 2, 285);
  ctx.font = `600 34px ${FONT}`;
  ctx.fillStyle = "#4e5968";
  ctx.fillText(`새치기 성공 · ${d.score.toLocaleString("ko-KR")}점`, W / 2, 342);

  // 칭호 배지
  ctx.font = `700 36px ${FONT}`;
  const tw = ctx.measureText(d.title).width + 64;
  ctx.fillStyle = hex(t.accent);
  round(ctx, (W - tw) / 2, 376, tw, 64, 32);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(d.title, W / 2, 420);

  ctx.fillStyle = "#333d4b";
  ctx.font = `500 30px ${FONT}`;
  wrap(ctx, d.summary, W / 2, 492, W - 160, 42);

  // 아래 로고
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  round(ctx, W / 2 - 150, H - 60, 300, 44, 22);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText("쏙쏙 새치기", W / 2, H - 29);

  return c.toDataURL("image/png");
}
