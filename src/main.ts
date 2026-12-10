import "./styles/base.css";
import "./style.css";
import { Game, type GameEvent, type Side } from "./game/Game";
import { TUNING } from "./config/tuning";
import { World } from "./render/World";
import { Ui } from "./ui/Ui";
import { CHARACTERS, loadProfile, profile, saveProfile } from "./state/profile";
import { isMuted, setAudioPaused, setMuted, sfx, unlockAudio } from "./platform/audio";
import { AD_IDS, haptic, initPlatform, isAdReady, openLeaderboard, preloadAd, showAd, submitScore, track } from "./platform/sdk";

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

function newGame() {
  game = new Game();
  world.setPlayerSkin(profile.selected);
  world.attach(game);
  game.on(onGameEvent);
}

let lastMult = 1;

function onGameEvent(e: GameEvent) {
  const ps = world.playerScreen();
  switch (e.type) {
    case "cut": {
      ui.showTutorial(false); // 안내는 첫 새치기에 성공할 때까지 남긴다
      haptic(e.perfect ? "success" : "tickMedium");
      const streak = game.perfectStreak;
      sfx.cut(streak);
      if (e.perfect) {
        sfx.perfect(streak);
        ui.floatText(e.mult > 1 ? `Perfect! ×${e.mult}` : "Perfect!", ps.x, ps.y - 0.12, "perfect");
      } else {
        ui.floatText(`+${Math.floor(e.gained)}`, ps.x, ps.y - 0.1);
      }
      // 배율이 오르는 순간을 크게 알린다
      if (e.perfect && TUNING.comboSteps.some((c) => c.streak === streak)) {
        sfx.combo();
        ui.comboPop(`${streak}연속 Perfect! ×${e.mult}`);
      }
      if (!e.perfect && lastMult > 1) ui.floatText("콤보 끊김", ps.x, ps.y - 0.2, "broken");
      lastMult = e.mult;
      break;
    }
    case "tapIgnored":
      sfx.ignored();
      world.nudge(e.side);
      break;
    case "rushStart":
      haptic("confetti");
      sfx.rushStart();
      ui.showBanner("황금 티켓! 질주 모드", "좌우를 마구 연타하세요!", true, true);
      break;
    case "rushBlast":
      haptic("tap");
      sfx.blast(game.rushCount);
      break;
    case "rushEnd":
      ui.hideBanner();
      break;
    case "caught": {
      haptic("error");
      sfx.caught();
      slowT = 0.7;
      const p = world.project(e.by.slot, 2.7);
      ui.bubble(e.line, p.x, p.y, 1400);
      setTimeout(() => showGameOver(), 900);
      break;
    }
    case "nunchiOver": {
      haptic("error");
      sfx.caught();
      slowT = 0.5;
      ui.bubble(e.line, ps.x, ps.y + 0.02, 1400);
      setTimeout(() => showGameOver(), 900);
      break;
    }
    case "arrival":
      haptic("confetti");
      sfx.arrival();
      ui.hideBanner();
      ui.arrival(e.theme.arrivalTitle, e.theme.arrivalGoods, e.next.name);
      track("line_arrival", { theme: e.theme.id, count: game.count });
      break;
    case "newLine":
      ui.showBanner(e.theme.name, "새 줄이 시작됐어요");
      setTimeout(() => ui.hideBanner(), 1400);
      break;
  }
}

// ───────── 입력: 화면 좌/우 절반 전체가 터치 영역 ─────────

function tap(side: Side) {
  if (screen !== "play" || paused) return;
  ui.flashHint(side);
  game.tap(side);
}

// 첫 터치에서 오디오를 연다(브라우저 자동재생 정책). 버튼 클릭음도 여기서.
window.addEventListener(
  "pointerdown",
  (ev) => {
    unlockAudio();
    if ((ev.target as HTMLElement).closest?.("button")) sfx.click();
  },
  { capture: true },
);

canvas.addEventListener("pointerdown", (ev) => {
  ev.preventDefault();
  const r = canvas.getBoundingClientRect();
  tap(ev.clientX - r.left < r.width / 2 ? "left" : "right");
});
window.addEventListener("keydown", (ev) => {
  if (ev.repeat) return;
  if (ev.key === "ArrowLeft" || ev.key === "a") tap("left");
  if (ev.key === "ArrowRight" || ev.key === "d") tap("right");
});

// ───────── 화면 흐름 ─────────

function showTitle() {
  screen = "title";
  newGame();
  ui.showHud(false);
  ui.showTutorial(false);
  ui.hideBanner();
  ui.title({
    muted: isMuted(),
    onToggleMute: () => {
      setMuted(!isMuted());
      return isMuted();
    },
    onStart: startPlay,
    onRank: () => void openLeaderboard(),
    onSelect: (id) => {
      if (profile.selected !== id) {
        profile.selected = id;
        saveProfile();
        world.setPlayerSkin(id);
      }
    },
    onBuy: (id) => {
      const c = CHARACTERS.find((x) => x.id === id);
      if (!c || profile.unlocked.includes(id) || profile.coins < c.price) return;
      profile.coins -= c.price;
      profile.unlocked.push(id);
      profile.selected = id;
      saveProfile();
      world.setPlayerSkin(id);
      haptic("success");
      track("character_unlock", { id });
    },
  });
}

