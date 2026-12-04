const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../game-core.js");
const {createPersistence} = require("../persistence.js");
function fixture() {
  const state = core.createInitialState();
  const producers = core.createDefaultProducers();
  const upgrades = core.createDefaultNuggetUpgrades();
  producers[5].owned = 1;
  upgrades[0].owned = 2;
  upgrades[1].owned = 1;
  upgrades[1].paused = true;
  state.eggs = 100000;
  return {state, producers, upgrades};
}
test("global pause stops automatic consumption but not egg production or manual cooking", () => {
  const {state,producers,upgrades} = fixture();
  state.factoryPaused = true;
  const before = state.eggs;
  assert.equal(core.actualNps(state,producers,upgrades),0);
  assert.equal(core.applyNuggetPassiveGain(state,producers,upgrades,10),0);
  assert.equal(state.eggs,before);
  assert.equal(core.applyPassiveGain(state,producers,10),120000);
  assert.ok(core.clickFlame(state,producers));
  state.factoryPaused = false;
  assert.equal(core.actualNps(state,producers,upgrades),0.6);
  assert.equal(core.applyNuggetPassiveGain(state,producers,upgrades,10),6);
  assert.equal(upgrades[1].paused,true);
});
test("purchases during global pause stay inactive until resume", () => {
  const {state,producers,upgrades} = fixture();
  state.factoryPaused = true;
  state.nuggets = 10000;
  assert.ok(core.buyNuggetUpgrade(state,upgrades,"vat"));
  assert.equal(core.actualNps(state,producers,upgrades),0);
  state.factoryPaused = false;
  assert.equal(core.actualNps(state,producers,upgrades),9.6);
});
test("lifetime statistics track collection, not remaining balances", () => {
  const state = core.createInitialState();
  const producers = core.createDefaultProducers();
  const upgrades = core.createDefaultNuggetUpgrades();
  for(let i=0;i<20;i++) core.applyClick(state);
  assert.ok(core.buyProducer(state,producers,"nest"));
  core.applyPassiveGain(state,producers,10);
  state.eggs += 100000;
  for(let i=0;i<80;i++) core.clickFlame(state,producers);
  assert.ok(core.buyNuggetUpgrade(state,upgrades,"fryer"));
  assert.deepEqual(core.lifetimeStatistics(state,producers),{
    eggs:21,chickenClicks:20,eggProducers:1,nuggets:state.totalNuggets,flameClicks:80,nuggetUpgrades:1
  });
  assert.ok(state.totalNuggets > state.nuggets);
});
test("global pause persists, prevents offline nugget production and resets safely", () => {
  let raw = null, now = 1000000;
  const storage = {getItem:()=>raw,setItem:(_,v)=>{raw=v},removeItem:()=>{raw=null}};
  function persistence(f) {return createPersistence({...f,getStorage:()=>storage,now:()=>now});}
  const a = fixture(), pa = persistence(a);
  assert.ok(pa.load());
  a.state.factoryPaused = true;
  assert.ok(pa.save());
  now += 10000;
  const b = fixture(), pb = persistence(b);
  assert.ok(pb.load());
  assert.equal(b.state.factoryPaused,true);
  assert.equal(b.state.eggs,220000);
  assert.equal(b.state.nuggets,0);
  assert.equal(b.upgrades[1].paused,true);
  assert.ok(pb.reset(()=>true));
  assert.equal(b.state.factoryPaused,false);
  assert.equal(JSON.parse(raw).factoryPaused,false);
});
test("legacy saves default to running and invalid global pause flags preserve saves", () => {
  let raw = '{"eggs":100}';
  const f = fixture();
  const p = createPersistence({...f,getStorage:()=>({getItem:()=>raw,setItem:(_,v)=>{raw=v}})});
  assert.ok(p.load());
  assert.equal(f.state.factoryPaused,false);
  raw = '{"factoryPaused":"false"}';
  assert.equal(p.load(),false);
  assert.equal(p.save(),false);
  assert.equal(raw,'{"factoryPaused":"false"}');
});
