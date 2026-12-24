/** 새치기 칭호: 최고 기록(한 판 새치기 인원) 구간으로 정한다 */
export interface TitleDef {
  name: string;
  /** 이 인원 이상이면 받는다 */
  min: number;
}

/** 400명마다 한 단계씩, 모두 10단계. 단계가 오를 때마다 판 코인이 1%씩 더 붙는다(꿈나무 0%) */
export const TITLES: TitleDef[] = [
  { name: "새치기 꿈나무", min: 0 },
  { name: "얌체", min: 400 },
  { name: "눈치 9단", min: 800 },
  { name: "뻔뻔왕", min: 1200 },
  { name: "틈새 사냥꾼", min: 1600 },
  { name: "새치기 달인", min: 2000 },
  { name: "줄서기 파괴자", min: 2400 },
  { name: "새치기 명인", min: 2800 },
  { name: "새치기 황제", min: 3200 },
  { name: "전설의 새치기꾼", min: 3600 },
];

/** 칭호 단계(0..9). 판 코인 보너스(%)와 같다 */
export function titleLevel(bestCount: number): number {
  let lv = 0;
  TITLES.forEach((x, i) => {
    if (bestCount >= x.min) lv = i;
  });
  return lv;
}

/** 칭호 효과: 판 코인에 더하는 비율(%) */
export function titleBonusPct(bestCount: number): number {
  return titleLevel(bestCount);
}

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
