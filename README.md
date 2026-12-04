# mauriceschicken

https://mauriceschicken.fun/

## Development

Open `index.html` in a browser or serve the directory with a static HTTP server. No build step or runtime dependencies are required.

Run `npm test` with Node.js 24. GitHub Actions runs the tests and checks browser JavaScript syntax on pushes and pull requests.

The game stores progress locally in the browser. Background-tab accrual and the eight-hour offline load cap are intentionally unchanged.

## Economy simulation

Run `node scripts/economy-sim.js` for a readable baseline report, or append
`--json` for machine-readable output. The simulation uses the real game core
without changing production constants or browser behavior.

Scenarios include 1,000 initial clicks followed by hourly egg reinvestment
(shortest affordable marginal payback first), and a synthetic late-game
fixture with 10 Maurice, 20 Golden Reactors, 1,000 flame clicks and 10 billion
stored eggs. The latter measures continuous operation, a 48-hour pause,
and resumed operation. These are illustrative strategies, not optimal play
or actual player saves.

Reports include gross eggs/second (eps), active nugget capacity, eggs per
nugget (fuelCost), full-capacity egg demand, net egg flow at full capacity,
sustainable nuggets/second without stored eggs, and seconds until stock
depletion (null when there is no deficit). A negative net indicates a
structural fuel deficit, not negative inventory.

Time is simulated as continuous play with egg accrual before nugget
conversion, matching the game tick order. Browser reload caps, UI,
player decision timing between checkpoints and real-world engagement are
not modeled. The tests check economic invariants rather than imposing
unvalidated pacing targets. The current starvation fixture intentionally
captures a known imbalance; revise it when a balancing change is designed.

Run `npm test` to include the economy regression suite.

### Full progression and balance experiments

Run `node scripts/economy-progression.js` (or append `--json`) to compare
12 deterministic 14-day playthroughs starting from zero. Three policies:

- Casual: two sessions/day, 100 egg clicks/session, 50% reserve, reload
  accrual capped at eight hours/session (16 credited hours/day).
- Active: hourly sessions, 250 egg clicks/session, 25% reserve, continuous accrual.
- Aggressive: same cadence as active, but no egg or factory fuel reserve.

All policies buy producers by marginal payback, save for the first Maurice,
bootstrap nuggets by flame clicks until automated production is affordable,
and purchase factories by marginal cost per unit of throughput. Reserve
policies reject factory purchases that exceed their allowed egg demand.
Sessions batch actions at their start; click duration is not simulated.
Milestones are observed at session boundaries, not exact intra-session times.
Starvation fraction counts credited time with exhausted fuel reserves while
factories are running; utilization measures sustainable capacity at a checkpoint.

Experiments change the Maurice price multiplier from 2 to 1.25, fix passive
fuel cost at 30 eggs/nugget (manual flame cost unchanged), or combine both.
They use cloned producer data and isolated passive conversion inputs to the
existing core; none of these settings affects the live browser game.

Initial results (day 14, aggressive policy):

| Experiment | Eggs/s | Sustainable nuggets/s | Sustainable utilization | Starved time |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 85,458 | 161 | 3.0% | 98.8% |
| Cheaper Maurice | 242,456 | 415 | 6.5% | 98.5% |
| Fixed passive fuel | 87,406 | 2,914 | 34.0% | 97.9% |
| Combined | 346,631 | 9,874 | 100% | 0% |

These results describe specific scripted policies, not player forecasts or
approved balance targets. The combined experiment warrants further sensitivity
testing; it is not a recommendation to deploy these exact constants.
The earlier egg-only and synthetic starvation scenarios remain available.
