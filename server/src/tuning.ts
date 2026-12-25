import { applyTuning, type TuningOverrides } from "../../src/config/tuning";
import type { Env } from "./env";

/**
 * 원격 설정(난이도·튜닝 값) 저장소. 버전은 한 번 쓰면 바뀌지 않으므로 isolate 안에 계속 둬도 된다.
 * 최신 버전 번호만 잠깐(LATEST_TTL_MS) 기억해 D1 조회를 줄인다.
 */
const LATEST_TTL_MS = 30_000;
const versions = new Map<number, TuningOverrides>([[0, {}]]);
let latest: { v: number; at: number } | null = null;

export interface TuningRow {
  version: number;
  overrides: string;
  note: string | null;
  admin_email: string;
  created_at: number;
}

function parse(raw: string): TuningOverrides {
  try {
    const o = JSON.parse(raw);
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}

/** 지금 내려주는 버전과 값 */
export async function latestTuning(env: Env, t: number): Promise<{ v: number; o: TuningOverrides }> {
  if (!latest || t - latest.at > LATEST_TTL_MS) {
    const row = await env.DB.prepare("SELECT version, overrides FROM tuning_versions ORDER BY version DESC LIMIT 1").first<{ version: number; overrides: string }>();
    const v = row?.version ?? 0;
    if (row) versions.set(v, parse(row.overrides));
    latest = { v, at: t };
  }
  return { v: latest.v, o: versions.get(latest.v) ?? {} };
}

/**
 * 예전 번들(20261217-13 등)이 모르는 항목. 예전 번들은 모르는 항목이 하나라도 있으면 덮어쓰기 전체를 버리고 기본값으로 돌아가므로,
 * 키 버전(k)을 보내지 않는 요청에는 이 항목을 빼고 내려준다. 새 항목을 tuning.json에 더할 때마다 다음 k로 올리고 여기에 적는다
 */
const KEYS_SINCE: Record<string, number> = { retention: 2, goldKing: 2, retryCountSec: 3, overSkipSec: 3, event: 3, ledger: 3, perfectNunchiSec: 4, beginner: 5, phoenix: 7, rookie: 8 };
/** perks 안에 나중에 생긴 특전. 예전 번들은 모르는 특전이 있으면 덮어쓰기 전체를 버리므로 그 항목만 뺀다 */
const PERKS_SINCE: Record<string, number> = { dodge: 6, magnet: 6, breath: 6, guard: 6 };

export function forClient(t: { v: number; o: TuningOverrides }, k: string | null): { v: number; o: TuningOverrides } {
  const kv = Number(k) || 1;
  const o: TuningOverrides = {};
  for (const [key, val] of Object.entries(t.o)) if ((KEYS_SINCE[key] ?? 1) <= kv) o[key] = val;
  if (o.perks && typeof o.perks === "object") {
    const perks = Object.entries(o.perks).filter(([id]) => (PERKS_SINCE[id] ?? 1) <= kv);
    if (perks.length) o.perks = Object.fromEntries(perks);
    else delete o.perks;
  }
  return { v: t.v, o };
}

/** 새 버전을 쓴 뒤 다음 요청이 바로 보도록 */
export function forgetLatest() {
  latest = null;
}

/** 작업들이 쓴 버전 값을 미리 읽어 둔다. 없는 버전은 0(번들 기본값)으로 본다 */
export async function loadTuningVersions(env: Env, wanted: Iterable<number>) {
  const miss = [...new Set(wanted)].filter((v) => Number.isInteger(v) && v > 0 && !versions.has(v));
  for (let i = 0; i < miss.length; i += 50) {
    const chunk = miss.slice(i, i + 50);
    const r = await env.DB.prepare(`SELECT version, overrides FROM tuning_versions WHERE version IN (${chunk.map(() => "?").join(",")})`)
      .bind(...chunk)
      .all<{ version: number; overrides: string }>();
    for (const row of r.results) versions.set(row.version, parse(row.overrides));
  }
}

/** 작업 하나를 검증하기 직전에 부른다(동기 코드 안에서 바로 applyOp까지 이어서). 모르는 버전은 기본값 */
export function useTuning(v: unknown) {
  const n = typeof v === "number" && versions.has(v) ? v : 0;
  applyTuning(n, versions.get(n));
}
