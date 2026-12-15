(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ChickenClickerCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULT_PRODUCERS = [
    { id: "nest", name: "Nest", baseCost: 15, eps: 0.1, owned: 0, blurb: "A cozy nest lays eggs slowly." },
    { id: "hen", name: "Hen", baseCost: 100, eps: 1, owned: 0, blurb: "A hardworking hen lays eggs all day." },
    { id: "coop", name: "Coop", baseCost: 1100, eps: 8, owned: 0, blurb: "A full coop of hens speeds production." },
    { id: "farm", name: "Chicken Farm", baseCost: 12000, eps: 47, owned: 0, blurb: "Poultry power." },
    { id: "hatchery", name: "Hatchery", baseCost: 130000, eps: 260, owned: 0, blurb: "Hatch chicks, grow output fast." },
    {
      id: "maurice",
      name: "Maurice",
      baseCost: 5000000,
      costMultiplier: 1.25,
      eps: 12000,
      owned: 0,
      blurb: "A farmer with a suspiciously polished supply chain. What's he going to do with all these chickens?",
      secret: true,
      unlockAtLifetimeEggs: 2500000,
    },
  ];

  const DEFAULT_NUGGET_UPGRADES = [
    {
      id: "fryer",
      name: "Auto Fryer",
      baseCost: 75,
      nps: 0.3,
      owned: 0,
      paused: false,
      blurb: "Entry-level fryer drums out small batches.",
    },
    {
      id: "belt",
      name: "Conveyor Belt",
      baseCost: 500,
      nps: 1.7,
      owned: 0,
      paused: false,
      blurb: "Moves trays continuously through the oil.",
    },
    {
      id: "vat",
      name: "Industrial Vat",
      baseCost: 4000,
      nps: 9,
      owned: 0,
      paused: false,
      blurb: "Massive vats for serious nugget throughput.",
    },
    {
      id: "line",
      name: "Mega Line",
      baseCost: 25000,
      nps: 38,
      owned: 0,
      paused: false,
      blurb: "Full production line built for scale.",
    },
    {
      id: "reactor",
      name: "Golden Reactor",
      baseCost: 180000,
      nps: 170,
      owned: 0,
      paused: false,
      blurb: "Turns egg surplus into premium nugget flow.",
    },
  ];

  function createDefaultProducers() {
    return DEFAULT_PRODUCERS.map((item) => ({ ...item }));
  }

  function createDefaultNuggetUpgrades() {
    return DEFAULT_NUGGET_UPGRADES.map((item) => ({ ...item }));
  }

  function createInitialState() {
    return {
      eggs: 0,
      lifetimeEggs: 0,
      eggsPerClick: 1,
      totalClicks: 0,
      nuggets: 0,
      totalNuggets: 0,
      totalFlameClicks: 0,
      totalNuggetUpgradesPurchased: 0,
      factoryPaused: false,
      secretSauce: false,
      dollars: 0,
      lifetimeDollars: 0,
      nuggetsSold: 0,
      nuggetStands: 0,
      chickenTrucks: 0,
      driveThrus: 0,
      restaurantsPaused: false,
      standPaused: false,
      truckPaused: false,
      drivePaused: false,
      vans: 0, semis: 0, trains: 0, ships: 0, planes: 0,
      freightPaused: false,
      waitingCrates: 0,
      delivered: 0,
      freightEarnings: 0,
      revealedSecrets: 0,
      lastTick: Date.now(),
    };
  }

  function producerCost(item) {
    const growth = item.costMultiplier || 1.15;
    return Math.floor(item.baseCost * Math.pow(growth, item.owned));
  }

  function totalEps(producers) {
    return producers.reduce((sum, item) => sum + item.eps * item.owned, 0);
  }

  function getProducerOwned(producers, id) {
    const producer = producers.find((item) => item.id === id);
    return producer ? producer.owned : 0;
  }

  function isNuggetSectionUnlocked(producers) {
    return getProducerOwned(producers, "maurice") > 0;
  }

  function isUnlocked(item, state) {
    if (!item.secret) return true;
    return state.lifetimeEggs >= item.unlockAtLifetimeEggs;
  }

  function countRevealedSecrets(producers, state) {
    return producers.filter((item) => item.secret && isUnlocked(item, state)).length;
  }

  function applyClick(state) {
    state.eggs += state.eggsPerClick;
    state.lifetimeEggs += state.eggsPerClick;
    state.totalClicks += 1;

    if (state.totalClicks >= 1000) state.eggsPerClick = 10;
    else if (state.totalClicks >= 250) state.eggsPerClick = 5;
    else if (state.totalClicks >= 50) state.eggsPerClick = 2;
  }

  function applyPassiveGain(state, producers, seconds) {
    const gain = totalEps(producers) * seconds;
    state.eggs += gain;
    state.lifetimeEggs += gain;
    return gain;
  }

  function nuggetUpgradeCost(item) {
    return Math.floor(item.baseCost * Math.pow(1.2, item.owned));
  }

  function totalNps(upgrades, factoryPaused = false) {
    if (factoryPaused) return 0;
    return upgrades.reduce((sum, item) => {
      if (item.paused) return sum;
      return sum + item.nps * item.owned;
    }, 0);
  }

  function flameEggCost(state) {
    return Math.floor(
      30 +
      state.totalFlameClicks * 1.2 +
      state.totalNuggetUpgradesPurchased * 2
    );
  }

  function flameNuggetYield(state) {
    const base = 1 + Math.floor(state.totalFlameClicks / 25) * 0.2;
    return base;
  }

  function clickFlame(state, producers) {
    const eggCost = flameEggCost(state);
    if (state.eggs < eggCost) return false;

    const gain = flameNuggetYield(state);
    state.eggs -= eggCost;
    state.nuggets += gain;
    state.totalNuggets += gain;
    state.totalFlameClicks += 1;
    return true;
  }

  function buyNuggetUpgrade(state, upgrades, id) {
    const item = upgrades.find((entry) => entry.id === id);
    if (!item) return false;

    const cost = nuggetUpgradeCost(item);
    if (state.nuggets < cost) return false;

    state.nuggets -= cost;
    item.owned += 1;
    state.totalNuggetUpgradesPurchased += 1;
    return true;
  }

  // Automated fuel pricing is independent of manual cooking and purchase history.
  function passiveEggCost() {
    return 30;
  }

  function fuelLimitedGain(eggs, cost, capacity, seconds) {
    return Math.max(0, Math.min(capacity * seconds, eggs / cost));
  }

  // Projected throughput over the specified interval, including stored eggs.
  function actualNps(state, producers, upgrades, seconds = 1) {
    if (!isNuggetSectionUnlocked(producers) || seconds <= 0) return 0;
    return fuelLimitedGain(state.eggs + totalEps(producers) * seconds,
      passiveEggCost(), totalNps(upgrades, state.factoryPaused), seconds) / seconds;
  }

  function applyNuggetPassiveGain(state, eggProducers, upgrades, seconds, eggCost = passiveEggCost()) {
    const gain = fuelLimitedGain(state.eggs, eggCost, totalNps(upgrades, state.factoryPaused), seconds);
    if (gain <= 0) return 0;

    state.eggs = Math.max(0, state.eggs - gain * eggCost);
    state.nuggets += gain;
    state.totalNuggets += gain;
    return gain;
  }

  const SECRET_SAUCE = { revealAt: 50000000, cost: 100000000 };
  const NUGGET_STAND = { baseCost: 10000, growth: 1.2, nuggetsPerSecond: 10, dollarsPerNugget: 1 };

  function canRevealSauce(state, producers) {
    return isNuggetSectionUnlocked(producers) && state.totalNuggets >= SECRET_SAUCE.revealAt;
  }

  function buySecretSauce(state, producers) {
    if (state.secretSauce || !canRevealSauce(state, producers) || state.nuggets < SECRET_SAUCE.cost) return false;
    state.nuggets -= SECRET_SAUCE.cost;
    state.secretSauce = true;
    return true;
  }

  function nuggetStandCost(state) {
    return Math.floor(NUGGET_STAND.baseCost * Math.pow(NUGGET_STAND.growth, state.nuggetStands));
  }

  function buyNuggetStand(state) {
    const cost = nuggetStandCost(state);
    if (!state.secretSauce || !Number.isFinite(cost) || state.nuggets < cost) return false;
    state.nuggets -= cost;
    state.nuggetStands += 1;
    return true;
  }

  const RESTAURANT_BUILDINGS = [
    { id: "truck", name: "Chicken Truck", field: "chickenTrucks", baseCost: 750000, growth: 1.25, nuggetsPerSecond: 50, dollarsPerNugget: 1.5 },
    { id: "drive", name: "Maurice-fil-A Drive-Thru", field: "driveThrus", baseCost: 15000000, growth: 1.25, nuggetsPerSecond: 300, dollarsPerNugget: 2 },
  ];
  const DISTRIBUTION_CENTER = { revealAt: 2e9, cost: 150e6 };
  const FLEET = [
    { field: "vans", name: "Delivery Van", icon: "🚚", capacity: 2, baseCost: 40e6, unlock: 0 },
    { field: "semis", name: "Refrigerated Semi", icon: "🚛", capacity: 8, baseCost: 180e6, unlock: 100000 },
    { field: "trains", name: "Freight Train", icon: "🚂", capacity: 40, baseCost: 1.2e9, unlock: 1.5e6 },
    { field: "ships", name: "Container Ship", icon: "🚢", capacity: 200, baseCost: 6e9, unlock: 12e6 },
    { field: "planes", name: "Air Cargo Fleet", icon: "✈️", capacity: 800, baseCost: 36e9, unlock: 100e6 }
  ];

  function openDistribution(state) {
    if (state.vans || !canRevealDistribution(state) || state.dollars < DISTRIBUTION_CENTER.cost) return false;
    state.dollars -= DISTRIBUTION_CENTER.cost;
    state.vans = 1;
    return true;
  }

  function fleetCost(state, item) {
    const paid = state[item.field] - (item.field === "vans" ? 1 : 0);
    return Math.floor(item.baseCost * Math.pow(1.35, paid));
  }

  function fleetUnlocked(state, item) {
    const index = FLEET.indexOf(item);
    return index >= 0 && state.delivered >= item.unlock &&
      (index === 0 ? state.vans > 0 : state[FLEET[index - 1].field] > 0);
  }

  function buyVehicle(state, item) {
    if (!fleetUnlocked(state, item)) return false;
    const cost = fleetCost(state, item);
    if (!Number.isFinite(cost) || state.dollars < cost) return false;
    state.dollars -= cost;
    state[item.field]++;
    return true;
  }

  // Restaurant sales generate delivery orders. Rail opens outside contracts
  // that use only spare capacity, so they never displace chicken deliveries.
  function freightRates(state, soldPerSecond, seconds = 1) {
    const capacity = FLEET.reduce((sum, item) => sum + state[item.field] * item.capacity, 0);
    const available = state.freightPaused ? 0 : capacity;
    const orders = soldPerSecond / 100;
    const chicken = Math.min(available, state.waitingCrates / seconds + orders);
    const outside = state.trains ? available - chicken : 0;
    return { capacity, orders, chicken, outside, revenue: chicken * 500 + outside * 150 };
  }

  function restaurantBuildingCost(state, item) {
    return Math.floor(item.baseCost * Math.pow(item.growth, state[item.field]));
  }

  function buyRestaurantBuilding(state, id) {
    const item = RESTAURANT_BUILDINGS.find(entry => entry.id === id);
    if (!state.secretSauce || !item) return false;
    const cost = restaurantBuildingCost(state, item);
    if (!Number.isFinite(cost) || state.dollars < cost) return false;
    state.dollars -= cost;
    state[item.field]++;
    return true;
  }

  function canRevealDistribution(state) {
    return state.secretSauce && state.driveThrus > 0 && state.lifetimeDollars >= DISTRIBUTION_CENTER.revealAt;
  }

  function restaurantRates(state, incomingNps = 0, seconds = 1) {
    if (!state.secretSauce || state.restaurantsPaused || !Number.isFinite(seconds) || seconds <= 0)
      return { capacity: 0, sold: 0, revenue: 0 };
    const tiers = [{ ...NUGGET_STAND, id: "stand", field: "nuggetStands" }, ...RESTAURANT_BUILDINGS];
    let available = Math.max(0, state.nuggets + incomingNps * seconds);
    let capacity = 0, sold = 0, revenue = 0;
    // Allocate scarce supply proportionally to enabled capacity, so all tiers operate fairly.
    const active = tiers.filter(item => !state[item.id + "Paused"]);
    capacity = active.reduce((sum, item) => sum + state[item.field] * item.nuggetsPerSecond, 0);
    const fraction = capacity ? Math.min(1, available / (capacity * seconds)) : 0;
    for (const item of active) {
      const quantity = state[item.field] * item.nuggetsPerSecond * seconds * fraction;
      sold += quantity;
      revenue += quantity * item.dollarsPerNugget;
    }
    return { capacity, sold: Math.min(available, capacity * seconds) / seconds, revenue: revenue / seconds };
  }

  function restaurantCapacity(state) {
    return restaurantRates(state).capacity;
  }

  function applyRestaurantGain(state, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    const rates = restaurantRates(state, 0, seconds);
    const sold = Math.min(state.nuggets, rates.capacity * seconds);
    let revenue = rates.revenue * seconds;
    if (state.vans) {
      const freight = freightRates(state, rates.sold, seconds);
      state.waitingCrates = Math.max(0, state.waitingCrates + (freight.orders - freight.chicken) * seconds);
      state.delivered += (freight.chicken + freight.outside) * seconds;
      state.freightEarnings += freight.revenue * seconds;
      revenue += freight.revenue * seconds;
    }
    state.nuggets = Math.max(0, state.nuggets - sold);
    state.nuggetsSold += sold;
    state.dollars += revenue;
    state.lifetimeDollars += revenue;
    return revenue;
  }

  function lifetimeStatistics(state, producers) {
    return {
      eggs: state.lifetimeEggs,
      chickenClicks: state.totalClicks,
      eggProducers: producers.reduce((sum, item) => sum + item.owned, 0),
      nuggets: state.totalNuggets,
      flameClicks: state.totalFlameClicks,
      nuggetUpgrades: state.totalNuggetUpgradesPurchased,
    };
  }

  function buyProducer(state, producers, id) {
    const item = producers.find((entry) => entry.id === id);
    if (!item) return false;
    if (!isUnlocked(item, state)) return false;

    const cost = producerCost(item);
    if (state.eggs < cost) return false;

    state.eggs -= cost;
    item.owned += 1;
    return true;
  }

  return {
    FLEET, openDistribution, fleetCost, fleetUnlocked, buyVehicle, freightRates,
    RESTAURANT_BUILDINGS, DISTRIBUTION_CENTER, restaurantBuildingCost, buyRestaurantBuilding, canRevealDistribution,
    SECRET_SAUCE, NUGGET_STAND, canRevealSauce, buySecretSauce, nuggetStandCost, buyNuggetStand, restaurantCapacity, restaurantRates, applyRestaurantGain,
    DEFAULT_PRODUCERS,
    DEFAULT_NUGGET_UPGRADES,
    createDefaultProducers,
    createDefaultNuggetUpgrades,
    createInitialState,
    producerCost,
    totalEps,
    getProducerOwned,
    isNuggetSectionUnlocked,
    isUnlocked,
    countRevealedSecrets,
    applyClick,
    applyPassiveGain,
    nuggetUpgradeCost,
    totalNps,
    lifetimeStatistics,
    actualNps,
    flameEggCost,
    passiveEggCost,
    flameNuggetYield,
    clickFlame,
    buyNuggetUpgrade,
    applyNuggetPassiveGain,
    buyProducer,
  };
});
