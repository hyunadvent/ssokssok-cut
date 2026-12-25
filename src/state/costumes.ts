/**
 * 코스프레(의상)와 새치기 도감. 능력은 없고 겉모습·효과·주변 반응만 바뀐다.
 * 줄에 가끔 특별한 손님이 서 있고, 그 사람을 제치면 도감에 실린다. 도감에 실린 옷만 코인으로 살 수 있다.
 * 옷은 고른 캐릭터 위에 입는다(캐릭터·능력은 그대로, 한 번 입으면 어느 캐릭터로 바꿔도 입고 있다).
 * 클라이언트와 서버가 같이 쓰는 파일이라 DOM·SDK·난이도 설정을 가져오지 않는다.
 */
export type CostumeId = "pajama" | "santa" | "alien";

export interface CostumeDef {
  id: CostumeId;
  /** 옷 이름(옷장) */
  name: string;
  /** 도감에 실리는 손님 이름 */
  guest: string;
  price: number;
  /** 만나기 전에 보여 주는 힌트 */
  hint: string;
  /** 만난 뒤 도감 한 줄 소개 */
  about: string;
  /** 입었을 때 달라지는 점 한 줄(능력은 없다) */
  effect: string;
  /** 들켰을 때 판정자의 말(줄 테마 대사 대신) */
  caught: string[];
  /** 눈치 바가 가득 찼을 때 */
  nunchi: string[];
  /** 애교로 넘어갈 때 새치기당한 사람의 말 */
  pardon: string[];
  /** 지나친 사람이 가끔 하는 말 */
  chatter: string[];
}

export const COSTUMES: CostumeDef[] = [
  {
    id: "pajama",
    name: "잠옷",
    guest: "잠옷 입은 사람",
    price: 10000,
    hint: "한 판에 300명을 넘게 제치면 이불에서 막 나온 사람이 줄 앞쪽에 서 있대요",
    about: "눈만 뜨고 나와서 줄부터 섰대요",
    effect: "지나간 자리에 졸음과 깃털이 날려요",
    caught: ["잠꼬대로 새치기를 해요?", "이불 밖은 줄 서는 곳이에요!", "잠이 덜 깼어요? 줄은 뒤예요"],
    nunchi: ["저기요, 여기서 자면 안 돼요", "아직 꿈속인 줄 아나 봐요"],
    pardon: ["졸려 보이니까… 이번만이에요", "얼른 들어가서 자요. 봐줄게요"],
    chatter: ["하암… 나도 졸려요", "잠옷 바람으로 왔어요?", "수면 모자까지 쓰고 왔네요", "그 옷 편해 보여요", "방금 일어났어요?"],
  },
  {
    id: "santa",
    name: "산타",
    guest: "산타",
    price: 15000,
    hint: "한 판에 Perfect를 100번 하고 아이돌 굿즈 줄에 가면 빨간 옷 손님이 있대요",
    about: "선물로 줄 굿즈를 사러 왔대요",
    effect: "눈이 날리고 선물 상자가 튀어나와요",
    caught: ["산타도 줄은 서야죠!", "올해 착한 일 목록에서 뺄 거예요!", "굴뚝은 저쪽이에요. 줄은 뒤고요!"],
    nunchi: ["산타가 왜 새치기해요?", "루돌프는 어디 두고 혼자 와요?"],
    pardon: ["산타니까 봐줄게요. 선물 잊지 마요!", "올해는 착했으니까, 한 번만이에요"],
    chatter: ["선물은요?", "어, 산타다!", "루돌프는 어디 있어요?", "저 올해 착했어요!", "메리 크리스마스!"],
  },
  {
    id: "alien",
    name: "외계인",
    guest: "외계인",
    price: 20000,
    hint: "한 판에 무지개 질주를 두 번 하면 하늘에서 누군가 줄 앞으로 내려온대요",
    about: "지구의 줄 서기를 연구하러 왔대요",
    effect: "초록빛 광선이 비치고 별이 반짝여요",
    caught: ["지구에서는 줄을 서요!", "외계인도 새치기는 안 돼요!", "우주에는 줄이 없어요?"],
    nunchi: ["저기, 지구 분 아니시죠?", "우주선 돌려보내기 전에 뒤로 가요"],
    pardon: ["지구가 처음이라 모를 수 있죠", "우주 평화를 위해 봐줄게요"],
    chatter: ["방금 외계인 아니에요?", "사진 찍어도 돼요?", "지구에 온 걸 환영해요", "우주선 어디 세웠어요?", "삐리빅…?"],
  },
];

export const COSTUME_IDS = COSTUMES.map((c) => c.id);

export function costumeDef(id: string | null | undefined): CostumeDef | null {
  return COSTUMES.find((c) => c.id === id) ?? null;
}

/** 손님이 나오는 조건(모두 1스테이지에서 시작한 한 판 안에서 센다). 조건이 맞은 순간 줄 앞쪽 한 사람이 그 손님이 된다 */
export const GUEST_RULES = {
  /** 잠옷: 이만큼 제친 뒤 */
  pajamaFrom: 300,
  /** 산타: 아이돌 굿즈 줄(누구나 지나는 두 번째 줄)에서, 이 판의 Perfect 합계가 이만큼일 때. 연속은 6번마다 질주로 0이 되므로 합계로 센다 */
  santaTheme: "idol",
  santaPerfects: 100,
  /** 외계인: 이 판의 무지개 질주가 이 횟수째 끝난 뒤 */
  alienRainbows: 2,
  /** 내 앞 몇 번째 사람부터 손님으로 바꿀지(안개 너머라 바뀌는 모습이 보이지 않는다) */
  ahead: 13,
  /** 이미 만난 손님이 다시 나올 확률 */
  againChance: 0.35,
};

/** 판 결과로 만날 수 있는 손님인지(서버 확인용: 말이 안 되는 손님은 도감에 싣지 않는다) */
export function guestPlausible(id: CostumeId, r: { count: number; perfects: number; rainbowRushes?: number; startStage?: string }): boolean {
  if ((r.startStage ?? "queue") !== "queue") return false;
  if (id === "santa") return r.perfects >= GUEST_RULES.santaPerfects;
  if (id === "alien") return (r.rainbowRushes ?? 0) >= GUEST_RULES.alienRainbows;
  return r.count > GUEST_RULES.pajamaFrom;
}
