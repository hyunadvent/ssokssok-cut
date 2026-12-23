import { stageRules, type StageRules } from "../config/tuning";
import type { PerkId } from "./perks";

/**
 * 스테이지(세계) 정의. 1 줄 기다리기 → 2 저승 → 3 지구 탈출 → 4 화성. 스테이지마다 1000명(stageLength)을 넘기면 클리어하고 다음 세계로 이어 간다.
 * DOM·SDK를 가져오지 않는다(서버가 model.ts를 거쳐 import한다).
 */
export type StageId = "queue" | "underworld" | "escape" | "mars";
/** 가운데 버튼의 뜻. none이면 가운데 버튼은 스킬 전용. fling: 내 앞에 끼어든 새치기 NPC를 날린다(그 밖에는 스킬) */
export type CenterAction = "none" | "slide" | "fling";

export interface StageDef {
  id: StageId;
  order: number;
  name: string;
  subtitle: string;
  /** 이 스테이지의 테마 줄(THEMES id, 순서대로 돈다) */
  themes: string[];
  centerAction: CenterAction;
  /** 이 스테이지에서 나오는 특전(카드 뽑기 순서도 이 순서) */
  perks: PerkId[];
  /** 구현돼 선택·진입 가능한지 */
  playable: boolean;
  rules: StageRules;
}

const COMMON: PerkId[] = ["calm", "eagle", "stamina", "lucky", "golden", "combo", "dodge", "magnet", "breath", "guard"];

export const STAGES: StageDef[] = [
  {
    id: "queue",
    order: 1,
    name: "줄 기다리기",
    subtitle: "맛집부터 화장실까지",
    themes: ["openrun", "idol", "amusement", "blackfriday", "toilet"],
    centerAction: "none",
    perks: [...COMMON, "phone", "spare"],
    playable: true,
    rules: stageRules("queue"),
  },
  {
    id: "underworld",
    order: 2,
    name: "저승",
    subtitle: "빠른 환생을 위한 영혼 줄",
    themes: ["styx", "yeomra", "rebirth"],
    // 우는 귀신·가운데 슬라이딩은 일단 뺐다(규칙의 ghostChance 0, tutorialCuts 0과 함께 되살린다)
    centerAction: "none",
    perks: [...COMMON, "spare", "mist"],
    playable: true,
    rules: stageRules("underworld"),
  },
  {
    id: "escape",
    order: 3,
    name: "지구 탈출",
    subtitle: "운석을 피해 우주선 타는 줄",
    // 80명마다 한 줄: 도시 3줄 → 산 3줄 → 비밀 기지 3줄 → 발사장 4줄(약 1,000명)
    themes: ["city", "city2", "city3", "mountain", "mountain2", "mountain3", "bunker", "bunker2", "bunker3", "launch", "launch2", "launch3", "launch4"],
    // 가운데 버튼: 내 바로 앞에 끼어든 새치기 NPC를 날린다(없을 때는 스킬)
    centerAction: "fling",
    perks: [...COMMON, "phone", "spare"],
    playable: true,
    rules: stageRules("escape"),
  },
  {
    id: "mars",
    order: 4,
    name: "화성",
    subtitle: "정원이 정해진 화성 기지 입장 줄",
    // 80명마다 한 줄: 사막 3줄 → 바위 협곡 3줄 → 얼음 지대 3줄 → 화성 기지 4줄(약 1,000명)
    themes: ["marsdesert", "marsdesert2", "marsdesert3", "marsrock", "marsrock2", "marsrock3", "marsice", "marsice2", "marsice3", "marsbase", "marsbase2", "marsbase3", "marsbase4"],
    // 지구 탈출처럼 가운데 버튼으로 끼어든 새치기 NPC를 날린다
    centerAction: "fling",
    perks: [...COMMON, "phone", "spare"],
    playable: true,
    rules: stageRules("mars"),
  },
];

export const STAGE_IDS = STAGES.map((s) => s.id);

export function isStageId(id: unknown): id is StageId {
  return typeof id === "string" && (STAGE_IDS as string[]).includes(id);
}

export function stageDef(id: string | undefined | null): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

/** 다음 playable 스테이지(없으면 null) */
export function nextStage(id: StageId): StageDef | null {
  const cur = stageDef(id);
  return STAGES.find((s) => s.order === cur.order + 1 && s.playable) ?? null;
}
