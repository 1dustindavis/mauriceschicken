const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../game-core.js");
const { strategies, variants, simulate, compare } = require("../scripts/economy-progression.js");

test("all strategies progress from zero to automated nuggets without seeded resources", () => {
  for (const strategy of Object.values(strategies)) {
    const result = simulate(strategy);
    const m = result.milestones;
    for (const key of ["firstProducer","maurice","firstNugget","firstFactory","firstReactor","millionNuggets"]) {
      assert.ok(Number.isFinite(m[key]), key);
    }
    assert.ok(m.firstProducer <= m.maurice && m.maurice <= m.firstNugget && m.firstNugget <= m.firstFactory);
    assert.ok(result.checkpoints.at(-1).lifetimeNuggets > 0);
  }
});

test("offline strategy credits at most eight hours per session", () => {
  assert.equal(simulate(strategies.casual, {}, 1).creditedSeconds, 16 * 3600);
  assert.equal(simulate(strategies.active, {}, 1).creditedSeconds, 24 * 3600);
});

test("reserve strategies preserve positive egg flow at checkpoints", () => {
  for (const strategy of [strategies.casual, strategies.active]) {
    for (const row of simulate(strategy).checkpoints) {
      assert.ok(row.demand <= row.eps * (1 - strategy.reserve) + 1e-8);
      assert.ok(row.eggs >= 0);
    }
  }
});

test("comparisons are deterministic, isolated and conserve nonnegative stocks", () => {
  const defaults = core.createDefaultProducers();
  const rows = compare();
  assert.equal(rows.length, 12);
  assert.deepEqual(rows, compare());
  assert.deepEqual(core.createDefaultProducers(), defaults);
  for (const result of rows) {
    assert.ok(result.starvedSeconds >= 0 && result.starvedSeconds <= result.activeSeconds);
    for (const row of result.checkpoints) {
      assert.ok(row.eggs >= 0 && row.nuggets >= 0);
      assert.ok(row.sustainableNps <= row.capacity + 1e-8);
      for (const value of Object.values(row)) if (typeof value === "number") assert.ok(Number.isFinite(value));
    }
  }
});

test("baseline aggressive strategy reproduces starvation; combined experiment improves throughput", () => {
  const baseline = simulate(strategies.aggressive, variants.baseline);
  const combined = simulate(strategies.aggressive, variants.combined);
  assert.ok(baseline.starvedSeconds > 0);
  assert.ok(combined.checkpoints.at(-1).sustainableNps > baseline.checkpoints.at(-1).sustainableNps);
  assert.ok(combined.starvedSeconds < baseline.starvedSeconds);
});

test("duration bounds reject invalid inputs", () => {
  for (const days of [0, -1, 1.5, Infinity, 366]) assert.throws(() => simulate(strategies.active, {}, days), RangeError);
});
