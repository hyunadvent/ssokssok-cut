import { type CostumeId } from "../state/costumes";
import { createWardrobe, guestPop, guestRow, hasNewGuest, type Wardrobe } from "./wardrobe";
import hangerIcon from "../assets/icons/hanger.svg?raw";
import chevronLeft from "../assets/icons/chevron-left.svg?raw";
import chevronRight from "../assets/icons/chevron-right.svg?raw";
import chevronDown from "../assets/icons/chevron-down.svg?raw";
import coinIcon from "../assets/icons/coin.svg?raw";
import ticketIcon from "../assets/icons/ticket.svg?raw";
import trophyIcon from "../assets/icons/trophy.svg?raw";
import helpIcon from "../assets/icons/help.svg?raw";
import settingsIcon from "../assets/icons/settings.svg?raw";
import { graphics, setGraphics, type Motion } from "../render/graphics";
import shoveIcon from "../assets/icons/skill-shove.svg?raw";
import slideIcon from "../assets/icons/center-slide.svg?raw";
import flingIcon from "../assets/icons/center-fling.svg?raw";
/** 잠긴 스테이지 자물쇠(currentColor) */
/** 처음 화면 제목: 크림색 바깥 테두리 → 갈색 테두리 → 주황 그라데이션 글자를 겹쳐 그린다(둥근 모서리 테두리는 CSS로 안 된다) */
const LOGO = `<svg class="logo" viewBox="0 0 280 62" role="img" aria-label="쏙쏙 새치기"><defs><linearGradient id="logo-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0.15" stop-color="#ffd884"/><stop offset="0.9" stop-color="#f3994d"/></linearGradient></defs>${["out", "line", "fill"].map((c) => `<text class="logo-${c}" x="140" y="47" text-anchor="middle" aria-hidden="true">쏙쏙 새치기</text>`).join("")}</svg>`;
const lockIcon = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
import { type SkillKind, type Game, type Side } from "../game/Game";

/** 버튼으로 쓰는 스킬의 아이콘. 새 스킬 캐릭터는 여기에 아이콘을 넣으면 같은 버튼을 쓴다 */
const SKILL_ICONS: Partial<Record<SkillKind, string>> = { shove: shoveIcon };
import { TUNING, activeEvent, comboMultiplier } from "../config/tuning";
import { CHARACTERS, PHONE_ITEM_MAX, PHONE_ITEM_PRICE, profile } from "../state/profile";
import { THEMES } from "../game/themes";
import { type PerkId, perkDef, perkLevel, perkMax } from "../game/perks";
import { titleFor } from "../state/titles";
import { STAGES, type StageId } from "../game/stages";
import { isTutorialOff } from "../state/tutorial";
import { type GoalId, ALL_CLEAR, bestTargetFor, dayDiff, emptyGoals, freezeReady, goalCoins, goalDone, goalProgress, goalTarget, goalText, goalsFor } from "../state/retention";
import { todayKst } from "../state/day";
import stageImgQueue from "../assets/stages/queue.jpg";
import stageImgUnderworld from "../assets/stages/underworld.jpg";
import stageImgEscape from "../assets/stages/escape.jpg";
import stageImgMars from "../assets/stages/mars.jpg";

/** 저승·지구 탈출 튜토리얼 단계: 도깨비(요원) 틈 앞 → 들어온 직후 멈춤 → 앞 틈으로 → (지구 탈출) 새치기 NPC 끼어들어 멈춤 */
type TutDk = "before" | "hold" | "chain" | "normal" | "cutBefore" | "cutHold";
const TUT_DK: Record<"underworld" | "escape" | "mars", Record<TutDk, string>> = {
  underworld: {
    before: "빨간 <b>도깨비</b>가 옆을 보면 <b>반대편</b>으로 그 앞 틈에 들어가요",
    hold: "잠깐 멈춤! 도깨비를 새치기하면 눈치 바가 <b>절반</b> 차요.<br><b>바로 앞 틈</b>으로 곧장 옮겨요",
    chain: "눈치 바가 벌써 절반! <b>바로 앞 틈</b>으로 한 번 더 가요",
    normal: "옆을 보는 도깨비 앞 틈 바로 앞에는 <b>틈이 하나 더</b> 생겨요",
    cutBefore: "옆을 보는 도깨비 앞 틈 바로 앞에는 <b>틈이 하나 더</b> 생겨요",
    cutHold: "",
  },
  escape: {
    before: "검은 정장 <b>요원</b>이 옆을 보면 <b>반대편</b>으로 그 앞 틈에 들어가요",
    hold: "잠깐 멈춤! 요원을 새치기하면 눈치 바가 <b>절반</b> 차요.<br><b>바로 앞 틈</b>으로 곧장 옮겨요",
    chain: "눈치 바가 벌써 절반! <b>바로 앞 틈</b>으로 한 번 더 가요",
    normal: "옆을 보는 요원 앞 틈 바로 앞에는 <b>틈이 하나 더</b> 생겨요",
    cutBefore: "다음 틈으로 가요. 그런데 누가 끼어들지도 몰라요…",
    cutHold: "누가 내 앞에 <b>끼어들었어요!</b><br><b>가운데 버튼</b>으로 날려야 다음 틈으로 갈 수 있어요",
  },
  mars: {
    before: "흰 우주복 <b>우주요원</b>이 옆을 보면 <b>반대편</b>으로 그 앞 틈에 들어가요",
    hold: "잠깐 멈춤! 우주요원을 새치기하면 눈치 바가 <b>절반</b> 차요.<br><b>바로 앞 틈</b>으로 곧장 옮겨요",
    chain: "눈치 바가 벌써 절반! <b>바로 앞 틈</b>으로 한 번 더 가요",
    normal: "옆을 보는 우주요원 앞 틈 바로 앞에는 <b>틈이 하나 더</b> 생겨요",
    cutBefore: "다음 틈으로 가요. 화성에도 새치기꾼이 있을지 몰라요…",
    cutHold: "누가 내 앞에 <b>끼어들었어요!</b><br><b>가운데 버튼</b>으로 날려야 다음 틈으로 갈 수 있어요",
  },
};

/** 스테이지 선택 카드 그림(게임 화면에서 찍은 장면) */
const STAGE_IMG: Partial<Record<StageId, string>> = { queue: stageImgQueue, underworld: stageImgUnderworld, escape: stageImgEscape, mars: stageImgMars };
import type { Grant } from "../platform/iap";

/** 완료 표시용 체크(텍스트 글리프 대신 SVG) */
const checkSvg = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** 오늘의 목표 종류별 그림 */
const GOAL_ICON: Record<GoalId, string> = { runs: "🎮", cuts: "🏃", perfects: "⭐", rush: "💨", best: "🏆", rainbow: "🌈", lines: "🚩" };

/** 지금 보이는 불꽃 숫자: 마지막 출석이 어제·오늘이면 그대로, 하루 빠졌어도 쉬어 가기권이 있으면 그대로, 아니면 0 */
function liveStreak(): number {
  const s = profile.streak;
  if (!s.last) return 0;
  const d = dayDiff(s.last, todayKst());
  if (d <= 1) return s.count;
  if (d === 2 && freezeReady(s, todayKst())) return s.count;
  return 0;
}

/** 황금왕 기준 연속 일수(하루라도 빠지면 0) */
function liveStrict(): number {
  const s = profile.streak;
  if (!s.last) return 0;
  return dayDiff(s.last, todayKst()) <= 1 ? s.strict : 0;
}

export interface TitleOptions {
  /** 오늘의 목표 시트를 열 때(분석 로그) */
  onGoalsOpen?: (view: "goals" | "streak") => void;
  muted: boolean;
  onToggleMute: () => boolean;
  onStart: () => void;
  onRank: () => void;
  onSelect: (id: string) => void;
  /** 넘겨 본 캐릭터를 화면에 미리 보여 준다(잠긴 캐릭터도) */
  onPreview: (id: string) => void;
  onBuy: (id: string) => void;
  onSelectTheme: (id: string) => void;
  /** 스테이지 선택(해금한 스테이지가 2개 이상일 때만 보인다) */
  onSelectStage: (id: StageId) => void;
  onBuyTheme: (id: string) => void;
  /** 인앱 결제 가격 표시(판매 상품이 없으면 null) */
  price: (kind: Grant["kind"], id?: string) => string | null;
  onIap: (kind: Grant["kind"], id?: string) => Promise<void>;
  /** 애교부리기 광고 상태: 불러오는 중에도 버튼 자리를 보여 줘서 늦게 튀어나오지 않게 한다 */
  itemAd: () => "none" | "loading" | "ready";
  /** 패널 높이가 바뀐 뒤(잠금·버튼 표시가 바뀌면) 호출된다 */
  onLayout: () => void;
  onItemAd: () => Promise<void>;
  onItemBuy: () => void;
  /** 옷장(새치기 도감 + 코스프레)을 열고 닫을 때 */
  onWardrobe: (open: boolean) => void;
  /** 화면 속 캐릭터에게 입혀 본다(사지 않아도 된다). null이면 기본 옷 */
  onPreviewCostume: (id: CostumeId | null) => void;
  /** 의상을 산다(사면 바로 입는다). 샀으면 true */
  onBuyCostume: (id: CostumeId) => boolean;
  /** 가진 의상을 입는다. null이면 벗는다 */
  onWearCostume: (id: CostumeId | null) => void;
}

/** DOM 오버레이: HUD·안내·타이틀/게임 오버/결과 화면 */

const h = (html: string): HTMLElement => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};

