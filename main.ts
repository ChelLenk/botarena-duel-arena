// BotArena entry program (Node 22, standard library only): hands in
// the replayable sealed-bid duel arena in game/ — 30 delivery orders
// (size 1-5, ceiling 8-28), each bot starts on 24 capacity, hidden
// integer bids valid only above cost 3/unit and at/below the ceiling,
// lowest valid bid wins, equal bids go to the fixed left-seat
// priority (named in the log and its hash), winner earns bid - cost,
// and the same orders replay with seats swapped. Six deterministic
// built-in bots (Sprint volume, Marge margin, Taktik adaptive,
// Zufall-fix seeded-random, Sniper, Banker), five screens: Arena
// live duel (choose A/B/seed, step/play/pause/back), Replay from
// seed with why-won/lost per order, seed + duel-log hash, and a
// counterfactual panel pricing every lost order (winning bid, the
// exact bid that would have won given left-seat tie priority,
// losing margin, profit left on the table), round-robin Leaderboard
// (both seat orders, W/D/L, 3/1 league points, average score),
// Version comparison X vs Y against the same three opponents on the
// same seeds with changed orders listed, a what-if tuning lab
// (shift a bot's bids -6..+6, re-run the same seed vs the same
// opponent, score delta + flipped orders + full shift curve), and
// a Developer page (bot interface docs, custom-bot builder, JSON +
// CSV export of the full duel log, JSON import with hash check).
// Plain static files a desktop browser loads offline (game/index.html
// and its ES modules, no library and no network request). It copies
// game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the
// vendored make.fun library. The four screenshots are real headless-
// Chromium renders of the app's own ?shot= scenes: live duel mid-leg,
// replay stepped to a tie order, leaderboard, version comparison —
// seed and duel-log hash readable in the first two.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
// Allowlist copy: only this version's files enter the dossier, so
// leftovers from earlier versions in the repo cannot pollute it.
const gameFiles = [
  'index.html', 'style.css',
  'src/app.js', 'src/builtin-bots.js', 'src/counterfactual.js',
  'src/developer-log.js', 'src/duel-engine.js', 'src/leaderboard.js',
  'src/version-compare.js', 'src/whatif-lab.js',
];
for (const f of gameFiles) {
  mkdirSync(join(out, 'game', f, '..'), { recursive: true });
  cpSync(join(here, 'game', f), join(out, 'game', f));
}
mkdirSync(join(out, 'screenshots'), { recursive: true });
for (const f of ['1-arena.jpg', '2-replay.jpg', '3-leaderboard.jpg', '4-compare.jpg']) {
  if (existsSync(join(here, 'screenshots', f))) {
    cpSync(join(here, 'screenshots', f), join(out, 'screenshots', f));
  }
}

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
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
