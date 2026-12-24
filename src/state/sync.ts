import { createAuthRequest, loadJSON, saveJSON } from "../platform/sdk";
import { applyOp, defaultProfile, type ApplyResult, type Op, type Profile, type QueuedOp } from "./model";
import { profile, replaceProfile, saveProfile } from "./profile";
import { tuningVersion } from "../config/tuning";

/**
 * 서버 동기화.
 * - 모든 변경은 act()로 한다: 기기 프로필에 바로 반영·저장하고(오프라인에서도 그대로 동작), 작업을 대기열에 쌓는다.
 * - 서버에 연결되면 대기열을 순서대로 보내고, 서버가 확정한 프로필에 아직 안 보낸 작업만 다시 얹는다.
 * - 첫 접속 때 서버에 데이터가 없으면 기기 프로필을 그대로 옮긴다(/v1/migrate).
 * 서버 주소(VITE_API_BASE)가 비어 있으면 동기화하지 않고 기기 저장소만 쓴다.
 */
const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? "").replace(/\/$/, "");
const KEY = "ssokssok.sync.v1";

interface SyncState {
  /** 이 기기가 마지막으로 연결된 서버 사용자 ID */
  userId: number | null;
  queue: QueuedOp[];
}

let state: SyncState = { userId: null, queue: [] };
let token: string | null = null;
/** 차단된 사용자 등: 이번 실행에서는 동기화하지 않는다 */
let disabled = false;
let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let backoff = 0;
const listeners: ((picked: boolean) => void)[] = [];

/** 서버 값으로 프로필이 바뀌었을 때(화면 갱신용). picked: 고른 캐릭터·줄이 이 기기에서 고른 것과 달라졌는지 */
export function onSynced(fn: (picked: boolean) => void) {
  listeners.push(fn);
}

/** 이 기기가 연결된 서버 사용자 ID(연결 전이면 null). 플레이 결제에 구매자 표시를 붙일 때 쓴다 */
export function serverUserId() {
  return state.userId;
}

export function syncEnabled() {
  return !!API_BASE && !disabled;
}

function persist() {
  return saveJSON(KEY, state);
}

