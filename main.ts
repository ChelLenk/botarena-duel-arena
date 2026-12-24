// BotArena v2 — make.fun kit entry point (Node 22, standard library only).
// Writes game/ (explicit allowlist only, so leftover files in the repo can
// never leak into the dossier), screenshots/ (from embedded base64 data,
// since the repo snapshot is text-only) and dossier.json to the output dir.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from "./vendor/makefun-game.ts";
import { SCREENSHOTS } from "./screenshots-data.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? "/output";

// Allowlist: exactly the v2 game files, nothing else from game/.
const GAME_FILES = ["index.html"];

mkdirSync(join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });

for (const file of GAME_FILES) {
  copyFileSync(join(repoRoot, "game", file), join(out, "game", file));
}

for (const [name, base64] of Object.entries(SCREENSHOTS)) {
  writeFileSync(join(out, "screenshots", name), Buffer.from(base64, "base64"));
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log(
    `BotArena v2: wrote game/${GAME_FILES.join(", game/")}, ` +
      `${Object.keys(SCREENSHOTS).length} screenshots and dossier.json ` +
      `(${dossier.length} bytes; caps: dossier<=${DOSSIER_MAX_BYTES}, ` +
      `images<=${DOSSIER_MAX_IMAGES}, index<=${INDEX_HTML_MAX_BYTES}, ` +
      `path<=${GAME_PATH_MAX_BYTES}) to ${out}`,
  );
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`Dossier error: ${error.message}`);
  }
  throw error;
}
