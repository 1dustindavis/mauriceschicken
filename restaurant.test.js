const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("./game-core.js");
const { createPersistence } = require("./persistence.js");

test("secret sauce requires factory, lifetime milestone and inventory; purchase is unique", () => {
  const s = core.createInitialState(), p = core.createDefaultProducers();
  s.nuggets = core.SECRET_SAUCE.cost * 2;
  s.totalNuggets = core.SECRET_SAUCE.revealAt;
  assert.equal(core.buySecretSauce(s,p), false);
  p.find(x => x.id === "maurice").owned = 1;
  s.totalNuggets--;
  assert.equal(core.canRevealSauce(s,p), false);
  s.totalNuggets++;
  assert.equal(core.canRevealSauce(s,p), true);
  s.nuggets = core.SECRET_SAUCE.cost - 1;
  assert.equal(core.buySecretSauce(s,p), false);
  s.nuggets++;
  assert.equal(core.buySecretSauce(s,p), true);
  assert.equal(s.nuggets, 0);
  s.nuggets = core.SECRET_SAUCE.cost;
  assert.equal(core.buySecretSauce(s,p), false);
});

test("stands consume available nuggets, preserve lifetime production, and respect pause", () => {
  const s = core.createInitialState();
  s.nuggets = 100000;
  assert.equal(core.buyNuggetStand(s), false);
  s.secretSauce = true;
  assert.equal(core.buyNuggetStand(s), true);
  assert.equal(s.nuggets, 90000);
  assert.equal(core.nuggetStandCost(s), 12000);
  s.nuggets = 15;
  assert.equal(core.applyRestaurantGain(s, 2), 15);
  assert.equal(s.nuggets, 0);
  assert.equal(s.nuggetsSold, 15);
  assert.equal(s.lifetimeDollars, 15);
  assert.equal(s.totalNuggets, 0);
  s.nuggets = 100;
  s.restaurantsPaused = true;
  assert.equal(core.applyRestaurantGain(s, 10), 0);
  assert.equal(s.nuggets, 100);
});

test("restaurant state persists, accrues offline and resets", () => {
  let raw = null, time = 100000;
  const storage = { getItem: () => raw, setItem: (_,v) => { raw = v; }, removeItem: () => { raw = null; } };
  const setup = () => {
    const state = core.createInitialState(), producers = core.createDefaultProducers(), upgrades = core.createDefaultNuggetUpgrades();
    return { state, persistence: createPersistence({getStorage: () => storage,state,producers,upgrades,now: () => time}) };
  };
  const a = setup();
  assert.equal(a.persistence.load(), true);
  Object.assign(a.state,{secretSauce:true,nuggetStands:1,nuggets:100});
  assert.equal(a.persistence.save(), true);
  time += 5000;
  const b = setup();
  assert.equal(b.persistence.load(), true);
  assert.equal(b.state.dollars, 50);
  assert.equal(b.state.nuggets, 50);
  assert.equal(b.persistence.reset(() => true), true);
  assert.equal(b.state.secretSauce, false);
  assert.equal(b.state.nuggetStands, 0);
  assert.equal(b.state.dollars, 0);
});

test("restaurant progression reaches all milestones from a fresh save", () => {
  const { strategies, simulate } = require("./scripts/economy-progression.js");
  for (const policy of Object.values(strategies)) {
    const { milestones } = simulate({ ...policy, restaurants: true }, {}, 14);
    assert.ok(Number.isFinite(milestones.secretSauceReveal));
    assert.ok(milestones.secretSauceReveal >= milestones.firstFactory);
    assert.ok(milestones.secretSaucePurchase > milestones.secretSauceReveal);
    assert.ok(Number.isFinite(milestones.firstNuggetStand));
    assert.ok(milestones.firstNuggetStand >= milestones.secretSaucePurchase);
  }
});

test("dollar purchases and mixed restaurant throughput conserve resources", () => {
  const s = core.createInitialState();
  s.dollars = 20000000;
  assert.equal(core.buyRestaurantBuilding(s,"truck"), false);
  s.secretSauce = true;
  assert.equal(core.buyRestaurantBuilding(s,"truck"), true);
  assert.equal(core.buyRestaurantBuilding(s,"drive"), true);
  assert.equal(s.dollars,4250000);
  assert.equal(core.restaurantBuildingCost(s,core.RESTAURANT_BUILDINGS[0]),937500);
  s.nuggetStands = 1;
  assert.equal(core.restaurantCapacity(s),360);
  s.nuggets = 500;
  assert.ok(Math.abs(core.applyRestaurantGain(s,2) - 500 * 685 / 360) < 1e-8);
  assert.equal(s.nuggets,0);
  assert.ok(Math.abs(s.dollars - (4250000 + 500 * 685 / 360)) < 1e-8);
  assert.ok(Math.abs(s.nuggetsSold-500)<1e-8);
  s.restaurantsPaused = true;
  assert.equal(core.restaurantCapacity(s),0);
});

