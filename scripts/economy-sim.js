// Deterministic economy model using the same core functions as the browser.
const core = require("../game-core.js");

function createEconomy() {
  return {
    state: core.createInitialState(),
    producers: core.createDefaultProducers(),
    upgrades: core.createDefaultNuggetUpgrades(),
    elapsed: 0,
  };
}

function metrics(game) {
  const { state, producers, upgrades } = game;
  const eps = core.totalEps(producers);
  const capacity = core.isNuggetSectionUnlocked(producers) ? core.totalNps(upgrades) : 0;
  const fuelCost = core.flameEggCost(state);
  const demand = capacity * fuelCost;
  const net = eps - demand;
  return {
    elapsed: game.elapsed, eggs: state.eggs, nuggets: state.nuggets,
    eps, capacity, fuelCost, demand, net,
    sustainableNps: Math.min(capacity, eps / fuelCost),
    depletionSeconds: net < 0 ? state.eggs / -net : null,
  };
}

// Continuous simulated play, not browser reload/offline accrual.
function advance(game, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid duration");
  core.applyPassiveGain(game.state, game.producers, seconds);
  if (core.isNuggetSectionUnlocked(game.producers)) {
    core.applyNuggetPassiveGain(game.state, game.producers, game.upgrades, seconds);
  }
  game.elapsed += seconds;
  return metrics(game);
}

// Buy the affordable producer with the shortest marginal payback time.
function buyBestProducer(game) {
  const candidates = game.producers.filter(p =>
    core.isUnlocked(p, game.state) && core.producerCost(p) <= game.state.eggs);
  candidates.sort((a, b) => core.producerCost(a) / a.eps - core.producerCost(b) / b.eps);
  return candidates.length > 0 && core.buyProducer(game.state, game.producers, candidates[0].id);
}

// Explicit synthetic late-game fixture, not a recovered player save.
function lateGame() {
  const game = createEconomy();
  game.producers.find(p => p.id === "maurice").owned = 10;
  game.upgrades.find(p => p.id === "reactor").owned = 20;
  game.state.totalNuggetUpgradesPurchased = 20;
  game.state.totalFlameClicks = 1000;
  game.state.eggs = 10e9;
  game.state.lifetimeEggs = 10e9;
  return game;
}

function runScenarios() {
  const early = createEconomy();
  for (let i = 0; i < 1000; i++) core.applyClick(early.state);
  const rows = [{ scenario: "1000 initial clicks", ...metrics(early) }];
  for (let hour = 1; hour <= 24 * 14; hour++) {
    while (buyBestProducer(early)) {}
    advance(early, 3600);
    if ([1, 24, 168, 336].includes(hour)) rows.push({ scenario: "Egg reinvestment: " + hour + "h", ...metrics(early) });
  }
  const late = lateGame();
  rows.push({ scenario: "Late game: start", ...metrics(late) });
  advance(late, 3600);
  rows.push({ scenario: "Late game: 1h", ...metrics(late) });
  advance(late, 23 * 3600);
  rows.push({ scenario: "Late game: 24h", ...metrics(late) });
  late.upgrades.forEach(p => { p.paused = true; });
  advance(late, 48 * 3600);
  rows.push({ scenario: "Factories paused: 48h", ...metrics(late) });
  late.upgrades.forEach(p => { p.paused = false; });
  advance(late, 3600);
  rows.push({ scenario: "Factories resumed: 1h", ...metrics(late) });
  return rows;
}

if (require.main === module) {
  const rows = runScenarios();
  if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 2));
  else console.table(rows.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) =>
    [k, typeof v === "number" ? Number(v.toFixed(3)) : v]))));
}

module.exports = { createEconomy, metrics, advance, buyBestProducer, lateGame, runScenarios };
