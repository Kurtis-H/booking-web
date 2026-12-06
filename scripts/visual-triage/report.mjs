// After a failed visual run: one line per failed screenshot saying what kind of
// change it is, for the job summary, so a reviewer knows where to look first.
//
//   node scripts/visual-triage/report.mjs [results folder, default visual-results]
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { load, triage } from "./triage.mjs";

const folder = process.argv[2] ?? "visual-results";
const rows = [];
if (existsSync(folder)) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of readdirSync(join(folder, entry.name))) {
      if (!file.endsWith("-actual.png")) continue;
      const screen = file.replace(/-actual\.png$/, "");
      const expected = join(folder, entry.name, `${screen}-expected.png`);
      if (!existsSync(expected)) continue;
      const v = triage(load(expected), load(join(folder, entry.name, file)));
      const flag = v.regression ? ` **regression: ${v.regression}**` : "";
      rows.push(
        `| ${entry.name.split("-").slice(0, 3).join(" ")} / ${screen} | ${v.kind}${flag} | ${v.summary} |`,
      );
    }
  }
}
console.log("### What changed in each failed screenshot\n");
console.log(
  rows.length
    ? ["| Screenshot | Kind | Evidence |", "|---|---|---|", ...rows].join("\n")
    : "No failed screenshots with an expected and an actual image.",
);