function uid() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return `${Date.now().toString(36)}-${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * 변경 하나를 반영한다. 규칙에 맞지 않으면(코인 부족 등) 바꾸지 않는다.
 * 판 결과는 타당성에서 떨어져도 판 수가 오르므로 서버에도 보낸다.
 */
export function act(op: Op): ApplyResult & { saved: Promise<void>; id: string } {
  const r = applyOp(profile, op);
  const id = uid();
  if (r.ok || op.t === "run") {
    if (API_BASE) state.queue.push({ ...op, id, at: Date.now(), tv: tuningVersion() } as QueuedOp);
    const saved = Promise.all([saveProfile(), API_BASE ? persist() : undefined]).then(() => undefined);
    schedule(1500);
    return { ...r, saved, id };
  }
  return { ...r, saved: Promise.resolve(), id };
}

function schedule(ms: number) {
  if (!syncEnabled()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, ms);
}

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(10000),
    });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      /* 본문 없음 */
    }
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

interface ProfileResp {
  userId: number;
  profile: Profile;
  needsMigration: boolean;
}

/** 서버 확정값 + 아직 확정되지 않은 작업 */
function adopt(server: Profile) {
  const p = { ...defaultProfile(), ...server };
  for (const op of state.queue) applyOp(p, op);
  const { selected, selectedTheme } = profile;
  replaceProfile(p);
  void saveProfile();
  const picked = profile.selected !== selected || profile.selectedTheme !== selectedTheme;
  for (const fn of listeners) fn(picked);
}

/** 플랫폼 인증 정보(토스 익명 인증 코드, 플레이 게임즈 서버 인증 코드)를 서버에서 교환해 세션을 받는다. 처음이면 기기 데이터를 옮긴다 */
async function connect(): Promise<boolean> {
  const auth = await createAuthRequest();
  if (!auth) return false;
  const r = await api<ProfileResp & { token: string; error?: string }>(auth.path, { body: auth.body });
  if (r.status === 403) {
    disabled = true;
    return false;
  }
  if (r.status !== 200 || !r.data?.token) return false;
  token = r.data.token;
  const sameUser = state.userId === null || state.userId === r.data.userId;
  if (!sameUser) state.queue = []; // 다른 사용자의 기기 기록은 보내지 않는다
  if (r.data.needsMigration) {
    // 첫 접속: 기기 프로필(대기열 반영분 포함)을 서버로 옮긴다
    const absorbed = state.queue.length;
    const m = await api<ProfileResp>("/v1/migrate", { body: { snapshot: sameUser ? profile : defaultProfile() } });
    if (m.status !== 200 || !m.data) {
      token = null;
      return false;
    }
    // 옮긴 프로필에 이미 들어 있는 작업은 버리고, 요청 중에 생긴 것만 남긴다
    state.queue = state.queue.slice(absorbed);
    state.userId = m.data.userId;
    await persist();
    adopt(m.data.profile);
    return true;
  }
  if (state.userId === null) {
    // 서버에 이미 기록이 있는 사용자가 이 기기로 처음 연결: 서버 기록을 따른다
    state.queue = [];
  }
  state.userId = r.data.userId;
  await persist();
  adopt(r.data.profile);
  return true;
}

interface SyncResp extends ProfileResp {
  results: { id: string; ok: boolean; reason?: string; retry?: boolean }[];
}

async function flush(): Promise<void> {
  if (!token) {
    if (!(await connect())) throw new Error("offline");
  } else if (!state.queue.length) {
    // 보낼 것이 없으면 서버 값만 다시 읽는다(관리자 지급·다른 기기 변경 반영)
    const r = await api<ProfileResp>("/v1/profile");
    if (r.status === 401) {
      token = null;
      if (!(await connect())) throw new Error("auth");
    } else if (r.status === 403) {
      disabled = true;
      return;
    } else if (r.status === 200 && r.data) adopt(r.data.profile);
    else throw new Error(`profile ${r.status}`);
  }
  for (let round = 0; round < 20 && state.queue.length; round++) {
    const batch = state.queue.slice(0, 100);
    let r = await api<SyncResp>("/v1/sync", { body: { ops: batch } });
    if (r.status === 401) {
      token = null;
      if (!(await connect())) throw new Error("auth");
      continue;
    }
    if (r.status === 403) {
      disabled = true;
      return;
    }
    if (r.status !== 200 || !r.data) throw new Error(`sync ${r.status}`);
    const finished = new Set(r.data.results.filter((x) => !x.retry).map((x) => x.id));
    const rejected = r.data.results.filter((x) => !x.ok && !x.retry);
    if (rejected.length) console.warn("[sync] 서버가 거절한 작업", rejected);
    state.queue = state.queue.filter((q) => !finished.has(q.id));
    await persist();
    adopt(r.data.profile);
    // 결제 확인 대기처럼 다시 보내야 하는 것만 남았으면 나중에
    if (finished.size === 0) throw new Error("retry later");
  }
}

/** 지금 동기화(연결 포함). 동시에 하나만 돈다 */
export function syncNow(): Promise<void> {
  if (!syncEnabled()) return Promise.resolve();
  if (running) return running;
  running = flush()
    .then(() => {
      backoff = 0;
    })
    .catch((e) => {
      backoff = Math.min(60000, backoff ? backoff * 2 : 5000);
      console.warn("[sync]", String(e), `${backoff / 1000}초 뒤 다시`);
      schedule(backoff);
    })
    .finally(() => {
      running = null;
      if (state.queue.length && backoff === 0) schedule(1500);
    });
  return running;
}

/** 앱 시작: 대기열을 읽고 서버에 연결한다(기다리지 않아도 된다) */
export async function initSync() {
  if (!API_BASE) return;
  state = await loadJSON<SyncState>(KEY, { userId: null, queue: [] });
  if (!Array.isArray(state.queue)) state.queue = [];
  window.addEventListener("online", () => void syncNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
  await syncNow();
}
