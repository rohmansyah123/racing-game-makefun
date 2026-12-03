// Cars: one physics model for the player and the rivals, and the AI that
// drives the rivals (and the player, in staged screenshots). A car is a
// point with a heading and a speed; steering turns the heading, the tyres
// pull the velocity toward the heading, and sliding sideways is a drift.
import { CAR } from './config.js';

export const RIVAL_COLORS = ['#2f7fe0', '#e8b93b', '#7bc043'];

/** A car on the track. `isPlayer` only changes the colour and the name. */
export function createCar({ x, y, angle, color, name, number, isPlayer = false }) {
  return {
    x, y, angle,
    speed: 0,
    vx: 0, vy: 0,
    slide: 0, // sideways speed: high means the car is drifting
    color, name, number, isPlayer,
    offRoad: false,
    // Lap progress bookkeeping, filled in by the race each step.
    sample: 0,
    lap: 0,
    progress: 0,
    finished: false,
    finishTime: 0,
    // The AI's lane offset, so rivals do not all drive the same line.
    lane: 0,
    // Skid puffs the renderer draws this frame.
    skidding: false,
  };
}

/**
 * Drive one fixed step. `control` is { steer: -1..1, throttle: 0..1, brake: 0..1 }.
 * Returns nothing; the car's position, speed and slide are updated in place.
 */
export function stepCar(car, control, dt, track) {
  const steer = Math.max(-1, Math.min(1, control.steer));
  const speedFactor = 1 / (1 + Math.abs(car.speed) / 420);
  car.angle += steer * CAR.steerRate * speedFactor * dt * Math.sign(car.speed || 1);

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  if (control.throttle > 0) {
    car.speed += CAR.accel * control.throttle * dt * (1 - car.speed / CAR.topSpeed);
  }
  if (control.brake > 0) {
    car.speed -= CAR.brake * control.brake * dt * Math.sign(car.speed);
    if (Math.abs(car.speed) < 8 && control.brake > 0) car.speed = -CAR.reverseTop * 0.4;
  }
  if (control.throttle <= 0 && control.brake <= 0) {
    // Gentle rolling drag when neither pedal is pressed.
    car.speed -= car.speed * 0.25 * dt;
  }
  if (car.speed > CAR.topSpeed) car.speed = CAR.topSpeed;
  if (car.speed < -CAR.reverseTop) car.speed = -CAR.reverseTop;

  // Velocity chases the heading: the gap between them is the drift.
  const targetVx = forwardX * car.speed;
  const targetVy = forwardY * car.speed;
  const grip = car.offRoad ? CAR.grip * 0.45 : CAR.grip;
  car.vx += (targetVx - car.vx) * Math.min(1, grip * dt);
  car.vy += (targetVy - car.vy) * Math.min(1, grip * dt);
  const sideX = -forwardY;
  const sideY = forwardX;
  car.slide = Math.abs(car.vx * sideX + car.vy * sideY);
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Off the asphalt the car bogs down and throws dust.
  const near = track.nearest(car.x, car.y, car.sample);
  car.sample = near.index;
  car.offRoad = near.distance > track.halfWidth - 4;
  if (car.offRoad && car.speed > 0) {
    car.speed -= car.speed * CAR.offRoadDrag * dt;
    car.vx *= 1 - 0.5 * dt;
    car.vy *= 1 - 0.5 * dt;
  }
  car.skidding = car.slide > CAR.driftSlide && Math.abs(car.speed) > 140;
}

/** Wrap an angle difference into -PI..PI. */
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * The rival brain: aim at a point ahead on the racing line, brake for the
 * corner after it, and hold a personal lane offset so the field spreads out.
 * When the car is off the racing line it aims straight back at the centre
 * line instead of chasing a far point, so it never cuts across the infield.
 * `skill` (0..1) sets how fast and how cleanly this rival drives.
 */
export function aiControl(car, track, skill, rivals) {
  const near = track.nearest(car.x, car.y, car.sample);
  // Only give up on the racing line when properly wide of it; the lane
  // offset alone must never trigger a recovery swerve.
  const offLine = near.distance > track.halfWidth * 0.55 || car.offRoad;
  let tx;
  let ty;
  if (offLine) {
    // Rejoin a little further up the road, not at the nearest point.
    [tx, ty] = track.pointAt(car.sample + 12, 0);
  } else {
    // A short lookahead hugs the racing line: a far target cuts the
    // corner's chord and throws the car onto the grass.
    const look = 10 + Math.abs(car.speed) * 0.02;
    const aheadIndex = car.sample + Math.round(look);
    [tx, ty] = track.pointAt(aheadIndex, car.lane);
  }
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const turn = angleDiff(wantAngle, car.angle);
  const steer = Math.max(-1, Math.min(1, turn * 1.8));

  // How sharp is the corner a little further on? Brake early for it.
  const corner = Math.abs(track.curvatureAt(car.sample + 20, 10));
  const cornerSpeed = 380 - Math.min(1, corner * 1.4) * 200;
  let targetSpeed = cornerSpeed * (0.82 + skill * 0.18);
  if (car.offRoad) targetSpeed = Math.min(targetSpeed, 120);

  // Nudge away from a car directly ahead so rivals do not pile into each other.
  let dodge = 0;
  for (const other of rivals) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d < 70 && d > 1) {
      const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
      if (ahead > 0) dodge += dx * -Math.sin(car.angle) + dy * Math.cos(car.angle) > 0 ? -0.4 : 0.4;
    }
  }
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 35 ? 1 : 0;
  return { steer: Math.max(-1, Math.min(1, steer + dodge)), throttle, brake };
}
