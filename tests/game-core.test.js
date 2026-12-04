const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createDefaultProducers,
  createDefaultNuggetUpgrades,
  createInitialState,
  producerCost,
  totalEps,
  isNuggetSectionUnlocked,
  flameEggCost,
  clickFlame,
  applyNuggetPassiveGain,
  buyNuggetUpgrade,
  applyClick,
  buyProducer,
} = require("../game-core.js");

test("clicking adds the correct amount and respects click milestones", () => {
  const state = createInitialState();

  for (let i = 0; i < 49; i += 1) {
    applyClick(state);
  }

  assert.equal(state.eggs, 49);
  assert.equal(state.eggsPerClick, 1);

  applyClick(state);
  assert.equal(state.eggs, 50);
  assert.equal(state.totalClicks, 50);
  assert.equal(state.eggsPerClick, 2);

  applyClick(state);
  assert.equal(state.eggs, 52);
});

test("buying a producer reduces eggs by cost but does not reset egg count", () => {
  const state = createInitialState();
  const producers = createDefaultProducers();

  const hen = producers.find((item) => item.id === "hen");
  const cost = producerCost(hen);

  state.eggs = 1000;
  const purchased = buyProducer(state, producers, "hen");

  assert.equal(purchased, true);
  assert.equal(state.eggs, 1000 - cost);
  assert.equal(state.eggs > 0, true);
  assert.equal(hen.owned, 1);
});

test("total EPS is calculated correctly across producer combinations", () => {
  const scenarios = [
    { owned: { nest: 1 }, expected: 0.1 },
    { owned: { nest: 10, hen: 2 }, expected: 3 },
    { owned: { coop: 3, farm: 1 }, expected: 71 },
    { owned: { hatchery: 4, maurice: 2 }, expected: 25040 },
    { owned: { nest: 3, hen: 5, coop: 2, farm: 1, hatchery: 1, maurice: 1 }, expected: 12328.3 },
  ];

  for (const scenario of scenarios) {
    const producers = createDefaultProducers();

    for (const item of producers) {
      item.owned = scenario.owned[item.id] || 0;
    }

    assert.equal(totalEps(producers), scenario.expected);
  }
});

test("nugget section unlocks only after owning Maurice", () => {
  const producers = createDefaultProducers();
  assert.equal(isNuggetSectionUnlocked(producers), false);

  const maurice = producers.find((item) => item.id === "maurice");
  maurice.owned = 1;
  assert.equal(isNuggetSectionUnlocked(producers), true);
});

test("flame click consumes eggs and adds nuggets", () => {
  const state = createInitialState();
  const producers = createDefaultProducers();

  state.eggs = 1000;
  const beforeEggs = state.eggs;
  const cost = flameEggCost(state);

  const clicked = clickFlame(state, producers);
  assert.equal(clicked, true);
  assert.equal(state.eggs, beforeEggs - cost);
  assert.equal(state.nuggets > 0, true);
  assert.equal(state.totalFlameClicks, 1);
});

test("nugget passive gain scales with nugget upgrades", () => {
  const lowState = createInitialState();
  const highState = createInitialState();
  lowState.eggs = 100000;
  highState.eggs = 100000;
  const upgradesA = createDefaultNuggetUpgrades();
  const upgradesB = createDefaultNuggetUpgrades();
  upgradesA.find((item) => item.id === "fryer").owned = 1;
  upgradesB.find((item) => item.id === "fryer").owned = 8;

  const eggProducers = createDefaultProducers();
  const lowGain = applyNuggetPassiveGain(lowState, eggProducers, upgradesA, 5);
  const highGain = applyNuggetPassiveGain(highState, eggProducers, upgradesB, 5);
  assert.equal(highGain > lowGain, true);
});

test("passive nugget generation consumes eggs", () => {
  const state = createInitialState();
  const eggProducers = createDefaultProducers();
  const upgrades = createDefaultNuggetUpgrades();

  state.eggs = 1000;
  eggProducers.find((item) => item.id === "hen").owned = 5;
  upgrades.find((item) => item.id === "fryer").owned = 4;

  const beforeEggs = state.eggs;
  const passiveFlameCost = require('../game-core.js').passiveEggCost();
  const gain = applyNuggetPassiveGain(state, eggProducers, upgrades, 2);

  assert.equal(gain > 0, true);
  assert.equal(state.eggs < beforeEggs, true);
  assert.equal(
    beforeEggs - state.eggs >= gain * passiveFlameCost - 1e-9,
    true
  );
});

test("paused nugget upgrades do not generate or spend", () => {
  const state = createInitialState();
  const eggProducers = createDefaultProducers();
  const upgrades = createDefaultNuggetUpgrades();

  state.eggs = 50000;
  eggProducers.find((item) => item.id === "hen").owned = 20;
  upgrades.find((item) => item.id === "fryer").owned = 10;
  upgrades.find((item) => item.id === "fryer").paused = true;

  const beforeEggs = state.eggs;
  const gain = applyNuggetPassiveGain(state, eggProducers, upgrades, 3);

  assert.equal(gain, 0);
  assert.equal(state.eggs, beforeEggs);
});

