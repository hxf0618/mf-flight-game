// Kestrel Isles: Air Rally, a make.fun flight-game entry (Node 22, standard library only).
// The game itself is game/: static files a desktop browser opens offline (index.html, ES modules
// under game/src and three.js vendored as game/vendor/three.module.min.js). This program hands it
// in: it copies game/ and screenshots/ into the output folder and writes dossier.json, the summary
// the judge reads, using the unmodified make.fun library in vendor/.
//
// Play it: `node serve.ts`, then open http://localhost:8080.
// Locally, MAKEFUN_OUTPUT_DIR stands in for /output:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copied files keep readable permissions however the checkout was made.
function normalise(dir: string): void {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      chmodSync(path, 0o755);
      normalise(path);
    } else {
      chmodSync(path, 0o644);
    }
  }
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}
normalise(join(out, 'game'));
normalise(join(out, 'screenshots'));

// The scorer's caps: four screenshots of at most 256 KiB, at most 993 game files and 48 MiB,
// game paths of at most 1000 bytes, and 160 KiB of source text in the dossier.
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
chmodSync(join(out, 'dossier.json'), 0o644);
