const {
  FLEET, openDistribution, fleetCost, fleetUnlocked, buyVehicle, freightRates,
  RESTAURANT_BUILDINGS, DISTRIBUTION_CENTER, restaurantBuildingCost, buyRestaurantBuilding, canRevealDistribution,
  SECRET_SAUCE, NUGGET_STAND, canRevealSauce, buySecretSauce, nuggetStandCost, buyNuggetStand, restaurantCapacity, restaurantRates, applyRestaurantGain,
  createDefaultProducers,
  createDefaultNuggetUpgrades,
  createInitialState,
  producerCost,
  totalEps,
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
  clickFlame: applyFlameClick,
  buyNuggetUpgrade,
  applyNuggetPassiveGain,
  buyProducer,
} = window.ChickenClickerCore;

const producers = createDefaultProducers();
const nuggetUpgrades = createDefaultNuggetUpgrades();
const state = createInitialState();
const persistence = window.ChickenPersistence.createPersistence({
  getStorage: () => window.localStorage,
  state, producers, upgrades: nuggetUpgrades,
  warn(show, blocked) {
    const warning = document.getElementById("save-warning");
    warning.hidden = !show;
    warning.textContent = blocked
      ? "Unable to load your saved game. Saving is disabled to protect your progress. Reload to retry, or reset to start over."
      : "Unable to save your game. Progress may not persist.";
  },
});

const eggsEl = document.getElementById("eggs");
const epsEl = document.getElementById("eps");
const eggSpendStatEl = document.getElementById("egg-spend-stat");
const eggSpendEl = document.getElementById("egg-spend");
const storeListEl = document.getElementById("store-list");
const chickenBtn = document.getElementById("chicken");
const resetBtn = document.getElementById("reset");
const nestVisualEl = document.getElementById("nest-visual");
const henVisualEl = document.getElementById("hen-visual");
const upgradeVisualsEl = document.getElementById("upgrade-visuals");
const eggParticlesEl = document.getElementById("egg-particles");

const nuggetSectionEl = document.getElementById("nugget-section");
const nuggetStatusEl = document.querySelector(".nugget-status");
const nuggetHeadEl = document.querySelector(".nugget-head");
const nuggetsEl = document.getElementById("nuggets");
const npsEl = document.getElementById("nps");
const flameCostEl = document.getElementById("flame-cost");
const flameBtn = document.getElementById("flame-btn");
const forgeVisualsEl = document.getElementById("forge-visuals");
const nuggetParticlesEl = document.getElementById("nugget-particles");
const nuggetStoreListEl = document.getElementById("nugget-store-list");
const eggStatusEl = document.querySelector(".status");
const lifetimePanel = document.getElementById("lifetime-stats");
const lifetimeFields = {
  eggs: document.getElementById("lifetime-eggs"),
  chickenClicks: document.getElementById("lifetime-chicken-clicks"),
  eggProducers: document.getElementById("lifetime-producers"),
  nuggets: document.getElementById("lifetime-nuggets"),
  flameClicks: document.getElementById("lifetime-flame-clicks"),
  nuggetUpgrades: document.getElementById("lifetime-upgrades"),
};
const factoryToggle = document.getElementById("factory-toggle");
const factoryState = document.getElementById("factory-state");

const depot = document.getElementById("open-depot");
const fleetToggle = document.getElementById("freight-toggle");
depot.textContent = "Buy for $" + formatNumber(DISTRIBUTION_CENTER.cost);
depot.addEventListener("click", () => {
  advanceProduction(Date.now());
  if (!openDistribution(state)) return;
  render();
  save();
  fleetToggle.focus({ preventScroll: true });
  document.getElementById("freight").scrollIntoView({ block: "start" });
});
fleetToggle.addEventListener("click", () => {
  if (!state.vans) return;
  advanceProduction(Date.now());
  state.freightPaused = !state.freightPaused;
  render();
  save();
});

const fleetRows = FLEET.map(item => {
  const row = document.createElement("li");
  row.className = "nugget-item";
  row.innerHTML = `<div><h4></h4><p>+${item.capacity} crates/sec${item.field === "trains" ? " · Opens outside freight contracts" : ""}</p></div>
    <button type="button" class="nugget-buy" id="buy-${item.field}"></button>`;
  const buy = row.querySelector("button");
  buy.addEventListener("click", () => {
    advanceProduction(Date.now());
    if (buyVehicle(state, item)) { render(); save(); }
  });
  document.getElementById("fleet-list").appendChild(row);
  return { item, row, buy, title: row.querySelector("h4"), vehicle: document.getElementById("port-" + item.field) };
});