test("flame cost increases when buying nugget upgrades", () => {
  const state = createInitialState();
  const upgrades = createDefaultNuggetUpgrades();
  state.nuggets = 100000;

  const before = flameEggCost(state);
  const bought = buyNuggetUpgrade(state, upgrades, "fryer");
  const after = flameEggCost(state);

  assert.equal(bought, true);
  assert.equal(after > before, true);
});

test("secret producer cannot be purchased before lifetime threshold", () => {
  const state = createInitialState();
  const producers = createDefaultProducers();
  state.eggs = 5000000;
  state.lifetimeEggs = 2499999;
  assert.equal(buyProducer(state, producers, "maurice"), false);
  state.lifetimeEggs++;
  assert.equal(buyProducer(state, producers, "maurice"), true);
  assert.equal(state.eggs, 0);
});

test("all click milestones apply to the next click", () => {
  const state = createInitialState();
  for (const [threshold, previous, next] of [[50,1,2],[250,2,5],[1000,5,10]]) {
    while (state.totalClicks < threshold - 2) applyClick(state);
    for (const reward of [previous, previous, next]) {
      const before = state.eggs;
      const lifetime = state.lifetimeEggs;
      applyClick(state);
      assert.equal(state.eggs - before, reward);
      assert.equal(state.lifetimeEggs - lifetime, reward);
    }
    assert.equal(state.eggsPerClick, next);
  }
});

test("factory throughput includes incoming eggs and respects capacity and pauses", () => {
  const { actualNps } = require("../game-core.js");
  const state = createInitialState();
  const producers = createDefaultProducers();
  const upgrades = createDefaultNuggetUpgrades();
  const maurice = producers.find(item => item.id === "maurice");
  const reactor = upgrades.find(item => item.id === "reactor");
  reactor.owned = 10;
  assert.equal(actualNps(state, producers, upgrades), 0);
  maurice.owned = 1;
  assert.equal(actualNps(state, producers, upgrades), 400);
  state.eggs = 100000;
  assert.equal(actualNps(state, producers, upgrades), 1700);
  reactor.paused = true;
  assert.equal(actualNps(state, producers, upgrades), 0);
});

test("factory never spends more eggs than available", () => {
  const state = createInitialState();
  const producers = createDefaultProducers();
  const upgrades = createDefaultNuggetUpgrades();
  upgrades[0].owned = 10;
  state.eggs = 15;
  assert.equal(applyNuggetPassiveGain(state, producers, upgrades, 100), 0.5);
  assert.equal(state.eggs, 0);
  assert.equal(applyNuggetPassiveGain(state, producers, upgrades, 100), 0);
});

test("projected throughput matches simulation for fractional, mixed and fuel-limited production", () => {
  const { actualNps, applyPassiveGain } = require("../game-core.js");
  for (const seconds of [0.016, 1, 10, 28800]) {
    for (const reactorCount of [0, 10]) {
      const state = createInitialState();
      const producers = createDefaultProducers();
      const upgrades = createDefaultNuggetUpgrades();
      producers.find(item => item.id === "maurice").owned = 1;
      upgrades[0].owned = 1;
      upgrades[1].owned = 5;
      upgrades[1].paused = true;
      upgrades[4].owned = reactorCount;
      state.eggs = 100;
      clickFlame(state, producers);
      state.nuggets = 1000;
      buyNuggetUpgrade(state, upgrades, "fryer");
      const projected = actualNps(state, producers, upgrades, seconds);
      applyPassiveGain(state, producers, seconds);
      const gain = applyNuggetPassiveGain(state, producers, upgrades, seconds);
      assert.ok(Math.abs(projected - gain / seconds) < 1e-9);
      if (!reactorCount) assert.ok(Math.abs(projected - 0.6) < 1e-9);
    }
  }
});

test("Maurice retains initial price and scales by 1.25", () => {
  const { producerCost } = require("../game-core.js");
  const maurice = createDefaultProducers().find(p => p.id === "maurice");
  for (const [owned, cost] of [[0,5000000],[1,6250000],[2,7812500]]) {
    maurice.owned = owned;
    assert.equal(producerCost(maurice), cost);
  }
});

test("manual clicks and factory purchases never increase passive fuel price", () => {
  const core = require("../game-core.js");
  const state = createInitialState();
  const producers = createDefaultProducers();
  const upgrades = createDefaultNuggetUpgrades();
  producers[5].owned = 1;
  upgrades[4].owned = 10;
  state.totalFlameClicks = 1000;
  state.totalNuggetUpgradesPurchased = 20;
  assert.equal(core.passiveEggCost(), 30);
  assert.equal(flameEggCost(state), 1270);
  const before = core.actualNps(state, producers, upgrades);
  state.eggs = 100000;
  assert.ok(clickFlame(state, producers));
  state.nuggets = 100000;
  assert.ok(buyNuggetUpgrade(state, upgrades, "fryer"));
  assert.ok(flameEggCost(state) > 1270);
  state.eggs = 0;
  assert.equal(core.actualNps(state, producers, upgrades), before);
  state.eggs = 3000;
  assert.equal(core.applyNuggetPassiveGain(state, producers, upgrades, 1), 100);
  assert.equal(state.eggs, 0);
});
