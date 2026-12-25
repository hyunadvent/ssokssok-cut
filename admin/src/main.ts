import "./style.css";
import { CHARACTERS } from "../../src/state/model";
import { THEMES } from "../../src/game/themes";
import { mergeTuning } from "../../src/config/tuning";

// ───────── 공통 ─────────

type Json = Record<string, any>;

class ApiError extends Error {
  constructor(
    msg: string,
    readonly data: Json,
  ) {
    super(msg);
  }
}

async function api(path: string, body?: unknown): Promise<Json> {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json", "X-Admin-Request": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(errorText(res.status, data.error), data);
  return data;
}

function errorText(status: number, code?: string) {
  const map: Record<string, string> = {
    unauthorized: "관리자 인증이 필요해요. Cloudflare Access로 다시 로그인해 주세요.",
    reason_required: "사유를 적어 주세요.",
    negative_balance: "보유 코인보다 많이 회수할 수 없어요.",
    bad_delta: "코인 수를 정수로 적어 주세요.",
    bad_items: "아이템 수는 0~3이에요.",
    conflict: "그사이 사용자 데이터가 바뀌었어요. 다시 시도해 주세요.",
    not_found: "찾을 수 없어요.",
    bad_overrides: "설정 값에 문제가 있어요.",
  };
  return map[code ?? ""] ?? `요청이 실패했어요(${status}${code ? `, ${code}` : ""})`;
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (v: unknown) => (typeof v === "number" ? v.toLocaleString("ko-KR") : "-");
const time = (ms: unknown) => (typeof ms === "number" ? new Date(ms).toLocaleString("ko-KR", { hour12: false }) : "-");
const charName = (id: string) => CHARACTERS.find((c) => c.id === id)?.name ?? id;
const themeName = (id: string) => THEMES.find((t) => t.id === id)?.name ?? id;

function toast(msg: string, bad = false) {
  const el = document.getElementById("toast")!;
  el.textContent = msg;
  el.className = `toast${bad ? " bad" : ""}`;
  el.hidden = false;
  setTimeout(() => (el.hidden = true), 3200);
}

function table(cols: [string, (r: Json) => string][], rows: Json[], empty = "기록이 없어요") {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  return `<div class="tw"><table><thead><tr>${cols.map(([h]) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${cols.map(([, f]) => `<td>${f(r)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

const app = document.getElementById("app")!;
let tab = "users";

document.querySelectorAll<HTMLButtonElement>("nav button").forEach((b) =>
  b.addEventListener("click", () => {
    tab = b.dataset.tab!;
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
    void render();
  }),
);

async function render() {
  app.innerHTML = `<p class="empty">불러오는 중…</p>`;
  try {
    if (tab === "users") await renderUsers();
    if (tab === "payments") await renderPayments();
    if (tab === "stats") await renderStats();
    if (tab === "tuning") await renderTuning();
  } catch (e) {
    app.innerHTML = `<p class="error">${esc((e as Error).message)}</p>`;
  }
}

// ───────── 사용자 ─────────

const userQuery = { q: "", sort: "recent", banned: false, flagged: false, offset: 0 };

async function renderUsers() {
  const qs = new URLSearchParams({ q: userQuery.q, sort: userQuery.sort, offset: String(userQuery.offset) });
  if (userQuery.banned) qs.set("banned", "1");
  if (userQuery.flagged) qs.set("flagged", "1");
  const data = await api(`/users?${qs}`);
  app.innerHTML = `
    <section class="card">
      <form class="search" id="search">
        <input name="q" placeholder="사용자 ID, 식별키 앞부분, 메모" value="${esc(userQuery.q)}" />
        <select name="sort">
          ${[["recent", "최근 접속순"], ["new", "가입순"], ["coins", "코인 많은 순"], ["best", "최고 점수순"], ["flags", "이상 징후순"]]
            .map(([v, l]) => `<option value="${v}" ${userQuery.sort === v ? "selected" : ""}>${l}</option>`)
            .join("")}
        </select>
        <label><input type="checkbox" name="flagged" ${userQuery.flagged ? "checked" : ""}/> 이상 징후만</label>
        <label><input type="checkbox" name="banned" ${userQuery.banned ? "checked" : ""}/> 차단만</label>
        <button>검색</button>
      </form>
      <p class="meta">전체 ${num(data.total)}명 · ${num(userQuery.offset + 1)}~${num(userQuery.offset + data.users.length)}</p>
      ${table(
        [
          ["ID", (u) => `<a href="#" data-user="${u.id}">${u.id}</a>`],
          ["식별키", (u) => `<code>${esc(u.anonKey)}</code>`],
          ["코인", (u) => num(u.coins)],
          ["최고 점수", (u) => `${num(u.bestScore)} (${num(u.bestCount)}명)`],
          ["판 수", (u) => num(u.runs)],
          ["가입", (u) => time(u.createdAt)],
          ["최근 접속", (u) => time(u.lastSeenAt)],
          ["상태", (u) => `${u.banned ? `<span class="tag bad">차단</span>` : ""}${u.flags ? `<span class="tag warn">이상 ${u.flags}</span>` : ""}${u.memo ? `<span class="tag">메모</span>` : ""}`],
        ],
        data.users,
        "조건에 맞는 사용자가 없어요",
      )}
      <div class="pager">
        <button data-page="-1" ${userQuery.offset === 0 ? "disabled" : ""}>이전</button>
        <button data-page="1" ${userQuery.offset + 50 >= data.total ? "disabled" : ""}>다음</button>
      </div>
    </section>
    <section id="detail"></section>`;
  const form = document.getElementById("search") as HTMLFormElement;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(form);
    userQuery.q = String(f.get("q") ?? "");
    userQuery.sort = String(f.get("sort") ?? "recent");
    userQuery.flagged = f.get("flagged") === "on";
    userQuery.banned = f.get("banned") === "on";
    userQuery.offset = 0;
    void render();
  });
  app.querySelectorAll<HTMLButtonElement>("[data-page]").forEach((b) =>
    b.addEventListener("click", () => {
      userQuery.offset = Math.max(0, userQuery.offset + Number(b.dataset.page) * 50);
      void render();
    }),
  );
  app.querySelectorAll<HTMLAnchorElement>("[data-user]").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      void showUser(Number(a.dataset.user));
    }),
  );
  if (data.users.length === 1) void showUser(data.users[0].id);
}

