const core = require("../game-core.js");
const { createEconomy } = require("./economy-sim.js");
// Older baseline checkouts predate the exported cap; their production cap was 8h.
const { OFFLINE_CAP_HOURS = 8 } = require("../persistence.js");

const strategies = {
  casual: { sessions: 2, clicks: 100, reserve: 0.5, capOffline: true },
  active: { sessions: 24, clicks: 250, reserve: 0.25, capOffline: false },
  aggressive: { sessions: 24, clicks: 250, reserve: 0, capOffline: false },
};
const variants = {
  baseline: { mauriceGrowth: 2, legacyFuel: true },
  cheaperMaurice: { mauriceGrowth: 1.25, legacyFuel: true },
  fixedFuel: { mauriceGrowth: 2, passiveFuel: 30 },
  combined: { mauriceGrowth: 1.25, passiveFuel: 30 },
};

// Historical experiments explicitly select legacy pricing; default runs use live pricing.
function fuelCost(state, variant) {
  return variant.legacyFuel ? core.flameEggCost(state) : variant.passiveFuel ?? core.passiveEggCost();
}

function simulate(strategy, variant = {}, days = 14, savedRaw = null) {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new RangeError("Invalid days");
  if (variant.passiveFuel !== undefined && (!Number.isInteger(variant.passiveFuel) || variant.passiveFuel < 30 || variant.passiveFuel > 150)) throw new RangeError("Invalid passive fuel");
  if (variant.mauriceGrowth !== undefined && (!Number.isFinite(variant.mauriceGrowth) || variant.mauriceGrowth < 1.15 || variant.mauriceGrowth > 2)) throw new RangeError("Invalid Maurice growth");
  if (!Number.isInteger(strategy.sessions) || strategy.sessions < 1 || strategy.sessions > 24 ||
      !Number.isInteger(strategy.clicks) || strategy.clicks < 0 || strategy.clicks > 1000 ||
      !Number.isFinite(strategy.reserve) || strategy.reserve < 0 || strategy.reserve >= 1 ||
      !Number.isInteger(strategy.flameClicks ?? 0) || (strategy.flameClicks ?? 0) < 0 || (strategy.flameClicks ?? 0) > 1000) throw new RangeError("Invalid strategy");
  const decision = strategy.decision ?? "payback";
  if (!["payback", "highestOutput", "limited"].includes(decision)) throw new RangeError("Invalid decision policy");
  if (strategy.standLimit !== undefined && (!Number.isInteger(strategy.standLimit) || strategy.standLimit < 1)) throw new RangeError("Invalid stand limit");
  const capHours = strategy.offlineCapHours ?? (strategy.capOffline ? OFFLINE_CAP_HOURS : Infinity);
  if (strategy.offlineCapHours !== undefined && (!Number.isFinite(capHours) || capHours <= 0 || capHours > 24)) throw new RangeError("Invalid offline cap");
  const meaningfulFraction = strategy.meaningfulFraction ?? .01;
  if (!Number.isFinite(meaningfulFraction) || meaningfulFraction < 0 || meaningfulFraction > 1) throw new RangeError("Invalid meaningful fraction");
  const game = createEconomy();
  if (savedRaw !== null) {
    // Load the exact saved snapshot, without crediting wall-clock time.
    const {createPersistence} = require("../persistence.js");
    const raw = typeof savedRaw === "string" ? savedRaw : JSON.stringify(savedRaw);
    const data = JSON.parse(raw);
    const storage = { getItem: () => raw };
    const persistence = createPersistence({getStorage:()=>storage,state:game.state,producers:game.producers,upgrades:game.upgrades,now:()=>data.lastSaved ?? 0});
    if (!persistence.load()) throw new Error("Invalid simulation save");
  }
  const { state, producers, upgrades } = game;
  const maurice = producers.find(p => p.id === "maurice");
  if (variant.mauriceGrowth !== undefined) maurice.costMultiplier = variant.mauriceGrowth;
  const milestones = {};
  const checkpoints = [];
  const restaurantPurchases = [];
  const purchaseEvents = [];
  const sessionEvents = [];
  const sustainable = () => {
    const eps = core.totalEps(producers);
    const nps = core.isNuggetSectionUnlocked(producers) ? Math.min(core.totalNps(upgrades,state.factoryPaused),eps/fuelCost(state,variant)) : 0;
    const rates = core.restaurantRates({...state,nuggets:0},nps);
    return {farm:eps, factory:nps, restaurant:rates.revenue};
  };
  let previousRates = sustainable();
  const logPurchase = (phase, id, cost) => {
    if (!strategy.restaurants) return;
    const next = sustainable(), before = previousRates[phase], after = next[phase];
    const increase = before > 0 ? (after-before)/before : null;
    const meaningful = id === "secretSauce" || (after > before && (before === 0 || increase >= meaningfulFraction));
    purchaseEvents.push({phase,id,cost,elapsedSeconds:game.elapsed,rateBefore:before,rateAfter:after,relativeIncrease:increase,meaningful});
    previousRates = next;
  };
  const restaurantCheckpoints = [];
  const milestoneSnapshots = {};
  let restaurantStarvedSeconds = 0, restaurantOperatingSeconds = 0, restaurantCreditedSeconds = 0;
  let lastRestaurantPurchase = null, maxRestaurantPurchaseGap = 0;
  const restaurantSnapshot = () => ({ elapsedHours: game.elapsed / 3600, creditedHours: creditedSeconds / 3600, eggs: state.eggs, nuggets: state.nuggets, dollars: state.dollars, lifetimeDollars: state.lifetimeDollars, nuggetsSold: state.nuggetsSold, stands: state.nuggetStands, trucks: state.chickenTrucks, driveThrus: state.driveThrus, factoryNps: Math.min(core.totalNps(upgrades), core.totalEps(producers) / fuelCost(state, variant)), ...core.restaurantRates(state, Math.min(core.totalNps(upgrades), core.totalEps(producers) / fuelCost(state, variant))) });
  function recordRestaurant(id, cost) {
    const elapsed = game.elapsed;
    maxRestaurantPurchaseGap = Math.max(maxRestaurantPurchaseGap, elapsed - (lastRestaurantPurchase ?? milestones.secretSaucePurchase ?? elapsed));
    lastRestaurantPurchase = elapsed;
    restaurantPurchases.push({ id, cost, ...restaurantSnapshot() });
    logPurchase('restaurant', id, cost);
  }
  const purchases = Object.fromEntries([...producers, ...upgrades].map(p => [p.id, { count: 0, first: null, last: null, longestGap: 0 }]));
  const record = (p, cost) => { logPurchase(producers.includes(p) ? 'farm' : 'factory', p.id, cost); const x = purchases[p.id]; x.longestGap = Math.max(x.longestGap, game.elapsed - (x.last ?? 0)); x.first ??= game.elapsed; x.last = game.elapsed; x.count++; };
  let starvedSeconds = 0, creditedSeconds = 0, activeSeconds = 0;
  const interval = 86400 / strategy.sessions;
  // Optional repeating daily visit offsets (hours), including empty/missed days.
  const calendar = strategy.calendar;
  if (calendar !== undefined && (!Array.isArray(calendar) || !calendar.length || calendar.length > 31 ||
      calendar.some(day => !Array.isArray(day) || day.length > 24 || day.some((h,i) => !Number.isFinite(h) || h < 0 || h >= 24 || (i && h <= day[i-1]))) ||
      calendar[0][0] !== 0)) throw new RangeError("Invalid visit calendar");
  const visits = calendar ? Array.from({length:days},(_,day)=>calendar[day%calendar.length].map(h=>day*86400+h*3600)).flat() :
    Array.from({length:days*strategy.sessions},(_,i)=>i*interval);
  const horizon = days * 86400;
  const mark = (key, condition) => {
    if (condition && milestones[key] === undefined) {
      milestones[key] = game.elapsed;
      if (strategy.restaurants) milestoneSnapshots[key] = restaurantSnapshot();
    }
  };
  const observe = () => {
    mark("firstProducer", producers.some(p => p.owned));
    mark("maurice", core.isNuggetSectionUnlocked(producers));
    mark("firstNugget", state.totalNuggets >= 1);
    mark("firstFactory", upgrades.some(p => p.owned));
    mark("firstReactor", upgrades.find(p => p.id === "reactor").owned > 0);
    mark("millionNuggets", state.totalNuggets >= 1e6);
    if (strategy.restaurants) {
      mark("secretSauceReveal", core.canRevealSauce(state, producers));
      mark("secretSaucePurchase", state.secretSauce);
      mark("firstNuggetStand", state.nuggetStands > 0);
      mark("firstChickenTruck", state.chickenTrucks > 0);
      mark("firstDriveThru", state.driveThrus > 0);
      mark("distributionReveal", core.canRevealDistribution(state));
    }
  };
  function buyEggs() {
    // Save for the initial unlock rather than spending every egg on small producers.
    if (!maurice.owned && core.isUnlocked(maurice, state)) {
      const cost = core.producerCost(maurice);
      if (core.buyProducer(state, producers, maurice.id)) record(maurice, cost);
      return;
    }
    while (true) {
      const budget = state.eggs * (1 - strategy.reserve);
      const candidates = producers.filter(p => core.isUnlocked(p, state) && core.producerCost(p) <= budget);
      candidates.sort((a,b) => decision === "highestOutput" ? b.eps-a.eps : core.producerCost(a)/a.eps - core.producerCost(b)/b.eps);
      if (!candidates.length) break;
      const choice = candidates[0], cost = core.producerCost(choice);
      if (!core.buyProducer(state, producers, choice.id)) break;
      record(choice, cost);
      if (decision === "limited") break;
    }
  }
  function buyFactories() {
    while (true) {
      const candidates = upgrades.filter(p => core.nuggetUpgradeCost(p) <= state.nuggets);
      candidates.sort((a,b) => decision === 'highestOutput' ? b.nps-a.nps : core.nuggetUpgradeCost(a)/a.nps - core.nuggetUpgradeCost(b)/b.nps);
      const choice = candidates.find(p => {
        if (!strategy.reserve) return true;
        const nextState = {...state, totalNuggetUpgradesPurchased: state.totalNuggetUpgradesPurchased + 1};
        return (core.totalNps(upgrades) + p.nps) * fuelCost(nextState, variant)
          <= core.totalEps(producers) * (1 - strategy.reserve);
      });
      if (!choice) break;
      const cost = core.nuggetUpgradeCost(choice);
      if (!core.buyNuggetUpgrade(state, upgrades, choice.id)) break;
      record(choice, cost);
      if (decision === 'limited') break;
    }
  }
  if (savedRaw !== null) observe();
  for (let session = 0; session < visits.length; session++) {
    const nextVisit = visits[session+1] ?? horizon;
    const elapsedInterval = nextVisit - game.elapsed;
    const sessionStart = game.elapsed, purchaseStart = purchaseEvents.length;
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
      if (!strategy.restaurants || !core.canRevealSauce(state, producers)) buyFactories();
      else {
        if (!state.secretSauce && core.buySecretSauce(state, producers)) logPurchase('factory', 'secretSauce', core.SECRET_SAUCE.cost);
        if (state.secretSauce && !state.nuggetStands) {
          const cost = core.nuggetStandCost(state);
          if (core.buyNuggetStand(state)) recordRestaurant("stand", cost);
        }
        if (state.secretSauce && strategy.fullRestaurants) {
          // Continue investing in supply, then prioritize sales capacity within sustainable output.
          buyFactories();
          const supply = Math.min(core.totalNps(upgrades), core.totalEps(producers) / fuelCost(state, variant));
          {
            while (core.restaurantCapacity(state) + core.NUGGET_STAND.nuggetsPerSecond <= supply &&
                   state.nuggetStands < (strategy.standLimit ?? Infinity)) {
              const cost = core.nuggetStandCost(state);
              if (!core.buyNuggetStand(state)) break;
              recordRestaurant("stand", cost);
              if (decision === "limited") break;
            }
            while (true) {
              const choices = core.RESTAURANT_BUILDINGS.filter(item =>
                core.restaurantBuildingCost(state, item) <= state.dollars &&
                core.restaurantCapacity(state) + item.nuggetsPerSecond <= supply);
              choices.sort((a,b) => decision === 'highestOutput' ? b.nuggetsPerSecond*b.dollarsPerNugget-a.nuggetsPerSecond*a.dollarsPerNugget : core.restaurantBuildingCost(state,a)/(a.nuggetsPerSecond*a.dollarsPerNugget) - core.restaurantBuildingCost(state,b)/(b.nuggetsPerSecond*b.dollarsPerNugget));
              if (!choices.length) break;
              const choice = choices[0], cost = core.restaurantBuildingCost(state,choice);
              if (!core.buyRestaurantBuilding(state,choice.id)) break;
              recordRestaurant(choice.id, cost);
              if (decision === 'limited') break;
            }
          }
        }
      }
    }
    observe();
    const seconds = Math.min(elapsedInterval, capHours * 3600);
    const eps = core.totalEps(producers);
    const capacity = core.totalNps(upgrades);
    const demand = capacity * fuelCost(state, variant);
    if (capacity > 0) {
      activeSeconds += seconds;
      if (demand > eps) starvedSeconds += Math.max(0, seconds - state.eggs / (demand - eps));
    }
    const nuggetsBefore = state.nuggets;
    core.applyPassiveGain(state, producers, seconds);
    if (core.isNuggetSectionUnlocked(producers)) {
      core.applyNuggetPassiveGain(state, producers, upgrades, seconds, fuelCost(state, variant));
    }
    if (strategy.restaurants && state.secretSauce) {
      restaurantCreditedSeconds += seconds;
      const salesCapacity = core.restaurantCapacity(state);
      const produced = (state.nuggets - nuggetsBefore) / seconds;
      if (salesCapacity > 0) {
        restaurantOperatingSeconds += seconds;
        if (salesCapacity > produced) restaurantStarvedSeconds += Math.max(0, seconds - nuggetsBefore / (salesCapacity - produced));
      }
      core.applyRestaurantGain(state, seconds);
    }
    if (strategy.restaurants) sessionEvents.push({ elapsedSeconds: sessionStart, creditedSeconds: seconds, purchaseCount: purchaseEvents.length - purchaseStart });
    creditedSeconds += seconds;
    game.elapsed = nextVisit;
    observe();
    if (calendar || (session + 1) % strategy.sessions === 0) {
      const day = game.elapsed / 86400;
      if (strategy.restaurants) restaurantCheckpoints.push({ day, ...restaurantSnapshot() });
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
  // Distinct purchase sessions, including initial and trailing droughts; never count
  // purchases after the selected phase boundary or equate purchases with engagement.
  function windowMetrics(start, end, phase) {
    if (start === undefined || end === undefined) return null;
    const events = purchaseEvents.filter(e => e.elapsedSeconds >= start && e.elapsedSeconds < end && (!phase || e.phase === phase));
    const times = [...new Set(events.map(e => e.elapsedSeconds))];
    const meaningfulEvents = events.filter(e=>e.meaningful);
    const meaningfulTimes = [...new Set(meaningfulEvents.map(e=>e.elapsedSeconds))];
    const meaningfulBounds = [start,...meaningfulTimes,end];
    const boundaries = [start, ...times, end];
    const gaps = boundaries.slice(1).map((t,i) => t-boundaries[i]);
    const sessions = sessionEvents.filter(e => e.elapsedSeconds >= start && e.elapsedSeconds < end);
    return { elapsedSeconds: end-start, creditedSeconds: sessions.reduce((n,e)=>n+e.creditedSeconds,0),
      sessions: sessions.length, purchaseSessions: times.length, purchaseCount: events.length,
      distinctPurchaseTypes: new Set(events.map(e=>e.id)).size,
      meaningfulPurchaseCount: meaningfulEvents.length, meaningfulPurchaseSessions: meaningfulTimes.length,
      longestMeaningfulDroughtSeconds: Math.max(0,...meaningfulBounds.slice(1).map((t,i)=>t-meaningfulBounds[i])),
      longestDroughtSeconds: Math.max(0,...gaps), trailingDroughtSeconds: end-(times.at(-1)??start),
      noPurchaseSessions: sessions.length-times.length, reachedEnd: true };
  }
  const end = milestones.distributionReveal ?? game.elapsed;
  const phaseWindows = strategy.restaurants ? {
    farm: windowMetrics(0, milestones.maurice ?? end, 'farm'),
    factory: windowMetrics(milestones.maurice, milestones.secretSaucePurchase ?? end, 'factory'),
    factoryAllPurchases: windowMetrics(milestones.maurice, milestones.secretSaucePurchase ?? end),
    restaurant: windowMetrics(milestones.secretSaucePurchase, end, 'restaurant'),
    restaurantAllPurchases: windowMetrics(milestones.secretSaucePurchase, end),
    preTruck: windowMetrics(milestones.secretSaucePurchase, milestones.firstChickenTruck ?? end, 'restaurant'),
    truckToDrive: windowMetrics(milestones.firstChickenTruck, milestones.firstDriveThru ?? end, 'restaurant'),
    driveToTeaser: windowMetrics(milestones.firstDriveThru, end, 'restaurant'),
  } : null;
  if (phaseWindows) {
    for (const [key, milestone] of Object.entries({farm:'maurice',factory:'secretSaucePurchase',factoryAllPurchases:'secretSaucePurchase',restaurant:'distributionReveal',restaurantAllPurchases:'distributionReveal',preTruck:'firstChickenTruck',truckToDrive:'firstDriveThru',driveToTeaser:'distributionReveal'})) {
      if (phaseWindows[key]) phaseWindows[key].reachedEnd = milestones[milestone] !== undefined;
    }
  }
  return { milestones, checkpoints, creditedSeconds, starvedSeconds, activeSeconds, affordability,
    totalClicks: state.totalClicks, totalFlameClicks: state.totalFlameClicks,
    initialSave: savedRaw !== null,
    ...(strategy.restaurants ? { restaurant: { milestoneSnapshots, purchaseEvents, sessionEvents, phaseWindows, purchases: restaurantPurchases, daily: restaurantCheckpoints, creditedSeconds: restaurantCreditedSeconds, operatingSeconds: restaurantOperatingSeconds, starvedSeconds: restaurantStarvedSeconds, longestPurchaseGapSeconds: maxRestaurantPurchaseGap, secondsSinceLastPurchase: lastRestaurantPurchase === null ? null : game.elapsed - lastRestaurantPurchase } } : {}) };
}

function compare(days = 14) {
  return Object.entries(variants).flatMap(([variant, config]) =>
    Object.entries(strategies).map(([strategy, policy]) => ({
      variant, strategy, ...simulate(policy, config, days),
    })));
}

// Hold daily click budget and reserve fixed while varying schedule and purchase policy.
function irregularSensitivity(days = 30) {
  // Equal clicks per visit; missed visits also mean fewer clicks and decisions.
  const calendars = {
    regularTwice: [[0,12]],
    unevenTwice: [[0,8]],
    weekdaysOnly: [[0,8],[0,8],[0,8],[0,8],[0,8],[],[]],
    missedMidweek: [[0,8],[0,8],[],[0,8],[0,8],[0,8],[0,8]],
  };
  return Object.entries(calendars).flatMap(([schedule,calendar]) => [8,12,16,24].map(offlineCapHours => {
    const policy = {sessions:2,clicks:120,reserve:.25,calendar,offlineCapHours,restaurants:true,fullRestaurants:true};
    return {schedule,offlineCapHours,policy,...simulate(policy,{},days)};
  }));
}

function offlineSensitivity(days = 30) {
  return [8,12,16,24].flatMap(offlineCapHours => [2,4,24].map(sessions => {
    const policy = {sessions,clicks:240/sessions,reserve:.25,offlineCapHours,restaurants:true,fullRestaurants:true};
    return {offlineCapHours,sessions,policy,...simulate(policy,{},days)};
  }));
}

function restaurantSensitivity(days = 30) {
  const schedules = [
    { name: "twiceDaily", sessions: 2, clicks: 120, capOffline: true },
    { name: "fourDaily", sessions: 4, clicks: 60, capOffline: true },
    { name: "hourly", sessions: 24, clicks: 10, capOffline: true },
    { name: "twiceDailyContinuous", sessions: 2, clicks: 120, capOffline: false },
  ];
  return schedules.flatMap(({name, ...schedule}) =>
    ["payback", "highestOutput", "limited"].map(decision => {
      const policy = {...schedule, reserve: .25, decision, restaurants: true, fullRestaurants: true};
      return {schedule: name, decision, policy, ...simulate(policy, {}, days)};
    }));
}

if (require.main === module) {
  const saveIndex = process.argv.indexOf("--save");
  if (saveIndex !== -1) {
    if (!process.argv[saveIndex+1]) throw new Error("Provide a JSON save path");
    const raw = require("node:fs").readFileSync(process.argv[saveIndex+1],"utf8");
    console.log(JSON.stringify(simulate({...strategies.active,restaurants:true,fullRestaurants:true},{},30,raw),null,2));
  } else if (process.argv.includes("--irregular-sensitivity")) {
    const rows = irregularSensitivity();
    if (process.argv.includes("--json")) console.log(JSON.stringify(rows,null,2));
    else console.table(rows.map(r=>({schedule:r.schedule,capHours:r.offlineCapHours,teaserHours:r.milestones.distributionReveal===undefined?null:r.milestones.distributionReveal/3600,creditedHours:r.creditedSeconds/3600,visits:r.restaurant.sessionEvents.length})));
  } else if (process.argv.includes("--offline-sensitivity")) {
    const rows = offlineSensitivity();
    if (process.argv.includes("--json")) console.log(JSON.stringify(rows,null,2));
    else console.table(rows.map(r=>({capHours:r.offlineCapHours,sessions:r.sessions,sauceHours:r.milestones.secretSaucePurchase===undefined?null:r.milestones.secretSaucePurchase/3600,teaserHours:r.milestones.distributionReveal===undefined?null:r.milestones.distributionReveal/3600,creditedHours:r.creditedSeconds/3600})));
  } else if (process.argv.includes("--restaurant-sensitivity")) {
    const results = restaurantSensitivity();
    if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
    else console.table(results.map(({schedule,decision,milestones,restaurant})=> {
      const w=restaurant.phaseWindows.restaurant, all=restaurant.phaseWindows.restaurantAllPurchases;
      return {schedule,decision,sauceHours:milestones.secretSaucePurchase===undefined?null:milestones.secretSaucePurchase/3600,teaserHours:milestones.distributionReveal===undefined?null:milestones.distributionReveal/3600,restaurantPurchaseSessions:w?.purchaseSessions??null,restaurantSessions:w?.sessions??null,longestRestaurantDroughtHours:w?w.longestDroughtSeconds/3600:null,longestAnyPurchaseDroughtHours:all?all.longestDroughtSeconds/3600:null};
    }));
  } else {
  const results = process.argv.includes("--restaurants")
    ? Object.entries(strategies).map(([strategy, policy]) => ({ variant: "live", strategy, ...simulate({ ...policy, restaurants: true, fullRestaurants: true }) }))
    : compare();
  if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
  else console.table(results.map(({variant,strategy,milestones,checkpoints}) => {
    const last = checkpoints.at(-1);
    return {variant,strategy, unlockHours: milestones.maurice === undefined ? null : milestones.maurice/3600,
      sauceRevealHours: milestones.secretSauceReveal === undefined ? null : milestones.secretSauceReveal/3600,
      saucePurchaseHours: milestones.secretSaucePurchase === undefined ? null : milestones.secretSaucePurchase/3600,
      firstStandHours: milestones.firstNuggetStand === undefined ? null : milestones.firstNuggetStand/3600,
      firstTruckHours: milestones.firstChickenTruck === undefined ? null : milestones.firstChickenTruck/3600,
      firstDriveHours: milestones.firstDriveThru === undefined ? null : milestones.firstDriveThru/3600,
      distributionRevealHours: milestones.distributionReveal === undefined ? null : milestones.distributionReveal/3600,
      firstFactoryHours: milestones.firstFactory === undefined ? null : milestones.firstFactory/3600,
      eps: Math.round(last.eps), capacity: Math.round(last.capacity),
      sustainable: Math.round(last.sustainableNps), lifetimeNuggets: Math.round(last.lifetimeNuggets),
      starvedPct: last.starvedFraction === null ? null : Math.round(last.starvedFraction*100)};
  }));
  }
}
module.exports = { strategies, variants, simulate, compare, restaurantSensitivity, offlineSensitivity, irregularSensitivity };
