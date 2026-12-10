import { loadJSON, saveJSON } from "../platform/sdk";

/** 기기 저장소(Storage)에 두는 진행 데이터: 재화, 해금, 최고 기록 */
export interface Profile {
  coins: number;
  bestScore: number;
  bestCount: number;
  unlocked: string[];
  selected: string;
  runs: number;
}

export interface CharacterDef {
  id: string;
  name: string;
  price: number;
  desc: string;
}

/** 1차 출시: 캐릭터 4종(고유 능력은 업데이트 1에서 켠다) */
export const CHARACTERS: CharacterDef[] = [
  { id: "basic", name: "기본", price: 0, desc: "평범한 새치기꾼" },
  { id: "cat", name: "고양이 옷", price: 150, desc: "살금살금 다가가요" },
  { id: "panda", name: "판다", price: 300, desc: "귀여우면 다 용서돼요" },
  { id: "muscle", name: "초록 근육맨", price: 500, desc: "힘으로 밀고 나가요" },
];

const KEY = "ssokssok.profile.v1";

const DEFAULT: Profile = { coins: 0, bestScore: 0, bestCount: 0, unlocked: ["basic"], selected: "basic", runs: 0 };

export let profile: Profile = { ...DEFAULT };

export async function loadProfile() {
  profile = await loadJSON(KEY, { ...DEFAULT });
  if (!profile.unlocked.includes("basic")) profile.unlocked.push("basic");
  if (!profile.unlocked.includes(profile.selected)) profile.selected = "basic";
}

export function saveProfile() {
  void saveJSON(KEY, profile);
}
