// Prove a failing end-to-end test arrives with the API's trace: run a test that fails
// on purpose (e2e/trace-proof.spec.ts) and require its report to hold the trace summary,
// with the requests the test made. Needs the API sending traces to Jaeger, and JAEGER_URL.
//
//   node scripts/prove-trace.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const run = spawnSync(
  "npx",
  [
    "playwright",
    "test",
    "e2e/trace-proof.spec.ts",
    "--project=chromium",
    "--reporter=json",
    "--retries=0",
  ],
  {
    env: { ...process.env, PROVE_TRACE: "1", PW_BLOB: "" },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  },
);
if (run.status === 0) {
  console.error("The proof test passed, but it is meant to fail.");
  process.exit(1);
}
const report = JSON.parse(run.stdout);
const result = report.suites[0].specs[0].tests[0].results.at(-1);
const attachment = result.attachments.find((a) => a.name === "api-trace.txt");
if (!attachment) {
  console.error("The failing test has no api-trace.txt attached.");
  process.exit(1);
}
const text = attachment.body
  ? Buffer.from(attachment.body, "base64").toString()
  : readFileSync(attachment.path, "utf8");
console.log(text);
const needed = [
  /\d+ API requests, \d+ SQL queries/,
  /Requests: .*POST \/admin\/events/,
  /Slowest:/,
];
const missing = needed.filter((re) => !re.test(text));
if (missing.length) {
  console.error(`The trace summary is missing: ${missing.join(", ")}`);
  process.exit(1);
}
console.log("\nA failing test arrives with its trace: proven.");
