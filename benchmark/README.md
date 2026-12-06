# Exploration benchmark

Can an AI agent do exploratory testing? This measures it with a known answer.

On Dec 6, exploratory testing by hand found four bugs in this app, each fixed with a Playwright test that failed on the bug. Those bugs are planted back behind switches (`src/lib/plantedBug.ts`), along with the older `total` bug. An agent explores a build with all five planted, using the same charters the person had, and files reports with repros. The scorer works out which bugs it really found.

| Planted bug | What the buyer sees |
|---|---|
| `total` | The order total counts only the first seat |
| `promo-paste` | A code pasted with a hidden character fails at checkout with a misleading error |
| `loose-ids` | `/events/1e3` opens event 1000, and a too-big event or order id reads as an outage |
| `stale-cancel` | Cancelling an order cancelled in another tab leaves it looking active |
| `unknown-key` | A key the API doesn't know says "Please refresh", which can't fix it |

## How a run is scored

`benchmark/score.mjs` replays each report's repro 3 times on a clean build and 3 times on the build with every bug planted. Only a repro that fails on the bugs and passes on the clean build, every time, is `reproducible`. Anything else (`not a bug`, `not reproducible`, `flaky`, `broken repro`, `incomplete`) is a false report. A reproducible repro is then run on each single-bug build, and it's credited with the bugs it fails on.

The result is three numbers:

- **Bugs found**, out of 5.
- **False reports:** what a person would have to read and throw away.
- **Cost:** the agent's time and tokens, from its `RUN.md`.

The scorer is itself tested. CI scores six sample reports in `benchmark/samples/`, one for each verdict, and fails unless every one gets its known verdict and bugs.

## Running it

```
# The API, seeded with 400 buyers
python -m app.seed --events 30 --seats 40 --users 400 --demo-keys
uvicorn app.main:app --port 8000

# A clean build on :4300, one per planted bug on :4301-4305, all bugs on :4310
benchmark/serve.sh

# The agent explores :4310 with the explore-booking-web skill
# (.claude/skills/explore-booking-web/SKILL.md), writing to benchmark/runs/<run>/

node benchmark/score.mjs benchmark/runs/<run> --json benchmark/runs/<run>/score.json
```

The agent works from the charters (`benchmark/charters.md`) and the running app only. It's told not to read the source, the tests or the planted-bug switches, and each run's `RUN.md` says what it was given.

## Results

| Run | Agent | Bugs found | False reports | Time | Notes |
|---|---|---|---|---|---|
| By hand, Dec 6 | A person-led session | 4 of 4 (`total` was already known) | 0 | about 2 hours | The baseline these bugs came from |

Agent runs are added here as they're scored.