test("distribution requires a drive-thru, lifetime revenue and cash", () => {
  const s = core.createInitialState();
  s.secretSauce = true;
  s.lifetimeDollars = core.DISTRIBUTION_CENTER.revealAt;
  assert.equal(core.canRevealDistribution(s),false);
  s.driveThrus = 1;
  s.lifetimeDollars--;
  assert.equal(core.canRevealDistribution(s),false);
  s.lifetimeDollars++;
  assert.equal(core.canRevealDistribution(s),true);
  assert.equal(s.dollars,0);
  assert.equal(core.openDistribution(s),false);
  s.dollars = core.DISTRIBUTION_CENTER.cost;
  assert.ok(core.openDistribution(s));
  assert.equal(s.vans,1);
  assert.equal(s.dollars,0);
  s.dollars = core.DISTRIBUTION_CENTER.cost;
  assert.equal(core.openDistribution(s),false);
});

test("full restaurant simulation reaches distribution for all strategies", () => {
  const { strategies, simulate } = require("./scripts/economy-progression.js");
  for (const policy of Object.values(strategies)) {
    const { milestones:m } = simulate({...policy,restaurants:true,fullRestaurants:true},{},14);
    assert.ok(Number.isFinite(m.distributionReveal));
    assert.ok(m.firstNuggetStand <= m.firstChickenTruck);
    assert.ok(m.firstDriveThru <= m.distributionReveal);
    assert.ok(m.distributionReveal - m.secretSaucePurchase >= 72 * 3600);
  }
});

test("individual restaurant pauses affect capacity and proportional revenue", () => {
  const s = core.createInitialState();
  Object.assign(s,{secretSauce:true,nuggetStands:1,chickenTrucks:1,driveThrus:1,nuggets:1000});
  assert.deepEqual(core.restaurantRates(s),{capacity:360,sold:360,revenue:685});
  s.truckPaused=true;
  assert.deepEqual(core.restaurantRates(s),{capacity:310,sold:310,revenue:610});
  s.restaurantsPaused=true;
  assert.equal(core.applyRestaurantGain(s,1),0);
  s.restaurantsPaused=false;
  assert.equal(core.applyRestaurantGain(s,1),610);
  assert.equal(s.nuggets,690);
});


test("mixed offline restaurant revenue respects individual pauses and eight-hour cap", () => {
  let raw = null, now = 100000;
  const storage = { getItem: () => raw, setItem: (_,v) => { raw = v; }, removeItem: () => { raw = null; } };
  const setup = () => {
    const state = core.createInitialState(), producers = core.createDefaultProducers(), upgrades = core.createDefaultNuggetUpgrades();
    return { state, persistence: createPersistence({getStorage: () => storage,state,producers,upgrades,now: () => now}) };
  };
  const a = setup();
  assert.equal(a.persistence.load(), true);
  Object.assign(a.state,{secretSauce:true,nuggetStands:1,chickenTrucks:1,driveThrus:1,truckPaused:true,nuggets:10000000});
  assert.equal(a.persistence.save(), true);
  now += 12 * 3600 * 1000;
  const b = setup();
  assert.equal(b.persistence.load(), true);
  assert.equal(b.state.truckPaused,true);
  assert.equal(b.state.nuggetsSold,310 * 8 * 3600);
  assert.equal(b.state.dollars,610 * 8 * 3600);
  assert.equal(b.state.nuggets,10000000 - b.state.nuggetsSold);
  assert.equal(b.state.lifetimeDollars,b.state.dollars);
});

test("restaurant diagnostics track milestone inventory, purchases and credited time", () => {
  const { strategies, simulate } = require("./scripts/economy-progression.js");
  for (const policy of Object.values(strategies)) {
    const result = simulate({...policy,restaurants:true,fullRestaurants:true},{},14);
    const d = result.restaurant, end = d.daily.at(-1);
    assert.equal(d.daily.length,14);
    assert.ok(d.purchases.length > 20);
    assert.ok(d.milestoneSnapshots.distributionReveal.lifetimeDollars >= core.DISTRIBUTION_CENTER.revealAt);
    assert.equal(d.milestoneSnapshots.distributionReveal.elapsedHours,result.milestones.distributionReveal/3600);
    assert.equal(end.stands+end.trucks+end.driveThrus,d.purchases.length);
    assert.ok(d.starvedSeconds <= d.operatingSeconds && d.operatingSeconds <= d.creditedSeconds);
    assert.ok(d.creditedSeconds <= result.creditedSeconds);
    assert.ok(d.longestPurchaseGapSeconds >= 0);
    assert.ok(d.secondsSinceLastPurchase >= 0);
  }
});


