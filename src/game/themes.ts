/** 테마 줄 정의. 1차 출시는 2종. 배경·NPC 복장 색·대사가 테마마다 바뀐다. */
export interface Theme {
  id: string;
  name: string;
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
];

/** 들킨 상대 묘사(결과 화면 요약 문장용) */
export const PERSONAS = ["아저씨", "학생", "아주머니", "직장인", "할머니", "대학생", "언니", "형"];
