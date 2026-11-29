// Tumbleyard entry program (Node 22, standard library only).
// The game is this directory's game/ folder — plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library,
// no network request) — and this program hands it in: it copies game/ and
// screenshots/ from beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of
// game files, in all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(listRefusals(out));
  process.exitCode = 1;
}

// A short, plain-English list of what buildDossier would refuse, so a local
// run shows every problem at once instead of only the first one.
function listRefusals(dir: string): string {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  const n = (v: number): string => v.toLocaleString('en-US');
  let entries = 0;
  let totalBytes = 0;
  const walk = (d: string): void => {
    let list;
    try {
      list = readdirSync(d, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${d} cannot be read`);
      return;
    }
    for (const e of list) {
      entries++;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) totalBytes += lstatSync(p).size;
      else found.push(`dossier: ${p} is a link or special file (game/ holds plain files only)`);
    }
  };
  if (!existsSync(join(gameDir, 'index.html'))) found.push('dossier: game/index.html is missing (the page a browser opens, at game/ root)');
  walk(gameDir);
  if (entries > 993) found.push(`dossier cap: game/ has ${n(entries)} files and directories (max 993)`);
  if (totalBytes > 50331648) found.push(`dossier cap: game/ files come to ${n(totalBytes)} bytes (max 48 MiB)`);
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir).filter((f) => !f.startsWith('.')).sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
    if (shots.length > 4) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max 4)`);
    for (const s of shots) {
      const bytes = lstatSync(join(shotsDir, s)).size;
      if (bytes > 262144) found.push(`dossier cap: screenshots/${s} is ${n(bytes)} bytes (max 256 KiB)`);
    }
  }
  return found.length === 0 ? '(no further problems found by this check)' : found.map((f) => `  ${f}`).join('\n');
}
