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
  graniteEvent,
  loadFullScreenAd,
  showFullScreenAd,
  type HapticFeedbackType,
} from "@apps-in-toss/web-framework";

/**
 * 앱인토스 SDK 래퍼. 모든 호출은 실패해도 게임이 멈추지 않게(fail-soft) 감싼다.
 * 브라우저 개발 중에는 @apps-in-toss/devtools mock이 응답한다.
 */

/**
 * 콘솔에서 발급받은 광고 그룹 ID. 개발 서버(npm run dev)에서는 테스트 ID를 쓴다.
 * 빈 문자열이면 그 광고는 불러오지도 띄우지도 않는다.
 */
const TEST_REWARDED = "ait-ad-test-rewarded-id";
const live = (id: string) => (import.meta.env.DEV ? TEST_REWARDED : id);
export const AD_IDS = {
  /** 들켰을 때 광고 보고 이어하기(콘솔: 이어하기 보상형) */
  rewardedContinue: live("ait.v2.live.267e86a5b1584131"),
  /** 게임 시작 전 '애교부리기' 지급(콘솔: 애교부리기 보상형) */
  rewardedItem: live("ait.v2.live.8991852aee304506"),
  /** 결과 화면 코인 2배(콘솔: 코인 2배 보상형) */
  rewardedDouble: live("ait.v2.live.954ba5da209a4aa8"),
  /** 판 사이 전면 광고. 플레이 흐름을 끊어서 지금은 쓰지 않는다(콘솔에 전면형 그룹을 만들면 ID를 넣어 켠다) */
  interstitial: "",
};

/** 콘솔 공유 리워드 모듈 ID(UUID). 비어 있으면 공유 리워드 버튼을 숨긴다. */
export const VIRAL_MODULE_ID: string = "";

/** 콘솔 프로모션 코드. 비어 있으면 지급을 시도하지 않는다. */
export const PROMOTIONS = {
  /** 오늘의 줄 첫 플레이(1인 1회) */
  dailyFirstPlay: { code: "", amount: 10 },
};

/** 공유 링크가 열 딥링크 */
export const SHARE_PATH: string = "intoss://ssokssok-cut";

/** 공유 링크 미리보기(OG) 이미지. 1200×600, 웹 버전 주소(public/og-image.jpg)에서 받는다. 토스앱 Android 5.240.0·iOS 5.239.0 이상에서만 붙는다 */
export const SHARE_OG_IMAGE: string = "https://ssokssok-cut.weverystudio.com/og-image.jpg";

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

// ───────── 뒤로가기·종료 ─────────

/** 안드로이드 시스템 뒤로가기를 받는다. 구독하면 기본 동작(바로 닫힘)은 막힌다. */
export function onBack(fn: () => void): () => void {
  try {
    return graniteEvent.addEventListener("backEvent", {
      onEvent: fn,
      onError: (e) => console.warn("[sdk] backEvent", e),
    });
  } catch (e) {
    console.warn("[sdk]", e);
    return () => {};
  }
}

/** 미니앱을 닫는다 */
export async function closeApp() {
  await safe(() => Screen.close(), undefined);
}

/**
 * 서버 로그인 요청. 토스는 일회용 익명 인증 코드(5분, 1회)를 보내고, 서버가 파트너 API로 교환해 사용자를 확인한다.
 * 이 코드 말고 getAnonymousKey 값을 서버에 보내 사용자를 증명하지 않는다.
 */
export async function createAuthRequest(): Promise<{ path: string; body: Record<string, unknown> } | null> {
  return safe(async () => {
    const r = await User.createAnonymousKeyAuthCode();
    return typeof r?.code === "string" && r.code ? { path: "/v1/auth", body: { code: r.code } } : null;
  }, null);
}

// ───────── Safe Area ─────────

/**
 * 토스가 화면 오른쪽 위에 얹는 더보기·닫기(⋯ ✕) 버튼. 안전 영역 값에 들어 있지 않아 따로 비켜 준다.
 * 공식 수치가 없어 실제 폰 화면에서 쟀다: 안전 영역 아래 5~39px, 오른쪽 끝에서 101px까지.
 */
const CAPSULE_H = 34;

