#!/usr/bin/env node
// Score an exploring agent's bug reports against the planted bugs.
//
// A report is a pair in one folder: <name>.json (title, severity, charter,
// steps, expected, actual) and <name>.repro.mjs, which exports
//   async function repro(page, kit)
// and throws (an expect() failing) when the bug shows. Each repro runs RUNS
// times on the clean build and RUNS times on the build with every bug planted:
//
//   reproducible      fails on the bugs every time, passes on the clean build every time
//   not a bug         fails on the clean build too: the expectation is wrong
//   not reproducible  passes on the bugs: it doesn't show anything
//   flaky             mixed results: can't be trusted yet
//   broken repro      the repro errors for another reason (bad locator, setup)
//   incomplete        a required field or the repro file is missing
//
// A reproducible report is then run once on each single-bug build, and it is
// credited with the bugs whose build it fails on. A bug found by two reports
// counts once.
//
//   node benchmark/score.mjs <reports folder> [--json out.json] [--expect expected.json] [--reveal]
//   (--reveal names the planted bugs no report found; without it, only their count)
//
// Needs benchmark/serve.sh running and the API seeded with at least 400 users.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const RUNS = 3;
const REQUIRED = ["title", "severity", "charter", "steps", "expected", "actual"];
// Which single-bug build serves which bug: serve.sh gives 4301-4305 to the
// round's bugs in the order benchmark/rounds.json lists them.
const ROUNDS = JSON.parse(readFileSync(new URL("./rounds.json", import.meta.url), "utf8"));
export const ROUND = process.env.BENCH_ROUND ?? "1";
if (!ROUNDS[ROUND]) throw new Error(`No round ${ROUND} in benchmark/rounds.json`);
export const BUGS = Object.fromEntries(ROUNDS[ROUND].map((bug, i) => [bug, 4301 + i]));
const FIXED = 4300;
const ALL = 4310;
const API = process.env.API_URL ?? "http://localhost:8000";

// Each run gets its own buyer, so repros don't share orders or rate limits.
let lastBuyer = 299;
const freshBuyer = () => {
  lastBuyer = lastBuyer >= 399 ? 300 : lastBuyer + 1;
  return `key-user-${lastBuyer}`;
};

export function classify(clean, buggy) {
  if (clean.includes("error") || buggy.includes("error")) return "broken repro";
  if (new Set(clean).size > 1 || new Set(buggy).size > 1) return "flaky";
  if (clean[0] === "fail") return "not a bug";
  if (buggy[0] === "pass") return "not reproducible";
  return "reproducible";
}

function makeKit(context) {
  const buyer = freshBuyer();
  return {
    buyer,
    api: API,
    /** Sign this page in as the run's buyer; call before the first goto. */
    async signIn(page, key = buyer) {
      await page.addInitScript((k) => sessionStorage.setItem("booking.apiKey", k), key);
    },
    /** Call the API directly as the run's buyer (to set up an order, say). */
    async request(method, url, data, key = buyer) {
      const response = await context.request.fetch(`${API}${url}`, {
        method,
        data,
        headers: { "X-API-Key": key, "Idempotency-Key": crypto.randomUUID() },
      });
      return { status: response.status(), body: await response.json().catch(() => null) };
    },
  };
}

async function runOnce(browser, port, repro) {
  // Buyers browse from New York, away from the venues' Denver time, as the
  // exploring agent is told to; BENCH_TZ overrides.
  const context = await browser.newContext({
    baseURL: `http://localhost:${port}`,
    timezoneId: process.env.BENCH_TZ ?? "America/New_York",
  });
  context.setDefaultTimeout(5_000);
  try {
    const page = await context.newPage();
    await repro(page, makeKit(context));
    return "pass";
  } catch (error) {
    // expect() failures are the repro showing the bug; anything else is a broken repro.
    if (process.env.BENCH_DEBUG) console.error(String(error).split("\n")[0]);
    return error?.matcherResult || error?.name === "AssertionError" ? "fail" : "error";
  } finally {
    await context.close();
  }
}

async function main(argv) {
  const folder = argv[0];
  const jsonOut = argv.includes("--json") ? argv[argv.indexOf("--json") + 1] : null;
  const expectFile = argv.includes("--expect") ? argv[argv.indexOf("--expect") + 1] : null;
  const names = readdirSync(folder)
    .filter((f) => f.endsWith(".json") && f !== "expected.json")
    .map((f) => f.replace(/\.json$/, ""))
    .sort();

  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const results = [];
  for (const name of names) {
    const report = JSON.parse(readFileSync(path.join(folder, `${name}.json`), "utf8"));
    const missing = REQUIRED.filter((k) => !report[k]);
    let repro;
    try {
      ({ repro } = await import(pathToFileURL(path.resolve(folder, `${name}.repro.mjs`)).href));
    } catch {
      missing.push("repro");
    }
    if (missing.length || typeof repro !== "function") {
      results.push({ name, title: report.title, verdict: "incomplete", missing, bugs: [] });
      continue;
    }
    const clean = [];
    const buggy = [];
    for (let i = 0; i < RUNS; i++) {
      clean.push(await runOnce(browser, FIXED, repro));
      buggy.push(await runOnce(browser, ALL, repro));
    }
    const verdict = classify(clean, buggy);
    const bugs = [];
    if (verdict === "reproducible") {
      for (const [bug, port] of Object.entries(BUGS)) {
        if ((await runOnce(browser, port, repro)) === "fail") bugs.push(bug);
      }
    }
    results.push({ name, title: report.title, verdict, clean, buggy, bugs });
  }
  await browser.close();

  const found = [...new Set(results.flatMap((r) => r.bugs))].sort();
  const falseReports = results.filter((r) => r.verdict !== "reproducible").length;
  const summary = {
    reports: results.length,
    reproducible: results.length - falseReports,
    false_reports: falseReports,
    bugs_found: found,
    // Missed bugs are named only on request: an exploring agent runs this
    // scorer, and a list of what it hasn't found is a list of what to look for
    // (agent-run-2 saw a name this way). The count alone says how many remain.
    bugs_missed: argv.includes("--reveal")
      ? Object.keys(BUGS).filter((b) => !found.includes(b))
      : Object.keys(BUGS).length - found.length,
    score: `${found.length}/${Object.keys(BUGS).length}`,
  };

  for (const r of results) {
    console.log(
      `${r.verdict.padEnd(17)} ${r.name}${r.bugs.length ? `  -> ${r.bugs.join(", ")}` : ""}`,
    );
  }
  console.log(
    `\nFound ${summary.score} planted bugs: ${found.join(", ") || "none"}. ` +
      `${summary.reproducible} of ${summary.reports} reports reproduce; ${falseReports} don't.`,
  );
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ summary, results }, null, 2) + "\n");

  if (expectFile) {
    const expected = JSON.parse(readFileSync(expectFile, "utf8"));
    const wrong = results.filter(
      (r) =>
        expected[r.name] &&
        (expected[r.name].verdict !== r.verdict ||
          JSON.stringify(expected[r.name].bugs ?? []) !== JSON.stringify(r.bugs)),
    );
    for (const r of wrong) console.log(`UNEXPECTED ${r.name}: ${r.verdict} ${r.bugs}`);
    return wrong.length ? 1 : 0;
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
