# Saved QA cases

Regression cases from two QA runs of the
[test-and-report-on-pr](https://github.com/Kurtis-H/qa-agent-skills/tree/main/skills/test-and-report-on-pr)
skill: the card form (QA-01 to QA-06) and seat holds (QA-07 to QA-11). Each case
records a video, screenshots at its checkpoints and a trace, pass or fail.

[`qa-previews.yml`](../.github/workflows/qa-previews.yml) reruns them against every
open pull request's preview and posts the report. To run them yourself against any
build of the demo:

```sh
cd qa
APP_URL=https://kurtis-h.github.io/booking-web/pr/<number>/ PLATFORMS=chromium,mobile-chrome npx playwright test -c playwright.config.ts
```

`plan.json` lists each case's steps and expected result, which the report quotes.
`playwright.config.ts` and `evidence.ts` are the skill kit's, unchanged.
