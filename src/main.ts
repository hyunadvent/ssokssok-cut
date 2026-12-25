import "./styles/base.css";
import "./style.css";
import { REBIRTH_TALK_SEC, setLineSpacing } from "./render/World";
import { TRIP_CAPTIONS, TRIP_SEC, TRIP_SOUNDS } from "./render/marsTrip";
import { Game, type GameEvent, type Side } from "./game/Game";
import { TUNING } from "./config/tuning";
import { World } from "./render/World";
import { MOTION_FPS, WAIT_FPS, graphics } from "./render/graphics";
import { Ui } from "./ui/Ui";
import { CHARACTERS, PHONE_ITEM_MAX, PHONE_ITEM_PRICE, abilityOptions, loadProfile, profile, themeOrder } from "./state/profile";
import { act, initSync, onSynced } from "./state/sync";
import { applyPendingTuning, fetchRemoteTuning, loadCachedTuning } from "./state/remoteTuning";
import { THEMES } from "./game/themes";
import { nextTitle, titleBonusPct, titleFor } from "./state/titles";
import { STAGES, stageDef, type StageDef, type StageId } from "./game/stages";
import { KING_ID, ledgerStep, rookieGoal, runCoins, type LedgerStep } from "./state/model";
import { syncClock, todayKst } from "./state/day";
import { COSTUME_IDS, costumeDef, type CostumeId } from "./state/costumes";
import { ALL_CLEAR, goalDone, goalsFor, goalTarget, goalText, goalProgress } from "./state/retention";
import { bgm, isMuted, setAudioPaused, setMuted, sfx, unlockAudio } from "./platform/audio";
import { isTutorialOff, setTutorialOff } from "./state/tutorial";
import {
  AD_IDS,
  canSaveImage,
  closeApp,
  haptic,
  hapticLong,
  hapticRush,
  initPlatform,
  onBack,
  adStatus,
  isAdReady,
  isViralAvailable,
  onAdReady,
  openLeaderboard,
  openViral,
  preloadAd,
  saveImage,
  shareMessage,
  showAd,
  submitScore,
  track,
} from "./platform/sdk";
import { onGranted, recoverPendingOrders, restorePurchases } from "./platform/iap";
import { SHARE_SCENE_H, drawShareCard } from "./ui/shareCard";
import { fmt } from "./ui/Ui";

/** 전면 광고: N판마다 1회(리텐션을 보며 조정) */
const INTERSTITIAL_EVERY = 3;

const canvas = document.querySelector<HTMLCanvasElement>("#stage")!;
const ui = new Ui(document.querySelector<HTMLElement>("#ui")!);
const world = new World(canvas);

type Screen = "title" | "play" | "over" | "result";
let screen: Screen = "title";
let game: Game;
let paused = false;
/** 슬로모션 배율(들켰을 때 잠깐 느려진다) */
let timeScale = 1;
let slowT = 0;
let heartT = 0;
/** 판정자를 따라다니는 항의 말풍선 */
/** 애교부리기·판다로 봐줄 때 새치기당한 사람의 대사 */
const PARDON_LINES = ["귀여우니까 봐줄게요~", "아유 귀여워라… 이번만이에요!", "그 애교엔 못 이기지. 봐줄게요"];
let followBubble: { el: HTMLElement; slot: number } | null = null;
/** 시작 카운트다운 남은 시간(초). 0 이하면 진행 중이 아님. 일시정지 중에는 멈춘다 */
let countT = 0;
/** 지금 카운트다운이 광고 이어하기 뒤의 것인지(음악 빠르기를 처음으로 되돌리지 않는다) */
let countResume = false;
const COUNT_SEC = 3;
/** 들킨 연출이 끝나면 게임 오버 팝업을 띄울 예약(눌러서 앞당길 수 있다). at: 들킨 시각(performance.now) */
let overPending: { timer: number; at: number } | null = null;
function scheduleGameOver(ms: number) {
  if (overPending) clearTimeout(overPending.timer);
  overPending = { timer: window.setTimeout(() => {
    overPending = null;
    finishOver();
  }, ms), at: performance.now() };
}
/** 들킨 장면이 끝났다: 피닉스의 주인이 되살아날 수 있으면 부활(불기둥 → 황금 질주), 아니면 게임 오버 팝업 */
function finishOver() {
  if (!game.phoenixRise()) showGameOver();
}
/** 들킨 연출 중 화면을 누르면 overSkipSec초가 지난 뒤부터 바로 팝업으로 넘어간다(누르던 손이 그대로 건너뛰지 않게) */
function skipGameOver(): boolean {
  if (game.canRise) return false; // 되살아날 때는 대사를 끝까지 보여 준다
  if (!overPending || performance.now() - overPending.at < TUNING.overSkipSec * 1000) return false;
  clearTimeout(overPending.timer);
  overPending = null;
  showGameOver();
  return true;
}
/** 판 종류. 오늘의 줄은 출시 버전에서 뺐다(서버 기록 형식은 그대로 둔다) */
const mode = "normal";

/** 이번 판을 시작한 캐릭터(판 도중 선택이 바뀌어도 결과는 이 캐릭터로 보낸다) */
let runCharacter = profile.selected;
/** 이번 판을 시작할 때 입은 의상(대사·반응) */
let runCostume = costumeDef(profile.costume);
/** 이번 판에 처음 만난 손님(결과 화면) */
let newGuests: CostumeId[] = [];
/** 옷장이 열려 있는지(입어 보는 동안 서버 동기화가 옷을 바꾸지 않게) */
let wardrobeOpen = false;
/** 의상 반응 말풍선: 다음에 말할 때까지 남은 인원과 마지막 대사 */
let chatterAt = 0;
let chatterLast = "";
/** 이번 판 소매치기에게 빼앗긴 코인(결과 화면에 빼서 보여 준다) */
let runStolen = 0;
/** 이번 판에 이미 축하한 초보 목표 칸 */
const rookieShown = new Set<number>();
/** 이번 판에 스테이지 해금 힌트를 띄웠는지 */
let stageHintShown = false;
/** 이번 판에 되돌리기 도움을 받아서, 100명을 넘으면 도움이 끝났다고 알려야 하는지 */
let rookieNote = false;
/** 틀렸을 때·눈치 바를 봐줄 때 뜨는 안내의 길이(ms). 다시 누르면 그 전에 사라진다 */
const OOPS_TIP_MS = 1200;
/** 지금 떠 있는 그 안내를 내린다 */
let closeOopsTip: (() => void) | null = null;

function newGame() {
  // 원격 설정: 서버에서 받아 둔 새 난이도 값은 판과 판 사이에만 바꾼다
  applyPendingTuning();
  runCharacter = profile.selected;
  runCostume = costumeDef(profile.costume);
  newGuests = [];
  chatterAt = 5;
  runStolen = 0;
  rookieShown.clear();
  settled = null;
  stageHintShown = false;
  stx = null;
  stageWait = false;
  ui.stageGo(null);
  const base = { ...abilityOptions(runCharacter), phonePardon: profile.phoneItems > 0, tutorialStages: (["underworld", "escape", "mars"] as const).filter((st) => !isTutorialOff(st)) };
  // 초보 도움(틀린 쪽 되돌리기)은 시작 스테이지 튜토리얼이 켜져 있을 때만
  const oops = isTutorialOff(profile.selectedStage) ? 0 : TUNING.beginner.oopsPerRun;
  // 1스테이지는 100명까지 횟수 제한 없이 되돌린다(튜토리얼을 끈 사람은 제외)
  rookieNote = false;
  game = new Game({ ...base, themeOrder: themeOrder(), stage: profile.selectedStage, oops, rookie: oops > 0, guestsMet: COSTUME_IDS.filter((id) => !!profile.guests[id]), costumeLines: runCostume });
  world.setPlayerCostume(runCostume?.id ?? null);
  world.setPlayerSkin(profile.selected);
  world.attach(game);
  game.on(onGameEvent);
  ui.perkPick(null);
  ui.updatePerks([]);
  hitstopT = visSlowT = 0;
  rushFrom = 0;
  if (overPending) clearTimeout(overPending.timer);
  overPending = null;
  setupGoals();
}

let lastMult = 1;
/** 이번 질주가 시작될 때의 질주 인원(질주 결산·효과음 음높이에 쓴다) */
let rushFrom = 0;
/** 화면만 멈춤(Perfect) / 화면만 느리게(간발) 남은 시간. 게임 규칙 시간에는 영향을 주지 않는다 */
let hitstopT = 0;
let visSlowT = 0;

const BEST_FLAG: Record<StageId, string> = { queue: "내 최고", underworld: "저승 최고", escape: "탈출 최고", mars: "화성 최고" };

/** 이번 판 목표: 최고 기록과 다음 칭호. 줄 위 깃발로 보여 주고, 넘는 순간 한 번 축하한다 */
let goals: { count: number; label: string; kind: "best" | "title"; done: boolean }[] = [];

function setupGoals() {
  // 1스테이지는 누적 최고 기록, 다른 세계는 그 세계 안의 최고 기록(지금 count에 더해 꽂는다)
  const first = game.stage.id === "queue";
  const base = first ? 0 : game.count - game.stageCount;
  const best = first ? profile.bestCount : (profile.stageBest[game.stage.id] ?? 0);
  goals = [];
  // 첫 판(기록 0)에는 '최고 기록' 깃발을 꽂지 않는다
  if (best > 0) goals.push({ count: base + best + 1, label: BEST_FLAG[game.stage.id], kind: "best", done: false });
  // 칭호는 누적 인원 기준이라 세계를 넘어가도 이어서 꽂는다(이미 이번 판에 넘은 칭호는 건너뛴다)
  const nt = nextTitle(Math.max(profile.bestCount, game.count));
  if (nt) goals.push({ count: nt.def.min, label: nt.def.name, kind: "title", done: false });
  world.setGoals(goals.map((g) => ({ count: g.count, label: g.label, kind: g.kind })));
}

/** 목표 인원을 넘었는지 본다(새치기·질주·어깨빵 뒤) */
function checkGoals() {
  // 700명을 넘기면 한 번: 1000명에서 다음 세계가 열린다는 힌트(이미 다음 세계를 연 사람에게는 띄우지 않는다)
  const nextId = game.stage.id === "queue" ? "underworld" : game.stage.id === "underworld" ? "escape" : game.stage.id === "escape" ? "mars" : null;
  if (!stageHintShown && nextId && game.stageCount >= TUNING.stageHintCount && !profile.unlockedStages.includes(nextId)) {
    stageHintShown = true;
    const left = `앞으로 ${fmt(TUNING.stageUnlockCount - game.stageCount)}명!`;
    if (nextId === "escape") ui.flashBanner("저 멀리 염라대왕이 기다려요", 2600, `${fmt(TUNING.stageUnlockCount)}명을 넘기면 환생해요. ${left}`);
    else if (nextId === "mars") ui.flashBanner("저 멀리 우주선이 보여요", 2600, `${fmt(TUNING.stageUnlockCount)}명을 넘기면 우주선에 타요. ${left}`);
    else ui.flashBanner(`${fmt(TUNING.stageUnlockCount)}명을 넘기면 새로운 세계가 열려요`, 2600, left);
  }
  let popped = false;
  for (const g of goals) {
    if (g.done || game.count < g.count) continue;
    g.done = true;
    popped = true;
    world.clearGoal(g.kind);
    sfx.milestone();
    ui.milestone(g.kind === "best" ? "신기록!" : `칭호 달성: ${g.label}`);
  }
  // 초보 목표: 처음으로 N명에 닿는 순간 축하(코인은 판이 끝나면 rookieClaim으로 받는다)
  for (let i = profile.rookie; ; i++) {
    const st = rookieGoal(i);
    if (!st || game.count < st.at) break;
    if (st.at <= profile.bestCount || rookieShown.has(i)) continue;
    rookieShown.add(i);
    const show = () => {
      sfx.milestone();
      ui.milestone(`첫 ${fmt(st.at)}명 돌파! +${fmt(st.coins)}코인`);
    };
    if (popped) setTimeout(show, 900);
    else show();
    popped = true;
  }
}


