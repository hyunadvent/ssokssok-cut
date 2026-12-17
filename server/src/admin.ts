import { CHARACTERS, IAP_SKUS, PHONE_ITEM_MAX, applyGrant, type Grant, type Profile } from "../../src/state/model";
import { THEMES } from "../../src/game/themes";
import type { AdminIdentity } from "./access";
import { getUser, isConflict, kstDayStart, ledgerStmt, parseProfile, saveProfileStmt, type UserRow } from "./db";
import { kstDate, now, type Env } from "./env";
import { adminJson } from "./http";
import { IAP_PRICE_KRW } from "./prices";
import { baseTuning, mergeTuning } from "../../src/config/tuning";
import { forgetLatest, type TuningRow } from "./tuning";

/** 백오피스 API. index.ts에서 Access 검증을 통과한 요청만 들어온다 */
export async function handleAdmin(req: Request, env: Env, admin: AdminIdentity, path: string, url: URL): Promise<Response> {
  if (req.method === "POST") {
    // 다른 사이트의 폼 전송을 막는다(사용자 정의 헤더는 CORS 없이 붙일 수 없다)
    if (req.headers.get("X-Admin-Request") !== "1" || !(req.headers.get("Content-Type") ?? "").includes("application/json")) {
      return adminJson({ error: "bad_request" }, 400);
    }
  }
  let m: RegExpExecArray | null;
  if (path === "/me" && req.method === "GET") return adminJson({ email: admin.email });
  if (path === "/users" && req.method === "GET") return listUsers(env, url);
  if ((m = /^\/users\/(\d+)$/.exec(path)) && req.method === "GET") return userDetail(env, Number(m[1]));
  if ((m = /^\/users\/(\d+)\/(coins|grant|items|ban|memo)$/.exec(path)) && req.method === "POST") {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return userAction(env, admin, Number(m[1]), m[2], body);
  }
  if (path === "/payments" && req.method === "GET") return payments(env, url);
  if ((m = /^\/iap\/([^/]+)\/revoke$/.exec(path)) && req.method === "POST") return revokeOrder(env, admin, decodeURIComponent(m[1]));
  if (path === "/stats" && req.method === "GET") return stats(env, url);
  if (path === "/tuning" && req.method === "GET") return tuningState(env);
  if ((path === "/tuning" || path === "/tuning/revert") && req.method === "POST") {
    const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return path === "/tuning" ? saveTuning(env, admin, body.overrides, body.note) : revertTuning(env, admin, body.version);
  }
  return adminJson({ error: "not_found" }, 404);
}

const mask = (k: string) => (k.length > 10 ? `${k.slice(0, 6)}…${k.slice(-4)}` : "…");

function userSummary(u: UserRow) {
  return {
    id: u.id,
    anonKey: mask(u.anon_key),
    createdAt: u.created_at,
    lastSeenAt: u.last_seen_at,
    migratedAt: u.migrated_at,
    banned: !!u.banned,
    banReason: u.ban_reason,
    memo: u.memo,
    flags: u.flags,
    coins: u.coins,
    bestScore: u.best_score,
    bestCount: u.best_count,
    runs: u.runs,
  };
}

