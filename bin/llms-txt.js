#!/usr/bin/env node
// llms-txt generate DIR --site-url URL --name NAME [--summary TEXT] [--optional /prefix]... [--out FILE]
// llms-txt check FILE
// Builds llms.txt (https://llmstxt.org format) from the title and meta description of every built page,
// or validates an existing file against that format. Exit 0 ok, 1 invalid, 2 usage error.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generate, validate } from "../lib/llms.js";
import { readPages } from "../lib/html.js";

export function run(argv) {
  const [cmd, target, ...rest] = argv.slice(2);
  const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  const all = (k) => rest.flatMap((v, i) => (v === k ? [rest[i + 1]] : []));
  if (cmd === "check" && target && existsSync(target)) {
    const problems = validate(readFileSync(target, "utf8"));
    for (const p of problems) console.log("FAIL " + p);
    console.log(problems.length ? `${problems.length} problem(s)` : "OK: valid llms.txt");
    return problems.length ? 1 : 0;
  }
  if (cmd === "generate" && target && existsSync(target) && opt("--site-url") && opt("--name")) {
    const text = generate(readPages(target), { name: opt("--name"), summary: opt("--summary"), siteUrl: opt("--site-url"), optional: all("--optional") });
    if (opt("--out")) { writeFileSync(opt("--out"), text); console.log("wrote " + opt("--out")); } else process.stdout.write(text);
    return 0;
  }
  console.error("usage: llms-txt generate DIR --site-url URL --name NAME [--summary T] [--optional /p] [--out F] | llms-txt check FILE");
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(run(process.argv));
