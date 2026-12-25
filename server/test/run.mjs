// 서버 통합 테스트: 워커의 fetch를 직접 부르고, 파트너 API(TOSS_MTLS)와 Access 공개키는 가짜 워커로 바꾼다.
// D1은 wrangler getPlatformProxy의 로컬 D1(임시 폴더)을 쓴다. 실행: npm test
import { build } from "esbuild";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getPlatformProxy } from "wrangler";

const out = ".test-build";
await build({ entryPoints: { worker: "src/index.ts", fake: "dev/fake-toss.ts", fakeGoogle: "dev/fake-google.ts", google: "src/google.ts", sim: "test/sim.ts" }, bundle: true, format: "esm", platform: "neutral", target: "es2022", outdir: out, outExtension: { ".js": ".mjs" }, logLevel: "warning" });
const worker = (await import(pathToFileURL(join(out, "worker.mjs")).href)).default;
const fake = (await import(pathToFileURL(join(out, "fake.mjs")).href)).default;
const sim = await import(pathToFileURL(join(out, "sim.mjs")).href);
const fakeGoogle = (await import(pathToFileURL(join(out, "fakeGoogle.mjs")).href)).default;
const google = await import(pathToFileURL(join(out, "google.mjs")).href);

const persist = mkdtempSync(join(tmpdir(), "ssokssok-test-"));
const proxy = await getPlatformProxy({ configPath: "wrangler.jsonc", environment: "dev", persist: { path: persist } });
const DB = proxy.env.DB;
for (const f of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort()) {
  for (const stmt of readFileSync(join("migrations", f), "utf8").replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean)) {
    await DB.prepare(stmt).run();
  }
}

const fakeEnv = { ACCESS_TEAM_DOMAIN: "https://ssokssok-dev.cloudflareaccess.com", ACCESS_AUD: "dev-aud" };
const partnerCalls = [];
const TOSS_MTLS = {
  fetch: async (input, init) => {
    const req = new Request(input, init);
    partnerCalls.push({ url: req.url, method: req.method, contentType: req.headers.get("content-type"), anon: req.headers.get("x-anon-key") });
    return fake.fetch(req, fakeEnv);
  },
};
const ACCESS_CERTS = { fetch: async (input, init) => fake.fetch(new Request(input, init), fakeEnv) };
const env = {
  DB,
  TOSS_MTLS,
  ACCESS_CERTS,
  ALLOWED_ORIGINS: "http://localhost:5280,http://127.0.0.1:5280",
  ACCESS_TEAM_DOMAIN: fakeEnv.ACCESS_TEAM_DOMAIN,
  ACCESS_AUD: "dev-aud",
  ADMIN_EMAILS: "admin@example.com",
};

const ORIGIN = "http://localhost:5280";
let failures = 0;
let passes = 0;
function check(name, cond, extra) {
  if (cond) passes++;
  else {
    failures++;
    console.log(`실패: ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

async function call(method, path, { body, token, headers = {}, origin = ORIGIN } = {}) {
  const h = { ...headers };
  if (origin) h.Origin = origin;
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h["Content-Type"] = "application/json";
  const res = await worker.fetch(new Request(`https://api.test${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  let json = null;
  try {
    json = await res.clone().json();
  } catch {}
  return { status: res.status, json, headers: res.headers };
}

let n = 0;
const op = (o) => ({ id: `op-${++n}`, at: Date.now(), ...o });

// ── 인증 ──
let r = await call("POST", "/v1/auth", { body: { code: "nope" } });
check("잘못된 코드 거부(FAIL 4011 봉투)", r.status === 401 && r.json.error === "invalid_code", r);
r = await call("POST", "/v1/auth", { body: { code: "upstream-500" } });
check("상류 500은 502", r.status === 502, r);
r = await call("POST", "/v1/auth", { body: {} });
check("코드 없음 400", r.status === 400);
r = await call("POST", "/v1/auth", { body: { code: "test:alice:1" } });
check("alice 로그인", r.status === 200 && /^[0-9a-f]{64}$/.test(r.json.token) && r.json.needsMigration === true, r.json);
check("CORS 허용 origin 반영", r.headers.get("Access-Control-Allow-Origin") === ORIGIN);
const alice = r.json.token;
const aliceId = r.json.userId;
r = await call("POST", "/v1/auth", { body: { code: "test:alice:1" } });
check("같은 코드 재사용 거부", r.status === 401);
const ex = partnerCalls.find((c) => c.url.endsWith("/anon-key/exchange"));
check("교환 호출 경로·메서드·헤더", ex && ex.url === "https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/users/anon-key/exchange" && ex.method === "POST" && ex.contentType === "application/json", ex);

r = await call("GET", "/v1/profile");
check("토큰 없으면 401", r.status === 401);
r = await call("GET", "/v1/profile", { token: "0".repeat(64) });
check("모르는 토큰 401", r.status === 401);

// ── 기기 데이터 이전 ──
r = await call("POST", "/v1/migrate", { token: alice, body: { snapshot: { coins: 999999, bestScore: 900000, bestCount: 40, unlocked: ["basic", "cat", "bogus"], selected: "cat", unlockedThemes: ["amusement", "nope"], phoneItems: 9, runs: 12, grantedOrders: ["o1"], seenRules: true, unlockedStages: ["queue", "underworld"], selectedStage: "underworld" } } });
check("이전 성공", r.status === 200 && r.json.migrated === true, r.json);
const mp = r.json.profile;
check("코인 상한 적용", mp.coins === 20000, mp.coins);
check("점수 상한(인원×3+1)", mp.bestScore === 121, mp.bestScore);
check("없는 캐릭터 제거", JSON.stringify(mp.unlocked) === JSON.stringify(["basic", "cat"]), mp.unlocked);
check("테마 걸러냄 + 기본 테마 보충", mp.unlockedThemes.includes("amusement") && !mp.unlockedThemes.includes("nope") && mp.unlockedThemes.includes("openrun"), mp.unlockedThemes);
check("아이템 상한 3", mp.phoneItems === 3);
check("선택 캐릭터 유지", mp.selected === "cat");
check("⑥ 기기가 보낸 저승 해금은 믿지 않는다", JSON.stringify(mp.unlockedStages) === JSON.stringify(["queue"]) && mp.selectedStage === "queue", { u: mp.unlockedStages, s: mp.selectedStage });
r = await call("POST", "/v1/migrate", { token: alice, body: { snapshot: { coins: 5 } } });
check("두 번째 이전은 무시", r.status === 200 && r.json.migrated === false && r.json.profile.coins === 20000, r.json);

// ── 작업 동기화 ──
const ops1 = [
  op({ t: "run", mode: "normal", score: 50, count: 30, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 5 }),
  op({ t: "run", mode: "normal", score: 5000, count: 500, rushCount: 0, playTime: 5, linesCleared: 0, perfects: 0 }),
  op({ t: "run", mode: "normal", score: 500, count: 30, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 0 }),
  op({ t: "buy", kind: "character", item: "panda" }),
  op({ t: "buy", kind: "character", item: "panda" }),
  op({ t: "buy", kind: "theme", item: "toilet" }),
  op({ t: "itemUse" }),
  op({ t: "buy", kind: "item" }),
  op({ t: "select", character: "panda", theme: "toilet" }),
  op({ t: "select", character: "wizard" }),
  op({ t: "viral", amount: 50 }),
  op({ t: "viral", amount: 5000 }),
  op({ t: "iap", orderId: "fake:PURCHASED:ssokssok.char.wizard:anon-alice", sku: "ssokssok.char.cat" }),
  op({ t: "iap", orderId: "fake:PURCHASED:ssokssok.char.thug:anon-bob", sku: "ssokssok.char.thug" }),
  op({ t: "iap", orderId: "fake:ORDER_IN_PROGRESS:ssokssok.remove_ads:anon-alice", sku: "ssokssok.remove_ads" }),
  op({ t: "iap", orderId: "fake:UPSTREAM:ssokssok.remove_ads:anon-alice", sku: "ssokssok.remove_ads" }),
  op({ t: "iap", orderId: "fake:REFUNDED:ssokssok.theme.amusement:anon-alice", sku: "ssokssok.theme.amusement" }),
  op({ t: "promo", code: "DAILY_FIRST", amount: 10, result: "granted", key: "rk-1" }),
  op({ t: "run", mode: "daily", date: "2001-01-01", score: 10, count: 5, rushCount: 0, playTime: 10, linesCleared: 0, perfects: 0 }),
  op({ t: "bogus" }),
];
r = await call("POST", "/v1/sync", { token: alice, body: { ops: ops1 } });
check("동기화 200", r.status === 200, r.json);
const res = Object.fromEntries(r.json.results.map((x, i) => [i, x]));
const p1 = r.json.profile;
check("타당한 판: 코인 +30", res[0].ok === true);
check("너무 빠른 판 거부", res[1].ok === false && res[1].reason === "too_fast", res[1]);
check("점수 상한 초과 거부", res[2].ok === false && res[2].reason === "score_over_limit", res[2]);
check("판다 구매", res[3].ok === true);
check("중복 구매 거부", res[4].ok === false && res[4].reason === "owned", res[4]);
check("테마 구매", res[5].ok === true);
check("아이템 사용", res[6].ok === true);
check("아이템 구매", res[7].ok === true);
check("선택", res[8].ok === true);
check("안 가진 캐릭터 선택 거부", res[9].ok === false && res[9].reason === "not_owned");
check("공유 보상 50", res[10].ok === true);
check("공유 보상 과다 거부", res[11].ok === false, res[11]);
check("결제 확인 후 지급(응답 sku 기준)", res[12].ok === true, res[12]);
check("남의 주문 거부", res[13].ok === false && res[13].reason === "purchaser_mismatch", res[13]);
check("진행 중 주문은 재시도", res[14].ok === false && res[14].retry === true, res[14]);
check("상류 오류 주문은 재시도", res[15].ok === false && res[15].retry === true, res[15]);
check("환불 주문 거부", res[16].ok === false && res[16].reason === "status_REFUNDED", res[16]);
check("프로모션 기록", res[17].ok === true && p1.dailyPromoDone === true);
check("오래된 오늘의 줄 날짜 거부", res[18].ok === false && res[18].reason === "bad_date", res[18]);
check("모르는 작업 거부", res[19].ok === false && res[19].reason === "unknown_op");
// 20000 + 30 - 3000 - 400 - 60 + 50
check("코인 계산", p1.coins === 16620, p1.coins);
check("해금: 판다·마법사(결제), 고양이는 결제 sku를 믿지 않음 확인", p1.unlocked.includes("panda") && p1.unlocked.includes("wizard"), p1.unlocked);
check("아이템 3→2→3", p1.phoneItems === 3, p1.phoneItems);
check("최고 기록 갱신은 타당한 판만", p1.bestCount === 40 && p1.bestScore === 121, [p1.bestCount, p1.bestScore]);
check("판 수(거부 포함) 12+4", p1.runs === 16, p1.runs);
check("광고 제거는 아직 아님", p1.adFree === false);
const os = partnerCalls.find((c) => c.url.endsWith("/order/get-order-status"));
check("주문 조회 경로·x-anon-key(교환 받은 키)", os && os.url === "https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/order/get-order-status" && os.anon === "anon-alice", os);

// 같은 작업 다시 보내기(재전송): 결과 같고 코인 그대로
r = await call("POST", "/v1/sync", { token: alice, body: { ops: ops1.slice(0, 13) } });
check("재전송 멱등", r.status === 200 && r.json.profile.coins === 16620 && r.json.results[0].ok === true && r.json.results[1].reason === "too_fast", r.json.profile.coins);

// 재시도 주문이 나중에 완료됨: 같은 주문 번호 다른 상태는 가짜에서 표현이 다르므로 새 주문으로 확인
r = await call("POST", "/v1/sync", { token: alice, body: { ops: [op({ t: "iap", orderId: "fake:PAYMENT_COMPLETED:ssokssok.remove_ads:anon-alice", sku: "x" })] } });
check("PAYMENT_COMPLETED 지급", r.json.results[0].ok === true && r.json.profile.adFree === true, r.json.results);

// 일일 코인 상한
const big = [];
for (let i = 0; i < 30; i++) big.push(op({ t: "run", mode: "normal", score: 300, count: 200, rushCount: 0, playTime: 60, linesCleared: 3, perfects: 0 }));
r = await call("POST", "/v1/sync", { token: alice, body: { ops: big } });
const capped = r.json.results.filter((x) => x.reason === "daily_coin_cap").length;
check("하루 판 코인 상한 5000", r.json.profile.coins === 16620 + 4970 && capped > 0, [r.json.profile.coins, capped]);

r = await call("POST", "/v1/sync", { token: alice, body: { ops: new Array(101).fill(0).map(() => op({ t: "seenRules" })) } });
check("한 번에 100개 초과 거부", r.status === 400);

// ── 두 번째 사용자 ──
r = await call("POST", "/v1/auth", { body: { code: "test:bob:1" } });
const bob = r.json.token;
const bobId = r.json.userId;
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [op({ t: "iap", orderId: "fake:PURCHASED:ssokssok.char.thug:anon-bob", sku: "ssokssok.char.thug" })] } });
check("bob 자기 주문 지급", r.json.results[0].ok === true && r.json.profile.unlocked.includes("thug"), r.json.results);
r = await call("POST", "/v1/sync", { token: alice, body: { ops: [op({ t: "iap", orderId: "fake:PURCHASED:ssokssok.char.thug:anon-bob", sku: "ssokssok.char.thug" })] } });
check("이미 남에게 지급된 주문 거부", r.json.results[0].reason === "order_owned_by_other", r.json.results);
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [op({ t: "buy", kind: "character", item: "cat" })] } });
check("bob 코인 없이 구매 거부", r.json.results[0].reason === "not_enough_coins");