async function listUsers(env: Env, url: URL) {
  const q = (url.searchParams.get("q") ?? "").trim();
  const sort = url.searchParams.get("sort") ?? "recent";
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  const order = { recent: "last_seen_at DESC", new: "created_at DESC", coins: "coins DESC", best: "best_score DESC", flags: "flags DESC, last_seen_at DESC" }[sort] ?? "last_seen_at DESC";
  const where: string[] = [];
  const args: unknown[] = [];
  if (q) {
    if (/^\d+$/.test(q)) {
      where.push("id = ?");
      args.push(Number(q));
    } else {
      // 익명 식별키 앞부분(관리자가 알고 있는 경우) 또는 메모
      where.push("(anon_key LIKE ? OR memo LIKE ?)");
      args.push(`${q.replace(/[%_]/g, "")}%`, `%${q.replace(/[%_]/g, "")}%`);
    }
  }
  if (url.searchParams.get("banned") === "1") where.push("banned = 1");
  if (url.searchParams.get("flagged") === "1") where.push("flags > 0");
  const sql = `SELECT * FROM users ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order} LIMIT 50 OFFSET ?`;
  const r = await env.DB.prepare(sql)
    .bind(...args, offset)
    .all<UserRow>();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`)
    .bind(...args)
    .first<{ n: number }>();
  return adminJson({ users: r.results.map(userSummary), total: total?.n ?? 0, offset });
}

async function userDetail(env: Env, id: number) {
  const u = await getUser(env, id);
  if (!u) return adminJson({ error: "not_found" }, 404);
  const [ledger, runs, orders, rejects, promos, badOps, audit] = await env.DB.batch([
    env.DB.prepare("SELECT delta, reason, ref, balance_after, created_at FROM coin_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50").bind(id),
    env.DB.prepare("SELECT mode, daily_date, score, count, rush_count, play_time, coins, plausible, reason, created_at FROM runs WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(id),
    env.DB.prepare("SELECT order_id, sku, grant_kind, grant_id, status, granted, created_at, updated_at FROM iap_orders WHERE user_id = ? ORDER BY created_at DESC").bind(id),
    env.DB.prepare("SELECT order_id, client_sku, reason, created_at FROM iap_rejects WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(id),
    env.DB.prepare("SELECT promotion_code, amount, result, reward_key, created_at FROM promotion_grants WHERE user_id = ? ORDER BY id DESC").bind(id),
    env.DB.prepare("SELECT op_id, type, reason, created_at FROM ops WHERE user_id = ? AND ok = 0 ORDER BY created_at DESC LIMIT 30").bind(id),
    env.DB.prepare("SELECT admin_email, action, detail, created_at FROM admin_audit WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(id),
  ]);
  return adminJson({
    user: userSummary(u),
    profile: parseProfile(u.profile),
    ledger: ledger.results,
    runs: runs.results,
    orders: orders.results,
    iapRejects: rejects.results,
    promotions: promos.results,
    rejectedOps: badOps.results,
    audit: audit.results,
  });
}

function audit(env: Env, admin: AdminIdentity, action: string, userId: number | null, detail: unknown, t: number) {
  return env.DB.prepare("INSERT INTO admin_audit (admin_email, action, user_id, detail, created_at) VALUES (?, ?, ?, ?, ?)").bind(
    admin.email,
    action,
    userId,
    JSON.stringify(detail),
    t,
  );
}

function revokeGrant(p: Profile, g: Grant) {
  if (g.kind === "character") {
    p.unlocked = p.unlocked.filter((x) => x !== g.id || x === "basic");
    if (!p.unlocked.includes(p.selected)) p.selected = "basic";
  }
  if (g.kind === "theme") {
    const t = THEMES.find((x) => x.id === g.id);
    if (t && t.price > 0) p.unlockedThemes = p.unlockedThemes.filter((x) => x !== g.id);
    if (!p.unlockedThemes.includes(p.selectedTheme)) p.selectedTheme = THEMES[0].id;
  }
  if (g.kind === "adFree") p.adFree = false;
}

async function userAction(env: Env, admin: AdminIdentity, id: number, action: string, body: Record<string, unknown>) {
  const u = await getUser(env, id);
  if (!u) return adminJson({ error: "not_found" }, 404);
  const p = parseProfile(u.profile);
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "";

  switch (action) {
    case "coins": {
      const delta = body.delta;
      if (typeof delta !== "number" || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1_000_000) return adminJson({ error: "bad_delta" }, 400);
      if (!reason) return adminJson({ error: "reason_required" }, 400);
      if (p.coins + delta < 0) return adminJson({ error: "negative_balance" }, 400);
      p.coins += delta;
      stmts.push(ledgerStmt(env, id, delta, "admin", reason, p.coins, t));
      break;
    }
    case "grant": {
      const kind = body.kind;
      const gid = typeof body.id === "string" ? body.id : "";
      let g: Grant;
      if (kind === "character" && CHARACTERS.some((c) => c.id === gid && (c.price > 0 || !!c.unlockBy))) g = { kind, id: gid };
      else if (kind === "theme" && THEMES.some((x) => x.id === gid && x.price > 0)) g = { kind, id: gid };
      else if (kind === "adFree") g = { kind };
      else return adminJson({ error: "bad_grant" }, 400);
      if (body.revoke === true) revokeGrant(p, g);
      else applyGrant(p, g);
      break;
    }
    case "items": {
      const n = body.phoneItems;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PHONE_ITEM_MAX) return adminJson({ error: "bad_items" }, 400);
      p.phoneItems = n;
      break;
    }
    case "ban": {
      const banned = body.banned === true;
      stmts.push(env.DB.prepare("UPDATE users SET banned = ?, ban_reason = ? WHERE id = ?").bind(banned ? 1 : 0, banned ? reason : null, id));
      if (banned) stmts.push(env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id));
      break;
    }
    case "memo":
      stmts.push(env.DB.prepare("UPDATE users SET memo = ? WHERE id = ?").bind(typeof body.memo === "string" ? body.memo.slice(0, 500) : null, id));
      break;
  }
  stmts.unshift(saveProfileStmt(env, u, p));
  stmts.push(audit(env, admin, action, id, body, t));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (isConflict(e)) return adminJson({ error: "conflict" }, 409);
    throw e;
  }
  return userDetail(env, id);
}

async function revokeOrder(env: Env, admin: AdminIdentity, orderId: string) {
  const o = await env.DB.prepare("SELECT * FROM iap_orders WHERE order_id = ?").bind(orderId).first<{ user_id: number; grant_kind: string; grant_id: string | null; granted: number }>();
  if (!o) return adminJson({ error: "not_found" }, 404);
  const u = await getUser(env, o.user_id);
  if (!u) return adminJson({ error: "not_found" }, 404);
  const p = parseProfile(u.profile);
  const g = (o.grant_kind === "adFree" ? { kind: "adFree" } : { kind: o.grant_kind, id: o.grant_id ?? "" }) as Grant;
  revokeGrant(p, g);
  const t = now();
  try {
    await env.DB.batch([
      saveProfileStmt(env, u, p),
      env.DB.prepare("UPDATE iap_orders SET granted = 0, updated_at = ? WHERE order_id = ?").bind(t, orderId),
      audit(env, admin, "iap_revoke", u.id, { orderId }, t),
    ]);
  } catch (e) {
    if (isConflict(e)) return adminJson({ error: "conflict" }, 409);
    throw e;
  }
  return adminJson({ ok: true });
}

function daysParam(url: URL, def: number) {
  return Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || def));
}

async function payments(env: Env, url: URL) {
  const since = kstDayStart(now()) - (daysParam(url, 30) - 1) * 86400000;
  const [orders, rejects, promos, dupPromos, multiOrderUsers] = await env.DB.batch([
    env.DB.prepare("SELECT order_id, user_id, sku, grant_kind, grant_id, status, granted, created_at FROM iap_orders WHERE created_at >= ? ORDER BY created_at DESC LIMIT 500").bind(since),
    env.DB.prepare("SELECT user_id, order_id, client_sku, reason, created_at FROM iap_rejects WHERE created_at >= ? ORDER BY id DESC LIMIT 300").bind(since),
    env.DB.prepare("SELECT user_id, promotion_code, amount, result, reward_key, created_at FROM promotion_grants WHERE created_at >= ? ORDER BY id DESC LIMIT 500").bind(since),
    // 같은 사용자·같은 프로모션에 'granted'가 두 번 이상(중복 지급 의심)
    env.DB.prepare(
      "SELECT user_id, promotion_code, COUNT(*) AS n, SUM(amount) AS total FROM promotion_grants WHERE result = 'granted' GROUP BY user_id, promotion_code HAVING n > 1 ORDER BY n DESC LIMIT 100",
    ),
    // 같은 상품을 두 번 이상 지급받은 사용자(비소모품인데 중복)
    env.DB.prepare("SELECT user_id, sku, COUNT(*) AS n FROM iap_orders WHERE granted = 1 GROUP BY user_id, sku HAVING n > 1 ORDER BY n DESC LIMIT 100"),
  ]);
  return adminJson({
    orders: (orders.results as { sku: string }[]).map((o) => ({ ...o, priceKrw: IAP_PRICE_KRW[o.sku] ?? null })),
    iapRejects: rejects.results,
    promotions: promos.results,
    duplicatePromotions: dupPromos.results,
    duplicateOrders: multiOrderUsers.results,
  });
}

async function stats(env: Env, url: URL) {
  const days = daysParam(url, 14);
  const t = now();
  const start = kstDayStart(t) - (days - 1) * 86400000;
  const KST = 9 * 3600 * 1000;
  // created_at(ms) → KST 날짜 문자열
  const dayExpr = (col: string) => `strftime('%Y-%m-%d', (${col} + ${KST}) / 1000, 'unixepoch')`;
  const [dau, signups, plays, orders, charCoin, themeCoin, totals] = await env.DB.batch([
    env.DB.prepare("SELECT date, COUNT(*) AS n FROM daily_active WHERE date >= ? GROUP BY date").bind(kstDate(start)),
    env.DB.prepare(`SELECT ${dayExpr("created_at")} AS date, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY date`).bind(start),
    env.DB.prepare(`SELECT ${dayExpr("created_at")} AS date, COUNT(*) AS n, SUM(plausible = 0) AS rejected FROM runs WHERE created_at >= ? GROUP BY date`).bind(start),
    env.DB.prepare(`SELECT ${dayExpr("created_at")} AS date, sku, COUNT(*) AS n FROM iap_orders WHERE created_at >= ? AND granted = 1 GROUP BY date, sku`).bind(start),
    env.DB.prepare("SELECT ref AS id, COUNT(*) AS n FROM coin_ledger WHERE reason = 'buy_character' AND created_at >= ? GROUP BY ref").bind(start),
    env.DB.prepare("SELECT ref AS id, COUNT(*) AS n FROM coin_ledger WHERE reason = 'buy_theme' AND created_at >= ? GROUP BY ref").bind(start),
    env.DB.prepare("SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE banned = 1) AS banned, (SELECT COUNT(*) FROM users WHERE flags > 0) AS flagged"),
  ]);
  const byDate = new Map<string, { date: string; dau: number; newUsers: number; plays: number; rejectedRuns: number; orders: number; revenueKrw: number; unpricedOrders: number }>();
  for (let i = 0; i < days; i++) {
    const d = kstDate(start + i * 86400000);
    byDate.set(d, { date: d, dau: 0, newUsers: 0, plays: 0, rejectedRuns: 0, orders: 0, revenueKrw: 0, unpricedOrders: 0 });
  }
  for (const r of dau.results as { date: string; n: number }[]) if (byDate.has(r.date)) byDate.get(r.date)!.dau = r.n;
  for (const r of signups.results as { date: string; n: number }[]) if (byDate.has(r.date)) byDate.get(r.date)!.newUsers = r.n;
  for (const r of plays.results as { date: string; n: number; rejected: number }[]) {
    const d = byDate.get(r.date);
    if (d) {
      d.plays = r.n;
      d.rejectedRuns = r.rejected ?? 0;
    }
  }
  // 캐릭터·테마 판매: 코인 해금 + 인앱 결제
  const charSales = new Map<string, { coin: number; iap: number }>();
  const themeSales = new Map<string, { coin: number; iap: number }>();
  for (const c of CHARACTERS) if (c.price > 0) charSales.set(c.id, { coin: 0, iap: 0 });
  for (const x of THEMES) if (x.price > 0) themeSales.set(x.id, { coin: 0, iap: 0 });
  for (const r of charCoin.results as { id: string; n: number }[]) charSales.get(r.id) && (charSales.get(r.id)!.coin = r.n);
  for (const r of themeCoin.results as { id: string; n: number }[]) themeSales.get(r.id) && (themeSales.get(r.id)!.coin = r.n);
  const skuSales = new Map<string, number>();
  for (const r of orders.results as { date: string; sku: string; n: number }[]) {
    const d = byDate.get(r.date);
    const price = IAP_PRICE_KRW[r.sku];
    if (d) {
      d.orders += r.n;
      if (price !== undefined) d.revenueKrw += price * r.n;
      else d.unpricedOrders += r.n;
    }
    skuSales.set(r.sku, (skuSales.get(r.sku) ?? 0) + r.n);
  }
  for (const [sku, n] of skuSales) {
    const g = IAP_SKUS[sku];
    if (g?.kind === "character") charSales.get(g.id) && (charSales.get(g.id)!.iap += n);
    if (g?.kind === "theme") themeSales.get(g.id) && (themeSales.get(g.id)!.iap += n);
  }
  const rank = (m: Map<string, { coin: number; iap: number }>, name: (id: string) => string) =>
    [...m.entries()].map(([id, v]) => ({ id, name: name(id), coin: v.coin, iap: v.iap, total: v.coin + v.iap })).sort((a, b) => b.total - a.total);
  return adminJson({
    days: [...byDate.values()],
    totals: totals.results[0] ?? {},
    characterRanking: rank(charSales, (id) => CHARACTERS.find((c) => c.id === id)?.name ?? id),
    themeRanking: rank(themeSales, (id) => THEMES.find((x) => x.id === id)?.name ?? id),
    skuSales: [...skuSales.entries()].map(([sku, n]) => ({ sku, n, priceKrw: IAP_PRICE_KRW[sku] ?? null })),
  });
}

// ── 원격 설정(난이도) ──

/** GET /admin/tuning: 번들 기본값, 지금 값, 이력(최근 30개) */
async function tuningState(env: Env) {
  const rows = await env.DB.prepare("SELECT version, overrides, note, admin_email, created_at FROM tuning_versions ORDER BY version DESC LIMIT 30").all<TuningRow>();
  const history = rows.results.map((r) => ({ version: r.version, overrides: JSON.parse(r.overrides), note: r.note, adminEmail: r.admin_email, createdAt: r.created_at }));
  return adminJson({ base: baseTuning(), current: history[0] ?? { version: 0, overrides: {}, note: "번들 기본값", adminEmail: "", createdAt: 0 }, history });
}

async function insertTuning(env: Env, admin: AdminIdentity, overrides: unknown, note: unknown, action: string) {
  const o = overrides && typeof overrides === "object" && !Array.isArray(overrides) ? (overrides as Record<string, unknown>) : null;
  if (!o) return adminJson({ error: "bad_overrides", errors: ["덮어쓰기는 JSON 객체여야 해요"] }, 400);
  const { errors } = mergeTuning(o);
  if (errors.length) return adminJson({ error: "bad_overrides", errors }, 400);
  const raw = JSON.stringify(o);
  if (raw.length > 20000) return adminJson({ error: "bad_overrides", errors: ["너무 커요"] }, 400);
  const memo = typeof note === "string" ? note.slice(0, 200) : null;
  const t = now();
  const res = await env.DB.batch([
    env.DB.prepare("INSERT INTO tuning_versions (overrides, note, admin_email, created_at) VALUES (?, ?, ?, ?) RETURNING version").bind(raw, memo, admin.email, t),
    audit(env, admin, action, null, { overrides: o, note: memo }, t),
  ]);
  forgetLatest();
  const version = (res[0].results[0] as { version: number } | undefined)?.version ?? 0;
  return adminJson({ ok: true, version });
}

/** POST /admin/tuning {overrides, note}: 새 버전으로 저장(다음 판부터 적용) */
function saveTuning(env: Env, admin: AdminIdentity, overrides: unknown, note: unknown) {
  return insertTuning(env, admin, overrides, note, "tuning_save");
}

/** POST /admin/tuning/revert {version}: 예전 버전 값을 새 버전으로 다시 쓴다(0이면 번들 기본값) */
async function revertTuning(env: Env, admin: AdminIdentity, version: unknown) {
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) return adminJson({ error: "bad_request" }, 400);
  let o: unknown = {};
  if (version > 0) {
    const row = await env.DB.prepare("SELECT overrides FROM tuning_versions WHERE version = ?").bind(version).first<{ overrides: string }>();
    if (!row) return adminJson({ error: "not_found" }, 404);
    o = JSON.parse(row.overrides);
  }
  return insertTuning(env, admin, o, `${version}번으로 되돌림`, "tuning_revert");
}
