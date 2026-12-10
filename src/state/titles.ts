/** 새치기 칭호: 최고 기록(한 판 새치기 인원) 구간으로 정한다 */
export interface TitleDef {
  name: string;
  /** 이 인원 이상이면 받는다 */
  min: number;
}

export const TITLES: TitleDef[] = [
  { name: "새치기 꿈나무", min: 0 },
  { name: "얌체", min: 30 },
  { name: "뻔뻔왕", min: 100 },
  { name: "전설의 새치기꾼", min: 200 },
];

export function titleFor(bestCount: number): TitleDef {
  let t = TITLES[0];
  for (const x of TITLES) if (bestCount >= x.min) t = x;
  return t;
}

/** 다음 칭호까지 남은 인원(최고 칭호면 null) */
export function nextTitle(bestCount: number): { def: TitleDef; left: number } | null {
  const def = TITLES.find((x) => x.min > bestCount);
  return def ? { def, left: def.min - bestCount } : null;
}
