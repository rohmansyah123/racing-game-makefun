// Sunset Sprint — the hand-in program (Node 22, standard library only).
// The game is this directory's game/ folder: plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library and
// no network request). This program copies game/ and screenshots/ from beside
// itself to /output and writes /output/dossier.json, the summary the judge
// reads, using the vendored make.fun library. Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// and serve the game itself with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps: text_max_bytes shapes the dossier text; the rest refuse
// an entry the scorer would refuse (more than 4 screenshots or one over
// 256 KiB; more than 993 entries in game/ or 48 MiB of game files, or a path
// under game/ over 1000 bytes). game/ counts beside /output's own cap, so
// keep the game small and the screenshots few.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one found, each
  // with the path and the cap it is over, and exit 1. The grader keeps a
  // run's output from you, so a local run (above) is where you read this.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of `dir`, one line each, where
 * buildDossier itself stops at the first: a cap overrun or another rule a
 * file breaks. It reads only directory listings, file sizes and each
 * screenshot's first 8 bytes, so it stays quick even on a big tree.
 */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  // game/: plain files and directories only, within the file and byte caps.
  const gameDir = join(dir, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (path: string, rel: string) => {
    let items;
    try {
      items = readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${rel || 'game/'} cannot be read`);
      return;
    }
    for (const item of items) {
      const childRel = rel === '' ? item.name : `${rel}/${item.name}`;
      if (Buffer.byteLength(childRel) > (caps.game_path_max_bytes ?? 1000)) {
        found.push(`dossier cap: game/${childRel} is a path over ${n(caps.game_path_max_bytes ?? 1000)} bytes`);
      }
      entries += 1;
      const child = join(path, item.name);
      if (item.isDirectory()) walk(child, childRel);
      else if (item.isFile()) bytes += lstatSync(child).size;
      else found.push(`dossier: game/${childRel} is a symbolic link or special file (game/ holds plain files and directories only)`);
    }
  };
  try {
    if (!lstatSync(gameDir).isDirectory()) throw new Error('not a directory');
    walk(gameDir, '');
  } catch {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
  }
  if (entries > (caps.game_max_files ?? 993)) {
    found.push(`dossier cap: game/ has ${n(entries)} files and directories (max ${n(caps.game_max_files ?? 993)})`);
  }
  if (bytes > (caps.game_max_bytes ?? 50331648)) {
    found.push(`dossier cap: game/'s files come to ${n(bytes)} bytes (max ${n(caps.game_max_bytes ?? 50331648)})`);
  }
  const indexPath = join(gameDir, 'index.html');
  if (existsSync(indexPath)) {
    const size = lstatSync(indexPath).size;
    if (size > 1048576) found.push(`dossier cap: game/index.html is ${n(size)} bytes (max 1,048,576)`);
  } else {
    found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  }

  // screenshots/: 1 to 4 PNG or JPEG files, each within its byte cap.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = caps.screenshots?.max ?? 4;
  const maxShotBytes = caps.screenshots?.max_bytes ?? 262144;
  let shots: string[] = [];
  try {
    if (!lstatSync(shotsDir).isDirectory()) throw new Error('not a directory');
    shots = readdirSync(shotsDir).filter((name) => {
      try {
        return lstatSync(join(shotsDir, name)).isFile() && !name.startsWith('.');
      } catch {
        return false;
      }
    }).sort();
  } catch {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  }
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxShots) {
    found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
  }
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const size = lstatSync(path).size;
    if (size > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(size)} bytes (max ${n(maxShotBytes)})`);
    const head = readFileSync(path).subarray(0, 8);
    if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
