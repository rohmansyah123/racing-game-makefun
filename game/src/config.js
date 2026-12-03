// Sunset Sprint — shared tuning numbers for the whole game.
// One place holds every constant so the track, cars and race all agree.
export const VIEW = { width: 1280, height: 800 };

// The race is 3 laps around one closed loop, four cars on the grid.
export const RACE = {
  laps: 3,
  cars: 4,
  countdownSeconds: 3,
  // A car that has not finished when the leader is long done still gets a result.
  finishGraceSeconds: 45,
};

// How a car drives: top speed in pixels per second, how hard it can turn,
// and how quickly it speeds up or slows down. Values are tuned for a track
// about 1280 by 800 with corners you must brake for.
export const CAR = {
  length: 34,
  width: 18,
  topSpeed: 380,
  accel: 320,
  brake: 620,
  reverseTop: 120,
  // Steering in radians per second at full lock; it fades as speed rises.
  steerRate: 4.5,
  grip: 8.0,
  offRoadDrag: 5.0,
  // Above this sideways slide the tyres smoke and leave marks.
  driftSlide: 90,
};

// The road: half-width of asphalt, and how far apart the centre-line samples sit.
export const TRACK = {
  halfWidth: 48,
  sampleStep: 14,
  // How many centre-line points make one checkpoint sector for lap counting.
  sectorSamples: 8,
};

// Fixed step for physics so a screenshot staged from a seed is reproducible.
export const STEP = 1 / 60;
export const BEST_KEY = 'sunset-sprint-best-lap-ms';
