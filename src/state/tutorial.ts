/** 튜토리얼(처음 세 틈의 눈 아이콘·누를 쪽·이동 화살표) 끄기 설정. 기기에만 저장한다 */
const KEY = "ssk-tutorial-off";

let off = (() => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();

export function isTutorialOff() {
  return off;
}

export function setTutorialOff(v: boolean) {
  off = v;
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* noop */
  }
}