// ── 코인 2배(결과 화면 리워드 광고) ──
const bobRun = op({ t: "run", mode: "normal", score: 50, count: 30, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 5 });
const bobBad = op({ t: "run", mode: "normal", score: 5000, count: 500, rushCount: 0, playTime: 5, linesCleared: 0, perfects: 0 });
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [bobRun, bobBad] } });
const bobBase = r.json.profile.coins;
const runGot = bobBase; // bob은 0코인에서 시작
check("2배 준비: 타당한 판 코인", runGot > 0, runGot);
r = await call("POST", "/v1/sync", {
  token: bob,
  body: {
    ops: [
      op({ t: "runDouble", runOp: bobRun.id, coins: 4999 }),
      op({ t: "runDouble", runOp: bobRun.id, coins: runGot }),
      op({ t: "runDouble", runOp: bobBad.id, coins: 10 }),
      op({ t: "runDouble", runOp: "op-none", coins: 10 }),
    ],
  },
});
check("2배: 서버 기록 코인만큼 지급(기기 값 무시)", r.json.results[0].ok === true && r.json.profile.coins === bobBase + runGot, [r.json.results[0], r.json.profile.coins]);
check("2배: 같은 판 두 번 거부", r.json.results[1].reason === "already_doubled", r.json.results[1]);
check("2배: 거부된 판 거부", r.json.results[2].reason === "run_rejected", r.json.results[2]);
check("2배: 모르는 판 거부", r.json.results[3].reason === "unknown_run", r.json.results[3]);
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [op({ t: "runDouble", runOp: bobRun.id, coins: runGot })] } });
check("2배: 다음 요청에서도 같은 판 거부", r.json.results[0].reason === "already_doubled" && r.json.profile.coins === bobBase + runGot, r.json.results[0]);
const bobRun2 = op({ t: "run", mode: "normal", score: 50, count: 30, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 5 });
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [bobRun2, op({ t: "runDouble", runOp: bobRun2.id, coins: 1 })] } });
check("2배: 같은 요청 안의 판도 지급", r.json.results[1].ok === true && r.json.profile.coins === bobBase + runGot * 3, [r.json.results[1], r.json.profile.coins]);
r = await call("POST", "/v1/sync", { token: alice, body: { ops: [op({ t: "runDouble", runOp: bobRun2.id, coins: 1 })] } });
check("2배: 남의 판 거부", r.json.results[0].reason === "unknown_run", r.json.results[0]);

// ── 소매치기: 기기가 보낸 금액은 무시하고 서버 프로필 코인의 5%(버림, 최소 1)를 뺀다 ──
const steal = (c) => (c <= 0 ? 0 : Math.min(c, Math.max(1, Math.floor((c * 5) / 100))));
const bobBefore = bobBase + runGot * 3;
r = await call("POST", "/v1/sync", { token: bob, body: { ops: [op({ t: "pickpocket", coins: 1 }), op({ t: "pickpocket", amount: 99999 })] } });
const afterOne = bobBefore - steal(bobBefore);
const afterTwo = afterOne - steal(afterOne);
check("소매치기: 서버 코인 기준 5%씩 두 번", r.json.results.every((x) => x.ok === true) && r.json.profile.coins === afterTwo, [bobBefore, r.json.profile.coins, afterTwo]);
const ppLedger = await DB.prepare("SELECT delta, balance_after FROM coin_ledger WHERE user_id = ? AND reason = 'pickpocket' ORDER BY id").bind(bobId).all();
check("소매치기: 장부에 음수로 기록", ppLedger.results.length === 2 && ppLedger.results[0].delta === -steal(bobBefore) && ppLedger.results[1].balance_after === afterTwo, ppLedger.results);

// ── 다시 로그인하면 같은 사용자 ──
r = await call("POST", "/v1/auth", { body: { code: "test:alice:2" } });
check("재로그인 같은 사용자·이전 완료", r.json.userId === aliceId && r.json.needsMigration === false && r.json.profile.coins === 21590, r.json.profile?.coins);

