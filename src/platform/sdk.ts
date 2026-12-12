import {
  Analytics,
  Device,
  Environment,
  File,
  Promotion,
  Share,
  contactsViral,
  Game as AitGame,
  SafeArea,
  Screen,
  Storage,
  User,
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
  /** 게임 시작 전 '전화 받는 척' 지급 */
  rewardedItem: "ait-ad-test-rewarded-id",
  interstitial: "ait-ad-test-interstitial-id",
};

/** 콘솔 공유 리워드 모듈 ID(UUID). 비어 있으면 공유 리워드 버튼을 숨긴다. */
export const VIRAL_MODULE_ID = "";

/** 콘솔 프로모션 코드. 비어 있으면 지급을 시도하지 않는다. */
export const PROMOTIONS = {
  /** 오늘의 줄 첫 플레이(1인 1회) */
  dailyFirstPlay: { code: "", amount: 10 },
};

/** 공유 링크가 열 딥링크 */
export const SHARE_PATH = "intoss://ssokssok-cut";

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

/**
 * 서버 로그인용 일회용 익명 인증 코드(5분, 1회). 서버가 파트너 API로 교환해 사용자를 확인한다.
 * 이 코드 말고 getAnonymousKey 값을 서버에 보내 사용자를 증명하지 않는다.
 */
export async function createAuthCode(): Promise<string | null> {
  return safe(async () => {
    const r = await User.createAnonymousKeyAuthCode();
    return typeof r?.code === "string" && r.code ? r.code : null;
  }, null);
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
const adReadyListeners: ((adGroupId: string) => void)[] = [];

/** 광고 로드가 끝날 때 알림(버튼 노출 갱신용) */
export function onAdReady(fn: (adGroupId: string) => void) {
  adReadyListeners.push(fn);
}

/** 광고는 미리 로드해 둔다(보여주는 시점에 실시간 로드하지 않는다). */
export function preloadAd(adGroupId: string) {
  try {
    if (!loadFullScreenAd.isSupported()) return;
    if (adState[adGroupId] === "loading" || adState[adGroupId] === "ready") return;
    adState[adGroupId] = "loading";
    loadFullScreenAd({
      options: { adGroupId },
      onEvent: (e) => {
        if (e.type === "loaded") {
          adState[adGroupId] = "ready";
          for (const fn of adReadyListeners) fn(adGroupId);
        }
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

// ───────── 서버 시간(오늘의 줄 날짜) ─────────

/** 토스 서버 시각(ms). 지원하지 않거나 실패하면 기기 시각 */
export async function serverNow(): Promise<number> {
  return safe(async () => {
    if (!Environment.getServerTime.isSupported()) return Date.now();
    return (await Environment.getServerTime()) ?? Date.now();
  }, Date.now());
}

// ───────── 공유 ─────────

export function canSaveImage() {
  try {
    return File.saveBase64.isSupported();
  } catch {
    return false;
  }
}

/** 공유 카드 이미지를 기기에 저장(지원하지 않으면 false) */
export async function saveImage(dataUrl: string, fileName: string): Promise<boolean> {
  return safe(async () => {
    if (!File.saveBase64.isSupported()) return false;
    const [head, data] = dataUrl.split(",");
    const mimeType = head.match(/data:(.*?);/)?.[1] ?? "image/png";
    await File.saveBase64({ data, fileName, mimeType });
    return true;
  }, false);
}

/** 네이티브 공유 시트로 결과 문구 + 앱 링크를 보낸다 */
export async function shareMessage(text: string): Promise<boolean> {
  return safe(async () => {
    const link = await safe(() => Share.createLink({ path: SHARE_PATH }), "");
    await Share.sendMessage({ message: link ? `${text}\n${link}` : text });
    return true;
  }, false);
}

export function isViralAvailable() {
  try {
    return !!VIRAL_MODULE_ID && contactsViral.isSupported();
  } catch {
    return false;
  }
}

/**
 * 공유 리워드: 친구에게 보낼 때마다(sendViral) onReward가 불린다. 끝나면 resolve.
 * 주의: SDK 3.12에서 contactsViral은 deprecated 표시가 있다(대체 기능 예정). 교체 시 이 함수만 바꾼다.
 */
export function openViral(onReward: (amount: number, unit: string) => void): Promise<void> {
  return new Promise((resolve) => {
    if (!isViralAvailable()) return resolve();
    let cleanup: () => void = () => {};
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try {
        cleanup();
      } catch {
        /* noop */
      }
      resolve();
    };
    try {
      cleanup = contactsViral({
        options: { moduleId: VIRAL_MODULE_ID },
        onEvent: (e) => {
          if (e.type === "sendViral") onReward(e.data.rewardAmount, e.data.rewardUnit);
          if (e.type === "close") finish();
        },
        onError: (err) => {
          console.warn("[viral]", err);
          finish();
        },
      });
    } catch (e) {
      console.warn("[viral]", e);
      finish();
    }
  });
}

// ───────── 토스 포인트 프로모션 ─────────

export type PromoResult = "granted" | "already" | "skipped" | "failed";

/** 프로모션 코드로 토스 포인트를 지급한다. 이미 받은 경우(4113)도 완료로 본다. key는 지급 키(서버 기록용) */
export async function grantPromotion(p: { code: string; amount: number }): Promise<{ result: PromoResult; key?: string }> {
  if (!p.code) return { result: "skipped" };
  try {
    if (!Promotion.grantReward.isSupported()) return { result: "skipped" };
    const r = await Promotion.grantReward({ promotionCode: p.code, amount: p.amount });
    return r && typeof r === "object" && "key" in r ? { result: "granted", key: String(r.key) } : { result: "failed" };
  } catch (e) {
    const code = String((e as { code?: string })?.code ?? (e as { errorCode?: string })?.errorCode ?? "");
    if (code === "4113") return { result: "already" };
    console.warn("[promotion]", e);
    return { result: "failed" };
  }
}
