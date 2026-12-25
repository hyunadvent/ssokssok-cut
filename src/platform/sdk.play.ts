import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { Preferences } from "@capacitor/preferences";
import { Share } from "@capacitor/share";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { AdMob } from "@capacitor-community/admob";
import type { HapticFeedbackType } from "@apps-in-toss/web-framework";
import { ADMOB_TEST_REWARDED, PLAY_CONFIG } from "./play.config";

/**
 * 구글 플레이(Capacitor) 구현. `sdk.ts`(토스 구현)와 공개 이름·형태가 같다(`contract.check.ts`가 확인한다).
 * 빌드할 때 vite.config.ts의 playPlatform 플러그인이 `sdk.ts` 대신 이 파일을 묶는다.
 * 모든 호출은 실패해도 게임이 멈추지 않게(fail-soft) 감싼다.
 */

const native = Capacitor.isNativePlatform();
/** 개발 서버는 늘 테스트 광고, 그 밖에는 콘솔 광고 단위. 비어 있으면 그 광고를 쓰지 않는다 */
const adId = (id: string) => (import.meta.env.DEV ? ADMOB_TEST_REWARDED : id);

export const AD_IDS = {
  rewardedContinue: adId(PLAY_CONFIG.admob.rewardedContinue),
  rewardedItem: adId(PLAY_CONFIG.admob.rewardedItem),
  rewardedDouble: adId(PLAY_CONFIG.admob.rewardedDouble),
  /** 판 사이 전면 광고는 토스 버전과 같이 쓰지 않는다 */
  interstitial: "",
};

/** 공유 리워드(토스 전용)는 쓰지 않는다 */
export const VIRAL_MODULE_ID: string = "";

/** 토스 포인트 프로모션(토스 전용)은 쓰지 않는다 */
export const PROMOTIONS = {
  dailyFirstPlay: { code: "", amount: 10 },
};

export const SHARE_PATH: string = PLAY_CONFIG.storeUrl;
export const SHARE_OG_IMAGE: string = "";

async function safe<T>(fn: () => Promise<T> | T, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[sdk]", e);
    return fallback;
  }
}

// ───────── Play 게임즈 서비스(앱 안 네이티브 플러그인, android/.../PlayGamesPlugin.java) ─────────

interface PlayGamesPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  signIn(): Promise<{ authenticated: boolean }>;
  requestServerSideAccess(o: { serverClientId: string }): Promise<{ code: string }>;
  submitScore(o: { leaderboardId: string; score: number }): Promise<void>;
  showLeaderboard(o: { leaderboardId: string }): Promise<void>;
}
const PlayGames = registerPlugin<PlayGamesPlugin>("PlayGames");

let signedIn: Promise<boolean> | null = null;
/** Play 게임즈 로그인(자동 로그인 결과 확인 → 안 됐으면 로그인 화면). 한 번 성공하면 결과를 재사용한다 */
function playSignIn(): Promise<boolean> {
  if (!native) return Promise.resolve(false);
  if (!signedIn) {
    signedIn = safe(async () => {
      const { available } = await PlayGames.isAvailable();
      if (!available) return false;
      return (await PlayGames.signIn()).authenticated;
    }, false).then((ok) => {
      if (!ok) signedIn = null; // 다음에 다시 시도한다
      return ok;
    });
  }
  return signedIn;
}

// ───────── 초기화 ─────────

/** 토스 사용자 식별키에 해당하는 값은 플레이 버전에서 쓰지 않는다 */
export let userHash: string | null = null;

export async function initPlatform() {
  applySafeArea();
  if (!native) return;
  await safe(async () => {
    await AdMob.initialize();
    // 동의가 필요한 지역(EEA·영국 등)이면 동의 양식을 띄운다. 한국에서는 보통 필요 없다
    const info = await AdMob.requestConsentInfo();
    if (info.isConsentFormAvailable && info.status === "REQUIRED") await AdMob.showConsentForm();
  }, undefined);
  void playSignIn();
  track("app_open");
}

