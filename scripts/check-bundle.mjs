// The bundle-size budget: how much the browser downloads, compressed, as
// built. Exact, so it can't be flaky. Run after `npm run build`.
//
//   node scripts/check-bundle.mjs
import { readdirSync, readFileSync, appendFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const { bundle } = JSON.parse(readFileSync("budgets.json", "utf8"));
const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
const gz = (file) => gzipSync(readFileSync(`dist/assets/${file}`), { level: 9 }).length;

const html = readFileSync("dist/index.html", "utf8");
const entry = /<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/.exec(html)?.[1];
if (!entry) throw new Error("No entry script in dist/index.html");
const files = readdirSync("dist/assets");
const js = files.filter((f) => f.endsWith(".js"));
const css = files.filter((f) => f.endsWith(".css"));

const entrySource = readFileSync(`dist/assets/${entry}`, "utf8");
const measured = {
  entryJsKb: kb(gz(entry)),
  totalJsKb: kb(js.reduce((sum, f) => sum + gz(f), 0)),
  cssKb: kb(css.reduce((sum, f) => sum + gz(f), 0)),
};

const rows = [
  ["JavaScript loaded first (entry)", measured.entryJsKb, bundle.entryJsKb],
  ["All JavaScript", measured.totalJsKb, bundle.totalJsKb],
  ["CSS", measured.cssKb, bundle.cssKb],
];
const leaked = bundle.notInEntry.filter((text) => entrySource.includes(text));

let report = "| Bundle (gzip) | Size | Budget | |\n|---|---:|---:|---|\n";
for (const [name, size, budget] of rows) {
  report += `| ${name} | ${size} KB | ${budget} KB | ${size <= budget ? "ok" : "OVER"} |\n`;
}
report += `| Staff-only pages kept out of the entry | ${leaked.length ? `found: ${leaked.join(", ")}` : "yes"} | | ${leaked.length ? "OVER" : "ok"} |\n`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);

const over = rows.filter(([, size, budget]) => size > budget).length + (leaked.length ? 1 : 0);
process.exit(over ? 1 : 0);
