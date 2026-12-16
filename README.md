# mauriceschicken

https://mauriceschicken.fun/

## Development

Open `index.html` in a browser or serve the directory with a static HTTP server. No build step or runtime dependencies are required.

Run `npm test` with Node.js 24. GitHub Actions runs the tests and checks browser JavaScript syntax on pushes and pull requests.

The game stores progress locally in the browser. When you reopen the game after at least a minute away, a welcome back summary shows how long you were away and what you produced and earned. If you were away for more than eight hours, it explains the eight-hour production limit. It counts eggs and nuggets even if they were used or sold while you were away.

Lifetime statistics show cumulative eggs, clicks and purchases since the current save began. Nugget statistics appear after unlocking Maurice. Pause factory suspends all automatic nugget production, including offline production, without changing individual machine pause preferences, egg production or manual cooking.

## Economy simulation

Run `node scripts/economy-sim.js` for a readable baseline report, or append
`--json` for machine-readable output. The simulation uses the real game core
using the current production constants and browser-independent behavior.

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
unvalidated pacing targets. The synthetic fixture illustrates fuel supply and demand under current rules.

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
Historical variants explicitly override producer price growth and passive fuel pricing.
The combined variant now matches the live economy defaults.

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

### Long-term sensitivity study

Run `node scripts/economy-study.js` or append `--json` for the full report.
The study runs 54 playthroughs: 12 year-long policy/variant combinations
(with checkpoints at days 1, 3, 7, 14, 30, 90 and 365), 30 combinations
of Maurice price multipliers (1.15, 1.2, 1.25, 1.3, 1.4, 1.5) and
fixed passive fuel costs (30, 60, 90, 120, 150) over 90 days, and 12
clicking sensitivity runs over 30 days (25 or 250 egg clicks per session,
with the heavy-flame policy attempting another 100 flame clicks per
session after automation). Sweep and clicking runs use the aggressive policy.

Per-upgrade diagnostics include purchase count, first/last purchase time,
longest elapsed gap ending in a purchase (including time from start),
time since last purchase, next cost and projected wait to afford it.
Projected waits assume unchanged production, no further purchases or
manual clicks, and sustainable passive rates; null means locked or no
positive sustainable income in that currency. These are not predictions
of actual purchase times or policy eligibility.

Year-long aggressive policy results:

| Variant | Day 14 sustainable nuggets/s | Day 90 | Day 365 | Year starvation |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 161 | 137 | 123 | 99.95% |
| Cheaper Maurice | 415 | 358 | 324 | 99.94% |
| Fixed fuel | 2,914 | 2,914 | 2,914 | 99.92% |
| Combined | 9,874 | 12,500 | 14,424 | 0% |

The baseline buys its last Maurice at hour 7 and cannot passively afford
another at the final checkpoint. In the 90-day sweep only the 30-egg
fuel cases with multipliers 1.15, 1.2 and 1.25 avoided starvation.
Heavy manual flame clicking reduces baseline sustainable throughput from
150 to 45 nuggets/s at day 30, versus about 10,967 for either habit with
the combined experiment. These are policy-specific observations, not
evidence that all players stall or that the candidate constants are optimal.
The tables above preserve the pre-balancing comparison. The combined variant
is now the proposed production configuration: Maurice grows in price by 1.25x
and automatic cooking costs 30 eggs per nugget. Manual flame pricing, initial
unlock requirements, production rates and save schema are unchanged.

### Restaurant progression

Run `node scripts/economy-progression.js --restaurants` (optionally `--json`)
to simulate the complete restaurant phase. The policy reinvests in factory
supply and sales capacity (stands first, then dollar-funded buildings by
marginal cost per dollar/s). Stand ownership is uncapped by default; the
optional strategy.standLimit permits comparison with the old capped policy. It avoids buying sales capacity above sustainable
factory throughput. Session-boundary observations are not player forecasts.

Chicken Truck starts at $750,000 / 50 nuggets per second at $1.50 each;
Maurice-fil-A Drive-Thru starts at $15M / 300 nuggets per second at $2 each.
Both scale by 1.25x. Stands still earn $1 per nugget. Scarce supply is shared
proportionally across enabled capacity. The Distribution Center appears at $2B
lifetime revenue with at least one Drive-Thru. The restaurant simulation
tracks this reveal before any freight purchases.

14-day scripted playthroughs with uncapped stands (elapsed hours from fresh save; preliminary):

| Policy | Secret Sauce purchase | First truck | First drive-thru | Distribution reveal |
| --- | ---: | ---: | ---: | ---: |
| Casual | 96 | 120 | 132 | 252 |
| Active | 20 | 24 | 47 | 128 |
| Aggressive | 20 | 24 | 47 | 129 |


The JSON output now includes restaurant milestone snapshots, daily balances,
ownership, sustainable factory output, estimated sales/revenue rates, every
restaurant purchase with elapsed time and cost, credited operating time,
starvation, longest gap between restaurant purchases, and time since the
last restaurant purchase. Purchase gaps include offline time and may include
other phase purchases; they are not measures of engagement. Snapshot rates
use a one-second supply estimate, and milestone times are session-boundary
observations, not exact event times. Casual play continues to credit at most
eight hours per session, unlike continuous active/aggressive play. No live
economy constants are changed by these diagnostics.


### Distribution and transportation

Open the Distribution Center for $150M, including a delivery van. Every
100 nuggets sold from then on creates one crate of delivery work. The fleet
earns $500 per crate and leaves unfilled orders at the dock. Pausing the
fleet lets orders accumulate. Pausing restaurants stops new orders.

