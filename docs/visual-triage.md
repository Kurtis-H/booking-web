# Visual triage

When a screenshot test fails, the first question is what changed. `scripts/visual-triage/triage.mjs` answers it from the expected and actual images, with evidence, before anyone opens them:

| Kind | What it means | How it's told |
|---|---|---|
| imperceptible | Nothing a person could see | No channel changed by 24 or more out of 255 |
| color | Colors swapped, shapes unchanged | Every changed pixel is ink in both images: background stayed background. Contrast is checked on each background's solid ink, before and after. Losing WCAG AA (4.5:1) is flagged as a regression |
| shift | The same content, placed differently | Every large changed region matches the old image moved by one vector, or the same items in a row with different gaps |
| size | The page got taller or shorter | The images differ in size |
| content | Text, shapes or images changed | Anything else |

There's no model: each verdict comes with numbers a reviewer can check, such as `#4338ca became #c7d2fe in 20764 pixels, shapes unchanged; on #ffffff, contrast 7.90 → 1.49, below the 4.5:1 text needs`.

## In CI

When the visual job fails, its summary gets one row per failed screenshot: its kind, any regression, and the evidence.

## How accurate it is

`scripts/visual-triage/evaluate.mjs` makes fresh baselines on the machine it runs on, plants six changes of known kinds one at a time, runs the suite, and checks the triage of every screenshot that fails. It runs weekly, on demand, and on any change to the triage (`.github/workflows/visual-triage.yml`).

| Planted change | Screens that failed | Triaged right |
|---|---|---|
| Accent one shade lighter | 17 | 17 color |
| Error text in the body color | 10 | 10 color |
| Accent so pale white text can't be read on it | 17 | 17 color: 16 flagged as a contrast regression; one correctly not (its only accent was a disabled button, already below 4.5:1) |
| Seats 2px further apart | 3 | 3 shift (spacing) |
| Card corners less rounded | 17 | 17 content |
| Heading reworded | 1 | 1 content |
| **All** | **66** | **66** |

That's on a desktop Linux machine. On GitHub's Ubuntu runner, whose fonts render differently, the first run scored 59 of 66. Its misses were pale text whose anti-aliased edges faded into the background (read as a shape change), and the seat spacing, where items' widths wobbled by a pixel. The spacing check now allows 2 pixels. The workflow fails below 85%, not on any miss, and this table shows the scores per machine as they're measured.

The first version got 24 of 66. Measuring it showed three mistakes, each now fixed:

- **Color on text.** Anti-aliased text has hundreds of blended edge colors, so "a few colors swapped" never matched. It now checks shapes instead: a color swap leaves every changed pixel as ink in both images.
- **Corners read as a shift.** A rounder corner matches a 1px nudge by chance. A shift now needs one movement shared by most large regions, and corner-sized regions don't count.
- **Contrast from edge pixels.** It measured an anti-aliased blend and reported a false AA failure for the lighter accent (5.45 → 4.48). The solid colors are 6.68 → 5.32, still fine. It now measures each background's solid ink.

A small change, such as a border a few shades darker, doesn't fail the suite at all: Playwright's own threshold absorbs it. So "imperceptible" is mostly for runs compared across machines.