// ── CORS ──
r = await call("OPTIONS", "/v1/sync", { headers: { "Access-Control-Request-Method": "POST" } });
check("preflight 허용", r.status === 204 && r.headers.get("Access-Control-Allow-Origin") === ORIGIN && r.headers.get("Access-Control-Allow-Headers").includes("Authorization"));
r = await call("OPTIONS", "/v1/sync", { origin: "https://evil.example" });
check("다른 origin preflight 거부", r.status === 403 && !r.headers.get("Access-Control-Allow-Origin"));
r = await call("GET", "/v1/profile", { token: alice, origin: "https://evil.example" });
check("다른 origin 응답에 ACAO 없음", !r.headers.get("Access-Control-Allow-Origin"));
r = await call("GET", "/health", { origin: "https://ssokssok-cut.apps.tossmini.com.evil.example" });
check("비슷한 origin도 거부", !r.headers.get("Access-Control-Allow-Origin"));

// ── 백오피스 ──
const tok = async (q = "") => (await fake.fetch(new Request(`https://fake/dev/access-token${q}`), fakeEnv)).text();
const adminTok = await tok();
const A = (method, path, body, t = adminTok, extra = {}) =>
  call(method, `/admin${path}`, { body, origin: null, headers: { ...(t ? { "Cf-Access-Jwt-Assertion": t } : {}), ...(method === "POST" ? { "X-Admin-Request": "1" } : {}), ...extra } });
r = await A("GET", "/users", undefined, null);
check("Access 토큰 없으면 401", r.status === 401);
r = await A("GET", "/users", undefined, await tok("?aud=other"));
check("다른 AUD 거부", r.status === 401);
r = await A("GET", "/users", undefined, await tok("?email=intruder@example.com"));
check("허용 목록 밖 이메일 거부", r.status === 401);
r = await A("GET", "/users", undefined, await tok("?ttl=-10"));
check("만료 토큰 거부", r.status === 401);
r = await A("GET", "/users", undefined, adminTok.slice(0, -4) + "AAAA");
check("서명 변조 거부", r.status === 401);
r = await A("GET", "/me");
check("관리자 확인", r.status === 200 && r.json.email === "admin@example.com");
r = await A("GET", "/users");
check("사용자 목록", r.status === 200 && r.json.total === 2 && r.json.users.every((u) => !u.anonKey.startsWith("anon-alice") || u.anonKey.includes("…")), r.json);
r = await A("GET", `/users?q=${aliceId}`);
check("ID 검색", r.json.users.length === 1 && r.json.users[0].id === aliceId);
r = await A("GET", "/users?flagged=1");
check("이상 징후 사용자", r.json.users.some((u) => u.id === aliceId && u.flags > 0), r.json.users);
r = await A("GET", `/users/${aliceId}`);
check("상세: 원장·판·주문·거절", r.status === 200 && r.json.ledger.length > 0 && r.json.runs.length > 0 && r.json.orders.length === 2 && r.json.iapRejects.length >= 2 && r.json.promotions.length === 1, Object.keys(r.json));
r = await call("POST", `/admin/users/${aliceId}/coins`, { body: { delta: 100, reason: "x" }, origin: null, headers: { "Cf-Access-Jwt-Assertion": adminTok } });
check("X-Admin-Request 없는 POST 거부", r.status === 400);
r = await A("POST", `/users/${aliceId}/coins`, { delta: 100 });
check("사유 없는 지급 거부", r.status === 400 && r.json.error === "reason_required");
r = await A("POST", `/users/${aliceId}/coins`, { delta: -100, reason: "테스트 회수" });
check("코인 회수", r.status === 200 && r.json.profile.coins === 21490 && r.json.audit.length === 1, r.json.profile?.coins);
r = await A("POST", `/users/${aliceId}/coins`, { delta: -999999, reason: "x" });
check("잔액 음수 거부", r.json.error === "negative_balance");
r = await A("POST", `/users/${bobId}/grant`, { kind: "character", id: "wizard" });
check("캐릭터 지급", r.json.profile.unlocked.includes("wizard"));
r = await A("POST", `/users/${bobId}/grant`, { kind: "character", id: "wizard", revoke: true });
check("캐릭터 회수", !r.json.profile.unlocked.includes("wizard"));
r = await A("POST", `/users/${bobId}/items`, { phoneItems: 2 });
check("아이템 수정", r.json.profile.phoneItems === 2);
r = await A("POST", `/users/${bobId}/ban`, { banned: true, reason: "테스트 차단" });
check("차단", r.json.user.banned === true);
r = await call("GET", "/v1/profile", { token: bob });
check("차단 사용자 세션 무효", r.status === 401 || r.status === 403, r.status);
r = await call("POST", "/v1/auth", { body: { code: "test:bob:2" } });
check("차단 사용자 로그인 거부", r.status === 403 && r.json.error === "banned");
r = await A("POST", `/users/${bobId}/ban`, { banned: false });
check("차단 해제", r.json.user.banned === false);
r = await A("GET", "/payments");
check("결제 내역", r.status === 200 && r.json.orders.length === 3 && r.json.iapRejects.some((x) => x.reason === "order_owned_by_other") && r.json.promotions.length === 1, r.json);
r = await A("POST", `/iap/${encodeURIComponent("fake:PURCHASED:ssokssok.char.thug:anon-bob")}/revoke`, {});
check("주문 지급 회수", r.json.ok === true);
r = await A("GET", `/users/${bobId}`);
check("회수 반영", !r.json.profile.unlocked.includes("thug") && r.json.orders[0].granted === 0);
r = await call("POST", "/v1/auth", { body: { code: "test:bob:3" } });
r = await call("POST", "/v1/sync", { token: r.json.token, body: { ops: [op({ t: "iap", orderId: "fake:PURCHASED:ssokssok.char.thug:anon-bob", sku: "ssokssok.char.thug" })] } });
check("회수한 주문 재지급 안 됨", r.json.results[0].reason === "revoked", r.json.results);
r = await A("GET", "/stats?days=7");
const today = r.json.days.at(-1);
check("통계", r.status === 200 && r.json.days.length === 7 && today.dau === 2 && today.newUsers === 2 && today.plays > 30 && today.orders >= 2, today);
check("캐릭터 판매 순위", r.json.characterRanking[0].total >= 1 && r.json.characterRanking.some((c) => c.id === "panda" && c.coin === 1) && r.json.characterRanking.some((c) => c.id === "wizard" && c.iap === 1), r.json.characterRanking);

// 소매치기: 코인이 없는 새 사용자(관리자 통계 검사 뒤에 만든다)
r = await call("POST", "/v1/auth", { body: { code: "test:carol:1" } });
const carol = r.json.token;
r = await call("POST", "/v1/sync", { token: carol, body: { ops: [op({ t: "pickpocket" })] } });
check("소매치기: 코인 0이면 그대로 0", r.json.results[0].ok === true && r.json.profile.coins === 0, [r.json.results[0], r.json.profile.coins]);

// ── 동시 저장 충돌 ──
const u = await DB.prepare("SELECT rev FROM users WHERE id = ?").bind(aliceId).first();
await DB.prepare("UPDATE users SET rev = rev + 1 WHERE id = ?").bind(aliceId).run();
// rev 감지 확인: 읽은 rev가 낡은 상태로 저장 문을 직접 실행
let conflict = false;
try {
  await DB.batch([DB.prepare("UPDATE users SET rev = CASE WHEN rev = ? THEN rev + 1 ELSE NULL END WHERE id = ?").bind(u.rev, aliceId)]);
} catch (e) {
  conflict = /NOT NULL constraint failed: users\.rev/i.test(String(e));
}
check("낡은 rev 저장은 충돌로 되돌림", conflict);

