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

// HTML numeric references 128-159 map through the Windows-1252 table (HTML spec, "numeric character reference end state")
const C1 = { 128: 0x20ac, 130: 0x201a, 131: 0x192, 132: 0x201e, 133: 0x2026, 134: 0x2020, 135: 0x2021, 136: 0x2c6, 137: 0x2030, 138: 0x160,
  139: 0x2039, 140: 0x152, 142: 0x17d, 145: 0x2018, 146: 0x2019, 147: 0x201c, 148: 0x201d, 149: 0x2022, 150: 0x2013, 151: 0x2014,
  152: 0x2dc, 153: 0x2122, 154: 0x161, 155: 0x203a, 156: 0x153, 158: 0x17e, 159: 0x178 };
const codePoint = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(C1[n] ?? n) : "\ufffd");
const NAMED = { nbsp: " ", amp: "&", AMP: "&", quot: '"', QUOT: '"', apos: "'", lt: "<", LT: "<", gt: ">", GT: ">" };
// one pass, so an escaped entity (&#38;lt;) is decoded once and stays literal text; names are case-sensitive as in HTML;
// numeric references without the final ";" are recovered as browsers do
const decode = (s) => s.replace(/&(?:#[xX]([0-9a-fA-F]+);?|#(\d+);?|(nbsp|amp|AMP|quot|QUOT|apos|lt|LT|gt|GT);)/g, (m, h, d, n) =>
  h ? codePoint(parseInt(h, 16)) : d ? codePoint(Number(d)) : NAMED[n]).replace(/\s+/g, " ").trim();

export function attr(tag, name) {
  const m = new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : null;
}

const RAW_TEXT_TAGS = new Set(["script", "style", "title", "textarea"]);

// Strip HTML comments in one pass without touching raw-text elements or quoted attributes.
function stripComments(html) {
  if (!html.includes("<!--")) return html;
  let out = "";
  let last = 0;
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    i = lt;
    if (html.startsWith("<!--", i)) {
      out += html.slice(last, i);
      let j = i + 4;
      if (html[j] === ">") j += 1;
      else if (html[j] === "-" && html[j + 1] === ">") j += 2;
      else {
        while (j < n) {
          if (html[j] === "-" && html[j + 1] === "-") {
            if (html[j + 2] === ">") { j += 3; break; }
            if (html[j + 2] === "!" && html[j + 3] === ">") { j += 4; break; }
          }
          j++;
        }
      }
      i = last = j;
      continue;
    }
    const c = html.charCodeAt(i + 1);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
      let k = i + 2;
      while (k < n) {
        const ch = html.charCodeAt(k);
        if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57) || ch === 45) k++;
        else break;
      }
      const tag = html.slice(i + 1, k).toLowerCase();
      i = k;
      while (i < n && html[i] !== ">") {
        const ch = html[i];
        if (ch === '"' || ch === "'") {
          const q = html.indexOf(ch, i + 1);
          i = q >= 0 ? q + 1 : n;
        } else {
          i++;
        }
      }
      if (i < n) i++;
      if (RAW_TEXT_TAGS.has(tag)) {
        const closeRe = new RegExp(`</${tag}(?=[\\s/>])`, "gi");
        closeRe.lastIndex = i;
        const cm = closeRe.exec(html);
        if (cm) {
          const end = html.indexOf(">", cm.index + cm[0].length);
          i = end >= 0 ? end + 1 : n;
        }
      }
      continue;
    }
    i++;
  }
  return last === 0 ? html : out + html.slice(last);
}

export function parsePage(html) {
  const clean = stripComments(html);
  const tags = (name) => [...clean.matchAll(new RegExp("<" + name + "\\b[^>]*>", "gi"))].map((m) => m[0]);
  const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(clean);
  const metas = tags("meta");
  const meta = (key, by = "name") => {
    const m = metas.find((x) => (attr(x, by) || "").toLowerCase() === key);
    return m ? attr(m, "content") : null;
  };
  const links = tags("link");
  const canonicals = links.filter((l) => (attr(l, "rel") || "").toLowerCase().split(/\s+/).includes("canonical")).map((l) => attr(l, "href"));
  const jsonld = [...clean.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim());
  const imgs = tags("img");
  const htmlTag = /<html\b[^>]*>/i.exec(clean);
  return {
    title: t ? decode(t[1]) : null,
    description: meta("description"),
    robots: meta("robots"),
    canonicals,
    jsonld,
    h1: (clean.match(/<h1\b[^>]*>/gi) || []).length,
    lang: htmlTag ? attr(htmlTag[0], "lang") : null,
    imagesWithoutAlt: imgs.filter((i) => attr(i, "alt") === null && (attr(i, "role") || "") !== "presentation").length,
  };
}

export function readPages(dir) {
  return walkHtml(dir).map((f) => ({ file: f, route: routeOf(dir, f), ...parsePage(readFileSync(f, "utf8")) }));
}