async function showUser(id: number, data?: Json) {
  const el = document.getElementById("detail");
  if (!el) return;
  try {
    data ??= await api(`/users/${id}`);
  } catch (e) {
    el.innerHTML = `<p class="error">${esc((e as Error).message)}</p>`;
    return;
  }
  const u = data.user;
  const p = data.profile;
  const chip = (kind: "character" | "theme", cid: string, name: string, owned: boolean, free: boolean) =>
    free
      ? `<span class="chip on">${esc(name)}</span>`
      : `<button class="chip ${owned ? "on" : ""}" data-grant="${kind}" data-id="${cid}" data-owned="${owned ? 1 : 0}" title="${owned ? "눌러서 회수" : "눌러서 지급"}">${esc(name)}</button>`;
  el.innerHTML = `
    <section class="card detail">
      <h2>사용자 ${u.id} ${u.banned ? `<span class="tag bad">차단: ${esc(u.banReason ?? "")}</span>` : ""}</h2>
      <div class="grid">
        <div><b>${num(p.coins)}</b><span>코인</span></div>
        <div><b>${num(p.phoneItems)}/3</b><span>애교부리기</span></div>
        <div><b>${num(p.bestScore)}</b><span>최고 점수(${num(p.bestCount)}명)</span></div>
        <div><b>${num(p.runs)}</b><span>판 수</span></div>
        <div><b>${p.adFree ? "예" : "아니요"}</b><span>광고 제거</span></div>
        <div><b>${num(u.flags)}</b><span>이상 징후</span></div>
      </div>
      <p class="meta">식별키 <code>${esc(u.anonKey)}</code> · 가입 ${time(u.createdAt)} · 최근 접속 ${time(u.lastSeenAt)} · 기기 데이터 이전 ${time(u.migratedAt)} · 오늘의 줄 ${esc(p.daily?.date || "-")} 최고 ${num(p.daily?.best)} · 토스 포인트(첫 도전) ${p.dailyPromoDone ? "받음" : "안 받음"}</p>

      <h3>캐릭터 <small>누르면 지급·회수</small></h3>
      <div class="chips">${CHARACTERS.map((c) => chip("character", c.id, `${c.name}${p.selected === c.id ? " ✓" : ""}`, p.unlocked.includes(c.id), c.price === 0)).join("")}</div>
      <h3>테마 줄</h3>
      <div class="chips">${THEMES.map((t) => chip("theme", t.id, t.name, p.unlockedThemes.includes(t.id), t.price === 0)).join("")}
        <button class="chip ${p.adFree ? "on" : ""}" data-grant="adFree" data-owned="${p.adFree ? 1 : 0}">광고 제거</button></div>

      <div class="actions">
        <form data-act="coins"><b>코인 지급·회수</b><input name="delta" type="number" placeholder="+100 또는 -100" required /><input name="reason" placeholder="사유(필수)" required /><button>적용</button></form>
        <form data-act="items"><b>애교부리기</b><input name="phoneItems" type="number" min="0" max="3" value="${p.phoneItems}" /><button>저장</button></form>
        <form data-act="ban"><b>${u.banned ? "차단 해제" : "차단"}</b>${u.banned ? "" : `<input name="reason" placeholder="차단 사유" required />`}<button class="${u.banned ? "" : "danger"}">${u.banned ? "해제" : "차단"}</button></form>
        <form data-act="memo"><b>메모</b><input name="memo" value="${esc(u.memo ?? "")}" /><button>저장</button></form>
      </div>

      <h3>코인 원장</h3>
      ${table(
        [
          ["시각", (r) => time(r.created_at)],
          ["증감", (r) => `<span class="${r.delta < 0 ? "minus" : "plus"}">${r.delta > 0 ? "+" : ""}${num(r.delta)}</span>`],
          ["사유", (r) => esc(ledgerName(r.reason))],
          ["대상", (r) => esc(r.ref ? (r.reason === "buy_character" ? charName(r.ref) : r.reason === "buy_theme" ? themeName(r.ref) : r.ref) : "")],
          ["잔액", (r) => num(r.balance_after)],
        ],
        data.ledger,
      )}
      <h3>판 기록 <small>최근 30판</small></h3>
      ${table(
        [
          ["시각", (r) => time(r.created_at)],
          ["모드", (r) => (r.mode === "daily" ? `오늘의 줄 ${esc(r.daily_date)}` : "일반")],
          ["점수", (r) => num(r.score)],
          ["인원(질주)", (r) => `${num(r.count)} (${num(r.rush_count)})`],
          ["시간", (r) => `${Math.round(r.play_time)}초`],
          ["코인", (r) => num(r.coins)],
          ["판정", (r) => (r.plausible ? (r.reason ? `<span class="tag warn">${esc(r.reason)}</span>` : "정상") : `<span class="tag bad">${esc(r.reason)}</span>`)],
        ],
        data.runs,
      )}
      <h3>인앱 결제</h3>
      ${ordersTable(data.orders)}
      ${data.iapRejects.length ? `<h3>거절된 결제 확인</h3>${rejectsTable(data.iapRejects)}` : ""}
      <h3>토스 포인트 지급</h3>
      ${table(
        [
          ["시각", (r) => time(r.created_at)],
          ["프로모션", (r) => esc(r.promotion_code)],
          ["금액", (r) => `${num(r.amount)}원`],
          ["결과", (r) => (r.result === "granted" ? "지급" : "이미 받음")],
          ["지급 키", (r) => `<code>${esc(r.reward_key ?? "")}</code>`],
        ],
        data.promotions,
      )}
      ${data.rejectedOps.length ? `<h3>서버가 거절한 작업</h3>${table([["시각", (r) => time(r.created_at)], ["종류", (r) => esc(r.type)], ["사유", (r) => esc(r.reason)]], data.rejectedOps)}` : ""}
      <h3>관리 기록</h3>
      ${table([["시각", (r) => time(r.created_at)], ["관리자", (r) => esc(r.admin_email)], ["작업", (r) => esc(r.action)], ["내용", (r) => `<code>${esc(r.detail)}</code>`]], data.audit)}
    </section>`;

  const post = async (path: string, body: unknown, done: string) => {
    try {
      const next = await api(path, body);
      toast(done);
      void showUser(id, next.user ? next : undefined);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  el.querySelectorAll<HTMLButtonElement>("[data-grant]").forEach((b) =>
    b.addEventListener("click", () => {
      const owned = b.dataset.owned === "1";
      if (!confirm(`${b.textContent?.trim()}을(를) ${owned ? "회수" : "지급"}할까요?`)) return;
      void post(`/users/${id}/grant`, { kind: b.dataset.grant, id: b.dataset.id, revoke: owned }, owned ? "회수했어요" : "지급했어요");
    }),
  );
  el.querySelectorAll<HTMLFormElement>("form[data-act]").forEach((f) =>
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = new FormData(f);
      const act = f.dataset.act!;
      if (act === "coins") {
        const delta = Number(d.get("delta"));
        if (!confirm(`코인 ${delta > 0 ? "+" : ""}${delta}을(를) 적용할까요?`)) return;
        void post(`/users/${id}/coins`, { delta, reason: d.get("reason") }, "코인을 반영했어요");
      }
      if (act === "items") void post(`/users/${id}/items`, { phoneItems: Number(d.get("phoneItems")) }, "아이템 수를 바꿨어요");
      if (act === "ban") {
        if (!confirm(u.banned ? "차단을 해제할까요?" : "이 사용자를 차단할까요? 서버 저장과 동기화가 막혀요.")) return;
        void post(`/users/${id}/ban`, { banned: !u.banned, reason: d.get("reason") ?? "" }, u.banned ? "차단을 해제했어요" : "차단했어요");
      }
      if (act === "memo") void post(`/users/${id}/memo`, { memo: d.get("memo") }, "메모를 저장했어요");
    }),
  );
  bindRevoke(el, () => void showUser(id));
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function ledgerName(r: string) {
  return (
    { run: "판 보상", buy_character: "캐릭터 해금", buy_theme: "테마 해금", buy_costume: "코스프레 구매", buy_item: "아이템 구매", viral: "공유 보상", runDouble: "광고 코인 2배", migrate: "기기 데이터 이전", admin: "관리자" } as Record<string, string>
  )[r] ?? r;
}

function grantName(kind: string, id: string | null) {
  if (kind === "character") return `캐릭터 ${charName(id ?? "")}`;
  if (kind === "theme") return `테마 ${themeName(id ?? "")}`;
  return "광고 제거";
}

function ordersTable(rows: Json[], withUser = false) {
  return table(
    [
      ["시각", (r) => time(r.created_at)],
      ...(withUser ? [["사용자", (r: Json) => `<a href="#" data-goto="${r.user_id}">${r.user_id}</a>`] as [string, (r: Json) => string]] : []),
      ["주문 번호", (r) => `<code>${esc(r.order_id)}</code>`],
      ["상품", (r) => `${esc(grantName(r.grant_kind, r.grant_id))}<br><small>${esc(r.sku)}</small>`],
      ["주문 상태", (r) => esc(r.status)],
      ["정가", (r) => (r.priceKrw == null ? `<small>정가 미설정</small>` : `${num(r.priceKrw)}원`)],
      ["지급", (r) => (r.granted ? "지급됨" : `<span class="tag bad">회수됨</span>`)],
      ["", (r) => (r.granted ? `<button class="small danger" data-revoke="${esc(r.order_id)}">지급 회수</button>` : "")],
    ],
    rows,
  );
}

function rejectsTable(rows: Json[], withUser = false) {
  const reasons: Record<string, string> = {
    order_owned_by_other: "다른 사용자에게 이미 지급된 주문",
    purchaser_mismatch: "구매자가 아님",
    unknown_sku: "모르는 상품",
    status_REFUNDED: "환불된 주문",
    status_FAILED: "결제 실패 주문",
    status_NOT_FOUND: "없는 주문",
    status_MINIAPP_MISMATCH: "다른 미니앱 주문",
  };
  return table(
    [
      ["시각", (r) => time(r.created_at)],
      ...(withUser ? [["사용자", (r: Json) => `<a href="#" data-goto="${r.user_id}">${r.user_id}</a>`] as [string, (r: Json) => string]] : []),
      ["주문 번호", (r) => `<code>${esc(r.order_id)}</code>`],
      ["보낸 상품", (r) => esc(r.client_sku ?? "")],
      ["사유", (r) => `<span class="tag ${r.reason === "order_owned_by_other" || r.reason === "purchaser_mismatch" ? "bad" : "warn"}">${esc(reasons[r.reason] ?? r.reason)}</span>`],
    ],
    rows,
  );
}

function bindRevoke(root: HTMLElement, after: () => void) {
  root.querySelectorAll<HTMLButtonElement>("[data-revoke]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("이 주문의 지급을 회수할까요? 사용자의 해금도 함께 빠지고, 같은 주문으로는 다시 지급되지 않아요.")) return;
      try {
        await api(`/iap/${encodeURIComponent(b.dataset.revoke!)}/revoke`, {});
        toast("지급을 회수했어요");
        after();
      } catch (e) {
        toast((e as Error).message, true);
      }
    }),
  );
}

