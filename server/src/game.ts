import { CHARACTERS, IAP_SKUS, PHONE_ITEM_MAX, applyOp, defaultProfile, normalizeProfile, type Op, type Profile, type QueuedOp } from "../../src/state/model";
import { THEMES } from "../../src/game/themes";
import { getUser, isConflict, kstDayStart, ledgerStmt, parseProfile, saveProfileStmt, type UserRow } from "./db";
import { kstDate, now, type Env } from "./env";
import { json } from "./http";
import { loadTuningVersions, useTuning } from "./tuning";
import { exchangeAnonCode, getIapOrderStatus } from "./toss";
import { PLAY_KEY_PREFIX, exchangePlayCode, getPlayPurchase, playAccountTag, playConfigured, playOrderKey } from "./google";

/** 서버 정책 값 */
export const LIMITS = {
  sessionDays: 30,
  /** 판 보상으로 하루에 받을 수 있는 코인 */
  dailyRunCoins: 5000,
  /** 공유 리워드로 하루에 받을 수 있는 코인 */
  dailyViralCoins: 500,
  /** 리워드 광고로 하루에 받을 수 있는 애교부리기(저장 키는 phoneItems) */
  dailyItemAds: 20,
  /** 결과 화면 리워드 광고 코인 2배를 하루에 받을 수 있는 횟수 */
  dailyRunDoubles: 30,
  /** 코인 2배는 판 기록 뒤 이 시간 안에만 받는다(밀리초) */
  runDoubleWindowMs: 24 * 3600 * 1000,
  /** 기기 데이터 이전 때 인정하는 코인 상한 */
  migrateMaxCoins: 20000,
  opsPerSync: 100,
};

// ───────── 세션 ─────────

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Authorization: Bearer <서버 세션 토큰> → 사용자. 차단·만료면 null */
export async function authUser(req: Request, env: Env): Promise<UserRow | "banned" | null> {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("Authorization") ?? "");
  if (!m) return null;
  const s = await env.DB.prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?").bind(await sha256(m[1])).first<{ user_id: number; expires_at: number }>();
  if (!s || s.expires_at < now()) return null;
  const u = await getUser(env, s.user_id);
  if (!u) return null;
  if (u.banned) return "banned";
  return u;
}

function profileOut(u: UserRow, p: Profile) {
  return { userId: u.id, profile: p, needsMigration: u.migrated_at === null };
}

async function touch(env: Env, u: UserRow) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(t, u.id),
    env.DB.prepare("INSERT OR IGNORE INTO daily_active (date, user_id) VALUES (?, ?)").bind(kstDate(t), u.id),
  ]);
}

/** POST /v1/auth {code}: 토스 익명 인증 코드를 교환해 사용자를 찾거나 만들고 세션을 준다 */
export async function handleAuth(req: Request, env: Env) {
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = body?.code;
  if (typeof code !== "string" || !code || code.length > 512) return json(req, env, { error: "bad_request" }, 400);
  const ex = await exchangeAnonCode(env, code);
  if (!ex.ok) return json(req, env, { error: ex.retryable ? "upstream" : "invalid_code" }, ex.retryable ? 502 : 401);
  return issueSession(req, env, ex.data);
}

/** POST /v1/auth/play {code}: Play 게임즈 서버 인증 코드를 Google과 교환해 플레이어를 확인하고 세션을 준다 */
export async function handlePlayAuth(req: Request, env: Env) {
  if (!playConfigured(env)) return json(req, env, { error: "not_configured" }, 503);
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = body?.code;
  if (typeof code !== "string" || !code || code.length > 1024) return json(req, env, { error: "bad_request" }, 400);
  const ex = await exchangePlayCode(env, code);
  if (!ex.ok) return json(req, env, { error: ex.retryable ? "upstream" : "invalid_code" }, ex.retryable ? 502 : 401);
  return issueSession(req, env, `${PLAY_KEY_PREFIX}${ex.data}`);
}

/** 확인된 사용자 키(토스 익명 키 또는 gpgs:플레이어 ID)로 사용자를 찾거나 만들고 세션 토큰을 준다 */
async function issueSession(req: Request, env: Env, key: string) {
  const t = now();
  await env.DB.prepare("INSERT OR IGNORE INTO users (anon_key, created_at, last_seen_at, profile) VALUES (?, ?, ?, ?)")
    .bind(key, t, t, JSON.stringify(defaultProfile()))
    .run();
  const u = await env.DB.prepare("SELECT * FROM users WHERE anon_key = ?").bind(key).first<UserRow>();
  if (!u) return json(req, env, { error: "server" }, 500);
  if (u.banned) return json(req, env, { error: "banned" }, 403);
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at < ?").bind(u.id, t),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), u.id, t, t + LIMITS.sessionDays * 86400000),
  ]);
  await touch(env, u);
  return json(req, env, { token, ...profileOut(u, parseProfile(u.profile)) });
}

