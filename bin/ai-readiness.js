#!/usr/bin/env node
// ai-readiness DIR [--require-llms] [--crawlers GPTBot,ClaudeBot,...] [--json]
// Static audit of a built site for automated crawlers: robots.txt (per-crawler access, sitemap line), sitemap.xml,
// llms.txt format, and JSON-LD well-formedness (required properties per type). Rules and sources: see README.
// Exit 0 no failures (warnings allowed), 1 failures, 2 usage error.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { AI_CRAWLERS, checkJsonLd, crawlerAccess, parseRobots } from "../lib/ai.js";
import { readPages } from "../lib/html.js";
import { validate } from "../lib/llms.js";

export function audit(dir, { requireLlms = false, crawlers = AI_CRAWLERS } = {}) {
  const findings = [];
  const add = (level, rule, message) => findings.push({ level, rule, message });
  const robotsPath = join(dir, "robots.txt");
  if (!existsSync(robotsPath)) add("warn", "robots", "no robots.txt");
  else {
    const robots = parseRobots(readFileSync(robotsPath, "utf8"));
    if (robots.sitemaps.length === 0) add("warn", "robots-sitemap", "robots.txt has no Sitemap line");
    for (const c of crawlers) {
      const access = crawlerAccess(robots, c);
      add(access === "blocked" ? "info" : "info", "crawler-" + c, `${c}: ${access}`);
    }
    const all = crawlerAccess(robots, "*");
    if (all === "blocked") add("fail", "robots-blocks-all", "robots.txt disallows / for all crawlers");
  }
  if (!existsSync(join(dir, "sitemap.xml")) && !existsSync(join(dir, "sitemap-index.xml"))) add("warn", "sitemap", "no sitemap.xml or sitemap-index.xml");
  const llms = join(dir, "llms.txt");
  if (!existsSync(llms)) add(requireLlms ? "fail" : "warn", "llms-txt", "no llms.txt");
  else for (const p of validate(readFileSync(llms, "utf8"))) add("fail", "llms-txt", p);
  for (const page of readPages(dir)) {
    page.jsonld.forEach((raw, i) => {
      for (const p of checkJsonLd(raw)) add("fail", "jsonld", `${page.route} block ${i + 1}: ${p}`);
    });
  }
  return findings;
}

export function run(argv) {
  const args = argv.slice(2);
  const ci = args.indexOf("--crawlers");
  const dir = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--crawlers");
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) { console.error("usage: ai-readiness DIR [--require-llms] [--crawlers A,B] [--json]"); return 2; }
  let crawlers = AI_CRAWLERS;
  if (ci >= 0) {
    const raw = args[ci + 1];
    if (!raw || raw.startsWith("--")) { console.error("usage: ai-readiness DIR [--require-llms] [--crawlers A,B] [--json]"); return 2; }
    crawlers = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!crawlers.length) { console.error("usage: ai-readiness DIR [--require-llms] [--crawlers A,B] [--json]"); return 2; }
  }
  const findings = audit(dir, { requireLlms: args.includes("--require-llms"), crawlers });
  const fails = findings.filter((f) => f.level === "fail");
  if (args.includes("--json")) console.log(JSON.stringify({ findings }, null, 2));
  else {
    for (const f of findings) console.log(`${f.level.toUpperCase().padEnd(4)} [${f.rule}] ${f.message}`);
    console.log(fails.length ? `${fails.length} failure(s)` : "OK: no failures");
  }
  return fails.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(run(process.argv));