// ── 캐릭터 능력 판 검증: 실제 게임 규칙으로 자동 플레이한 판을 서버가 정상 판으로 받는지 ──
{
  // 건달두목: 두목 어깨빵(앞사람 5명, Perfect)으로 늘어난 인원·점수·Perfect가 정상 판으로 인정된다
  let shoves = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const b = sim.simulate("boss", seed);
    shoves += b.shoves;
    check(`건달두목 자동 플레이 판 인정(seed ${seed})`, sim.serverVerdict(b.stats) === null, { reason: sim.serverVerdict(b.stats), ...b.stats, shoves: b.shoves });
    check(`건달두목 Perfect ≤ 보통 새치기(seed ${seed})`, b.stats.perfects <= b.stats.count - b.stats.rushCount);
  }
  check("건달두목 어깨빵이 실제로 쓰였다", shoves > 10, shoves);
  // 두목 어깨빵 한 번: 틈이 없어도 쓸 수 있고, 앞사람 bossShoveCount(5)명 + Perfect 1회
  const one = sim.bossShoveOnce(7, false);
  check("두목 어깨빵: 틈이 없어도 앞사람 5명", one.ok && one.count === 5 && one.perfects === 1 && one.streak === 1, one);
  const one2 = sim.bossShoveOnce(7, true);
  check("두목 어깨빵: 틈이 있어도 앞사람 5명", one2.ok && one2.count === 5 && one2.perfects === 1, one2);
  const bossCharge = sim.chargeInfo("boss");
  check("두목 어깨빵은 7번 이동해야 준비된다", bossCharge.max === 7 && !bossCharge.readyBefore && bossCharge.readyAt, bossCharge);
  const thugCharge = sim.chargeInfo("thug");
  check("건달 어깨빵은 그대로 5번", thugCharge.max === 5 && !thugCharge.readyBefore && thugCharge.readyAt, thugCharge);
  const thugNoGap = sim.thugShoveNoGap(7);
  check("건달 어깨빵은 틈이 없으면 못 쓴다", thugNoGap === false);
  // 퍼펙트맨: Perfect 5연속마다 2초 질주로 늘어난 질주 인원을 정상 판으로 인정한다
  for (const seed of [1, 2, 3, 4, 5]) {
    const pm = sim.simulate("perfect", seed);
    check(`퍼펙트맨 자동 플레이 판 인정(seed ${seed})`, sim.serverVerdict(pm.stats) === null, { reason: sim.serverVerdict(pm.stats), ...pm.stats, rushes: pm.rushes });
    check(`퍼펙트맨 질주가 실제로 났다(seed ${seed})`, (pm.rushes.perfect ?? 0) > 0, pm.rushes);
    // 콤보 질주와 겹치는 Perfect(30연속 등)에서는 한 번만
    const pmN = pm.rushes.perfect ?? 0;
    // 콤보 달인 특전을 받은 판은 퍼펙트맨 기준이 4연속으로 줄어든다
    const pmNeed = (pm.stats.perks ?? []).includes("combo") ? 4 : 5;
    check(`퍼펙트맨 질주 횟수 ≤ Perfect/기준(seed ${seed})`, pmN <= Math.floor(pm.stats.perfects / pmNeed), { pmN, perfects: pm.stats.perfects, pmNeed });
  }
  // 특전 사: 줄마다 특전을 두 번 고른다. 서버는 특전 개수 상한을 줄 수의 2배로 본다(가진 경우만)
  const cf = sim.perkFill("commando");
  check("특전 사: 첫 줄에서 카드가 두 번 뜬다(1/2, 2/2)", cf.offers[0] === 2 && cf.heads[0] === "1/2" && cf.heads[1] === "2/2" && cf.filled[0] === 2, cf);
  check("특전 사: 1스테이지 특전 20단계가 10번째 줄(800명)에서 다 찬다", cf.filled[8] === 18 && cf.filled[9] === 20 && cf.filled[11] === 20 && cf.offers[10] === 0, cf);
  const bf = sim.perkFill("basic");
  check("기본 캐릭터는 줄마다 카드 한 번(12줄에 12개)", bf.offers.every((x) => x === 1) && bf.filled[11] === 12, bf);
  for (const seed of [1, 2, 3]) {
    const cm = sim.simulate("commando", seed, 600);
    check(`특전 사 자동 플레이 판 인정(seed ${seed})`, sim.serverVerdict(cm.stats) === null, { reason: sim.serverVerdict(cm.stats), ...cm.stats });
  }
  const twoPerLine = { mode: "normal", score: 900, count: 400, rushCount: 0, playTime: 200, linesCleared: 5, perfects: 0, rainbowRushes: 0, perks: ["calm", "calm", "eagle", "eagle", "stamina", "stamina", "lucky", "lucky", "golden", "golden"], startStage: "queue", stageCounts: [400] };
  check("특전 사: 줄 5개에 특전 10개 판 인정", sim.serverVerdict({ ...twoPerLine, character: "commando" }) === null, sim.serverVerdict({ ...twoPerLine, character: "commando" }));
  check("다른 캐릭터면 줄 5개에 특전 10개는 bad_perks", sim.serverVerdict({ ...twoPerLine, character: "basic" }) === "bad_perks");
  check("안 가진 특전 사로 보낸 판은 bad_perks", sim.serverVerdict({ ...twoPerLine, character: "commando" }, false) === "bad_perks");
  check("특전 사도 줄 5개에 특전 11개는 bad_perks", sim.serverVerdict({ ...twoPerLine, perks: [...twoPerLine.perks, "patience"], character: "commando" }) === "bad_perks");
  // 질주 상한(rushAllowance)에 퍼펙트맨 질주 몫이 들어간다: 줄 도착 없이 Perfect 40번(퍼펙트맨 질주 10번)인 판.
  // 정직한 판은 질주 인원도 줄 도착에 세어 줄마다 200명씩 상한이 늘어 잘 걸리지 않지만, 상한 자체는 능력만큼 늘어야 한다
  const synth = { mode: "normal", score: 1000, count: 990, rushCount: 900, playTime: 60, linesCleared: 0, perfects: 40, rainbowRushes: 0, perks: [] };
  check("퍼펙트맨 질주 몫만큼 상한이 늘어난다", sim.checkRun({ ...synth, character: "perfect" }) === null && sim.checkRun({ ...synth, character: "basic" }) === "rush_too_long", {
    pm: sim.checkRun({ ...synth, character: "perfect" }),
    basic: sim.checkRun({ ...synth, character: "basic" }),
  });
  check("안 가진 퍼펙트맨으로 적어 보낸 판은 상한을 늘리지 않는다", sim.serverVerdict({ ...synth, character: "perfect" }, false) === "rush_too_long");
  // 피닉스의 주인: 어떤 까닭으로 끝나도 한 번 되살아나 황금 티켓과 같은 길이(5초)로 질주하고, 1000명을 더 제치면 다시 쓴다
  for (const [reason, stage] of [["caught", "queue"], ["caught", "underworld"], ["nunchi", "queue"], ["closed", "queue"], ["ghost", "underworld"], ["slideCaught", "underworld"], ["cutter", "escape"], ["cutter", "mars"]]) {
    const px = sim.phoenixCase(reason, stage);
    check(`피닉스 부활(${stage} ${reason}): 들킨 장면 뒤 1초 되살아나고 황금 질주`, px.first.up.over === "over" && px.first.up.mid === "rise" && Math.abs(px.first.up.t - 1) < 0.05 && px.first.up.moved === 0 && px.first.phase === "rush" && px.first.kind === "phoenix" && px.first.seen[0] === reason && px.first.rushSec === sim.ticketRushSec && px.first.charge === 0 && px.first.caughtEvents === (reason === "ghost" || reason === "slideCaught" ? 0 : 1), px);
    check(`피닉스 부활(${stage} ${reason}): 충전 전에는 그대로 끝난다`, px.second.phase === "over" && !px.second.canRise && px.second.reason === reason && px.second.revives === 1, px);
    if (reason !== "closed") check(`피닉스 부활(${stage} ${reason}): 1000명을 더 제치면 다시 부활`, px.charged.before < 1 && px.charged.after === 1 && px.charged.ready === 1 && px.third.phase === "rush" && px.third.revives === 2, px);
  }
  // 광고 이어하기: 3·2·1을 세는 동안 틈·눈치 바·시간이 멈추고, 시작하면 바로(0.4초 안) 틈이 열린다
  for (const [reason, stage] of [["caught", "queue"], ["nunchi", "queue"], ["closed", "queue"], ["caught", "underworld"], ["cutter", "escape"], ["cutter", "mars"]]) {
    const rv = sim.reviveCase(reason, stage);
    check(`광고 이어하기(${stage} ${reason}): 카운트다운 동안 멈추고 끝나면 틈이 열린다`, rv.over === "over" && rv.ok && rv.wait.phase === "ready" && rv.wait.gaps === 0 && rv.wait.nunchi === 0 && rv.wait.played === 0 && rv.wait.moved === 0 && rv.gapAt > 0 && rv.gapAt <= 0.45 && rv.nunchiEarly === 0 && !rv.again, rv);
  }
  const noPx = sim.phoenixCase("caught", "queue", "basic");
  check("기본 캐릭터는 부활하지 않는다", noPx.first.phase === "over" && noPx.first.seen.length === 0, noPx);
  let pxRushes = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const px = sim.simulate("phoenix", seed, 400);
    pxRushes += px.rushes.phoenix ?? 0;
    check(`피닉스의 주인 자동 플레이 판 인정(seed ${seed})`, sim.serverVerdict(px.stats) === null, { reason: sim.serverVerdict(px.stats), ...px.stats, rushes: px.rushes });
  }
  check("피닉스 질주가 실제로 났다", pxRushes > 0, pxRushes);
  const pxSynth = { mode: "normal", score: 400, count: 380, rushCount: 350, playTime: 60, linesCleared: 0, perfects: 0, rainbowRushes: 0, perks: [] };
  check("피닉스 부활 질주 몫만큼 상한이 늘어난다", sim.checkRun({ ...pxSynth, character: "phoenix" }) === null && sim.checkRun({ ...pxSynth, character: "basic" }) === "rush_too_long");
  check("안 가진 피닉스의 주인으로 적어 보낸 판은 상한을 늘리지 않는다", sim.serverVerdict({ ...pxSynth, character: "phoenix" }, false) === "rush_too_long");
  check("피닉스의 주인: 20,000코인으로 산다", sim.buyCharacter("phoenix", 20000).ok && sim.buyCharacter("phoenix", 20000).coins === 0 && !sim.buyCharacter("phoenix", 19999).ok);
  // 안 가진 캐릭터를 적어 보내면 그 능력은 인정하지 않는다
  const pm1 = sim.simulate("perfect", 1);
  check("안 가진 퍼펙트맨 판은 능력 없이 본다", sim.serverVerdict(pm1.stats, false) === sim.checkRun({ ...pm1.stats, character: undefined }), {
    owned: sim.serverVerdict(pm1.stats, false),
  });
  // 서툰 퍼펙트맨(Perfect 드묾)도 정상 판
  const slow = sim.simulate("perfect", 9, 240, 0.8);
  check("서툰 퍼펙트맨 판 인정", sim.serverVerdict(slow.stats) === null, { reason: sim.serverVerdict(slow.stats), ...slow.stats });
  // 콤보 질주와 겹치면 한 번만, 2초
  const after = sim.streakAfterRush();
  check("질주가 끝나면 Perfect 연속이 0으로", after.during.phase === "rush" && after.during.streak === 5 && after.ended && after.streak === 0 && after.mult === 1, after);
  const ov = sim.perfectOverlap();
  check("30연속에서 질주는 한 번, 퍼펙트맨 2초", ov.at30.count === 1 && ov.at30.kind === "perfect" && ov.at30.duration === 2, ov);
  check("6연속은 콤보 질주 1.5초, 5연속은 퍼펙트맨 2초, 4연속은 없음", ov.at6.kind === "combo" && ov.at6.duration === 1.5 && ov.at5.kind === "perfect" && ov.at5.duration === 2 && ov.at4.count === 0, ov);
  const tp = sim.thugShovePerfect(3);
  check("건달 어깨빵: 막 생긴 틈이면 Perfect, 남은 틈은 모두 사라짐", tp.fresh.ok && tp.fresh.ahead >= 2 && tp.fresh.perfects === 1 && tp.fresh.streak === 1 && tp.fresh.gapsLeft === 0, tp.fresh);
  check("건달 어깨빵: 늦게 쓰면 Perfect 아님", tp.late.ok && tp.late.perfects === 0, tp.late);
  const pc = sim.perfectManWithComboPerk();
  check("콤보 달인 특전이면 퍼펙트맨 질주는 4연속", pc.at4.need === 4 && pc.at4.kind === "perfect" && pc.at3.kind === null && pc.at5.kind === "combo", pc);
  const nd = sim.perfectRushNeeds();
  check("Perfect 질주 기준: 기본 6(특전 5), 퍼펙트맨 5(특전 4), 최소 4", nd.basic.combo === 6 && nd.basicPerk.combo === 5 && nd.pm.perfect === 5 && nd.pmPerk.perfect === 4 && nd.over.perfect === 4 && nd.over.combo >= 4, nd);
  const t = sim.simulate("thug", 1);
  check("건달 자동 플레이 판 인정", sim.serverVerdict(t.stats) === null, { reason: sim.serverVerdict(t.stats), ...t.stats });
}

