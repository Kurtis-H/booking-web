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

Round 2 (`BENCH_ROUND=2`) plants five new bugs, chosen after round 1, for a run whose charters know nothing of them:

| Planted bug | What the buyer sees |
|---|---|
| `seat-cap` | An 11th seat can be picked; the API then refuses the order |
| `venue-time` | Event times show in the viewer's time zone, not the venue's |
| `cancel-deadline` | The order page's free-cancellation deadline is a day late |
| `hold-countdown` | The hold timer drops the seconds' leading zero ("4:5", not "4:05") |
| `orders-oldest-first` | My orders lists the oldest first, under "newest first" |

`benchmark/rounds.json` lists each round's bugs; `serve.sh` and `score.mjs` read it.

## How a run is scored

`benchmark/score.mjs` replays each report's repro 3 times on a clean build and 3 times on the build with every bug planted. Only a repro that fails on the bugs and passes on the clean build, every time, is `reproducible`. Anything else (`not a bug`, `not reproducible`, `flaky`, `broken repro`, `incomplete`) is a false report. A reproducible repro is then run on each single-bug build, and it's credited with the bugs it fails on.

The scorer names the bugs a report found, but only counts the ones none found, unless asked (`--reveal`): the exploring agent runs it too, and a list of what it missed is a list of what to look for. Browsers run in New York time (`BENCH_TZ` overrides), away from the venues' Denver time, as buyers elsewhere would.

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
benchmark/serve.sh                 # round 1
BENCH_ROUND=2 benchmark/serve.sh   # round 2 (score with BENCH_ROUND=2 too)

# The agent explores :4310 with the explore-booking-web skill
# (.claude/skills/explore-booking-web/SKILL.md), writing to benchmark/runs/<run>/

node benchmark/score.mjs benchmark/runs/<run> --json benchmark/runs/<run>/score.json
```

The agent works from the charters (`benchmark/charters.md`) and the running app only. It's told not to read the source, the tests or the planted-bug switches, and each run's `RUN.md` says what it was given.

## Results

| Run | Agent | Bugs found | False reports | Time | Notes |
|---|---|---|---|---|---|
| By hand, Dec 6 | A person-led session | 4 of 4 (`total` was already known) | 0 | about 2 hours | The baseline these bugs came from |
| [agent-run-1](runs/agent-run-1/RUN.md), Dec 6 | Claude Opus 5.5, a fresh agent with only the charters and the skill | **5 of 5** | **0** (5 reports, all reproducible) | about 23 minutes, 77 tool calls, about 166k tokens | Round 1. See below |
| [agent-run-2](runs/agent-run-2/RUN.md), Dec 6 | Claude Opus 5.5, a fresh agent, blind charters | **5 of 5** (one credit qualified) | **0** (5 reports, all reproducible) | about 41 minutes, about 90 tool calls, about 181k tokens | Round 2: new bugs, charters written blind. See below |

### Reading agent-run-2 fairly

Round 2 answers round 1's main caveat. The five bugs are new, and the [charters](charters-round-2.md) were written by a separate agent shown only the list of pages: they point at holds, checkout, the shop, orders and sign-in, and say nothing of time zones, seat limits or the order of the orders list.

- **It found all five, with no false reports.** A fresh scoring on a reseeded API agrees: 5 of 5, every repro failing on the bug and passing on a clean build, 3 times each.
- **One credit is qualified.** While debugging a repro, the agent ran the scorer with `--json`, whose summary then listed missed bugs by name, and saw `venue-time`. It had already written that report (the event card shows a different start time from the line below it) and disclosed this itself. The scorer now gives only a count of missed bugs. Counting conservatively, it's 4 of 5 found blind.
- **Two bugs were outside every charter**, and it found them anyway: event times (found browsing events while on the holds charter) and the orders list's order.
- **Before it ran, the bugs were checked to be findable.** Control repros, written separately, reproduced and were credited to the right bug, one each. The waitlist bug first planned was swapped out because the waitlist needs a sold-out event, which takes 50 buyers; that showed when checking it. And the browsers run in New York time, since every venue is in Denver, the machine's zone, where `venue-time` would show nothing.
- **It also reported real issues in the clean app.** It suspected one: the waitlist offer's "held until" time is in the venue's zone without naming it, beside a countdown. That's confirmed and fixed separately. It noted three smaller ones without filing them: the promo error for a too-short code doesn't mention length, seats picked while signed out are lost on signing in, and a seat added to a hold is listed first in the summary.
- **Limits it ran into:** card checkout is off for every exploring buyer, so payment errors went untested, and making expired or stacked codes needs admin. It also bought out one event to reach the waitlist, which changes the data for later runs (reseed between runs).

### Reading agent-run-1 fairly

- **It found every planted bug, with no false reports**, and each repro passed on the clean build and failed on the buggy one. It also checked its own repros against the clean build and dropped 8 candidates before filing.
- **The charters were written after the bugs were found.** Some point at the right area ("codes copied from somewhere else", "cancelling in two tabs"), so this is a best case. A fair next run would use charters written without knowing the bugs, or a new set of planted bugs.
- **The agent was told not to read the source, the tests or this README**, and its notes say it didn't. It did look at the clean build's alert text and network calls for two candidate repros, to word the expectation, which goes slightly beyond running its repros there.
- **It also found real problems that aren't planted.** They behave the same on both builds, so it rightly didn't count them: My orders can't reach orders past the first 50; a 101-character name at sign-up gets "Check the email address"; a help chat message of only zero-width spaces can be sent; a double click on "Yes, cancel and refund" sends two requests (the page still ends up right); and `?page=99` shows "Page 99 of 3".