function renderFreight(sold, set) {
  document.getElementById("distribution-card").hidden = !!state.vans || !canRevealDistribution(state);
  depot.disabled = state.dollars < DISTRIBUTION_CENTER.cost;
  document.getElementById("freight").hidden = !state.vans;
  document.querySelector("[data-phase='freight']").hidden = !state.vans;
  document.getElementById("mystery-order").hidden = state.planes < 2;
  if (!state.vans) return 0;

  const { capacity, orders, chicken, outside, revenue } = freightRates(state, sold);
  const moving = chicken + outside;
  set("freight-title", state.trains ? "Maurice's Transportation" : state.semis ? "Maurice's Trucking" : "Maurice's Distribution Center");
  set("freight-toggle", state.freightPaused ? "Resume fleet" : "Pause fleet");
  document.getElementById("port").classList.toggle("running", moving > 0);
  document.getElementById("contracts").hidden = !state.trains;
  set("bar-crates", formatNumber(state.delivered), state.delivered);
  set("bar-shipping", "+" + formatProducerRate(moving) + "/s");
  set("waiting", formatNumber(state.waitingCrates), state.waitingCrates);
  set("throughput", formatProducerRate(moving) + " / " + formatNumber(capacity));
  set("freight-rate", "$" + formatProducerRate(revenue));
  set("dock-state", state.freightPaused ? "Fleet paused. Orders stay at the dock." :
    orders > capacity ? "Orders are piling up. Expand your fleet!" :
    outside > 0 ? formatProducerRate(outside) + " crates/sec from outside contracts." :
    moving === 0 ? "Waiting for restaurant sales." : "Delivering chicken orders.");

  for (const { item, row, title, buy, vehicle } of fleetRows) {
    vehicle.toggleAttribute("hidden", !state[item.field]);
    row.hidden = !fleetUnlocked(state, item);
    if (row.hidden) continue;
    const cost = fleetCost(state, item);
    buy.disabled = state.dollars < cost || !Number.isFinite(cost);
    if (buy.dataset.cost === String(cost)) continue;
    buy.dataset.cost = cost;
    title.textContent = item.icon + " " + item.name + " (" + state[item.field] + ")";
    buy.textContent = "Buy for $" + formatNumber(cost);
    buy.setAttribute("aria-label", "Buy " + item.name + " for $" + formatRawNumber(cost, 0));
    buy.title = "$" + formatRawNumber(cost, 0);
  }
  const next = FLEET.find(item => !state[item.field]);
  const progress = document.getElementById("route-progress");
  progress.hidden = !next;
  if (next) {
    progress.max = next.unlock;
    progress.value = state.delivered;
    set("route-label", next.name + (fleetUnlocked(state, next) ? " available below!" :
      " · " + formatNumber(state.delivered) + " / " + formatNumber(next.unlock) + " crates delivered"));
  } else {
    set("route-label", "Worldwide service · " + formatNumber(state.delivered) + " crates delivered");
  }
  return revenue;
}

function renderRestaurants() {
  const sauce = document.getElementById("secret-sauce");
  const sauceButton = document.getElementById("buy-secret-sauce");
  sauce.hidden = state.secretSauce || !canRevealSauce(state, producers);
  sauceButton.disabled = sauce.hidden || state.nuggets < SECRET_SAUCE.cost;
  sauceButton.textContent = "Buy for " + formatNumber(SECRET_SAUCE.cost) + " 🍗";
  sauceButton.setAttribute("aria-label", `Buy Secret Sauce for ${formatRawNumber(SECRET_SAUCE.cost, 0)} nuggets`);
  sauceButton.title = `${formatRawNumber(SECRET_SAUCE.cost, 0)} nuggets`;
  document.getElementById("restaurant-section").classList.toggle("hidden", !state.secretSauce);
  if (!state.secretSauce) return;
  const {capacity, sold, revenue} = restaurantRates(state, actualNps(state, producers, nuggetUpgrades));
  document.getElementById("dollars").textContent = "$" + formatNumber(state.dollars);
  document.getElementById("dps").textContent = "$" + formatProducerRate(revenue);
  document.getElementById("restaurant-nps").textContent = formatProducerRate(sold);
  document.getElementById("restaurant-warning").hidden = sold >= capacity - 1e-9;
  document.getElementById("stand-title").textContent = "Nugget Stand (" + state.nuggetStands + ")";
  const buy = document.getElementById("buy-stand");
  const cost = nuggetStandCost(state);
  buy.textContent = "Buy for " + formatNumber(cost) + " 🍗";
  buy.disabled = state.nuggets < cost || !Number.isFinite(cost);
  buy.setAttribute("aria-label", `Buy Nugget Stand for ${formatRawNumber(cost, 0)} nuggets`);
  buy.title = `${formatRawNumber(cost, 0)} nuggets`;
  for (const item of RESTAURANT_BUILDINGS) {
    document.getElementById(item.id + "-title").textContent = item.name + " (" + state[item.field] + ")";
    const button = document.getElementById("buy-" + item.id);
    const price = restaurantBuildingCost(state, item);
    button.textContent = "Buy for $" + formatNumber(price);
    button.disabled = !Number.isFinite(price) || state.dollars < price;
    button.setAttribute("aria-label", "Buy " + item.name + " for $" + formatRawNumber(price, 0));
    button.title = "$" + formatRawNumber(price, 0);
  }

  const visuals = document.getElementById("restaurant-visuals");
  const signature = [state.nuggetStands, state.chickenTrucks, state.driveThrus, state.restaurantsPaused, state.standPaused, state.truckPaused, state.drivePaused].join(":");
  if (visuals.dataset.signature !== signature) {
    visuals.dataset.signature = signature;
    visuals.innerHTML = [
      ["Nugget Stands", "stand", state.nuggetStands],
      ["Chicken Trucks", "truck", state.chickenTrucks],
      ["Drive-Thrus", "drive", state.driveThrus]
    ].filter(entry => entry[2] > 0).map(([name, id, count]) =>
      '<div class="restaurant-building ' + id + (state[id + "Paused"] ? ' building-paused' : '') + '"><strong>' + name + ' · ' + formatNumber(count) + '</strong><div class="restaurant-lots" aria-hidden="true">' +
      Array.from({length: Math.min(count, 4)}, () => '<span class="roadside-' + id + '">' + (id === "drive" ? '🏪<b class="nugget-sign">🍗</b>' : id === "truck" ? '🚚' : '🛖') + '</span>').join("") + '</div></div>'
    ).join("");
    visuals.hidden = !visuals.innerHTML;
    visuals.classList.toggle("restaurants-paused", state.restaurantsPaused);
  }
  for (const item of [{id:"stand", name:"Nugget Stand", field:"nuggetStands"}, ...RESTAURANT_BUILDINGS]) {
    const button = document.getElementById("pause-" + item.id);
    const paused = state[item.id + "Paused"];
    button.hidden = state[item.field] === 0;
    button.disabled = state.restaurantsPaused;
    button.textContent = paused ? "▶" : "⏸";
    button.setAttribute("aria-label", (paused ? "Resume " : "Pause ") + item.name);
    button.title = state.restaurantsPaused ? "Resume restaurants to change individual settings" : (paused ? "Resume sales" : "Pause sales");
  }
  const scene = document.querySelector(".restaurant-scene");
  scene.classList.toggle("selling", sold > 0);
  scene.style.setProperty("--traffic-duration", (Math.max(2, 10 - 2 * Math.log10(1 + sold))) + "s");
  const hasBuildings = state.nuggetStands + state.chickenTrucks + state.driveThrus > 0;
  document.getElementById("restaurant-scene-state").textContent =
    state.restaurantsPaused || (hasBuildings && capacity === 0) ? "Restaurants paused." :
    !hasBuildings ? "A roadside opportunity awaits." :
    sold === 0 ? "Waiting for nuggets." :
    sold < capacity - 1e-9 ? "Limited service — low nugget supply." : "Open for business!";
  const toggle = document.getElementById("restaurant-toggle");
  toggle.textContent = state.restaurantsPaused ? "Resume restaurants" : "Pause restaurants";
  toggle.classList.toggle("factory-paused", state.restaurantsPaused);
}