// ── 스테이지(저승) ──
{
  const base = { mode: "normal", rushCount: 0, perfects: 0, rainbowRushes: 0, perks: [] };
  const old = sim.applyRun({ ...base, score: 300, count: 150, playTime: 120, linesCleared: 1 });
  check("① 새 필드 없는 예전 판도 통과", old.ok && JSON.stringify(old.unlockedStages) === JSON.stringify(["queue"]), old);
  const two = { ...base, score: 3000, count: 1253, playTime: 900, linesCleared: 14, startStage: "queue", stageCounts: [1003, 250] };
  const r2 = sim.applyRun(two);
  check("② 1003→250 판 통과, 저승 해금, 저승 최고 250", r2.ok && r2.unlockedStages.includes("underworld") && r2.stageBest.underworld === 250 && r2.stageBest.queue === 1003, r2);
  const r3 = sim.applyRun({ ...two, count: 1000, stageCounts: [900, 100] });
  check("③ 클리어 없이 넘어간 판은 stage_not_cleared", r3.reason === "stage_not_cleared", r3);
  const r4 = sim.applyRun({ ...two, stageCounts: [1003, 200] });
  check("④ 합이 안 맞으면 bad_stage_counts", r4.reason === "bad_stage_counts", r4);
  const r5 = sim.applyRun({ ...base, score: 300, count: 100, playTime: 90, linesCleared: 1, startStage: "underworld", stageCounts: [100] });
  check("⑤ 잠긴 저승에서 시작한 판은 stage_locked, 코인 0", r5.reason === "stage_locked" && r5.coins === 0, r5);
  const r5b = sim.applyRun({ ...base, score: 300, count: 100, playTime: 90, linesCleared: 1, startStage: "underworld", stageCounts: [100] }, { unlockedStages: ["queue", "underworld"] });
  check("⑤ 해금했으면 저승에서 시작한 판 통과", r5b.ok && r5b.stageBest.underworld === 100, r5b);
  const r7 = sim.applyRun({ ...base, score: 300, count: 150, playTime: 120, linesCleared: 1 }, { bestCount: 1200 });
  check("⑦ 최고 인원이 커도 판 결과 없이는 저승이 열리지 않는다", r7.ok && !r7.unlockedStages.includes("underworld"), r7);
  const r8 = sim.applyRun({ ...two, perks: ["calm", "calm", "calm"] });
  check("⑧ 특전 3단계 통과", r8.ok, r8);
  const r8b = sim.applyRun({ ...two, perks: ["calm", "calm", "calm", "calm"] });
  check("⑧ 특전 4단계는 bad_perks", r8b.reason === "bad_perks", r8b);
  const r9 = sim.applyRun({ ...base, score: 6000, count: 2103, playTime: 1600, linesCleared: 28, startStage: "queue", stageCounts: [1003, 1100] });
  check("⑨ 저승도 클리어하고 계속한 판 통과(클리어 2번이 줄 수에 들어감)", r9.ok && r9.stageBest.underworld === 1100, r9);
  const r9b = sim.applyRun({ ...base, score: 6000, count: 2103, playTime: 1600, linesCleared: 30, startStage: "queue", stageCounts: [1003, 1100] });
  check("⑨ 줄 수 상한을 넘으면 lines_over_count", r9b.reason === "lines_over_count", r9b);
  const rm = sim.applyRun({ ...two, startStage: "escape", stageCounts: [1003, 250] }, { unlockedStages: ["queue", "underworld", "escape"] });
  check("지구 탈출 1003→화성 250 판 통과, 화성 해금, 화성 최고 250", rm.ok && rm.unlockedStages.includes("mars") && rm.stageBest.mars === 250 && rm.stageBest.escape === 1003, rm);
  const rm2 = sim.applyRun({ ...base, score: 300, count: 100, playTime: 90, linesCleared: 1, startStage: "mars", stageCounts: [100] }, { unlockedStages: ["queue", "underworld", "escape"] });
  check("잠긴 화성에서 시작한 판은 stage_locked", rm2.reason === "stage_locked", rm2);
  const r10 = sim.applyRun({ ...base, score: 300, count: 150, playTime: 120, linesCleared: 1, perks: ["mist"] });
  check("⑩ 1스테이지로 끝난 판에 저승 안개가 있으면 bad_stage_perks", r10.reason === "bad_stage_perks", r10);
  const rOld = [sim.applyRun({ ...two, perks: ["patience", "patience"] }), sim.applyRun({ ...base, score: 300, count: 150, playTime: 120, linesCleared: 1, perks: ["patience"] })];
  check("카드에서 뺀 느긋한 줄도 예전 번들의 판이면 인정", rOld.every((r) => r.ok), rOld);
  const rNew = sim.applyRun({ ...two, perks: ["guard", "guard", "guard"] });
  check("액막이 부적 3단계 판 인정", rNew.ok, rNew);
  check("모르쇠 2단계는 bad_perks", sim.applyRun({ ...two, perks: ["dodge", "dodge"] }).reason === "bad_perks");
  const np = sim.newPerks();
  check("느긋한 줄은 어느 스테이지 카드에도 나오지 않고 새 특전 4종은 모두 나온다", np.pools, np);
  check("모르쇠: 눈치 바가 가득 차도 한 번 비우고, 두 번째는 끝난다", np.dodge.first === "playing" && np.dodge.nunchi < 0.1 && np.dodge.second === "over" && np.dodge.none === "over", np.dodge);
  check("티켓 자석: 반대쪽으로 들어가도 무지개 티켓을 줍는다", np.magnet.with === 1 && np.magnet.without === 0, np.magnet);
  check("숨 고르기: Perfect 뒤 단계마다 0.1초 늦게 찬다", Math.abs(np.breath[1] - np.breath[0] - 0.1) < 0.03 && Math.abs(np.breath[2] - np.breath[0] - 0.2) < 0.03, np.breath);
  check("액막이 부적: 단계마다 방해꾼이 25%씩 준다", np.guard.every((v, i) => Math.abs(v / np.guard[0] - (1 - 0.25 * i)) < 0.12), np.guard);
  const r10b = sim.applyRun({ ...two, perks: ["phone"] });
  check("⑩ 저승으로 끝난 판에 폰 삼매경이 있으면 bad_stage_perks", r10b.reason === "bad_stage_perks", r10b);
  // 실제 규칙으로 1스테이지 → 저승을 끝까지 쳐 본다(슬라이드로 귀신 틈 통과)
  for (const seed of [1, 2]) {
    const run = sim.simulate("basic", seed, 1400, 0.1, 20, "queue");
    const v = sim.serverVerdict(run.stats);
    check(`자동 플레이 1스테이지→저승 판 인정(seed ${seed})`, v === null && run.stats.stageCounts.length >= 2 && run.stats.stageCounts[1] > 0, { v, ...run.stats });
  }
}