function bindGoto(root: HTMLElement) {
  root.querySelectorAll<HTMLAnchorElement>("[data-goto]").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      userQuery.q = a.dataset.goto!;
      tab = "users";
      document.querySelectorAll<HTMLButtonElement>("nav button").forEach((x) => x.classList.toggle("on", x.dataset.tab === "users"));
      void render();
    }),
  );
}

// ───────── 결제·포인트 ─────────

let payDays = 30;

async function renderPayments() {
  const d = await api(`/payments?days=${payDays}`);
  const total = d.orders.filter((o: Json) => o.granted).length;
  app.innerHTML = `
    <section class="card">
      <div class="row"><h2>결제·포인트</h2>
        <select id="days">${[7, 30, 90].map((n) => `<option value="${n}" ${n === payDays ? "selected" : ""}>최근 ${n}일</option>`).join("")}</select>
      </div>
      <div class="grid">
        <div><b>${num(total)}</b><span>지급된 결제</span></div>
        <div><b>${num(d.iapRejects.length)}</b><span>거절된 결제 확인</span></div>
        <div><b>${num(d.promotions.filter((x: Json) => x.result === "granted").length)}</b><span>토스 포인트 지급</span></div>
        <div class="${d.duplicatePromotions.length + d.duplicateOrders.length ? "alert" : ""}"><b>${num(d.duplicatePromotions.length + d.duplicateOrders.length)}</b><span>중복 의심</span></div>
      </div>
    </section>
    <section class="card">
      <h3>중복·이상 지급 의심</h3>
      ${table(
        [
          ["사용자", (r) => `<a href="#" data-goto="${r.user_id}">${r.user_id}</a>`],
          ["프로모션", (r) => esc(r.promotion_code)],
          ["지급 횟수", (r) => `<span class="tag bad">${num(r.n)}회</span>`],
          ["합계", (r) => `${num(r.total)}원`],
        ],
        d.duplicatePromotions,
        "같은 프로모션을 두 번 이상 받은 사용자가 없어요",
      )}
      ${table(
        [
          ["사용자", (r) => `<a href="#" data-goto="${r.user_id}">${r.user_id}</a>`],
          ["상품", (r) => esc(r.sku)],
          ["지급 횟수", (r) => `<span class="tag bad">${num(r.n)}회</span>`],
        ],
        d.duplicateOrders,
        "같은 비소모품을 두 번 이상 지급받은 사용자가 없어요",
      )}
      <h3>거절된 결제 확인 <small>남의 주문, 결제 미완료, 환불 등</small></h3>
      ${rejectsTable(d.iapRejects, true)}
    </section>
    <section class="card">
      <h3>인앱 결제 주문</h3>
      ${ordersTable(d.orders, true)}
    </section>
    <section class="card">
      <h3>토스 포인트 지급 기록</h3>
      ${table(
        [
          ["시각", (r) => time(r.created_at)],
          ["사용자", (r) => `<a href="#" data-goto="${r.user_id}">${r.user_id}</a>`],
          ["프로모션", (r) => esc(r.promotion_code)],
          ["금액", (r) => `${num(r.amount)}원`],
          ["결과", (r) => (r.result === "granted" ? "지급" : "이미 받음")],
          ["지급 키", (r) => `<code>${esc(r.reward_key ?? "")}</code>`],
        ],
        d.promotions,
      )}
    </section>`;
  (document.getElementById("days") as HTMLSelectElement).addEventListener("change", (e) => {
    payDays = Number((e.target as HTMLSelectElement).value);
    void render();
  });
  bindGoto(app);
  bindRevoke(app, () => void render());
}