function renderLifetimeStats() {
  if (!lifetimePanel.open) return;
  const delivered = document.getElementById("lifetime-delivered");
  const earnings = document.getElementById("lifetime-freight");
  delivered.parentElement.hidden = earnings.parentElement.hidden = !state.vans;
  delivered.textContent = formatNumber(state.delivered);
  earnings.textContent = "$" + formatNumber(state.freightEarnings);
  for (const item of lifetimePanel.querySelectorAll('.restaurant-lifetime')) item.hidden = !state.secretSauce;
  document.getElementById('lifetime-dollars').textContent = '$' + formatNumber(state.lifetimeDollars);
  document.getElementById('lifetime-sold').textContent = formatNumber(state.nuggetsSold);
  document.getElementById('lifetime-stands').textContent = formatNumber(state.nuggetStands + state.chickenTrucks + state.driveThrus);
  for (const [key, value] of Object.entries(lifetimeStatistics(state, producers))) {
    const text = formatNumber(value);
    if (lifetimeFields[key].textContent !== text) lifetimeFields[key].textContent = text;
    maybeSetRawTooltip(lifetimeFields[key], text, value);
  }
  for (const item of lifetimePanel.querySelectorAll(".nugget-lifetime")) {
    item.hidden = !isNuggetSectionUnlocked(producers);
  }
}

function renderFactoryControls() {
  factoryToggle.textContent = state.factoryPaused ? "Resume factory" : "Pause factory";
  factoryState.textContent = state.factoryPaused
    ? "Factory paused. Manual cooking and egg production remain available."
    : "Automatic production enabled. Individual machines can be paused.";
  factoryToggle.classList.toggle("factory-paused", state.factoryPaused);
}

function toggleFactory() {
  if (!isNuggetSectionUnlocked(producers)) return;
  // Settle elapsed production with the previous setting before switching.
  advanceProduction(Date.now());
  state.factoryPaused = !state.factoryPaused;
  render();
  save();
}
let nuggetBarRafPending = false;

function formatNumber(value, options = {}) {
  const { preserveFractionBelowTen = false } = options;
  const absValue = Math.abs(value);
  const units = ["", "K", "M", "B", "T", "Qa", "Qi"];
  let unitIndex = 0;

  if (absValue >= 100000) {
    unitIndex = 1;
    while (
      unitIndex < units.length - 1 &&
      absValue >= Math.pow(1000, unitIndex + 1)
    ) {
      unitIndex += 1;
    }
  }

  if (unitIndex === 0) {
    if (preserveFractionBelowTen && absValue < 10) {
      return value.toFixed(1);
    }
    return Math.floor(value).toLocaleString("en-US");
  }

  const scaled = value / Math.pow(1000, unitIndex);
  // Keep thousands compact; show more progress for millions and above.
  const decimals = unitIndex === 1 ? 0 : Math.abs(scaled) >= 100 ? 1 : 2;

  const factor = Math.pow(10, decimals);
  const rounded =
    scaled >= 0
      ? Math.floor(scaled * factor) / factor
      : Math.ceil(scaled * factor) / factor;

  const scaledText =
    Math.abs(rounded) >= 1000
      ? rounded.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : rounded.toFixed(decimals);
  return `${scaledText}${units[unitIndex]}`;
}

function formatProducerRate(value) {
  if (Number.isInteger(value)) {
    return formatNumber(value);
  }

  if (Math.abs(value) < 1000) {
    return value.toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  return formatNumber(value, { preserveFractionBelowTen: true });
}

const rawFormatters = [0, 1, 2].map(maximumFractionDigits =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits })
);

function formatRawNumber(value, maxFractionDigits = 1) {
  return rawFormatters[maxFractionDigits].format(value);
}

function maybeSetRawTooltip(element, formattedValue, rawValue, maxFractionDigits = 1) {
  if (/[A-Za-z]/.test(formattedValue)) {
    element.title = formatRawNumber(rawValue, maxFractionDigits);
  } else {
    element.removeAttribute("title");
  }
}

function pseudoRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function buildIconPile(count, icon, options = {}) {
  const {
    maxIcons = 24,
    width = 160,
    height = 44,
    seed = 1,
    sizeClass = "",
    spillX = 6,
    spillY = 4,
    zScale = 10,
    zCap = 9999,
  } = options;

  if (count <= 0) return "";
  const shown = Math.min(count, maxIcons);
  let html = `<span class="icon-pile ${sizeClass}" style="--pile-w:${width}px; --pile-h:${height}px;">`;

  for (let i = 0; i < shown; i += 1) {
    const xRand = pseudoRandom(seed * 97.13 + i * 12.9898);
    const yRand = pseudoRandom(seed * 57.31 + i * 78.233);
    const rRand = pseudoRandom(seed * 13.17 + i * 45.164);
    const sRand = pseudoRandom(seed * 71.83 + i * 19.191);

    const maxX = Math.max(4, width - 26);
    const maxY = Math.max(4, height - 26);
    const x = Math.round(-spillX + xRand * (maxX + spillX * 2));
    const y = Math.round(-spillY + (1 - Math.pow(yRand, 1.8)) * (maxY + spillY * 2));
    const rotation = Math.round((rRand - 0.5) * 28);
    const scale = (0.82 + sRand * 0.38).toFixed(2);
    const layer = Math.min(zCap, Math.round(y * zScale) + i);

    html += `<span class="pile-icon" style="--x:${x}px; --y:${y}px; --r:${rotation}deg; --s:${scale}; z-index:${layer};">${icon}</span>`;
  }

  html += "</span>";
  return html;
}

function renderStore() {
  const focused = storeListEl.contains(document.activeElement) ? document.activeElement.dataset.control : null;
  storeListEl.innerHTML = "";

  for (const item of producers) {
    const unlocked = isUnlocked(item, state);
    const cost = producerCost(item);
    const canBuy = unlocked && state.eggs >= cost;

    const li = document.createElement("li");
    li.className = "item";

    const left = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = unlocked ? `${item.name} (${item.owned})` : "??? (Secret Upgrade)";

    const desc = document.createElement("p");
    if (unlocked) {
      const rateText = formatProducerRate(item.eps);
      const blurbText =
        item.id === "maurice" && item.owned >= 2
          ? "Slow down Maurice!!"
          : item.blurb;
      desc.textContent = `${blurbText} +${rateText} eggs/s`;
      maybeSetRawTooltip(desc, rateText, item.eps, 2);
    } else {
      const revealText = formatNumber(item.unlockAtLifetimeEggs);
      desc.textContent = `Details hidden. Reveal at ${revealText} lifetime eggs.`;
      maybeSetRawTooltip(desc, revealText, item.unlockAtLifetimeEggs, 0);
    }

    left.appendChild(title);
    left.appendChild(desc);

    const buy = document.createElement("button");
    buy.className = "buy";
    buy.dataset.control = `${item.id}-buy`;
    buy.disabled = !canBuy;

    if (unlocked) {
      const buyText = formatNumber(cost);
      buy.textContent = `Buy for ${buyText} 🥚`;
      buy.setAttribute("aria-label", `Buy ${item.name} for ${cost.toLocaleString("en-US")} eggs`);
      maybeSetRawTooltip(buy, buyText, cost, 0);
    } else {
      buy.textContent = "Locked";
      buy.removeAttribute("title");
    }

    buy.addEventListener("click", () => {
      if (buyProducer(state, producers, item.id)) {
        render();
        save();
      }
    });

    li.appendChild(left);
    li.appendChild(buy);
    storeListEl.appendChild(li);
  }
  if (focused) {
    const target = Array.from(storeListEl.querySelectorAll("button")).find(button => button.dataset.control === focused && !button.disabled);
    if (target) target.focus({ preventScroll: true });
  }
}

function getStoreSignature() {
  return producers
    .map((item) => {
      const unlocked = isUnlocked(item, state);
      const canBuy = unlocked && state.eggs >= producerCost(item);
      return `${item.id}:${unlocked ? 1 : 0}:${canBuy ? 1 : 0}`;
    })
    .join("|");
}

function getNuggetStoreSignature() {
  const unlocked = isNuggetSectionUnlocked(producers);
  if (!unlocked) return "locked";

  const parts = [];
  for (const item of nuggetUpgrades) {
    const canBuy = state.nuggets >= nuggetUpgradeCost(item);
    parts.push(`${item.id}:${canBuy ? 1 : 0}`);
  }
  return parts.join("|");
}

function renderResourceBar() {
  const unlocked = isNuggetSectionUnlocked(producers);
  const produced = actualNps(state, producers, nuggetUpgrades);
  const {sold, revenue} = restaurantRates(state, produced);
  const eggNet = totalEps(producers) - produced * passiveEggCost();
  const nuggetNet = produced - sold;
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + formatProducerRate(Math.abs(n));
  const set = (id, value, raw) => {
    const el = document.getElementById(id);
    if (el.textContent !== value) el.textContent = value;
    if (raw !== undefined) el.title = formatRawNumber(raw, 2);
  };
  document.querySelector("[data-phase='nugget-section']").hidden = !unlocked;
  document.querySelector("[data-phase='restaurant-section']").hidden = !state.secretSauce;
  set("bar-eggs", formatNumber(state.eggs), state.eggs);
  set("bar-egg-rate", signed(eggNet) + "/s", eggNet);
  set("bar-nuggets", formatNumber(state.nuggets), state.nuggets);
  set("bar-nugget-rate", signed(nuggetNet) + "/s", nuggetNet);
  set("bar-money", "$" + formatNumber(state.dollars), state.dollars);
  const income = revenue + renderFreight(sold, set);
  set("bar-money-rate", "+$" + formatProducerRate(income) + "/s", income);
  document.getElementById("egg-net-stat").hidden = !(unlocked && totalNps(nuggetUpgrades, state.factoryPaused) > 0);
  set("egg-net", signed(eggNet), eggNet);
  document.getElementById("nugget-flow").hidden = !state.secretSauce;
  set("nugget-out", formatProducerRate(sold), sold);
  set("nugget-net", signed(nuggetNet), nuggetNet);
}

