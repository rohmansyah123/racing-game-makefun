// Sunset Sprint — boot and the one loop. Input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is there.
// The game moves between five screens: menu, countdown, racing, paused and
// results. ?seed=N fixes the grid and the rivals; ?shot=start|play|battle|end
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createRace, PHASE, raceSettled, resetGrid, startRace, stepRace } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const random = createRandom(seed);
const race = createRace(track, random);
const renderer = createRenderer(canvas, track);
const audio = createAudio();
const input = createInput(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race, random);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, scene.best, race.message);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN.MENU;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLapCount = 0;
  let lastCountdown = 3;

  function announce(message) {
    status.textContent = message;
  }

  function beginCountdown() {
    resetGrid(race, random);
    startRace(race);
    screen = SCREEN.COUNTDOWN;
    lastLapCount = 0;
    lastCountdown = 3;
    announce('Countdown. Get ready.');
  }

  function showResults() {
    screen = SCREEN.RESULTS;
    if (race.bestLapMs > 0 && (best === 0 || race.bestLapMs < best)) {
      best = race.bestLapMs;
      saveBest(best);
    }
    announce(`Race over. You finished ${race.results.indexOf(race.player) + 1}.`);
  }

  function inside(rect, click) {
    return click && rect
      && click.x >= rect.x && click.x <= rect.x + rect.w
      && click.y >= rect.y && click.y <= rect.y + rect.h;
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN.MENU) {
      if ((actions & ACTION_CONFIRM) || inside(renderer.startButton, click)) beginCountdown();
    } else if (screen === SCREEN.RESULTS) {
      if ((actions & (ACTION_CONFIRM | ACTION_RESTART)) || click) beginCountdown();
    } else if (screen === SCREEN.PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM) || click) {
        screen = SCREEN.PLAY;
        announce('Racing.');
      }
    } else if (screen === SCREEN.PLAY && (actions & ACTION_PAUSE)) {
      screen = SCREEN.PAUSED;
      announce('Paused.');
    }
    if (click) audio.unlock();
  }

  function step() {
    if (race.phase === PHASE.COUNTDOWN) {
      stepRace(race, { steer: 0, throttle: 0, brake: 0 }, STEP);
      if (race.countdownShown !== lastCountdown) {
        lastCountdown = race.countdownShown;
        audio.countBeep(race.countdownShown <= 0);
      }
      if (race.phase === PHASE.RACING) {
        screen = SCREEN.PLAY;
        audio.countBeep(true);
        announce('Go!');
      }
      return;
    }
    if (race.phase !== PHASE.RACING && race.phase !== PHASE.FINISHED) return;
    stepRace(race, input.drive(), STEP);
    if (race.player.lap > lastLapCount) {
      lastLapCount = race.player.lap;
      if (race.player.lap < 3) audio.lapBeep();
    }
    if (race.phase === PHASE.FINISHED && screen === SCREEN.PLAY) {
      audio.finishJingle();
      if (raceSettled(race)) showResults();
      else if (race.finishClock > 6) showResults();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN.MENU || screen === SCREEN.COUNTDOWN || screen === SCREEN.PLAY) {
      while (accumulator >= STEP && screen !== SCREEN.PAUSED && screen !== SCREEN.RESULTS) {
        step();
        accumulator -= STEP;
        if (screen === SCREEN.RESULTS) break;
      }
    } else {
      accumulator = 0;
    }
    const racing = screen === SCREEN.PLAY || screen === SCREEN.COUNTDOWN;
    audio.update(race.player.speed, race.player.skidding, racing);
    renderer.draw(race, screen, best, race.message);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN.PLAY) {
      screen = SCREEN.PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('mousedown', () => audio.unlock());

  announce('Sunset Sprint. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
