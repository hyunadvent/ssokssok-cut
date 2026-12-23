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

/**
 * 지구 탈출(3스테이지) 줄: 운석 충돌을 피해 우주선을 타러 가는 줄. 도시 → 동굴 비밀 기지 → 우주선 제조 시설 → 우주선 정거장.
 * 상점·해금 대상이 아니다. topColors는 피난민 옷(바람막이·후드·작업복 색)
 */
/** 지구 탈출 구역 4곳(도시 → 산 → 비밀 기지 → 발사장). 구역마다 80명씩 몇 줄을 지나며 조금씩 달라진다(변형 id는 뒤에 숫자) */
const ESC_CITY: Omit<Theme, "id" | "name"> = {
  price: 0,
  decor: "sign",
  arrivalTitle: "대피소 통과!",
  arrivalGoods: "우주선 탑승권 1단계 확인",
  sky: 0x3a2a3a,
  ground: 0x4a4650,
  sidewalk: 0x5c5864,
  propColors: [0xff5a3c, 0xffb43c, 0x3a8cff, 0x2a2a34],
  accent: 0xff6a3d,
  topColors: [0xff6a3d, 0x3a8cff, 0xf2f2f2, 0x2a2a34, 0xffc83c, 0x5ac878, 0xb45aff, 0xff5a8c, 0x6a7a8a, 0x2a6a9a],
  protests: ["지구 멸망하는데 새치기라니!", "저도 살고 싶거든요?!", "우주선 자리 모자라요!", "줄 서세요, 운석 떨어져요!"],
};
const ESC_MOUNTAIN: Omit<Theme, "id" | "name"> = {
  price: 0,
  decor: "sign",
  arrivalTitle: "고개 하나 넘었다!",
  arrivalGoods: "등산 랜턴 획득",
  sky: 0x1e2232,
  ground: 0x5a4a3a,
  sidewalk: 0x3e4a34,
  propColors: [0x4a6a3a, 0x8a6a4a, 0xffb43c, 0x6a6a72],
  accent: 0xffb43c,
  topColors: [0x5a8a4a, 0xc86a3a, 0xf2e6d0, 0x3a4a5a, 0xffc83c, 0x8a5a3a, 0x4a6a9a, 0xd04a3a, 0x7a7a6a, 0x2a5a4a],
  protests: ["산길에서까지 새치기예요?!", "다리 아프게 올라왔는데!", "줄 서요, 길 좁아요!", "발사장까지 같이 가요!"],
};
const ESC_BUNKER: Omit<Theme, "id" | "name"> = {
  price: 0,
  decor: "sign",
  arrivalTitle: "비밀 기지 통과!",
  arrivalGoods: "보안 출입증 획득",
  sky: 0x1a1612,
  ground: 0x4a3e34,
  sidewalk: 0x3a3028,
  propColors: [0xffc83c, 0x5a5048, 0x3ad0a0, 0xff5a3c],
  accent: 0xffc83c,
  topColors: [0xd8a040, 0x6a7a5a, 0xf2f2f2, 0x3a3a3a, 0xff8a3c, 0x4a6a8a, 0x8a5a3a, 0xc8c8b8, 0x5a8a6a, 0xb44a3a],
  protests: ["비밀 기지에서도 새치기?!", "출입증 순서대로예요!", "여기까지 걸어왔다고요!", "요원님, 저 사람이요!"],
};
const ESC_LAUNCH: Omit<Theme, "id" | "name"> = {
  price: 0,
  decor: "sign",
  arrivalTitle: "탑승 대기선 통과!",
  arrivalGoods: "우주복 지급",
  sky: 0x0e1428,
  ground: 0x6a6e78,
  sidewalk: 0x4a505c,
  propColors: [0xffc83c, 0xe8e8ec, 0x5ad0ff, 0xff5a3c],
  accent: 0x7af0ff,
  topColors: [0xf2f2f2, 0xe0e8f0, 0x5ad0ff, 0xff8a3c, 0xb48cff, 0x3a4a6a, 0xffc83c, 0xd0d8e8, 0x5ac8a0, 0xff6a8a],
  protests: ["마지막 우주선이에요!", "탑승권 보여 주세요!", "새치기하면 지구에 남겨 둬요!", "이 줄이 인류의 희망이에요!"],
};
const esc = (base: Omit<Theme, "id" | "name">, id: string, name: string): Theme => ({ ...base, id, name });

export const ESCAPE_THEMES: Theme[] = [
  esc(ESC_CITY, "city", "운석 경보 도시"),
  esc(ESC_CITY, "city2", "대피 행렬 대로"),
  esc(ESC_CITY, "city3", "정전된 도심"),
  esc(ESC_MOUNTAIN, "mountain", "산 초입 숲길"),
  esc(ESC_MOUNTAIN, "mountain2", "능선 바위길"),
  esc(ESC_MOUNTAIN, "mountain3", "안개 낀 정상"),
  esc(ESC_BUNKER, "bunker", "동굴 비밀 기지 입구"),
  esc(ESC_BUNKER, "bunker2", "비밀 기지 보급 구역"),
  esc(ESC_BUNKER, "bunker3", "비밀 기지 관제실"),
  esc(ESC_LAUNCH, "launch", "발사장 외곽 펜스"),
  esc(ESC_LAUNCH, "launch2", "발사장 정비 구역"),
  esc(ESC_LAUNCH, "launch3", "발사탑 앞"),
  esc(ESC_LAUNCH, "launch4", "방주 1호 탑승 대기선"),
  // 예전 구역(지금 순서에는 없다. 저장된 기록·배경 코드와 맞추려고 남긴다)
  esc(ESC_BUNKER, "factory", "우주선 제조 시설"),
  esc(ESC_LAUNCH, "spaceport", "우주선 정거장"),
];