function renderStats() {
  renderRestaurants();
  renderResourceBar();
  renderLifetimeStats();
  const eggsText = formatNumber(state.eggs);
  eggsEl.textContent = eggsText;
  maybeSetRawTooltip(eggsEl, eggsText, state.eggs, 1);

  const epsValue = totalEps(producers);
  const epsText = formatNumber(epsValue, { preserveFractionBelowTen: true });
  epsEl.textContent = epsText;
  maybeSetRawTooltip(epsEl, epsText, epsValue, 2);

  const nuggetPerSecond = actualNps(state, producers, nuggetUpgrades);
  const showEggSpend = totalNps(nuggetUpgrades, state.factoryPaused) > 0 && isNuggetSectionUnlocked(producers);
  eggSpendStatEl.hidden = !showEggSpend;
  eggStatusEl.classList.toggle("has-spend", showEggSpend);

  if (showEggSpend) {
    const cost = passiveEggCost();
    const spendPerSecond = nuggetPerSecond * cost;
    const spendText = formatNumber(spendPerSecond, { preserveFractionBelowTen: true });
    eggSpendEl.textContent = spendText;
    maybeSetRawTooltip(eggSpendEl, spendText, spendPerSecond, 2);
  } else {
    eggSpendEl.removeAttribute("title");
  }
}

function renderNuggetStats() {
  const nuggetText = formatNumber(state.nuggets);
  nuggetsEl.textContent = nuggetText;
  maybeSetRawTooltip(nuggetsEl, nuggetText, state.nuggets, 1);

  const capacity = totalNps(nuggetUpgrades, state.factoryPaused);
  const npsValue = actualNps(state, producers, nuggetUpgrades);
  document.getElementById("fuel-warning").hidden = npsValue >= capacity - 1e-9;
  const npsText = formatNumber(npsValue, { preserveFractionBelowTen: true });
  npsEl.textContent = npsText;
  maybeSetRawTooltip(npsEl, npsText, npsValue, 2);

  const flameCostValue = flameEggCost(state);
  const flameCostText = `${formatNumber(flameCostValue)} eggs`;
  flameCostEl.textContent = flameCostText;
  maybeSetRawTooltip(flameCostEl, flameCostText, flameCostValue, 0);

  const canFlame = state.eggs >= flameCostValue;
  flameBtn.classList.toggle("disabled", !canFlame);
  flameBtn.disabled = !canFlame;
}

function renderNuggetStore() {
  const focused = nuggetStoreListEl.contains(document.activeElement) ? document.activeElement.dataset.control : null;
  nuggetStoreListEl.innerHTML = "";

  for (const item of nuggetUpgrades) {
    const cost = nuggetUpgradeCost(item);
    const canBuy = state.nuggets >= cost;

    const li = document.createElement("li");
    li.className = "nugget-item";

    const left = document.createElement("div");
    const title = document.createElement("h4");
    title.textContent = `${item.name} (${item.owned})`;

    const desc = document.createElement("p");
    const rateText = formatProducerRate(item.nps);
    desc.textContent = `${item.blurb} +${rateText} nuggets/s`;
    maybeSetRawTooltip(desc, rateText, item.nps, 2);

    left.appendChild(title);
    left.appendChild(desc);

    const buy = document.createElement("button");
    buy.className = "nugget-buy";
    buy.dataset.control = `${item.id}-buy`;
    buy.disabled = !canBuy;

    const buyText = formatNumber(cost);
    buy.textContent = `Buy for ${buyText} 🍗`;
    buy.setAttribute("aria-label", `Buy ${item.name} for ${cost.toLocaleString("en-US")} nuggets`);
    maybeSetRawTooltip(buy, buyText, cost, 0);

    buy.addEventListener("click", () => {
      if (buyNuggetUpgrade(state, nuggetUpgrades, item.id)) {
        renderStats();
        renderNuggetStats();
        renderNuggetStore();
        renderForgeVisuals();
        state.nuggetStoreSignature = getNuggetStoreSignature();
        save();
      }
    });

    const controls = document.createElement("div");
    controls.className = "nugget-controls";
    if (item.owned > 0) {
      const pause = document.createElement("button");
      pause.type = "button";
      pause.className = "nugget-pause";
      pause.dataset.control = `${item.id}-pause`;
      pause.setAttribute("aria-label", item.paused ? `Resume ${item.name}` : `Pause ${item.name}`);
      pause.disabled = state.factoryPaused;
      pause.title = state.factoryPaused ? "Resume factory to change individual settings" : item.paused ? "Resume production" : "Pause production";
      pause.textContent = item.paused ? "▶" : "⏸";
      pause.addEventListener("click", () => {
        item.paused = !item.paused;
        renderStats();
        renderNuggetStats();
        renderNuggetStore();
        renderForgeVisuals();
        state.nuggetStoreSignature = getNuggetStoreSignature();
        save();
      });
      controls.appendChild(pause);
    } else {
      const pauseSlot = document.createElement("span");
      pauseSlot.className = "nugget-pause-slot";
      pauseSlot.setAttribute("aria-hidden", "true");
      controls.appendChild(pauseSlot);
    }
    controls.appendChild(buy);

    li.appendChild(left);
    li.appendChild(controls);
    nuggetStoreListEl.appendChild(li);
  }
  if (focused) {
    const target = Array.from(nuggetStoreListEl.querySelectorAll("button")).find(button => button.dataset.control === focused && !button.disabled);
    if (target) target.focus({ preventScroll: true });
  }
}

