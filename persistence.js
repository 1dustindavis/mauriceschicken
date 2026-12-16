(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./game-core.js"));
  } else {
    root.ChickenPersistence = factory(root.ChickenClickerCore);
  }
})(globalThis, function (core) {
  const SAVE_KEY = "chicken_clicker_save_v1";
  const fleetFields = core.FLEET.map(item => item.field);
  const fields = ["eggs", "lifetimeEggs", "eggsPerClick", "totalClicks",
    "nuggets", "totalNuggets", "totalFlameClicks", "totalNuggetUpgradesPurchased", "dollars", "lifetimeDollars", "nuggetsSold", "nuggetStands", "chickenTrucks", "driveThrus",
    ...fleetFields, "waitingCrates", "delivered", "freightEarnings"];
  const counts = new Set(["eggsPerClick", "totalClicks", "totalFlameClicks", "totalNuggetUpgradesPurchased", "nuggetStands", "chickenTrucks", "driveThrus", ...fleetFields]);

  function number(value, integer = false) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
        (integer && !Number.isSafeInteger(value))) throw new Error("Invalid saved number");
    return value;
  }

  function object(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid save object");
    return value;
  }

  function restoreItems(saved, defaults, paused = false) {
    if (saved === undefined) return;
    if (!Array.isArray(saved)) throw new Error("Invalid saved upgrades");
    const seen = new Set();
    for (const entry of saved) {
      object(entry);
      if (typeof entry.id !== "string" || seen.has(entry.id)) throw new Error("Invalid upgrade ID");
      seen.add(entry.id);
      const owned = number(entry.owned, true);
      if (paused && entry.paused !== undefined && typeof entry.paused !== "boolean") throw new Error("Invalid pause flag");
      const item = defaults.find(item => item.id === entry.id);
      if (!item) continue;
      item.owned = owned;
      if (paused) item.paused = entry.paused ?? false;
    }
  }

  function decode(raw, now) {
    const data = object(JSON.parse(raw));
    const state = core.createInitialState();
    const producers = core.createDefaultProducers();
    const upgrades = core.createDefaultNuggetUpgrades();
    for (const field of fields) {
      if (data[field] !== undefined) state[field] = number(data[field], counts.has(field));
    }
    if (data.lifetimeEggs === undefined) state.lifetimeEggs = state.eggs;
    if (data.totalNuggets === undefined) state.totalNuggets = state.nuggets;
    if (data.factoryPaused !== undefined) {
      if (typeof data.factoryPaused !== "boolean") throw new Error("Invalid factory pause flag");
      state.factoryPaused = data.factoryPaused;
    }
    for (const field of ["secretSauce", "restaurantsPaused", "standPaused", "truckPaused", "drivePaused", "freightPaused"]) {
      if (data[field] !== undefined) {
        if (typeof data[field] !== "boolean") throw new Error("Invalid restaurant flag");
        state[field] = data[field];
      }
    }
    if (!state.secretSauce && (state.nuggetStands || state.chickenTrucks || state.driveThrus || state.dollars || state.lifetimeDollars || state.nuggetsSold)) throw new Error("Invalid locked restaurant state");
    if (state.vans ? !core.canRevealDistribution(state) :
        state.waitingCrates || state.delivered || state.freightEarnings || state.freightPaused)
      throw new Error("Invalid distribution state");
    for (const item of core.FLEET) {
      if (state[item.field] && !core.fleetUnlocked(state, item)) throw new Error("Invalid fleet");
    }
    if (state.eggsPerClick === 0) throw new Error("Invalid click yield");
    restoreItems(data.producers, producers);
    restoreItems(data.nuggetUpgrades, upgrades, true);
    let offline;
    if (data.lastSaved !== undefined) {
      const saved = number(data.lastSaved, true);
      if (saved > 8640000000000000) throw new Error("Invalid timestamp");
      const away = Math.max(0, now - saved) / 1000;
      const elapsed = Math.min(away, 8 * 60 * 60);
      const eggs = core.applyPassiveGain(state, producers, elapsed);
      const nuggets = core.applyNuggetPassiveGain(state, producers, upgrades, elapsed);
      const before = state.delivered;
      const dollars = core.applyRestaurantGain(state, elapsed);
      offline = { away, capped: away > elapsed, eggs, nuggets, dollars, delivered: state.delivered - before };
    }
    for (const field of fields) number(state[field], counts.has(field));
    return { state, producers, upgrades, offline };
  }

  function createPersistence({ getStorage, state, producers, upgrades, now = Date.now, warn = () => {} }) {
    let blocked = true;
    function load(onOffline) {
      let offline;
      try {
        const raw = getStorage().getItem(SAVE_KEY);
        if (raw !== null) {
          const restored = decode(raw, now());
          offline = restored.offline;
          Object.assign(state, restored.state);
          producers.forEach((item, i) => Object.assign(item, restored.producers[i]));
          upgrades.forEach((item, i) => Object.assign(item, restored.upgrades[i]));
        }
        blocked = false;
        warn(false);
      } catch {
        blocked = true;
        warn(true, true);
        return false;
      }
      if (offline) onOffline?.(offline);
      return true;
    }
    function save() {
      if (blocked) return false;
      try {
        const payload = Object.fromEntries(fields.map(field => [field, state[field]]));
        payload.factoryPaused = state.factoryPaused;
        payload.secretSauce = state.secretSauce;
        payload.restaurantsPaused = state.restaurantsPaused;
        for (const flag of ["standPaused", "truckPaused", "drivePaused", "freightPaused"]) payload[flag] = state[flag];
        payload.lastSaved = now();
        payload.producers = producers.map(({ id, owned }) => ({ id, owned }));
        payload.nuggetUpgrades = upgrades.map(({ id, owned, paused }) => ({ id, owned, paused }));
        getStorage().setItem(SAVE_KEY, JSON.stringify(payload));
        warn(false);
        return true;
      } catch {
        warn(true);
        return false;
      }
    }
    function reset(confirmReset) {
      if (!confirmReset()) return false;
      try {
        getStorage().removeItem(SAVE_KEY);
      } catch {
        warn(true, blocked);
        return false;
      }
      Object.assign(state, core.createInitialState());
      producers.forEach(item => { item.owned = 0; });
      upgrades.forEach(item => { item.owned = 0; item.paused = false; });
      blocked = false;
      save();
      return true;
    }
    return { load, save, reset };
  }

  return { createPersistence, SAVE_KEY };
});
