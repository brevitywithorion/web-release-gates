import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parsePage, routeOf } from "../lib/html.js";
import { generate, validate } from "../lib/llms.js";
import { ratio, passes } from "../lib/contrast.js";
import { checkJsonLd, parseRobots, crawlerAccess } from "../lib/ai.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = (tool, ...args) => spawnSync("node", [join(ROOT, "bin", tool + ".js"), ...args], { encoding: "utf8" });

const page = ({ title = "A good page title here", desc = "A description that is long enough to pass the default minimum length rule.", canonical = "https://example.com/", h1 = 1, lang = 'lang="en"', extra = "", body = "" } = {}) =>
  `<!doctype html><html ${lang}><head><title>${title}</title><meta name="description" content="${desc}">${canonical ? `<link rel="canonical" href="${canonical}">` : ""}${extra}</head><body>${"<h1>Hi</h1>".repeat(h1)}${body}</body></html>`;

function site(files) {
  const d = mkdtempSync(join(tmpdir(), "gates-"));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(d, name)), { recursive: true });
    writeFileSync(join(d, name), content);
  }
  return d;
}

test("routeOf maps file paths to routes", () => {
  assert.equal(routeOf("dist", "dist/index.html"), "/");
  assert.equal(routeOf("dist", "dist/blog/index.html"), "/blog/");
  assert.equal(routeOf("dist", "dist/about.html"), "/about");
  assert.equal(routeOf("dist", "dist/reindex.html"), "/reindex");
  assert.equal(routeOf("dist", "dist/blog/myindex.html"), "/blog/myindex");
});

test("parsePage extracts head data", () => {
  const p = parsePage(page({ extra: '<script type="application/ld+json">{"@type":"Thing"}</script>', body: '<img src="a.png">' }));
  assert.equal(p.title, "A good page title here");
  assert.deepEqual(p.canonicals, ["https://example.com/"]);
  assert.equal(p.h1, 1); assert.equal(p.lang, "en");
  assert.equal(p.jsonld.length, 1); assert.equal(p.imagesWithoutAlt, 1);
});

test("seo-gate passes a good site and fails each broken rule", () => {
  const good = site({ "index.html": page(), "about/index.html": page({ title: "About this example site", desc: "A different description that is also long enough for the rule.", canonical: "https://example.com/about/" }) });
  assert.equal(cli("seo-gate", good).status, 0);
  const cases = [
    ["title-length", page({ title: "Hi" })],
    ["title-truncated", page({ title: "A title that was cut off with an ellipsis\u2026" })],
    ["description", page({ desc: "" }).replace(/<meta name="description"[^>]*>/, "")],
    ["description-length", page({ desc: "short" })],
    ["canonical", page({ canonical: "" })],
    ["canonical-https", page({ canonical: "http://example.com/" })],
    ["h1", page({ h1: 2 })],
    ["lang", page({ lang: "" })],
    ["image-alt", page({ body: '<img src="x.png">' })],
    ["jsonld", page({ extra: '<script type="application/ld+json">{bad</script>' })],
  ];
  for (const [rule, html] of cases) {
    const r = cli("seo-gate", site({ "index.html": html }));
    assert.equal(r.status, 1, rule);
    assert.match(r.stdout, new RegExp("\\[" + rule + "\\]"), rule);
  }
});

test("seo-gate: duplicates, noindex skip and config overrides", () => {
  const dup = site({ "a/index.html": page({ canonical: "https://example.com/a/" }), "b/index.html": page({ canonical: "https://example.com/b/" }) });
  assert.match(cli("seo-gate", dup).stdout, /title-duplicate/);
  const noindex = site({ "index.html": page({ title: "x", extra: '<meta name="robots" content="noindex">' }) });
  assert.equal(cli("seo-gate", noindex).status, 0);
  const cfg = join(mkdtempSync(join(tmpdir(), "cfg-")), "gate.json");
  writeFileSync(cfg, JSON.stringify({ title: { min: 2, max: 200 } }));
  assert.equal(cli("seo-gate", site({ "index.html": page({ title: "Hi" }) }), "--config", cfg).status, 0);
});

test("seo-gate usage errors", () => {
  assert.equal(cli("seo-gate").status, 2);
  assert.equal(cli("seo-gate", site({ "x.txt": "no html" })).status, 2);
});

