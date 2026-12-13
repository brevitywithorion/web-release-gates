#!/usr/bin/env node
// contrast FOREGROUND BACKGROUND [--level AA|AAA] [--large]
// WCAG contrast ratio of two colors (#rgb, #rrggbb or rgb(r,g,b)). Exit 0 passes, 1 fails, 2 usage error.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { passes } from "../lib/contrast.js";

export function run(argv) {
  const args = argv.slice(2);
  const li = args.indexOf("--level");
  const level = li >= 0 ? args[li + 1] : "AA";
  const colors = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--level");
  if (colors.length !== 2 || !["AA", "AAA"].includes(level)) { console.error("usage: contrast FG BG [--level AA|AAA] [--large]"); return 2; }
  try {
    const r = passes(colors[0], colors[1], { level, large: args.includes("--large") });
    console.log(`${r.passed ? "PASS" : "FAIL"} ratio ${r.ratio}:1 (needs ${r.need}:1 for ${level}${args.includes("--large") ? " large text" : ""})`);
    return r.passed ? 0 : 1;
  } catch (e) { console.error(e.message); return 2; }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(run(process.argv));
