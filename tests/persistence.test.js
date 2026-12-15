const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../game-core.js");
const { createPersistence, SAVE_KEY } = require("../persistence.js");

function fixture(raw = null) {
  const state = core.createInitialState();
  const producers = core.createDefaultProducers();
  const upgrades = core.createDefaultNuggetUpgrades();
  const flags = { read: false, write: false, remove: false };
  let warning, blocked;
  const storage = {
    getItem(key) { assert.equal(key, SAVE_KEY); if (flags.read) throw Error(); return raw; },
    setItem(key, value) { assert.equal(key, SAVE_KEY); if (flags.write) throw Error(); raw = value; },
    removeItem(key) { assert.equal(key, SAVE_KEY); if (flags.remove) throw Error(); raw = null; },
  };
  const persistence = createPersistence({ getStorage: () => storage, state, producers, upgrades,
    now: () => 100000000, warn: (show, disabled) => { warning = show; blocked = disabled; } });
  return { state, producers, upgrades, flags, persistence, raw: () => raw,
    warning: () => warning, blocked: () => blocked };
}

test("round trip retains resources, counters, ownership and paused flags", () => {
  const a = fixture();
  assert.ok(a.persistence.load());
  Object.assign(a.state, { eggs: 12.5, lifetimeEggs: 6000000, eggsPerClick: 5,
    totalClicks: 300, nuggets: 3.5, totalNuggets: 900, totalFlameClicks: 20,
    totalNuggetUpgradesPurchased: 4 });
  a.producers[5].owned = 1;
  a.upgrades[0].owned = 4;
  a.upgrades[0].paused = true;
  assert.ok(a.persistence.save());
  const b = fixture(a.raw());
  assert.ok(b.persistence.load());
  assert.deepEqual(b.producers, a.producers);
  assert.deepEqual(b.upgrades, a.upgrades);
  for (const key of Object.keys(a.state).filter(key => key !== "lastTick")) assert.equal(b.state[key], a.state[key]);
});

test("read failure blocks subsequent saves even when storage recovers", () => {
  const original = '{"eggs":123}';
  const f = fixture(original);
  f.flags.read = true;
  assert.equal(f.persistence.load(), false);
  f.flags.read = false;
  f.state.eggs = 999;
  assert.equal(f.persistence.save(), false);
  assert.equal(f.raw(), original);
  assert.equal(f.warning(), true);
  assert.equal(f.blocked(), true);
  assert.ok(f.persistence.load());
  assert.equal(f.state.eggs, 123);
  assert.ok(f.persistence.save());
});

for (const raw of ["{", "null", '{"eggs":-1}', '{"eggs":1e999}', '{"eggs":100,"producers":[null]}',
  '{"eggs":100,"producers":[{"id":"hen","owned":1.5}]}', '{"lastSaved":"bad"}',
  '{"lastSaved":-1}', '{"totalClicks":1.5}', '{"nuggetUpgrades":[{"id":"fryer","owned":1,"paused":"false"}]}',
  '{"eggs":100,"producers":[{"id":"hen","owned":2},{"id":"nest","owned":-1}]}']) {
  test("invalid save is atomic and preserved: " + raw, () => {
    const f = fixture(raw);
    assert.equal(f.persistence.load(), false);
    assert.equal(f.state.eggs, 0);
    assert.ok(f.producers.every(item => item.owned === 0));
    assert.ok(f.upgrades.every(item => item.owned === 0));
    assert.equal(f.persistence.save(), false);
    assert.equal(f.raw(), raw);
    assert.equal(f.warning(), true);
  });
}

test("write failure is retryable", () => {
  const f = fixture();
  f.persistence.load();
  f.flags.write = true;
  assert.equal(f.persistence.save(), false);
  assert.equal(f.warning(), true);
  f.flags.write = false;
  assert.ok(f.persistence.save());
  assert.equal(f.warning(), false);
});

test("legacy missing fields and future timestamp retain compatibility", () => {
  const f = fixture(JSON.stringify({ eggs: 100, nuggets: 3, lastSaved: 100000001,
    producers: [{ id: "hen", owned: 1 }], nuggetUpgrades: [{ id: "fryer", owned: 1 }] }));
  assert.ok(f.persistence.load());
  assert.equal(f.state.eggs, 100);
  assert.equal(f.state.lifetimeEggs, 100);
  assert.equal(f.state.totalNuggets, 3);
  assert.equal(f.upgrades[0].paused, false);
});

test("offline accrual caps both resources at eight hours", () => {
  const f = fixture(JSON.stringify({ eggs: 100, lastSaved: 1,
    producers: [{ id: "maurice", owned: 1 }], nuggetUpgrades: [{ id: "fryer", owned: 1 }] }));
  assert.ok(f.persistence.load());
  assert.equal(f.state.nuggets, 0.3 * 28800);
  assert.equal(f.state.eggs, 100 + 12000 * 28800 - 0.3 * 28800 * 30);
});

