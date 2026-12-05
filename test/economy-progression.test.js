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

test("offline strategy credits at most twelve hours per session", () => {
  assert.equal(simulate(strategies.casual, {}, 1).creditedSeconds, 24 * 3600);
  assert.equal(simulate(strategies.active, {}, 1).creditedSeconds, 24 * 3600);
  assert.equal(simulate({...strategies.casual,sessions:1}, {}, 1).creditedSeconds, 12 * 3600);
  assert.equal(simulate({...strategies.casual,offlineCapHours:8}, {}, 1).creditedSeconds, 16 * 3600);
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

test("year-long baseline reveals permanent egg reinvestment stall under aggressive policy", () => {
  const result = simulate(strategies.aggressive, variants.baseline, 365);
  assert.deepEqual(result.checkpoints.map(x => x.day), [1,3,7,14,30,90,365]);
  const a = result.affordability.maurice;
  assert.equal(a.count, result.checkpoints.at(-1).producers.maurice);
  assert.ok(a.sinceLast > 300 * 86400);
  assert.equal(a.waitSeconds, null);
  assert.ok(result.checkpoints.at(-1).starvedFraction > 0.99);
});

test("fixed fuel variants respect requested cost throughout the supported range", () => {
  for (const passiveFuel of [30,60,90,120,150,31]) {
    const result = simulate(strategies.aggressive, { passiveFuel }, 14);
    const end = result.checkpoints.at(-1);
    assert.ok(Math.abs(end.demand / end.capacity - passiveFuel) < 1e-8);
  }
  for (const passiveFuel of [0,29,151,NaN,30.5]) assert.throws(() => simulate(strategies.active, { passiveFuel }), RangeError);
  for (const mauriceGrowth of [1,NaN,Infinity,2.1]) assert.throws(() => simulate(strategies.active, { mauriceGrowth }), RangeError);
});

test("manual flame engagement affects baseline passive fuel but not fixed fuel experiment", () => {
  const policy = { ...strategies.aggressive, flameClicks: 100 };
  const baseline = simulate(policy, variants.baseline, 30);
  const fixed = simulate(policy, { passiveFuel: 60 }, 30);
  assert.ok(baseline.totalFlameClicks > simulate(strategies.aggressive, variants.baseline, 30).totalFlameClicks);
  const a = baseline.checkpoints.at(-1), b = fixed.checkpoints.at(-1);
  assert.ok(a.demand / a.capacity > 60);
  assert.ok(Math.abs(b.demand / b.capacity - 60) < 1e-8);
});

test("purchase diagnostics match inventory and distinguish locked or unfinanceable upgrades", () => {
  const idle = simulate({ ...strategies.casual, clicks: 0 }, {}, 1);
  assert.equal(idle.affordability.maurice.waitSeconds, null);
  assert.equal(idle.affordability.fryer.first, null);
  assert.equal(idle.affordability.nest.waitSeconds, null);
  const result = simulate(strategies.active, variants.combined, 90);
  const end = result.checkpoints.at(-1);
  for (const [id, count] of Object.entries({...end.producers, ...end.factories})) {
    const a = result.affordability[id];
    assert.equal(a.count, count);
    assert.ok(a.nextCost > 0);
    assert.ok(a.waitSeconds === null || a.waitSeconds >= 0);
    if (count) assert.ok(a.first <= a.last && a.last <= 90*86400);
  }
});

test("study covers all 54 combinations with finite metrics", () => {
  const { runStudy } = require("../scripts/economy-study.js");
  const study = runStudy();
  assert.deepEqual(Object.values(study).map(x => x.length), [12,30,12]);
  for (const row of Object.values(study).flat()) {
    assert.ok(Number.isFinite(row.sustainableNps));
    assert.ok(row.starvedFraction === null || row.starvedFraction >= 0 && row.starvedFraction <= 1);
  }
});

test("default simulation exactly matches the combined candidate now deployed by the core", () => {
  for (const policy of Object.values(strategies)) {
    assert.deepEqual(simulate(policy, {}, 90), simulate(policy, variants.combined, 90));
  }
});
