import chevronLeft from "../assets/icons/chevron-left.svg?raw";
import chevronRight from "../assets/icons/chevron-right.svg?raw";
import type { Game, Side } from "../game/Game";
import { TUNING, comboMultiplier } from "../config/tuning";
import { CHARACTERS, profile } from "../state/profile";

/** DOM 오버레이: HUD·안내·타이틀/게임 오버/결과 화면 */

const h = (html: string): HTMLElement => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};

const SPEAKER_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
const SPEAKER_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`;

export const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");

export class Ui {
  readonly root: HTMLElement;
  private hud: HTMLElement;
  private countEl: HTMLElement;
  private scoreEl: HTMLElement;
  private multEl: HTMLElement;
  private nunchiEl: HTMLElement;
  private nunchiFill: HTMLElement;
  private hintL: HTMLElement;
  private hintR: HTMLElement;
  private banner: HTMLElement | null = null;
  private rushFill: HTMLElement | null = null;
  private screen: HTMLElement | null = null;
  private tutorial: HTMLElement | null = null;
  private vignette: HTMLElement;
  private lastCount = -1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.hud = h(`
      <div class="hud" aria-live="polite">
        <div class="hud-row">
          <div class="hud-count"><span data-c>0</span><small>명</small></div>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="hud-mult off" data-m>×1</span>
            <span class="hud-score" data-s>0점</span>
          </div>
        </div>
        <div class="nunchi idle" data-n>
          <span class="nunchi-label">눈치</span>
          <div class="nunchi-track"><div class="nunchi-fill" data-nf></div></div>
        </div>
      </div>`);
    this.countEl = this.hud.querySelector("[data-c]")!;
    this.scoreEl = this.hud.querySelector("[data-s]")!;
    this.multEl = this.hud.querySelector("[data-m]")!;
    this.nunchiEl = this.hud.querySelector("[data-n]")!;
    this.nunchiFill = this.hud.querySelector("[data-nf]")!;
    this.hintL = h(`<div class="touch-hint l" aria-hidden="true">${chevronLeft}</div>`);
    this.hintR = h(`<div class="touch-hint r" aria-hidden="true">${chevronRight}</div>`);
    this.vignette = h(`<div class="vignette" aria-hidden="true"></div>`);
    this.showHud(false);
    root.append(this.vignette, this.hud, this.hintL, this.hintR);
  }

  showHud(on: boolean) {
    this.hud.style.display = on ? "" : "none";
    this.hintL.style.display = this.hintR.style.display = on ? "" : "none";
  }

  flashHint(side: Side) {
    const el = side === "left" ? this.hintL : this.hintR;
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 90);
  }

  /** 0..1: 눈치 바 위기 정도. 화면 가장자리가 붉게 맥동한다 */
  setDanger(k: number) {
    this.vignette.style.opacity = k > 0 ? String(0.25 + 0.75 * k) : "0";
    this.vignette.style.animationDuration = `${0.62 - 0.32 * k}s`;
  }

  comboPop(text: string) {
    const el = h(`<div class="combo-pop"></div>`);
    el.textContent = text;
    this.root.append(el);
    setTimeout(() => el.remove(), 900);
  }

  update(g: Game) {
    if (g.count !== this.lastCount) {
      if (this.lastCount >= 0 && g.count > this.lastCount) {
        this.countEl.parentElement!.classList.remove("bump");
        void this.countEl.parentElement!.offsetWidth;
        this.countEl.parentElement!.classList.add("bump");
      }
      this.lastCount = g.count;
    }
    this.countEl.textContent = fmt(g.count);
    this.scoreEl.textContent = `${fmt(g.score)}점`;
    const m = comboMultiplier(g.perfectStreak);
    this.multEl.textContent = `×${m}`;
    this.multEl.classList.toggle("off", m <= 1);
    this.nunchiEl.classList.toggle("idle", !g.nunchiActive);
    this.nunchiEl.classList.toggle("danger", g.nunchiActive && g.nunchi > 0.7 && g.phase === "playing");
    this.nunchiFill.style.width = `${Math.min(1, g.nunchi) * 100}%`;
    if (this.rushFill && g.phase === "rush") this.rushFill.style.width = `${Math.max(0, g.rushT / (TUNING.ticketRushSec + g.opts.rushBonusSec)) * 100}%`;
  }

  floatText(text: string, x: number, y: number, cls = "") {
    const el = h(`<div class="float ${cls}"></div>`);
    el.textContent = text;
    el.style.left = `${x * 100}%`;
    el.style.top = `${y * 100}%`;
    this.root.append(el);
    setTimeout(() => el.remove(), 850);
  }

  bubble(text: string, x: number, y: number, ms = 1600) {
    const el = h(`<div class="bubble"></div>`);
    el.textContent = text;
    el.style.left = `${Math.min(0.8, Math.max(0.2, x)) * 100}%`;
    el.style.top = `${y * 100}%`;
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
  }

  showBanner(title: string, sub = "", gold = false, rush = false) {
    this.hideBanner();
    this.banner = h(`<div class="banner ${gold ? "gold" : ""}"><span data-t></span><span class="sub" data-sub></span>${rush ? '<div class="rush-bar"><div></div></div>' : ""}</div>`);
    this.banner.querySelector("[data-t]")!.textContent = title;
    const subEl = this.banner.querySelector("[data-sub]") as HTMLElement;
    subEl.textContent = sub;
    if (!sub) subEl.remove();
    this.rushFill = rush ? (this.banner.querySelector(".rush-bar > div") as HTMLElement) : null;
    this.root.append(this.banner);
  }

  hideBanner() {
    this.banner?.remove();
    this.banner = null;
    this.rushFill = null;
  }

  showTutorial(on: boolean) {
    this.tutorial?.remove();
    this.tutorial = null;
    if (!on) return;
    this.tutorial = h(`<div class="tutorial">틈 뒷사람이 <b>보는 방향의 반대쪽</b>을 눌러 쏙 끼어드세요.<br/>고리 안 화살표가 그 사람의 시선이에요. 초록 고리는 어느 쪽이든 안전해요.</div>`);
    this.root.append(this.tutorial);
  }

  // ───────── 화면 ─────────

  closeScreen() {
    this.screen?.remove();
    this.screen = null;
  }

  private open(el: HTMLElement) {
    this.closeScreen();
    this.screen = el;
    this.root.append(el);
    return el;
  }

  title(opts: { muted: boolean; onToggleMute: () => boolean; onStart: () => void; onRank: () => void; onSelect: (id: string) => void; onBuy: (id: string) => void }) {
    let idx = Math.max(0, CHARACTERS.findIndex((c) => c.id === profile.selected));
    const el = this.open(
      h(`
      <div class="screen">
        <div class="top-bar"><button class="icon-btn light" data-mute></button><span class="chip" data-coins></span></div>
        <div class="logo">쏙쏙 새치기</div>
        <div class="tagline">틈을 노려 쏙! 들키면 끝!</div>
        <div class="spacer"></div>
        <div class="card">
          <div class="chars">
            <button class="icon-btn" data-prev aria-label="이전 캐릭터">${chevronLeft}</button>
            <div class="char-info"><b data-name></b><span data-desc></span></div>
            <button class="icon-btn" data-next aria-label="다음 캐릭터">${chevronRight}</button>
          </div>
          <button class="btn" data-start></button>
          <div class="btn-row">
            <button class="btn secondary" data-rank>랭킹 보기</button>
          </div>
          <p style="margin-top:12px" data-best></p>
        </div>
      </div>`),
    );
    const name = el.querySelector("[data-name]")!;
    const desc = el.querySelector("[data-desc]")!;
    const start = el.querySelector("[data-start]") as HTMLButtonElement;
    const render = () => {
      const c = CHARACTERS[idx];
      const owned = profile.unlocked.includes(c.id);
      name.textContent = c.name;
      desc.textContent = owned ? c.desc : `${c.price}코인으로 해금`;
      start.textContent = owned ? "시작하기" : `${c.price}코인으로 해금하기`;
      start.disabled = !owned && profile.coins < c.price;
      start.classList.toggle("gold", !owned);
      el.querySelector("[data-coins]")!.textContent = `🪙 ${fmt(profile.coins)}`;
      el.querySelector("[data-best]")!.textContent = profile.bestScore > 0 ? `최고 기록 ${fmt(profile.bestScore)}점 · ${fmt(profile.bestCount)}명` : "첫 새치기에 도전해 보세요";
      if (owned) opts.onSelect(c.id);
    };
    el.querySelector("[data-prev]")!.addEventListener("click", () => {
      idx = (idx + CHARACTERS.length - 1) % CHARACTERS.length;
      render();
    });
    el.querySelector("[data-next]")!.addEventListener("click", () => {
      idx = (idx + 1) % CHARACTERS.length;
      render();
    });
    start.addEventListener("click", () => {
      const c = CHARACTERS[idx];
      if (profile.unlocked.includes(c.id)) opts.onStart();
      else {
        opts.onBuy(c.id);
        render();
      }
    });
    el.querySelector("[data-rank]")!.addEventListener("click", opts.onRank);
    const mute = el.querySelector("[data-mute]") as HTMLButtonElement;
    const drawMute = (m: boolean) => {
      mute.innerHTML = m ? SPEAKER_OFF : SPEAKER_ON;
      mute.setAttribute("aria-label", m ? "소리 켜기" : "소리 끄기");
    };
    drawMute(opts.muted);
    mute.addEventListener("click", () => drawMute(opts.onToggleMute()));
    render();
  }

  gameOver(opts: { title: string; line: string; canContinue: boolean; onContinue: () => void; onGiveUp: () => void }) {
    const el = this.open(
      h(`
      <div class="screen dim">
        <div class="spacer"></div>
        <div class="card">
          <div class="over-title" data-t></div>
          <p data-l></p>
          ${opts.canContinue ? '<button class="btn gold" data-continue>광고 보고 이어하기</button><div class="ad-note">한 판에 한 번 이어할 수 있어요</div>' : ""}
          <button class="btn ${opts.canContinue ? "secondary" : ""}" data-g>결과 보기</button>
        </div>
      </div>`),
    );
    el.querySelector("[data-t]")!.textContent = opts.title;
    el.querySelector("[data-l]")!.textContent = `“${opts.line}”`;
    el.querySelector("[data-continue]")?.addEventListener("click", opts.onContinue, { once: true });
    el.querySelector("[data-g]")!.addEventListener("click", opts.onGiveUp, { once: true });
  }

  result(opts: {
    themeName: string;
    count: number;
    score: number;
    best: boolean;
    coins: number;
    summary: string;
    perfects: number;
    onRetry: () => void;
    onRank: () => void;
    onHome: () => void;
  }) {
    const el = this.open(
      h(`
      <div class="screen dim">
        <div class="spacer"></div>
        <div class="card">
          <h2 data-theme></h2>
          <div class="stats">
            <div class="stat"><b data-score></b><span>점수</span></div>
            <div class="stat"><b data-count></b><span>새치기한 사람</span></div>
            <div class="stat"><b data-perf></b><span>Perfect</span></div>
            <div class="stat"><b data-coins></b><span>받은 코인</span></div>
          </div>
          ${opts.best ? '<p><span class="new-best">최고 기록!</span></p>' : ""}
          <div class="summary" data-sum></div>
          <button class="btn" data-retry>다시 하기</button>
          <div class="btn-row">
            <button class="btn secondary" data-rank>랭킹 보기</button>
            <button class="btn secondary" data-home>처음으로</button>
          </div>
        </div>
      </div>`),
    );
    el.querySelector("[data-theme]")!.textContent = opts.themeName;
    el.querySelector("[data-score]")!.textContent = fmt(opts.score);
    el.querySelector("[data-count]")!.textContent = `${fmt(opts.count)}명`;
    el.querySelector("[data-perf]")!.textContent = `${opts.perfects}회`;
    el.querySelector("[data-coins]")!.textContent = `+${fmt(opts.coins)}`;
    el.querySelector("[data-sum]")!.textContent = opts.summary;
    el.querySelector("[data-retry]")!.addEventListener("click", opts.onRetry, { once: true });
    el.querySelector("[data-rank]")!.addEventListener("click", opts.onRank);
    el.querySelector("[data-home]")!.addEventListener("click", opts.onHome, { once: true });
  }

  arrival(title: string, goods: string, next: string) {
    const el = h(`<div class="arrival"><h1></h1><div class="goods"><span data-g></span><span class="sub" data-n></span></div></div>`);
    el.querySelector("h1")!.textContent = title;
    el.querySelector("[data-g]")!.textContent = `🎁 ${goods}`;
    el.querySelector("[data-n]")!.textContent = `다음 줄: ${next}`;
    this.root.append(el);
    setTimeout(() => el.remove(), 2700);
  }
}
