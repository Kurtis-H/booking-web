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

That's on a desktop Linux machine. On GitHub's Ubuntu runner, whose fonts render differently, the first run scored 59 of 66, and after the fixes below it scores 66 of 66 too. The workflow fails below 85%, and fails outright if a planted change stops changing any screenshot.

The runner's misses, found by tracing the triage's numbers there (`TRIAGE_DEBUG=1`, and `EVAL_ONLY=<scenario>` to run one):

- **Pale text read as a shape change (4 screens).** 0.825 to 0.847 of the changed pixels had ink in both images, just under the 0.85 bar. The rest were anti-aliased edges: a light blend of the old dark accent became a blend of the new pale one so faint it read as background. Such a pixel now counts as the swap when it is the same blend of the new color as it was of the old. Only swaps seen in 20 or more solid pixels, to a color that isn't the background, can explain blends: a first version let a one-pixel "swap" explain a corner change, and text that vanished would otherwise explain itself.
- **Seat spacing read as a content change (3 screens).** The seat rows were judged "same items, new gaps", but their small row labels are separate regions that can't be, and the runner split them finely enough to outvote the rows. Spacing is now judged by area. Item widths may also differ by 2 pixels.
- **A planted change had gone dead.** "Heading reworded" changed the first `<h1>` on the events page, which became the "no such page" message's heading when that was added, so no screenshot changed and the run scored 65 without saying why. It now targets the list's heading.

The first version got 24 of 66. Measuring it showed three mistakes, each now fixed:

- **Color on text.** Anti-aliased text has hundreds of blended edge colors, so "a few colors swapped" never matched. It now checks shapes instead: a color swap leaves every changed pixel as ink in both images.
- **Corners read as a shift.** A rounder corner matches a 1px nudge by chance. A shift now needs one movement shared by most large regions, and corner-sized regions don't count.
- **Contrast from edge pixels.** It measured an anti-aliased blend and reported a false AA failure for the lighter accent (5.45 → 4.48). The solid colors are 6.68 → 5.32, still fine. It now measures each background's solid ink.

A small change, such as a border a few shades darker, doesn't fail the suite at all: Playwright's own threshold absorbs it. So "imperceptible" is mostly for runs compared across machines.
