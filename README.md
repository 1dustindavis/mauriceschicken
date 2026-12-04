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
