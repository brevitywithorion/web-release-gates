English | [Español](README.es.md)

# web-release-gates

Five small command-line gates to run on a **built static site** (a `dist/` folder) before you publish it. Plain Node, two dependencies (`axe-core`, `jsdom`, only for `a11y-gate`).

| Tool | What it checks |
| --- | --- |
| `seo-gate` | Per page: title and meta description (presence, length range, not cut off with an ellipsis), one `rel=canonical` (absolute https), exactly one `<h1>`, `lang`, images with `alt`, JSON-LD is valid JSON; across the site: duplicate titles and descriptions. |
| `llms-txt` | `generate` an `llms.txt` from the title and description of every built page, or `check` an existing file against the format. |
| `ai-readiness` | `robots.txt` (access of named crawlers, `Sitemap` line), `sitemap.xml`, `llms.txt` format, and JSON-LD well-formedness (required properties per type). |
| `a11y-gate` | [axe-core](https://github.com/dequelabs/axe-core) on every page, with a `--self-test` that proves the gate fails on a page with seeded defects. |
| `contrast` | WCAG contrast ratio of two colors, AA or AAA, normal or large text. |

## We install it for you

Rather not set it up yourself? We can do it for you:

- put the SEO, AI-readiness and accessibility gates in your site's CI so that, once blocking is enabled, a build that fails them does not get published;
- tune the thresholds and checks to your site, and start with the gates reporting only before they block anything;
- leave it tested, documented and handed over to your team.

Tell us what you run today and you get scope and timeline before any work starts: [We install it for you](https://github.com/mateopinto56-go/agent-ops-toolkit/blob/main/docs/lo-instalamos.md?utm_source=github&utm_medium=readme&utm_campaign=web-release-gates).

## Install

```sh
git clone <this repo> && cd web-release-gates && npm ci
npx seo-gate dist            # or: node bin/seo-gate.js dist
```

Node 20+.

Releases are also published to GitHub Packages. The registry asks you to log in even for public packages: use your GitHub username and a personal access token (classic) with `read:packages` as the password ([GitHub docs](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)).

```sh
npm login --scope=@mateopinto56-go --auth-type=legacy --registry=https://npm.pkg.github.com
npm install --save-dev @mateopinto56-go/web-release-gates
npx seo-gate dist            # also: llms-txt, ai-readiness, a11y-gate, contrast
```

## Examples

```sh
node bin/seo-gate.js dist --config examples/gate.example.json
node bin/llms-txt.js generate dist --site-url https://example.com --name "Example" --summary "What the site is." --out dist/llms.txt
node bin/llms-txt.js check dist/llms.txt
node bin/ai-readiness.js dist --require-llms
node bin/a11y-gate.js --self-test && node bin/a11y-gate.js dist --min-impact serious
node bin/contrast.js "#767676" "#ffffff" --level AA
```

Exit codes: `0` passed, `1` problems found, `2` usage error. Use them as CI steps (see `.github/workflows/ci.yml`).

## Rules and sources

Everything below comes from public documentation. Where a threshold is only a convention, it says so and it is configurable.

- **llms.txt format:** <https://llmstxt.org> (H1 name, blockquote summary, H2 sections of `- [name](url): notes`, an `Optional` section for secondary links).
- **Structured data:** <https://schema.org> (vocabulary) and Google Search Central, [Introduction to structured data](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data) and the per-feature pages (for example [FAQ](https://developers.google.com/search/docs/appearance/structured-data/faqpage), [Breadcrumb](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)) for the required properties in `lib/ai.js`.
- **Titles and descriptions:** Google Search Central, [Title links](https://developers.google.com/search/docs/appearance/title-link) and [Snippets](https://developers.google.com/search/docs/appearance/snippet). Google documents **no fixed length limit**; the default ranges (title 15-65, description 50-170) are house conventions, not Google rules. Unique, descriptive text per page is what the documentation recommends.
- **Canonical URLs:** Google Search Central, [Consolidate duplicate URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
- **robots.txt:** [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) and Google's [robots.txt introduction](https://developers.google.com/search/docs/crawling-indexing/robots/intro). The crawler tokens listed in `lib/ai.js` (`GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `CCBot`) are the user-agent names published by their operators; they are identifiers the checker needs, nothing else. Check each operator's documentation for the current list and replace it with `--crawlers`.
- **Accessibility:** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (contrast formula and thresholds) and axe-core's own rules.

## Limits

These gates check that files and markup are **well formed**. They do not predict rankings, citations or user experience. The HTML reader is regular-expression based (fine for static-site builds, not a full parser). `a11y-gate` runs in jsdom, which has no layout: color-contrast and other rendering rules are disabled there (use `contrast` for known color pairs and a real browser for the rest), and it does not replace manual review with a keyboard and a screen reader.

## Tests

```sh
bash tests/run.sh
```

## License

MIT, see [LICENSE](LICENSE).