const SPEAKER_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
const SPEAKER_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`;

/** 게임 방법 아이콘(currentColor 대신 의미 색을 직접 쓴다) */
const RULE_ICONS = {
  gap: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="13" fill="none" stroke="#3fb8f0" stroke-width="6"/></svg>`,
  look: `<svg viewBox="0 0 40 40"><circle cx="20" cy="21" r="14" fill="#ffe0cc" stroke="#4a3236" stroke-width="2.5"/><ellipse cx="27" cy="19" rx="3" ry="4" fill="#2a1d22"/><circle cx="35" cy="23" r="3" fill="#ffd0b5" stroke="#4a3236" stroke-width="2"/><path d="M6 12 q14 -12 28 -2" fill="none" stroke="#4a3236" stroke-width="5" stroke-linecap="round"/></svg>`,
  tap: `<svg viewBox="0 0 40 40" fill="none" stroke="#2b3352" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10 L6 20 L15 30"/><path d="M25 10 L34 20 L25 30" stroke="#c9ced6"/></svg>`,
  phone: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="none" stroke="#4cd964" stroke-width="5"/><rect x="15" y="11" width="10" height="18" rx="2.5" fill="#3a3a48"/><rect x="17" y="14" width="6" height="11" rx="1" fill="#9fe6ff"/></svg>`,
  bar: `<svg viewBox="0 0 40 40"><rect x="4" y="15" width="32" height="10" rx="5" fill="#eef0f3"/><rect x="4" y="15" width="22" height="10" rx="5" fill="#ff9f43"/></svg>`,
};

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
  private scrim: HTMLElement;
  private speed: HTMLElement;
  private lastCount = -1;
  private skillEl!: HTMLElement;
  private skillName!: HTMLElement;
  private skillPips!: HTMLElement;
  private skillPrompt!: HTMLElement;
  private rainbowEl!: HTMLElement;
  private rainbowPips!: HTMLElement;
  private rainbowPrev = -1;
  private skillBtn!: HTMLButtonElement;
  private stageEl!: HTMLElement;
  /** 스킬 버튼을 눌렀을 때(main이 연결한다) */
  onSkill: (() => void) | null = null;
  private skillKey = "";
  private perkChips!: HTMLElement;
  /** 줄 특전 고르기 카드(고르는 중일 때만) */
  private perkEl: HTMLElement | null = null;
  private perkBar: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.hud = h(`
      <div class="hud" aria-live="polite">
        <div class="hud-row">
          <div class="hud-count"><span data-c>0</span><small>명</small><span class="hud-stage" data-st hidden>저승</span></div>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="hud-mult off" data-m>×1</span>
            <span class="hud-score" data-s>0점</span>
          </div>
        </div>
        <div class="nunchi idle" data-n>
          <span class="nunchi-label">눈치</span>
          <div class="nunchi-wrap">
            <div class="nunchi-track"><div class="nunchi-fill" data-nf></div></div>
            <span class="nunchi-half" aria-hidden="true">눈치 바 절반!</span>
          </div>
        </div>
        <div class="rainbow-chip" data-rb hidden><span>무지개</span><span class="rainbow-pips" data-rbp></span></div>
        <div class="skill-chip" data-sk hidden><span class="skill-name" data-skn></span><span class="skill-pips" data-skp></span></div>
        <div class="perk-chips" data-pk hidden></div>
      </div>`);
    this.perkChips = this.hud.querySelector("[data-pk]")!;
    this.skillEl = this.hud.querySelector("[data-sk]")!;
    this.rainbowEl = this.hud.querySelector("[data-rb]")!;
    this.rainbowPips = this.hud.querySelector("[data-rbp]")!;
    this.skillName = this.hud.querySelector("[data-skn]")!;
    this.skillPips = this.hud.querySelector("[data-skp]")!;
    this.skillPrompt = h(`<div class="skill-prompt" role="status" aria-live="polite" hidden></div>`);
    this.skillBtn = h(`<button class="skill-btn" data-skill hidden></button>`) as HTMLButtonElement;
    this.skillBtn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.onSkill?.();
    });
    this.countEl = this.hud.querySelector("[data-c]")!;
    this.stageEl = this.hud.querySelector("[data-st]")!;
    this.scoreEl = this.hud.querySelector("[data-s]")!;
    this.multEl = this.hud.querySelector("[data-m]")!;
    this.nunchiEl = this.hud.querySelector("[data-n]")!;
    this.nunchiFill = this.hud.querySelector("[data-nf]")!;
    this.hintL = h(`<div class="touch-hint l" aria-hidden="true">${chevronLeft}</div>`);
    this.hintR = h(`<div class="touch-hint r" aria-hidden="true">${chevronRight}</div>`);
    this.vignette = h(`<div class="vignette" aria-hidden="true"></div>`);
    this.scrim = h(`<div class="hud-scrim" aria-hidden="true"></div>`);
    this.speed = h(`<div class="speedlines" aria-hidden="true"></div>`);
    this.showHud(false);
    root.append(this.speed, this.vignette, this.scrim, this.hud, this.hintL, this.hintR, this.skillPrompt, this.skillBtn);
    // 판 중에 처음 뜨는 효과 글자(큰 한글·외곽선)를 미리 한 번 그려 글꼴·스타일 계산을 끝내 둔다
    setTimeout(() => this.warmDom(), 300);
  }

  private warmDom() {
    const box = h(`<div aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;pointer-events:none;overflow:hidden;contain:strict"></div>`);
    box.innerHTML = [
      `<div class="float">+12 콤보 끊김 Perfect! ×1.5 들켰어요</div>`,
      `<div class="float perfect">Perfect! ×2</div>`,
      `<div class="combo-pop">3콤보! ×2 대박</div>`,
      `<div class="bubble">왜 새치기해요? 저기요! 줄 서세요</div>`,
      `<div class="toast">광고를 끝까지 보지 않아 이어하기가 적용되지 않았어요 마감</div>`,
      `<div class="deadline"><b>5</b>초 뒤 마감!</div>`,
      `<div class="countdown go">시작!</div><div class="countdown">3</div>`,
      `<div class="arrival"><h1>아이돌 굿즈 도착</h1><div class="goods"><span>오픈런 맛집 블랙프라이데이 화장실 놀이공원</span></div></div>`,
      `<div class="banner"><b>황금 티켓! 질주 모드</b><span>좌우를 마구 연타하세요!</span></div>`,
    ].join("");
    this.root.append(box);
    requestAnimationFrame(() => requestAnimationFrame(() => box.remove()));
  }

  showHud(on: boolean) {
    this.hud.style.display = this.scrim.style.display = on ? "" : "none";
    this.hintL.style.display = this.hintR.style.display = on ? "" : "none";
    if (!on) {
      this.skillPrompt.hidden = this.skillBtn.hidden = true;
      this.perkPick(null);
    }
  }

  private phoenixKey = "";
  /** 피닉스의 주인: 부활을 쓸 수 있는지, 다시 채우는 중이면 5칸 중 얼마나 찼는지(스킬 칩 자리를 같이 쓴다) */
  private updatePhoenix(g: Game) {
    const c = g.phoenixCharge;
    const key = c == null ? "" : c >= 1 ? "on" : String(Math.floor(c * 5));
    if (key === this.phoenixKey) return;
    this.phoenixKey = key;
    this.skillKey = "";
    this.skillEl.classList.toggle("phoenix", c != null);
    if (c == null) return;
    this.skillEl.hidden = false;
    this.skillEl.classList.toggle("ready", c >= 1);
    this.skillName.textContent = c >= 1 ? "부활 준비" : "부활";
    this.skillPips.innerHTML = c >= 1 ? "" : Array.from({ length: 5 }, (_, i) => `<i class="${i < Math.floor(c * 5) ? "on" : ""}"></i>`).join("");
  }

  /** 스킬 캐릭터: 게이지(● 5칸)와 준비됐을 때 안내 */
  private updateSkill(g: Game) {
    const skill = g.opts.skill;
    const ready = g.skillReady && (g.phase === "playing" || g.phase === "rush");
    // 앞에 틈이 있는지(두목 어깨빵은 틈이 없어도 쓸 수 있어 늘 있는 것으로 본다)
    const hasGap = g.opts.bossShove || g.gaps.some((x) => x.slot > g.playerSlot);
    const picking = !!g.perkOffer;
    const slide = g.stage.centerAction === "slide";
    if (slide) return this.updateCenter(g, ready && skill === "shove", picking);
    // 지구 탈출: 내 앞에 새치기 NPC가 끼어들면 가운데 버튼(날리기)이 빛나며 뜬다
    if (g.stage.centerAction === "fling" && g.cutter && (g.phase === "playing" || g.phase === "rush") && !picking) return this.updateFling(g);
    this.skillBtn.classList.remove("center", "armed", "hot", "fling");
    const key = skill ? `${skill}:${g.skillCharge}:${ready}:${g.phase}:${hasGap}:${picking}` : "";
    if (key === this.skillKey) return;
    this.skillKey = key;
    this.skillEl.hidden = !skill && !g.opts.phoenix;
    if (!skill) {
      this.skillPrompt.hidden = this.skillBtn.hidden = true;
      return;
    }
    const max = g.skillChargeMax;
    this.skillName.textContent = g.skillName;
    this.skillPips.innerHTML = Array.from({ length: max }, (_, i) => `<i class="${i < Math.min(max, g.skillCharge) ? "on" : ""}"></i>`).join("");
    this.skillEl.classList.toggle("ready", ready);
    // 특전을 고르는 동안은 카드와 겹치지 않게 스킬 버튼·안내를 숨긴다
    const show = ready && g.phase === "playing" && !picking;
    // 어깨빵 안내 문구는 화면을 가려 띄우지 않는다(스킬 버튼만 뜬다)
    this.skillPrompt.hidden = !show || skill === "shove";
    this.skillPrompt.textContent = skill === "shove" ? "어깨빵 준비! 버튼을 눌러요" : "파랑새 마법 준비! 다음에 이동한 쪽으로 새가 날아가요";
    // 버튼으로 쓰는 스킬: 아이콘이 있는 스킬만 화면 아래 가운데에 버튼을 띄운다(이름 대신 아이콘이라 크기가 일정하다)
    const icon = SKILL_ICONS[skill];
    const btn = show && !!icon;
    this.skillBtn.hidden = !btn;
    this.skillPrompt.classList.toggle("with-btn", btn);
    if (btn && this.skillBtn.dataset.kind !== skill) {
      this.skillBtn.dataset.kind = skill;
      this.skillBtn.innerHTML = icon!;
      this.skillBtn.setAttribute("aria-label", `${g.skillName} 쓰기`);
    }
    // 앞에 틈이 없으면 눌러도 쓸 수 없어 흐리게 보인다
    this.skillBtn.classList.toggle("wait", btn && !hasGap);
  }

  /**
   * 저승: 가운데 버튼(슬라이딩)은 늘 보인다. 어깨빵이 준비되면 금테, 튜토리얼 중 앞 틈이 우는 귀신이면 밝게 빛난다
   */
  private updateCenter(g: Game, armed: boolean, picking: boolean) {
    const skill = g.opts.skill;
    const near = g.gaps.filter((x) => x.slot > g.playerSlot).sort((a, b) => a.slot - b.slot)[0];
    const hot = g.inTutorial && near?.kind === "ghost";
    const show = (g.phase === "playing" || g.phase === "rush") && !picking;
    const key = `c:${show}:${armed}:${hot}:${skill}:${g.skillCharge}`;
    if (key === this.skillKey) return;
    this.skillKey = key;
    this.skillEl.hidden = !skill && !g.opts.phoenix;
    if (skill) {
      const max = g.skillChargeMax;
      this.skillName.textContent = g.skillName;
      this.skillPips.innerHTML = Array.from({ length: max }, (_, i) => `<i class="${i < Math.min(max, g.skillCharge) ? "on" : ""}"></i>`).join("");
      this.skillEl.classList.toggle("ready", g.skillReady);
    }
    this.skillPrompt.hidden = true;
    this.skillBtn.hidden = !show;
    if (this.skillBtn.dataset.kind !== "slide") {
      this.skillBtn.dataset.kind = "slide";
      this.skillBtn.innerHTML = slideIcon;
      this.skillBtn.setAttribute("aria-label", "가운데: 미끄러져 들어가기");
    }
    this.skillBtn.classList.add("center");
    this.skillBtn.classList.remove("wait");
    this.skillBtn.classList.toggle("armed", armed);
    this.skillBtn.classList.toggle("hot", hot);
  }

  /** 지구 탈출: 새치기 NPC 날리기 버튼(끼어든 동안만 뜬다) */
  private updateFling(g: Game) {
    const key = `f:${g.cutHold}`;
    if (key === this.skillKey) return;
    this.skillKey = key;
    this.skillPrompt.hidden = true;
    this.skillBtn.hidden = false;
    if (this.skillBtn.dataset.kind !== "fling") {
      this.skillBtn.dataset.kind = "fling";
      this.skillBtn.innerHTML = flingIcon;
      this.skillBtn.setAttribute("aria-label", "가운데: 끼어든 사람 날리기");
    }
    this.skillBtn.classList.add("center", "fling", "hot");
    this.skillBtn.classList.remove("wait", "armed");
  }

  private deadlineEl: HTMLElement | null = null;
  private deadlineN: number | null = null;

  /** 마감 카운트(첫 새치기 전 마지막 몇 초). null이면 숨긴다 */
  deadline(n: number | null) {
    if (n === this.deadlineN) return;
    this.deadlineN = n;
    if (n === null) {
      this.deadlineEl?.remove();
      this.deadlineEl = null;
      return;
    }
    if (!this.deadlineEl) {
      this.deadlineEl = h(`<div class="deadline" role="status" aria-live="polite"></div>`);
      this.root.append(this.deadlineEl);
    }
    this.deadlineEl.innerHTML = `<b>${n}</b>초 뒤 마감!`;
    this.deadlineEl.animate([{ transform: "translateX(-50%) scale(1.15)" }, { transform: "translateX(-50%) scale(1)" }], { duration: 350, easing: "ease-out" });
  }

  private guideState: Side | "both" | null = null;
  private guideL: HTMLElement | null = null;
  private guideR: HTMLElement | null = null;

  /** 튜토리얼: 눌러야 할 쪽을 밝히고 "여기를 눌러요"를 띄운다(null이면 끈다) */
  tapGuide(g: Side | "both" | null) {
    if (g === this.guideState) return;
    this.guideState = g;
    if (!this.guideL) {
      const mk = (side: Side) =>
        h(`<div class="tap-guide ${side === "left" ? "l" : "r"}" aria-hidden="true"><div class="tap-glow"></div><div class="tap-label">여기를 눌러요</div><div class="tap-ring"></div></div>`);
      this.guideL = mk("left");
      this.guideR = mk("right");
      this.root.append(this.guideL, this.guideR);
    }
    const onL = g === "left" || g === "both";
    const onR = g === "right" || g === "both";
    this.guideL.classList.toggle("on", onL);
    this.guideR!.classList.toggle("on", onR);
    this.hintL.classList.toggle("guide", onL);
    this.hintR.classList.toggle("guide", onR);
    this.hintL.classList.toggle("nope", g !== null && !onL);
    this.hintR.classList.toggle("nope", g !== null && !onR);
  }

  flashHint(side: Side) {
    const el = side === "left" ? this.hintL : this.hintR;
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 90);
  }

  /** 0..1: 눈치 바 위기 정도. 화면 가장자리가 붉게 맥동한다 */
  private dangerK = -1;
  setDanger(k: number) {
    const q = Math.round(k * 20) / 20; // 5% 단위로만 바꾼다(매 프레임 스타일 쓰기 방지)
    if (q === this.dangerK) return;
    this.dangerK = q;
    this.vignette.style.opacity = q > 0 ? String(0.25 + 0.75 * q) : "0";
    this.vignette.classList.toggle("on", q > 0);
    this.vignette.style.setProperty("--throb", `${0.62 - 0.32 * q}s`);
  }

  private speedArt: { gold?: HTMLCanvasElement; rainbow?: HTMLCanvasElement } = {};

  /** 집중선 그림을 화면 크기의 절반 해상도로 한 번만 그려 둔다. 크기가 그대로면 보이기만 바꾼다 */
  private drawSpeedLines(rainbow: boolean) {
    const key = rainbow ? "rainbow" : "gold";
    let cv = this.speedArt[key];
    const w = Math.max(1, Math.round(this.root.clientWidth * 0.7)); // 화면의 140% 크기를 절반 해상도로
    const ht = Math.max(1, Math.round(this.root.clientHeight * 0.7));
    if (!cv) {
      cv = this.speedArt[key] = document.createElement("canvas");
      this.speed.append(cv);
    }
    if (cv.width !== w || cv.height !== ht) {
      cv.width = w;
      cv.height = ht;
      const c = cv.getContext("2d");
      if (c) {
        const cx = w / 2;
        const cy = ht * 0.58;
        const R = Math.hypot(w, ht);
        const colors = rainbow ? ["255,90,90", "255,225,77", "76,217,100", "63,169,255", "155,107,255"] : ["255,244,190"];
        const step = rainbow ? 5 : 9;
        const n = 360 / step;
        // 가운데가 진하고 가장자리가 옅은 부채꼴을 겹쳐 그린다
        for (let i = 0; i < n; i++) {
          c.fillStyle = `rgba(${colors[i % colors.length]},0.5)`;
          const mid = ((i * step + 5 - 90) * Math.PI) / 180;
          for (const half of [0.8, 0.5]) {
            const a = (half * Math.PI) / 180;
            c.beginPath();
            c.moveTo(cx, cy);
            c.lineTo(cx + Math.cos(mid - a) * R, cy + Math.sin(mid - a) * R);
            c.lineTo(cx + Math.cos(mid + a) * R, cy + Math.sin(mid + a) * R);
            c.fill();
          }
        }
        // 가운데(줄과 캐릭터)는 비운다
        c.globalCompositeOperation = "destination-in";
        c.translate(cx, cy);
        c.scale(w * 0.36, ht * 0.3);
        const m = c.createRadialGradient(0, 0, 0.45, 0, 0, 1);
        m.addColorStop(0, "rgba(0,0,0,0)");
        m.addColorStop(1, "#000");
        c.fillStyle = m;
        c.fillRect(-10, -10, 20, 20);
      }
    }
    if (this.speedArt.gold) this.speedArt.gold.hidden = rainbow;
    if (this.speedArt.rainbow) this.speedArt.rainbow.hidden = !rainbow;
  }

  /** 질주 모드 집중선·금빛 테두리(무지개 질주는 무지개빛) */
  speedLines(on: boolean, rainbow = false) {
    if (on) this.drawSpeedLines(rainbow);
    this.speed.classList.toggle("on", on);
    this.speed.classList.toggle("rainbow", on && rainbow);
  }

  comboPop(text: string, x = 0.5, y = 0.22) {
    const el = h(`<div class="combo-pop"></div>`);
    el.textContent = text;
    el.style.left = `${x * 100}%`;
    el.style.top = `${y * 100}%`;
    this.root.append(el);
    setTimeout(() => el.remove(), 900);
  }

  /** 큰 축하: 화면 테두리가 금빛으로 번쩍이고 위쪽에 큰 글자가 뜬다(앞사람 시선은 가리지 않는 높이) */
  milestone(text: string) {
    const glow = h(`<div class="edge-glow" aria-hidden="true"></div>`);
    const el = h(`<div class="combo-pop milestone"></div>`);
    el.textContent = text;
    this.root.append(glow, el);
    setTimeout(() => {
      glow.remove();
      el.remove();
    }, 1200);
  }

  /** 지난 프레임에 쓴 값(바뀐 것만 DOM에 쓴다) */
  private hudPrev = { count: -1, score: -1, mult: -1, idle: false, danger: false, half: false, nunchi: -1, rush: -1 };

  update(g: Game) {
    const P = this.hudPrev;
    if (g.count !== this.lastCount) {
      if (this.lastCount >= 0 && g.count > this.lastCount) {
        // 강제 리플로(offsetWidth) 없이 Web Animations로 튕긴다
        this.countEl.parentElement!.animate([{ transform: "scale(1)" }, { transform: "scale(1.25)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 180, easing: "ease-out" });
      }
      this.lastCount = g.count;
    }
    if (g.count !== P.count) this.countEl.textContent = fmt((P.count = g.count));
    const uw = g.stage.id === "underworld";
    if (this.stageEl.hidden === uw) this.stageEl.hidden = !uw;
    if (g.score !== P.score) this.scoreEl.textContent = `${fmt((P.score = g.score))}점`;
    const m = comboMultiplier(g.perfectStreak);
    if (m !== P.mult) {
      P.mult = m;
      this.multEl.textContent = `×${m}`;
      this.multEl.classList.toggle("off", m <= 1);
    }
    const idle = !g.nunchiActive;
    if (idle !== P.idle) this.nunchiEl.classList.toggle("idle", (P.idle = idle));
    const danger = g.nunchiActive && g.nunchi > 0.7 && g.phase === "playing";
    if (danger !== P.danger) this.nunchiEl.classList.toggle("danger", (P.danger = danger));
    // 저승 튜토리얼 도깨비 멈춤: 절반 찬 눈치 바를 깜빡여 짚는다
    const half = g.dkHold && g.phase === "playing";
    if (half !== P.half) this.nunchiEl.classList.toggle("half", (P.half = half));
    // 0.5% 단위로만 갱신(눈에 띄지 않는 변화는 쓰지 않는다)
    const nk = Math.round(Math.min(1, Math.max(0, g.nunchi)) * 200) / 200;
    if (nk !== P.nunchi) {
      P.nunchi = nk;
      this.nunchiFill.style.transform = `scaleX(${nk})`;
    }
    this.updatePhoenix(g);
    this.updateSkill(g);
    this.updateRainbow(g);
    if (this.perkEl && g.perkOffer) {
      const left = g.perkT / TUNING.perkChoiceSec;
      if (this.perkBar) this.perkBar.style.transform = `scaleX(${Math.round(left * 200) / 200})`;
      // 처음 잠깐은 연타가 그대로 고르지 않게 입력을 받지 않는다: 그동안 카드를 살짝 흐리게
      this.perkEl.classList.toggle("lock", TUNING.perkChoiceSec - g.perkT < TUNING.perkInputLockSec);
    }
    if (this.rushFill && g.phase === "rush") {
      const rk = Math.round(Math.max(0, g.rushT / (g.rushMax || 1)) * 200) / 200;
      if (rk !== P.rush) {
        P.rush = rk;
        this.rushFill.style.transform = `scaleX(${rk})`;
      }
    }
  }

  /** 줄 특전 고르기: 화면 아래 왼쪽·오른쪽에 카드 2장. 고르는 동안 게임이 멈추므로 아래쪽을 가려도 된다.
   *  카드는 터치를 받지 않는다(pointer-events: none) → 화면 왼쪽·오른쪽 절반 터치가 그대로 고르기가 된다 */
  perkOffer(offer: PerkId[], owned: readonly PerkId[], duration: number, round = 1, of = 1) {
    this.perkEl?.remove();
    // 앞서 고른 카드가 사라지는 연출(0.45초) 중이면 바로 치운다: 두 장짜리 화면이 겹쳐 두 번 뜬 것처럼 보이지 않게
    for (const old of this.root.querySelectorAll(".perk-pick")) old.remove();
    const card = (id: PerkId, cls: string, key: string) => {
      const d = perkDef(id);
      const lv = perkLevel(owned, id);
      const max = perkMax(id);
      // 단계 점: 이미 가진 단계는 채우고, 이번에 오를 단계는 반짝인다(최대 1단계짜리는 점이 없다)
      const pips = max > 1 ? `<span class="perk-pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? "on" : i === lv ? "new" : ""}"></i>`).join("")}</span>` : "";
      const badge = lv > 0 ? `<span class="perk-up">강화</span>` : "";
      return `<div class="perk-card ${cls}" style="--tint:${d.tint}">
        <span class="perk-badge"><span class="tf">${d.icon}</span>${badge}</span>
        <b>${d.name}</b><span class="perk-desc">${d.desc}</span>${pips}
        <span class="perk-key">${key}</span>
      </div>`;
    };
    const cards = offer.length === 1 ? card(offer[0], "c", "아무 쪽이나 터치") : card(offer[0], "l", "왼쪽 터치") + card(offer[1], "r", "오른쪽 터치");
    this.perkEl = h(`<div class="perk-pick lock" role="dialog" aria-label="줄 특전 고르기">
      <div class="perk-head"><span class="tf">🎁</span>${of > 1 ? (round > 1 ? `한 번 더 골라요 ${round}/${of}` : `특전 사! 두 번 골라요 ${round}/${of}`) : "줄 특전을 골라요"}</div>
      <div class="perk-cards">${cards}</div>
      <div class="perk-timer"><div></div></div>
    </div>`);
    this.perkBar = this.perkEl.querySelector(".perk-timer > div");
    this.perkEl.dataset.sec = String(duration);
    this.root.append(this.perkEl);
  }

  /** 고른 카드를 잠깐 강조하고 닫는다. side가 null이면(시간 초과·새 판) 바로 닫는다 */
  perkPick(side: "left" | "right" | null) {
    const el = this.perkEl;
    this.perkEl = this.perkBar = null;
    if (!el) return;
    if (!side) return el.remove();
    const picked = el.querySelector(".perk-card.c") ?? el.querySelector(side === "left" ? ".perk-card.l" : ".perk-card.r");
    picked?.classList.add("picked");
    el.classList.add("done");
    setTimeout(() => el.remove(), 450);
  }

  /** HUD의 특전 칸: 고른 특전 아이콘과 단계. 다 쓴 특전(비상 애교)은 흐리게 남긴다 */
  updatePerks(perks: readonly PerkId[], spent: readonly PerkId[] = []) {
    const ids = [...new Set(perks)];
    this.perkChips.hidden = !ids.length;
    this.perkChips.innerHTML = ids
      .map((id) => {
        const lv = perkLevel(perks, id);
        const used = spent.includes(id);
        const name = used ? `${perkDef(id).name}(다 씀)` : perkDef(id).name;
        return `<span class="perk-chip${used ? " spent" : ""}" style="--tint:${perkDef(id).tint}" title="${name}" aria-label="${name}"><span class="tf">${perkDef(id).icon}</span>${lv > 1 ? `<small>${lv}</small>` : ""}</span>`;
      })
      .join("");
  }

  /** 무지개 티켓 칸: 1장 이상 모았을 때만 보인다. 늘면 한 번 튕긴다 */
  private updateRainbow(g: Game) {
    const n = g.rainbowTickets;
    if (n === this.rainbowPrev) return;
    const up = n > this.rainbowPrev && this.rainbowPrev >= 0;
    this.rainbowPrev = n;
    const need = TUNING.rainbowTicketNeed;
    this.rainbowEl.hidden = n <= 0;
    this.rainbowPips.innerHTML = Array.from({ length: need }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("");
    if (up) this.rainbowEl.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
  }

  floatText(text: string, x: number, y: number, cls = "", ms = 850) {
    const el = h(`<div class="float ${cls}"></div>`);
    el.textContent = text;
    el.style.left = `${x * 100}%`;
    el.style.top = `${y * 100}%`;
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
  }

  bubble(text: string, x: number, y: number, ms = 1600, wrap = false): HTMLElement {
    const el = h(`<div class="bubble${wrap ? " wrap" : ""}"></div>`);
    el.textContent = text;
    Ui.placeBubble(el, x, y);
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }

  private stageGoEl: HTMLElement | null = null;
  /**
   * 새 세계에 내려온 뒤 '시작하기' 버튼. 누를 때까지 카운트다운을 시작하지 않아 안내·대사를 천천히 읽을 수 있다.
   * 떠 있는 동안 튜토리얼 카드는 버튼 위로 올린다
   */
  stageGo(onGo: (() => void) | null) {
    this.stageGoEl?.remove();
    this.stageGoEl = null;
    this.tutorial?.classList.toggle("lifted", !!onGo);
    if (!onGo) return;
    const el = h(`<div class="stage-go"><button class="btn" type="button">시작하기</button></div>`);
    el.querySelector("button")!.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onGo();
    });
    this.root.append(el);
    this.stageGoEl = el;
  }

  /** 내 캐릭터의 말풍선: 파란 테두리 + '나' 이름표, 꼬리가 플레이어 머리를 가리킨다 */
  sayMe(text: string, x: number, y: number, ms = 1600): HTMLElement {
    const el = h(`<div class="bubble wrap me"><span class="who">나</span><span data-t></span></div>`);
    el.querySelector("[data-t]")!.textContent = text;
    Ui.placeBubble(el, x, y);
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }

  /** 염라대왕 말풍선: 붉은 테두리와 '염라대왕' 이름표 */
  sayKing(text: string, x: number, y: number, ms = 1600): HTMLElement {
    const el = h(`<div class="bubble wrap me king"><span class="who">염라대왕</span><span data-t></span></div>`);
    el.querySelector("[data-t]")!.textContent = text;
    Ui.placeBubble(el, x, y);
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }

  /** 말풍선을 화면 좌표(0..1)로 옮긴다(따라다니는 말풍선용) */
  static placeBubble(el: HTMLElement, x: number, y: number) {
    el.style.left = `${Math.min(0.8, Math.max(0.2, x)) * 100}%`;
    el.style.top = `${y * 100}%`;
  }

  showBanner(title: string, sub = "", gold = false, rush = false, top = false, rainbow = false) {
    this.hideBanner();
    this.banner = h(`<div class="banner ${gold ? "gold" : ""} ${top ? "top" : ""} ${rainbow ? "rainbow" : ""}"><span data-t></span><span class="sub" data-sub></span>${rush ? '<div class="rush-bar"><div></div></div>' : ""}</div>`);
    this.banner.querySelector("[data-t]")!.textContent = title;
    const subEl = this.banner.querySelector("[data-sub]") as HTMLElement;
    subEl.textContent = sub;
    if (!sub) subEl.remove();
    this.rushFill = rush ? (this.banner.querySelector(".rush-bar > div") as HTMLElement) : null;
    this.hudPrev.rush = -1;
    this.root.append(this.banner);
  }

  /** 잠깐 띄웠다가 ms 뒤에 내린다(그 사이 다른 배너로 바뀌었으면 건드리지 않는다) */
  /** cls: 위치·모양을 바꿀 클래스(예: under-tut = 위로 올라간 안내 카드 밑) */
  flashBanner(title: string, ms: number, sub = "", cls = "") {
    this.showBanner(title, sub);
    if (cls) this.banner?.classList.add(cls);
    const shown = this.banner;
    setTimeout(() => {
      if (this.banner === shown) this.hideBanner();
    }, ms);
  }

  hideBanner() {
    this.banner?.remove();
    this.banner = null;
    this.rushFill = null;
  }

  /** 튜토리얼 끄기 체크박스를 바꿨을 때(off=true면 끔). stage: 어느 스테이지 튜토리얼인지 */
  onTutorialToggle?: (off: boolean, stage: string) => void;
  private tutStepEl: HTMLElement | null = null;
  private tutStepN = 0;
  private tutStage = "queue";
  private tutTextEl: HTMLElement | null = null;
  private tutDk: TutDk | null = null;
  private centerCue: HTMLElement | null = null;

  showTutorial(on: boolean, stage = "queue") {
    this.tutorial?.remove();
    this.tutorial = null;
    this.tutStepEl = null;
    this.tutTextEl = null;
    this.tutStepN = 0;
    this.tutDk = null;
    this.tutStage = stage;
    this.showCenterCue(false);
    if (!on) return;
    // 지구 탈출·화성은 도깨비 안내에 새치기 NPC 안내가 더 붙는다(카드 모양도 같다)
    const esc = stage === "escape" || stage === "mars";
    const uw = stage === "underworld" || esc;
    this.tutorial = h(`
      <div class="tutorial${uw ? " uw" : ""}${esc ? " esc" : ""}">
        <p class="tut-text" data-tt>${uw ? TUT_DK[stage as keyof typeof TUT_DK].before : "틈 뒷사람이 <b>보는 쪽 반대편</b>으로 돌아 들어가요"}</p>
        <div class="tut-row">
          <span class="tut-step">${stage === "mars" ? "화성 안내" : esc ? "지구 탈출 안내" : uw ? "저승 안내" : "처음 3명 안내 · <b data-ts>1</b>/3"}</span>
          <label class="tut-off"><input type="checkbox" data-to /><span>튜토리얼 끄기</span></label>
        </div>
      </div>`);
    this.tutStepEl = this.tutorial.querySelector("[data-ts]");
    this.tutTextEl = this.tutorial.querySelector("[data-tt]");
    const cb = this.tutorial.querySelector<HTMLInputElement>("[data-to]")!;
    cb.addEventListener("change", () => {
      if (!cb.checked) return;
      this.onTutorialToggle?.(true, stage);
      this.showTutorial(false);
    });
    this.root.append(this.tutorial);
  }

  private fadeEl: HTMLElement | null = null;

  /** 화면 전체 흰 번쩍(부딪힘) */
  flash() {
    const el = h(`<div class="screen-flash" aria-hidden="true"></div>`);
    this.root.append(el);
    setTimeout(() => el.remove(), 400);
  }

  /** 화면을 검게 덮는다/걷는다(세계 전환) */
  fade(on: boolean) {
    if (!this.fadeEl) {
      this.fadeEl = h(`<div class="screen-fade" aria-hidden="true"></div>`);
      this.root.append(this.fadeEl);
    }
    const el = this.fadeEl;
    requestAnimationFrame(() => el.classList.toggle("on", on));
  }

  private cineEl: HTMLElement | null = null;
  /** 시네마컷 화면: 위아래 검은 띠 + 자막 + 건너뛰기. 떠 있는 동안 점수 등은 숨긴다. null이면 걷는다 */
  cinema(onSkip: (() => void) | null) {
    this.cineEl?.remove();
    this.cineEl = null;
    this.root.classList.toggle("cine-on", !!onSkip);
    if (!onSkip) return;
    const el = h(`<div class="cine"><p class="cine-text" role="status" data-c></p><button class="cine-skip" type="button">건너뛰기</button></div>`);
    el.querySelector("button")!.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onSkip();
    });
    this.root.append(el);
    this.cineEl = el;
  }

  /** 시네마컷 자막 */
  cineText(text: string) {
    const p = this.cineEl?.querySelector<HTMLElement>("[data-c]");
    if (!p) return;
    p.textContent = text;
    p.classList.remove("in");
    void p.offsetWidth; // 나타나는 움직임을 다시 튼다
    p.classList.add("in");
  }

  /** 새 세계 이름 카드(1초 남짓) */
  stageCard(name: string, sub: string, low = false) {
    const el = h(`<div class="stage-title${low ? " low" : ""}" role="status"><b>${name}</b><span>${sub}</span></div>`);
    this.root.append(el);
    setTimeout(() => el.remove(), 4000);
  }

  /** 저승 튜토리얼: 도깨비 틈 앞 → 들어온 직후 멈춤(눈치 바 절반·곧장 앞 틈으로) → 그 뒤 */
  tutorialDokkaebi(state: TutDk) {
    const st = this.tutStage in TUT_DK ? (this.tutStage as keyof typeof TUT_DK) : null;
    if (!this.tutorial || !st || state === this.tutDk) return;
    this.tutDk = state;
    this.tutorial.classList.toggle("hold", state === "hold" || state === "cutHold");
    // 새치기꾼 멈춤: 눌러야 할 가운데 버튼을 가리지 않게 카드를 그 위로 올린다
    this.tutorial.classList.toggle("cut", state === "cutHold");
    if (this.tutTextEl) this.tutTextEl.innerHTML = TUT_DK[st][state];
  }

  private showCenterCue(on: boolean) {
    if (!on) {
      this.centerCue?.remove();
      this.centerCue = null;
      return;
    }
    if (this.centerCue) return;
    this.centerCue = h(`<div class="center-cue" aria-hidden="true">${chevronDown}<span>가운데!</span></div>`);
    this.root.append(this.centerCue);
  }

  /** 튜토리얼 안내 단계(1..3)를 갱신한다 */
  tutorialStep(n: number) {
    if (!this.tutStepEl || n === this.tutStepN) return;
    this.tutStepN = n;
    this.tutStepEl.textContent = String(n);
  }

  get tutorialShown() {
    return this.tutorial !== null;
  }

  private pathSvg: SVGSVGElement | null = null;
  private pathKey = "";
  /** 화살표 하나마다 [밑선, 선, 화살촉]. 움직일 때는 태그를 새로 만들지 않고 좌표만 바꾼다 */
  private pathEls: SVGElement[][] = [];
  private rootSize: [number, number] | null = null;

  /** 튜토리얼 이동 화살표: 화면 좌표(0..1) 점 네 개짜리 길을 곡선 화살표로 그린다(빈 배열이면 끈다) */
  guidePath(paths: { x: number; y: number }[][]) {
    if (!this.pathSvg) {
      const ns = "http://www.w3.org/2000/svg";
      this.pathSvg = document.createElementNS(ns, "svg");
      this.pathSvg.setAttribute("class", "guide-path");
      this.pathSvg.setAttribute("aria-hidden", "true");
      this.root.insertBefore(this.pathSvg, this.hud);
    }
    if (!paths.length) {
      if (this.pathKey !== "") {
        this.pathKey = "";
        this.pathEls = [];
        this.pathSvg.replaceChildren();
      }
      return;
    }
    if (!this.rootSize) {
      this.rootSize = [this.root.clientWidth, this.root.clientHeight];
      window.addEventListener("resize", () => (this.rootSize = null), { once: true });
    }
    const [w, ht] = this.rootSize;
    const P = (p: { x: number; y: number }) => [Math.round(p.x * w), Math.round(p.y * ht)] as const;
    const out: [string, string][] = [];
    for (const pts of paths) {
      const [a, b, c, d] = pts.map(P);
      // 한 번의 3차 곡선으로 이어 타원 호처럼 부드럽게 휘게 한다. 화살촉이 들어갈 만큼 끝을 조금 남긴다
      const ang = Math.atan2(d[1] - c[1], d[0] - c[0]);
      const L = 26;
      const e = [Math.round(d[0] - Math.cos(ang) * L * 0.6), Math.round(d[1] - Math.sin(ang) * L * 0.6)];
      const path = `M${a[0]} ${a[1]} C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${e[0]} ${e[1]}`;
      const tip = (k: number) => `${Math.round(d[0] + Math.cos(ang + k) * -L)},${Math.round(d[1] + Math.sin(ang + k) * -L)}`;
      const head = `${d[0]},${d[1]} ${tip(0.6)} ${tip(-0.6)}`;
      out.push([path, head]);
    }
    const key = out.join("|");
    if (key === this.pathKey) return;
    this.pathKey = key;
    if (this.pathEls.length !== out.length) {
      this.pathSvg.innerHTML = out.map(() => '<g class="gp"><path class="gp-under"/><path class="gp-line"/><polygon class="gp-head"/></g>').join("");
      this.pathEls = [...this.pathSvg.children].map((g) => [...g.children] as SVGElement[]);
    }
    out.forEach(([path, head], i) => {
      const [under, line, tip] = this.pathEls[i];
      under.setAttribute("d", path);
      line.setAttribute("d", path);
      tip.setAttribute("points", head);
    });
  }

  // ───────── 화면 ─────────

  closeScreen() {
    this.wardrobeOpen = this.wardrobeClose = null;
    this.screen?.remove();
    this.screen = null;
  }

  private open(el: HTMLElement) {
    this.closeScreen();
    this.screen = el;
    this.root.append(el);
    return el;
  }

  private titleRender: (() => void) | null = null;
  /** 처음 화면에서 캐릭터를 넘겨 봤는지(서버 동기화가 보던 캐릭터를 바꾸지 않게) */
  titleBrowsed = false;

  /** 타이틀이 열려 있으면 다시 그린다(결제·광고 보상 뒤) */
  refreshTitle() {
    this.titleRender?.();
  }

  /** 처음 화면이 열려 있을 때 옷장을 연다(결과 화면의 '옷장 보기'). focus면 그 의상을 고른 채로 */
  openWardrobe(focus?: CostumeId) {
    this.wardrobeOpen?.(focus);
  }

  private wardrobeOpen: ((focus?: CostumeId) => void) | null = null;
  private wardrobeClose: (() => void) | null = null;

  /** 옷장이 열려 있으면 닫고 true(안드로이드 뒤로 가기용) */
  closeWardrobe(): boolean {
    if (!this.wardrobeClose) return false;
    this.wardrobeClose();
    return true;
  }

  /** 판 도중 특별한 손님을 제쳐 도감에 처음 실렸다는 알림 */
  guestFound(id: CostumeId) {
    this.root.querySelector(".guest-pop")?.remove();
    const el = guestPop(id);
    this.root.append(el);
    setTimeout(() => el.classList.add("out"), 1400);
    setTimeout(() => el.remove(), 1600);
  }

  title(opts: TitleOptions) {
    this.titleBrowsed = false;
    let ci = Math.max(0, CHARACTERS.findIndex((c) => c.id === profile.selected));
    let ti = Math.max(0, THEMES.findIndex((t) => t.id === profile.selectedTheme));
    const el = this.open(
      h(`
      <div class="screen">
        <div class="top-left"><button class="icon-btn light" data-rules aria-label="게임 방법 보기">${helpIcon}</button><button class="icon-btn light" data-gfx aria-label="그래픽 설정">${settingsIcon}</button><button class="icon-btn light" data-mute></button><span class="chip" data-coins></span></div>
        ${LOGO}
        <div class="ret-row">
          <button class="ret-chip" type="button" data-streak></button>
          <button class="ret-chip" type="button" data-goals></button>
          <div class="event-banner" data-event hidden><b data-event-t></b><span data-event-s></span></div>
        </div>
        <div class="spacer"></div>
        <div class="card title-card">
          <div class="chars">
            <button class="icon-btn" data-prev aria-label="이전 캐릭터">${chevronLeft}</button>
            <div class="char-info"><b data-name></b><div class="char-descs">${CHARACTERS.map((c) => `<span data-desc="${c.id}">${c.ability}</span>`).join("")}</div></div>
            <button class="icon-btn" data-next aria-label="다음 캐릭터">${chevronRight}</button>
          </div>
          <!-- 줄 선택: 모바일에서 카드가 캐릭터를 가려 잠시 숨긴다(저장된 줄로 시작). 다시 쓰려면 style을 지운다 -->
          <div data-theme-picker style="display:none">
          <div class="chars">
            <button class="icon-btn" data-tprev aria-label="이전 줄">${chevronLeft}</button>
            <div class="char-info"><b data-tname></b><span data-tdesc></span></div>
            <button class="icon-btn" data-tnext aria-label="다음 줄">${chevronRight}</button>
          </div>
          <div class="btn-row lock-row" data-theme-lock>
            <button class="btn gold" data-theme-buy></button>
            <button class="btn secondary" data-theme-iap></button>
          </div>
          </div>
          <div class="item-row">
            <span class="item-name">💕 애교부리기 <b data-items></b><span class="item-limit">게임당 1회 사용</span></span>
            <span class="item-desc">새치기하다 들켜도 애교로 한 번 넘어가요.</span>
            <button class="btn sm coin-btn" data-item-buy></button>
          </div>
          <!-- 시작하기와 해금 버튼은 같은 자리를 나눠 쓴다: 캐릭터를 넘겨도 카드 높이가 그대로다 -->
          <div class="start-line">
          <button class="wd-open" type="button" data-wardrobe></button>
          <div class="start-slot">
            <button class="btn" data-start>시작하기</button>
            <div class="btn-row" data-char-lock>
              <button class="btn gold" data-char-buy></button>
              <button class="btn secondary" data-char-iap></button>
            </div>
            <button class="streak-lock" type="button" data-char-streak hidden></button>
          </div>
          </div>
          <div class="btn-row">
            <button class="btn secondary stage-open" data-stages hidden></button>
            <button class="btn secondary rank-open" data-rank>${trophyIcon}랭킹 보기</button>
          </div>
          <p class="title-best" data-best></p>
          <button class="link-btn" data-adfree></button>
        </div>
      </div>`),
    );
    const $ = <T extends HTMLElement = HTMLElement>(q: string) => el.querySelector(q) as T;
    const start = $<HTMLButtonElement>("[data-start]");
    /** 열려 있는 옷장 카드 */
    let wardrobe: Wardrobe | null = null;
    const drawCoins = () => ($("[data-coins]").innerHTML = `${fmt(profile.coins)}<span>코인</span>`);
    const render = () => {
      if (!el.isConnected) return;
      const c = CHARACTERS[ci];
      const owned = profile.unlocked.includes(c.id);
      $("[data-name]").textContent = c.name;
      // 설명은 모두 한 칸에 겹쳐 두고 지금 것만 보인다: 칸 높이가 가장 긴 설명에 맞춰 늘 같다
      el.querySelectorAll<HTMLElement>("[data-desc]").forEach((d) => {
        const on = d.dataset.desc === c.id;
        d.classList.toggle("on", on);
        if (on) d.textContent = c.ability;
      });
      // 출석으로만 여는 캐릭터(황금왕): 사는 버튼 대신 연속 출석 진행을 보여 준다
      const byStreak = c.unlockBy === "streak";
      $("[data-char-lock]").style.display = owned || byStreak ? "none" : "";
      const sl = $<HTMLButtonElement>("[data-char-streak]");
      sl.hidden = owned || !byStreak;
      if (byStreak && !owned) sl.innerHTML = `<span class="tf">🔥</span><span>${TUNING.goldKing.unlockDays}일 연속 출석하면 열려요 (${Math.min(liveStrict(), TUNING.goldKing.unlockDays)}/${TUNING.goldKing.unlockDays}일)</span>`;
      const cb = $<HTMLButtonElement>("[data-char-buy]");
      cb.textContent = `${fmt(c.price)}코인 해금`;
      cb.disabled = profile.coins < c.price;
      const cIap = opts.price("character", c.id);
      $("[data-char-iap]").style.display = cIap ? "" : "none";
      $("[data-char-iap]").textContent = cIap ? `${cIap} 결제` : "";

      const t = THEMES[ti];
      const tOwned = profile.unlockedThemes.includes(t.id);
      $("[data-tname]").textContent = `${t.name} 줄`;
      $("[data-tdesc]").textContent = tOwned ? "이 줄부터 시작해요" : "잠긴 줄이에요";
      $("[data-theme-lock]").style.display = tOwned ? "none" : "";
      const tb = $<HTMLButtonElement>("[data-theme-buy]");
      tb.textContent = `${fmt(t.price)}코인 해금`;
      tb.disabled = profile.coins < t.price;
      const tIap = opts.price("theme", t.id);
      $("[data-theme-iap]").style.display = tIap ? "" : "none";
      $("[data-theme-iap]").textContent = tIap ? `${tIap} 결제` : "";

      $("[data-items]").textContent = `${profile.phoneItems}/${PHONE_ITEM_MAX}`;
      const full = profile.phoneItems >= PHONE_ITEM_MAX;
      const ib = $<HTMLButtonElement>("[data-item-buy]");
      ib.innerHTML = `${coinIcon}${PHONE_ITEM_PRICE}코인`;
      ib.setAttribute("aria-disabled", String(full || profile.coins < PHONE_ITEM_PRICE));

      start.style.display = owned && tOwned ? "" : "none";
      drawCoins();
      const today = todayKst();
      const sc = liveStreak();
      const checkedToday = profile.streak.last === today;
      const streakEl = $("[data-streak]");
      streakEl.classList.toggle("on", checkedToday);
      streakEl.innerHTML = `<span class="ret-ic tf">🔥</span><span>${sc > 0 ? `${sc}일` : "출석 불꽃"}</span>${checkedToday ? `<span class="ret-done">${checkSvg}출석</span>` : ""}`;
      const gIds = goalsFor(today);
      const gDay = profile.goals.date === today ? profile.goals : null;
      const gDone = gDay ? gIds.filter((id) => goalDone(id, gDay)).length : 0;
      const goalsEl = $("[data-goals]");
      goalsEl.classList.toggle("on", gDone === gIds.length);
      goalsEl.innerHTML = `<span class="ret-ic tf">🎯</span><span>오늘의 목표</span><span class="ret-pips" aria-label="${gDone}/${gIds.length}">${gIds.map((_, i) => `<i class="${i < gDone ? "on" : ""}"></i>`).join("")}</span>${chevronRight}`;
      // 이벤트 배너(원격 설정): 출석·목표 칩 아래 한 줄. 시작하기보다 위에 있지만 누르는 버튼이 아니라 안내만 한다
      const ev = activeEvent();
      const evEl = $("[data-event]");
      evEl.hidden = !ev;
      if (ev) {
        $("[data-event-t]").textContent = ev.title;
        const sub = $("[data-event-s]");
        sub.textContent = ev.sub;
        sub.hidden = !ev.sub;
      }
      const ttl = titleFor(profile.bestCount).name;
      // 줄이 바뀌어도 칭호·점수 가운데가 끊기지 않게 항목 안의 빈칸은 붙여 둔다
      const bestParts = [ttl, `최고 ${fmt(profile.bestScore)}점`, `${fmt(profile.bestCount)}명`];
      $("[data-best]").textContent = profile.bestScore > 0 ? bestParts.map((x) => x.replace(/ /g, "\u00a0")).join("\u00a0· ") : "첫 새치기에 도전해 보세요";
      // 스테이지 선택 버튼: 처음 1000명을 넘겨 다음 세계를 연 사람에게만 보인다(숨겨진 발견 요소)
      const sp = $<HTMLButtonElement>("[data-stages]");
      const open = STAGES.filter((s) => s.playable && profile.unlockedStages.includes(s.id));
      sp.hidden = open.length < 2;
      if (open.length >= 2) {
        let fresh = false;
        try {
          fresh = localStorage.getItem("ssk-stage-select-seen") !== "1";
        } catch {
          /* noop */
        }
        const cur = STAGES.find((s) => s.id === profile.selectedStage) ?? STAGES[0];
        sp.innerHTML = `<span class="stage-open-t">${ticketIcon}스테이지 선택</span><small>${cur.order} · ${cur.name}</small>${fresh ? `<em class="stage-new">NEW</em>` : ""}`;
      }
      const adfree = opts.price("adFree");
      const af = $("[data-adfree]");
      af.style.display = adfree && !profile.adFree ? "" : "none";
      af.textContent = adfree ? `전면 광고 없애기 · ${adfree}` : "";
      const wb = $("[data-wardrobe]");
      const freshGuest = hasNewGuest();
      wb.innerHTML = `${hangerIcon}<span>옷장</span>${freshGuest ? '<em class="stage-new">NEW</em>' : ""}`;
      wb.setAttribute("aria-label", freshGuest ? "옷장 열기, 새로 만난 손님 있음" : "옷장 열기");
      wardrobe?.render();
      if (owned) opts.onSelect(c.id);
      opts.onPreview(c.id);
      opts.onLayout();
      if (tOwned) opts.onSelectTheme(t.id);
    };
    this.titleRender = render;
    const step = (d: number) => () => {
      this.titleBrowsed = true;
      ci = (ci + CHARACTERS.length + d) % CHARACTERS.length;
      render();
    };
    const tstep = (d: number) => () => {
      ti = (ti + THEMES.length + d) % THEMES.length;
      render();
    };
    // 옷장: 처음 화면 카드 자리에 옷장 카드를 끼운다(카메라는 첫 번째 .card와 .ret-row를 보고 캐릭터를 맞추므로 앞에 넣는다)
    const titleCard = $(".title-card");
    const canWear = (i: number) => i === ci || profile.unlocked.includes(CHARACTERS[i].id);
    this.wardrobeClose = null;
    this.wardrobeOpen = (focus) => {
      if (wardrobe || !el.isConnected) return;
      this.titleBrowsed = true; // 여는 동안 서버 동기화가 처음 화면을 새로 그려 옷장이 닫히지 않게
      const topLine = h('<div class="ret-row wd-top" aria-hidden="true"></div>');
      opts.onWardrobe(true);
      wardrobe = createWardrobe(
        {
          onPreview: opts.onPreviewCostume,
          onBuy: (id) => {
            const ok = opts.onBuyCostume(id);
            drawCoins();
            return ok;
          },
          onWear: opts.onWearCostume,
          onClose: () => this.closeWardrobe(),
          canStep: () => CHARACTERS.filter((_, i) => canWear(i)).length > 1,
          onStep: (d) => {
            let i = ci;
            do i = (i + CHARACTERS.length + d) % CHARACTERS.length;
            while (!canWear(i));
            ci = i;
            render();
          },
        },
        focus,
      );
      el.classList.add("wd-on");
      el.prepend(topLine);
      titleCard.before(wardrobe.el);
      this.wardrobeClose = () => {
        this.wardrobeClose = null;
        wardrobe?.el.remove();
        wardrobe = null;
        topLine.remove();
        el.classList.remove("wd-on");
        opts.onWardrobe(false);
        render();
        $("[data-wardrobe]").focus({ preventScroll: true });
      };
      opts.onLayout();
    };
    $("[data-wardrobe]").addEventListener("click", () => this.openWardrobe());
    $("[data-prev]").addEventListener("click", step(-1));
    $("[data-next]").addEventListener("click", step(1));
    $("[data-tprev]").addEventListener("click", tstep(-1));
    $("[data-tnext]").addEventListener("click", tstep(1));
    $("[data-char-buy]").addEventListener("click", () => {
      opts.onBuy(CHARACTERS[ci].id);
      render();
    });
    $("[data-theme-buy]").addEventListener("click", () => {
      opts.onBuyTheme(THEMES[ti].id);
      render();
    });
    $("[data-char-iap]").addEventListener("click", () => void opts.onIap("character", CHARACTERS[ci].id));
    $("[data-theme-iap]").addEventListener("click", () => void opts.onIap("theme", THEMES[ti].id));
    $("[data-adfree]").addEventListener("click", () => void opts.onIap("adFree"));
    $("[data-rules]").addEventListener("click", () => this.rulesSheet(() => {}, "닫기"));
    $("[data-gfx]").addEventListener("click", () => this.gfxSheet());
    $("[data-item-buy]").addEventListener("click", () => {
      // 못 사는 때도 버튼은 그대로 두고, 누르면 이유를 알려 준다
      if (profile.phoneItems >= PHONE_ITEM_MAX) return this.toast(`애교부리기가 가득 찼어요 (${PHONE_ITEM_MAX}/${PHONE_ITEM_MAX})`);
      if (profile.coins < PHONE_ITEM_PRICE) return this.toast(`코인이 ${fmt(PHONE_ITEM_PRICE - profile.coins)}개 모자라요`);
      opts.onItemBuy();
      render();
    });
    start.addEventListener("click", opts.onStart);
    $("[data-stages]").addEventListener("click", () => {
      try {
        localStorage.setItem("ssk-stage-select-seen", "1");
      } catch {
        /* noop */
      }
      this.stageSheet(opts.onSelectStage, render);
    });
    $("[data-rank]").addEventListener("click", opts.onRank);
    const openSheet = (view: "goals" | "streak") => () => {
      opts.onGoalsOpen?.(view);
      this.goalsSheet(render, view);
    };
    $("[data-goals]").addEventListener("click", openSheet("goals"));
    $("[data-streak]").addEventListener("click", openSheet("streak"));
    $("[data-char-streak]").addEventListener("click", openSheet("streak"));
    const mute = $<HTMLButtonElement>("[data-mute]");
    const drawMute = (m: boolean) => {
      mute.innerHTML = m ? SPEAKER_OFF : SPEAKER_ON;
      mute.setAttribute("aria-label", m ? "소리 켜기" : "소리 끄기");
    };
    drawMute(opts.muted);
    mute.addEventListener("click", () => drawMute(opts.onToggleMute()));
    render();
  }

  /** 오늘의 목표 시트(view="goals") 또는 출석 불꽃 시트(view="streak"). 보상은 판이 끝날 때 바로 들어온다(받기 버튼 없음) */
  goalsSheet(onClose: () => void, view: "goals" | "streak" = "goals") {
    const today = todayKst();
    const g = profile.goals.date === today ? profile.goals : { ...emptyGoals(), date: today, bestTarget: bestTargetFor(profile.bestCount) };
    const ids = goalsFor(today);
    const tiers = ["쉬움", "보통", "어려움"];
    const rows = ids
      .map((id, i) => {
        const t = goalTarget(id, g);
        const p = Math.min(goalProgress(id, g), t);
        const done = goalDone(id, g);
        const got = g.claimed.includes(i);
        return `<li class="goal-item t${i}${done ? " done" : ""}">
          <span class="goal-ic tf" aria-hidden="true">${GOAL_ICON[id]}</span>
          <div class="goal-body">
            <div class="goal-top"><b>${goalText(id, t)}</b>${got ? `<span class="goal-coin got">${checkSvg}받음</span>` : `<span class="goal-coin"><i class="coin-dot"></i>+${fmt(goalCoins(i))}</span>`}</div>
            <div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${t}" aria-valuenow="${p}"><div style="width:${Math.max(done ? 100 : 0, Math.round((p / t) * 100))}%"></div></div>
            <div class="goal-meta"><span class="goal-tier">${tiers[i]}</span><span class="goal-num">${fmt(p)} / ${fmt(t)}</span></div>
          </div>
        </li>`;
      })
      .join("");
    const all = g.claimed.includes(ALL_CLEAR);
    const doneCount = ids.filter((id) => goalDone(id, g)).length;
    const s = profile.streak;
    const live = liveStreak();
    const checked = s.last === today;
    // 출석 보상표(주기): 이번 주기에 받은 날은 채우고, 다음에 받을 날은 테두리
    const cycle = TUNING.retention.streakCoins.length;
    const doneN = checked ? ((s.count - 1) % cycle) + 1 : live % cycle;
    const nextN = doneN < cycle ? doneN + 1 : 0;
    const dots = TUNING.retention.streakCoins
      .map((c, i) => {
        const n = i + 1;
        const cls = n <= doneN ? "on" : n === nextN ? "next" : "";
        const mid = n <= doneN ? `<span class="sd-stamp tf">🔥</span>` : n === cycle ? `<span class="sd-stamp tf">👑</span>` : `<i class="coin-dot"></i>`;
        return `<li class="streak-day ${cls}${n === cycle ? " last" : ""}"><span>${n}일</span>${mid}<b>${fmt(c)}</b></li>`;
      })
      .join("");
    const kingDays = TUNING.goldKing.unlockDays;
    const kingOwned = profile.unlocked.includes("king");
    const strict = liveStrict();
    const freezeNote = s.last ? (freezeReady(s, today) ? "쉬어 가기권이 있어요. 하루 빠져도 불꽃이 이어져요." : `쉬어 가기권은 ${TUNING.retention.freezeEveryDays - dayDiff(s.freezeAt, today)}일 뒤에 다시 생겨요.`) : "하루 빠져도 불꽃이 이어지는 쉬어 가기권이 있어요.";
    const el = h(`
      <div class="sheet-wrap">
        <div class="sheet rules goals-sheet" role="dialog" aria-labelledby="goals-title">
${view === "goals" ? `
          <div class="gs-head">
            <span class="gs-badge tf" aria-hidden="true">🎯</span>
            <h2 class="gs-title" id="goals-title">오늘의 목표</h2>
            <span class="gs-count">${doneCount}/${ids.length}</span>
          </div>
          <ul class="goal-list">${rows}</ul>
          <p class="goal-all${all ? " done" : ""}"><span class="tf" aria-hidden="true">🎁</span>${all ? "셋 다 해서 보너스를 받았어요" : `<span>셋 다 하면 보너스</span><span class="goal-coin"><i class="coin-dot"></i>+${fmt(goalCoins(ALL_CLEAR))}</span>`}</p>
` : `
          <div class="gs-head">
            <span class="gs-badge tf" aria-hidden="true">🔥</span>
            <h2 class="gs-title" id="goals-title">출석 불꽃</h2>
            ${live > 0 ? `<span class="gs-count">${live}일</span>` : ""}
          </div>
          <section class="streak-card">
            <div class="streak-head">
              <span class="streak-flame tf" aria-hidden="true">🔥</span>
              <p class="streak-desc">${checked ? "오늘 출석했어요. 내일 한 판 하면 이어져요." : "오늘 한 판 하면 출석이에요."}</p>
            </div>
            <ol class="streak-days">${dots}</ol>
            <p class="streak-freeze"><span class="tf" aria-hidden="true">🧊</span><span>${freezeNote}</span></p>
          </section>
          <div class="king-card${kingOwned ? " owned" : ""}">
            <span class="king-crown tf" aria-hidden="true">👑</span>
            <div class="king-txt">
              <b>황금왕</b>
              <span>${kingOwned ? "얻었어요! 처음 화면에서 캐릭터를 골라 보세요." : `하루도 빠지지 않고 ${kingDays}일 출석하면 열려요`}</span>
              ${kingOwned ? "" : `<span class="king-pips" aria-label="${Math.min(strict, kingDays)}/${kingDays}일">${Array.from({ length: kingDays }, (_, i) => `<i class="${i < Math.min(strict, kingDays) ? "on" : ""}"></i>`).join("")}<em>${Math.min(strict, kingDays)}/${kingDays}일</em></span>`}
            </div>
          </div>
`}
          <button class="btn" data-close>닫기</button>
        </div>
      </div>`);
    el.querySelector("[data-close]")!.addEventListener("click", () => {
      el.remove();
      onClose();
    });
    this.root.append(el);
  }

  /** 스테이지 선택 화면: 해금한 스테이지 카드(그림·이름·최고 기록). 고르면 바로 그 세계가 되고, '처음으로'로 처음 메뉴에 돌아간다 */
  stageSheet(onSelect: (id: StageId) => void, onClose: () => void) {
    const el = h(`
      <div class="sheet-wrap">
        <div class="sheet stage-sheet" role="dialog" aria-labelledby="stage-sheet-title">
          <h2 class="rules-title" id="stage-sheet-title">스테이지 선택</h2>
          <div class="stage-list" data-list></div>
          <button class="btn" data-home>처음으로</button>
        </div>
      </div>`);
    const list = el.querySelector("[data-list]") as HTMLElement;
    const draw = () => {
      // 열린 스테이지는 고를 수 있고, 아직 안 연 스테이지도 자물쇠와 함께 보여 준다(고를 수는 없다)
      const all = STAGES.filter((s) => s.playable);
      list.innerHTML = all
        .map((s, i) => {
          const locked = !profile.unlockedStages.includes(s.id);
          const on = !locked && s.id === profile.selectedStage;
          const best = profile.stageBest[s.id] ?? 0;
          const prev = all[i - 1];
          const how = prev ? `스테이지${prev.order}에서 ${fmt(TUNING.stageLength)}명을 넘기면 열려요` : "";
          return `<button class="stage-card${on ? " on" : ""}${s.id === "underworld" ? " uw" : ""}${locked ? " locked" : ""}" data-stage="${s.id}" aria-pressed="${on}"${locked ? ' disabled aria-disabled="true"' : ""}>
            ${STAGE_IMG[s.id] ? `<img src="${STAGE_IMG[s.id]}" alt="" />` : ""}
            <span class="stage-card-txt"><b>스테이지${s.order} · ${s.name}</b><span>${s.subtitle}</span><small>${locked ? how : best > 0 ? `최고 ${fmt(best)}명` : "아직 기록 없음"}</small></span>
            ${on ? `<em class="stage-on">선택됨</em>` : ""}
            ${locked ? `<em class="stage-lock" aria-label="잠김">${lockIcon}</em>` : ""}
          </button>`;
        })
        .join("");
      list.querySelectorAll<HTMLButtonElement>("[data-stage]:not([disabled])").forEach((b) =>
        b.addEventListener("click", () => {
          onSelect(b.dataset.stage as StageId);
          draw();
        }),
      );
    };
    draw();
    el.querySelector("[data-home]")!.addEventListener("click", () => {
      el.remove();
      onClose();
    });
    this.root.append(el);
  }

  /**
   * 왜 끝났는지 그림: 틈 뒷사람이 look 쪽을 보고 있어 그쪽으로 들어가다 들켰고, 반대편이 들어갈 쪽이었다
   * (빨간 시선과 X는 보는 쪽, 초록 화살표는 반대편)
   */
  private static whySvg(look: "left" | "right"): string {
    const m = look === "left" ? -1 : 1;
    const x = (v: number) => 100 + m * v;
    const eyeX = x(5);
    return `<svg class="why-svg" viewBox="0 0 200 92" aria-hidden="true">
      <path d="M${x(14)} 34 L${x(88)} 12 L${x(88)} 60 Z" fill="#ff5a5f" opacity="0.18"/>
      <circle cx="100" cy="36" r="18" fill="#ffe0cc" stroke="#4a3236" stroke-width="2.5"/>
      <ellipse cx="${eyeX}" cy="33" rx="2.6" ry="3.6" fill="#2a1d22"/>
      <ellipse cx="${x(13)}" cy="33" rx="2.6" ry="3.6" fill="#2a1d22"/>
      <circle cx="${x(19)}" cy="40" r="3.2" fill="#ffd0b5" stroke="#4a3236" stroke-width="2"/>
      <path d="M${x(-14)} 24 q${m * 14} -14 ${m * 30} -4" fill="none" stroke="#4a3236" stroke-width="5" stroke-linecap="round"/>
      <path d="M${x(64)} 24 l${m * 16} 16 M${x(80)} 24 l${-m * 16} 16" stroke="#e5383b" stroke-width="5" stroke-linecap="round"/>
      <path d="M${x(-40)} 74 L${x(-40)} 46 M${x(-40)} 46 l-8 9 M${x(-40)} 46 l8 9" fill="none" stroke="#1f9e5a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${x(72)}" y="84" text-anchor="middle" font-size="13" font-weight="700" fill="#c62828">보는 쪽</text>
      <text x="${x(-40)}" y="88" text-anchor="middle" font-size="13" font-weight="700" fill="#1b7f49">여기로!</text>
    </svg>`;
  }

  /** gap: 기록까지 남은 인원 한 줄(best면 신기록 색). why: 왜 끝났는지(look이 있으면 시선 그림). onRetry: 결과 화면 없이 바로 다시 하기 */
  gameOver(opts: { title: string; line: string; tip?: string; why?: { text: string; look: "left" | "right" | null }; gap?: { text: string; best: boolean }; canContinue: boolean; onContinue: () => void; onGiveUp: () => void; onRetry: () => void }) {
    const el = this.open(
      h(`
      <div class="screen dim">
        <div class="spacer"></div>
        <div class="card">
          <div class="over-title" data-t></div>
          ${opts.gap?.text ? `<div class="over-gap${opts.gap.best ? " best" : ""}" data-gap></div>` : ""}
          <p data-l></p>
          ${opts.why ? `<div class="over-why">${opts.why.look ? Ui.whySvg(opts.why.look) : ""}<p data-why></p></div>` : ""}
          ${opts.tip ? '<div class="over-tip" data-tip></div>' : ""}
          ${opts.canContinue ? '<button class="btn gold" data-continue>광고 보고 이어하기</button><div class="ad-note">한 판에 한 번 이어할 수 있어요</div>' : ""}
          <div class="btn-row">
            <button class="btn ${opts.canContinue ? "secondary" : ""}" data-again>바로 다시 하기</button>
            <button class="btn secondary" data-g>결과 보기</button>
          </div>
        </div>
      </div>`),
    );
    const gapEl = el.querySelector("[data-gap]");
    if (gapEl && opts.gap) gapEl.textContent = opts.gap.text;
    el.querySelector("[data-again]")!.addEventListener("click", opts.onRetry, { once: true });
    el.querySelector("[data-t]")!.textContent = opts.title;
    el.querySelector("[data-l]")!.textContent = `“${opts.line}”`;
    const why = el.querySelector("[data-why]");
    if (why && opts.why) why.textContent = opts.why.text;
    const tip = el.querySelector("[data-tip]");
    if (tip && opts.tip) tip.textContent = opts.tip;
    el.querySelector("[data-continue]")?.addEventListener("click", opts.onContinue, { once: true });
    el.querySelector("[data-g]")!.addEventListener("click", opts.onGiveUp, { once: true });
  }

  result(opts: {
    themeName: string;
    count: number;
    score: number;
    best: boolean;
    /** 이번 판 전까지의 최고 점수 */
    prevBest: number;
    /** 이번 판 전까지의 최고 인원(신기록 비교 기준) */
    prevBestCount: number;
    /** 새치기 수첩: 다음 칸까지 남은 인원, 보상 이름, 이번 칸 진행 비율 */
    ledger: { left: number; label: string; ratio: number };
    coins: number;
    /** 이번 판 소매치기에게 빼앗긴 코인(0이면 표시하지 않음) */
    stolen: number;
    /** 리워드 광고로 이번 판 코인을 한 번 더 받을 수 있는지 */
    canDouble: boolean;
    /** 광고를 끝까지 보고 지급되면 true */
    onDouble: () => Promise<boolean>;
    /** 칭호 효과로 더 받은 코인(꿈나무면 null) */
    titleBonus: { name: string; pct: number; coins: number } | null;
    /** 이번 판으로 받은 출석·목표 보상 */
    rewards: { label: string; coins: number; kind: "streak" | "goal" | "king" | "ledger" | "rookie" }[];
    /** 오늘의 목표 진행 한 줄(없으면 빈 문자열) */
    goalLine: string;
    summary: string;
    perfects: number;
    title: string;
    nextTitle: string;
    /** 이번 판에 도감에 처음 실린 손님(없으면 빈 목록) */
    newGuests: CostumeId[];
    /** 처음 화면으로 가서 그 의상을 고른 채 옷장을 연다 */
    onWardrobe: (id: CostumeId) => void;
    onRetry: () => void;
    onShare: () => void;
    onRank: () => void;
    onHome: () => void;
  }) {
    const el = this.open(
      h(`
      <div class="screen dim">
        <div class="spacer"></div>
        <div class="card result-card">
          <div class="result-body">
            <h2 data-theme></h2>
            <div class="title-line"><span class="title-badge" data-title></span></div>
            <div class="result-score ${opts.best ? "best" : ""}">
              ${opts.best && opts.score > 0 ? '<span class="new-best">신기록!</span>' : ""}
              <b data-score></b>
              <span data-best></span>
            </div>
            <p class="result-next" data-next></p>
            <div class="stats three">
              <div class="stat"><b data-count></b><span>새치기</span></div>
              <div class="stat"><b data-perf></b><span>Perfect</span></div>
              <div class="stat"><b data-coins></b><span>받은 코인</span>${opts.titleBonus && opts.titleBonus.coins > 0 ? `<em class="stat-bonus">칭호 +${opts.titleBonus.pct}% · +${fmt(opts.titleBonus.coins)}</em>` : ""}${opts.stolen > 0 ? `<em class="stat-bonus stolen">소매치기 -${fmt(opts.stolen)}</em>` : ""}</div>
            </div>
            ${opts.rewards.length ? '<ul class="reward-list" data-rw></ul>' : ""}
            ${opts.goalLine ? '<p class="goal-line" data-gl></p>' : ""}
            <div class="ledger-line" data-ledger><span class="tf" aria-hidden="true">📒</span><div class="ledger-main"><span data-ledger-t></span><i class="ledger-bar"><i data-ledger-bar></i></i></div></div>
            <p class="summary" data-sum></p>
          </div>
          <div class="result-actions">
            ${opts.canDouble ? '<button class="btn gold" data-double>광고 보고 코인 2배 받기</button>' : ""}
            <button class="btn ${opts.canDouble ? "secondary" : ""}" data-retry>다시 하기</button>
            <div class="btn-row">
              <button class="btn secondary" data-share>공유하기</button>
              <button class="btn secondary" data-rank>랭킹</button>
              <button class="btn secondary" data-home>처음으로</button>
            </div>
          </div>
        </div>
      </div>`),
    );
    el.querySelector("[data-theme]")!.textContent = opts.themeName;
    // 작은 화면에서도 스크롤 없이 보이게 칭호 바로 아래에 둔다
    if (opts.newGuests.length) el.querySelector(".title-line")!.after(guestRow(opts.newGuests, opts.onWardrobe));
    el.querySelector("[data-title]")!.textContent = opts.title;
    el.querySelector("[data-next]")!.textContent = opts.nextTitle;
    el.querySelector("[data-score]")!.textContent = `${fmt(opts.score)}점`;
    el.querySelector("[data-best]")!.textContent =
      opts.best && opts.prevBestCount > 0
        ? `이전 최고 ${fmt(opts.prevBestCount)}명보다 ${fmt(opts.count - opts.prevBestCount)}명 더!`
        : opts.best
          ? "첫 기록이에요"
          : `최고 기록 ${fmt(opts.prevBestCount)}명 · ${fmt(Math.max(0, opts.prevBestCount - opts.count))}명 남았어요`;
    el.querySelector("[data-ledger-t]")!.textContent = `새치기 수첩 · ${opts.ledger.label}까지 ${fmt(opts.ledger.left)}명`;
    el.querySelector<HTMLElement>("[data-ledger-bar]")!.style.width = `${Math.round(opts.ledger.ratio * 100)}%`;
    el.querySelector("[data-count]")!.textContent = `${fmt(opts.count)}명`;
    el.querySelector("[data-perf]")!.textContent = `${opts.perfects}회`;
    el.querySelector("[data-coins]")!.textContent = `+${fmt(opts.coins)}`;
    el.querySelector("[data-sum]")!.textContent = opts.summary;
    const rw = el.querySelector("[data-rw]");
    if (rw)
      for (const r of opts.rewards) {
        const li = document.createElement("li");
        li.className = `reward ${r.kind}`;
        li.style.animationDelay = `${0.25 + rw.childElementCount * 0.12}s`;
        li.innerHTML = `<span class="reward-ic tf">${r.kind === "streak" ? "🔥" : r.kind === "king" ? "👑" : r.kind === "ledger" ? "📒" : r.kind === "rookie" ? "🌱" : "🎯"}</span><span class="reward-t"></span>${r.coins > 0 ? `<b class="goal-coin"><i class="coin-dot"></i>+${fmt(r.coins)}</b>` : ""}`;
        li.querySelector(".reward-t")!.textContent = r.label;
        rw.append(li);
      }
    const gl = el.querySelector("[data-gl]");
    if (gl) {
      gl.innerHTML = `<span class="tf" aria-hidden="true">🎯</span><span></span>`;
      gl.lastElementChild!.textContent = opts.goalLine;
    }
    const dbl = el.querySelector<HTMLButtonElement>("[data-double]");
    if (dbl) {
      dbl.textContent = `광고 보고 코인 2배 받기 (+${fmt(opts.coins)})`;
      dbl.addEventListener("click", async () => {
        dbl.disabled = true;
        if (await opts.onDouble()) {
          el.querySelector("[data-coins]")!.textContent = `+${fmt(opts.coins * 2)}`;
          dbl.remove();
          el.querySelector("[data-retry]")!.classList.remove("secondary");
        } else dbl.disabled = false;
      });
    }
    el.querySelector("[data-retry]")!.addEventListener("click", opts.onRetry, { once: true });
    el.querySelector("[data-share]")!.addEventListener("click", opts.onShare);
    el.querySelector("[data-rank]")!.addEventListener("click", opts.onRank);
    el.querySelector("[data-home]")!.addEventListener("click", opts.onHome, { once: true });
  }

  /** 공유 카드 시트(결과 화면 위) */
  shareSheet(opts: { image: string; viral: string | null; canSave: boolean; onViral: () => void; onMessage: () => void; onSave: () => void }) {
    const el = h(`
      <div class="sheet-wrap">
        <div class="sheet">
          <img class="share-img" alt="공유 카드 미리보기" />
          ${opts.viral ? '<button class="btn gold" data-viral></button>' : ""}
          <div class="btn-row">
            <button class="btn secondary" data-msg>메시지로 공유</button>
            ${opts.canSave ? '<button class="btn secondary" data-save>이미지 저장</button>' : ""}
          </div>
          <button class="btn secondary" data-close>닫기</button>
        </div>
      </div>`);
    (el.querySelector(".share-img") as HTMLImageElement).src = opts.image;
    const v = el.querySelector("[data-viral]");
    if (v) {
      v.textContent = opts.viral!;
      v.addEventListener("click", opts.onViral);
    }
    el.querySelector("[data-msg]")!.addEventListener("click", opts.onMessage);
    el.querySelector("[data-save]")?.addEventListener("click", opts.onSave);
    const close = () => el.remove();
    el.querySelector("[data-close]")!.addEventListener("click", close);
    el.addEventListener("click", (e) => {
      if (e.target === el) close();
    });
    this.root.append(el);
  }

  /** 그래픽 설정: 화면 움직임(기본 부드러운 화면)·그림자·빛 번짐(기본 켜짐). 바로 적용되고 기기에 저장된다 */
  gfxSheet() {
    const rows: { key: "shadow" | "bloom"; name: string; desc: string }[] = [
      { key: "shadow", name: "그림자", desc: "사람 발밑에 그림자를 그려요" },
      { key: "bloom", name: "빛 번짐", desc: "조명과 불빛이 은은하게 번져요" },
    ];
    const motions: { id: Motion; name: string; desc: string }[] = [
      { id: "smooth", name: "부드러운 화면", desc: "움직임이 가장 부드러워요" },
      { id: "normal", name: "기본 화면", desc: "배터리를 조금 덜 써요" },
      { id: "saver", name: "절전", desc: "덜 부드럽지만 덜 뜨거워요" },
    ];
    const el = h(`
      <div class="sheet-wrap">
        <div class="sheet" role="dialog" aria-labelledby="gfx-title">
          <h2 class="rules-title" id="gfx-title">그래픽 설정</h2>
          <div class="gfx-list">
            <div class="gfx-motion">
              <span class="gfx-name" id="gfx-motion-name">화면 움직임</span>
              <div class="gfx-seg" role="radiogroup" aria-labelledby="gfx-motion-name">
                ${motions.map((m) => `<button role="radio" data-motion="${m.id}">${m.name}</button>`).join("")}
              </div>
              <span class="gfx-desc" aria-live="polite"></span>
            </div>
            ${rows
              .map(
                (r) => `<button class="gfx-row" role="switch" data-key="${r.key}">
                  <span class="gfx-text"><span class="gfx-name">${r.name}</span><span class="gfx-desc">${r.desc}</span></span>
                  <span class="gfx-switch" aria-hidden="true"><span class="gfx-knob"></span></span>
                </button>`,
              )
              .join("")}
          </div>
          <p class="gfx-note">휴대폰이 뜨거우면 절전을 골라 보세요</p>
          <button class="btn secondary" data-close>닫기</button>
        </div>
      </div>`);
    const draw = () => {
      const g = graphics();
      el.querySelectorAll<HTMLButtonElement>("[data-motion]").forEach((b) => {
        const on = b.dataset.motion === g.motion;
        b.setAttribute("aria-checked", String(on));
        b.classList.toggle("on", on);
      });
      el.querySelector(".gfx-motion .gfx-desc")!.textContent = motions.find((m) => m.id === g.motion)!.desc;
      el.querySelectorAll<HTMLButtonElement>(".gfx-row").forEach((b) => {
        const on = g[b.dataset.key as "shadow" | "bloom"];
        b.setAttribute("aria-checked", String(on));
        b.classList.toggle("on", on);
      });
    };
    el.querySelectorAll<HTMLButtonElement>(".gfx-row").forEach((b) =>
      b.addEventListener("click", () => {
        const k = b.dataset.key as "shadow" | "bloom";
        setGraphics({ [k]: !graphics()[k] });
        draw();
      }),
    );
    el.querySelectorAll<HTMLButtonElement>("[data-motion]").forEach((b) =>
      b.addEventListener("click", () => {
        setGraphics({ motion: b.dataset.motion as Motion });
        draw();
      }),
    );
    draw();
    const close = () => el.remove();
    el.querySelector("[data-close]")!.addEventListener("click", close);
    el.addEventListener("click", (e) => {
      if (e.target === el) close();
    });
    this.root.append(el);
  }

  /** 종료 확인(안드로이드 뒤로가기). 닫는 함수를 돌려준다 */
  exitSheet(opts: { playing: boolean; onStay: () => void; onExit: () => void }): () => void {
    const el = h(`
      <div class="sheet-wrap exit-wrap">
        <div class="sheet exit" role="dialog" aria-label="게임 종료 확인">
          <h2 class="rules-title">게임을 끝낼까요?</h2>
          <p class="exit-note"></p>
          <div class="btn-row">
            <button class="btn secondary" data-exit>종료하기</button>
            <button class="btn" data-stay>계속하기</button>
          </div>
        </div>
      </div>`);
    el.querySelector(".exit-note")!.textContent = opts.playing
      ? "지금 하던 판은 기록되지 않아요."
      : "코인과 기록은 저장돼 있어요.";
    let done = false;
    const stay = () => {
      if (done) return;
      done = true;
      el.remove();
      opts.onStay();
    };
    el.querySelector("[data-stay]")!.addEventListener("click", stay);
    el.querySelector("[data-exit]")!.addEventListener("click", () => {
      if (done) return;
      done = true;
      opts.onExit();
    });
    el.addEventListener("click", (e) => {
      if (e.target === el) stay();
    });
    this.root.append(el);
    return stay;
  }

  /** 게임 방법 안내(첫 게임 시작 전·타이틀의 '게임 방법'). 고른 스테이지의 설명만 보여 준다 */
  rulesSheet(onDone: () => void, cta = "알겠어요, 시작할게요") {
    const uw = profile.selectedStage === "underworld";
    const body = uw
      ? `<h2 class="rules-title">저승에서는 이렇게 새치기해요</h2>
          <ol class="rules-list">
            <li><span class="rule-ico">${RULE_ICONS.bar}</span><div><b>옆을 보는 빨간 도깨비 앞 틈은 눈치 바가 절반 차요</b><p>그 바로 앞에 틈이 하나 더 생겨요. 들어가자마자 다음 틈으로 옮기세요.</p></div></li>
            <li><span class="rule-ico">${RULE_ICONS.phone}</span><div><b>호롱불을 들여다보는 영혼은 안전해요</b><p>초록으로 빛나면 좌우 어느 쪽이든 들어가요. 호롱불을 보는 도깨비 앞 틈은 보통 틈이에요.</p></div></li>
          </ol>
          <label class="tut-off rules-tut"><input type="checkbox" data-to-uw ${isTutorialOff("underworld") ? "checked" : ""} /><span>저승 튜토리얼 끄기</span></label>`
      : `<h2 class="rules-title">이렇게 새치기해요</h2>
          <ol class="rules-list">
            <li><span class="rule-ico">${RULE_ICONS.gap}</span><div><b>앞줄에 틈이 생겨요</b><p>바닥이 파랗게 빛나는 자리가 비었어요.</p></div></li>
            <li><span class="rule-ico">${RULE_ICONS.look}</span><div><b>틈 바로 뒷사람을 보세요</b><p>코와 눈이 향한 쪽이 그 사람이 보는 쪽이에요.</p></div></li>
            <li><span class="rule-ico">${RULE_ICONS.tap}</span><div><b>보는 쪽의 반대편을 누르세요</b><p>화면 왼쪽·오른쪽을 눌러 그쪽으로 쏙 끼어들어요. 보는 쪽으로 가면 들켜서 끝나요.</p></div></li>
            <li><span class="rule-ico">${RULE_ICONS.phone}</span><div><b>초록으로 빛나면 어느 쪽이든 안전해요</b><p>틈 뒷사람이 휴대폰을 보고 있어서 못 봐요.</p></div></li>
            <li><span class="rule-ico">${RULE_ICONS.bar}</span><div><b>눈치 바가 차기 전에 또 새치기하세요</b><p>첫 새치기 뒤로 눈치 바가 차요. 가득 차면 뒷사람들에게 붙잡혀요.</p></div></li>
          </ol>
          <p class="rules-note">처음 세 틈은 눈 아이콘과 화살표로 돌아갈 길을 알려 드려요.</p>
          <label class="tut-off rules-tut"><input type="checkbox" data-to ${isTutorialOff() ? "checked" : ""} /><span>튜토리얼 끄기</span></label>`;
    const el = h(`
      <div class="sheet-wrap">
        <div class="sheet rules">
          ${body}
          <button class="btn" data-ok></button>
        </div>
      </div>`);
    const ok = el.querySelector("[data-ok]") as HTMLButtonElement;
    ok.textContent = cta;
    const cb = el.querySelector<HTMLInputElement>("[data-to]");
    cb?.addEventListener("change", () => this.onTutorialToggle?.(cb.checked, "queue"));
    const cbu = el.querySelector<HTMLInputElement>("[data-to-uw]");
    cbu?.addEventListener("change", () => this.onTutorialToggle?.(cbu.checked, "underworld"));
    ok.addEventListener(
      "click",
      () => {
        el.remove();
        onDone();
      },
      { once: true },
    );
    this.root.append(el);
  }

  /** 카운트다운 숫자(0이면 "시작!"). label이 있으면 숫자 대신 그 글자(빠른 다시 하기의 '준비') */
  countdown(n: number, label?: string) {
    this.root.querySelector(".countdown")?.remove();
    const el = h(`<div class="countdown${n === 0 ? " go" : ""}${label ? " ready" : ""}" aria-live="assertive"></div>`);
    el.textContent = n > 0 ? (label ?? String(n)) : "시작!";
    this.root.append(el);
    setTimeout(() => el.remove(), n > 0 ? 950 : 700);
  }

  toast(text: string, ms = 2000) {
    const el = h(`<div class="toast" role="status"></div>`);
    el.textContent = text;
    this.root.append(el);
    setTimeout(() => el.remove(), ms);
  }

  /** 지난 판 보상 토스트(바로 다시 하기). 코인이 통통 튀며 나타났다가 위로 사라진다 */
  rewardToast(coins: number, extras: string[], ms = 2400) {
    this.root.querySelector(".reward-toast")?.remove();
    const el = h(`
      <div class="reward-toast" role="status">
        <span class="rt-coin" aria-hidden="true"><i class="rt-spark s1"></i><i class="rt-spark s2"></i><i class="rt-spark s3"></i></span>
        <span class="rt-body">
          <span class="rt-label">지난 판</span>
          ${coins > 0 ? `<b class="rt-amount"></b>` : ""}
        </span>
      </div>`);
    if (coins > 0) el.querySelector(".rt-amount")!.textContent = `+${fmt(coins)}코인`;
    if (extras.length) {
      // 수첩 단계가 여러 개 밀려 있어도 화면을 덮지 않게 3줄까지만 보이고 나머지는 한 줄로 묶는다
      el.classList.add("has-extras");
      const row = h(`<span class="rt-extras"></span>`);
      const shown = extras.length > 3 ? extras.slice(0, 2) : extras;
      for (const x of shown) {
        const c = h(`<span class="rt-chip"></span>`);
        c.textContent = x;
        row.append(c);
      }
      if (shown.length < extras.length) {
        const c = h(`<span class="rt-chip more"></span>`);
        c.textContent = `그 밖에 ${extras.length - shown.length}개 더 받았어요`;
        row.append(c);
      }
      el.querySelector(".rt-body")!.append(row);
      ms += 600 * Math.min(3, extras.length);
    }
    if (coins <= 0) el.querySelector(".rt-coin")!.classList.add("gift");
    this.root.append(el);
    setTimeout(() => el.classList.add("out"), ms - 320);
    setTimeout(() => el.remove(), ms);
  }

  /** 줄 도착 안내. 게임은 멈추지 않으므로 틈을 가리지 않게 화면 위쪽에 잠깐만 띄운다 */
  arrival(title: string, goods: string, next: string) {
    this.root.querySelector(".arrival")?.remove();
    const flash = h(`<div class="theme-flash"></div>`);
    const el = h(`<div class="arrival"><h1></h1><div class="goods"><span data-g></span><span class="sub" data-n></span></div></div>`);
    el.querySelector("h1")!.textContent = title;
    el.querySelector("[data-g]")!.textContent = `🎁 ${goods}`;
    el.querySelector("[data-n]")!.textContent = `이어서 ${next}`;
    this.root.append(flash, el);
    setTimeout(() => flash.remove(), 700);
    setTimeout(() => el.remove(), 2200);
  }
}
