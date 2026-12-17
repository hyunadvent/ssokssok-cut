/** 양옆 소품 장식 종류 */
export type Decor = "awning" | "poster" | "balloon" | "sale" | "sign" | "bridge" | "court" | "rebirth";

/** 테마 줄 정의. 배경·NPC 복장 색·대사가 테마마다 바뀐다. 기본 2종 외에는 코인으로 해금하는 수집 요소. */
export interface Theme {
  id: string;
  name: string;
  /** 해금 가격(코인). 0이면 기본 제공 */
  price: number;
  decor: Decor;
  /** 줄 도착 연출 문구 */
  arrivalTitle: string;
  arrivalGoods: string;
  sky: number;
  ground: number;
  sidewalk: number;
  propColors: number[];
  accent: number;
  /** NPC 상의 색 팔레트(테마 복장) */
  topColors: number[];
  protests: string[];
}

export const THEMES: Theme[] = [
  {
    id: "openrun",
    name: "오픈런 맛집",
    price: 0,
    decor: "awning",
    arrivalTitle: "드디어 입장!",
    arrivalGoods: "한정 메뉴 획득",
    sky: 0xffe3c2,
    ground: 0xd9b99b,
    sidewalk: 0xeedcc7,
    propColors: [0xe86a4f, 0xf2a541, 0x6fb3a8, 0xc85a7c],
    accent: 0xff7a45,
    topColors: [0xffffff, 0xe94f37, 0x393e41, 0xf6c445, 0x44bba4, 0x3f88c5, 0x8e7dbe, 0xf49d6e, 0x7bc950, 0xd7263d, 0xff8fb1, 0x2e4a7d, 0xc9e4ca, 0xa0522d, 0xffd6a5, 0x6c5ce7],
    protests: ["저기요, 줄 서세요!", "제가 30분 기다렸거든요?", "새치기하지 마세요!", "오픈 전부터 서 있었어요!"],
  },
  {
    id: "idol",
    name: "아이돌 굿즈",
    price: 0,
    decor: "poster",
    arrivalTitle: "드디어 입장!",
    arrivalGoods: "한정 굿즈 획득",
    sky: 0xe8dcff,
    ground: 0xb7a6d9,
    sidewalk: 0xd9ccf2,
    propColors: [0xff5fa2, 0x7a5cff, 0x4fd1ff, 0xffd84f],
    accent: 0xff5fa2,
    topColors: [0xff5fa2, 0x7a5cff, 0xffffff, 0x2b2d42, 0x4fd1ff, 0xffd84f, 0xf72585, 0x3a0ca3, 0x90e0ef, 0xb5179e, 0x06d6a0, 0xff9f1c, 0xcdb4db, 0x118ab2, 0xffafcc, 0x8338ec],
    protests: ["저기요, 줄 서세요!", "첫차 타고 왔거든요?", "굿즈 품절되면 책임져요?", "새치기 금지예요!"],
  },
  {
    id: "amusement",
    name: "놀이공원",
    price: 200,
    decor: "balloon",
    arrivalTitle: "드디어 탑승!",
    arrivalGoods: "롤러코스터 맨 앞자리",
    sky: 0xcdeeff,
    ground: 0x9fd18b,
    sidewalk: 0xe9f5d9,
    propColors: [0xff6b6b, 0xffd93d, 0x6bcBff, 0xb388eb],
    accent: 0xff6b6b,
    topColors: [0xff6b6b, 0xffd93d, 0x4d96ff, 0x6bcb77, 0xffffff, 0x2b2d42, 0xff9f1c, 0xb388eb, 0x00b4d8, 0xef476f, 0xa8dadc, 0x9c6644, 0xf4a261, 0x2a9d8f, 0xffc8dd, 0x3d405b],
    protests: ["저기요, 줄 서세요!", "두 시간째 기다렸어요!", "애들도 줄 서는데요?", "새치기하면 안 태워줘요!"],
  },
  {
    id: "blackfriday",
    name: "블랙프라이데이",
    price: 300,
    decor: "sale",
    arrivalTitle: "드디어 오픈!",
    arrivalGoods: "90% 할인 TV 획득",
    sky: 0x2b2d42,
    ground: 0x4a4e69,
    sidewalk: 0x6c6f85,
    propColors: [0x22223b, 0x9a8c98, 0xc9ada7, 0x4a4e69],
    accent: 0xe63946,
    topColors: [0x111111, 0xe63946, 0xffffff, 0xf1c40f, 0x457b9d, 0x6d6875, 0x2a9d8f, 0xe76f51, 0x8d99ae, 0xb5838d, 0x264653, 0xe9c46a, 0xa8dadc, 0x9b5de5, 0xf28482, 0x588157],
    protests: ["저기요, 줄 서세요!", "새벽 3시부터 서 있었어요!", "그 TV 제 거예요!", "새치기하지 마세요!"],
  },
  {
    id: "toilet",
    name: "급한 화장실",
    price: 400,
    decor: "sign",
    arrivalTitle: "드디어 입장…!",
    arrivalGoods: "평화를 되찾음",
    sky: 0xe0f4f1,
    ground: 0xb8d8d8,
    sidewalk: 0xf4f9f9,
    propColors: [0x7fb7be, 0xd3f3ee, 0x5c9ead, 0xa7c7e7],
    accent: 0x3f88c5,
    topColors: [0xffffff, 0x3f88c5, 0x7fb7be, 0x2b2d42, 0xf6c445, 0xe94f37, 0x44bba4, 0x8e7dbe, 0xf49d6e, 0x5c9ead, 0xff8fb1, 0xa3b18a, 0x6d597a, 0xffd6a5, 0x1d3557, 0xe07a5f],
    protests: ["저기요, 저도 급해요!", "다들 급한 거 똑같아요!", "참는 중이거든요?", "새치기는 반칙이에요!"],
  },
];

