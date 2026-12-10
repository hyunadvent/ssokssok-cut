import { Rng } from "../game/rng";
import { THEMES } from "../game/themes";
import { serverNow } from "../platform/sdk";
import { profile } from "./profile";

/**
 * 오늘의 줄: 한국 날짜를 시드로 써서 그날은 모든 유저가 같은 줄 배치로 시작한다.
 * 날짜는 토스 서버 시각 기준(기기 시계 조작 방지). 해금 여부와 관계없이 전체 테마를 그날 순서로 돈다.
 */
export interface DailyInfo {
  date: string; // YYYY-MM-DD (KST)
  seed: number;
  themeOrder: number[];
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dailyFor(date: string): DailyInfo {
  const seed = hash(`ssokssok-daily-${date}`);
  const r = new Rng(seed ^ 0x9e3779b9);
  const order = THEMES.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = r.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { date, seed, themeOrder: order };
}

export async function today(): Promise<DailyInfo> {
  const kst = new Date((await serverNow()) + 9 * 3600 * 1000);
  return dailyFor(kst.toISOString().slice(0, 10));
}

/** 날짜가 바뀌었으면 오늘의 줄 기록을 새로 시작한다 */
export function rollDaily(date: string) {
  if (profile.daily.date !== date) profile.daily = { date, best: 0, bestCount: 0, plays: 0 };
}