// ───────── 통계 ─────────

let statDays = 14;

function bars(rows: Json[], key: string, label: string, fmt: (v: number) => string = num) {
  const max = Math.max(1, ...rows.map((r) => r[key] ?? 0));
  return `<div class="chart"><h4>${label}</h4><div class="bars">${rows
    .map(
      (r) =>
        `<div class="bar" title="${r.date} · ${fmt(r[key] ?? 0)}"><i style="height:${Math.round(((r[key] ?? 0) / max) * 100)}%"></i><span>${r.date.slice(5)}</span></div>`,
    )
    .join("")}</div></div>`;
}

async function renderStats() {
  const d = await api(`/stats?days=${statDays}`);
  const days: Json[] = d.days;
  const sum = (k: string) => days.reduce((a, r) => a + (r[k] ?? 0), 0);
  const unpriced = sum("unpricedOrders");
  const last = days[days.length - 1] ?? {};
  app.innerHTML = `
    <section class="card">
      <div class="row"><h2>통계</h2>
        <select id="days">${[7, 14, 30, 90].map((n) => `<option value="${n}" ${n === statDays ? "selected" : ""}>최근 ${n}일</option>`).join("")}</select>
      </div>
      <div class="grid">
        <div><b>${num(last.dau)}</b><span>오늘 접속자</span></div>
        <div><b>${num(last.plays)}</b><span>오늘 플레이</span></div>
        <div><b>${num(sum("newUsers"))}</b><span>기간 신규 사용자</span></div>
        <div><b>${num(sum("revenueKrw"))}원</b><span>기간 매출${unpriced ? ` · 정가 미설정 ${num(unpriced)}건 제외` : ""}</span></div>
        <div><b>${num(d.totals.users)}</b><span>전체 사용자</span></div>
        <div><b>${num(d.totals.flagged)}</b><span>이상 징후 사용자</span></div>
      </div>
      <div class="charts">
        ${bars(days, "dau", "일일 접속자")}
        ${bars(days, "plays", "플레이 수")}
        ${bars(days, "newUsers", "신규 사용자")}
        ${bars(days, "revenueKrw", "매출(원)")}
      </div>
    </section>
    <section class="card two">
      <div>
        <h3>캐릭터 판매 순위</h3>
        ${rankTable(d.characterRanking)}
      </div>
      <div>
        <h3>테마 줄 판매 순위</h3>
        ${rankTable(d.themeRanking)}
      </div>
    </section>
    <section class="card">
      <h3>일별 표</h3>
      ${table(
        [
          ["날짜", (r) => esc(r.date)],
          ["접속자", (r) => num(r.dau)],
          ["신규", (r) => num(r.newUsers)],
          ["플레이", (r) => num(r.plays)],
          ["거부된 판", (r) => (r.rejectedRuns ? `<span class="tag warn">${num(r.rejectedRuns)}</span>` : "0")],
          ["결제", (r) => num(r.orders)],
          ["매출", (r) => `${num(r.revenueKrw)}원${r.unpricedOrders ? ` <small>(+정가 미설정 ${r.unpricedOrders}건)</small>` : ""}`],
        ],
        [...days].reverse(),
      )}
      <h3>상품별 결제</h3>
      ${table([["상품", (r) => esc(r.sku)], ["건수", (r) => num(r.n)], ["정가", (r) => (r.priceKrw == null ? "정가 미설정" : `${num(r.priceKrw)}원`)]], d.skuSales)}
    </section>`;
  (document.getElementById("days") as HTMLSelectElement).addEventListener("change", (e) => {
    statDays = Number((e.target as HTMLSelectElement).value);
    void render();
  });
}

