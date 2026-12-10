import {
  Analytics,
  Device,
  Game as AitGame,
  SafeArea,
  Screen,
  Storage,
  getUserKeyForGame,
  loadFullScreenAd,
  showFullScreenAd,
  type HapticFeedbackType,
} from "@apps-in-toss/web-framework";

/**
 * 앱인토스 SDK 래퍼. 모든 호출은 실패해도 게임이 멈추지 않게(fail-soft) 감싼다.
 * 브라우저 개발 중에는 @apps-in-toss/devtools mock이 응답한다.
 */

/** 콘솔에서 발급받은 광고 그룹 ID로 바꿀 것. 개발 중에는 반드시 테스트 ID를 쓴다. */
export const AD_IDS = {
  rewardedContinue: "ait-ad-test-rewarded-id",
  interstitial: "ait-ad-test-interstitial-id",
};

async function safe<T>(fn: () => Promise<T> | T, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[sdk]", e);
    return fallback;
  }
}

// ───────── 초기화 ─────────

export let userHash: string | null = null;

export async function initPlatform() {
  applySafeArea();
  await safe(async () => {
    if (Screen.setOrientation.isSupported()) await Screen.setOrientation({ type: "portrait" });
  }, undefined);
  await safe(async () => {
    if (!getUserKeyForGame.isSupported()) return;
    const r = await getUserKeyForGame();
    if (r && typeof r === "object" && r.type === "HASH") userHash = r.hash;
  }, undefined);
  track("app_open");
}

// ───────── Safe Area ─────────

function setInsets(i: { top: number; bottom: number; left: number; right: number }) {
  const s = document.documentElement.style;
  s.setProperty("--sa-top", `${i.top}px`);
  s.setProperty("--sa-bottom", `${i.bottom}px`);
  s.setProperty("--sa-left", `${i.left}px`);
  s.setProperty("--sa-right", `${i.right}px`);
}

function applySafeArea() {
  try {
    setInsets(SafeArea.get());
    SafeArea.subscribe({ onEvent: setInsets });
  } catch {
    // 지원하지 않는 환경: CSS env(safe-area-inset-*) 폴백 사용
  }
}

// ───────── 저장소 ─────────

export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  const raw = await safe(() => Storage.getItem(key), null as string | null);
  const v = raw ?? (() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  })();
  if (!v) return fallback;
  try {
    return { ...fallback, ...JSON.parse(v) };
  } catch {
    return fallback;
  }
}

export async function saveJSON(key: string, value: unknown) {
  const s = JSON.stringify(value);
  await safe(() => Storage.setItem(key, s), undefined);
  try {
    localStorage.setItem(key, s);
  } catch {
    /* noop */
  }
}

// ───────── 햅틱 ─────────

export function haptic(type: HapticFeedbackType) {
  void safe(() => Device.triggerHaptic({ type }), undefined);
}

// ───────── 리더보드 ─────────

export async function submitScore(score: number): Promise<boolean> {
  return safe(async () => {
    if (!AitGame.setLeaderboardScore.isSupported()) return false;
    await AitGame.setLeaderboardScore({ score: String(Math.floor(score)) });
    return true;
  }, false);
}

export async function openLeaderboard() {
  await safe(async () => {
    if (AitGame.openLeaderboard.isSupported()) await AitGame.openLeaderboard();
  }, undefined);
}

// ───────── 분석 ─────────

export function track(name: string, params: Record<string, string | number | boolean> = {}) {
  void safe(() => Analytics.log({ log_name: name, log_type: "event", params }), undefined);
}

// ───────── 광고(리워드/전면) ─────────

type AdState = "idle" | "loading" | "ready";
const adState: Record<string, AdState> = {};

/** 광고는 미리 로드해 둔다(보여주는 시점에 실시간 로드하지 않는다). */
export function preloadAd(adGroupId: string) {
  try {
    if (!loadFullScreenAd.isSupported()) return;
    if (adState[adGroupId] === "loading" || adState[adGroupId] === "ready") return;
    adState[adGroupId] = "loading";
    loadFullScreenAd({
      options: { adGroupId },
      onEvent: (e) => {
        if (e.type === "loaded") adState[adGroupId] = "ready";
      },
      onError: (err) => {
        console.warn("[ad] load fail", err);
        adState[adGroupId] = "idle";
      },
    });
  } catch (e) {
    console.warn("[ad]", e);
    adState[adGroupId] = "idle";
  }
}

export function isAdReady(adGroupId: string) {
  return adState[adGroupId] === "ready";
}

/**
 * 광고를 보여주고, 리워드 광고면 끝까지 봤는지(userEarnedReward)를 돌려준다.
 * 광고가 없거나 실패해도 게임 흐름은 막지 않는다.
 */
export function showAd(adGroupId: string): Promise<{ shown: boolean; rewarded: boolean }> {
  return new Promise((resolve) => {
    if (!isAdReady(adGroupId)) return resolve({ shown: false, rewarded: false });
    let rewarded = false;
    let done = false;
    const finish = (shown: boolean) => {
      if (done) return;
      done = true;
      adState[adGroupId] = "idle";
      preloadAd(adGroupId); // load → show → load
      resolve({ shown, rewarded });
    };
    try {
      showFullScreenAd({
        options: { adGroupId },
        onEvent: (e) => {
          if (e.type === "userEarnedReward") rewarded = true;
          if (e.type === "dismissed") finish(true);
          if (e.type === "failedToShow") finish(false);
        },
        onError: () => finish(false),
      });
    } catch {
      finish(false);
    }
  });
}
