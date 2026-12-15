/** 새치기 칭호: 최고 기록(한 판 새치기 인원) 구간으로 정한다 */
export interface TitleDef {
  name: string;
  /** 이 인원 이상이면 받는다 */
  min: number;
}

/** 100명마다 한 단계씩, 모두 10단계. 단계가 오를 때마다 판 코인이 1%씩 더 붙는다(꿈나무 0%) */
export const TITLES: TitleDef[] = [
  { name: "새치기 꿈나무", min: 0 },
  { name: "얌체", min: 100 },
  { name: "눈치 9단", min: 200 },
  { name: "뻔뻔왕", min: 300 },
  { name: "틈새 사냥꾼", min: 400 },
  { name: "새치기 달인", min: 500 },
  { name: "줄서기 파괴자", min: 600 },
  { name: "새치기 명인", min: 700 },
  { name: "새치기 황제", min: 800 },
  { name: "전설의 새치기꾼", min: 900 },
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

/**
 * 저승 칭호: 저승 안에서 한 판에 제친 최고 인원(stageBest.underworld) 100명마다 한 단계. 1스테이지 칭호와 함께 붙는다.
 * 효과는 추후 결정(아직 코인 보너스에 넣지 않는다). 0~99명은 칭호 없음
 */
export const UNDERWORLD_TITLES: TitleDef[] = [
  { name: "갓 도착한 영혼", min: 100 },
  { name: "길 잃은 망자", min: 200 },
  { name: "삼도천 무임승선자", min: 300 },
  { name: "노잣돈 부자", min: 400 },
  { name: "저승사자 눈치꾼", min: 500 },
  { name: "명부 지우개", min: 600 },
  { name: "염라 앞 새치기꾼", min: 700 },
  { name: "지옥문 골칫거리", min: 800 },
  { name: "환생 급행권", min: 900 },
  { name: "윤회의 새치기왕", min: 1000 },
];

/** 저승 칭호 단계(0 = 없음, 1..10) */
export function underworldTitleLevel(best: number): number {
  let lv = 0;
  UNDERWORLD_TITLES.forEach((x, i) => {
    if (best >= x.min) lv = i + 1;
  });
  return lv;
}

export function underworldTitleFor(best: number): TitleDef | null {
  const lv = underworldTitleLevel(best);
  return lv ? UNDERWORLD_TITLES[lv - 1] : null;
}

export function nextUnderworldTitle(best: number): { def: TitleDef; left: number } | null {
  const def = UNDERWORLD_TITLES.find((x) => x.min > best);
  return def ? { def, left: def.min - best } : null;
}