/** 화성(4스테이지) 구역 4곳(사막 → 바위 협곡 → 얼음 지대 → 화성 기지). topColors는 이주민 우주복·작업복 색 */
const MARS_DESERT: Omit<Theme, "id" | "name"> = {
  price: 0,
  decor: "sign",
  arrivalTitle: "모래 언덕 통과!",
  arrivalGoods: "산소통 1개 지급",
  sky: 0xd89a6a,
  ground: 0xb8623a,
  sidewalk: 0xa85430,
  propColors: [0xf2f2f2, 0xff8a3c, 0x5ad0ff, 0x8a4a2a],
  accent: 0xff8a3c,
  topColors: [0xf2f2f2, 0xff8a3c, 0x3a8cff, 0x5ac8a0, 0xffc83c, 0xb48cff, 0xe0e8f0, 0xff6a8a, 0x2a4a7a, 0x8ad0e8],
  protests: ["화성까지 와서 새치기예요?!", "산소 아껴야 하는데 화나게 하네!", "기지 자리 얼마 안 남았어요!", "7개월 날아와서 줄 섰다고요!"],
};
const MARS_ROCK: Omit<Theme, "id" | "name"> = {
  ...MARS_DESERT,
  arrivalTitle: "협곡 통과!",
  arrivalGoods: "탐사 로버 시승권",
  sky: 0xa8604a,
  ground: 0x7a3e2a,
  sidewalk: 0x6a3424,
  accent: 0xffb43c,
  protests: ["협곡 길 좁아요, 밀지 마세요!", "바위 뒤로 숨어도 다 보여요!", "저도 기지 들어가고 싶어요!", "우주요원님, 여기 새치기요!"],
};
const MARS_ICE: Omit<Theme, "id" | "name"> = {
  ...MARS_DESERT,
  arrivalTitle: "얼음 지대 통과!",
  arrivalGoods: "발열 양말 획득",
  sky: 0x8ea8c8,
  ground: 0xc8dcec,
  sidewalk: 0xa8c0d8,
  accent: 0x7ae0ff,
  protests: ["영하 60도에서 기다렸어요!", "발 얼겠는데 새치기라니!", "얼음판에서 뛰지 마세요!", "따뜻한 기지는 순서대로예요!"],
};
const MARS_BASE: Omit<Theme, "id" | "name"> = {
  ...MARS_DESERT,
  arrivalTitle: "검문소 통과!",
  arrivalGoods: "기지 출입 번호표 확인",
  sky: 0x5a3a4a,
  ground: 0x8a4a34,
  sidewalk: 0x7a4230,
  accent: 0x6ae8ff,
  protests: ["정원 다 차면 책임질 거예요?", "출입증 순서대로예요!", "문 앞까지 와서 새치기라니!", "제 자리 뺏지 마세요!"],
};

export const MARS_THEMES: Theme[] = [
  esc(MARS_DESERT, "marsdesert", "착륙장 모래벌판"),
  esc(MARS_DESERT, "marsdesert2", "붉은 모래 언덕"),
  esc(MARS_DESERT, "marsdesert3", "모래 폭풍 지대"),
  esc(MARS_ROCK, "marsrock", "붉은 바위 협곡"),
  esc(MARS_ROCK, "marsrock2", "운석 구덩이 길"),
  esc(MARS_ROCK, "marsrock3", "수정 동굴 절벽"),
  esc(MARS_ICE, "marsice", "얼음 지대 입구"),
  esc(MARS_ICE, "marsice2", "푸른 빙하 골짜기"),
  esc(MARS_ICE, "marsice3", "극지방 오로라 길"),
  esc(MARS_BASE, "marsbase", "기지 외곽"),
  esc(MARS_BASE, "marsbase2", "유리 온실 구역"),
  esc(MARS_BASE, "marsbase3", "산소 발전 구역"),
  esc(MARS_BASE, "marsbase4", "기지 정문"),
];

export const ALL_THEMES: Theme[] = [...THEMES, ...UNDERWORLD_THEMES, ...ESCAPE_THEMES, ...MARS_THEMES];

export function themeById(id: string): Theme | undefined {
  return ALL_THEMES.find((t) => t.id === id);
}

/** 저승 줄인지(배경·인물을 저승 모양으로 그린다) */
export function isUnderworldTheme(t: Theme): boolean {
  return UNDERWORLD_THEMES.includes(t);
}

/** 지구 탈출 줄인지(배경을 탈출 줄 모양으로, 특별 판정자를 요원으로 그린다) */
export function isEscapeTheme(t: Theme): boolean {
  return ESCAPE_THEMES.includes(t);
}

/** 화성 줄인지(배경을 화성으로, 특별 판정자를 우주요원으로 그린다) */
export function isMarsTheme(t: Theme): boolean {
  return MARS_THEMES.includes(t);
}

/** 새치기 NPC를 날리지 않고 다음 틈으로 가다가 붙잡혔을 때 */
export const CUTTER_LINES = ["내 이럴 줄 알았지!", "어딜 빠져나가려고!", "새치기 하지 말라며? 딱 걸렸어!"];

/** 우는 귀신에게 들켰을 때 */
export const GHOST_LINES = ["흑… 다 봤어요", "흐윽… 거기 제 자리예요…", "울고 있다고 못 보는 줄 알았죠?"];
/** 보통 틈에 미끄러져 들어가다 들켰을 때 */
export const SLIDE_LINES = ["어딜 미끄러져 들어와!", "발목 잡았다!", "미끄러지면 모를 줄 알았어요?"];

/** 들킨 상대 묘사(결과 화면 요약 문장용) */
export const PERSONAS = ["아저씨", "학생", "아주머니", "직장인", "할머니", "대학생", "언니", "형"];