| Vehicle | Crates delivered to unlock | Capacity per second | First purchase |
| --- | ---: | ---: | ---: |
| Delivery Van | 0 | 2 | $40M after the included van |
| Refrigerated Semi | 100K | 8 | $180M |
| Freight Train | 1.5M | 40 | $1.2B |
| Container Ship | 12M | 200 | $6B |
| Air Cargo Fleet | 100M | 800 | $36B |

Each tier needs the previous vehicle. Repeat purchases cost 35% more.
The first train opens outside contracts at $150 per crate. They use only
spare capacity and keep running even when the restaurants are paused.
Offline deliveries share the eight-hour limit. The money bar includes
both restaurant sales and freight earnings.

The freight test starts at each simulated distribution reveal, holds
factory and restaurant output steady and buys the newest available tier
each session. Run it with `node --test tests/freight.test.js`.

### Restaurant sensitivity and purchase cadence

Run `node scripts/economy-progression.js --restaurant-sensitivity` (add
`--json` for full diagnostics). The 30-day matrix holds the daily egg-click
budget at 240 and the reserve at 25%, varying four schedules and three
purchase policies independently. Bootstrap flame attempts still depend on
session cadence. Payback buys by marginal cost/output; highestOutput buys
the highest-output affordable eligible tier; limited buys at most one
producer, factory, additional stand and dollar-funded restaurant per
session (bootstrap stand and unlock purchases are separate). All policies
retain the sustainable supply constraint. Continuous twice-daily is a
counterfactual without the offline cap, not a second real offline schedule.

| Schedule | Payback reveal h | Highest-output reveal h | Limited reveal h |
| --- | ---: | ---: | ---: |
| Twice daily, capped | 288 | 300 | >720 |
| Four daily, capped | 174 | 192 | 606 |
| Hourly, capped | 137 | 138 | 208 |
| Twice daily, continuous | 204 | 228 | >720 |

Purchase windows use half-open elapsed intervals [start,end), ending at
the next unlock or the simulation horizon if unreached. Boundary purchases
belong to the next phase; a zero-duration phase has no sessions. The
restaurant-only and all-phase purchase metrics are separate. Longest
drought includes initial and trailing gaps; purchase sessions count
distinct visit timestamps, not individual purchases. The reachedEnd flag
distinguishes a completed phase from a right-censored observation.
For hourly payback, restaurant purchases occur in 56/109 restaurant-phase
sessions, any-phase purchases in 86/109, with maximum gaps of 6h and 3h.
Hourly limited has a 22h restaurant purchase drought before the reveal,
but some purchase in every restaurant-phase session. Neither statistic
measures fun or actual player engagement. No live balance changes.


### Economy report, offline caps and meaningful upgrades

Run `node scripts/economy-progression.js --offline-sensitivity` (or add
`--json`) to compare caps of 8, 12, 16 and 24 hours. All use payback,
240 egg clicks/day and a 25% reserve. The current live cap is unchanged.

| Cap | Twice daily reveal h | Four daily | Hourly |
| --- | ---: | ---: | ---: |
| 8h | 288 | 174 | 137 |
| 12h | 204 | 174 | 137 |
| 16h | 204 | 174 | 137 |
| 24h | 204 | 174 | 137 |

Regularly spaced sessions cannot distinguish caps longer than their
interval. Irregular schedules and missed days remain unmodeled.

Each purchase records the before/after sustainable rate in its own
phase: gross egg output, fuel-limited nugget output, or supply-limited
restaurant revenue without inventory buffers. A purchase is meaningful
if it starts positive production, raises that rate by at least 1%
(configurable via meaningfulFraction), or unlocks Secret Sauce.
This is an illustrative proxy, not an engagement measurement. It does
not measure cross-phase effects of a single purchase or affordability
of purchases that the policy did not select.

CI publishes an informational comparison.md and comparison.json artifact
and job summary using the same current simulation harness against base
and head production core/persistence. No numeric pacing threshold is a
required check. Locally use `node scripts/economy-report.js BASE_WORKTREE OUTPUT_DIR`.
Future changes to the core API must remain compatible with the comparison
harness or update its adapter; incompatible reports fail explicitly.

Provisional four-daily payback targets from a fresh save: Maurice 4–12h,
automated factory within 24h, Secret Sauce 48–72h, truck 72–96h,
drive-thru 96–120h, Distribution Center 168–240h. First automated egg
production should take under one minute in real play; batched clicks
cannot validate this target. Treat all targets as hypotheses.

### Simulate an existing save (developer workflow)

In the browser developer console, export the local save to a local file:

```js
const raw = localStorage.getItem("chicken_clicker_save_v1");
if (!raw) throw new Error("No saved game");
const url = URL.createObjectURL(new Blob([raw], {type:"application/json"}));
const a = document.createElement("a");
a.href = url;
a.download = "chicken-save.json";
a.click();
setTimeout(() => URL.revokeObjectURL(url), 1000);
```

Run `node scripts/economy-progression.js --save chicken-save.json` for
a 30-day active-policy projection in JSON. The simulator validates the
snapshot via the existing persistence loader without applying offline
time between the save timestamp and the simulation start. Already
achieved milestones are marked at zero; remaining milestones measure
time from the snapshot, not from original game creation. The save
file is read-only; do not commit actual player saves. Pause settings
are retained; a paused phase may stall under the scripted policy.
