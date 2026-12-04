const core = require("../game-core.js");
const { createEconomy } = require("./economy-sim.js");

const strategies = {
  casual: { sessions: 2, clicks: 100, reserve: 0.5, capOffline: true },
  active: { sessions: 24, clicks: 250, reserve: 0.25, capOffline: false },
  aggressive: { sessions: 24, clicks: 250, reserve: 0, capOffline: false },
};
const variants = {
  baseline: {},
  cheaperMaurice: { mauriceGrowth: 1.25 },
  fixedFuel: { passiveFuel: 30 },
  combined: { mauriceGrowth: 1.25, passiveFuel: 30 },
};

// Experimental fuel pricing changes only the inputs to the real passive core.
// Manual flame clicks and lifetime counters retain their original behavior.
function fuelState(state, variant) {
  return variant.passiveFuel === undefined ? state : {
    ...state, totalFlameClicks: 0, totalNuggetUpgradesPurchased: (variant.passiveFuel - 30) / 2,
  };
}

function fuelCost(state, variant) {
  return core.flameEggCost(fuelState(state, variant));
}

function simulate(strategy, variant = {}, days = 14) {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new RangeError("Invalid days");
  if (variant.passiveFuel !== undefined && (!Number.isInteger(variant.passiveFuel) || variant.passiveFuel < 30 || variant.passiveFuel > 150)) throw new RangeError("Invalid passive fuel");
  if (variant.mauriceGrowth !== undefined && (!Number.isFinite(variant.mauriceGrowth) || variant.mauriceGrowth < 1.15 || variant.mauriceGrowth > 2)) throw new RangeError("Invalid Maurice growth");
  if (!Number.isInteger(strategy.sessions) || strategy.sessions < 1 || strategy.sessions > 24 ||
      !Number.isInteger(strategy.clicks) || strategy.clicks < 0 || strategy.clicks > 1000 ||
      !Number.isFinite(strategy.reserve) || strategy.reserve < 0 || strategy.reserve >= 1 ||
      !Number.isInteger(strategy.flameClicks ?? 0) || (strategy.flameClicks ?? 0) < 0 || (strategy.flameClicks ?? 0) > 1000) throw new RangeError("Invalid strategy");
  const game = createEconomy();
  const { state, producers, upgrades } = game;
  const maurice = producers.find(p => p.id === "maurice");
  if (variant.mauriceGrowth !== undefined) maurice.costMultiplier = variant.mauriceGrowth;
  const milestones = {};
  const checkpoints = [];
  const purchases = Object.fromEntries([...producers, ...upgrades].map(p => [p.id, { count: 0, first: null, last: null, longestGap: 0 }]));
  const record = p => { const x = purchases[p.id]; x.longestGap = Math.max(x.longestGap, game.elapsed - (x.last ?? 0)); x.first ??= game.elapsed; x.last = game.elapsed; x.count++; };
  let starvedSeconds = 0, creditedSeconds = 0, activeSeconds = 0;
  const interval = 86400 / strategy.sessions;
  const mark = (key, condition) => {
    if (condition && milestones[key] === undefined) milestones[key] = game.elapsed;
  };
  const observe = () => {
    mark("firstProducer", producers.some(p => p.owned));
    mark("maurice", core.isNuggetSectionUnlocked(producers));
    mark("firstNugget", state.totalNuggets >= 1);
    mark("firstFactory", upgrades.some(p => p.owned));
    mark("firstReactor", upgrades.find(p => p.id === "reactor").owned > 0);
    mark("millionNuggets", state.totalNuggets >= 1e6);
  };
  function buyEggs() {
    // Save for the initial unlock rather than spending every egg on small producers.
    if (!maurice.owned && core.isUnlocked(maurice, state)) {
      if (core.buyProducer(state, producers, maurice.id)) record(maurice);
      return;
    }
    while (true) {
      const budget = state.eggs * (1 - strategy.reserve);
      const candidates = producers.filter(p => core.isUnlocked(p, state) && core.producerCost(p) <= budget);
      candidates.sort((a,b) => core.producerCost(a)/a.eps - core.producerCost(b)/b.eps);
      if (!candidates.length || !core.buyProducer(state, producers, candidates[0].id)) break;
      record(candidates[0]);
    }
  }
  function buyFactories() {
    while (true) {
      const candidates = upgrades.filter(p => core.nuggetUpgradeCost(p) <= state.nuggets);
      candidates.sort((a,b) => core.nuggetUpgradeCost(a)/a.nps - core.nuggetUpgradeCost(b)/b.nps);
      const choice = candidates.find(p => {
        if (!strategy.reserve) return true;
        const nextState = {...state, totalNuggetUpgradesPurchased: state.totalNuggetUpgradesPurchased + 1};
        return (core.totalNps(upgrades) + p.nps) * fuelCost(nextState, variant)
          <= core.totalEps(producers) * (1 - strategy.reserve);
      });
      if (!choice || !core.buyNuggetUpgrade(state, upgrades, choice.id)) break;
      record(choice);
    }
  }
  for (let session = 0; session < days * strategy.sessions; session++) {
    for (let i = 0; i < strategy.clicks; i++) core.applyClick(state);
    buyEggs();
    if (core.isNuggetSectionUnlocked(producers)) {
      // Bootstrap automation manually; stop clicking the flame after first factory.
      if (!upgrades.some(p => p.owned)) {
        for (let i = 0; i < strategy.clicks && state.nuggets < core.nuggetUpgradeCost(upgrades[0]); i++) {
          if (!core.clickFlame(state, producers)) break;
        }
      }
      else {
        for (let i = 0; i < (strategy.flameClicks ?? 0); i++) {
          if (!core.clickFlame(state, producers)) break;
        }
      }
      buyFactories();
    }
    observe();
    const seconds = strategy.capOffline ? Math.min(interval, 8 * 3600) : interval;
    const eps = core.totalEps(producers);
    const capacity = core.totalNps(upgrades);
    const demand = capacity * fuelCost(state, variant);
    if (capacity > 0) {
      activeSeconds += seconds;
      if (demand > eps) starvedSeconds += Math.max(0, seconds - state.eggs / (demand - eps));
    }
    core.applyPassiveGain(state, producers, seconds);
    if (core.isNuggetSectionUnlocked(producers)) {
      const inputs = fuelState(state, variant);
      core.applyNuggetPassiveGain(inputs, producers, upgrades, seconds);
      if (inputs !== state) {
        for (const key of ["eggs", "nuggets", "totalNuggets"]) state[key] = inputs[key];
      }
    }
    creditedSeconds += seconds;
    game.elapsed += interval;
    observe();
    if ((session + 1) % strategy.sessions === 0) {
      const day = (session + 1) / strategy.sessions;
      if ([1, 3, 7, 14, 30, 90, 365, days].includes(day)) {
        checkpoints.push({ day, eggs: state.eggs, nuggets: state.nuggets,
          lifetimeNuggets: state.totalNuggets, eps, capacity, demand,
          sustainableNps: Math.min(capacity, eps / fuelCost(state, variant)),
          utilization: capacity ? Math.min(1, eps / demand) : null,
          starvedFraction: activeSeconds ? starvedSeconds / activeSeconds : null,
          producers: Object.fromEntries(producers.map(p => [p.id,p.owned])),
          factories: Object.fromEntries(upgrades.map(p => [p.id,p.owned])) });
      }
    }
  }
  const eps = core.totalEps(producers);
  const demand = core.totalNps(upgrades) * fuelCost(state, variant);
  const net = eps - demand;
  const affordability = Object.fromEntries([...producers, ...upgrades].map(p => {
    const egg = producers.includes(p);
    const cost = egg ? core.producerCost(p) : core.nuggetUpgradeCost(p);
    const balance = egg ? state.eggs : state.nuggets;
    const rate = egg ? Math.max(0, net) : Math.min(core.totalNps(upgrades), eps / fuelCost(state, variant));
    const unlocked = egg ? core.isUnlocked(p, state) : core.isNuggetSectionUnlocked(producers);
    return [p.id, { ...purchases[p.id], sinceLast: game.elapsed - (purchases[p.id].last ?? 0),
      nextCost: cost, waitSeconds: !unlocked ? null : balance >= cost ? 0 : rate > 0 ? (cost - balance) / rate : null }];
  }));
  return { milestones, checkpoints, creditedSeconds, starvedSeconds, activeSeconds, affordability,
    totalClicks: state.totalClicks, totalFlameClicks: state.totalFlameClicks };
}

function compare(days = 14) {
  return Object.entries(variants).flatMap(([variant, config]) =>
    Object.entries(strategies).map(([strategy, policy]) => ({
      variant, strategy, ...simulate(policy, config, days),
    })));
}

if (require.main === module) {
  const results = compare();
  if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
  else console.table(results.map(({variant,strategy,milestones,checkpoints}) => {
    const last = checkpoints.at(-1);
    return {variant,strategy, unlockHours: milestones.maurice === undefined ? null : milestones.maurice/3600,
      firstFactoryHours: milestones.firstFactory === undefined ? null : milestones.firstFactory/3600,
      eps: Math.round(last.eps), capacity: Math.round(last.capacity),
      sustainable: Math.round(last.sustainableNps), lifetimeNuggets: Math.round(last.lifetimeNuggets),
      starvedPct: last.starvedFraction === null ? null : Math.round(last.starvedFraction*100)};
  }));
}
module.exports = { strategies, variants, simulate, compare };
