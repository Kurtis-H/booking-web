// Measure the triage on changes whose kind is known.
//
// Makes its own baselines on this machine (so rendering differences between
// machines can't count), then plants one change at a time, runs the visual
// suite, triages every screenshot that fails, and compares the verdict with
// the label. Restores every file it touched, whatever happens.
//
//   node scripts/visual-triage/evaluate.mjs
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { load, triage } from "./triage.mjs";

const CONFIG = "scripts/visual-triage/playwright.config.ts";
const RESULTS = "visual-triage-out/results";

// kinds: the verdicts that are right for this change. A change that moves
// things can also make the page longer, so "size" is right for those too.
const scenarios = [
  {
    name: "accent one shade lighter",
    file: "src/styles.css",
    from: "--accent: #4338ca;",
    to: "--accent: #4f46e5;",
    kinds: ["color"],
  },
  {
    name: "error text in the body color",
    file: "src/styles.css",
    from: "--bad: #b42318;",
    to: "--bad: #1b1a2e;",
    kinds: ["color"],
  },
  {
    name: "accent so pale white text can't be read on it",
    file: "src/styles.css",
    from: "--accent: #4338ca;",
    to: "--accent: #c7d2fe;",
    kinds: ["color"],
    regression: "contrast",
    // Its only accent is the disabled Buy button, already 2.55:1 before the
    // change (disabled controls are exempt from WCAG contrast): nothing that
    // was readable became unreadable, so no regression is the right verdict.
    noRegressionOn: ["seat-taken"],
  },
  {
    name: "seats 2px further apart",
    file: "src/styles.css",
    from: ".seat-row { border: none; padding: 0; margin: 0; display: flex; gap: 6px; }",
    to: ".seat-row { border: none; padding: 0; margin: 0; display: flex; gap: 8px; }",
    kinds: ["shift", "size"],
  },
  {
    name: "card corners less rounded",
    file: "src/styles.css",
    from: "--radius: 14px;",
    to: "--radius: 10px;",
    kinds: ["content"],
  },
  {
    name: "heading reworded",
    file: "src/pages/EventsPage.tsx",
    // The list's heading: the "no such page" message has one too, first.
    from: '<section className="intro">\n        <h1>Upcoming events</h1>',
    to: '<section className="intro">\n        <h1>Coming up</h1>',
    kinds: ["content", "shift"],
  },
];

function suite(update = false) {
  try {
    execSync(`npx playwright test -c ${CONFIG}${update ? " --update-snapshots" : ""}`, {
      stdio: "pipe",
    });
    return true;
  } catch {
    return false;
  }
}

function failures() {
  const out = [];
  if (!existsSync(RESULTS)) return out;
  for (const entry of readdirSync(RESULTS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = entry.name;
    for (const file of readdirSync(join(RESULTS, dir))) {
      if (!file.endsWith("-actual.png")) continue;
      const base = file.replace(/-actual\.png$/, "");
      const expected = join(RESULTS, dir, `${base}-expected.png`);
      if (existsSync(expected))
        out.push({ screen: base, expected, actual: join(RESULTS, dir, file) });
    }
  }
  return out;
}

rmSync("visual-triage-out", { recursive: true, force: true });
console.log("Making baselines on this machine...");
suite(true);
if (!suite()) {
  console.error("The unchanged app doesn't match its own fresh baselines: can't evaluate.");
  process.exit(1);
}

let right = 0;
let total = 0;
const rows = [];
// EVAL_ONLY=<part of a name> runs just the matching changes (to debug one);
// the triage's numbers print with TRIAGE_DEBUG=1.
const only = process.env.EVAL_ONLY;
for (const s of scenarios.filter((x) => !only || x.name.includes(only))) {
  const original = readFileSync(s.file, "utf8");
  if (!original.includes(s.from)) {
    console.error(`${s.name}: ${s.file} no longer contains the line to change`);
    process.exitCode = 1;
    continue;
  }
  try {
    writeFileSync(s.file, original.replace(s.from, s.to));
    rmSync(RESULTS, { recursive: true, force: true });
    suite();
  } finally {
    writeFileSync(s.file, original);
  }
  const failed = failures();
  if (!failed.length) {
    // A planted change no screenshot shows tests nothing: the line it changes
    // has probably moved. Fail, rather than score fewer screenshots quietly.
    rows.push(`✗  ${s.name}: no screenshot changed (is "from" still the shown line?)`);
    process.exitCode = 1;
  }
  for (const f of failed) {
    const v = triage(load(f.expected), load(f.actual));
    const wanted = s.noRegressionOn?.includes(f.screen) ? undefined : s.regression;
    const ok = s.kinds.includes(v.kind) && (v.regression ?? undefined) === wanted;
    total += 1;
    if (ok) right += 1;
    rows.push(
      `${ok ? "✓" : "✗"}  ${s.name} / ${f.screen}: ${v.kind}${v.regression ? ` (regression: ${v.regression})` : ""}` +
        `${ok ? "" : ` (expected ${s.kinds.join(" or ")}${wanted ? `, ${wanted}` : ""})`}\n     ${v.summary}`,
    );
  }
}
console.log(rows.join("\n"));
// A floor, not perfection: font rendering differs between machines, and the
// score on each is in docs/visual-triage.md. Falling below it fails.
const FLOOR = 0.85;
console.log(
  `\n${right} of ${total} screenshots triaged as their change's kind (floor ${FLOOR * 100}%).`,
);
if (!total || right / total < FLOOR) process.exitCode = 1;