// ───────── 뒤로가기·종료 ─────────

/** 안드로이드 시스템 뒤로가기를 받는다. 구독하면 기본 동작(바로 닫힘)은 막힌다. */
export function onBack(fn: () => void): () => void {
  if (!native) return () => {};
  const h = App.addListener("backButton", () => fn());
  return () => void h.then((x) => x.remove()).catch(() => {});
}

export async function closeApp() {
  await safe(() => App.exitApp(), undefined);
}

/** 서버 로그인 요청: Play 게임즈 서버 인증 코드를 보내고, 서버가 Google과 교환해 플레이어를 확인한다 */
export async function createAuthRequest(): Promise<{ path: string; body: Record<string, unknown> } | null> {
  if (!PLAY_CONFIG.serverClientId || !(await playSignIn())) return null;
  return safe(async () => {
    const { code } = await PlayGames.requestServerSideAccess({ serverClientId: PLAY_CONFIG.serverClientId });
    return code ? { path: "/v1/auth/play", body: { code } } : null;
  }, null);
}

// ───────── Safe Area ─────────

/** capacitor.config.ts의 SystemBars(insetsHandling)로 CSS env(safe-area-inset-*)가 채워진다. style.css가 그 값을 쓴다 */
function applySafeArea() {}

// ───────── 저장소 ─────────

