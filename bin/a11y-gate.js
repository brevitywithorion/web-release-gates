#!/usr/bin/env node
// a11y-gate DIR [--min-impact serious|critical|moderate|minor] [--json]
// a11y-gate --self-test
// Runs axe-core (in jsdom) on every HTML page of a built site and fails on violations at or above --min-impact.
// --self-test checks that the gate itself works: a page with seeded defects MUST fail (exit 0 if it does).
// Exit 0 passed, 1 violations found, 2 usage or setup error. Mechanical help only: it does not replace manual review.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { audit, BROKEN_PAGE, IMPACT } from "../lib/axe.js";
import { readPages } from "../lib/html.js";

export async function run(argv) {
  const args = argv.slice(2);
  if (args.includes("--self-test")) {
    const v = await audit(BROKEN_PAGE, { minImpact: "serious" });
    console.log(v.length ? `self-test OK: seeded defects detected (${v.map((x) => x.id).join(", ")})` : "self-test FAILED: the broken page passed");
    return v.length ? 0 : 1;
  }
  const mi = args.indexOf("--min-impact");
  const rawMinImpact = mi >= 0 ? args[mi + 1] : "serious";
  const minImpact = typeof rawMinImpact === "string" ? rawMinImpact.toLowerCase() : "";
  const dir = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--min-impact");
  if (!dir || !existsSync(dir) || !IMPACT.includes(minImpact)) { console.error("usage: a11y-gate DIR [--min-impact serious|critical|moderate|minor] [--json] | a11y-gate --self-test"); return 2; }
  const pages = readPages(dir);
  if (!pages.length) { console.error("no HTML pages found in " + dir); return 2; }
  const report = [];
  for (const p of pages) report.push({ route: p.route, violations: await audit(readFileSync(p.file, "utf8"), { minImpact }) });
  const bad = report.filter((r) => r.violations.length);
  if (args.includes("--json")) console.log(JSON.stringify({ pages: pages.length, report: bad }, null, 2));
  else {
    for (const r of bad) for (const v of r.violations) console.log(`FAIL ${r.route} [${v.id}] ${v.impact}: ${v.help} (${v.nodes} node(s))`);
    console.log(bad.length ? `${bad.length} page(s) with violations` : `OK: ${pages.length} page(s) without ${minImpact}+ violations`);
  }
  return bad.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) run(process.argv).then((c) => process.exit(c));