/** 이번 판 새치기 횟수(튜토리얼 안내 단계 표시용) */
let tutCuts = 0;

/** 의상을 입고 지나가면 방금 제친 사람이 가끔 한마디 한다. 플레이어 발밑 쪽에 띄워 앞줄을 가리지 않는다 */
function costumeChatter() {
  if (!runCostume || game.count < chatterAt || game.phase !== "playing" || game.perkOffer) return;
  chatterAt = game.count + 12 + Math.floor(Math.random() * 10);
  const lines = runCostume.chatter.filter((l) => l !== chatterLast);
  chatterLast = lines[Math.floor(Math.random() * lines.length)];
  const rest = world.restScreen(0);
  ui.bubble(chatterLast, rest.x, Math.min(0.9, rest.y + 0.06), 1300);
}

function onGameEvent(e: GameEvent) {
  const ps = world.playerScreen();
  switch (e.type) {
    case "cut": {
      tutCuts++;
      // 문구는 착지한 플레이어 머리 위에 띄운다. 카메라가 따라온 뒤의 화면 좌표라 앞사람·눈치 바를 가리지 않는다
      const land = world.restScreen(1.75);
      const streak = game.perfectStreak;
      haptic("basicWeak"); // 틈으로 옮길 때마다 약하게
      sfx.cut(streak);
      const comboUp = e.perfect && TUNING.comboSteps.some((c) => c.streak === streak);
      if (e.perfect) {
        // 배율 문구는 화면을 가려 띄우지 않는다. 배율이 오르는 순간은 소리로만 알린다
        sfx.perfect(streak);
        if (comboUp) sfx.combo();
        // 연속 Perfect는 누적 횟수를 붙인다(Perfect! 2, Perfect! 3 …)
        ui.floatText(streak >= 2 ? `Perfect! ${streak}` : "Perfect!", land.x, land.y, "perfect");
      } else {
        ui.floatText(`+${Math.floor(e.gained)}`, land.x, land.y);
      }
      if (!e.perfect && lastMult > 1) ui.floatText("콤보 끊김", land.x, land.y - (e.nearMiss ? 0.13 : 0.06), "broken");
      lastMult = e.mult;
      // 손맛: Perfect는 화면만 아주 잠깐 멈추고, 간발은 화면만 잠깐 느려진다(규칙 시간은 그대로 흐른다)
      if (e.perfect) hitstopT = Math.max(hitstopT, TUNING.hitstopSec);
      if (e.nearMiss) {
        visSlowT = Math.max(visSlowT, TUNING.nearMissSlowSec);
        sfx.nearMiss();
        ui.floatText(`간발! +${TUNING.nearMissBonus}`, land.x, land.y - 0.07, "near");
      }
      if (e.perfect && TUNING.perfectMilestones.includes(streak)) {
        // 연속 Perfect 축하는 화면을 가려 문구 없이 소리로만 알린다
        sfx.milestone();
      }
      checkGoals();
      costumeChatter();
      break;
    }
    case "guestMet":
      // 새치기 도감: 처음 만난 손님만 알린다(기록은 판이 끝날 때 판 결과와 함께 반영된다)
      if (e.first) {
        newGuests.push(e.guest);
        sfx.milestone();
        haptic("success");
        ui.guestFound(e.guest);
      }
      track("guest_met", { guest: e.guest, first: e.first, count: game.count });
      break;
    case "oops": {
      // 초보 도움: 보는 쪽으로 가려다 헛걸음으로 되돌아오고, 그 사람이 보는 쪽과 눌러야 할 쪽을 알려 준다
      hapticLong();
      sfx.ignored();
      world.nudge(e.side);
      const look = e.side === "left" ? "왼쪽" : "오른쪽";
      const go = e.side === "left" ? "오른쪽" : "왼쪽";
      const p = world.project(e.by.slot, 2.0);
      const bubble = ui.bubble("어딜 보고 있게요~?", p.x, p.y, OOPS_TIP_MS);
      const closeBanner = ui.flashBanner(`앗, 이 사람은 ${look}을 봐요!`, OOPS_TIP_MS, `${go}을 눌러요 · ${game.rookieSafe ? `${TUNING.rookie.safeUntil}명까지는 되돌려 줘요` : e.left > 0 ? `도움 ${e.left}번 남음` : "다음부터는 들켜요"}`);
      closeOopsTip = () => {
        closeBanner();
        bubble.remove();
      };
      if (game.rookieSafe) rookieNote = true;
      track("oops", { count: game.count, left: e.left, free: e.free });
      break;
    }
    case "oopsNunchi":
      hapticLong();
      sfx.ignored();
      closeOopsTip = ui.flashBanner("눈치 바가 가득 찼어요!", OOPS_TIP_MS, "이번 한 번만 봐줄게요 · 다음 틈으로 가요");
      track("oops_nunchi", { count: game.count });
      break;
    case "tapIgnored":
      sfx.ignored();
      if (e.side !== "center") world.nudge(e.side);
      break;
    case "stageClear":
      onStageClear(e.from, e.to);
      break;
    case "stageStart": {
      ui.updatePerks(game.perks, game.spentPerks);
      if (e.movedPerks > 0)
        setTimeout(() => ui.toast(e.stage.id === "underworld" ? "📱 → 🌫️ 폰 대신 저승 안개가 짙어졌어요" : "🌫️ → 📱 저승 안개 대신 폰 삼매경이 돌아왔어요", 2600), 1400);
      setupGoals();
      break;
    }
    case "rushStart":
      rushFrom = game.rushCount;
      hapticRush("start");
      sfx.rushStart();
      if (e.kind === "phoenix") {
        // 게임 오버로 멎은 음악을 다시 튼다
        bgm.setStage(game.stage.id);
        bgm.play(false);
      }
      bgm.setRush(true);
      if (e.kind === "combo") ui.showBanner(`Perfect ${game.comboRushStreak}연속! 황금 질주`, `${e.duration}초 동안 좌우를 마구 연타하세요!`, true, true);
      else if (e.kind === "perfect") ui.showBanner(`퍼펙트맨! Perfect ${game.perfectManStreak}연속`, `${e.duration}초 황금 질주, 좌우를 마구 연타하세요!`, true, true);
      else if (e.kind === "phoenix") ui.showBanner("황금 질주!", "좌우를 마구 연타하세요!", true, true);
      else if (e.kind === "rainbow") ui.showBanner("무지개 질주! 점수 2배", "좌우를 마구 연타하세요!", true, true, false, true);
      else ui.showBanner("황금 티켓! 질주 모드", "좌우를 마구 연타하세요!", true, true);
      ui.speedLines(true, e.kind === "rainbow");
      break;
    case "rushBlast":
      sfx.blast(game.rushCount - rushFrom - 1);
      checkGoals();
      break;
    case "pickpocket": {
      // 코인은 model.ts의 pickpocket 작업이 지금 가진 코인으로 다시 계산한다(서버도 같은 규칙으로 확정)
      const r = act({ t: "pickpocket" });
      const stolen = r.ok ? -r.coins : 0;
      runStolen += stolen;
      sfx.ignored();
      const at = world.restScreen(1.75);
      ui.floatText(stolen > 0 ? `소매치기! -${fmt(stolen)}코인` : "소매치기! 지갑이 비어 있었어요", at.x, Math.max(0.12, at.y - 0.12), "stolen");
      track("pickpocket", { stolen, count: game.count });
      break;
    }
    case "rainbowTicket":
      // 문구 없이 소리와 HUD 티켓 칸으로 알린다(앞사람을 가리지 않게)
      sfx.milestone();
      break;
    case "rushEnd": {
      bgm.setRush(false);
      ui.hideBanner();
      ui.speedLines(false);
      // 질주 결산: 이번 질주로 제친 인원을 플레이어 머리 위에 크게(무지개 질주는 점수 2배라 ×2를 붙인다)
      const n = game.rushCount - rushFrom;
      if (n > 0 && game.phase !== "over") {
        const at = world.restScreen(1.75);
        const x2 = game.rushKind === "rainbow" && TUNING.rainbowRushPointMult > 1 ? ` ×${TUNING.rainbowRushPointMult}` : "";
        ui.floatText(`+${fmt(n)}명!${x2}`, at.x, Math.max(0.16, at.y - 0.04), "rush-total", 1200);
        sfx.rushFinish();
        hapticRush("end");
      }
      break;
    }
    case "cutterIn": {
      sfx.ignored();
      const p = world.project(e.person.slot, 2.0);
      ui.floatText("새치기!", p.x, p.y, "broken");
      break;
    }
    case "cutterFling": {
      if (game.phase === "over") break;
      sfx.nearMiss();
      const ps2 = world.playerScreen();
      ui.floatText("저리 가요!", ps2.x, ps2.y - 0.1, "near");
      break;
    }
    case "cutterCaught": {
      bgm.gameOver();
      sfx.caught();
      slowT = 0.7;
      const p = world.project(e.by.slot, 2.0);
      followBubble = { el: ui.bubble(e.line, p.x, p.y, 2300), slot: e.by.slot };
      scheduleGameOver(1800);
      break;
    }
    case "caught": {
      haptic("error");
      bgm.gameOver();
      sfx.caught();
      slowT = 0.7;
      const p = world.project(e.by.slot, 2.0);
      // 카메라가 붙잡히는 플레이어를 따라가도 말풍선은 판정자 머리 위에 붙어 있게 한다
      followBubble = { el: ui.bubble(e.line, p.x, p.y, 2300), slot: e.by.slot };
      // 화난 표정과 말풍선을 충분히 보여 준 뒤 팝업을 띄운다
      scheduleGameOver(1800);
      break;
    }
    case "closed": {
      haptic("error");
      bgm.gameOver();
      sfx.caught();
      ui.deadline(null);
      ui.showBanner("마감!", "10초 안에 새치기하지 못했어요");
      setTimeout(() => {
        ui.hideBanner();
        finishOver();
      }, 1300);
      break;
    }
    case "nunchiOver": {
      haptic("error");
      bgm.gameOver();
      sfx.caught();
      slowT = 0.5;
      ui.bubble(e.line, ps.x, ps.y + 0.02, 2300);
      scheduleGameOver(1800);
      break;
    }
    case "pardon": {
      sfx.aegyo();
      const ms = Math.round(e.duration * 1000) + 300;
      // 새치기당한 사람은 이미 제쳐져 플레이어 바로 뒤(화면 아래 끝)에 있다. 말풍선은 플레이어 발밑 쪽에 띄운다
      const lines = runCostume?.pardon ?? PARDON_LINES;
      const line = lines[Math.floor(Math.random() * lines.length)];
      const rest = world.restScreen(0);
      ui.bubble(line, rest.x, Math.min(0.9, rest.y + 0.06), ms);
      if (e.kind === "panda") {
        ui.floatText("🐼 판다 애교!", ps.x, ps.y - 0.12, "perfect");
      } else if (e.kind === "perk") {
        ui.floatText("💕 비상 애교!", ps.x, ps.y - 0.12, "perfect");
        ui.updatePerks(game.perks, game.spentPerks); // 다 쓴 비상 애교는 흐리게 남긴다
      } else {
        act({ t: "itemUse" });
        ui.floatText("💕 애교부리기!", ps.x, ps.y - 0.12, "perfect");
      }
      track("pardon", { kind: e.kind, count: game.count });
      break;
    }
    case "phoenix":
      // 피닉스의 주인: 들킨 장면이 끝나고 불기둥 속에서 되살아난다. 이 시간이 지나면 rushStart가 온다
      slowT = 0;
      followBubble?.el.remove();
      followBubble = null;
      haptic("confetti");
      sfx.phoenix();
      ui.deadline(null);
      ui.showBanner("피닉스 부활!");
      track("phoenix", { reason: e.reason, count: game.count });
      break;
    case "phoenixReady":
      sfx.combo();
      ui.floatText("🔥 다시 부활할 수 있어요!", ps.x, ps.y - 0.12, "perfect");
      break;
    case "nunchiSaved":
      sfx.aegyo();
      ui.floatText("🙈 모르쇠!", ps.x, ps.y - 0.12, "perfect");
      ui.updatePerks(game.perks, game.spentPerks); // 다 쓴 모르쇠는 흐리게 남긴다
      track("perk_dodge", { count: game.count });
      break;
    case "skillReady":
      sfx.combo();
      // 어깨빵은 화면을 가려 문구 없이 스킬 버튼이 뜨는 것으로 알린다
      if (e.skill !== "shove") ui.floatText("파랑새 마법 준비!", ps.x, ps.y - 0.12, "perfect");
      break;
    case "skillCancel":
      ui.floatText("어깨빵이 사라졌어요", ps.x, ps.y - 0.12, "broken");
      break;
    case "skillShove": {
      sfx.rushStart();
      // 문구는 띄우지 않는다: 앞에 줄 선 사람들 얼굴을 가린다. 돌진 연출과 소리로만 알린다
      if (e.perfect) {
        // 두목 어깨빵(늘)과 틈이 생긴 직후의 건달 어깨빵은 Perfect 새치기로 친다: 착지한 머리 위에 Perfect만 짧게
        const land = world.restScreen(1.75);
        sfx.perfect(game.perfectStreak);
        if (TUNING.comboSteps.some((c) => c.streak === game.perfectStreak)) sfx.combo();
        ui.floatText(game.perfectStreak >= 2 ? `Perfect! ${game.perfectStreak}` : "Perfect!", land.x, land.y, "perfect");
        hitstopT = Math.max(hitstopT, TUNING.hitstopSec);
        lastMult = e.mult ?? lastMult;
      }
      track("skill", { kind: e.boss ? "bossShove" : "shove", passed: e.passed.length });
      checkGoals();
      break;
    }
    case "skillBird":
      sfx.perfect(3);
      ui.floatText("파랑새 마법! 다들 새를 봐요", ps.x, ps.y - 0.14, "perfect");
      track("skill", { kind: "bird", turned: e.turned.length });
      break;
    case "perkOffer":
      sfx.combo();
      ui.perkOffer(e.offer, game.perks, e.duration, e.round, e.of);
      break;
    case "perkPick":
      ui.perkPick(e.side);
      ui.updatePerks(game.perks, game.spentPerks);
      if (e.perk) {
        sfx.milestone();
      }
      track("perk_pick", { perk: e.perk ?? "", level: e.level, count: game.count });
      break;
    case "themeChange":
      // 멈추지 않고 바로 다음 테마 줄로 이어진다. 안내는 화면 위쪽에 잠깐만 띄운다
      sfx.arrival();
      ui.arrival(e.prev.arrivalTitle, e.prev.arrivalGoods, e.timeChanged ? `${e.theme.name} · ${TIME_LABEL[e.time]}` : e.theme.name);
      track("line_arrival", { theme: e.prev.id, count: game.count });
      break;
  }
}