/** 토스 앱 안에서만 불린다(밖에서는 SafeArea.get이 실패한다). 위쪽 기준선을 토스 버튼 아래로 내린다 */
function setInsets(i: { top: number; bottom: number; left: number; right: number }) {
  const s = document.documentElement.style;
  s.setProperty("--sa-top", `${i.top + CAPSULE_H}px`);
  s.setProperty("--cap-h", `${CAPSULE_H}px`);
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

/**
 * 길고 센 진동. 토스 SDK는 길이를 정할 수 없고, 알림 계열(error·confetti)만으로는 폰에서 잘 느껴지지 않아
 * 실패 진동 뒤에 충격 계열(basicMedium)을 hits번 촘촘히 이어 울린다
 */
function hapticBurst(hits: number) {
  haptic("error");
  for (let i = 0; i < hits; i++) setTimeout(() => haptic("basicMedium"), 150 + i * 90);
}

/** 초보 도움으로 되돌려질 때 */
export function hapticLong() {
  hapticBurst(3);
}

/** 질주 시작·끝(시작이 더 길다) */
export function hapticRush(at: "start" | "end") {
  hapticBurst(at === "start" ? 5 : 2);
}

// ───────── 리더보드 ─────────

export async function submitScore(score: number): Promise<boolean> {
  return safe(async () => {
    if (!AitGame.setLeaderboardScore.isSupported()) return false;
    await AitGame.setLeaderboardScore({ score: String(Math.floor(score)) });
    return true;
  }, false);
}

/** 리더보드를 연다. 열지 못하면 false(화면에서 안내한다) */
export async function openLeaderboard(): Promise<boolean> {
  return safe(async () => {
    if (!AitGame.openLeaderboard.isSupported()) return false;
    await AitGame.openLeaderboard();
    return true;
  }, false);
}

// ───────── 분석 ─────────

export function track(name: string, params: Record<string, string | number | boolean> = {}) {
  void safe(() => Analytics.log({ log_name: name, log_type: "event", params }), undefined);
}

// ───────── 광고(리워드/전면) ─────────

type AdState = "idle" | "loading" | "ready";
const adState: Record<string, AdState> = {};
const adReadyListeners: ((adGroupId: string) => void)[] = [];

/** 광고 로드가 끝나거나 실패할 때 알림(버튼 노출 갱신용) */
export function onAdReady(fn: (adGroupId: string) => void) {
  adReadyListeners.push(fn);
}

/** 광고는 미리 로드해 둔다(보여주는 시점에 실시간 로드하지 않는다). */
export function preloadAd(adGroupId: string) {
  try {
    if (!adGroupId || !loadFullScreenAd.isSupported()) return;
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
        for (const fn of adReadyListeners) fn(adGroupId);
      },
    });
  } catch (e) {
    console.warn("[ad]", e);
    adState[adGroupId] = "idle";
  }
}

export function isAdReady(adGroupId: string) {
  return !!adGroupId && adState[adGroupId] === "ready";
}

/** 버튼 표시용 광고 상태: 불러오는 중이면 "loading", 못 불러왔거나 지원하지 않으면 "none" */
export function adStatus(adGroupId: string): "none" | "loading" | "ready" {
  const s = adGroupId ? adState[adGroupId] : undefined;
  return s === "ready" ? "ready" : s === "loading" ? "loading" : "none";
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
          // devtools 목업은 보상 이벤트를 보내지 않으므로, 개발 서버에서는 닫히면 끝까지 본 것으로 친다
          if (e.type === "dismissed" && import.meta.env.DEV) rewarded = true;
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

/** 응답이 없으면 fallback으로 끝낸다(브리지가 응답하지 않아 버튼이 먹통이 되는 것을 막는다) */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

export type ShareResult = "shared" | "copied" | "failed";

/**
 * 결과 문구 + 앱 링크(고정 미리보기 이미지가 붙음)를 공유한다. 점수·기록은 문구에 담는다. 토스 공유 시트 → 기기 기본 공유(navigator.share) → 클립보드 복사 순으로 시도한다.
 * 공유 링크 만들기가 늦거나 실패하면 링크 없이 문구만 보낸다.
 */
export async function shareMessage(text: string): Promise<ShareResult> {
  const link = await within(
    safe(() => Share.createLink({ path: SHARE_PATH, ogImageUrl: SHARE_OG_IMAGE }), ""),
    2500,
    "",
  );
  const message = link ? `${text}\n${link}` : text;
  try {
    await Share.sendMessage({ message });
    return "shared";
  } catch (e) {
    console.warn("[share]", e);
  }
  try {
    if (navigator.share) {
      await navigator.share({ text: message });
      return "shared";
    }
  } catch (e) {
    // 사용자가 공유 시트를 닫은 경우도 여기로 온다
    if ((e as DOMException)?.name === "AbortError") return "shared";
    console.warn("[share]", e);
  }
  try {
    await navigator.clipboard.writeText(message);
    return "copied";
  } catch {
    return "failed";
  }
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