/** GET /v1/profile */
export async function handleProfile(req: Request, env: Env, u: UserRow) {
  await touch(env, u);
  return json(req, env, profileOut(u, parseProfile(u.profile)));
}

// ───────── 기기 데이터 이전 ─────────

const clampInt = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : min);
const strList = (v: unknown, allow?: Set<string>, max = 200) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 128 && (!allow || allow.has(x))))].slice(0, max) : [];

/** 기기에 쌓인 값을 믿을 수 있는 범위로 자른다 */
export function sanitizeSnapshot(raw: unknown): Profile {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const p = defaultProfile();
  p.coins = clampInt(s.coins, 0, LIMITS.migrateMaxCoins);
  // 스테이지를 이어 가면 5000명이 넘는 판도 나온다. 해금한 스테이지(unlockedStages)는 기기 값을 믿지 않는다(판 결과로만 해금)
  p.bestCount = clampInt(s.bestCount, 0, 20000);
  p.bestScore = Math.min(clampInt(s.bestScore, 0, 100000), p.bestCount * 3 + 1);
  p.runs = clampInt(s.runs, 0, 100000);
  // 출석으로만 여는 캐릭터(황금왕)는 기기 값을 믿지 않는다
  p.unlocked = strList(s.unlocked, new Set(CHARACTERS.filter((c) => !c.unlockBy).map((c) => c.id)));
  p.unlockedThemes = strList(s.unlockedThemes, new Set(THEMES.map((t) => t.id)));
  p.selected = typeof s.selected === "string" ? s.selected : "basic";
  p.selectedTheme = typeof s.selectedTheme === "string" ? s.selectedTheme : THEMES[0].id;
  p.phoneItems = clampInt(s.phoneItems, 0, PHONE_ITEM_MAX);
  p.adFree = s.adFree === true;
  p.grantedOrders = strList(s.grantedOrders);
  const d = (s.daily && typeof s.daily === "object" ? s.daily : {}) as Record<string, unknown>;
  if (typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
    p.daily = { date: d.date, best: clampInt(d.best, 0, 100000), bestCount: clampInt(d.bestCount, 0, 20000), plays: clampInt(d.plays, 0, 10000) };
  }
  p.dailyPromoDone = s.dailyPromoDone === true;
  p.seenRules = s.seenRules === true;
  // 코스프레·도감: 능력이 없는 겉모습이라 기기 값을 받는다(아는 id만 남기는 일은 normalizeProfile이 한다)
  p.costumes = strList(s.costumes) as Profile["costumes"];
  p.costume = (typeof s.costume === "string" ? s.costume : "") as Profile["costume"];
  p.guests = (s.guests && typeof s.guests === "object" ? s.guests : {}) as Profile["guests"];
  return normalizeProfile(p);
}

/** POST /v1/migrate {snapshot}: 첫 접속 때 한 번만 기기 데이터를 서버로 옮긴다 */
export async function handleMigrate(req: Request, env: Env, u: UserRow) {
  if (u.migrated_at !== null) return json(req, env, { migrated: false, ...profileOut(u, parseProfile(u.profile)) });
  const body = (await req.json().catch(() => null)) as { snapshot?: unknown } | null;
  const p = sanitizeSnapshot(body?.snapshot);
  const t = now();
  const stmts = [saveProfileStmt(env, u, p, { migratedAt: t })];
  if (p.coins > 0) stmts.push(ledgerStmt(env, u.id, p.coins, "migrate", null, p.coins, t));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (isConflict(e)) return json(req, env, { error: "conflict" }, 409);
    throw e;
  }
  const nu = (await getUser(env, u.id))!;
  return json(req, env, { migrated: true, ...profileOut(nu, p) });
}

// ───────── 작업 동기화 ─────────

export type OpResult = { id: string; ok: boolean; reason?: string; retry?: boolean };

function validOp(o: unknown): o is QueuedOp {
  if (!o || typeof o !== "object") return false;
  const q = o as Record<string, unknown>;
  return typeof q.id === "string" && q.id.length > 0 && q.id.length <= 64 && typeof q.t === "string";
}