const TIME_LABEL = { day: "다시 아침이에요", dusk: "노을 지는 저녁", night: "밤이 됐어요" } as const;

// ───────── 입력: 화면 좌/우 절반 전체가 터치 영역 ─────────

let rulesOpen = false;

/** 이만큼 넘게 화면이 멈췄으면(ms) 그동안 쌓인 입력은 화면에 보인 상황과 어긋나므로 버린다 */
const STALL_MS = 100;
let lastFrameAt = performance.now();
let dropInputBefore = 0;

function stale(ts: number): boolean {
  const now = performance.now();
  // 마지막 프레임 뒤로 오래 멈춰 있었거나(지금 막 멈춤에서 풀림), 입력이 멈춤 동안 만들어졌으면 무시
  if (now - lastFrameAt > STALL_MS || ts < dropInputBefore) {
    game.clearBuffer();
    return true;
  }
  return false;
}

function tap(side: Side) {
  if (stx) {
    if (stx.to.id === "mars") return; // 시네마컷은 건너뛰기 버튼으로만 넘긴다(연타하다 놓치지 않게)
    // 전환 연출: 이미 연 세계면 부딪힌 뒤 눌러 검은 화면으로 건너뛴다
    if (stx.skippable && stx.t > STX.hit + stx.d && stx.t < STX.dark + stx.d) stx.t = STX.dark + stx.d;
    // 이미 지구 탈출을 연 사람은 염라대왕 대사도 눌러 건너뛴다
    else if (stx.skippable && stx.d > 0 && stx.t < STX.dark + stx.d) stx.t = STX.dark + stx.d;
    return;
  }
  // 지구 탈출 첫 장면(우주선 → 줄)은 누르면 건너뛴다
  if (stageWait && world.flying) world.skipFly();
  if (screen === "play" && skipGameOver()) return;
  if (screen !== "play" || paused || countT > 0 || rulesOpen || stageWait) return; // 카운트다운·안내·시작 대기 중 입력은 무시
  wakeFrame();
  ui.flashHint(side);
  // 틀렸다는 안내는 다시 누르는 순간 내린다(또 틀리면 새로 뜬다)
  closeOopsTip?.();
  closeOopsTip = null;
  game.tap(side);
}

// 첫 터치에서 오디오를 연다(브라우저 자동재생 정책). 버튼 클릭음도 여기서.
window.addEventListener(
  "pointerdown",
  (ev) => {
    unlockAudio();
    if ((ev.target as HTMLElement).closest?.("button:not([data-skill])")) sfx.click();
  },
  { capture: true },
);
// iOS 계열 웹뷰는 누르는 순간(pointerdown)을 오디오 허용 동작으로 치지 않는다: 손을 뗄 때·클릭·키 입력에서도 연다
for (const type of ["touchend", "click", "keydown"] as const) window.addEventListener(type, () => unlockAudio(), { capture: true, passive: true });

/**
 * 가운데 버튼: 1스테이지는 스킬(건달 '어깨빵') 전용, 저승은 슬라이딩(우는 귀신 틈)·어깨빵.
 * 좌우 터치는 기다리지 않고 바로 움직인다
 */
function useSkill() {
  if (screen !== "play" || paused || countT > 0 || rulesOpen || stx || stageWait) return;
  wakeFrame();
  // 지구 탈출: 내 앞에 끼어든 새치기 NPC가 있으면 가운데 버튼은 그 NPC를 날린다(없으면 스킬)
  if (game.stage.centerAction === "fling" && game.cutter) {
    game.tapCenter();
    return;
  }
  if (game.stage.centerAction === "slide") {
    if (game.phase !== "playing" && game.phase !== "rush") return;
    game.tapCenter();
    return;
  }
  if (game.phase !== "playing" || !game.skillReady) return;
  if (game.opts.skill === "shove") {
    if (game.tapCenter() === "shove") return;
    const ps = world.playerScreen();
    ui.floatText("틈이 생기면 써요", ps.x, ps.y - 0.12, "broken");
  }
}
ui.onSkill = useSkill;
ui.onTutorialToggle = (off, stage) => {
  setTutorialOff(off, stage);
  if (screen === "play" && game.stage.id === stage) {
    world.setHints(!off);
    if (off) ui.showTutorial(false);
  }
};

// ───────── 스테이지 클리어 → 다음 세계(유모차 연출) ─────────

/** 전환 연출 진행: t초, swapped: 새 세계 줄로 바꿨는지 */
let stx: { t: number; swapped: boolean; to: StageDef; skippable: boolean; d: number; stopTalk: () => void } | null = null;
/** 전환 시각(초): 부딪힘 → 검은 화면 → 새 줄로 교체 → 밝아짐 → 이름 카드 끝 */
const STX = { hit: 1.2, dark: 2.0, swap: 2.2, light: 2.4 } as const;
/** 세계 이름 카드가 떠 있는 시간(Ui.stageCard·CSS stageTitle과 같게) */
const STAGE_CARD_SEC = 4;

function onStageClear(from: StageDef, to: StageDef | null) {
  sfx.milestone();
  track("stage_clear", { stage: from.id, count: game.count });
  if (!to) {
    // 마지막 세계: 배너만 띄우고 그대로 이어 간다(보상 없음)
    ui.milestone(from.id === "mars" ? "화성 기지 입장 성공!" : `${from.name} ${fmt(TUNING.stageLength)}명 돌파!`);
    return;
  }
  bgm.setRush(false);
  bgm.stop(1.2);
  ui.hideBanner();
  ui.speedLines(false);
  ui.showTutorial(false);
  ui.perkPick(null);
  const first = !profile.unlockedStages.includes(to.id);
  ui.flashBanner(`${fmt(TUNING.stageLength)}명 돌파!`, 1500, !first ? "" : to.id === "escape" ? "드디어 염라대왕 앞이에요" : to.id === "mars" ? "드디어 우주선에 탈 차례예요" : "…어? 저쪽에서 뭔가 와요");
  // 이미 저승을 연 사람은 부딪힌 뒤 화면을 누르면 건너뛸 수 있다
  // 저승 → 지구 탈출: 염라대왕과 대사를 주고받는 동안 부딪힘(환생 빛)·검은 화면을 늦춘다
  // 지구 탈출 → 화성: 시네마컷이 끝난 뒤에 검은 화면·새 줄로 이어진다
  const d = to.id === "escape" ? REBIRTH_TALK_SEC : to.id === "mars" ? TRIP_AT + TRIP_SEC - STX.dark : 0;
  stx = { t: 0, swapped: false, to, skippable: profile.unlockedStages.includes(to.id), d, stopTalk: to.id === "escape" ? yeomraTalk() : () => {} };
}

