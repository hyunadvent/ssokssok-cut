import { applyTuning, tuningVersion, type TuningOverrides } from "../config/tuning";
import { loadJSON, saveJSON } from "../platform/sdk";

/**
 * 원격 설정(난이도·튜닝 값). 번들 검토 없이 서버(백오피스)에서 tuning.json 값을 덮어쓴다.
 * - 시작할 때 지난번에 받아 둔 값을 먼저 적용하고, 서버에서 새 값을 받아 저장해 둔다.
 * - 새 값은 판 도중에는 적용하지 않고 다음 판을 시작할 때(applyPendingTuning) 적용한다.
 * - 서버에 연결하지 못하거나 값이 잘못돼 있으면 번들 기본값(또는 받아 둔 값)으로 그대로 동작한다.
 */
const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? "").replace(/\/$/, "");
const KEY = "ssokssok.tuning.v1";
const TIMEOUT_MS = 4000;
/** 이 번들이 아는 튜닝 항목 판(서버 tuning.ts의 KEYS_SINCE). 2: retention·goldKing, 3: retryCountSec·overSkipSec·event·ledger, 4: perfectNunchiSec, 5: beginner, 6: perks의 새 특전, 7: phoenix, 8: rookie */
const TUNING_KEYS = 8;

interface Remote {
  v: number;
  o: TuningOverrides;
}

let pending: Remote | null = null;

const isRemote = (x: unknown): x is Remote =>
  typeof x === "object" && x !== null && Number.isInteger((x as Remote).v) && (x as Remote).v >= 0 && typeof (x as Remote).o === "object" && (x as Remote).o !== null;

/** 받아 둔 값 적용(시작할 때 한 번, 첫 판 전에) */
export async function loadCachedTuning() {
  const c = await loadJSON<unknown>(KEY, null);
  if (isRemote(c)) applyTuning(c.v, c.o);
}

/** 서버에서 최신 값을 받아 둔다. 받은 값은 다음 판부터 적용 */
export async function fetchRemoteTuning() {
  if (!API_BASE) return;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/v1/tuning?k=${TUNING_KEYS}`, { signal: ctl.signal });
    if (!res.ok) return;
    const data: unknown = await res.json();
    if (!isRemote(data)) return;
    await saveJSON(KEY, data);
    if (data.v !== tuningVersion()) pending = data;
  } catch {
    // 오프라인 등: 받아 둔 값으로 계속
  } finally {
    clearTimeout(timer);
  }
}

/** 새 판을 시작할 때 부른다: 받아 둔 새 값이 있으면 지금 적용 */
export function applyPendingTuning() {
  if (!pending) return;
  applyTuning(pending.v, pending.o);
  pending = null;
}
