// The race itself: the grid, the countdown, laps, timing and positions.
// It owns no drawing and no input; it only advances cars and answers
// questions about the race: who is where, what lap is it, who finished.
import { CAR, RACE, STEP } from './config.js';
import { aiControl, createCar, stepCar } from './car.js';

export const PHASE = {
  MENU: 'menu',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISHED: 'finished',
};

/** Four drivers: the player plus three rivals with distinct pace and lanes. */
export const DRIVERS = [
  { name: 'You', color: '#ff5a3c', number: 7, isPlayer: true, skill: 1 },
  { name: 'Mara', color: '#2f7fe0', number: 12, skill: 0.94 },
  { name: 'Juno', color: '#e8b93b', number: 23, skill: 0.88 },
  { name: 'Pip', color: '#7bc043', number: 44, skill: 0.82 },
];

export function createRace(track, random) {
  const race = {
    track,
    phase: PHASE.MENU,
    cars: [],
    time: 0,
    countdown: RACE.countdownSeconds,
    countdownShown: 3,
    player: null,
    lapStartTime: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    lapTimes: [],
    results: [],
    finishClock: 0,
    message: '',
    messageUntil: 0,
  };
  resetGrid(race, random);
  return race;
}

/** Put the cars on the grid behind the start line, fastest qualifier last. */
export function resetGrid(race, random) {
  const order = [...DRIVERS];
  // Shuffle the grid slightly so no two staged screenshots look identical.
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  race.cars = order.map((driver, slot) => {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -22 : 22;
    // The grid sits just past the start line, so the first crossing of it
    // after a full lap is lap 1 — never the race start itself.
    const index = 4 + row * 3;
    const [x, y] = race.track.pointAt(index, side);
    const car = createCar({
      x, y,
      angle: race.track.headingAt(index),
      color: driver.color,
      name: driver.name,
      number: driver.number,
      isPlayer: !!driver.isPlayer,
    });
    car.sample = index;
    car.lane = side * 0.5 + random.range(-6, 6);
    car.skill = driver.skill;
    return car;
  });
  race.player = race.cars.find((c) => c.isPlayer);
  race.time = 0;
  race.countdown = RACE.countdownSeconds;
  race.countdownShown = 3;
  race.lapStartTime = 0;
  race.lastLapMs = 0;
  race.bestLapMs = 0;
  race.lapTimes = [];
  race.results = [];
  race.finishClock = 0;
  race.message = '';
  race.messageUntil = 0;
}

/** Start the countdown from the menu. */
export function startRace(race) {
  race.phase = PHASE.COUNTDOWN;
  race.time = 0;
}

/** Lap progress of a car: laps completed plus fraction of the current lap. */
function lapProgress(race, car) {
  return car.lap + race.track.along(car.sample) / race.track.totalLength;
}

/** Current running order, first to last. */
export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    return lapProgress(race, b) - lapProgress(race, a);
  });
}

/** Position of a car in the field, 1-based. */
export function positionOf(race, car) {
  return standings(race).indexOf(car) + 1;
}

/** Format milliseconds as M:SS.mmm for lap times and results. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Advance the race one fixed step. `playerControl` drives the player car. */
export function stepRace(race, playerControl, dt) {
  if (race.phase === PHASE.COUNTDOWN) {
    race.countdown -= dt;
    const shown = Math.ceil(race.countdown);
    if (shown !== race.countdownShown) race.countdownShown = shown;
    if (race.countdown <= 0) {
      race.phase = PHASE.RACING;
      race.time = 0;
      race.lapStartTime = 0;
    }
    return;
  }
  if (race.phase !== PHASE.RACING && race.phase !== PHASE.FINISHED) return;

  race.time += dt;
  for (const car of race.cars) {
    if (car.finished) continue;
    const control = car.isPlayer
      ? playerControl
      : aiControl(car, race.track, car.skill, race.cars);
    const prevProgress = car.progress;
    stepCar(car, control, dt, race.track);
    car.progress = lapProgress(race, car);
    checkLapCrossing(race, car, prevProgress);
  }

  if (race.phase === PHASE.FINISHED) {
    race.finishClock += dt;
  }
}

/** Detect a lap completion when a car's sector wraps from the end to the start. */
let previousSector = new WeakMap();

function checkLapCrossing(race, car, prevProgress) {
  const sector = Math.floor(car.sample / 8);
  const prev = previousSector.get(car) ?? sector;
  previousSector.set(car, sector);
  const lastSector = race.track.sectorCount - 1;
  // A forward crossing: last sector -> sector 0. Going backwards is ignored.
  // `prevProgress` is the progress before this step's wrap, so a real lap
  // reads near 1.0 there; the race start reads near 0 and never counts.
  if (prev >= lastSector - 1 && sector <= 1 && car.lap >= 0) {
    if (prevProgress > car.lap + 0.5) {
      car.lap += 1;
      const now = race.time * 1000;
      if (car.isPlayer) {
        const lapMs = now - race.lapStartTime;
        race.lapTimes.push(lapMs);
        race.lastLapMs = lapMs;
        if (race.bestLapMs === 0 || lapMs < race.bestLapMs) race.bestLapMs = lapMs;
        race.lapStartTime = now;
        race.message = car.lap > RACE.laps ? '' : `LAP ${Math.min(car.lap + 1, RACE.laps)}`;
        race.messageUntil = race.time + 1.6;
      }
      if (car.lap >= RACE.laps) {
        car.finished = true;
        car.finishTime = race.time;
        race.results.push(car);
        if (car.isPlayer) {
          race.phase = PHASE.FINISHED;
          race.finishClock = 0;
        }
      }
    }
  }
}

/** After the player finishes, rivals keep racing until the grace period ends. */
export function raceSettled(race) {
  return race.phase === PHASE.FINISHED
    && (race.results.length >= race.cars.length || race.finishClock > RACE.finishGraceSeconds);
}