/** 1,000명을 넘기고 이만큼 기뻐한 뒤(초) 화면이 어두워졌다가 시네마컷이 시작된다 */
const TRIP_AT = 1.8;
const TRIP_SFX = { door: sfx.shipDoor, launch: sfx.shipLaunch, twinkle: sfx.twinkle, landing: sfx.shipLanding } as const;

/** 우주선 시네마컷: 어두워짐 → 시작 → 시각에 맞춰 자막·소리. from~to는 이번 프레임에 지난 전환 시각(초) */
function updateTrip(from: number, to: number) {
  if (from < TRIP_AT - 0.25 && to >= TRIP_AT - 0.25) ui.fade(true);
  if (from < TRIP_AT && to >= TRIP_AT) {
    world.startTrip();
    ui.cinema(() => {
      // 건너뛰기: 검은 화면으로 바로 간다
      if (stx && stx.t < STX.dark + stx.d) stx.t = STX.dark + stx.d - 0.001;
    });
    ui.fade(false);
  }
  const a = from - TRIP_AT;
  const b = to - TRIP_AT;
  for (const [t, text] of TRIP_CAPTIONS) if (a < t && b >= t) ui.cineText(text);
  for (const [t, name] of TRIP_SOUNDS) if (a < t && b >= t) TRIP_SFX[name]();
}

function updateStageTransition(dt: number) {
  if (!stx) return;
  const prev = stx.t - stx.d;
  stx.t += dt;
  const trip = stx.to.id === "mars";
  if (trip && stx.t < STX.dark + stx.d) updateTrip(stx.t - dt, stx.t);
  const t = stx.t - stx.d;
  if (!trip && prev < STX.hit && t >= STX.hit) {
    sfx.caught();
    ui.flash();
  }
  if (prev < STX.dark && t >= STX.dark) {
    ui.fade(true);
    stx.stopTalk();
  }
  if (!stx.swapped && t >= STX.swap) {
    stx.swapped = true;
    ui.cinema(null);
    game.enterNextStage();
  }
  if (prev < STX.light && t >= STX.light) {
    ui.fade(false);
    // 지구 탈출: 첫 장면 화면 위쪽에 우주선이 보이므로 이름 카드는 아래쪽(길 위)에 띄운다
    ui.stageCard(`스테이지${stx.to.order} : ${stx.to.name}`, stx.to.subtitle, stx.to.id === "escape" || trip);
  }
  if (t >= TUNING.stageTransitionSec) {
    stx.stopTalk();
    const to = stx.to;
    const firstTime = !stx.skippable;
    stx = null;
    // 새 세계: 튜토리얼 안내 → 짧은 카운트다운(2초) 뒤 시작. 그 사이 플레이어가 억울해하는 혼잣말을 한다
    const tut = stageTutorial(to.id);
    world.setHints(tut);
    // 지구 탈출: 속보 전광판과 하늘의 운석을 가리지 않게 안내 카드는 '시작하기'를 누른 뒤에 띄운다
    const news = to.id === "escape" || to.id === "mars";
    ui.showTutorial(tut && game.inTutorial && !news, to.id);
    // 바로 3·2·1을 세지 않는다: 안내·대사를 다 읽고 '시작하기'를 누르면 센다
    stageWait = true;
    // 지구 탈출은 첫 장면(우주선 → 줄)이 끝난 뒤에 속보 대사를 시작한다
    let stopLines = to.id === "underworld" ? arrivalLines() : () => {};
    const go = () => {
      if (!stageWait) return;
      stageWait = false;
      stopLines();
      world.watchNews(false);
      if (news) ui.showTutorial(tut && game.inTutorial, to.id);
      ui.stageGo(null);
      startCountdown();
    };
    if (news) {
      // 지구 탈출: 카메라가 줄 끝 멀리 우주선에서 줄을 따라 시작 자리로 흘러온다 → 속보 전광판을 올려다보며 혼잣말 → '시작하기'.
      // 시작하기를 누르면 전광판이 하늘로 올라가 사라진다
      world.flyIn(() => {
        if (!stageWait || game.stage.id !== to.id) return;
        world.watchNews(true);
        stopLines = newsLines();
        setTimeout(() => {
          if (stageWait) ui.stageGo(go);
        }, NEWS_GO_MS);
      });
    } else {
      ui.stageGo(go);
    }
    // 처음 저승에 온 판: 다음 판부터 처음 화면에서 세계를 고를 수 있다고 알린다(세계 이름 카드가 사라진 뒤에 띄워 겹치지 않게)
    const cardLeftMs = Math.max(0, (STX.light + STAGE_CARD_SEC - TUNING.stageTransitionSec) * 1000);
    if (firstTime) setTimeout(() => ui.flashBanner("스테이지 선택이 열렸어요", 3600, "다음 판부터 처음 화면에서 세계를 골라 시작할 수 있어요", "under-tut"), cardLeftMs + 200);
  }
}

/** 염라대왕 앞: 천 명을 새치기한 망자와 염라대왕이 대사를 주고받다가 환생시켜 준다(REBIRTH_TALK_SEC 안에 끝난다) */
const YEOMRA_TALKS: ["king" | "me", string][][] = [
  [
    ["king", "멈춰라! 저승 줄에서까지 천 명을 새치기했느냐?"],
    ["me", "그, 그게… 빨리 환생하고 싶어서요 ㅠㅠ"],
    ["king", "허허, 괘씸하지만 그 배짱은 마음에 드는구나"],
    ["king", "소원대로 당장 환생시켜 주마! 지구로 가거라!"],
    ["me", "정말요?! 감사합니다!"],
  ],
  [
    ["king", "네 이놈! 줄을 이렇게 거슬러 온 망자는 처음이다"],
    ["me", "유모차에 치여서 억울하게 왔다고요!"],
    ["king", "흠… 명부를 보니 아직 갈 때가 아니로구나"],
    ["king", "좋다, 다시 태어나게 해 주마. 이번엔 줄 잘 서거라!"],
    ["me", "네! (아마도요…)"],
  ],
];
/** 대사 시각(초)과 말풍선 시간(ms) */
const TALK_AT = [0.5, 1.5, 2.5, 3.4, 4.3];
function yeomraTalk(): () => void {
  const lines = YEOMRA_TALKS[Math.floor(Math.random() * YEOMRA_TALKS.length)];
  const els: HTMLElement[] = [];
  const timers = lines.map(([who, text], i) =>
    setTimeout(() => {
      if (screen !== "play") return;
      for (const e of els.splice(0)) e.remove();
      const ms = i === lines.length - 1 ? 1800 : (TALK_AT[i + 1] - TALK_AT[i]) * 1000 + 80;
      if (who === "me") {
        const p = world.headScreen(1.7);
        els.push(ui.sayMe(text, p.x, p.y, ms));
      } else {
        const p = world.yeomraScreen() ?? { x: 0.5, y: 0.22 };
        els.push(ui.sayKing(text, p.x, p.y, ms));
      }
    }, TALK_AT[i] * 1000),
  );
  return () => {
    for (const t of timers) clearTimeout(t);
    for (const e of els.splice(0)) e.remove();
  };
}

/** 저승에 떨어진 플레이어의 혼잣말: 유모차에 치여 왔다는 걸 깨닫고 억울해한다(두 마디) */
const ARRIVAL_LINES: [string, string][] = [
  ["어라…? 여기 저승이에요?!", "유모차에 치여서 왔다고요? 억울해요 ㅠㅠ"],
  ["유모차한테 치여서 저승이라니…", "새치기 좀 했다고 이건 너무하잖아요!"],
  ["잠깐만요, 줄 서 있었을 뿐인데!", "유모차가 이렇게 셀 줄 누가 알았냐고요 ㅠㅠ"],
  ["저 아직 1,000명밖에 안 제쳤는데…", "유모차 때문에 저승 줄이라니, 억울해!"],
];
/** 첫 마디 → 둘째 마디(시작하기를 누를 때까지 남는다). 돌려준 함수로 말풍선을 지운다 */
function arrivalLines(): () => void {
  const [a, b] = ARRIVAL_LINES[Math.floor(Math.random() * ARRIVAL_LINES.length)];
  let el: HTMLElement | null = null;
  const say = (text: string, ms: number) => {
    if (screen !== "play" || game.stage.id !== "underworld") return;
    el?.remove();
    // 플레이어 머리 바로 위. 기다리는 동안 안내 카드는 화면 위로 올라가 있어 플레이어가 가려지지 않는다
    const head = world.restScreen(1.55);
    el = ui.sayMe(text, head.x, head.y, ms);
  };
  say(a, 1800);
  const t = setTimeout(() => say(b, 600000), 1900);
  return () => {
    clearTimeout(t);
    el?.remove();
  };
}

/** 환생해 지구로 돌아온 플레이어: TV 속보로 운석 소식을 보고 놀란다(두 마디) */
const NEWS_LINES: [string, string][] = [
  ["환생했더니… 지구 멸망이라고요?!", "우주선 타는 줄이라도 서야겠어요!"],
  ["속보…? 운석이 지구로 온다고요?", "겨우 살아 돌아왔는데 이건 아니잖아요 ㅠㅠ"],
  ["저 하늘에 저게… 운석이에요?!", "탈출 우주선 줄, 이번에도 새치기다!"],
];
/** 화성에 내린 플레이어: 기지 정원 안내를 보고 놀란다(두 마디) */
const MARS_LINES: [string, string][] = [
  ["화성까지 왔는데 또 줄이에요?!", "정원이 1,000명뿐이라니, 새치기해야겠어요!"],
  ["기지에 1,000명만 들어간다고요?", "여기 남으면 숨도 못 쉬는데… 앞으로 가자!"],
  ["7개월을 날아왔는데 대기 2,000명?!", "미안해요 여러분, 저 먼저 들어갈게요!"],
];
/** 시작 자리에 와서 속보를 본 뒤 '시작하기'가 뜨기까지(ms): 혼잣말 두 마디가 나온 뒤 */
const NEWS_GO_MS = 4300; // 둘째 대사(3.2초)를 읽을 틈을 두고 시작하기를 띄운다
function newsLines(): () => void {
  const st = game.stage.id;
  const list = st === "mars" ? MARS_LINES : NEWS_LINES;
  const [a, b] = list[Math.floor(Math.random() * list.length)];
  let el: HTMLElement | null = null;
  const say = (text: string, ms: number) => {
    if (screen !== "play" || game.stage.id !== st) return;
    el?.remove();
    const head = world.restScreen(1.55);
    el = ui.sayMe(text, head.x, head.y, ms);
  };
  // 속보를 잠깐 본 뒤에 말한다
  const t1 = setTimeout(() => say(a, 2200), 900);
  const t2 = setTimeout(() => say(b, 600000), 3200);
  return () => {
    clearTimeout(t1);
    clearTimeout(t2);
    el?.remove();
  };
}

/** 새 세계에 내려와 '시작하기'를 기다리는 중(이때는 화면 터치로 시작하지 않는다) */
let stageWait = false;

function press(side: Side) {
  tap(side);
}
canvas.addEventListener("pointerdown", (ev) => {
  ev.preventDefault();
  if (stale(ev.timeStamp)) return;
  const r = canvas.getBoundingClientRect();
  press(ev.clientX - r.left < r.width / 2 ? "left" : "right");
});
window.addEventListener("keydown", (ev) => {
  if (ev.repeat || stale(ev.timeStamp)) return;
  if (ev.key === "ArrowLeft" || ev.key === "a") press("left");
  if (ev.key === "ArrowRight" || ev.key === "d") press("right");
  if (ev.key === "ArrowUp" || ev.key === "w" || ev.key === " ") useSkill();
});

