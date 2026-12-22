import { TUNING } from "../config/tuning";

/** 특전 사 캐릭터 id(서버 검증도 이 값으로 특전 개수 상한을 두 배로 본다) */
export const COMMANDO_ID = "commando";
/** 피닉스의 주인 캐릭터 id(서버 검증도 이 값으로 부활 질주를 인정한다) */
export const PHOENIX_ID = "phoenix";

/**
 * 캐릭터 능력 → 게임 옵션. DOM·SDK를 가져오지 않아 서버 테스트(자동 플레이)에서도 쓴다.
 * 화면 쪽에서는 profile.ts가 다시 내보낸다
 */
export function abilityOptions(id: string) {
  return {
    nunchiSlow: id === "cat" ? 1.1 : 1,
    pandaPardon: id === "panda",
    rushBonusRatio: id === "muscle" ? TUNING.muscleRushBonus : 0,
    skill: id === "thug" || id === "boss" ? ("shove" as const) : id === "wizard" ? ("bird" as const) : null,
    bossShove: id === "boss",
    perfectRush: id === "perfect",
    // 특전 사: 줄에 도착할 때마다 특전을 두 번 고른다
    perkPicks: id === COMMANDO_ID ? 2 : 1,
    // 황금왕: 점수 비율 보너스, 황금 티켓 질주·콤보 질주 시간 추가
    scoreMult: id === "king" ? 1 + Math.max(0, TUNING.goldKing.scoreBonus) : 1,
    // 피닉스의 주인: 판이 끝날 때 되살아나 황금 질주
    phoenix: id === PHOENIX_ID,
    kingRushSec: id === "king" ? Math.max(0, TUNING.goldKing.rushBonusSec) : 0,
  };
}