function renderUpgradeVisuals() {
  const visualMap = [
    { id: "coop", label: "Coops", icon: "🏠", seed: 11 },
    { id: "farm", label: "Farms", icon: "🌾", seed: 17 },
    { id: "hatchery", label: "Hatcheries", icon: "🧪", seed: 23 },
    { id: "maurice", label: "Maurice", icon: "👨‍🌾", seed: 29 },
  ];

  let rows = "";
  for (const entry of visualMap) {
    const producer = producers.find((item) => item.id === entry.id);
    if (!producer || producer.owned <= 0) continue;

    rows += `
      <div class="upgrade-row">
        <span class="upgrade-label">${entry.label}</span>
        <span class="upgrade-icons">${buildIconPile(producer.owned, entry.icon, {
          maxIcons: 26,
          width: 132,
          height: 36,
          seed: entry.seed,
          sizeClass: "pile-upgrade",
          spillX: 4,
          spillY: 3,
        })}</span>
      </div>
    `;
  }

  upgradeVisualsEl.innerHTML = rows;
}

function renderNestVisual() {
  const nestProducer = producers.find((item) => item.id === "nest");
  const nestCount = nestProducer ? nestProducer.owned : 0;
  const nestScale = 1 + Math.min(nestCount, 20) * 0.045;
  nestVisualEl.style.setProperty("--nest-scale", nestScale.toFixed(3));

  nestVisualEl.setAttribute("aria-label", `Nest level ${nestCount}`);
  const eggCount = Math.max(1, Math.floor(nestCount * 0.9) + 1);
  const sparkle = nestCount >= 10 ? '<span class="nest-sparkle">✨</span>' : "";
  nestVisualEl.innerHTML = `
    <span class="nest-egg-slot">
      ${buildIconPile(eggCount, "🥚", {
        maxIcons: 90,
        width: 140,
        height: 62,
        seed: 41,
        sizeClass: "pile-nest-eggs",
        spillX: 9,
        spillY: 7,
      })}
      ${sparkle}
    </span>
  `;
}

function renderHenVisual() {
  const henProducer = producers.find((item) => item.id === "hen");
  const henCount = henProducer ? henProducer.owned : 0;
  henVisualEl.innerHTML = buildIconPile(henCount, "🐔", {
    maxIcons: 40,
    width: 420,
    height: 90,
    seed: 7,
    sizeClass: "pile-hens",
    spillX: 8,
    spillY: 6,
  });
}

function renderFarmVisuals() {
  renderNestVisual();
  renderHenVisual();
  renderUpgradeVisuals();
}

function renderForgeVisuals() {
  const visualMap = [
    { id: "fryer", label: "Fryers", icon: "🍳", seed: 51 },
    { id: "belt", label: "Belts", icon: "🧰", seed: 57 },
    { id: "vat", label: "Vats", icon: "🛢️", seed: 63 },
    { id: "line", label: "Lines", icon: "⚙️", seed: 69 },
    { id: "reactor", label: "Reactors", icon: "🟠", seed: 75 },
  ];

  let cards = "";
  for (const entry of visualMap) {
    const upgrade = nuggetUpgrades.find((item) => item.id === entry.id);
    if (!upgrade) continue;

    const moduleClass = upgrade.owned > 0 ? "forge-module active" : "forge-module idle";
    const paused = upgrade.owned > 0 && (upgrade.paused || state.factoryPaused);
    const pausedClass = paused ? "paused" : "";
    cards += `
      <article class="${moduleClass} ${pausedClass}">
        <header class="forge-module-head">
          <span class="forge-label">${entry.label}</span>
          <span class="forge-count">${upgrade.owned}${paused ? " · Paused" : ""}</span>
        </header>
        <div class="forge-lane">
          ${buildIconPile(Math.max(upgrade.owned, 1), entry.icon, {
            maxIcons: 24,
            width: 210,
            height: 46,
            seed: entry.seed,
            sizeClass: "pile-forge",
            spillX: upgrade.owned > 0 ? 2 : 0,
            spillY: 0,
            zScale: 1,
            zCap: 40,
          })}
        </div>
      </article>
    `;
  }

  if (!cards) {
    cards = `
      <article class="forge-module idle">
        <header class="forge-module-head">
          <span class="forge-label">Idle Line</span>
          <span class="forge-count">0</span>
        </header>
        <div class="forge-lane">
          ${buildIconPile(1, "⚙️", {
            maxIcons: 1,
            width: 210,
            height: 46,
            seed: 44,
            sizeClass: "pile-forge",
            spillX: 0,
            spillY: 0,
            zScale: 1,
            zCap: 40,
          })}
        </div>
      </article>
    `;
  }

  forgeVisualsEl.innerHTML = `
    <div class="forge-grid">
      ${cards}
    </div>
    <div class="forge-conveyor" aria-hidden="true">
      <span class="conveyor-belt"></span>
      <span class="conveyor-warning"></span>
    </div>
  `;
}

function renderNuggetSection() {
  const unlocked = isNuggetSectionUnlocked(producers);
  nuggetSectionEl.classList.toggle("hidden", !unlocked);
  state.nuggetUnlocked = unlocked;
  if (!unlocked) {
    nuggetStatusEl.classList.remove("is-floating-top", "is-floating-bottom");
    nuggetSectionEl.classList.remove("has-floating-nugget-top");
    return;
  }

  renderFactoryControls();
  renderNuggetStats();
  renderNuggetStore();
  renderForgeVisuals();
  queueNuggetBarPositionUpdate();
}

function render() {
  state.revealedSecrets = countRevealedSecrets(producers, state);
  state.storeSignature = getStoreSignature();
  state.nuggetStoreSignature = getNuggetStoreSignature();

  renderStats();
  renderStore();
  renderFarmVisuals();
  renderNuggetSection();
  queueNuggetBarPositionUpdate();
}