// ───────── 화면 흐름 ─────────

/** 타이틀·결과: 패널 위 빈 곳을 재서 플레이어가 그 안에 서 있게 카메라를 맞춘다 */
function frameShowcase() {
  const vh = window.innerHeight;
  const card = document.querySelector<HTMLElement>("#ui .screen .card");
  if (!card || !vh) return;
  // 출석·목표 칩 줄이 있으면 그 아래부터(칩이 머리를 가리지 않게)
  const above = document.querySelector<HTMLElement>("#ui .screen .ret-row");
  const top = above ? above.getBoundingClientRect().bottom + 6 : Math.max(24, vh * 0.05);
  const bottom = card.getBoundingClientRect().top - 2;
  // 빈 곳이 좁으면 머리가 문구에 조금 겹치더라도 최소 높이는 지킨다(높이가 계단처럼 튀지 않게)
  const h = Math.max(bottom - top, 100);
  world.setShowcaseFrame(Math.max(0, (bottom - h) / vh), bottom / vh);
}

function showTitle() {
  screen = "title";
  wardrobeOpen = false;
  bgm.playTitle();
  newGame();
  world.showcase("title");
  ui.showHud(false);
  ui.showTutorial(false);
  ui.hideBanner();
  preloadAd(AD_IDS.rewardedItem);
  ui.title({
    onGoalsOpen: (view) => track(view === "streak" ? "streak_sheet_open" : "goal_sheet_open", { streak: profile.streak.count }),
    muted: isMuted(),
    onToggleMute: () => {
      setMuted(!isMuted());
      return isMuted();
    },
    onStart: () => startPlay(),
    onRank: () => void openRank(),
    onSelect: (id) => {
      if (profile.selected !== id) {
        act({ t: "select", character: id });
        world.setPlayerSkin(id);
      }
    },
    onPreview: (id) => world.setPlayerSkin(id),
    onBuy: (id) => {
      const c = CHARACTERS.find((x) => x.id === id);
      if (!c || profile.unlocked.includes(id) || profile.coins < c.price) return;
      if (!act({ t: "buy", kind: "character", item: id }).ok) return;
      world.setPlayerSkin(id);
      haptic("success");
      track("character_unlock", { id, via: "coin" });
    },
    onSelectStage: (id) => {
      if (profile.selectedStage !== id) {
        act({ t: "select", stage: id });
        newGame(); // 타이틀 뒤 배경도 고른 세계로
        world.showcase("title");
      }
    },
    onSelectTheme: (id) => {
      if (profile.selectedTheme !== id) {
        act({ t: "select", theme: id });
        newGame(); // 타이틀 뒤 배경도 고른 줄로
      }
    },
    onBuyTheme: (id) => {
      const t = THEMES.find((x) => x.id === id);
      if (!t || profile.unlockedThemes.includes(id) || profile.coins < t.price) return;
      if (!act({ t: "buy", kind: "theme", item: id }).ok) return;
      haptic("success");
      track("theme_unlock", { id, via: "coin" });
    },
    onLayout: frameShowcase,
    itemAd: () => adStatus(AD_IDS.rewardedItem),
    onItemAd: async () => {
      if (profile.phoneItems >= PHONE_ITEM_MAX) return;
      pauseForAd(true);
      const r = await showAd(AD_IDS.rewardedItem);
      pauseForAd(false);
      if (r.rewarded) {
        act({ t: "itemAd" });
        haptic("success");
        ui.toast("애교부리기 1개를 받았어요. 들켜도 애교로 한 번 넘어가요");
        track("item_ad", { items: profile.phoneItems });
      }
      ui.refreshTitle();
    },
    onWardrobe: (open) => {
      wardrobeOpen = open;
      if (open) track("wardrobe_open", { met: COSTUME_IDS.filter((id) => !!profile.guests[id]).length, owned: profile.costumes.length });
      else world.setPlayerCostume(profile.costume || null); // 입어 보기만 한 옷은 벗긴다
    },
    onPreviewCostume: (id) => world.setPlayerCostume(id, true),
    onBuyCostume: (id) => {
      if (!act({ t: "buy", kind: "costume", item: id }).ok) return false;
      runCostume = costumeDef(profile.costume);
      world.setPlayerCostume(id, true);
      haptic("success");
      track("costume_buy", { id });
      return true;
    },
    onWearCostume: (id) => {
      if (profile.costume === (id ?? "")) return;
      if (!act({ t: "select", costume: id ?? "" }).ok) return;
      runCostume = costumeDef(profile.costume);
      world.setPlayerCostume(id, true);
      track("costume_wear", { id: id ?? "none" });
    },
    onItemBuy: () => {
      if (profile.phoneItems >= PHONE_ITEM_MAX || profile.coins < PHONE_ITEM_PRICE) return;
      if (!act({ t: "buy", kind: "item" }).ok) return;
      haptic("success");
      track("item_buy", { items: profile.phoneItems });
    },
  });
}

/** 이 세계에서 튜토리얼 안내를 할지. 저승은 따로 가르칠 규칙(tutorialCuts)이 있을 때만 */
function stageTutorial(st: StageId): boolean {
  if (isTutorialOff(st)) return false;
  return st === "queue" || stageDef(st).rules.tutorialCuts > 0;
}

/** quick: 결과 화면 '다시 하기'. 튜토리얼이 없는 판은 카운트다운을 retryCountSec초로 줄인다 */
function startPlay(quick = false) {
  bgm.stop(0.9); // 처음 화면 곡을 서서히 줄인다(게임 곡은 카운트다운이 끝나면 시작)
  ui.closeScreen();
  newGame();
  const jump = import.meta.env.DEV && devJump;
  if (jump) {
    // 개발 모드 시험: 1스테이지 999명을 새치기한 상태로 시작한다. 틈 하나만 지나면 유모차 전환 → 저승
    game.count = game.stageCount = typeof devJump === "number" ? devJump : TUNING.stageLength - 1;
    devJump = false;
    for (const g of goals) g.done = g.count <= game.count;
  }
  world.showcase(null);
  screen = "play";
  lastMult = 1;
  ui.speedLines(false);
  ui.showHud(true);
  const st = game.stage.id;
  const tut = !jump && stageTutorial(st);
  world.setHints(tut);
  tutCuts = 0;
  ui.showTutorial(tut, st); // 처음 틈들을 안내하는 동안 남긴다
  preloadAd(AD_IDS.rewardedContinue);
  preloadAd(AD_IDS.rewardedDouble);
  const today = todayKst();
  track("game_start", {
    character: profile.selected,
    mode,
    items: profile.phoneItems,
    stage: game.stage.id,
    best: profile.bestCount,
    runsToday: profile.goals.date === today ? profile.goals.runs : 0,
    streak: profile.streak.count,
  });
  if (!profile.seenRules) {
    // 첫 게임: 규칙을 먼저 보여 주고, 확인하면 카운트다운
    rulesOpen = true;
    ui.rulesSheet(() => {
      rulesOpen = false;
      act({ t: "seenRules" });
      if (screen === "play") startCountdown();
    });
    return;
  }
  if (quick && !tut) startCountdown(TUNING.retryCountSec, true);
  else startCountdown();
}

/** 3·2·1 → 시작! 직후 첫 틈이 생긴다(새 세계에 내려왔을 때는 1초) */
function startCountdown(sec = COUNT_SEC, ready = false, resume = false) {
  countT = sec;
  countResume = resume;
  ui.countdown(Math.ceil(sec), ready ? "준비" : undefined);
  sfx.countdown(Math.ceil(sec));
}

function updateCountdown(dt: number) {
  if (countT <= 0) return;
  const before = Math.ceil(countT);
  countT -= dt;
  const now = Math.ceil(countT);
  if (countT <= 0) {
    countT = 0;
    ui.countdown(0);
    sfx.countdown(0);
    // 첫 틈은 "시작!" 글자가 위로 날아간 뒤(0.4초) 생긴다. 10초 마감은 시작 시점부터 그대로 센다
    if (screen === "play") {
      game.start(0.4);
      if (!countResume) {
        bgm.setRush(false);
        bgm.setProgress(0);
      }
      bgm.setStage(game.stage.id);
      bgm.play(!countResume);
    }
  } else if (now !== before) {
    ui.countdown(now);
    sfx.countdown(now);
  }
}

function showGameOver() {
  if (screen !== "play") return;
  screen = "over";
  ui.showTutorial(false);
  const canContinue = !game.revived && isAdReady(AD_IDS.rewardedContinue);
  ui.gameOver({
    title:
      game.overReason === "ghost"
        ? "우는 귀신에게 들켰어요!"
        : game.overReason === "slideCaught"
          ? "발목을 잡혔어요!"
          : game.overReason === "cutter"
            ? "새치기를 못 막았어요!"
            : game.overReason === "caught"
            ? "들켰어요!"
            : game.overReason === "closed"
              ? "줄이 마감됐어요!"
              : "따라잡혔어요!",
    line: game.overLine,
    tip:
      game.overReason === "ghost"
        ? "우는 귀신 뒤 틈은 가운데 버튼으로 미끄러져 지나가요."
        : game.overReason === "slideCaught"
          ? "가운데 버튼은 우는 귀신 뒤 틈에서만 써요. 보통 틈은 보는 쪽 반대편으로!"
          : game.overReason === "cutter"
          ? "누가 내 앞에 끼어들면 먼저 가운데 버튼으로 날린 뒤 다음 틈으로 가요."
          : game.overReason === "caught" && !game.opts.phonePardon
        ? `💕 애교부리기가 있으면 들켜도 한 번 넘어가요. 처음 화면에서 ${PHONE_ITEM_PRICE}코인으로 준비할 수 있어요.`
        : undefined,
    why: overWhy(),
    gap: overGapLine(),
    canContinue,
    onRetry: quickRetry,
    onContinue: async () => {
      pauseForAd(true);
      const r = await showAd(AD_IDS.rewardedContinue);
      pauseForAd(false);
      if (r.rewarded && game.revive()) {
        track("continue_ad", { count: game.count });
        ui.closeScreen();
        screen = "play";
        // 광고에서 돌아와 줄을 다시 볼 시간: 3·2·1을 센 뒤 틈이 열린다
        startCountdown(COUNT_SEC, false, true);
      } else {
        // 보상 없이 닫혔거나 광고를 못 띄웠으면 이유를 알려 주고 결과 화면으로 넘어간다(토스트라 화면을 막지 않는다)
        ui.toast(r.shown ? "광고를 끝까지 보지 않아 이어하기가 적용되지 않았어요" : "광고를 불러오지 못해 이어하기가 적용되지 않았어요", 3200);
        showResult();
      }
    },
    onGiveUp: showResult,
  });
}