export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  const raw = native ? await safe(async () => (await Preferences.get({ key })).value, null as string | null) : null;
  const v =
    raw ??
    (() => {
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
  if (native) await safe(() => Preferences.set({ key, value: s }), undefined);
  try {
    localStorage.setItem(key, s);
  } catch {
    /* noop */
  }
}

// ───────── 햅틱 ─────────

export function haptic(type: HapticFeedbackType) {
  if (!native) return;
  void safe(async () => {
    switch (type) {
      case "success":
      case "confetti":
        return Haptics.notification({ type: NotificationType.Success });
      case "error":
        return Haptics.notification({ type: NotificationType.Error });
      case "tickMedium":
      case "basicMedium":
        return Haptics.impact({ style: ImpactStyle.Medium });
      default:
        return Haptics.impact({ style: ImpactStyle.Light });
    }
  }, undefined);
}

/** 다른 진동보다 긴 실패 진동(초보 도움) */
export function hapticLong() {
  if (!native) return;
  void safe(() => Haptics.vibrate({ duration: 300 }), undefined);
}

/** 질주 시작·끝 진동(시작이 더 길다) */
export function hapticRush(at: "start" | "end") {
  if (!native) return;
  void safe(() => Haptics.vibrate({ duration: at === "start" ? 400 : 250 }), undefined);
}

// ───────── 리더보드 ─────────

export async function submitScore(score: number): Promise<boolean> {
  if (!PLAY_CONFIG.leaderboardId || !(await playSignIn())) return false;
  return safe(async () => {
    await PlayGames.submitScore({ leaderboardId: PLAY_CONFIG.leaderboardId, score: Math.floor(score) });
    return true;
  }, false);
}

export async function openLeaderboard(): Promise<boolean> {
  if (!PLAY_CONFIG.leaderboardId || !(await playSignIn())) return false;
  return safe(async () => {
    await PlayGames.showLeaderboard({ leaderboardId: PLAY_CONFIG.leaderboardId });
    return true;
  }, false);
}

// ───────── 분석 ─────────

/** 플레이 버전은 분석 이벤트를 보내지 않는다(데이터 보안 양식을 늘리지 않으려고). 개발 중에만 콘솔에 찍는다 */
export function track(name: string, params: Record<string, string | number | boolean> = {}) {
  if (import.meta.env.DEV) console.debug("[track]", name, params);
}

// ───────── 광고(보상형, AdMob) ─────────

type AdState = "idle" | "loading" | "ready";
const adState: Record<string, AdState> = {};
const adReadyListeners: ((adGroupId: string) => void)[] = [];

export function onAdReady(fn: (adGroupId: string) => void) {
  adReadyListeners.push(fn);
}

/** 광고는 미리 로드해 둔다(보여주는 시점에 실시간 로드하지 않는다). 광고 단위마다 따로 준비된다 */
export function preloadAd(adGroupId: string) {
  if (!native || !adGroupId) return;
  if (adState[adGroupId] === "loading" || adState[adGroupId] === "ready") return;
  adState[adGroupId] = "loading";
  AdMob.prepareRewardVideoAd({ adId: adGroupId, isTesting: adGroupId === ADMOB_TEST_REWARDED })
    .then(() => {
      adState[adGroupId] = "ready";
    })
    .catch((e) => {
      console.warn("[ad] load fail", e);
      adState[adGroupId] = "idle";
    })
    .finally(() => {
      for (const fn of adReadyListeners) fn(adGroupId);
    });
}

export function isAdReady(adGroupId: string) {
  return !!adGroupId && adState[adGroupId] === "ready";
}

export function adStatus(adGroupId: string): "none" | "loading" | "ready" {
  const s = adGroupId ? adState[adGroupId] : undefined;
  return s === "ready" ? "ready" : s === "loading" ? "loading" : "none";
}

/** 보상형 광고를 보여주고, 끝까지 봐서 보상을 받았는지 돌려준다. 실패해도 게임 흐름은 막지 않는다 */
export async function showAd(adGroupId: string): Promise<{ shown: boolean; rewarded: boolean }> {
  if (!isAdReady(adGroupId)) return { shown: false, rewarded: false };
  adState[adGroupId] = "idle";
  try {
    // 플러그인은 보상을 받았을 때만 resolve하고, 보상 전에 닫으면 REWARDED_AD_CANCELLED로 reject한다
    await AdMob.showRewardVideoAd({ adId: adGroupId });
    return { shown: true, rewarded: true };
  } catch (e) {
    const code = String((e as { code?: unknown })?.code ?? "");
    if (code === "REWARDED_AD_CANCELLED") return { shown: true, rewarded: false };
    console.warn("[ad] show", e);
    return { shown: false, rewarded: false };
  } finally {
    preloadAd(adGroupId); // load → show → load
  }
}

// ───────── 서버 시간(오늘의 줄 날짜) ─────────

export async function serverNow(): Promise<number> {
  return Date.now();
}

// ───────── 공유 ─────────

export function canSaveImage() {
  return native;
}

/** 공유 카드 이미지를 임시 파일로 만들고 공유 시트로 넘긴다(갤러리 저장·메신저 전송을 사용자가 고른다) */
export async function saveImage(dataUrl: string, fileName: string): Promise<boolean> {
  if (!native) return false;
  return safe(async () => {
    const data = dataUrl.split(",")[1] ?? "";
    const f = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
    await Share.share({ files: [f.uri] });
    return true;
  }, false);
}

export type ShareResult = "shared" | "copied" | "failed";

/** 결과 문구 + 스토어 주소를 기기 공유 시트로 보낸다. 안 되면 클립보드에 복사한다 */
export async function shareMessage(text: string): Promise<ShareResult> {
  const message = `${text}\n${SHARE_PATH}`;
  if (native) {
    try {
      await Share.share({ text: message });
      return "shared";
    } catch (e) {
      // 사용자가 공유 시트를 닫은 경우도 여기로 온다
      if (/cancel/i.test(String((e as Error)?.message ?? e))) return "shared";
      console.warn("[share]", e);
    }
  }
  try {
    await navigator.clipboard.writeText(message);
    return "copied";
  } catch {
    return "failed";
  }
}

export function isViralAvailable() {
  return false;
}

export function openViral(_onReward: (amount: number, unit: string) => void): Promise<void> {
  return Promise.resolve();
}

// ───────── 프로모션(토스 전용, 쓰지 않음) ─────────

export type PromoResult = "granted" | "already" | "skipped" | "failed";

export async function grantPromotion(_p: { code: string; amount: number }): Promise<{ result: PromoResult; key?: string }> {
  return { result: "skipped" };
}
