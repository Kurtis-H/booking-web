// What a pull request's mutation run should mutate: the lines it changed in
// the logic files (src/lib and the API client), as Stryker line ranges such
// as src/lib/ids.ts:12-20. Prints nothing when it changed none, and the run
// is skipped. The weekly run mutates everything (stryker.config.json).
//
// Lines, not whole files: a PR is judged on the code it wrote. Mutating the
// whole file would also count every older survivor in it against the PR.
// A change to tests only can't lower the score, so it mutates nothing.
//
//   node scripts/mutate-changed.mjs origin/main
import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "origin/main";
const inScope = (f) =>
  (/^src\/lib\/.+\.ts$/.test(f) || f === "src/api/client.ts") && !f.endsWith(".test.ts");

const diff = execFileSync("git", ["diff", "--unified=0", `${base}...HEAD`, "--", "src"], {
  encoding: "utf8",
});
const ranges = [];
let file = null;
for (const line of diff.split("\n")) {
  if (line.startsWith("+++ ")) {
    const path = line.slice(4).replace(/^b\//, "");
    file = inScope(path) ? path : null;
    continue;
  }
  const hunk = file && /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
  if (!hunk) continue;
  const start = Number(hunk[1]);
  const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
  if (count > 0) ranges.push(`${file}:${start}-${start + count - 1}`);
}
process.stdout.write(ranges.join(","));