/** POST /v1/sync {ops}: 순서대로 검증·반영하고 확정된 프로필을 돌려준다 */
export async function handleSync(req: Request, env: Env, u: UserRow) {
  const body = (await req.json().catch(() => null)) as { ops?: unknown } | null;
  const ops = Array.isArray(body?.ops) ? body.ops : null;
  if (!ops || ops.length > LIMITS.opsPerSync) return json(req, env, { error: "bad_request" }, 400);

  const t = now();
  const today = kstDate(t);
  const yesterday = kstDate(t - 86400000);
  const dayStart = kstDayStart(t);
  const p = parseProfile(u.profile);
  const stmts: D1PreparedStatement[] = [];
  const results: OpResult[] = [];
  let flags = 0;

  // 이미 반영한 작업
  const ids = ops.filter(validOp).map((o) => o.id);
  const done = new Map<string, { ok: number; reason: string | null }>();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const r = await env.DB.prepare(`SELECT op_id, ok, reason FROM ops WHERE user_id = ? AND op_id IN (${chunk.map(() => "?").join(",")})`)
      .bind(u.id, ...chunk)
      .all<{ op_id: string; ok: number; reason: string | null }>();
    for (const row of r.results) done.set(row.op_id, row);
  }

  // 오늘 사용량(하루 상한)
  const used = await env.DB.prepare(
    `SELECT
       COALESCE((SELECT SUM(delta) FROM coin_ledger WHERE user_id = ?1 AND reason = 'run' AND created_at >= ?2), 0) AS runCoins,
       COALESCE((SELECT SUM(delta) FROM coin_ledger WHERE user_id = ?1 AND reason = 'viral' AND created_at >= ?2), 0) AS viralCoins,
       (SELECT COUNT(*) FROM ops WHERE user_id = ?1 AND type = 'itemAd' AND ok = 1 AND created_at >= ?2) AS itemAds,
       (SELECT COUNT(*) FROM ops WHERE user_id = ?1 AND type = 'runDouble' AND ok = 1 AND created_at >= ?2) AS runDoubles`,
  )
    .bind(u.id, dayStart)
    .first<{ runCoins: number; viralCoins: number; itemAds: number; runDoubles: number }>();
  let runCoins = used?.runCoins ?? 0;
  let viralCoins = used?.viralCoins ?? 0;
  let itemAds = used?.itemAds ?? 0;
  let runDoubles = used?.runDoubles ?? 0;
  /** 이번 요청에서 반영한 판 작업의 코인(같은 요청 안의 코인 2배용) */
  const batchRunCoins = new Map<string, number>();
  /** 이번 요청에서 이미 2배를 준 판 작업 */
  const batchDoubled = new Set<string>();
  const orderSeen = new Map<string, string>();
  // 원격 설정: 작업마다 그 작업을 만들 때 쓴 설정 버전(tv)으로 검증한다. 버전 값은 미리 읽어 두고,
  // 검증 직전에 적용한다(await 사이 다른 요청이 바꿀 수 있어 매번)
  await loadTuningVersions(env, ops.map((o) => (o as { tv?: unknown })?.tv).filter((v): v is number => typeof v === "number"));
  let opTv: unknown = 0;
  const applyAt = (o: Op) => {
    useTuning(opTv);
    return applyOp(p, o);
  };

  for (const raw of ops) {
    if (!validOp(raw)) {
      results.push({ id: String((raw as { id?: unknown })?.id ?? ""), ok: false, reason: "bad_op" });
      continue;
    }
    const prev = done.get(raw.id);
    if (prev) {
      results.push({ id: raw.id, ok: !!prev.ok, ...(prev.reason ? { reason: prev.reason } : {}) });
      continue;
    }
    done.set(raw.id, { ok: 0, reason: "dup_in_batch" });
    const op = raw as Op & { id: string };
    opTv = (raw as { tv?: unknown }).tv;
    let ok = false;
    let reason: string | undefined;
    let coins = 0;

    const record = () => {
      stmts.push(
        env.DB.prepare("INSERT INTO ops (user_id, op_id, type, ok, reason, coins, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(u.id, op.id, op.t, ok ? 1 : 0, reason ?? null, coins, t),
      );
      if (coins !== 0) stmts.push(ledgerStmt(env, u.id, coins, ledgerReason(op), ledgerRef(op), p.coins, t));
      results.push({ id: op.id, ok, ...(reason ? { reason } : {}) });
    };

    switch (op.t) {
      case "run": {
        // 오늘의 목표 날짜는 서버가 정한다: 기기가 보낸 날이 오늘·어제(자정 직전 판이 늦게 도착)면 그대로, 아니면 오늘(예전 클라이언트도 오늘로 센다)
        op.day = op.day === yesterday ? yesterday : today;
        if (op.mode === "daily" && op.date !== today && op.date !== yesterday) {
          reason = "bad_date";
          p.runs += 1;
          break;
        }
        const r = applyAt(op);
        if (r.ok) {
          ok = true;
          coins = r.coins;
          const left = Math.max(0, LIMITS.dailyRunCoins - runCoins);
          if (coins > left) {
            p.coins -= coins - left;
            coins = left;
            reason = "daily_coin_cap";
          }
          runCoins += coins;
          batchRunCoins.set(op.id, coins);
        } else {
          reason = r.reason;
          flags++;
        }
        stmts.push(
          env.DB.prepare(
            "INSERT INTO runs (user_id, mode, daily_date, score, count, rush_count, play_time, coins, plausible, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          ).bind(u.id, String(op.mode), op.mode === "daily" ? (op.date ?? null) : null, num(op.score), num(op.count), num(op.rushCount), num(op.playTime), coins, r.ok ? 1 : 0, reason ?? null, t),
        );
        break;
      }
      case "viral": {
        const amount = typeof op.amount === "number" ? op.amount : 0;
        if (viralCoins + amount > LIMITS.dailyViralCoins) {
          reason = "daily_cap";
          break;
        }
        const r = applyAt(op);
        if (r.ok) {
          ok = true;
          coins = r.coins;
          viralCoins += coins;
        } else reason = r.reason;
        break;
      }
      case "itemAd": {
        if (itemAds >= LIMITS.dailyItemAds) {
          reason = "daily_cap";
          break;
        }
        const r = applyAt(op);
        if (r.ok) {
          ok = true;
          itemAds++;
        } else reason = r.reason;
        break;
      }
      case "runDouble": {
        const v = await checkRunDouble(env, u, op.runOp, t, batchRunCoins, batchDoubled);
        if ("reason" in v) {
          reason = v.reason;
          break;
        }
        if (runDoubles >= LIMITS.dailyRunDoubles) {
          reason = "daily_cap";
          break;
        }
        // 기기가 보낸 코인은 믿지 않고 서버가 기록한 그 판 코인만큼 준다
        const r = applyAt({ t: "runDouble", runOp: op.runOp, coins: v.coins });
        if (r.ok) {
          ok = true;
          coins = r.coins;
          runDoubles++;
          batchDoubled.add(op.runOp);
        } else reason = r.reason;
        break;
      }
      case "iap": {
        const v = u.anon_key.startsWith(PLAY_KEY_PREFIX)
          ? await verifyPlayIap(env, u, op.orderId, op.sku, (op as { token?: unknown }).token, stmts, t, orderSeen)
          : await verifyIap(env, u, op.orderId, op.sku, stmts, t, orderSeen);
        if (v.retry) {
          // 결제 확인을 아직 못 했다: 기록하지 않고 클라이언트가 다시 보내게 한다
          done.delete(op.id);
          results.push({ id: op.id, ok: false, reason: v.reason, retry: true });
          continue;
        }
        if (v.flag) flags++;
        if (v.sku) {
          const r = applyAt({ t: "iap", orderId: op.orderId, sku: v.sku });
          ok = r.ok;
          if (!r.ok) reason = r.reason;
        } else reason = v.reason;
        break;
      }
      case "promo": {
        if (typeof op.code !== "string" || !op.code || (op.result !== "granted" && op.result !== "already")) {
          reason = "bad_promo";
          break;
        }
        stmts.push(
          env.DB.prepare("INSERT INTO promotion_grants (user_id, promotion_code, amount, result, reward_key, op_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(
            u.id,
            op.code.slice(0, 64),
            num(op.amount),
            op.result,
            typeof op.key === "string" ? op.key.slice(0, 128) : null,
            op.id,
            t,
          ),
        );
        applyAt(op);
        ok = true;
        break;
      }
      case "checkin":
      case "goalClaim": {
        // 출석·목표 보상: 서버 날짜로 오늘·어제(자정 직전에 만든 작업)만. 하루 한 번·목표마다 한 번은 applyOp가 프로필 상태로 막는다
        if (op.day !== today && op.day !== yesterday) {
          reason = "bad_day";
          break;
        }
        const r = applyAt(op);
        ok = r.ok;
        if (r.ok) coins = r.coins;
        else reason = r.reason;
        break;
      }
      case "buy":
      case "select":
      case "seenRules":
      case "itemUse":
      case "ledgerClaim":
      case "rookieClaim":
      case "pickpocket": {
        // 소매치기: 기기가 보낸 값은 쓰지 않고 서버 프로필 코인 기준으로 applyOp가 다시 계산한다
        const r = applyAt(op);
        ok = r.ok;
        if (r.ok) coins = r.coins;
        else reason = r.reason;
        break;
      }
      default:
        reason = "unknown_op";
    }
    record();
  }

  stmts.unshift(saveProfileStmt(env, u, p, { flags }));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (isConflict(e)) return json(req, env, { error: "conflict" }, 409);
    throw e;
  }
  await touch(env, u);
  const nu = (await getUser(env, u.id))!;
  return json(req, env, { ...profileOut(nu, p), results });
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function ledgerReason(op: Op) {
  if (op.t === "buy") return `buy_${op.kind === "item" ? "item" : op.kind}`;
  return op.t;
}

function ledgerRef(op: Op) {
  if (op.t === "buy") return op.item ?? null;
  if (op.t === "runDouble") return op.runOp;
  return null;
}

/**
 * 코인 2배 확인: 같은 사용자의 타당한 판이어야 하고, 코인을 받은 판이어야 하며, 판마다 한 번만 준다.
 * 그 판이 하루 상한으로 깎였으면 깎인 뒤 코인만큼만 준다.
 */
async function checkRunDouble(
  env: Env,
  u: UserRow,
  runOp: unknown,
  t: number,
  batchRunCoins: Map<string, number>,
  batchDoubled: Set<string>,
): Promise<{ coins: number } | { reason: string }> {
  if (typeof runOp !== "string" || !runOp || runOp.length > 64) return { reason: "bad_run" };
  if (batchDoubled.has(runOp)) return { reason: "already_doubled" };
  let coins = batchRunCoins.get(runOp);
  if (coins === undefined) {
    const row = await env.DB.prepare("SELECT type, ok, coins, created_at FROM ops WHERE user_id = ? AND op_id = ?")
      .bind(u.id, runOp)
      .first<{ type: string; ok: number; coins: number; created_at: number }>();
    if (!row || row.type !== "run") return { reason: "unknown_run" };
    if (!row.ok) return { reason: "run_rejected" };
    if (t - row.created_at > LIMITS.runDoubleWindowMs) return { reason: "too_late" };
    const dup = await env.DB.prepare("SELECT 1 AS x FROM coin_ledger WHERE user_id = ? AND reason = 'runDouble' AND ref = ? LIMIT 1").bind(u.id, runOp).first();
    if (dup) return { reason: "already_doubled" };
    coins = row.coins;
  }
  if (coins <= 0) return { reason: "no_coins" };
  return { coins };
}

/**
 * 인앱 결제 주문 확인. 클라이언트가 보낸 sku는 믿지 않고 주문 상태 조회 응답의 sku로 지급한다.
 * 주문 하나는 한 사용자에게만 지급한다.
 */
async function verifyIap(
  env: Env,
  u: UserRow,
  orderId: unknown,
  clientSku: unknown,
  stmts: D1PreparedStatement[],
  t: number,
  seen: Map<string, string>,
): Promise<{ sku?: string; reason?: string; retry?: boolean; flag?: boolean }> {
  if (typeof orderId !== "string" || !orderId || orderId.length > 128) return { reason: "bad_order" };
  const same = seen.get(orderId);
  if (same) return { sku: same };
  const reject = (reason: string, flag = false) => {
    stmts.push(
      env.DB.prepare("INSERT INTO iap_rejects (user_id, order_id, client_sku, reason, created_at) VALUES (?, ?, ?, ?, ?)").bind(
        u.id,
        orderId,
        typeof clientSku === "string" ? clientSku.slice(0, 128) : null,
        reason,
        t,
      ),
    );
    return { reason, flag };
  };
  const existing = await env.DB.prepare("SELECT user_id, sku, granted FROM iap_orders WHERE order_id = ?").bind(orderId).first<{ user_id: number; sku: string; granted: number }>();
  if (existing) {
    if (existing.user_id !== u.id) return reject("order_owned_by_other", true);
    if (!existing.granted) return { reason: "revoked" };
    return { sku: existing.sku };
  }
  const r = await getIapOrderStatus(env, orderId, u.anon_key);
  if (!r.ok) return r.retryable ? { reason: "upstream", retry: true } : reject(`toss_${r.code}`);
  const s = r.data;
  if (s.status === "ORDER_IN_PROGRESS") return { reason: "in_progress", retry: true };
  if (s.status !== "PAYMENT_COMPLETED" && s.status !== "PURCHASED") return reject(`status_${s.status}`);
  if (s.purchaserMatched !== true) return reject("purchaser_mismatch", true);
  const g = s.sku ? IAP_SKUS[s.sku] : undefined;
  if (!s.sku || !g) return reject("unknown_sku");
  stmts.push(
    env.DB.prepare(
      "INSERT INTO iap_orders (order_id, user_id, sku, grant_kind, grant_id, status, purchaser_matched, granted, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)",
    ).bind(orderId, u.id, s.sku, g.kind, g.kind === "adFree" ? null : g.id, s.status, t, t),
  );
  seen.set(orderId, s.sku);
  return { sku: s.sku };
}

/**
 * 구글 플레이 구매 확인. 구매 토큰을 Google Play Developer API로 조회한다.
 * - 주문 키는 토큰 해시여야 하고(클라이언트가 다른 키로 같은 구매를 여러 번 받지 못하게), 주문 하나는 한 사용자에게만 지급한다.
 * - 구매자 표시가 붙어 있으면 이 사용자 것이어야 한다(서버 연결 전 구매는 표시가 없다).
 * - 상품 ID는 조회 경로에 들어가므로, 조회가 성공하면 그 상품의 구매다.
 */
async function verifyPlayIap(
  env: Env,
  u: UserRow,
  orderId: unknown,
  clientSku: unknown,
  token: unknown,
  stmts: D1PreparedStatement[],
  t: number,
  seen: Map<string, string>,
): Promise<{ sku?: string; reason?: string; retry?: boolean; flag?: boolean }> {
  if (typeof orderId !== "string" || !orderId || orderId.length > 128) return { reason: "bad_order" };
  const same = seen.get(orderId);
  if (same) return { sku: same };
  const reject = (reason: string, flag = false) => {
    stmts.push(
      env.DB.prepare("INSERT INTO iap_rejects (user_id, order_id, client_sku, reason, created_at) VALUES (?, ?, ?, ?, ?)").bind(
        u.id,
        orderId,
        typeof clientSku === "string" ? clientSku.slice(0, 128) : null,
        reason,
        t,
      ),
    );
    return { reason, flag };
  };
  const existing = await env.DB.prepare("SELECT user_id, sku, granted FROM iap_orders WHERE order_id = ?").bind(orderId).first<{ user_id: number; sku: string; granted: number }>();
  if (existing) {
    if (existing.user_id !== u.id) return reject("order_owned_by_other", true);
    if (!existing.granted) return { reason: "revoked" };
    return { sku: existing.sku };
  }
  if (typeof token !== "string" || !token || token.length > 2048) return reject("bad_token");
  if ((await playOrderKey(token)) !== orderId) return reject("order_key_mismatch", true);
  if (typeof clientSku !== "string" || !IAP_SKUS[clientSku]) return reject("unknown_sku");
  const r = await getPlayPurchase(env, clientSku, token);
  if (!r.ok) return r.retryable ? { reason: "upstream", retry: true } : reject(`play_${r.code}`, r.code === "NOT_FOUND");
  const p = r.data;
  if (p.purchaseState === 2) return { reason: "in_progress", retry: true };
  if (p.purchaseState !== 0) return reject(`state_${p.purchaseState}`);
  if (p.obfuscatedExternalAccountId && p.obfuscatedExternalAccountId !== (await playAccountTag(u.id))) return reject("purchaser_mismatch", true);
  const g = IAP_SKUS[clientSku];
  stmts.push(
    env.DB.prepare(
      "INSERT INTO iap_orders (order_id, user_id, sku, grant_kind, grant_id, status, purchaser_matched, granted, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)",
    ).bind(orderId, u.id, clientSku, g.kind, g.kind === "adFree" ? null : g.id, "PLAY_PURCHASED", p.obfuscatedExternalAccountId ? 1 : 0, t, t),
  );
  seen.set(orderId, clientSku);
  return { sku: clientSku };
}