// ── 초보 목표: 한 판 최고 기록이 닿은 칸만, 순서대로 한 번씩 ──
{
  let a = await call("POST", "/v1/auth", { body: { code: "test:rookie:1" } });
  const st = a.json.token;
  const run = (count) => op({ t: "run", mode: "normal", score: count, count, rushCount: 0, playTime: 30, linesCleared: 0, perfects: 0 });
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "rookieClaim", idx: 0 })] } });
  check("초보 목표: 판이 없으면 rookie_not_reached", a.json.results[0].reason === "rookie_not_reached", a.json.results);
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [run(25)] } });
  const c0 = a.json.profile.coins;
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "rookieClaim", idx: 0 }), op({ t: "rookieClaim", idx: 0 }), op({ t: "rookieClaim", idx: 1 }), op({ t: "rookieClaim", idx: 2 })] } });
  const [r1, r2, r3, r4] = a.json.results;
  check("초보 목표: 10명·20명 칸을 순서대로 받는다(10+20코인)", r1.ok && r3.ok && a.json.profile.coins - c0 === 30 && a.json.profile.rookie === 2, { r: a.json.results, d: a.json.profile.coins - c0, k: a.json.profile.rookie });
  check("초보 목표: 이미 받은 칸은 bad_rookie_idx", r2.reason === "bad_rookie_idx", r2);
  check("초보 목표: 최고 기록 25명으로 30명 칸은 rookie_not_reached", r4.reason === "rookie_not_reached", r4);
}

// ── 재방문: 출석 불꽃·오늘의 목표·황금왕 ──
{
  const kst = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const today = kst(Date.now());
  let a = await call("POST", "/v1/auth", { body: { code: "test:streaker:1" } });
  const st = a.json.token;
  const run = (count, extra = {}) => op({ t: "run", mode: "normal", score: count, count, rushCount: 0, playTime: 60, linesCleared: 1, perfects: 0, ...extra });
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "checkin", day: today })] } });
  check("출석: 오늘 판이 없으면 no_run_today", a.json.results[0].reason === "no_run_today", a.json.results);
  // 예전 클라이언트처럼 day 없이 보낸 판도 서버 날짜로 목표에 센다
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [run(110)] } });
  check("목표: day 없는 판도 서버가 오늘로 센다", a.json.profile.goals.date === today && a.json.profile.goals.runs === 1 && a.json.profile.goals.cuts === 110, a.json.profile.goals);
  const c0 = a.json.profile.coins;
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "checkin", day: today }), op({ t: "checkin", day: today }), op({ t: "checkin", day: "2020-01-01" })] } });
  const [ci1, ci2, ci3] = a.json.results;
  check("출석: 첫 출석 100코인, 불꽃 1", ci1.ok && a.json.profile.coins - c0 === sim.streakCoins(1) && sim.streakCoins(1) === 100 && a.json.profile.streak.count === 1, { r: a.json.results, s: a.json.profile.streak });
  check("출석: 같은 날 두 번은 already_checked_in", !ci2.ok && ci2.reason === "already_checked_in", ci2);
  check("출석: 서버 날짜가 아닌 날은 bad_day", !ci3.ok && ci3.reason === "bad_day", ci3);
  // 판을 더 해서 쉬움 목표(3판 또는 300명)를 채운다
  const ids = sim.goalsFor(today);
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "goalClaim", day: today, idx: 2 })] } });
  const hardDone = a.json.results[0].ok;
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [run(110, { day: today }), run(110, { day: "2020-01-01" })] } });
  check("목표: 기기가 엉뚱한 날을 보내도 서버 오늘로 센다", a.json.profile.goals.runs === 3 && a.json.profile.goals.cuts === 330, a.json.profile.goals);
  const c1 = a.json.profile.coins;
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "goalClaim", day: today, idx: 0 }), op({ t: "goalClaim", day: today, idx: 0 }), op({ t: "goalClaim", day: today, idx: 3 }), op({ t: "goalClaim", day: today, idx: 9 })] } });
  const [g1, g2, g3, g4] = a.json.results;
  check(`목표: 쉬움(${ids[0]}) 달성 보상 90코인`, g1.ok && a.json.profile.coins - c1 === sim.goalCoins(0) && sim.goalCoins(0) === 90, { r: a.json.results, d: a.json.profile.coins - c1 });
  check("목표: 같은 목표 두 번은 already_claimed", g2.reason === "already_claimed", g2);
  check("목표: 셋 다 안 했으면 보너스는 goal_not_done", g3.reason === "goal_not_done", g3);
  check("목표: 없는 번호는 bad_goal", g4.reason === "bad_goal", g4);
  check("목표: 판 1번(110명)으로 어려움 목표를 받을 수 없다(한 판 50명 기준은 판 전 최고 기록 0으로)", ids[2] !== "best" || hardDone, { ids, hardDone });
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "goalClaim", day: "2020-01-01", idx: 1 })] } });
  check("목표: 서버 날짜가 아닌 날은 bad_day", a.json.results[0].reason === "bad_day", a.json.results);
  const led = await DB.prepare("SELECT reason, SUM(delta) AS d FROM coin_ledger WHERE user_id = ? GROUP BY reason").bind(a.json.userId).all();
  const by = Object.fromEntries(led.results.map((x) => [x.reason, x.d]));
  check("장부: 출석·목표 코인은 판 코인(run)과 따로 남는다", by.checkin === 100 && by.goalClaim >= 90 && by.run >= 330 && by.run <= 335, by);
  a = await call("POST", "/v1/sync", { token: st, body: { ops: [op({ t: "buy", kind: "character", item: "king" })] } });
  check("황금왕: 코인으로 살 수 없다", a.json.results[0].reason === "unknown_item", a.json.results);
  // 기기 데이터 이전으로 황금왕을 들여올 수 없다
  let m = await call("POST", "/v1/auth", { body: { code: "test:kingmig:1" } });
  m = await call("POST", "/v1/migrate", { token: m.json.token, body: { snapshot: { coins: 10, unlocked: ["basic", "cat", "king"], selected: "king", streak: { last: today, count: 50, strict: 50 } } } });
  check("황금왕: 기기 데이터 이전으로는 해금되지 않는다(출석 기록도 옮기지 않음)", m.json.migrated && !m.json.profile.unlocked.includes("king") && m.json.profile.unlocked.includes("cat") && m.json.profile.selected === "basic" && m.json.profile.streak.count === 0, m.json.profile);

  // 날짜를 넘기는 규칙은 applyOp로 직접(서버와 같은 함수)
  const d = (i) => kst(Date.UTC(2027, 0, 1) + i * 86400000 - 9 * 3600 * 1000 + 3600 * 1000);
  const seven = sim.checkinDays([0, 1, 2, 3, 4, 5, 6, 7].map(d));
  check(
    "출석: 7일 보상 100·150·200·250·300·400·1000, 8일째는 다시 100",
    JSON.stringify(seven.log.map((x) => x.coins)) === JSON.stringify([100, 150, 200, 250, 300, 400, 1000, 100]),
    seven.log.map((x) => x.coins),
  );
  check("황금왕: 7일 연속 출석한 날 해금(6일째까지는 아님)", !seven.log[5].king && seven.log[6].king, seven.log.map((x) => x.king));
  const frz = sim.checkinDays([0, 1, 3, 4, 5, 6, 7, 8].map(d));
  check("쉬어 가기권: 하루 빠져도 불꽃은 이어진다", frz.log[2].count === 3 && frz.log[2].freezeAt === d(3), frz.log[2]);
  check("황금왕: 쉬어 가기권으로 이은 날은 연속으로 치지 않는다(빠진 다음 날부터 다시 7일)", !frz.log[6].king && frz.log[7].strict === 6 && !frz.log[7].king, frz.log.map((x) => [x.strict, x.king]));
  const two = sim.checkinDays([0, 1, 3, 5].map(d));
  check("쉬어 가기권: 일주일에 한 번, 또 빠지면 불꽃이 1로", two.log[2].count === 3 && two.log[3].count === 1 && two.log[3].coins === 100, two.log);
  const gap = sim.checkinDays([0, 3].map(d));
  check("출석: 이틀 이상 빠지면 불꽃이 1로", gap.log[1].count === 1 && gap.log[1].strict === 1, gap.log);
  const back = sim.checkinDays([d(2), d(1)]);
  check("출석: 지난 날짜 출석은 거절(늦게 온 판 뒤)", !back.log[1].ok, back.log);

  // 황금왕 능력: 점수 20%, 황금 티켓·콤보 질주 +1초(무지개 질주는 그대로)
  const rd = sim.kingRushDurations();
  check("황금왕: 황금 티켓 질주 +1초, 콤보 질주 +1초, 무지개는 그대로", rd.king[0] === rd.basic[0] + 1 && rd.king[1] === rd.basic[1] + 1 && rd.king[2] === rd.basic[2], rd);
  for (const seed of [1, 2, 3]) {
    const k = sim.simulate("king", seed);
    const b = sim.simulate("basic", seed);
    check(`황금왕 자동 플레이 판 인정(seed ${seed})`, sim.serverVerdict(k.stats) === null, { reason: sim.serverVerdict(k.stats), ...k.stats });
    check(`황금왕 점수가 같은 인원 기준 더 높다(seed ${seed})`, k.stats.score / Math.max(1, k.stats.count) > b.stats.score / Math.max(1, b.stats.count), { k: [k.stats.score, k.stats.count], b: [b.stats.score, b.stats.count] });
  }
}

