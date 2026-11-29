// Prove the accessibility checks catch real problems: plant one common
// accessibility bug at a time, rebuild, run the accessibility and keyboard
// tests, and require them to FAIL. Then restore the file and require them to
// PASS again. Needs the booking API running, like the end-to-end tests.
//
//   node scripts/prove-a11y.mjs
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

// Each is a mistake that unit tests and a quick look at the page both miss.
const plants = [
  {
    name: "a form field loses its label",
    file: "src/pages/SignInPage.tsx",
    from: '<label htmlFor="api-key">API key</label>',
    to: "<label>API key</label>",
  },
  {
    name: "secondary text too pale to read",
    file: "src/styles.css",
    from: "--muted: #5b596e;",
    to: "--muted: #9b99ad;",
  },
  {
    name: "the focus outline is removed",
    file: "src/styles.css",
    from: ":focus-visible { outline: 3px solid var(--accent);",
    to: ":focus-visible { outline: none;",
  },
  {
    name: "every page has the same title",
    file: "src/lib/page.ts",
    from: "document.title = title ? `${title} | ${SITE}` : SITE;",
    to: "document.title = SITE;",
  },
  {
    name: "the cancel confirmation doesn't take focus",
    file: "src/components/CancelOrder.tsx",
    from: "if (confirming) confirmButton.current?.focus();",
    to: "if (confirming) void 0;",
  },
  {
    name: "the sign-in card can't shrink on a narrow screen",
    file: "src/styles.css",
    from: "grid-template-columns: minmax(0, 420px);",
    to: "grid-template-columns: 420px;",
  },
];

function checksPass() {
  try {
    // CI=1 so Playwright builds and serves this version, not a running server.
    execSync(
      "npx playwright test e2e/accessibility.spec.ts e2e/keyboard.spec.ts --project=chromium --reporter=dot",
      { stdio: "pipe", env: { ...process.env, CI: "1" } },
    );
    return true;
  } catch {
    return false;
  }
}

let failures = 0;
for (const plant of plants) {
  const original = readFileSync(plant.file, "utf8");
  if (!original.includes(plant.from)) {
    console.error(`✗ ${plant.name}: ${plant.file} no longer contains the line to change`);
    failures++;
    continue;
  }
  try {
    writeFileSync(plant.file, original.replace(plant.from, plant.to));
    const caught = !checksPass();
    console.log(`${caught ? "✓" : "✗"} ${plant.name}: ${caught ? "caught" : "NOT caught"}`);
    if (!caught) failures++;
  } finally {
    writeFileSync(plant.file, original);
  }
}

const clean = checksPass();
console.log(`${clean ? "✓" : "✗"} unchanged app: ${clean ? "passes" : "FAILS"}`);
if (!clean) failures++;
process.exit(failures ? 1 : 0);
