const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../game-core.js");
const { createEconomy, metrics, advance, buyBestProducer, lateGame, runScenarios } = require("../scripts/economy-sim.js");

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= Math.max(1e-7, Math.abs(expected) * 1e-10),
    `${actual} differs from ${expected}`);
}

test("fresh economy cannot passively produce nuggets before unlock", () => {
  const game = createEconomy();
  game.upgrades[0].owned = 1;
  advance(game, 3600);
  assert.equal(game.state.nuggets, 0);
  assert.equal(metrics(game).capacity, 0);
  assert.equal(buyBestProducer(game), false);
});

test("surplus production conserves eggs and runs at full capacity", () => {
  const game = lateGame();
  game.upgrades.find(p => p.id === "reactor").owned = 1;
  game.state.totalNuggetUpgradesPurchased = 1;
  game.state.totalFlameClicks = 0;
  const before = metrics(game);
  assert.ok(before.net > 0);
  const after = advance(game, 3600);
  close(after.eggs, before.eggs + before.net * 3600);
  close(after.nuggets, before.capacity * 3600);
  assert.equal(before.depletionSeconds, null);
});

test("late-game deficit exhausts stock and limits output to incoming fuel", () => {
  const game = lateGame();
  game.upgrades.find(p => p.id === "reactor").owned = 100;
  const before = metrics(game);
  assert.ok(before.net < 0);
  const seconds = Math.ceil(before.depletionSeconds) + 1;
  const after = advance(game, seconds);
  close(after.eggs, 0);
  close(after.nuggets, (before.eggs + before.eps * seconds) / before.fuelCost);
  const next = advance(game, 3600);
  close(next.nuggets - after.nuggets, before.sustainableNps * 3600);
  assert.ok(next.eggs >= 0);
});

test("pausing rebuilds stock but does not fix the underlying deficit", () => {
  const game = lateGame();
  game.upgrades.find(p => p.id === "reactor").owned = 100;
  const before = metrics(game);
  game.state.factoryPaused = true;
  const paused = advance(game, 48 * 3600);
  close(paused.eggs, before.eggs + before.eps * 48 * 3600);
  assert.equal(paused.nuggets, before.nuggets);
  game.state.factoryPaused = false;
  assert.equal(metrics(game).net, before.net);
  assert.ok(metrics(game).depletionSeconds > before.depletionSeconds);
});

test("constant-rate bulk advancement agrees with shorter steps across starvation", () => {
  const bulk = lateGame();
  const stepped = lateGame();
  for (const game of [bulk, stepped]) game.upgrades.find(p => p.id === "reactor").owned = 100;
  const a = advance(bulk, 86400);
  for (let i = 0; i < 1440; i++) advance(stepped, 60);
  const b = metrics(stepped);
  close(a.eggs, b.eggs);
  close(a.nuggets, b.nuggets);
  close(bulk.state.lifetimeEggs, stepped.state.lifetimeEggs);
});

test("purchases use the production core and cannot overspend", () => {
  const game = createEconomy();
  for (let i = 0; i < 1000; i++) core.applyClick(game.state);
  const before = game.state.eggs;
  assert.equal(buyBestProducer(game), true);
  assert.ok(game.state.eggs < before);
  assert.ok(metrics(game).eps > 0);
  while (buyBestProducer(game)) {}
  assert.ok(game.state.eggs >= 0);
});

test("scenario reports are repeatable, finite, and nonnegative for stocks", () => {
  const rows = runScenarios();
  assert.deepEqual(rows, runScenarios());
  for (const row of rows) {
    for (const value of Object.values(row)) {
      if (typeof value === "number") assert.ok(Number.isFinite(value));
    }
    assert.ok(row.eggs >= 0 && row.nuggets >= 0);
  }
  assert.throws(() => advance(createEconomy(), -1), RangeError);
  assert.throws(() => advance(createEconomy(), Infinity), RangeError);
});
