import { serverNow } from "../platform/sdk";
import { kstDay } from "./retention";

/**
 * 오늘(한국 날짜)을 토스 서버 시각 기준으로 센다. 시작할 때와 앱으로 돌아올 때 서버 시각과의 차이를 다시 잰다.
 * 기기 시계를 바꿔도 출석·목표 날짜가 바뀌지 않는다(최종 판단은 우리 서버가 한다).
 */
let offset = 0;

export async function syncClock() {
  const s = await serverNow();
  offset = s - Date.now();
}

export function todayKst() {
  return kstDay(Date.now() + offset);
}
