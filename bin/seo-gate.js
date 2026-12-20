#!/usr/bin/env node
// seo-gate DIR [--config gate.json] [--json]
// Checks every HTML page of a built site (head metadata, canonical, one h1, lang, image alt, JSON-LD syntax,
// duplicate titles and descriptions). Exit 0 clean, 1 problems found, 2 usage or read error.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, statSync } from "node:fs";
import { DEFAULTS, checkSite } from "../lib/rules.js";
import { readPages } from "../lib/html.js";

export function run(argv) {
  const args = argv.slice(2);
  const dir = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--config");
  const ci = args.indexOf("--config");
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) { console.error("usage: seo-gate DIR [--config gate.json] [--json]"); return 2; }
  let cfg = DEFAULTS;
  if (ci >= 0) {
    const cfgPath = args[ci + 1];
    if (!cfgPath || cfgPath.startsWith("--")) { console.error("usage: seo-gate DIR [--config gate.json] [--json]"); return 2; }
    let user;
    try {
      user = JSON.parse(readFileSync(cfgPath, "utf8"));
    } catch (e) {
      console.error(`invalid config ${cfgPath}: ${e.message}`);
      return 2;
    }
    if (!user || typeof user !== "object" || Array.isArray(user)) {
      console.error(`invalid config ${cfgPath}: expected a JSON object`);
      return 2;
    }
    cfg = { ...DEFAULTS, ...user, title: { ...DEFAULTS.title, ...(user.title || {}) }, description: { ...DEFAULTS.description, ...(user.description || {}) } };
  }
  const pages = readPages(dir);
  if (pages.length === 0) { console.error("no HTML pages found in " + dir); return 2; }
  const problems = checkSite(pages, cfg);
  if (args.includes("--json")) console.log(JSON.stringify({ pages: pages.length, problems }, null, 2));
  else {
    for (const p of problems) console.log(`FAIL ${p.route} [${p.rule}] ${p.message}`);
    console.log(problems.length ? `${problems.length} problem(s) in ${pages.length} page(s)` : `OK: ${pages.length} page(s) checked`);
  }
  return problems.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(run(process.argv));
