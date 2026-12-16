const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../game-core.js");

function depot() {
  const state = { ...core.createInitialState(), secretSauce: true, driveThrus: 1,
    lifetimeDollars: 2e9, dollars: 2e9, nuggets: 3000 };
  assert.ok(core.openDistribution(state));
  return state;
}

test("freight earns on existing sales without consuming additional nuggets", () => {
  const s = depot();
  const before = s.dollars;
  assert.equal(core.applyRestaurantGain(s, 10), 6000 + 10000);
  assert.equal(s.dollars - before, 16000);
  assert.equal(s.nuggets, 0);
  assert.equal(s.nuggetsSold, 3000);
  assert.equal(s.delivered, 20);
  assert.equal(s.waitingCrates, 10);
  s.restaurantsPaused = true;
  assert.equal(core.applyRestaurantGain(s, 10), 5000);
  assert.equal(s.waitingCrates, 0);
  assert.equal(core.applyRestaurantGain(s, 1), 0);
});

test("fleet pause holds orders and rail fills only spare capacity", () => {
  const s = depot();
  const [, semi, train] = core.FLEET;
  s.freightPaused = true;
  assert.equal(core.applyRestaurantGain(s, 10), 6000);
  assert.equal(s.waitingCrates, 30);
  assert.equal(s.delivered, 0);
  assert.equal(core.buyVehicle(s, semi), false);
  s.delivered = train.unlock;
  assert.equal(core.buyVehicle(s, train), false);
  assert.ok(core.buyVehicle(s, semi));
  assert.ok(core.buyVehicle(s, train));
  assert.equal(core.buyVehicle(s, train), false);
  assert.equal(core.applyRestaurantGain(s, 1), 0);
  s.freightPaused = false;
  assert.equal(core.applyRestaurantGain(s, 1), 30 * 500 + 20 * 150);
  assert.equal(s.waitingCrates, 0);
  assert.equal(s.delivered, train.unlock + 50);
});

test("fleet can reach air cargo from each restaurant simulation within 30 days", () => {
  const { simulate, strategies } = require("../scripts/economy-progression");
  for (const policy of Object.values(strategies)) {
    const { restaurant } = simulate({ ...policy, restaurants: true, fullRestaurants: true });
    const snapshot = restaurant.milestoneSnapshots.distributionReveal;
    const s = { ...core.createInitialState(), secretSauce: true, driveThrus: snapshot.driveThrus,
      chickenTrucks: snapshot.trucks, nuggetStands: snapshot.stands,
      dollars: snapshot.dollars, lifetimeDollars: snapshot.lifetimeDollars };
    assert.ok(core.openDistribution(s));
    const seconds = policy.capOffline ? 28800 : 86400 / policy.sessions;
    for (let session = 0; session < policy.sessions * 30 && !s.planes; session++) {
      const newest = core.FLEET.findLast(item => core.fleetUnlocked(s, item));
      while (core.buyVehicle(s, newest)) {}
      s.nuggets += snapshot.factoryNps * seconds;
      core.applyRestaurantGain(s, seconds);
    }
    assert.ok(s.planes > 0);
  }
});
