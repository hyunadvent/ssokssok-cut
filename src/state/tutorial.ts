/**
 * 튜토리얼 끄기 설정. 스테이지마다 따로이고 기기에만 저장한다.
 * 1스테이지는 예전 키(ssk-tutorial-off)를 그대로 써서 기존 설정을 지킨다. 저승은 ssk-tutorial-off:underworld
 */
const keyOf = (stage: string) => (stage === "queue" ? "ssk-tutorial-off" : `ssk-tutorial-off:${stage}`);

const cache = new Map<string, boolean>();

export function isTutorialOff(stage = "queue") {
  let v = cache.get(stage);
  if (v === undefined) {
    try {
      v = localStorage.getItem(keyOf(stage)) === "1";
    } catch {
      v = false;
    }
    cache.set(stage, v);
  }
  return v;
}

export function setTutorialOff(v: boolean, stage = "queue") {
  cache.set(stage, v);
  try {
    localStorage.setItem(keyOf(stage), v ? "1" : "0");
  } catch {
    /* noop */
  }
}
