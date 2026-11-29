// Prove the performance budgets catch real regressions: plant one at a time,
// rebuild, run the bundle check and Lighthouse on the home page, and require
// a failure. Then restore the file and require everything to pass again.
// Needs the booking API running (the pages load their data from it).
//
//   CHROME_PATH=... node scripts/prove-perf.mjs
import { execSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

// Each passes every functional test: nothing breaks, the app just gets heavier,
// slower to respond, or jumpier.
const plants = [
  {
    name: "the staff-only support console is bundled for every buyer",
    file: "src/App.tsx",
    from: 'const SupportPage = lazy(() =>\n  import("./pages/SupportPage").then((m) => ({ default: m.SupportPage })),\n);',
    to: 'import { SupportPage } from "./pages/SupportPage";\nvoid lazy;',
  },
  {
    name: "a 400 ms task blocks the page as it starts",
    file: "src/main.tsx",
    from: "const queryClient = new QueryClient({",
    to: "for (const end = performance.now() + 400; performance.now() < end; );\nconst queryClient = new QueryClient({",
  },
  {
    name: "a banner pushes the events down after they load",
    file: "src/pages/EventsPage.tsx",
    from: '<section className="intro">',
    to: '<LateBanner />\n      <section className="intro">',
    append: `
function LateBanner() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 800);
    return () => clearTimeout(timer);
  }, []);
  return shown ? <div style={{ height: 240 }}>Holiday sale!</div> : null;
}
`,
    imports: 'import { useEffect, useState } from "react";\n',
  },
];

const PORT = 4174;

/** The command's exit code (0 = passed). */
function run(command) {
  try {
    execSync(command, {
      stdio: "pipe",
      env: { ...process.env, BASE_URL: `http://localhost:${PORT}` },
    });
    return 0;
  } catch (error) {
    return error.status ?? 1;
  }
}

async function waitUntilServed(url) {
  for (let i = 0; i < 60; i++) {
    const answer = await fetch(url).catch(() => null);
    if (answer?.ok) return;
    await sleep(500);
  }
  throw new Error(`Nothing answered at ${url}: can't measure, so can't prove anything`);
}

/** Build, check the bundle, serve, and run Lighthouse on the home page. */
async function budgetsPass() {
  if (run("npx vite build") !== 0) throw new Error("The build failed");
  const bundleOk = run("node scripts/check-bundle.mjs") === 0;
  const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  // Kept in memory, to print if the server never answers.
  let output = "";
  server.stdout.on("data", (chunk) => (output += chunk));
  server.stderr.on("data", (chunk) => (output += chunk));
  try {
    try {
      await waitUntilServed(`http://localhost:${PORT}/api/events?limit=1`);
    } catch (error) {
      console.error(output);
      throw error;
    }
    const lighthouse = run("node scripts/lighthouse.mjs /");
    // 2 means it couldn't measure (no API): an error, never a caught regression.
    if (lighthouse === 2) throw new Error("Lighthouse couldn't reach the booking API");
    return lighthouse === 0 && bundleOk;
  } finally {
    try {
      process.kill(-server.pid);
    } catch {
      // Already gone.
    }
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
    let planted = original.replace(plant.from, plant.to) + (plant.append ?? "");
    if (plant.imports) planted = plant.imports + planted;
    writeFileSync(plant.file, planted);
    const caught = !(await budgetsPass());
    console.log(`${caught ? "✓" : "✗"} ${plant.name}: ${caught ? "caught" : "NOT caught"}`);
    if (!caught) failures++;
  } finally {
    writeFileSync(plant.file, original);
  }
}

const clean = await budgetsPass();
console.log(`${clean ? "✓" : "✗"} unchanged app: ${clean ? "within budget" : "OVER budget"}`);
if (!clean) failures++;
process.exit(failures ? 1 : 0);
