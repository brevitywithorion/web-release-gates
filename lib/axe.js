// Run axe-core inside jsdom. jsdom has no layout engine, so rules that need rendering (color-contrast, visual
// overlap) are disabled; use bin/contrast.js for color pairs and a real browser for the rest.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
export const IMPACT = ["minor", "moderate", "serious", "critical"];

export async function audit(html, { minImpact = "serious" } = {}) {
  const min = IMPACT.indexOf(minImpact);
  if (min < 0) throw new RangeError(`invalid minImpact: ${minImpact} (expected ${IMPACT.join("|")})`);
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.eval(axeSource);
  const results = await dom.window.axe.run(dom.window.document, { rules: { "color-contrast": { enabled: false } } });
  const violations = results.violations
    .filter((v) => IMPACT.indexOf(v.impact) >= min)
    .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length }));
  dom.window.close();
  return violations;
}

// Deliberately broken page used by --self-test: the gate must FAIL on it.
export const BROKEN_PAGE = `<!doctype html><html><head><title>x</title></head><body>
<img src="a.png"><button></button><a href="#"></a><input type="text"></body></html>`;