// ── 원격 설정(난이도) ──
{
  let q = await call("GET", "/v1/tuning");
  check("원격 설정: 처음엔 버전 0, 덮어쓰기 없음(로그인 없이)", q.status === 200 && q.json.v === 0 && JSON.stringify(q.json.o) === "{}", q.json);
  q = await A("POST", "/tuning", { overrides: { nope: 1 } });
  check("원격 설정: 없는 항목 거절", q.status === 400 && q.json.errors.length > 0, q.json);
  q = await A("POST", "/tuning", { overrides: { coinPerCut: "x" } });
  check("원격 설정: 종류가 다른 값 거절", q.status === 400, q.json);
  q = await A("POST", "/tuning", { overrides: { nunchiSec: [1, 2] } });
  check("원격 설정: 표 길이가 안 맞으면 거절", q.status === 400 && q.json.errors.some((e) => e.includes("nunchiSec")), q.json);
  q = await A("POST", "/tuning", { overrides: { $comment: "x" } });
  check("원격 설정: 설명 항목 거절", q.status === 400, q.json);
  q = await A("POST", "/tuning", { overrides: { coinPerCut: 3, stages: { queue: { pickpocket: false } } }, note: "시험" });
  check("원격 설정: 저장하면 버전 1", q.status === 200 && q.json.version === 1, q.json);
  q = await call("GET", "/v1/tuning");
  check("원격 설정: 바로 새 버전을 내려준다", q.json.v === 1 && q.json.o.coinPerCut === 3, q.json);
  q = await A("GET", "/tuning");
  check("원격 설정: 백오피스 상태(기본값·현재·이력)", q.status === 200 && q.json.base.coinPerCut === 1 && q.json.current.version === 1 && q.json.history.length === 1, q.json.current);

  // 판 검증·코인은 그 판의 버전(tv) 값으로
  let a = await call("POST", "/v1/auth", { body: { code: "test:tuner:1" } });
  const tuner = a.json.token;
  const runOp = (tv) => op({ t: "run", mode: "normal", score: 20, count: 10, rushCount: 0, playTime: 20, linesCleared: 0, perfects: 0, ...(tv === undefined ? {} : { tv }) });
  a = await call("POST", "/v1/sync", { token: tuner, body: { ops: [runOp(undefined)] } });
  const c0 = a.json.profile.coins;
  a = await call("POST", "/v1/sync", { token: tuner, body: { ops: [runOp(1)] } });
  const c1 = a.json.profile.coins;
  a = await call("POST", "/v1/sync", { token: tuner, body: { ops: [runOp(999)] } });
  const c2 = a.json.profile.coins;
  check("원격 설정: 버전 없는 판(예전 클라이언트)은 기본값, 버전 1 판은 1명당 3코인, 모르는 버전은 기본값", c1 - c0 === 30 && c2 - c1 === 10, { c0, c1, c2 });

  q = await A("POST", "/tuning/revert", { version: 0 });
  check("원격 설정: 기본값으로 되돌리면 새 버전 2", q.status === 200 && q.json.version === 2, q.json);
  q = await call("GET", "/v1/tuning");
  check("원격 설정: 되돌린 뒤 덮어쓰기 없음", q.json.v === 2 && JSON.stringify(q.json.o) === "{}", q.json);
  q = await A("POST", "/tuning/revert", { version: 1 });
  check("원격 설정: 예전 버전으로 되돌리기", q.status === 200 && q.json.version === 3, q.json);
  q = await call("GET", "/v1/tuning");
  check("원격 설정: 되돌린 값", q.json.v === 3 && q.json.o.coinPerCut === 3, q.json);
  // 새 항목(retention·goldKing)은 예전 번들(k 없음)에 내려주지 않는다: 예전 번들은 모르는 항목이 있으면 덮어쓰기 전체를 버린다
  q = await A("POST", "/tuning", { overrides: { coinPerCut: 2, retention: { goalCoins: [1, 2, 3] }, goldKing: { scoreBonus: 0.5 } } });
  check("원격 설정: 출석·목표·황금왕 값 저장", q.status === 200, q.json);
  q = await call("GET", "/v1/tuning");
  check("원격 설정: 예전 번들에는 새 항목을 빼고 내려준다", q.json.o.coinPerCut === 2 && !("retention" in q.json.o) && !("goldKing" in q.json.o), q.json);
  q = await call("GET", "/v1/tuning?k=2");
  check("원격 설정: 새 번들(k=2)에는 새 항목까지", q.json.o.retention?.goalCoins?.[2] === 3 && q.json.o.goldKing?.scoreBonus === 0.5, q.json);
  q = await A("POST", "/tuning/revert", { version: 0 });
  q = await A("POST", "/tuning", { overrides: {} }, null);
  check("원격 설정: Access 없으면 저장 못 함", q.status === 401);
}