function rankTable(rows: Json[]) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return table(
    [
      ["순위", (r) => String(rows.indexOf(r) + 1)],
      ["이름", (r) => esc(r.name)],
      ["코인 해금", (r) => num(r.coin)],
      ["결제", (r) => num(r.iap)],
      ["합계", (r) => `<div class="hbar"><i style="width:${Math.round((r.total / max) * 100)}%"></i><b>${num(r.total)}</b></div>`],
    ],
    rows,
  );
}

// ───────── 시작 ─────────

api("/me")
  .then((m) => (document.getElementById("me")!.textContent = m.email))
  .catch(() => {});
void render();

// ───────── 난이도(원격 설정) ─────────

/** 기본값과 다른 값만(경로: 기본값 → 새 값) */
function tuningDiff(base: unknown, next: unknown, path = ""): [string, string, string][] {
  if (base && next && typeof base === "object" && typeof next === "object" && !Array.isArray(base) && !Array.isArray(next)) {
    return Object.keys(next as Json).flatMap((k) => tuningDiff((base as Json)[k], (next as Json)[k], path ? `${path}.${k}` : k));
  }
  const a = JSON.stringify(base);
  const b = JSON.stringify(next);
  return a === b ? [] : [[path, a, b]];
}

async function renderTuning() {
  const data = await api("/tuning");
  const cur = data.current as Json;
  const base = data.base as Json;
  app.innerHTML = `
    <section class="card">
      <h2>난이도·튜닝 값 (원격 설정)</h2>
      <p class="hint">여기서 저장한 값은 번들 검토 없이 적용돼요. 게임은 앱을 켤 때 새 값을 받아 두고 <b>다음 판부터</b> 써요(이미 하고 있는 판은 그대로).
      tuning.json과 같은 모양으로, 바꿀 항목만 적어요. 표(…Keys와 값 목록)는 길이를 맞춰야 해요. 예: <code>{"nunchiSec": [3.5, 3.3, …], "stages": {"queue": {"pickpocket": false}}}</code></p>
      <p>지금 버전: <b>${cur.version}</b> ${cur.version ? `· ${esc(cur.note ?? "")} · ${esc(cur.adminEmail)} · ${time(cur.createdAt)}` : "(번들 기본값)"}</p>
      <form id="tuning-form" class="tuning">
        <textarea name="overrides" spellcheck="false" rows="18">${esc(JSON.stringify(cur.overrides, null, 2))}</textarea>
        <div class="row"><input name="note" placeholder="무엇을 왜 바꾸는지(이력에 남아요)" maxlength="200" /><button>저장하고 내려보내기</button></div>
      </form>
      <div id="tuning-check"></div>
    </section>
    <section class="card">
      <h3>이력</h3>
      ${table(
        [
          ["버전", (r) => String(r.version)],
          ["시각", (r) => time(r.createdAt)],
          ["관리자", (r) => esc(r.adminEmail)],
          ["메모", (r) => esc(r.note ?? "")],
          ["바꾼 값", (r) => tuningDiff(base, r.overrides).map(([k, , b]) => `<code>${esc(k)}=${esc(b)}</code>`).join(" ") || "기본값"],
          ["", (r) => (r.version === cur.version ? `<span class="tag">지금</span>` : `<button class="small" data-revert="${r.version}">이 버전으로</button>`)],
        ],
        data.history,
        "아직 저장한 적이 없어요(번들 기본값을 쓰는 중)",
      )}
      ${cur.version ? `<p><button class="small danger" data-revert="0">번들 기본값으로 되돌리기</button></p>` : ""}
    </section>
    <section class="card">
      <details><summary>번들 기본값 전체(tuning.json, 읽기 전용)</summary><pre class="json">${esc(JSON.stringify(base, null, 2))}</pre></details>
    </section>`;

  const form = document.getElementById("tuning-form") as HTMLFormElement;
  const area = form.elements.namedItem("overrides") as HTMLTextAreaElement;
  const out = document.getElementById("tuning-check")!;
  const check = (): Json | null => {
    let o: unknown;
    try {
      o = JSON.parse(area.value || "{}");
    } catch (e) {
      out.innerHTML = `<p class="error">JSON 형식이 아니에요: ${esc((e as Error).message)}</p>`;
      return null;
    }
    const { errors } = mergeTuning(o as Json);
    if (errors.length) {
      out.innerHTML = `<p class="error">${errors.map(esc).join("<br>")}</p>`;
      return null;
    }
    const d = tuningDiff(base, o);
    out.innerHTML = d.length
      ? `<h4>기본값에서 바뀌는 값 ${d.length}개</h4>${table([["항목", (r) => `<code>${esc(r[0])}</code>`], ["기본값", (r) => `<code>${esc(r[1])}</code>`], ["새 값", (r) => `<code>${esc(r[2])}</code>`]], d as unknown as Json[])}`
      : `<p class="empty">기본값과 같아요</p>`;
    return o as Json;
  };
  area.addEventListener("input", () => void check());
  check();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const o = check();
    if (!o) return;
    const note = (form.elements.namedItem("note") as HTMLInputElement).value.trim();
    if (!note) return toast("무엇을 바꾸는지 메모를 적어 주세요", true);
    if (!confirm("저장하면 다음 판부터 모든 사용자에게 적용돼요. 저장할까요?")) return;
    try {
      const r = await api("/tuning", { overrides: o, note });
      toast(`버전 ${r.version}으로 저장했어요`);
      void render();
    } catch (e) {
      const errs = e instanceof ApiError && Array.isArray(e.data.errors) ? `: ${e.data.errors.join(", ")}` : "";
      toast(`${(e as Error).message}${errs}`, true);
    }
  });
  app.querySelectorAll<HTMLButtonElement>("[data-revert]").forEach((b) =>
    b.addEventListener("click", async () => {
      const v = Number(b.dataset.revert);
      if (!confirm(v ? `버전 ${v}의 값으로 되돌릴까요?` : "번들 기본값으로 되돌릴까요?")) return;
      try {
        const r = await api("/tuning/revert", { version: v });
        toast(`버전 ${r.version}으로 되돌렸어요`);
        void render();
      } catch (e) {
        toast((e as Error).message, true);
      }
    }),
  );
}
