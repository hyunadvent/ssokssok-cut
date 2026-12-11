import { loadJSON, saveJSON } from "../platform/sdk";
import { THEMES } from "../game/themes";

/** 기기 저장소(Storage)에 두는 진행 데이터: 재화, 해금, 최고 기록, 아이템, 결제 지급 기록 */
export interface Profile {
  coins: number;
  bestScore: number;
  bestCount: number;
  unlocked: string[];
  selected: string;
  runs: number;
  /** 해금한 테마 줄 id */
  unlockedThemes: string[];
  /** 일반 모드에서 처음 설 줄 */
  selectedTheme: string;
  /** '전화 받는 척' 보유 수 */
  phoneItems: number;
  /** 광고 제거 구매 여부(전면 광고만 끈다. 이어하기 같은 선택형 리워드 광고는 남긴다) */
  adFree: boolean;
  /** 인앱 결제 지급을 끝낸 주문 ID(중복 지급 방지) */
  grantedOrders: string[];
  /** 오늘의 줄 기록 */
  daily: { date: string; best: number; bestCount: number; plays: number };
  /** 오늘의 줄 첫 플레이 토스 포인트를 받았는지 */
  dailyPromoDone: boolean;
  /** 게임 방법 안내를 본 적 있는지(첫 게임 시작 전에 한 번 띄운다) */
  seenRules?: boolean;
}

export interface CharacterDef {
  id: string;
  name: string;
  price: number;
  desc: string;
  /** 고유 능력(랭킹 공정성을 위해 작게 잡는다) */
  ability: string;
}

export const CHARACTERS: CharacterDef[] = [
  { id: "basic", name: "기본", price: 0, desc: "평범한 새치기꾼", ability: "능력 없음" },
  { id: "cat", name: "고양이 옷", price: 150, desc: "살금살금 다가가요", ability: "눈치 바가 10% 느리게 차요" },
  { id: "panda", name: "판다", price: 300, desc: "귀여우면 다 용서돼요", ability: "한 판에 한 번, 들켜도 봐줘요" },
  { id: "muscle", name: "초록 근육맨", price: 500, desc: "힘으로 밀고 나가요", ability: "황금 티켓 질주가 2초 길어요" },
  { id: "thug", name: "건달", price: 700, desc: "어깨에 힘 좀 줬어요", ability: "5번 새치기하면 ‘어깨빵’! 양쪽을 같이 눌러 다음 틈까지 밀고 가요" },
  { id: "wizard", name: "마법사", price: 900, desc: "지팡이 한 번이면 다들 딴 데 봐요", ability: "5번 새치기하면 ‘파랑새 마법’! 이동한 쪽으로 새가 날아가 다들 그쪽을 봐요" },
];

/** 캐릭터 능력 → 게임 옵션 */
export function abilityOptions(id: string) {
  return {
    nunchiSlow: id === "cat" ? 1.1 : 1,
    pandaPardon: id === "panda",
    rushBonusSec: id === "muscle" ? 2 : 0,
    skill: id === "thug" ? ("shove" as const) : id === "wizard" ? ("bird" as const) : null,
  };
}

/** 전화 받는 척: 코인 가격과 최대 보유 수 */
export const PHONE_ITEM_PRICE = 60;
export const PHONE_ITEM_MAX = 3;

const KEY = "ssokssok.profile.v1";
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const DEFAULT: Profile = {
  coins: 0,
  bestScore: 0,
  bestCount: 0,
  unlocked: ["basic"],
  selected: "basic",
  runs: 0,
  unlockedThemes: THEMES.filter((t) => t.price === 0).map((t) => t.id),
  selectedTheme: THEMES[0].id,
  phoneItems: 0,
  adFree: false,
  grantedOrders: [],
  daily: { date: "", best: 0, bestCount: 0, plays: 0 },
  dailyPromoDone: false,
  seenRules: false,
};

export let profile: Profile = clone(DEFAULT);

export async function loadProfile() {
  profile = await loadJSON(KEY, clone(DEFAULT));
  if (!profile.unlocked.includes("basic")) profile.unlocked.push("basic");
  if (!profile.unlocked.includes(profile.selected)) profile.selected = "basic";
  for (const t of THEMES) if (t.price === 0 && !profile.unlockedThemes.includes(t.id)) profile.unlockedThemes.push(t.id);
  if (!profile.unlockedThemes.includes(profile.selectedTheme)) profile.selectedTheme = THEMES[0].id;
}

export function saveProfile(): Promise<void> {
  return saveJSON(KEY, profile);
}

/** 일반 모드 줄 순서: 고른 테마부터 해금한 테마만 돈다 */
export function themeOrder(): number[] {
  const owned = THEMES.map((t, i) => ({ t, i })).filter((x) => profile.unlockedThemes.includes(x.t.id));
  const start = Math.max(0, owned.findIndex((x) => x.t.id === profile.selectedTheme));
  return [...owned.slice(start), ...owned.slice(0, start)].map((x) => x.i);
}
