/** 양옆 소품 장식 종류 */
export type Decor = "awning" | "poster" | "balloon" | "sale" | "sign";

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
    topColors: [0xffffff, 0xe94f37, 0x393e41, 0xf6c445, 0x44bba4, 0x3f88c5, 0x8e7dbe, 0xf49d6e, 0x7bc950, 0xd7263d],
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
    topColors: [0xff5fa2, 0x7a5cff, 0xffffff, 0x2b2d42, 0x4fd1ff, 0xffd84f, 0xf72585, 0x3a0ca3, 0x90e0ef, 0xb5179e],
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
    topColors: [0xff6b6b, 0xffd93d, 0x4d96ff, 0x6bcb77, 0xffffff, 0x2b2d42, 0xff9f1c, 0xb388eb, 0x00b4d8, 0xef476f],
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
    topColors: [0x111111, 0xe63946, 0xffffff, 0xf1c40f, 0x457b9d, 0x6d6875, 0x2a9d8f, 0xe76f51, 0x8d99ae, 0xb5838d],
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
    topColors: [0xffffff, 0x3f88c5, 0x7fb7be, 0x2b2d42, 0xf6c445, 0xe94f37, 0x44bba4, 0x8e7dbe, 0xf49d6e, 0x5c9ead],
    protests: ["저기요, 저도 급해요!", "다들 급한 거 똑같아요!", "참는 중이거든요?", "새치기는 반칙이에요!"],
  },
];

/** 들킨 상대 묘사(결과 화면 요약 문장용) */
export const PERSONAS = ["아저씨", "학생", "아주머니", "직장인", "할머니", "대학생", "언니", "형"];
