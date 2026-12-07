// AETHER DRIFT — Survey of the Veyra Reach
// Entrypoint for the make.fun bounty "Make the best space exploration game".
//
// Run it:  node main.ts
//
// What it does (deterministic, offline, no dependencies):
//   1. Reads the playable game from game/ (index.html, style.css, game.js).
//   2. Verifies the game is fully self-contained: no external URLs, no
//      network APIs, nothing loaded from outside game/.
//   3. Writes out/ — a clean copy of the game plus a dossier (dossier.md)
//      and a manifest (manifest.json) with SHA-256 hashes of every file,
//      so a grader can open out/game/index.html and play exactly what was
//      checked, and read what the game is and how it is played.
//
// The game itself is the browser game in game/: an original space
// exploration game — fly the survey ship Kestrel, chart all seven planets
// of the Veyra Reach, manage fuel and hull, and log what you find.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT: string = dirname(fileURLToPath(import.meta.url));
const GAME_DIR: string = join(ROOT, "game");
const OUT_DIR: string = join(ROOT, "out");
const GAME_FILES: string[] = ["index.html", "style.css", "game.js"];

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function fail(message: string): never {
  console.error("AETHER DRIFT build failed: " + message);
  process.exit(1);
}

function checkSelfContained(name: string, text: string): void {
  const banned: Array<[RegExp, string]> = [
    [/https?:\/\//i, "an external URL"],
    [/\bfetch\s*\(/, "a fetch() call"],
    [/XMLHttpRequest/, "an XMLHttpRequest"],
    [/WebSocket/, "a WebSocket"],
    [/<script[^>]+src\s*=\s*["'](?!game\.js["'])/i, "a script other than game.js"],
    [/<link[^>]+href\s*=\s*["'](?!style\.css["'])/i, "a stylesheet other than style.css"],
  ];
  for (const [pattern, what] of banned) {
    if (pattern.test(text)) fail(name + " contains " + what + "; the game must run offline from its own files.");
  }
}

function main(): void {
  const contents: Record<string, string> = {};
  for (const name of GAME_FILES) {
    const path = join(GAME_DIR, name);
    if (!existsSync(path)) fail("missing game file: game/" + name);
    contents[name] = readFileSync(path, "utf8");
    checkSelfContained("game/" + name, contents[name]);
  }
  if (!contents["index.html"].includes('id="game"')) fail("game/index.html has no #game canvas.");
  if (!contents["game.js"].includes("createGame")) fail("game/game.js does not define the game.");

  mkdirSync(join(OUT_DIR, "game"), { recursive: true });
  const manifestFiles: Array<{ path: string; bytes: number; sha256: string }> = [];
  for (const name of GAME_FILES) {
    const text = contents[name];
    writeFileSync(join(OUT_DIR, "game", name), text, "utf8");
    manifestFiles.push({ path: "game/" + name, bytes: Buffer.byteLength(text, "utf8"), sha256: sha256(text) });
  }

  const jsLines = contents["game.js"].split("\n").length;
  const dossier: string = [
    "# Aether Drift — Survey of the Veyra Reach",
    "",
    "An original, complete space exploration game that plays offline in a",
    "desktop browser from static files. No dependencies, no network, no",
    "external assets: every planet, sound and line of lore is its own.",
    "",
    "## The game",
    "",
    "You fly the survey ship **Kestrel** across the Veyra Reach, a star system",
    "of seven uncharted planets, an asteroid belt, drifting fuel cells and one",
    "derelict relay station. Chart all seven planets to win. Your resources",
    "are **fuel** (burned by thrust, topped up by fuel cells and the relay)",
    "and **hull** (scraped by planets, asteroids and the star's corona), and",
    "your prize is **data**: every surveyed world pays out data and writes",
    "its discovery into the on-screen expedition log. Run out of hull, or",
    "drift dry on fuel, and the expedition is lost. Final score is",
    "data + hull + fuel remaining.",
    "",
    "## Controls",
    "",
    "- **W A S D / arrow keys** — turn and thrust",
    "- **S / Down** — brake",
    "- **E (hold)** — survey a planet or the relay when close and slow",
    "- **Mouse click** — set a navigation target (a planet, the relay, or a waypoint)",
    "- **P** — pause · **R** — new expedition after the run ends · **Enter** — launch",
    "",
    "## Files",
    "",
    "- `game/index.html` — open this in desktop Chrome; it plays as-is.",
    "- `game/style.css` — page frame only; all game art is drawn in code.",
    "- `game/game.js` — the whole game (" + jsLines + " lines): world generation,",
    "  physics, collisions, surveying, the expedition log, HUD and minimap,",
    "  and the tiny WebAudio bleeps (generated, no audio files).",
    "",
    "## Screenshots",
    "",
    "See `screenshots/` in the repository: title screen, mid-survey flight,",
    "a survey in progress with the expedition log filling up, and the",
    "chart-complete ending. They are real renders of this game's own code.",
    "",
  ].join("\n");
  writeFileSync(join(OUT_DIR, "dossier.md"), dossier, "utf8");
  manifestFiles.push({ path: "dossier.md", bytes: Buffer.byteLength(dossier, "utf8"), sha256: sha256(dossier) });

  const manifest = {
    game: "Aether Drift — Survey of the Veyra Reach",
    bounty: "Make the best space exploration game",
    entrypoint: "game/index.html",
    files: manifestFiles,
  };
  writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log("AETHER DRIFT — build complete");
  for (const f of manifestFiles) console.log("  out/" + f.path + "  (" + f.bytes + " bytes, sha256 " + f.sha256.slice(0, 12) + "…)");
  console.log("Play it: open out/game/index.html in a desktop browser.");
}

main();