function updateResourceBarOffset() {
  const bar = document.getElementById("resource-bar");
  document.documentElement.style.setProperty("--resource-offset", Math.ceil(bar.getBoundingClientRect().height + 16) + "px");
}
function queueNuggetBarPositionUpdate() {
  if (nuggetBarRafPending) return;
  nuggetBarRafPending = true;
  requestAnimationFrame(() => {
    nuggetBarRafPending = false;
    updateResourceBarOffset();
  });
}

function spawnEggParticles(event) {
  const particleRect = eggParticlesEl.getBoundingClientRect();
  const chickenRect = chickenBtn.getBoundingClientRect();
  const hasPointer =
    event &&
    typeof event.clientX === "number" &&
    typeof event.clientY === "number";
  const originX = hasPointer ? event.clientX : chickenRect.left + chickenRect.width * 0.5;
  const originY = hasPointer ? event.clientY : chickenRect.top + chickenRect.height * 0.35;

  for (let i = 0; i < 3; i += 1) {
    const egg = document.createElement("span");
    egg.className = "egg-pop";
    egg.textContent = "🥚";

    const dx = Math.round((Math.random() * 120 + 40) * (Math.random() > 0.5 ? 1 : -1));
    const arcLift = Math.round(Math.random() * 90 + 80);
    const dy = Math.round(Math.random() * 45 + 20);
    const mx = Math.round(dx * 0.45);
    const my = -arcLift;
    const duration = Math.round(Math.random() * 350 + 1200);

    egg.style.left = `${originX - particleRect.left - 8}px`;
    egg.style.top = `${originY - particleRect.top - 8}px`;
    egg.style.setProperty("--mx", `${mx}px`);
    egg.style.setProperty("--my", `${my}px`);
    egg.style.setProperty("--dx", `${dx}px`);
    egg.style.setProperty("--dy", `${dy}px`);
    egg.style.animationDuration = `${duration}ms`;

    egg.addEventListener("animationend", () => egg.remove(), { once: true });
    eggParticlesEl.appendChild(egg);
  }
}

function spawnNuggetParticles(event) {
  const particleRect = nuggetParticlesEl.getBoundingClientRect();
  const flameRect = flameBtn.getBoundingClientRect();
  const hasPointer =
    event &&
    typeof event.clientX === "number" &&
    typeof event.clientY === "number";
  const originX = hasPointer ? event.clientX : flameRect.left + flameRect.width * 0.5;
  const originY = hasPointer ? event.clientY : flameRect.top + flameRect.height * 0.35;

  for (let i = 0; i < 3; i += 1) {
    const nugget = document.createElement("span");
    nugget.className = "nugget-pop";
    nugget.textContent = "🍗";

    const dx = Math.round((Math.random() * 90 + 30) * (Math.random() > 0.5 ? 1 : -1));
    const mx = Math.round(dx * 0.4);
    const my = -Math.round(Math.random() * 70 + 40);
    const dy = Math.round(Math.random() * 45 + 20);

    nugget.style.left = `${originX - particleRect.left - 8}px`;
    nugget.style.top = `${originY - particleRect.top - 8}px`;
    nugget.style.setProperty("--mx", `${mx}px`);
    nugget.style.setProperty("--my", `${my}px`);
    nugget.style.setProperty("--dx", `${dx}px`);
    nugget.style.setProperty("--dy", `${dy}px`);

    nugget.addEventListener("animationend", () => nugget.remove(), { once: true });
    nuggetParticlesEl.appendChild(nugget);
  }
}

function clickChicken(event) {
  applyClick(state);
  spawnEggParticles(event);
  chickenBtn.classList.add("clicked");
  setTimeout(() => chickenBtn.classList.remove("clicked"), 90);

  const revealedSecrets = countRevealedSecrets(producers, state);
  const storeSignature = getStoreSignature();
  const nuggetStoreSignature = getNuggetStoreSignature();

  if (revealedSecrets !== state.revealedSecrets || state.nuggetUnlocked !== isNuggetSectionUnlocked(producers)) {
    render();
    return;
  }

  renderStats();
  if (storeSignature !== state.storeSignature) {
    state.storeSignature = storeSignature;
    renderStore();
  }

  if (state.nuggetUnlocked) {
    renderNuggetStats();
    if (nuggetStoreSignature !== state.nuggetStoreSignature) {
      state.nuggetStoreSignature = nuggetStoreSignature;
      renderNuggetStore();
    }
    queueNuggetBarPositionUpdate();
  }
}

function clickFlame(event) {
  if (!isNuggetSectionUnlocked(producers)) return;
  if (!applyFlameClick(state, producers)) return;

  spawnNuggetParticles(event);
  renderStats();
  renderNuggetStats();

  const storeSignature = getStoreSignature();
  if (storeSignature !== state.storeSignature) {
    state.storeSignature = storeSignature;
    renderStore();
  }

  const nuggetStoreSignature = getNuggetStoreSignature();
  if (nuggetStoreSignature !== state.nuggetStoreSignature) {
    state.nuggetStoreSignature = nuggetStoreSignature;
    renderNuggetStore();
  }
  queueNuggetBarPositionUpdate();
}

let lastStatsRender = 0;
function advanceProduction(now) {
  // A backward clock adjustment must not undo production or stall the display.
  if (now < state.lastTick) lastStatsRender = now;
  const dt = Math.max(0, now - state.lastTick) / 1000;
  state.lastTick = now;

  const eggGain = totalEps(producers) > 0 ? applyPassiveGain(state, producers, dt) : 0;
  const nuggetGain = isNuggetSectionUnlocked(producers)
    ? applyNuggetPassiveGain(state, producers, nuggetUpgrades, dt)
    : 0;
  const restaurantGain = applyRestaurantGain(state, dt);
  return { eggGain, nuggetGain, restaurantGain };
}