/** 게임 오버 팝업: 왜 끝났는지. 보는 쪽으로 들어가 들켰으면 그 사람이 본 쪽과 들어갈 쪽을 그림으로 */
function overWhy(): { text: string; look: "left" | "right" | null } | undefined {
  const r = game.overReason;
  if (r === "caught" && game.overSide) {
    const look = game.overSide;
    const go = look === "left" ? "오른쪽" : "왼쪽";
    return { look, text: `이 사람은 ${look === "left" ? "왼쪽" : "오른쪽"}을 보고 있었어요. 보는 쪽 반대편인 ${go}으로 들어가야 해요.` };
  }
  if (r === "nunchi") return { look: null, text: "틈 앞에서 너무 오래 머뭇거려 눈치 바가 다 찼어요. 틈이 열리면 바로 들어가요." };
  if (r === "closed") return { look: null, text: "시작하고 10초 안에 첫 새치기를 해야 해요." };
  return undefined;
}

/** 광고 재생 중에는 게임과 소리를 멈춘다 */
function pauseForAd(on: boolean) {
  paused = on;
  setAudioPaused(on);
}

function summaryText(): string {
  const theme = game.stage.id === "queue" ? game.theme.name : `${game.stage.name} ${game.theme.name}`;
  const n = fmt(game.count);
  if (game.overReason === "ghost") return `${theme} 줄에서 ${n}명 새치기, 우는 귀신에게 들킴`;
  if (game.overReason === "slideCaught") return `${theme} 줄에서 ${n}명 새치기, 미끄러지다 발목 잡힘`;
  if (game.overReason === "cutter") return `${theme} 줄에서 ${n}명 새치기, 끼어든 새치기꾼을 못 막고 붙잡힘`;
  if (game.overReason === "caught" && game.overBy) {
    if (game.stage.id === "underworld") return `${theme} 줄에서 ${n}명 새치기, ${game.overBy.waitedMin}년 기다린 망자에게 들킴`;
    return `${theme} 줄에서 ${n}명 새치기, ${game.overBy.waitedMin}분 기다린 ${game.overBy.persona}에게 들킴`;
  }
  if (game.overReason === "closed") {
    return game.count > 0 ? `${theme} 줄에서 ${n}명 새치기, 머뭇거리다 줄이 마감됨` : `${theme} 줄 앞에서 머뭇거리다 줄이 마감돼서 못 들어감`;
  }
  return `${theme} 줄에서 ${n}명 새치기, 화난 사람 ${Math.max(1, game.crowd)}명에게 따라잡힘`;
}

/** 결과 화면·출석·목표·수첩 보상 한 줄 */
type RewardItem = { label: string; coins: number; kind: "streak" | "goal" | "king" | "ledger" | "rookie" };

/** 판 결과를 한 번만 반영한 값(게임 오버 팝업의 '바로 다시 하기'와 결과 화면이 같이 쓴다) */
interface Settled {
  score: number;
  prevBest: number;
  prevBestCount: number;
  best: boolean;
  coins: number;
  runId: string;
  rewards: RewardItem[];
  titleBonus: { name: string; pct: number; coins: number } | null;
  ttl: string;
  nextTitle: string;
  summary: string;
}
let settled: Settled | null = null;

/** 판 결과를 반영한다: 코인·기록(model.ts 규칙, 서버와 같음), 출석·목표·수첩 보상, 리더보드, 분석 이벤트. 같은 판에 두 번 부르면 처음 값을 돌려준다 */
function settleRun(): Settled {
  if (settled) return settled;
  const score = Math.floor(game.score);
  const prevBest = profile.bestScore;
  const prevBestCount = profile.bestCount;
  const prevTitle = titleFor(profile.bestCount).name;
  // 칭호 효과는 판을 시작할 때 가진 칭호로 정한다(model.ts의 titleBonusCoins와 같은 기준)
  const bonusPct = titleBonusPct(profile.bestCount);
  // 코인·기록 반영은 model.ts 규칙(서버와 같음). 타당성에서 떨어진 판은 코인·기록을 주지 않는다
  const run = act({
    t: "run",
    mode,
    score,
    count: game.count,
    rushCount: game.rushCount,
    playTime: game.playTime,
    linesCleared: game.linesCleared,
    perfects: game.perfects,
    rainbowRushes: game.rainbowRushes,
    perks: game.perks,
    character: runCharacter,
    startStage: game.startStage,
    stageCounts: game.allStageCounts,
    day: todayKst(),
    guests: [...game.guests],
  });
  const coins = run.ok ? run.coins : 0;
  const rewards = run.ok ? claimRetention() : [];
  const titleBonus = run.ok && bonusPct > 0 ? { name: prevTitle, pct: bonusPct, coins: coins - runCoins({ count: game.count }) } : null;
  // 신기록은 랭킹과 같은 기준(새치기 인원)으로 본다
  const best = run.ok && game.count > prevBestCount;

  const ttl = titleFor(profile.bestCount).name;
  if (ttl !== prevTitle) setTimeout(() => ui.toast(`새 칭호를 얻었어요: ${ttl}`), 300);
  const nt = nextTitle(profile.bestCount);

  // 리더보드는 새치기한 사람 수로 겨룬다(점수 아님)
  if (game.count > 0 && game.isScorePlausible()) void submitScore(game.count);
  track("game_over", {
    reason: game.overReason ?? "",
    count: game.count,
    score,
    perfects: game.perfects,
    theme: game.theme.id,
    mode,
    stage: game.stage.id,
    startStage: game.startStage,
    character: runCharacter,
    runsToday: profile.goals.date === todayKst() ? profile.goals.runs : 0,
    goalsDone: profile.goals.date === todayKst() ? goalsFor(profile.goals.date).filter((id) => goalDone(id, profile.goals)).length : 0,
    sec: Math.round(game.playTime),
  });

  // 스테이지를 넘은 판이면 '줄 기다리기 1,000명 → 저승 240명'
  const path = game.stageCounts.length ? [...game.stageCounts.map((c, i) => `${STAGES[STAGES.findIndex((st) => st.id === game.startStage) + i]?.name ?? ""} ${fmt(c)}명`), `${game.stage.name} ${fmt(game.stageCount)}명`].join(" → ") : "";
  const summary = path ? `${summaryText()}
${path}` : summaryText();
  settled = {
    score,
    prevBest,
    prevBestCount,
    best,
    coins,
    runId: run.id,
    rewards,
    titleBonus,
    ttl,
    nextTitle: nt ? `다음 칭호 ‘${nt.def.name}’까지 ${fmt(nt.left)}명` : "최고 칭호를 얻었어요",
    summary,
  };
  return settled;
}

/** 게임 오버 팝업 한 줄: 기록까지 남은 인원(아깝다), 신기록이면 늘어난 인원 */
function overGapLine(): { text: string; best: boolean } {
  const n = game.count;
  const best = profile.bestCount;
  if (best <= 0) return { text: n > 0 ? `첫 기록 ${fmt(n)}명!` : "", best: n > 0 };
  if (n > best) return { text: `신기록! 이전보다 +${fmt(n - best)}명`, best: true };
  if (n === best) return { text: "최고 기록과 같아요! 1명만 더", best: false };
  return { text: `최고 기록까지 ${fmt(best - n)}명`, best: false };
}

/** 게임 오버 팝업의 '바로 다시 하기': 결과를 반영하고 결과 화면 없이 바로 시작한다. 받은 보상은 토스트로 알린다 */
function quickRetry() {
  const s = settleRun();
  track("retry_click", { from: "over", count: game.count, gapToBest: Math.max(0, s.prevBestCount - game.count) });
  // 큰 숫자는 이 판에서 번 코인만(칭호 효과 포함). 출석·오늘의 목표·수첩 보상은 줄마다 코인을 붙여 따로 보인다
  // (예전에는 전부 더해 '지난 판 +N코인' 하나로 보여서, 새치기한 인원보다 숫자가 훨씬 커 보였다)
  const got = s.coins;
  // 왕·캐릭터 해금은 '그 밖에 N개'에 묻히지 않게 맨 앞으로(같은 무리 안에서는 원래 순서)
  const big = (r: RewardItem) => r.kind === "king" || (r.kind === "ledger" && r.label.endsWith("얻었어요"));
  const line = (r: RewardItem) => (r.coins > 0 ? `${r.label} +${fmt(r.coins)}코인` : r.label);
  const extra = [...s.rewards.filter(big), ...s.rewards.filter((r) => !big(r))].map(line);
  if (runStolen > 0) extra.push(`소매치기 -${fmt(runStolen)}코인`);
  if (got > 0 || extra.length) setTimeout(() => ui.rewardToast(got, extra), 200);
  startPlay(true);
}

async function showResult() {
  screen = "result";
  ui.showHud(false);
  ui.hideBanner();
  const s = settleRun();
  const { score, coins, rewards, summary, ttl } = s;
  world.showcase(s.best && score > 0 ? "win" : "lose");
  ui.result({
    themeName: game.stage.id === "queue" ? game.theme.name : `${game.stage.name} · ${game.theme.name}`,
    count: game.count,
    score,
    best: s.best,
    prevBest: s.prevBest,
    prevBestCount: s.prevBestCount,
    coins,
    stolen: runStolen,
    titleBonus: s.titleBonus,
    rewards,
    goalLine: goalLine(),
    ledger: ledgerProgress(),
    canDouble: coins > 0 && isAdReady(AD_IDS.rewardedDouble),
    onDouble: async () => {
      pauseForAd(true);
      const r = await showAd(AD_IDS.rewardedDouble);
      pauseForAd(false);
      if (!r.rewarded) return false;
      if (!act({ t: "runDouble", runOp: s.runId, coins }).ok) return false;
      haptic("success");
      ui.toast(`코인 ${fmt(coins)}개를 더 받았어요`);
      track("double_ad", { coins });
      return true;
    },
    summary,
    perfects: game.perfects,
    title: ttl,
    nextTitle: s.nextTitle,
    newGuests: newGuests.filter((id) => !!profile.guests[id]),
    onWardrobe: (id) => {
      showTitle();
      ui.openWardrobe(id);
    },
    onRetry: async () => {
      track("retry_click", { from: "result", count: game.count, gapToBest: Math.max(0, s.prevBestCount - game.count) });
      if (!profile.adFree && profile.runs % INTERSTITIAL_EVERY === 0 && isAdReady(AD_IDS.interstitial)) {
        pauseForAd(true);
        await showAd(AD_IDS.interstitial);
        pauseForAd(false);
      }
      startPlay(true);
    },
    onShare: () => openShare(score, ttl, summary),
    onRank: () => void openRank(),
    onHome: showTitle,
  });
  frameShowcase();
  if (!profile.adFree && (profile.runs + 1) % INTERSTITIAL_EVERY === 0) preloadAd(AD_IDS.interstitial);
}

/** 새치기 수첩 진행: 다음 칸까지 남은 인원과 보상 이름, 진행 비율 */
function ledgerProgress(): { left: number; label: string; ratio: number } {
  const lg = profile.ledger;
  const st = ledgerStep(lg.claimed);
  const prevAt = lg.claimed > 0 ? ledgerStep(lg.claimed - 1).at : 0;
  const span = Math.max(1, st.at - prevAt);
  return { left: Math.max(0, st.at - lg.total), label: ledgerLabel(st), ratio: Math.min(1, Math.max(0, (lg.total - prevAt) / span)) };
}

/** 수첩 칸 보상 이름 */
function ledgerLabel(st: LedgerStep): string {
  if (st.kind === "item") return `애교부리기 ${st.value}개`;
  if (st.kind === "character") return `${CHARACTERS.find((c) => c.id === st.id)?.name ?? "캐릭터"} 캐릭터`;
  return `${fmt(st.value)}코인`;
}

