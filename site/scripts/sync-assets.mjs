#!/usr/bin/env node
/**
 * Syncs canonical vector maps, rule figures, and Print-and-Play PDFs from docs/
 * into site/public/assets/ so the GitHub Pages site never drifts from source artifacts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(siteRoot, "..");
const outDir = path.join(siteRoot, "public", "assets");

const COPIES = [
  ["docs/scenarios/austerlitz/map.svg", "austerlitz-map.svg"],
  ["docs/scenarios/austerlitz/setup.svg", "austerlitz-setup.svg"],
  ["docs/scenarios/austerlitz/counters.svg", "austerlitz-counters.svg"],
  ["docs/scenarios/austerlitz/map-print-arch-c.pdf", "austerlitz-map-arch-c.pdf"],
  ["docs/scenarios/austerlitz/counters-letter.pdf", "austerlitz-counters-letter.pdf"],
  ["docs/scenarios/austerlitz/rules-booklet-letter.pdf", "austerlitz-rules-booklet-letter.pdf"],
  ["docs/scenarios/ligny/map.svg", "ligny-map.svg"],
  ["docs/rules/figures/unit-legend.svg", "figures/unit-legend.svg"],
  ["docs/rules/figures/combat.svg", "figures/combat.svg"],
  ["docs/rules/figures/combat-combined.svg", "figures/combat-combined.svg"],
  ["docs/rules/figures/combat-bombardment.svg", "figures/combat-bombardment.svg"],
  ["docs/rules/figures/combat-retreat.svg", "figures/combat-retreat.svg"],
];

let copied = 0;
for (const [srcRel, dstRel] of COPIES) {
  const src = path.join(repoRoot, srcRel);
  const dst = path.join(outDir, dstRel);
  if (!fs.existsSync(src)) {
    console.warn(`[site:sync] Missing source asset: ${srcRel}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied++;
}

console.log(`[site:sync] Synced ${copied}/${COPIES.length} assets into site/public/assets/`);
