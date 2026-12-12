// Lentera Hutan hand-in program.
//
// Copies the playable game and its screenshots from this repository into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere),
// then writes dossier.json with the kit's buildDossier so the judge reads
// exactly the files that were handed in. The copy is sorted and byte-for-byte
// deterministic: two runs write identical output.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || "/output");

function copyTree(fromDir: string, toDir: string): number {
  let files = 0;
  mkdirSync(toDir, { recursive: true });
  const entries = readdirSync(fromDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(fromDir, entry.name);
    const to = join(toDir, entry.name);
    if (entry.isDirectory()) {
      files += copyTree(from, to);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
      files += 1;
    } else {
      throw new Error(`refusing to copy non-regular file: ${from}`);
    }
  }
  return files;
}

function requireDirectory(path: string, label: string): void {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`missing ${label} directory: ${path}`);
  }
}

function main(): void {
  const gameFrom = join(repoRoot, "game");
  const shotsFrom = join(repoRoot, "screenshots");
  requireDirectory(gameFrom, "game");
  requireDirectory(shotsFrom, "screenshots");
  if (!existsSync(join(gameFrom, "index.html"))) {
    throw new Error("game/index.html is missing");
  }

  mkdirSync(outputDir, { recursive: true });
  for (const name of ["game", "screenshots"]) {
    rmSync(join(outputDir, name), { recursive: true, force: true });
  }
  const gameFiles = copyTree(gameFrom, join(outputDir, "game"));
  const shotFiles = copyTree(shotsFrom, join(outputDir, "screenshots"));
  if (shotFiles < 3 || shotFiles > 4) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shotFiles}`);
  }

  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 256 * 1024 },
    game_max_files: 993,
    game_max_bytes: 48 * 1024 * 1024,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(
    `lentera-hutan: copied ${gameFiles} game files and ${shotFiles} screenshots, ` +
    `dossier.json ${dossier.byteLength} bytes -> ${outputDir}`,
  );
}

main();