/**
 * 저승(2스테이지) 줄. 상점·해금 대상이 아니라 THEMES(1스테이지 줄 목록)와 따로 둔다.
 * topColors는 영혼 수의(壽衣)·도포 색: 흰 삼베·잿빛·옅은 옥색 위주
 */
export const UNDERWORLD_THEMES: Theme[] = [
  {
    id: "styx",
    name: "삼도천 다리",
    price: 0,
    decor: "bridge",
    arrivalTitle: "강을 건넜어요!",
    arrivalGoods: "뱃삯 노잣돈 아낌",
    sky: 0x1a1838,
    ground: 0x3a3450,
    sidewalk: 0x2a2840,
    propColors: [0xd94a3a, 0xffb85c, 0x6b5a8a, 0x2e2a48],
    accent: 0x8fe3c0,
    topColors: [0xf4f1e8, 0xe8e4d8, 0xdcd8cc, 0xc9d6d2, 0xeae6f2, 0xf0ece0, 0xd6dfe6, 0xe4e0ec, 0xfaf8f0, 0xcfd8d4],
    protests: ["산 사람 냄새… 아니, 새치기 냄새!", "삼도천은 순서대로 건너요!", "저도 백 년 기다렸어요!", "노잣돈도 안 낸 주제에!"],
  },
  {
    id: "yeomra",
    name: "염라 심판정",
    price: 0,
    decor: "court",
    arrivalTitle: "심판을 받았어요!",
    arrivalGoods: "명부에서 죄 하나 지움",
    sky: 0x2a1020,
    ground: 0x4a2a30,
    sidewalk: 0x3a2028,
    propColors: [0xc0283a, 0xe8b04a, 0x2a1a22, 0x7a2030],
    accent: 0xffc85a,
    topColors: [0xf4f1e8, 0xe6e0d2, 0xd8d0c4, 0xeee6dc, 0xf2ece4, 0xdcd4c8, 0xe8e2ea, 0xfaf6ee, 0xd0ccc4, 0xece4d8],
    protests: ["염라대왕님, 저 사람 새치기해요!", "명부에 다 적힌다고요!", "죄 하나 더 늘었네요!", "심판 앞에서 새치기라니!"],
  },
  {
    id: "rebirth",
    name: "환생 접수처",
    price: 0,
    decor: "rebirth",
    arrivalTitle: "환생 번호표 받았어요!",
    arrivalGoods: "다음 생 급행 환생",
    sky: 0x14283a,
    ground: 0x2a4050,
    sidewalk: 0x203646,
    propColors: [0x5ad0c8, 0xf6d36a, 0xb48cf0, 0xff8fa8],
    accent: 0x7af0d8,
    topColors: [0xf4f1e8, 0xe2ecea, 0xd6e4e6, 0xeef2ec, 0xe8e6f2, 0xfaf8f0, 0xd8e2dc, 0xe4ecf0, 0xdcd8e8, 0xf0f4ee],
    protests: ["번호표 뽑고 기다려요!", "다음 생도 줄 서야 해요!", "환생 순서는 지켜요!", "벌써 세 번째 기다리는 중이에요!"],
  },
];

/** 모든 줄(1·2스테이지) */
export const ALL_THEMES: Theme[] = [...THEMES, ...UNDERWORLD_THEMES];

export function themeById(id: string): Theme | undefined {
  return ALL_THEMES.find((t) => t.id === id);
}

/** 저승 줄인지(배경·인물을 저승 모양으로 그린다) */
export function isUnderworldTheme(t: Theme): boolean {
  return UNDERWORLD_THEMES.includes(t);
}

/** 우는 귀신에게 들켰을 때 */
export const GHOST_LINES = ["흑… 다 봤어요", "흐윽… 거기 제 자리예요…", "울고 있다고 못 보는 줄 알았죠?"];
/** 보통 틈에 미끄러져 들어가다 들켰을 때 */
export const SLIDE_LINES = ["어딜 미끄러져 들어와!", "발목 잡았다!", "미끄러지면 모를 줄 알았어요?"];

/** 들킨 상대 묘사(결과 화면 요약 문장용) */
export const PERSONAS = ["아저씨", "학생", "아주머니", "직장인", "할머니", "대학생", "언니", "형"];
