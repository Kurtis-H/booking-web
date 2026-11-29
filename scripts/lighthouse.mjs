// The page-speed budget: Lighthouse on key pages, with its mobile profile
// (slow 4G, a 4x slower CPU). Each page runs several times and the median is
// checked, because a single run on a shared CI machine can be off by a lot.
// Needs the built app served on BASE_URL and the booking API behind it.
//
//   BASE_URL=http://localhost:4173 node scripts/lighthouse.mjs
import { appendFileSync, readFileSync } from "node:fs";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";

const { lighthouse: budget } = JSON.parse(readFileSync("budgets.json", "utf8"));
const base = process.env.BASE_URL ?? "http://localhost:4173";
const pages = process.argv.slice(2).length ? process.argv.slice(2) : budget.pages;

// Measuring a page that's waiting on a missing API measures an error page,
// which can look fast. Refuse to run instead of reporting numbers for it.
const probe = await fetch(`${base}/api/events?limit=1`).catch(() => null);
if (!probe?.ok) {
  console.error(
    `The booking API isn't reachable through ${base}/api, so the pages can't load their data.`,
  );
  process.exit(2);
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH,
  chromeFlags: ["--headless=new", "--no-sandbox"],
});
const results = [];
try {
  for (const page of pages) {
    const runs = [];
    for (let i = 0; i < budget.runs; i++) {
      const { lhr } = await lighthouse(`${base}${page}`, {
        port: chrome.port,
        onlyCategories: ["performance"],
        output: "json",
        logLevel: "error",
      });
      runs.push({
        score: lhr.categories.performance.score,
        lcp: lhr.audits["largest-contentful-paint"].numericValue,
        tbt: lhr.audits["total-blocking-time"].numericValue,
        cls: lhr.audits["cumulative-layout-shift"].numericValue,
      });
    }
    results.push({
      page,
      score: median(runs.map((r) => r.score)),
      lcp: median(runs.map((r) => r.lcp)),
      tbt: median(runs.map((r) => r.tbt)),
      cls: median(runs.map((r) => r.cls)),
    });
  }
} finally {
  await chrome.kill();
}

const checks = (r) => [
  ["Score", r.score.toFixed(2), `≥ ${budget.performanceScore}`, r.score >= budget.performanceScore],
  [
    "LCP",
    `${Math.round(r.lcp)} ms`,
    `≤ ${budget.largestContentfulPaintMs} ms`,
    r.lcp <= budget.largestContentfulPaintMs,
  ],
  [
    "TBT",
    `${Math.round(r.tbt)} ms`,
    `≤ ${budget.totalBlockingTimeMs} ms`,
    r.tbt <= budget.totalBlockingTimeMs,
  ],
  [
    "CLS",
    r.cls.toFixed(3),
    `≤ ${budget.cumulativeLayoutShift}`,
    r.cls <= budget.cumulativeLayoutShift,
  ],
];
let report = `| Page (median of ${budget.runs}, mobile) | Score | LCP | TBT | CLS |\n|---|---|---|---|---|\n`;
let over = 0;
for (const r of results) {
  const cells = checks(r).map(([, value, limit, ok]) => {
    if (!ok) over++;
    return `${value} ${ok ? "" : `**over ${limit}**`}`.trim();
  });
  report += `| \`${r.page}\` | ${cells.join(" | ")} |\n`;
}
report += `\nBudgets: score ≥ ${budget.performanceScore}, LCP ≤ ${budget.largestContentfulPaintMs} ms, TBT ≤ ${budget.totalBlockingTimeMs} ms, CLS ≤ ${budget.cumulativeLayoutShift}.\n`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exit(over ? 1 : 0);
