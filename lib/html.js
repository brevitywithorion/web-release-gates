// Tiny, dependency-free HTML helpers for the checks that only need the <head> and a few tags.
// They are regular-expression based: good for static-site builds, not a full HTML parser.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export function walkHtml(dir) {
  const out = [];
  const visit = (d) => {
    for (const name of readdirSync(d)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const p = join(d, name);
      if (statSync(p).isDirectory()) visit(p);
      else if (/\.html?$/i.test(name)) out.push(p);
    }
  };
  visit(dir);
  return out.sort();
}

export function routeOf(dir, file) {
  let r = "/" + relative(dir, file).split(sep).join("/");
  r = r.replace(/(^|\/)index\.html?$/i, "$1");
  return r.length > 1 ? r.replace(/\.html?$/i, "") : r;
}

const codePoint = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "\ufffd");
const NAMED = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
// one pass, so an escaped entity (&#38;lt;) is decoded once and stays literal text
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(nbsp|amp|quot|apos|lt|gt));/gi, (m, h, d, n) =>
  h ? codePoint(parseInt(h, 16)) : d ? codePoint(Number(d)) : NAMED[n.toLowerCase()]).replace(/\s+/g, " ").trim();

export function attr(tag, name) {
  const m = new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : null;
}

export function parsePage(html) {
  const tags = (name) => [...html.matchAll(new RegExp("<" + name + "\\b[^>]*>", "gi"))].map((m) => m[0]);
  const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const metas = tags("meta");
  const meta = (key, by = "name") => {
    const m = metas.find((x) => (attr(x, by) || "").toLowerCase() === key);
    return m ? attr(m, "content") : null;
  };
  const links = tags("link");
  const canonicals = links.filter((l) => (attr(l, "rel") || "").toLowerCase().split(/\s+/).includes("canonical")).map((l) => attr(l, "href"));
  const jsonld = [...html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim());
  const imgs = tags("img");
  return {
    title: t ? decode(t[1]) : null,
    description: meta("description"),
    robots: meta("robots"),
    canonicals,
    jsonld,
    h1: (html.match(/<h1\b[^>]*>/gi) || []).length,
    lang: (/<html\b[^>]*>/i.exec(html) || [""])[0] ? attr(/<html\b[^>]*>/i.exec(html)[0], "lang") : null,
    imagesWithoutAlt: imgs.filter((i) => attr(i, "alt") === null && (attr(i, "role") || "") !== "presentation").length,
  };
}

export function readPages(dir) {
  return walkHtml(dir).map((f) => ({ file: f, route: routeOf(dir, f), ...parsePage(readFileSync(f, "utf8")) }));
}
