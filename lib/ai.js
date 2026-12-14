// Checks for crawlability by automated agents and for well-formed structured data.
// Every rule here is taken from public documentation, listed in README.md ("Rules and sources").
// They verify that files and markup are well formed; they do not predict rankings or citations.

// User-agent tokens published by the operators of these crawlers. Replace the list with your own policy if you wish.
export const AI_CRAWLERS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"];

// Required properties per type, from Google Search Central structured data documentation (rich result eligibility).
// Types not listed here are only checked for @context and @type.
export const REQUIRED = {
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Answer: ["text"],
  BreadcrumbList: ["itemListElement"],
  ListItem: ["position", "name"],
  Product: ["name"],
  Event: ["name", "startDate", "location"],
  Recipe: ["name", "image"],
  LocalBusiness: ["name", "address"],
  Review: ["itemReviewed", "reviewRating", "author"],
  JobPosting: ["title", "description", "datePosted", "hiringOrganization", "jobLocation"],
};

export function parseRobots(text) {
  // RFC 9309: groups of user-agent lines followed by rules; the most specific group applies to a crawler.
  const groups = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
    } else if ((key === "disallow" || key === "allow") && cur) cur.rules.push([key, val]);
  }
  const sitemaps = [...text.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);
  return { groups, sitemaps };
}

export function crawlerAccess(robots, agent) {
  const a = agent.toLowerCase();
  // RFC 9309: groups naming the same agent are combined; "/*" matches the same paths as "/".
  let matching = robots.groups.filter((g) => g.agents.includes(a));
  if (!matching.length) matching = robots.groups.filter((g) => g.agents.includes("*"));
  if (!matching.length) return "allowed (no matching group)";
  const rules = matching.flatMap((g) => g.rules);
  const isRoot = (v) => v === "/" || v === "/*";
  const blocksAll = rules.some(([k, v]) => k === "disallow" && isRoot(v)) && !rules.some(([k, v]) => k === "allow" && isRoot(v));
  return blocksAll ? "blocked" : "allowed";
}

const typesOf = (node) => [].concat(node["@type"] || []);

function visit(node, fn) {
  if (Array.isArray(node)) return node.forEach((n) => visit(n, fn));
  if (node && typeof node === "object") {
    fn(node);
    for (const v of Object.values(node)) visit(v, fn);
  }
}

export function checkJsonLd(raw) {
  const problems = [];
  let data;
  try { data = JSON.parse(raw); } catch { return ["invalid JSON"]; }
  const roots = Array.isArray(data) ? data : [data];
  for (const root of roots) {
    if (root && typeof root === "object" && !("@graph" in root)) {
      const ctx = JSON.stringify(root["@context"] || "");
      if (!/schema\.org/.test(ctx)) problems.push("missing @context for schema.org");
    }
  }
  visit(data, (node) => {
    for (const t of typesOf(node)) {
      for (const prop of Object.hasOwn(REQUIRED, t) ? REQUIRED[t] : []) {
        if (!(prop in node) || node[prop] === "" || node[prop] === null) problems.push(`${t} is missing required property "${prop}"`);
      }
    }
    if (("@context" in node || "@graph" in node) && !("@graph" in node) && typesOf(node).length === 0) problems.push("node has @context but no @type");
  });
  return [...new Set(problems)];
}
