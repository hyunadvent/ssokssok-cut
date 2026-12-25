/**
 * 옷장(새치기 도감 + 코스프레) 카드. 처음 화면의 카드 자리에 들어가고, 위쪽 3D 캐릭터는 계속 보인다.
 * 의상은 COSTUMES에 한 줄, 그림은 assets/icons/costume-<id>.svg 하나만 더하면 칸이 늘어난다(5칸부터는 옆으로 민다).
 */
import { COSTUMES, costumeDef, type CostumeDef, type CostumeId } from "../state/costumes";
import { profile } from "../state/profile";
import closeIcon from "../assets/icons/close.svg?raw";
import coinIcon from "../assets/icons/coin.svg?raw";
import bulbIcon from "../assets/icons/bulb.svg?raw";
import chevronLeft from "../assets/icons/chevron-left.svg?raw";
import chevronRight from "../assets/icons/chevron-right.svg?raw";

const ART = import.meta.glob("../assets/icons/costume-*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
/** 의상 그림(null이면 기본 옷) */
export const costumeArt = (id: CostumeId | null): string => ART[`../assets/icons/costume-${id ?? "base"}.svg`] ?? ART["../assets/icons/costume-base.svg"];

const CHECK = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");

// ───────── 새로 만난 손님(NEW) ─────────
const SEEN_KEY = "ssk-wardrobe-seen";
/** 저장소를 못 쓰는 기기에서도 이번 접속 동안은 기억한다 */
let seen: string[] | null = null;
function seenList(): string[] {
  if (seen) return seen;
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    seen = Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    seen = [];
  }
  return seen;
}
function markSeen(id: CostumeId) {
  const list = seenList();
  if (list.includes(id)) return;
  list.push(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(list));
  } catch {
    /* noop */
  }
}
const met = (id: CostumeId) => (profile.guests[id] ?? 0) > 0;
const owned = (id: CostumeId) => profile.costumes.includes(id);
const isNew = (id: CostumeId) => met(id) && !owned(id) && !seenList().includes(id);
/** 만났지만 옷장에서 아직 안 본 손님이 있는지 */
export const hasNewGuest = () => COSTUMES.some((c) => isNew(c.id));

export interface WardrobeOptions {
  onPreview: (id: CostumeId | null) => void;
  onBuy: (id: CostumeId) => boolean;
  onWear: (id: CostumeId | null) => void;
  onClose: () => void;
  /** 가진 캐릭터를 앞뒤로 넘긴다 */
  onStep: (d: number) => void;
  /** 넘길 캐릭터가 둘 이상인지 */
  canStep: () => boolean;
}

export interface Wardrobe {
  el: HTMLElement;
  /** 코인·도감이 밖에서 바뀌었을 때 다시 그린다(고른 칸은 그대로) */
  render: () => void;
}

/** 처음 고를 칸: 지정한 것 → 새로 만난 손님 → 입고 있는 옷 → 만난 옷 → 첫 번째 못 만난 옷(힌트가 바로 보인다) */
function firstPick(focus?: CostumeId): CostumeId | null {
  if (focus && costumeDef(focus)) return focus;
  return (COSTUMES.find((c) => isNew(c.id))?.id ?? (profile.costume || null)) ?? COSTUMES.find((c) => met(c.id))?.id ?? COSTUMES[0]?.id ?? null;
}

