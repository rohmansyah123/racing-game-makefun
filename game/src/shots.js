// The screenshot scenes behind ?shot=start|play|battle|end. Each one plays the
// real race forward from a fresh grid for a fixed amount of simulated time,
// with the same rival brain driving every car including the player's, so the
// frame is what a real race looks like and the same seed always gives the
// same frame. No screenshot is ever drawn by hand.
import { STEP } from './config.js';
import { aiControl } from './car.js';
import { PHASE, raceSettled, resetGrid, startRace, stepRace } from './race.js';
import { SCREEN } from './render.js';

// Simulated seconds each scene runs before its frame is taken.
const PLAY_LAPS = 1.35; // mid-way through lap 2: the field is still close
const END_LIMIT_SECONDS = 600;

/** Drive every car with the rival brain for one step (player included). */
function autopilotStep(race) {
  const control = aiControl(race.player, race.track, 0.96, race.cars);
  stepRace(race, control, STEP);
}

/** Run the countdown, then race until `stop` says the scene is ready. */
function simulate(race, stop) {
  startRace(race);
  const limit = END_LIMIT_SECONDS / STEP;
  for (let i = 0; i < limit; i += 1) {
    autopilotStep(race);
    if (stop(race)) break;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * Any unknown name stages the menu.
 */
export function stageShot(name, race, random) {
  resetGrid(race, random);
  if (name === 'play') {
    simulate(race, (r) => (r.player.lap >= 1 && r.player.progress >= PLAY_LAPS) || r.time >= 120);
    return { screen: SCREEN.PLAY, best: 10523 };
  }
  if (name === 'battle') {
    // Early lap 1, just over half a lap in: the field is still bunched and
    // fighting for the same piece of road.
    simulate(race, (r) => r.phase === PHASE.RACING && r.player.progress >= 0.55);
    return { screen: SCREEN.PLAY, best: 10523 };
  }
  if (name === 'end') {
    simulate(race, (r) => raceSettled(r));
    // If the grace period ran out with rivals unfinished, the table still
    // shows them as DNF — a real result of a real race.
    return { screen: SCREEN.RESULTS, best: race.bestLapMs || 10523 };
  }
  return { screen: SCREEN.MENU, best: 10523 };
}