test("llms.txt: generate follows the format and validates; invalid files fail", () => {
  const d = site({ "index.html": page({ title: "Home page of the example" }), "guides/start/index.html": page({ title: "Getting started guide", canonical: "https://example.com/guides/start/" }),
    "legal/index.html": page({ title: "Legal notice for the site", canonical: "https://example.com/legal/" }) });
  const out = join(d, "llms.txt");
  assert.equal(cli("llms-txt", "generate", d, "--site-url", "https://example.com", "--name", "Example", "--summary", "A sample site.", "--optional", "/legal", "--out", out).status, 0);
  const text = readFileSync(out, "utf8");
  assert.match(text, /^# Example\n\n> A sample site\.\n/);
  assert.match(text, /## Guides\n\n- \[Getting started guide\]\(https:\/\/example\.com\/guides\/start\/\)/);
  assert.ok(text.indexOf("## Optional") > text.indexOf("## Guides"));
  assert.equal(cli("llms-txt", "check", out).status, 0);
  assert.deepEqual(validate(text), []);
  assert.ok(validate("no heading").length >= 2);
  assert.ok(validate("# T\n\n> s\n\n## S\n\n- not a link\n").some((p) => /malformed/.test(p)));
  assert.equal(cli("llms-txt").status, 2);
});

test("contrast ratio matches known WCAG values", () => {
  assert.equal(Math.round(ratio("#000", "#fff")), 21);
  assert.equal(passes("#777777", "#ffffff").passed, false);
  assert.equal(passes("#767676", "#ffffff").passed, true);
  assert.equal(passes("#777777", "#ffffff", { large: true }).passed, true);
  assert.equal(passes("#767676", "#ffffff", { level: "AAA" }).passed, false);
  assert.equal(cli("contrast", "#000", "#fff").status, 0);
  assert.equal(cli("contrast", "#aaa", "#fff").status, 1);
  assert.equal(cli("contrast", "red", "#fff").status, 2);
});

test("robots parsing and crawler access", () => {
  const r = parseRobots("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: https://example.com/sitemap.xml\n");
  assert.equal(crawlerAccess(r, "GPTBot"), "blocked");
  assert.equal(crawlerAccess(r, "ClaudeBot"), "allowed");
  assert.deepEqual(r.sitemaps, ["https://example.com/sitemap.xml"]);
});

test("JSON-LD checks required properties and context", () => {
  assert.deepEqual(checkJsonLd('{"@context":"https://schema.org","@type":"Organization","name":"X"}'), []);
  assert.ok(checkJsonLd('{"@type":"Organization"}').some((p) => /@context/.test(p)));
  assert.ok(checkJsonLd('{"@context":"https://schema.org","@type":"FAQPage"}').some((p) => /mainEntity/.test(p)));
  assert.ok(checkJsonLd('{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Q"}]}').some((p) => /acceptedAnswer/.test(p)));
  assert.deepEqual(checkJsonLd('{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Q","acceptedAnswer":{"@type":"Answer","text":"A"}}]}'), []);
  assert.deepEqual(checkJsonLd("{nope"), ["invalid JSON"]);
});

test("ai-readiness: full site passes; blocked robots, bad llms.txt and bad JSON-LD fail", () => {
  const llms = "# Ex\n\n> Summary.\n\n## Pages\n\n- [Home](https://example.com/): Home page\n";
  const ok = site({ "index.html": page(), "robots.txt": "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n", "sitemap.xml": "<urlset/>", "llms.txt": llms });
  const r = cli("ai-readiness", ok, "--require-llms");
  assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /GPTBot: allowed/);
  assert.equal(cli("ai-readiness", site({ "index.html": page(), "robots.txt": "User-agent: *\nDisallow: /\n" })).status, 1);
  assert.equal(cli("ai-readiness", site({ "index.html": page() }), "--require-llms").status, 1);
  assert.equal(cli("ai-readiness", site({ "index.html": page(), "llms.txt": "oops" })).status, 1);
  const badLd = page({ extra: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage"}</script>' });
  assert.equal(cli("ai-readiness", site({ "index.html": badLd })).status, 1);
  assert.equal(cli("ai-readiness", site({ "index.html": page(), "robots.txt": "User-agent: *\nAllow: /\n" }), "--crawlers", "MyBot").stdout.includes("MyBot"), true);
});

test("a11y-gate: self-test, good page passes, broken page fails", () => {
  assert.equal(cli("a11y-gate", "--self-test").status, 0);
  const good = site({ "index.html": page({ body: '<main><img src="a.png" alt="A chart"><button>Save</button></main>' }) });
  const r = cli("a11y-gate", good);
  assert.equal(r.status, 0, r.stdout);
  const bad = site({ "index.html": page({ body: '<img src="a.png"><button></button>' }) });
  const rb = cli("a11y-gate", bad);
  assert.equal(rb.status, 1); assert.match(rb.stdout, /image-alt|button-name/);
  assert.equal(cli("a11y-gate", bad, "--min-impact", "critical").status, 1);
  assert.equal(cli("a11y-gate").status, 2);
});

test("crawlerAccess treats Disallow: /* and repeated groups as blocking", () => {
  assert.equal(crawlerAccess(parseRobots("User-agent: *\nDisallow: /*\n"), "GPTBot"), "blocked");
  assert.equal(crawlerAccess(parseRobots("User-agent: *\nDisallow: /private\n\nUser-agent: *\nDisallow: /\n"), "GPTBot"), "blocked");
  assert.equal(crawlerAccess(parseRobots("User-agent: *\nAllow: /\n\nUser-agent: *\nDisallow: /\n"), "GPTBot"), "allowed");
});

test("parsePage decodes hex and named entities in the title", () => {
  assert.equal(parsePage("<title>It&#x27;s&nbsp;here &#8217;</title>").title, "It's here \u2019");
  // decoded once: an escaped entity stays literal text
  assert.equal(parsePage("<title>&#38;lt;b&amp;gt;</title>").title, "&lt;b&gt;");
  // names are case-sensitive as in HTML; 128-159 use the HTML replacement table
  assert.equal(parsePage("<title>&NbSp;&AMP;&#X41;</title>").title, "&NbSp;&A");
  assert.equal(parsePage("<title>It&#39s &#x41 x</title>").title, "It's A x");
  assert.equal(parsePage("<title>&#128;&#146;&#x9F;</title>").title, "\u20ac\u2019\u0178");
  assert.equal(parsePage('<meta name="description" content="It&#x27;s&nbsp;here &#8217;">').description, "It's here \u2019");
});

test("checkJsonLd does not throw on @type names inherited from Object", () => {
  for (const t of ["toString", "constructor", "__proto__"]) {
    assert.deepEqual(checkJsonLd(JSON.stringify({ "@context": "https://schema.org", "@type": t })), []);
  }
});

test("JSON-LD @graph root requires @context", () => {
  // @graph without @context should fail (inconsistent with plain object handling)
  assert.ok(checkJsonLd('{"@graph":[{"@type":"Organization","name":"X"}]}').some((p) => /@context/.test(p)));
});

test("parsePage and seo-gate ignore HTML comments when counting h1 and images", () => {
  const commented = page({
    body: `<!-- <h1>Old title</h1> -->
      <!--
        <h1>Draft heading</h1>
        <img src="draft.png">
      -->
      <img src="hero.png" alt="Hero">`,
  });
  const parsed = parsePage(commented);
  assert.equal(parsed.h1, 1);
  assert.equal(parsed.imagesWithoutAlt, 0);
  assert.equal(cli("seo-gate", site({ "index.html": commented })).status, 0);

  // Only h1 is inside a comment -> seo-gate fails [h1] with 0 found
  const onlyCommentedH1 = page({ h1: 0, body: "<!-- <h1>Hidden</h1> -->" });
  const r = cli("seo-gate", site({ "index.html": onlyCommentedH1 }));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[h1\].*found 0/);

  // Abrupt-closing empty comments (<!--> and <!--->) and --!> do not swallow real tags
  const html5Comments = parsePage(`<!--><h1>One</h1><!---><img src="a.png"><!-- c --!><!-- <img src="b.png"> -->`);
  assert.equal(html5Comments.h1, 1);
  assert.equal(html5Comments.imagesWithoutAlt, 1);

  // Unclosed comment ignores trailing tags through EOF
  const unclosed = parsePage(`<h1>One</h1><!-- <h1>Two</h1><img src="x.png">`);
  assert.equal(unclosed.h1, 1);
  assert.equal(unclosed.imagesWithoutAlt, 0);

  // Comment-like text inside quoted attributes, <title>, and JSON-LD <script> is preserved
  const preserved = parsePage(page({
    title: "Café <!-- not a comment --> guide",
    extra: '<script type="application/ld+json">{"@type":"Thing","description":"<!-- keep -->"}</script>',
    body: '<img src="a.png" data-open="<!--" alt="Real alt" data-close="-->"><!-- <img src="b.png"> -->',
  }));
  assert.equal(preserved.title, "Café <!-- not a comment --> guide");
  assert.equal(preserved.jsonld[0], '{"@type":"Thing","description":"<!-- keep -->"}');
  assert.equal(preserved.h1, 1);
  assert.equal(preserved.imagesWithoutAlt, 0);
});

test("comment-like text that a browser does not treat as a comment is kept", () => {
  // "<!--" inside a script string is script text, and the real comment after the script is still removed
  const script = parsePage('<script>var a = "<!--";</script><h1>One</h1><img src="a.png"><!-- <img src="b.png"> -->');
  assert.equal(script.h1, 1);
  assert.equal(script.imagesWithoutAlt, 1);

  // A bogus comment (<!x ...>) ends at the first ">", so the "<!--" inside it does not start a comment
  const bogus = parsePage('<!x <!-- ><h1>One</h1>');
  assert.equal(bogus.h1, 1);

  // Inside SVG, <![CDATA[ ... ]]> is text, so comment markers there are not comments
  const cdata = parsePage('<svg><![CDATA[<!-- <p>x</p> ]]></svg><!-- <h1>Two</h1> --><h1>One</h1>');
  assert.equal(cdata.h1, 1);

  // Comments inside <template> are removed too
  const template = parsePage('<template><!-- <h1>Two</h1><img src="b.png"> --></template><h1>One</h1>');
  assert.equal(template.h1, 1);
  assert.equal(template.imagesWithoutAlt, 0);

  // Offsets stay aligned after astral characters and CRLF line endings
  const offsets = parsePage('<p>😀😀</p>\r\n<!--\r\n<h1>Two</h1><img src="b.png">\r\n-->\r\n<h1>One</h1><html lang="fr">');
  assert.equal(offsets.h1, 1);
  assert.equal(offsets.imagesWithoutAlt, 0);
});
