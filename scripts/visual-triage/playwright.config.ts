import base from "../../playwright.visual.config";

// The visual suite, desktop only, with its own baselines and results, so the
// triage evaluation never touches the approved screenshots.
const root = new URL("../..", import.meta.url).pathname;

export default {
  ...base,
  testDir: `${root}visual`,
  snapshotPathTemplate: `${root}visual-triage-out/baseline/{arg}{ext}`,
  outputDir: `${root}visual-triage-out/results`,
  reporter: "dot",
  fullyParallel: true,
  projects: [base.projects![0]],
  webServer: { ...base.webServer, cwd: root, reuseExistingServer: false },
};
