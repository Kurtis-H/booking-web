# Round 2 controls

Repros written by whoever planted the round-2 bugs, one per bug, before any agent explored. They show each bug can be found and is credited to the right switch:

```
BENCH_ROUND=2 node benchmark/score.mjs benchmark/runs/round-2-controls --expect benchmark/runs/round-2-controls/expected.json
```

These are not a run, and the exploring agent is told not to read `benchmark/runs/`.
