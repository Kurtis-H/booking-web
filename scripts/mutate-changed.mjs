// The files a pull request's mutation run should mutate: the logic files it
// changed, plus the file each changed test covers. Prints a Stryker --mutate
// list, or nothing when the PR touches none (then the run is skipped).
// Weekly and on main, Stryker mutates everything (stryker.config.json).
//
//   node scripts/mutate-changed.mjs origin/main
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const base = process.argv[2] ?? "origin/main";
const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const inScope = (f) =>
  (/^src\/lib\/.+\.ts$/.test(f) || f === "src/api/client.ts") && !f.endsWith(".test.ts");
const targets = new Set();
for (const file of changed) {
  const subject = file.replace(/\.test\.ts$/, ".ts");
  if (inScope(subject) && existsSync(subject)) targets.add(subject);
}
process.stdout.write([...targets].sort().join(","));