/** 랭킹을 열고, 열지 못하면 이유를 알려 준다(버튼이 먹통처럼 보이지 않게) */
async function openRank() {
  if (!(await openLeaderboard())) ui.toast("지금은 랭킹을 열 수 없어요. 잠시 뒤 다시 시도해 주세요");
}

/**
 * 판 결과를 반영한 뒤: 그날 첫 판이면 출석, 끝낸 목표는 보상을 바로 받는다(받기 버튼 없이 결과 화면에 보여 준다).
 * 서버가 같은 규칙(model.ts)으로 다시 확인한다
 */
function claimRetention(): RewardItem[] {
  const out: RewardItem[] = [];
  claimRookie(out);
  const day = profile.goals.date;
  if (day !== todayKst()) return out;
  if (profile.streak.last !== day) {
    const prevFreeze = profile.streak.freezeAt;
    const hadKing = profile.unlocked.includes(KING_ID);
    const r = act({ t: "checkin", day });
    if (r.ok) {
      const freeze = profile.streak.freezeAt !== prevFreeze;
      out.push({ kind: "streak", coins: r.coins, label: `출석 ${profile.streak.count}일째${freeze ? " · 쉬어 가기권 사용" : ""}` });
      track("streak_checkin", { streak: profile.streak.count, strict: profile.streak.strict, freezeUsed: freeze, coins: r.coins });
      track("reward_claim", { kind: "streak", coins: r.coins });
      if (!hadKing && profile.unlocked.includes(KING_ID)) {
        out.push({ kind: "king", coins: 0, label: "황금왕을 얻었어요" });
        track("character_unlock", { id: KING_ID, via: "streak" });
      }
    }
  }
  const ids = goalsFor(day);
  ids.forEach((id, idx) => {
    if (profile.goals.claimed.includes(idx) || !goalDone(id, profile.goals)) return;
    const r = act({ t: "goalClaim", day, idx });
    if (!r.ok) return;
    out.push({ kind: "goal", coins: r.coins, label: `${goalText(id, goalTarget(id, profile.goals))} 달성` });
    track("goal_complete", { goal: id, tier: idx, target: goalTarget(id, profile.goals), coins: r.coins });
    track("reward_claim", { kind: "goal", goal: id, coins: r.coins });
  });
  if (!profile.goals.claimed.includes(ALL_CLEAR) && [0, 1, 2].every((i) => profile.goals.claimed.includes(i))) {
    const r = act({ t: "goalClaim", day, idx: ALL_CLEAR });
    if (r.ok) {
      out.push({ kind: "goal", coins: r.coins, label: "오늘의 목표 모두 달성" });
      track("goal_all_clear", { coins: r.coins });
      track("reward_claim", { kind: "allClear", coins: r.coins });
    }
  }
  claimLedger(out);
  if (out.length) haptic("success");
  return out;
}

/** 초보 목표: 한 판 최고 기록이 닿은 칸을 순서대로 받는다(서버가 최고 기록으로 다시 확인한다) */
function claimRookie(out: RewardItem[]) {
  for (let guard = 0; guard < 20; guard++) {
    const idx = profile.rookie;
    const st = rookieGoal(idx);
    if (!st || profile.bestCount < st.at) break;
    const r = act({ t: "rookieClaim", idx });
    if (!r.ok) break;
    out.push({ kind: "rookie", coins: r.coins, label: `첫 ${fmt(st.at)}명 돌파` });
    track("rookie_claim", { idx, at: st.at, coins: r.coins });
  }
}

/** 새치기 수첩: 누적 인원이 닿은 칸을 순서대로 받는다(서버가 같은 규칙으로 다시 확인한다) */
function claimLedger(out: RewardItem[]) {
  for (let guard = 0; guard < 50; guard++) {
    const idx = profile.ledger.claimed;
    const st = ledgerStep(idx);
    if (profile.ledger.total < st.at) break;
    const had = st.kind === "character" && profile.unlocked.includes(st.id);
    const r = act({ t: "ledgerClaim", idx });
    if (!r.ok) break;
    const label = st.kind === "character" && !had ? `새치기 수첩: ${ledgerLabel(st)}를 얻었어요` : `새치기 수첩 ${fmt(st.at)}명 달성`;
    out.push({ kind: "ledger", coins: r.coins, label: st.kind === "item" && r.coins === 0 ? `${label} · ${ledgerLabel(st)}` : label });
    track("ledger_claim", { idx, kind: st.kind, coins: r.coins });
    if (st.kind === "character" && !had) track("character_unlock", { id: st.id, via: "ledger" });
  }
}

/** 결과 화면 한 줄: 오늘의 목표 n/3, 남은 것 중 가장 가까운 목표 */
function goalLine(): string {
  const day = todayKst();
  const g = profile.goals;
  if (g.date !== day) return "";
  const ids = goalsFor(day);
  const done = ids.filter((id) => goalDone(id, g)).length;
  if (done >= ids.length) return "오늘의 목표를 모두 했어요";
  const left = ids.filter((id) => !goalDone(id, g)).map((id) => ({ id, t: goalTarget(id, g), p: goalProgress(id, g) }));
  left.sort((a, b) => b.p / b.t - a.p / a.t);
  const n = left[0];
  const p = n.id === "best" || n.id === "lines" ? `최고 ${fmt(n.p)}` : `${fmt(n.p)}/${fmt(n.t)}`;
  return `목표 ${done}/${ids.length} · ${goalText(n.id, n.t)} (${p})`;
}

function openShare(score: number, title: string, summary: string) {
  const scene = world.snapshot(720, SHARE_SCENE_H);
  const image = drawShareCard({ theme: game.theme, count: game.count, score, title, summary, crowd: game.crowd, scene });
  // 미리보기 이미지는 고정이라 점수·기록은 문구에 담는다
  const head = `[쏙쏙 새치기] ${fmt(score)}점 · ${fmt(game.count)}명 새치기 · Perfect ${fmt(game.perfects)}회`;
  const text = `${head}
${summary}
칭호는 ‘${title}’! 나보다 많이 새치기할 수 있어?`;
  track("share_open", { count: game.count });
  ui.shareSheet({
    image,
    viral: isViralAvailable() ? "친구에게 공유하고 코인 받기" : null,
    canSave: canSaveImage(),
    onViral: async () => {
      let got = 0;
      await openViral((amount) => {
        // 콘솔 공유 리워드의 보상 단위를 코인으로 설정해 둔다
        if (act({ t: "viral", amount }).ok) got += amount;
      });
      if (got > 0) {
        haptic("success");
        ui.toast(`공유 보상으로 ${fmt(got)}코인을 받았어요`);
        track("share_reward", { coins: got });
      }
    },
    onMessage: async () => {
      const r = await shareMessage(text);
      if (r === "shared") track("share_message", {});
      else if (r === "copied") ui.toast("공유 문구를 복사했어요. 메신저에 붙여 넣어 보내 보세요");
      else ui.toast("이 기기에서는 메시지로 공유할 수 없어요. 이미지 저장으로 공유해 보세요");
    },
    onSave: async () => {
      const ok = await saveImage(image, `ssokssok-${Date.now()}.png`);
      ui.toast(ok ? "공유 카드를 저장했어요" : "이 기기에서는 저장할 수 없어요");
    },
  });
}

// ───────── 루프 ─────────

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  world.resize(w, h);
  needRender = true;
  if (screen === "title" || screen === "result") frameShowcase();
}
window.addEventListener("resize", resize);

// 전화·앱 전환 시 게임과 소리 정지
let exitOpen: (() => void) | null = null;
document.addEventListener("visibilitychange", () => {
  paused = document.hidden || exitOpen !== null;
  setAudioPaused(paused);
  // 하루 넘겨 돌아왔을 수 있다: 서버 시각을 다시 재고 처음 화면의 목표를 새로 그린다
  if (!document.hidden)
    void syncClock().then(() => {
      if (screen === "title") ui.refreshTitle();
    });
});

// 안드로이드 뒤로가기: 종료 확인을 띄운다. 열려 있으면 닫고 이어서 한다
onBack(() => {
  if (exitOpen) {
    exitOpen();
    return;
  }
  if (ui.closeWardrobe()) return; // 옷장이 열려 있으면 옷장만 닫는다
  paused = true;
  setAudioPaused(true);
  exitOpen = ui.exitSheet({
    playing: screen === "play" && game.phase === "playing",
    onStay: () => {
      exitOpen = null;
      paused = document.hidden;
      setAudioPaused(paused);
    },
    onExit: () => {
      track("exit_confirm");
      void closeApp();
    },
  });
});