function startPlay() {
  ui.closeScreen();
  if (game.phase !== "ready") newGame();
  screen = "play";
  lastMult = 1;
  ui.showHud(true);
  ui.showTutorial(profile.runs < 3);
  preloadAd(AD_IDS.rewardedContinue);
  track("game_start", { character: profile.selected });
}

function showGameOver() {
  if (screen !== "play") return;
  screen = "over";
  ui.showTutorial(false);
  const canContinue = !game.revived && isAdReady(AD_IDS.rewardedContinue);
  ui.gameOver({
    title: game.overReason === "caught" ? "들켰어요!" : "따라잡혔어요!",
    line: game.overLine,
    canContinue,
    onContinue: async () => {
      pauseForAd(true);
      const r = await showAd(AD_IDS.rewardedContinue);
      pauseForAd(false);
      if (r.rewarded && game.revive()) {
        track("continue_ad", { count: game.count });
        ui.closeScreen();
        screen = "play";
      } else {
        showResult();
      }
    },
    onGiveUp: showResult,
  });
}

/** 광고 재생 중에는 게임과 소리를 멈춘다 */
function pauseForAd(on: boolean) {
  paused = on;
  setAudioPaused(on);
}

function summaryText(): string {
  const theme = game.theme.name;
  const n = game.count;
  if (game.overReason === "caught" && game.overBy) {
    return `${theme} 줄에서 ${n}명 새치기, ${game.overBy.waitedMin}분 기다린 ${game.overBy.persona}에게 들킴`;
  }
  return `${theme} 줄에서 ${n}명 새치기, 화난 사람 ${Math.max(1, game.crowd)}명에게 따라잡힘`;
}

async function showResult() {
  screen = "result";
  ui.showHud(false);
  ui.hideBanner();
  const score = Math.floor(game.score);
  const coins = game.count * TUNING.coinPerCut;
  const best = score > profile.bestScore;
  profile.coins += coins;
  profile.runs += 1;
  if (best) profile.bestScore = score;
  profile.bestCount = Math.max(profile.bestCount, game.count);
  saveProfile();

  if (score > 0 && game.isScorePlausible()) void submitScore(score);
  track("game_over", { reason: game.overReason ?? "", count: game.count, score, perfects: game.perfects, theme: game.theme.id });

  ui.result({
    themeName: game.theme.name,
    count: game.count,
    score,
    best,
    coins,
    summary: summaryText(),
    perfects: game.perfects,
    onRetry: async () => {
      if (profile.runs % INTERSTITIAL_EVERY === 0 && isAdReady(AD_IDS.interstitial)) {
        pauseForAd(true);
        await showAd(AD_IDS.interstitial);
        pauseForAd(false);
      }
      newGame();
      startPlay();
    },
    onRank: () => void openLeaderboard(),
    onHome: showTitle,
  });
  if ((profile.runs + 1) % INTERSTITIAL_EVERY === 0) preloadAd(AD_IDS.interstitial);
}

// ───────── 루프 ─────────

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  world.resize(w, h);
}
window.addEventListener("resize", resize);

// 전화·앱 전환 시 게임과 소리 정지
document.addEventListener("visibilitychange", () => {
  paused = document.hidden;
  setAudioPaused(document.hidden);
});

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    if (slowT > 0) {
      slowT -= dt;
      timeScale = 0.3;
    } else timeScale = 1;
    const sdt = dt * timeScale;
    game.update(sdt);
    world.update(sdt);
    if (screen === "play" || screen === "over") ui.update(game);
    // 눈치 바가 60%를 넘으면 심장 박동이 점점 빨라진다
    const danger = screen === "play" && game.phase === "playing" && game.nunchiActive ? game.nunchi : 0;
    ui.setDanger(Math.max(0, (danger - 0.55) / 0.45));
    if (danger > 0.6) {
      heartT -= dt;
      if (heartT <= 0) {
        const k = (danger - 0.6) / 0.4;
        sfx.heartbeat(k);
        haptic("tickWeak");
        heartT = 0.62 - 0.32 * k;
      }
    } else heartT = 0;
  }
  world.render();
  requestAnimationFrame(frame);
}

if (import.meta.env.DEV) Object.assign(window, { __dbg: { world, get game() { return game; } } });

async function boot() {
  resize();
  await Promise.all([initPlatform(), loadProfile()]);
  showTitle();
  requestAnimationFrame(frame);
}

void boot();