function tick() {
  const now = Date.now();
  const { eggGain, nuggetGain, restaurantGain } = advanceProduction(now);

  if ((eggGain > 0 || nuggetGain > 0 || restaurantGain > 0) && now - lastStatsRender >= 100) {
    lastStatsRender = now;
    const revealedSecrets = countRevealedSecrets(producers, state);
    const storeSignature = getStoreSignature();
    const nuggetUnlocked = isNuggetSectionUnlocked(producers);
    const nuggetStoreSignature = getNuggetStoreSignature();

    if (revealedSecrets !== state.revealedSecrets || nuggetUnlocked !== state.nuggetUnlocked) {
      render();
    } else {
      renderStats();
      if (storeSignature !== state.storeSignature) {
        state.storeSignature = storeSignature;
        renderStore();
      }

      if (nuggetUnlocked) {
        renderNuggetStats();
        if (nuggetStoreSignature !== state.nuggetStoreSignature) {
          state.nuggetStoreSignature = nuggetStoreSignature;
          renderNuggetStore();
        }
        queueNuggetBarPositionUpdate();
      }
    }
  }

  requestAnimationFrame(tick);
}

function save() {
  persistence.save();
}

const welcomeBack = document.getElementById("welcome-back");
document.getElementById("dismiss-welcome").addEventListener("click", () => {
  welcomeBack.hidden = true;
});

function showWelcomeBack({ away, capped, eggs, nuggets, dollars, delivered }) {
  if (away < 60) return;
  const gains = [];
  const amount = value => value < 1 ? "<1" : formatNumber(value);
  if (eggs > 0) gains.push("🥚 " + amount(eggs) + " eggs laid");
  if (nuggets > 0) gains.push("🍗 " + amount(nuggets) + " nuggets cooked");
  if (dollars > 0) gains.push("💵 " + (dollars < 1 ? "<$1" : "$" + formatNumber(dollars)) + " earned");
  if (delivered > 0) gains.push("📦 " + amount(delivered) + " crates delivered");
  if (!gains.length) return;

  const hours = Math.floor(away / 3600);
  const minutes = Math.floor(away / 60) % 60;
  const duration = [hours && hours + "h", minutes && minutes + "m"].filter(Boolean).join(" ");
  document.getElementById("offline-time").textContent = duration + " away";
  document.getElementById("offline-gains").textContent = gains.join(" · ");
  document.getElementById("offline-limit").hidden = !capped;
  welcomeBack.hidden = false;
}

function load() {
  welcomeBack.hidden = true;
  persistence.load(showWelcomeBack);
}

function resetSave() {
  if (!persistence.reset(() => window.confirm("Reset all game progress? This cannot be undone."))) return;
  welcomeBack.hidden = true;
  eggParticlesEl.innerHTML = "";
  nuggetParticlesEl.innerHTML = "";
  render();
  queueNuggetBarPositionUpdate();
}

function handleBeforeUnload() {
  save();
}

function handlePrimaryButtonPointerDown(handler) {
  return (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    handler(event);
  };
}

function handlePrimaryButtonKeyDown(handler) {
  return (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handler(event);
  };
}

chickenBtn.addEventListener("pointerdown", handlePrimaryButtonPointerDown(clickChicken));
flameBtn.addEventListener("pointerdown", handlePrimaryButtonPointerDown(clickFlame));
chickenBtn.addEventListener("keydown", handlePrimaryButtonKeyDown(clickChicken));
flameBtn.addEventListener("keydown", handlePrimaryButtonKeyDown(clickFlame));
resetBtn.addEventListener("click", resetSave);
document.getElementById("buy-secret-sauce").addEventListener("click", () => {
  advanceProduction(Date.now());
  if (buySecretSauce(state, producers)) { render(); save(); }
});
document.getElementById("buy-stand").addEventListener("click", () => {
  advanceProduction(Date.now());
  if (buyNuggetStand(state)) { render(); save(); }
});
for (const item of RESTAURANT_BUILDINGS) {
  document.getElementById("buy-" + item.id).addEventListener("click", () => {
    advanceProduction(Date.now());
    if (buyRestaurantBuilding(state, item.id)) { render(); save(); }
  });
}
for (const id of ["stand", "truck", "drive"]) {
  document.getElementById("pause-" + id).addEventListener("click", () => {
    if (!state.secretSauce || state.restaurantsPaused) return;
    advanceProduction(Date.now());
    state[id + "Paused"] = !state[id + "Paused"];
    render();
    save();
  });
}
for (const button of document.querySelectorAll("#resource-bar [data-phase]")) {
  button.addEventListener("click", () => {
    const target = document.getElementById(button.dataset.phase);
    if (!button.hidden && target) {
      updateResourceBarOffset();
      target.scrollIntoView({block:"start", behavior:"instant"});
    }
  });
}
document.getElementById("restaurant-toggle").addEventListener("click", () => {
  if (!state.secretSauce) return;
  advanceProduction(Date.now());
  state.restaurantsPaused = !state.restaurantsPaused;
  render();
  save();
});
factoryToggle.addEventListener("click", toggleFactory);
lifetimePanel.addEventListener("toggle", renderLifetimeStats);
setInterval(save, 5000);
window.addEventListener("beforeunload", handleBeforeUnload);
window.addEventListener("scroll", queueNuggetBarPositionUpdate, { passive: true });
window.addEventListener("resize", queueNuggetBarPositionUpdate);

load();
render();
state.lastTick = Date.now();
tick();