test("cancel and failed removal preserve progress; confirmed reset restores defaults and saving", () => {
  const f = fixture('{"eggs":100,"producers":[{"id":"hen","owned":2}]}');
  f.persistence.load();
  const original = f.raw();
  assert.equal(f.persistence.reset(() => false), false);
  f.flags.remove = true;
  assert.equal(f.persistence.reset(() => true), false);
  assert.equal(f.state.eggs, 100);
  assert.equal(f.producers[1].owned, 2);
  assert.equal(f.raw(), original);
  f.flags.remove = false;
  assert.ok(f.persistence.reset(() => true));
  assert.equal(f.state.eggs, 0);
  assert.deepEqual(f.producers, core.createDefaultProducers());
  assert.deepEqual(f.upgrades, core.createDefaultNuggetUpgrades());
  f.state.eggs = 5;
  assert.ok(f.persistence.save());
  assert.equal(JSON.parse(f.raw()).eggs, 5);
});

test("only confirmed successful reset unblocks saving after a corrupt load", () => {
  const f = fixture("{");
  assert.equal(f.persistence.load(), false);
  assert.equal(f.persistence.reset(() => false), false);
  f.flags.remove = true;
  assert.equal(f.persistence.reset(() => true), false);
  assert.equal(f.persistence.save(), false);
  assert.equal(f.raw(), "{");
  f.flags.remove = false;
  assert.ok(f.persistence.reset(() => true));
  assert.ok(f.persistence.save());
  assert.equal(JSON.parse(f.raw()).eggs, 0);
});

test("existing advanced saves use new passive pricing without losing counters or ownership", () => {
  const f = fixture(JSON.stringify({ eggs: 100, lastSaved: 99990000,
    lifetimeEggs: 1e9, totalFlameClicks: 1000, totalNuggetUpgradesPurchased: 20,
    nuggets: 10, totalNuggets: 1000,
    producers: [{ id: "maurice", owned: 10 }],
    nuggetUpgrades: [{ id: "reactor", owned: 20 }] }));
  assert.ok(f.persistence.load());
  assert.equal(f.state.totalFlameClicks, 1000);
  assert.equal(f.state.totalNuggetUpgradesPurchased, 20);
  assert.equal(f.producers[5].owned, 10);
  assert.equal(f.upgrades[4].owned, 20);
  assert.equal(f.state.nuggets, 34010);
  assert.equal(f.state.eggs, 180100);
  assert.equal(core.flameEggCost(f.state), 1270);
});

test("offline summary reports gross production before fuel use and sales without saving it", () => {
  const f = fixture(JSON.stringify({ lastSaved: 100000000 - 60000, secretSauce: true,
    nuggetStands: 1, producers: [{ id: "maurice", owned: 1 }],
    nuggetUpgrades: [{ id: "fryer", owned: 1 }] }));
  let summary;
  assert.ok(f.persistence.load(result => { summary = result; }));
  assert.deepEqual(summary, { away: 60, capped: false, eggs: 720000, nuggets: 18, dollars: 18, delivered: 0 });
  assert.equal(f.state.eggs, 720000 - 18 * 30);
  assert.equal(f.state.nuggets, 0);
  assert.ok(f.persistence.save());
  assert.equal("offline" in JSON.parse(f.raw()), false);
});

test("time away keeps increasing after offline production stops at eight hours", () => {
  for (const hours of [8, 12]) {
    const f = fixture(JSON.stringify({ lastSaved: 100000000 - hours * 3600000,
      producers: [{ id: "hen", owned: 1 }] }));
    let summary;
    assert.ok(f.persistence.load(result => { summary = result; }));
    assert.equal(summary.away, hours * 3600);
    assert.equal(summary.capped, hours > 8);
    assert.equal(summary.eggs, 28800);
    assert.equal(f.state.eggs, 28800);
  }
});

test("offline freight respects eight hours, paused restaurants and saved fleet settings", () => {
  const f = fixture(JSON.stringify({ lastSaved: 100000000 - 12 * 3600000,
    secretSauce: true, driveThrus: 1, lifetimeDollars: 2e9, restaurantsPaused: true,
    vans: 1, waitingCrates: 60000 }));
  let summary;
  assert.ok(f.persistence.load(result => { summary = result; }));
  assert.equal(summary.delivered, 57600);
  assert.equal(summary.dollars, 57600 * 500);
  assert.equal(f.state.waitingCrates, 2400);
  f.state.freightPaused = true;
  assert.ok(f.persistence.save());
  const next = fixture(f.raw());
  assert.ok(next.persistence.load());
  assert.equal(next.state.freightPaused, true);
  assert.equal(next.state.freightEarnings, summary.dollars);
  assert.equal(next.state.waitingCrates, 2400);
});

test("invalid fleet saves are protected from autosave", () => {
  for (const data of [{ vans: 1 }, { ships: 1 }, { delivered: -1 }, { vans: 0.5 }, { freightPaused: "no" }]) {
    const f = fixture(JSON.stringify(data));
    assert.equal(f.persistence.load(), false);
    assert.equal(f.persistence.save(), false);
  }
});