let last = performance.now();
/** 다음에 그릴 시각(ms). 120Hz·90Hz 화면에서도 정한 횟수만 그려 발열을 줄인다 */
let frameDue = 0;
/** 멈춘 화면이라도 한 번은 그려야 한다(크기가 바뀌면 캔버스가 비워진다) */
let needRender = true;
let shownScreen: Screen = screen;
let screenSince = 0;
/** 이만큼(ms) 일찍 온 화면 갱신은 제때 온 것으로 본다 */
const FRAME_SLACK = 4;
/** 이 시각(ms)까지는 고른 횟수를 다 쓴다(움직임이 끝난 직후까지) */
let motionUntil = 0;
const MOTION_LINGER_MS = 100;
/** 터치하면 다음 화면 갱신에 바로 그린다(덜 그리던 중이라도 이동이 늦게 보이지 않게) */
function wakeFrame() {
  frameDue = 0;
  motionUntil = performance.now() + MOTION_LINGER_MS;
}
/** 그래픽 설정(화면 움직임)에서 고른 횟수까지. 틈을 기다리는 동안과 움직임이 적은 처음·결과 화면, 게임 오버 팝업(연출이 끝난 뒤), 특전 고르기는 WAIT_FPS(60장)까지. 60장보다 덜 그리는 것은 절전(30장)뿐이다 */
function frameStep(now: number): number {
  if (shownScreen !== screen) {
    shownScreen = screen;
    screenSince = now;
  }
  const calm = screen === "title" || screen === "result" || (screen === "over" && now - screenSince > 2500) || (screen === "play" && !!game.perkOffer);
  const fps = MOTION_FPS[graphics().motion];
  if (game.phase === "rush" || game.phase === "rise" || world.moving) motionUntil = now + MOTION_LINGER_MS;
  return 1000 / (calm || (screen === "play" && now > motionUntil) ? Math.min(fps, WAIT_FPS) : fps);
}
function frame(now: number) {
  const step = frameStep(now);
  if (now < frameDue - FRAME_SLACK && frameDue - now <= step) {
    requestAnimationFrame(frame);
    return;
  }
  frameDue = Math.abs(now - frameDue) > step ? now + step : frameDue + step;
  const raw = now - last;
  const dt = Math.min(0.05, raw / 1000);
  last = now;
  if (raw > STALL_MS) {
    // 프레임이 튀었다: 멈춘 동안 버퍼에 들어간 입력과 그 사이 만들어진 입력을 버린다
    game.clearBuffer();
    dropInputBefore = now;
  }
  lastFrameAt = performance.now();
  if (!paused) {
    updateCountdown(dt);
    updateStageTransition(dt);
    if (slowT > 0) {
      slowT -= dt;
      timeScale = 0.3;
    } else timeScale = 1;
    const sdt = dt * timeScale;
    game.update(sdt);
    // 화면 연출 시간: 멈춤·느려짐은 렌더에만 적용한다(판정·눈치 바·틈 수명은 sdt 그대로)
    let wdt = sdt;
    if (hitstopT > 0) {
      hitstopT -= dt;
      wdt = 0;
    } else if (visSlowT > 0) {
      visSlowT -= dt;
      wdt = sdt * 0.35;
    }
    world.update(wdt, sdt); // 플레이어 이동은 멈춤·슬로 없이 바로 보이게
    if (screen === "play" || screen === "over") ui.update(game);
    ui.tapGuide(screen === "play" && countT <= 0 ? world.tapGuide() : null);
    ui.guidePath(screen === "play" && countT <= 0 && !isTutorialOff() ? world.guidePaths() : []);
    if (ui.tutorialShown && screen === "play" && !stx) {
      if (game.stage.id !== "queue") {
        // 저승·지구 탈출 튜토리얼: 첫 틈은 늘 옆을 보는 도깨비(요원) 틈 → 들어가면 눈치 바 절반 찬 채 멈춰 안내 → 앞 틈으로 옮기면
        // (지구 탈출은 이어서 새치기 NPC가 끼어들어 멈추고, 가운데 버튼으로 날리면) 끝
        const esc = game.stage.centerAction === "fling";
        if (!game.inTutorial && game.phase !== "ready") {
          ui.showTutorial(false);
          if (game.dkLessonDone && game.phase === "playing")
            ui.flashBanner("이제 진짜 시작!", 1800, esc ? "누가 끼어들면 가운데 버튼으로 날리고 다음 틈으로!" : "도깨비가 옆을 볼 때 앞 틈 바로 앞에 틈이 하나 더 생겨요");
        } else {
          const near = game.gaps.filter((x) => x.slot > game.playerSlot).sort((a, b) => a.slot - b.slot)[0];
          ui.tutorialDokkaebi(
            game.cutHold ? "cutHold" : game.dkHold ? "hold" : game.dkLessonDone ? "cutBefore" : game.dokkaebiChain ? "chain" : near?.kind === "dokkaebi" || !game.dokkaebiTaught ? "before" : "normal",
          );
        }
      } else {
        const st = world.tutorialStep();
        if (st === null) ui.showTutorial(false);
        else ui.tutorialStep(Math.min(3, tutCuts + 1));
      }
    }
    // 되돌리기 도움을 받던 사람이 100명을 넘으면 이제 끝날 수 있다고 알린다(질주·특전 고르기가 끝난 뒤에)
    if (rookieNote && screen === "play" && game.phase === "playing" && !game.perkOffer && !game.rookieSafe) {
      rookieNote = false;
      ui.flashBanner("이제부터 진짜 시작!", 2000, "보는 쪽으로 가면 끝나요");
    }
    // 첫 새치기 전 마지막 5초는 마감 카운트를 띄운다
    const left = screen === "play" ? game.firstMoveLeft : null;
    ui.deadline(left !== null && left <= 5 ? Math.ceil(left) : null);
    // 눈치 바가 60%를 넘으면 심장 박동이 점점 빨라진다
    const danger = screen === "play" && game.phase === "playing" && game.nunchiActive ? game.nunchi : 0;
    ui.setDanger(Math.max(0, (danger - 0.55) / 0.45));
    if (screen === "play") {
      bgm.setDanger(Math.max(0, (danger - 0.6) / 0.4));
      bgm.setProgress(game.count);
    }
    if (danger > 0.6) {
      heartT -= dt;
      if (heartT <= 0) {
        const k = (danger - 0.6) / 0.4;
        sfx.heartbeat(k);
        heartT = 0.62 - 0.32 * k;
      }
    } else heartT = 0;
  }
  // 멈춘 동안(광고·종료 확인)에는 이미 그린 화면이 그대로 남으므로 다시 그리지 않는다
  if (!paused || needRender) {
    needRender = false;
    world.render();
  }
  // 화질은 실제로 플레이하는 동안의 속도로만 조절한다(절전 30장을 느린 것으로 보지 않게)
  if (!paused && graphics().motion !== "saver" && screen === "play" && (game.phase === "playing" || game.phase === "rush")) world.adaptQuality(raw);
  if (perfHook) perfHook(raw, world.renderer.info.render.calls);
  if (followBubble) {
    if (followBubble.el.isConnected) {
      const p = world.project(followBubble.slot, 2.0);
      Ui.placeBubble(followBubble.el, p.x, p.y);
    } else followBubble = null;
  }
  requestAnimationFrame(frame);
}

/** 개발 빌드에서만 __perf 계측을 붙인다(배포 번들에는 들어가지 않는다) */
let perfHook: ((ms: number, calls: number) => void) | null = null;
if (import.meta.env.DEV) {
  void import("./dev/perf").then(({ perf }) => {
    perf.attach(world.renderer, () => `${screen}/${game.phase} n${game.count}`);
    perfHook = perf.frame;
    Object.assign(window, { __perf: perf });
  });
}

/** 개발 모드 전용: 다음 판을 1스테이지 999명에서 시작한다(출시 빌드에서는 이 코드가 빠진다) */
let devJump: boolean | number = false;
if (import.meta.env.DEV) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "테스트: 999명에서 시작";
  btn.style.cssText =
    "position:fixed;z-index:9999;left:12px;top:calc(env(safe-area-inset-top) + 124px);min-height:44px;padding:0 14px;border:2px dashed #ff5a4a;border-radius:12px;background:rgba(30,20,40,0.88);color:#fff;font-size:15px;font-weight:700;word-break:keep-all;";
  btn.addEventListener("click", () => {
    if (screen !== "title") return;
    if (profile.selectedStage !== "queue") act({ t: "select", stage: "queue" });
    devJump = true;
    startPlay();
  });
  document.body.append(btn);
  // 시험 버튼은 해금 전이어도 바로 동작하게 모든 스테이지를 열고 시작한다
  const unlockAll = () => {
    for (const st of ["underworld", "escape", "mars"] as const) if (!profile.unlockedStages.includes(st)) profile.unlockedStages.push(st);
  };
  const jumpTo = (stage: StageId, count: number | false) => {
    if (screen !== "title") return;
    unlockAll();
    act({ t: "select", stage });
    devJump = count;
    startPlay();
  };
  // 개발 모드 시험: 저승을 해금해 처음 화면의 스테이지 선택을 바로 본다(999명 건너뛰기 판은 기록 검증에서 거절돼 해금되지 않는다)
  const unlockBtn = document.createElement("button");
  unlockBtn.type = "button";
  unlockBtn.textContent = "테스트: 모든 스테이지 해금";
  unlockBtn.style.cssText = btn.style.cssText.replace("124px", "176px");
  unlockBtn.addEventListener("click", async () => {
    if (screen !== "title") return;
    unlockAll();
    await (await import("./state/profile")).saveProfile();
    location.reload();
  });
  document.body.append(unlockBtn);
  const uwBtn = document.createElement("button");
  uwBtn.type = "button";
  uwBtn.textContent = "테스트: 저승 950명";
  uwBtn.style.cssText = btn.style.cssText.replace("124px", "228px");
  uwBtn.addEventListener("click", () => jumpTo("underworld", 950));
  document.body.append(uwBtn);
  // 개발 모드 시험: 저승 998명에서 시작해 염라대왕 바로 앞에 선다(틈 두 개만 지나면 환생 → 지구 탈출)
  const yeomraBtn = document.createElement("button");
  yeomraBtn.type = "button";
  yeomraBtn.textContent = "테스트: 염라대왕 앞(998명)";
  yeomraBtn.style.cssText = btn.style.cssText.replace("124px", "280px");
  yeomraBtn.addEventListener("click", () => jumpTo("underworld", 998));
  document.body.append(yeomraBtn);
  // 개발 모드 시험: 지구 탈출 998명에서 시작(틈 두 개만 지나면 우주선 시네마컷 → 화성)
  const shipBtn = document.createElement("button");
  shipBtn.type = "button";
  shipBtn.textContent = "테스트: 우주선 앞(998명)";
  shipBtn.style.cssText = btn.style.cssText.replace("124px", "332px");
  shipBtn.addEventListener("click", () => jumpTo("escape", 998));
  document.body.append(shipBtn);
  const marsBtn = document.createElement("button");
  marsBtn.type = "button";
  marsBtn.textContent = "테스트: 화성 바로 시작";
  marsBtn.style.cssText = btn.style.cssText.replace("124px", "384px");
  marsBtn.addEventListener("click", () => jumpTo("mars", false));
  document.body.append(marsBtn);
  const sync = () => {
    btn.hidden = unlockBtn.hidden = uwBtn.hidden = yeomraBtn.hidden = shipBtn.hidden = marsBtn.hidden = screen !== "title" || !!document.querySelector(".sheet-wrap");
    requestAnimationFrame(sync);
  };
  sync();
}

if (import.meta.env.DEV)
  Object.assign(window, {
    __dbg: {
      world,
      setLineSpacing,
      get game() {
        return game;
      },
      get profile() {
        return profile;
      },
      /** 개발 모드 시험: 코인을 n으로 맞추고 저장한 뒤 새로 고친다. 콘솔에서 __dbg.setCoins(10000) */
      async setCoins(n: number) {
        profile.coins = Math.max(0, Math.floor(n));
        await (await import("./state/profile")).saveProfile();
        location.reload();
      },
    },
  });

onAdReady((id) => {
  if (id === AD_IDS.rewardedItem && screen === "title") ui.refreshTitle();
});
onGranted(() => {
  if (screen === "title") ui.refreshTitle();
});
onSynced((picked) => {
  if (screen !== "title") return;
  // 다른 기기에서 고른 캐릭터·줄이 내려왔으면 타이틀을 새로 그린다(넘기기 위치가 예전 선택을 다시 저장하지 않게).
  // 이미 캐릭터를 넘겨 보고 있으면 보던 캐릭터를 그대로 둔다
  if (!wardrobeOpen) world.setPlayerCostume(profile.costume || null);
  if (picked && !ui.titleBrowsed) showTitle();
  else ui.refreshTitle();
});

async function boot() {
  resize();
  await Promise.all([initPlatform(), loadProfile(), loadCachedTuning()]);
  // 서버 시각(출석·목표 날짜). 기다리지 않고, 받으면 처음 화면을 다시 그린다
  void syncClock().then(() => {
    if (screen === "title") ui.refreshTitle();
  });
  showTitle();
  // 원격 설정(난이도): 받아 두면 다음 판부터 적용
  void fetchRemoteTuning();
  // 서버 저장: 연결되면 서버 프로필을 불러오고, 첫 접속이면 기기 데이터를 옮긴다(오프라인이면 기기 저장소로 계속)
  void initSync();
  requestAnimationFrame(frame);
  // 결제 버튼은 없앴다. 예전에 산 것만 지킨다: 미결 주문 복구 → 완료 주문 복원
  await recoverPendingOrders();
  await restorePurchases();
  if (screen === "title") ui.refreshTitle();
}

void boot();