// ── 구글 플레이 버전 ──
{
  r = await call("POST", "/v1/auth/play", { body: { code: "play:pat:1" } });
  check("플레이: 설정 없으면 503", r.status === 503 && r.json.error === "not_configured", r);
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  Object.assign(env, {
    GOOGLE_OAUTH_CLIENT_ID: "test-client.apps.googleusercontent.com",
    GOOGLE_OAUTH_CLIENT_SECRET: "test-secret",
    GOOGLE_SERVICE_ACCOUNT_KEY: JSON.stringify({ client_email: "svc@test.iam.gserviceaccount.com", private_key: privateKey }),
    PLAY_PACKAGE_NAME: "com.wevery.ssokssokcut",
    GOOGLE_API: { fetch: async (input, init) => fakeGoogle.fetch(new Request(input, init)) },
  });
  r = await call("POST", "/v1/auth/play", { body: { code: "nope" } });
  check("플레이: 잘못된 코드 401", r.status === 401 && r.json.error === "invalid_code", r);
  r = await call("POST", "/v1/auth/play", { body: {} });
  check("플레이: 코드 없음 400", r.status === 400);
  r = await call("POST", "/v1/auth/play", { body: { code: "play:pat:1" } });
  check("플레이: 로그인", r.status === 200 && /^[0-9a-f]{64}$/.test(r.json.token) && r.json.needsMigration === true, r.json);
  const pat = r.json.token;
  const patId = r.json.userId;
  r = await call("POST", "/v1/auth/play", { body: { code: "play:pat:1" } });
  check("플레이: 같은 코드 재사용 거부", r.status === 401, r);
  r = await call("POST", "/v1/auth/play", { body: { code: "play:pat:2" } });
  check("플레이: 다시 로그인하면 같은 사용자", r.status === 200 && r.json.userId === patId, r.json);
  const row = await DB.prepare("SELECT anon_key FROM users WHERE id = ?").bind(patId).first();
  check("플레이: 사용자 키는 gpgs: 접두어", row?.anon_key === "gpgs:gpat", row);
  await call("POST", "/v1/migrate", { token: pat, body: { snapshot: { coins: 0 } } });

  const tag = await google.playAccountTag(patId);
  const buy = async (token, sku, orderId) => op({ t: "iap", orderId: orderId ?? (await google.playOrderKey(token)), sku, token });
  const okTok = `ptok.ok.${tag}.a1`;
  r = await call("POST", "/v1/sync", {
    token: pat,
    body: {
      ops: [
        await buy(okTok, "ssokssok.char.wizard"),
        await buy("ptok.ok.none.a2", "ssokssok.theme.toilet"),
        await buy("ptok.ok.someoneelse.a3", "ssokssok.char.cat"),
        await buy("ptok.cancel.none.a4", "ssokssok.char.panda"),
        await buy("ptok.pending.none.a5", "ssokssok.remove_ads"),
        await buy("ptok.upstream.none.a6", "ssokssok.remove_ads"),
        await buy("ptok.missing.none.a7", "ssokssok.char.muscle"),
        await buy("ptok.ok.none.a8", "ssokssok.char.thug", "gp.0000000000000000000000000000000000000000"),
        await buy("ptok.ok.none.a9", "not.a.sku"),
      ],
    },
  });
  const res = r.json?.results ?? [];
  check("플레이: 구매 지급(구매자 표시 일치)", res[0]?.ok === true && r.json.profile.unlocked.includes("wizard"), res[0]);
  check("플레이: 구매자 표시 없는 구매도 지급", res[1]?.ok === true && r.json.profile.unlockedThemes.includes("toilet"), res[1]);
  check("플레이: 다른 구매자 표시 거절", res[2]?.ok === false && res[2].reason === "purchaser_mismatch" && !r.json.profile.unlocked.includes("cat"), res[2]);
  check("플레이: 취소된 구매 거절", res[3]?.ok === false && res[3].reason === "state_1", res[3]);
  check("플레이: 결제 대기는 다시 보내기", res[4]?.retry === true && !r.json.profile.adFree, res[4]);
  check("플레이: 상류 오류는 다시 보내기", res[5]?.retry === true, res[5]);
  check("플레이: 없는 토큰 거절", res[6]?.ok === false && res[6].reason === "play_NOT_FOUND", res[6]);
  check("플레이: 주문 키가 토큰 해시와 다르면 거절", res[7]?.ok === false && res[7].reason === "order_key_mismatch", res[7]);
  check("플레이: 모르는 상품 거절", res[8]?.ok === false && res[8].reason === "unknown_sku", res[8]);

  // 같은 구매를 다른 사용자가 가져가지 못한다
  r = await call("POST", "/v1/auth/play", { body: { code: "play:quinn:1" } });
  const quinn = r.json.token;
  await call("POST", "/v1/migrate", { token: quinn, body: { snapshot: { coins: 0 } } });
  r = await call("POST", "/v1/sync", { token: quinn, body: { ops: [await buy("ptok.ok.none.a2", "ssokssok.theme.toilet")] } });
  check("플레이: 남의 구매 토큰 거절", r.json.results[0].ok === false && r.json.results[0].reason === "order_owned_by_other", r.json.results);
  // 토스 사용자는 플레이 확인 경로를 타지 않는다
  r = await call("POST", "/v1/auth", { body: { code: "test:tossuser:1" } });
  const tossTok = r.json.token;
  await call("POST", "/v1/migrate", { token: tossTok, body: { snapshot: { coins: 0 } } });
  r = await call("POST", "/v1/sync", { token: tossTok, body: { ops: [await buy("ptok.ok.none.b1", "ssokssok.char.cat")] } });
  check("플레이: 토스 사용자는 구매 토큰으로 지급받지 못함", r.json.results[0].ok === false, r.json.results);
  // CORS: 앱 안 origin
  env.ALLOWED_ORIGINS += ",https://localhost";
  r = await call("OPTIONS", "/v1/auth/play", { origin: "https://localhost" });
  check("플레이: 앱 origin(https://localhost) 사전 요청 허용", r.status === 204 && r.headers.get("access-control-allow-origin") === "https://localhost", r.status);
}

// ── 1스테이지 되돌리기(튜토리얼이 켜진 판) ──
{
  const w = sim.rookieCase("wrong", true), w0 = sim.rookieCase("wrong", false);
  check("되돌리기: 계속 틀려도 끝나지 않고 도움 횟수도 그대로", w.phase !== "over" && w.oops > 2 && w.left === 2, w);
  check("되돌리기: 꺼진 판은 도움 2번 뒤 끝난다", w0.reason === "caught" && w0.left === 0, w0);
  check("초보 도움: 멈춘 동안 연달아 눌러도 횟수가 더 줄지 않는다", w0.time > 4, w0);
  const w99 = sim.rookieCase("wrong", true, true, 99), w100 = sim.rookieCase("wrong", true, true, 100);
  check("되돌리기: 질주를 본 뒤에도 99명까지는 되돌린다", w99.phase !== "over", w99);
  check("되돌리기: 100명부터는 들키면 바로 끝난다", w100.reason === "caught" && w100.oops === 0, w100);
  const n = sim.rookieCase("idle", true), n0 = sim.rookieCase("idle", false), n1 = sim.rookieCase("idle", true, true);
  check("눈치 바: 첫 질주 전에는 가득 차도 비우고 이어 간다", n.phase !== "over" && n.nunchi > 0, n);
  const n2 = sim.rookieCase("idle", true, false, 0, 30);
  check("눈치 바: 한 판에 한 번만 봐주고 두 번째는 끝난다", n2.reason === "nunchi" && n2.nunchi === 1, n2);
  check("눈치 바: 튜토리얼을 끈 판은 끝난다", n0.reason === "nunchi", n0);
  check("눈치 바: 첫 질주 뒤에는 100명 전이라도 끝난다", n1.reason === "nunchi", n1);
}

// ── 새치기 도감·코스프레 ──
{
  const c = sim.costumeFlow();
  check("도감: 만나기 전에는 의상을 못 산다", c.before.ok === false && c.before.reason === "guest_not_met", c.before);
  check("도감: 말이 되는 손님만 싣고 판은 인정", c.run === true && JSON.stringify(c.guests) === '{"pajama":1}', c.guests);
  check("도감: 조건에 모자라면 싣지 않고 판은 인정", JSON.stringify(c.few) === "{}" && c.fewRuns === 300, [c.few, c.fewRuns]);
  check("코스프레: 사면 값을 내고 바로 입는다", c.buy === true && c.worn === "pajama" && c.spent === 10000, c);
  check("코스프레: 두 번 사기 거부", c.again.reason === "owned", c.again);
  check("코스프레: 벗고 다시 입기", c.off === true && c.bare === "" && c.on === true, c);
  check("코스프레: 안 산 의상은 못 입는다", c.steal.reason === "not_owned", c.steal);
  check("코스프레: 코인 부족", c.poor.reason === "not_enough_coins", c.poor);
  check("코스프레: 깨진 값 정리", JSON.stringify(c.dirty) === '{"costumes":["santa"],"costume":"","guests":{"santa":1}}', c.dirty);
  const gs = [1, 2, 3, 4, 5, 6].map((s) => sim.guestSim(s, false)).filter((x) => x.count >= 360);
  check("손님: 300명을 넘긴 뒤 잠옷 손님을 만난다", gs.length > 0 && gs.every((x) => x.found.some((f) => f.guest === "pajama" && f.first && f.count > 300)), gs.map((x) => [x.count, x.spawns, x.found]));
  check("손님: 한 판에 손님마다 한 번", gs.every((x) => new Set(x.guests).size === x.guests.length && x.found.length === x.guests.length));
  const a = sim.guestSim(3, false), b = sim.guestSim(3, true);
  check("손님: 줄 배치 난수를 바꾸지 않는다", a.count === b.count && a.looks === b.looks, [a.count, b.count]);
  check("손님: 이미 만난 손님은 새 손님이 아니다", [1, 2, 3, 4, 5, 6, 7, 8].map((s) => sim.guestSim(s, true)).every((x) => x.found.every((f) => !f.first)));

  r = await call("POST", "/v1/auth", { body: { code: "test:costume:1" } });
  const cos = r.json.token;
  await call("POST", "/v1/migrate", { token: cos, body: { snapshot: { coins: 12000 } } });
  r = await call("POST", "/v1/sync", { token: cos, body: { ops: [op({ t: "buy", kind: "costume", item: "pajama" }), op({ t: "run", mode: "normal", score: 330, count: 330, rushCount: 0, playTime: 330, linesCleared: 4, perfects: 0, guests: ["pajama", "alien"] }), op({ t: "buy", kind: "costume", item: "pajama" })] } });
  check("서버: 손님을 만난 뒤에만 의상 구매", r.json.results[0].reason === "guest_not_met" && r.json.results[2].ok === true && r.json.profile.costume === "pajama" && r.json.profile.coins === 2330 && !r.json.profile.guests.alien, r.json);
}

await proxy.dispose();
rmSync(persist, { recursive: true, force: true });
console.log(`\n통과 ${passes}개, 실패 ${failures}개`);
process.exit(failures ? 1 : 0);
