import { defaultProfile, normalizeProfile, type Profile } from "../../src/state/model";
import type { Env } from "./env";

export interface UserRow {
  id: number;
  anon_key: string;
  created_at: number;
  last_seen_at: number;
  migrated_at: number | null;
  banned: number;
  ban_reason: string | null;
  memo: string | null;
  flags: number;
  profile: string;
  coins: number;
  best_score: number;
  best_count: number;
  runs: number;
  rev: number;
}

export function parseProfile(raw: string): Profile {
  try {
    return normalizeProfile({ ...defaultProfile(), ...JSON.parse(raw) });
  } catch {
    return defaultProfile();
  }
}

export async function getUser(env: Env, id: number) {
  return env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
}

/**
 * 프로필 저장 문. rev가 읽은 값과 다르면(다른 요청이 먼저 저장) NOT NULL 제약 위반으로 배치 전체가 되돌려진다.
 */
export function saveProfileStmt(env: Env, u: UserRow, p: Profile, extra: { flags?: number; migratedAt?: number } = {}) {
  return env.DB.prepare(
    `UPDATE users SET profile = ?, coins = ?, best_score = ?, best_count = ?, runs = ?,
       flags = flags + ?, migrated_at = COALESCE(migrated_at, ?),
       rev = CASE WHEN rev = ? THEN rev + 1 ELSE NULL END
     WHERE id = ?`,
  ).bind(JSON.stringify(p), p.coins, p.bestScore, p.bestCount, p.runs, extra.flags ?? 0, extra.migratedAt ?? null, u.rev, u.id);
}

export function ledgerStmt(env: Env, userId: number, delta: number, reason: string, ref: string | null, balanceAfter: number, at: number) {
  return env.DB.prepare("INSERT INTO coin_ledger (user_id, delta, reason, ref, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
    userId,
    delta,
    reason,
    ref,
    balanceAfter,
    at,
  );
}

export function isConflict(e: unknown) {
  return /NOT NULL constraint failed: users\.rev/i.test(String(e));
}

/** KST 날짜의 시작 시각(ms) */
export function kstDayStart(ms: number) {
  const k = ms + 9 * 3600 * 1000;
  return k - (k % 86400000) - 9 * 3600 * 1000;
}