test("sensitivity matrix holds daily egg clicks constant and reports bounded purchase windows", () => {
  const { restaurantSensitivity } = require("./scripts/economy-progression.js");
  const rows = restaurantSensitivity(30);
  assert.equal(rows.length,12);
  for (const row of rows) {
    assert.equal(row.policy.sessions * row.policy.clicks,240);
    assert.equal(row.policy.reserve,.25);
    const d = row.restaurant;
    for (const [key,w] of Object.entries(d.phaseWindows)) {
      if (!w) continue;
      assert.ok(w.purchaseSessions <= w.sessions,key);
      assert.equal(w.purchaseSessions+w.noPurchaseSessions,w.sessions,key);
      assert.ok(w.purchaseCount >= w.purchaseSessions,key);
      assert.ok(w.longestDroughtSeconds <= w.elapsedSeconds,key);
      assert.ok(w.trailingDroughtSeconds <= w.longestDroughtSeconds,key);
      assert.ok(w.creditedSeconds <= w.elapsedSeconds,key);
    }
    if (row.milestones.secretSaucePurchase !== undefined) {
      const w = d.phaseWindows.restaurant;
      const end = row.milestones.distributionReveal ?? 30*86400;
      const events = d.purchaseEvents.filter(e=>e.phase==="restaurant" && e.elapsedSeconds>=row.milestones.secretSaucePurchase && e.elapsedSeconds<end);
      assert.equal(w.purchaseCount,events.length);
      assert.equal(w.reachedEnd,row.milestones.distributionReveal!==undefined);
    }
  }
  const find = (schedule,decision) => rows.find(r=>r.schedule===schedule && r.decision===decision);
  assert.ok(find("twiceDaily","payback").creditedSeconds < find("twiceDailyContinuous","payback").creditedSeconds);
  assert.ok(find("hourly","limited").milestones.secretSaucePurchase > find("hourly","payback").milestones.secretSaucePurchase);
  assert.equal(find("twiceDaily","limited").restaurant.phaseWindows.restaurant.reachedEnd,false);
});

test("invalid restaurant decision and stand limit are rejected", () => {
  const { strategies, simulate } = require("./scripts/economy-progression.js");
  assert.throws(()=>simulate({...strategies.active,decision:"unknown"}),RangeError);
  assert.throws(()=>simulate({...strategies.active,standLimit:0}),RangeError);
});


test("offline cap sensitivity credits only eligible elapsed time", () => {
  const {offlineSensitivity,simulate,strategies}=require("./scripts/economy-progression.js");
  const rows=offlineSensitivity(30);
  assert.equal(rows.length,12);
  for(const r of rows) assert.equal(r.creditedSeconds,30*r.sessions*Math.min(24/r.sessions,r.offlineCapHours)*3600);
  const twice=rows.filter(r=>r.sessions===2);
  assert.ok(twice[0].milestones.distributionReveal>twice[1].milestones.distributionReveal);
  assert.equal(twice[1].milestones.distributionReveal,twice[3].milestones.distributionReveal);
  assert.throws(()=>simulate({...strategies.active,offlineCapHours:0}),RangeError);
});

test("meaningful purchase metrics are bounded and saved snapshots are not credited twice", () => {
  const {simulate,strategies}=require("./scripts/economy-progression.js");
  const policy={...strategies.active,restaurants:true,fullRestaurants:true};
  const result=simulate(policy,{},14);
  for(const w of Object.values(result.restaurant.phaseWindows).filter(Boolean)){
    assert.ok(w.meaningfulPurchaseSessions<=w.purchaseSessions);
    assert.ok(w.meaningfulPurchaseCount<=w.purchaseCount);
    assert.ok(w.longestMeaningfulDroughtSeconds>=w.longestDroughtSeconds);
  }
  const raw={eggs:1000000,nuggets:100000,secretSauce:true,nuggetStands:1,producers:[{id:"maurice",owned:1}],lastSaved:1000};
  const resumed=simulate(policy,{},1,raw);
  assert.equal(resumed.initialSave,true);
  const initial=resumed.restaurant.milestoneSnapshots.secretSaucePurchase;
  assert.equal(initial.elapsedHours,0);
  assert.equal(initial.creditedHours,0);
  assert.equal(initial.eggs,raw.eggs);
  assert.equal(initial.nuggets,raw.nuggets);
  assert.equal(initial.dollars,0);
  assert.throws(()=>simulate(policy,{},1,{eggs:-1}),/Invalid simulation save/);
  assert.throws(()=>simulate({...policy,meaningfulFraction:-1}),RangeError);
});

test("economy report comparisons preserve unreached milestones and show zero for identical rules", () => {
  const {restaurantSensitivity}=require("./scripts/economy-progression.js");
  const {summary,compareRows,markdown}=require("./scripts/economy-report.js");
  const rows=summary(restaurantSensitivity(30));
  const comparison=compareRows(rows,rows);
  assert.equal(comparison.length,12);
  for(const r of comparison)for(const [k,v] of Object.entries(r.deltaHours))assert.equal(v,r.head.milestones[k]===null?null:0);
  assert.match(markdown({comparison}),/Provisional pacing targets/);
});