export function createWardrobe(o: WardrobeOptions, focus?: CostumeId): Wardrobe {
  let sel = firstPick(focus);
  /** 사기 확인 중인지 */
  let asking = false;
  /** 방금 한 일 알림(다른 칸을 고르면 지운다) */
  let note = "";
  /** 버튼 뜻이 바뀐 직후의 연속 누르기를 막는다 */
  let lockUntil = 0;

  const el = document.createElement("div");
  el.className = "card wd-card";
  el.setAttribute("role", "region");
  el.setAttribute("aria-label", "옷장");
  const items: (CostumeDef | null)[] = [null, ...COSTUMES];
  // 정보 칸 높이: 모든 문구를 보이지 않게 겹쳐 두어, 어느 옷을 골라도 카드 높이가 같다.
  // 못 만난 옷은 버튼이 없으므로 힌트가 버튼 자리까지 쓴다(카드가 낮아야 캐릭터가 크게 보인다)
  const ghosts = `<div class="wd-ghost with-action" aria-hidden="true">${BASE_HTML}</div>` + COSTUMES.map((c) => `<div class="wd-ghost" aria-hidden="true">${hintHtml(c)}</div><div class="wd-ghost with-action" aria-hidden="true">${metHtml(c)}</div>`).join("");
  el.innerHTML = `
    <button class="wd-step prev" type="button" data-prev aria-label="이전 캐릭터">${chevronLeft}</button>
    <button class="wd-step next" type="button" data-next aria-label="다음 캐릭터">${chevronRight}</button>
    <div class="wd-head">
      <h2>옷장</h2><span class="wd-book" data-book></span>
      <button class="wd-close" type="button" data-close>${closeIcon}닫기</button>
    </div>
    <div class="wd-grid${items.length > 4 ? " many" : ""}" role="group" aria-label="옷 고르기">
      ${items.map((c) => `<button class="wd-item" type="button" data-id="${c?.id ?? ""}"><span class="wd-art">${costumeArt(c?.id ?? null)}<i class="wd-q" aria-hidden="true">?</i></span><b></b><span class="wd-state"></span><em class="wd-new">NEW</em></button>`).join("")}
    </div>
    <div class="wd-info" aria-live="polite">
      <div class="wd-title"><b data-name></b><span class="wd-badge" data-badge></span><span class="wd-times" data-times></span></div>
      <div class="wd-stack">${ghosts}<div class="wd-live"><div class="wd-text" data-live></div><div class="wd-action" data-action></div></div></div>
    </div>`;
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => el.querySelector(q) as T;

  /** 칸 글자·상태. 칸을 새로 만들지 않고 고쳐서 옆으로 민 위치와 초점이 남는다 */
  const drawItems = () => {
    el.querySelectorAll<HTMLButtonElement>(".wd-item").forEach((b) => {
      const id = (b.dataset.id || null) as CostumeId | null;
      const c = costumeDef(id);
      const locked = !!c && !met(c.id) && !owned(c.id);
      const wearing = (profile.costume || null) === id;
      const has = !c || owned(c.id);
      b.classList.toggle("locked", locked);
      b.classList.toggle("wearing", wearing);
      b.setAttribute("aria-pressed", String(sel === id));
      b.querySelector("b")!.textContent = !c ? "기본 옷" : locked ? "???" : c.name;
      const st = b.querySelector<HTMLElement>(".wd-state")!;
      if (wearing) st.innerHTML = `${CHECK}입는 중`;
      else if (locked) st.textContent = "못 만남";
      else if (has) st.textContent = "가짐";
      else st.innerHTML = `<i class="coin-i">${coinIcon}</i>${fmt(c!.price)}`;
      b.classList.toggle("price", !wearing && !locked && !has);
      b.classList.toggle("new", !!c && isNew(c.id));
      const say = !c ? "기본 옷" : locked ? "아직 못 만난 손님" : c.name;
      b.setAttribute("aria-label", `${say}, ${wearing ? "입는 중" : locked ? "못 만남" : has ? "가짐" : `${fmt(c!.price)}코인`}`);
    });
  };

  const render = () => {
    const c = costumeDef(sel);
    const locked = !!c && !met(c.id) && !owned(c.id);
    const has = !c || owned(c.id);
    const wearing = (profile.costume || null) === sel;
    const short = c ? c.price - profile.coins : 0;
    if (asking && (has || locked || short > 0)) asking = false;
    drawItems();
    $("[data-book]").textContent = `도감 ${COSTUMES.filter((x) => met(x.id) || owned(x.id)).length}/${COSTUMES.length}`;
    el.querySelectorAll<HTMLElement>(".wd-step").forEach((b) => (b.hidden = !o.canStep()));

    $("[data-name]").textContent = !c ? "기본 옷" : locked ? "아직 만나지 못한 손님이에요" : c.name;
    const badge = $("[data-badge]");
    badge.hidden = locked;
    badge.className = `wd-badge ${wearing ? "on" : "try"}`;
    badge.textContent = wearing ? "입는 중" : "입어 보는 중";
    $("[data-times]").textContent = c && !locked && met(c.id) ? `${fmt(profile.guests[c.id]!)}번 만남` : "";
    const live = asking && c ? `<p class="wd-ask">${fmt(c.price)}코인을 내고 살까요?</p><p>사고 나면 ${fmt(-short)}코인이 남아요</p>` : !c ? BASE_HTML : locked ? hintHtml(c) : metHtml(c, note);
    const liveEl = $("[data-live]");
    if (liveEl.dataset.key !== live) {
      liveEl.dataset.key = live;
      liveEl.innerHTML = live;
    }

    // 버튼 자리: 할 수 있는 일이 있을 때만 버튼이고, 없으면 안내 글이다
    let act = "";
    if (asking && c) act = `<button class="btn secondary" type="button" data-do="cancel">취소</button><button class="btn wd-buy" type="button" data-do="buy">${coinIcon}네, 살게요</button>`;
    else if (locked) act = "";
    else if (!has && short > 0) act = `<p class="wd-note">${coinIcon}<span><b>${fmt(short)}코인</b> 더 모으면 돼요</span></p>`;
    else if (!has) act = `<button class="btn wd-buy" type="button" data-do="ask">${coinIcon}${fmt(c!.price)}코인으로 사기</button>`;
    else if (!wearing) act = `<button class="btn" type="button" data-do="wear">입기</button>`;
    else if (c) act = `<button class="btn secondary" type="button" data-do="off">벗기</button>`;
    else act = `<p class="wd-note">지금 입고 있어요</p>`;
    const actEl = $("[data-action]");
    if (actEl.dataset.key !== act) {
      actEl.dataset.key = act;
      actEl.innerHTML = act;
      actEl.hidden = !act;
    }
  };

  /** 고른 옷을 뒤의 캐릭터에게 입혀 본다. 못 만난 옷은 입지 않는다 */
  const preview = () => o.onPreview(sel && (met(sel) || owned(sel)) ? sel : null);
  const pick = (id: CostumeId | null) => {
    const same = id === sel;
    if (same && !asking) return;
    sel = id;
    asking = false;
    note = "";
    if (id && met(id)) markSeen(id);
    render();
    if (!same) preview();
  };

  el.querySelectorAll<HTMLButtonElement>(".wd-item").forEach((b) => b.addEventListener("click", () => pick((b.dataset.id || null) as CostumeId | null)));
  $("[data-action]").addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-do]");
    if (!b) return;
    // 잇따라 누르는 동안은 계속 미룬다: 손을 멈췄다가 다시 눌러야 사거나 벗는다
    if (performance.now() < lockUntil) {
      lockUntil = Math.max(lockUntil, performance.now() + 450);
      return;
    }
    const what = b.dataset.do;
    lockUntil = performance.now() + 450;
    if (what === "ask") asking = true;
    else if (what === "cancel") asking = false;
    else if (what === "buy" && sel) {
      asking = false;
      const ok = o.onBuy(sel);
      note = ok ? "샀어요! 바로 입었어요" : "지금은 살 수 없어요. 잠시 뒤에 다시 눌러 주세요";
      if (ok) lockUntil = performance.now() + 900; // 산 직후 한 번 더 눌러 벗겨지지 않게
    } else if (what === "wear") {
      o.onWear(sel);
      note = "";
    } else if (what === "off") {
      o.onWear(null);
      sel = null;
    }
    render();
  });
  $("[data-close]").addEventListener("click", () => o.onClose());
  $("[data-prev]").addEventListener("click", () => o.onStep(-1));
  $("[data-next]").addEventListener("click", () => o.onStep(1));

  if (sel && met(sel)) markSeen(sel);
  render();
  // 칸이 많을 때 고른 칸이 보이게 옆으로 밀어 둔다
  requestAnimationFrame(() => el.querySelector<HTMLElement>('.wd-item[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  preview();
  return { el, render };
}

const BASE_HTML = "<p>캐릭터 본래 모습이에요</p><p>특별한 손님을 제치면 새 옷이 열려요</p>";
function hintHtml(c: CostumeDef): string {
  return `<p class="wd-hint"><span class="wd-hint-t">${bulbIcon}힌트</span> ${c.hint}</p>`;
}
function metHtml(c: CostumeDef, note = ""): string {
  return `<p>${c.about}</p>${note ? `<p class="wd-done">${note}</p>` : `<p class="wd-fx">${c.effect}</p>`}`;
}

/** 판 도중 손님 발견 알림(누를 수 없고 잠깐만 뜬다) */
export function guestPop(id: CostumeId): HTMLElement {
  const el = document.createElement("div");
  el.className = "guest-pop";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="gp-art">${costumeArt(id)}</span><span class="gp-txt"><b></b><span>도감에 실렸어요</span></span>`;
  el.querySelector("b")!.textContent = costumeDef(id)?.guest ?? "";
  return el;
}

/** 결과 화면의 '새 손님 발견' 한 줄 */
export function guestRow(ids: CostumeId[], onOpen: (id: CostumeId) => void): HTMLElement {
  const el = document.createElement("div");
  el.className = "guest-row";
  el.innerHTML = `<span class="gp-art">${costumeArt(ids[0])}</span><span class="gp-txt"><span>새 손님 발견</span><b></b></span><button type="button">옷장 보기</button>`;
  const first = costumeDef(ids[0])?.guest ?? "";
  el.querySelector("b")!.textContent = ids.length > 1 ? `${first} 외 ${ids.length - 1}명` : first;
  el.querySelector("button")!.addEventListener("click", () => onOpen(ids[0]), { once: true });
  return el;
}
