import { loadJSON, saveJSON } from "../platform/sdk";
import { THEMES } from "../game/themes";
import { TUNING } from "../config/tuning";
import { defaultProfile, normalizeProfile, type Profile } from "./model";

/**
 * 진행 데이터. 기기 저장소(Storage + localStorage)에 두고, 서버가 설정돼 있으면 sync.ts가 서버와 맞춘다.
 * 모델과 변경 규칙은 model.ts(서버와 같이 쓴다).
 */
export { CHARACTERS, PHONE_ITEM_MAX, PHONE_ITEM_PRICE, type CharacterDef, type Profile } from "./model";

/** 캐릭터 능력 → 게임 옵션 */
export function abilityOptions(id: string) {
  return {
    nunchiSlow: id === "cat" ? 1.1 : 1,
    pandaPardon: id === "panda",
    rushBonusRatio: id === "muscle" ? TUNING.muscleRushBonus : 0,
    skill: id === "thug" ? ("shove" as const) : id === "wizard" ? ("bird" as const) : null,
  };
}

const KEY = "ssokssok.profile.v1";

export let profile: Profile = defaultProfile();

export async function loadProfile() {
  profile = normalizeProfile(await loadJSON(KEY, defaultProfile()));
}

/** 서버가 확정한 프로필로 바꾼다(sync.ts) */
export function replaceProfile(p: Profile) {
  profile = normalizeProfile({ ...defaultProfile(), ...p });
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
