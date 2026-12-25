import { loadJSON, saveJSON } from "../platform/sdk";
import { THEMES } from "../game/themes";
import { COSTUME_IDS } from "./costumes";
import { defaultProfile, normalizeProfile, type Profile } from "./model";

/**
 * 진행 데이터. 기기 저장소(Storage + localStorage)에 두고, 서버가 설정돼 있으면 sync.ts가 서버와 맞춘다.
 * 모델과 변경 규칙은 model.ts(서버와 같이 쓴다).
 */
export { CHARACTERS, PHONE_ITEM_MAX, PHONE_ITEM_PRICE, type CharacterDef, type Profile } from "./model";

/** 캐릭터 능력 → 게임 옵션(abilities.ts) */
export { abilityOptions } from "./abilities";

const KEY = "ssokssok.profile.v1";

export let profile: Profile = defaultProfile();

/** 개발 모드 전용: 손님을 만나지 않아도 모든 의상을 입어 볼 수 있게 연다(출시 빌드에서는 빠진다) */
function devUnlockCostumes() {
  if (!import.meta.env.DEV) return;
  profile.costumes = [...COSTUME_IDS];
  for (const id of COSTUME_IDS) profile.guests[id] ??= 1;
}

export async function loadProfile() {
  profile = normalizeProfile(await loadJSON(KEY, defaultProfile()));
  devUnlockCostumes();
}

/** 서버가 확정한 프로필로 바꾼다(sync.ts) */
export function replaceProfile(p: Profile) {
  profile = normalizeProfile({ ...defaultProfile(), ...p });
  devUnlockCostumes();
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
