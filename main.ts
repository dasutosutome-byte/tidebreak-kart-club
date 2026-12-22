// Tidebreak Kart Club — make.fun entry point (Node 22, no build step).
// Copies game/ and screenshots/ next to this file into the output directory
// (/output in the grader, or $MAKEFUN_OUTPUT_DIR locally) and writes the
// dossier.json summary using the vendored make.fun library, byte for byte
// the same computation the scorer runs.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`Tidebreak Kart Club: dossier written to ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
