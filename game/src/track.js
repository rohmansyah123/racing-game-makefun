// The track: one closed loop drawn from a handful of control points through a
// Catmull-Rom spline, sampled into a dense centre line. Every other system
// asks the track three questions: where is the road here, how far along the
// lap is this point, and how sharp is the corner coming up.
import { TRACK } from './config.js';

// Control points of "Ember Loop", a hand-shaped circuit with a fast sweeper,
// a tight hairpin and a kinked back straight. The start/finish sits on the
// long straight at the bottom, index 0 of the samples.
const CONTROL = [
  [300, 640], [520, 690], [760, 660], [980, 700],
  [1120, 580], [1060, 400], [1140, 240], [980, 140],
  [700, 110], [430, 130], [230, 180], [150, 360],
  [210, 520],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centre line and everything derived from it. */
export function createTrack() {
  const points = [];
  const n = CONTROL.length;
  // Walk each spline segment in small steps so consecutive samples are close.
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    const steps = 24;
    for (let s = 0; s < steps; s += 1) {
      points.push(catmullRom(p0, p1, p2, p3, s / steps));
    }
  }
  // Resample to even spacing so "distance along the lap" is honest.
  const samples = resample(points, TRACK.sampleStep);
  const count = samples.length;
  const dist = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    dist[i + 1] = dist[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const totalLength = dist[count];
  // Unit tangent and left normal at each sample, for road edges and car placement.
  const tangent = samples.map((_, i) => {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  });
  const normal = tangent.map(([tx, ty]) => [-ty, tx]);

  // Curvature ahead of a sample: how much the road turns over the next stretch.
  // The AI reads this to decide when to brake.
  function curvatureAt(index, ahead) {
    const a = tangent[index % count];
    const b = tangent[(index + ahead) % count];
    const cross = a[0] * b[1] - a[1] * b[0];
    const dot = a[0] * b[0] + a[1] * b[1];
    return Math.atan2(cross, dot);
  }

  return {
    samples,
    count,
    totalLength,
    dist,
    tangent,
    normal,
    curvatureAt,
    halfWidth: TRACK.halfWidth,
    sectorCount: Math.floor(count / TRACK.sectorSamples),
    startIndex: 0,
    /** Index of the sample nearest (x, y); `from` seeds the search nearby. */
    nearest(x, y, from = 0) {
      let best = from;
      let bestD = Infinity;
      // Search a window around the last known sample: a car cannot teleport.
      const window = 30;
      for (let k = -window; k <= window; k += 1) {
        const i = (((from + k) % count) + count) % count;
        const dx = samples[i][0] - x;
        const dy = samples[i][1] - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      // Fall back to a full scan if the window found nothing close.
      if (bestD > 120 * 120) {
        for (let i = 0; i < count; i += 1) {
          const dx = samples[i][0] - x;
          const dy = samples[i][1] - y;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      return { index: best, distance: Math.sqrt(bestD) };
    },
    /** Distance along the lap (0..totalLength) of a sample index. */
    along(index) {
      return dist[((index % count) + count) % count];
    },
    /** World point at a sample, shifted sideways by `offset` pixels. */
    pointAt(index, offset = 0) {
      const i = ((index % count) + count) % count;
      const [x, y] = samples[i];
      const [nx, ny] = normal[i];
      return [x + nx * offset, y + ny * offset];
    },
    /** Heading of the road at a sample, in radians. */
    headingAt(index) {
      const [tx, ty] = tangent[((index % count) + count) % count];
      return Math.atan2(ty, tx);
    },
  };
}

/** Evenly spaced points along a closed polyline, about `step` apart. */
function resample(points, step) {
  const out = [[points[0][0], points[0][1]]];
  let sinceLast = 0;
  for (let i = 0; i < points.length; i += 1) {
    let a = points[i];
    const b = points[(i + 1) % points.length];
    let remaining = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (remaining + sinceLast >= step) {
      const need = step - sinceLast;
      const f = need / remaining;
      const next = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      out.push(next);
      remaining = Math.hypot(b[0] - next[0], b[1] - next[1]);
      a = next;
      sinceLast = 0;
    }
    sinceLast += remaining;
  }
  return out;
}
