// SKY ATLAS hand-in program.
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit library, byte for byte
// reproducible: sorted walks, no timestamps, no randomness.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps from the competition kit: dossier text 160 KiB, at most 4
// screenshots of at most 256 KiB, game tree within the platform caps.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function requireDir(name: string): string {
  const path = join(repoRoot, name);
  if (!existsSync(path)) {
    throw new Error(`SKY ATLAS hand-in: missing ${name}/ beside main.ts`);
  }
  return path;
}

function main(): void {
  const gameDir = requireDir('game');
  const shotsDir = requireDir('screenshots');
  mkdirSync(outputDir, { recursive: true });
  // Start clean so two runs write identical bytes even over a stale output.
  for (const name of ['game', 'screenshots', 'dossier.json']) {
    rmSync(join(outputDir, name), { recursive: true, force: true });
  }
  cpSync(gameDir, join(outputDir, 'game'), { recursive: true });
  cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
  const dossier = buildDossier(repoRoot, CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `SKY ATLAS: game/ and screenshots/ copied, dossier.json ${dossier.length} bytes -> ${outputDir}`,
  );
}

main();
