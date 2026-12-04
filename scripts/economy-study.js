const { strategies, variants, simulate } = require("./economy-progression.js");

const multipliers = [1.15, 1.2, 1.25, 1.3, 1.4, 1.5];
const fuelCosts = [30, 60, 90, 120, 150];
const habits = {
  light: { clicks: 25, flameClicks: 0 },
  normal: { clicks: 250, flameClicks: 0 },
  flameHeavy: { clicks: 250, flameClicks: 100 },
};

function summarize(result, labels) {
  const end = result.checkpoints.at(-1);
  return { ...labels, day: end.day, eps: end.eps, capacity: end.capacity,
    sustainableNps: end.sustainableNps, utilization: end.utilization,
    starvedFraction: end.starvedFraction, lifetimeNuggets: end.lifetimeNuggets,
    totalClicks: result.totalClicks, totalFlameClicks: result.totalFlameClicks,
    milestones: result.milestones, checkpoints: result.checkpoints,
    affordability: result.affordability };
}

function runStudy() {
  const horizons = Object.entries(variants).flatMap(([variant, config]) =>
    Object.entries(strategies).map(([strategy, policy]) =>
      summarize(simulate(policy, config, 365), { variant, strategy })));
  const sweep = multipliers.flatMap(mauriceGrowth => fuelCosts.map(passiveFuel =>
    summarize(simulate(strategies.aggressive, { mauriceGrowth, passiveFuel }, 90),
      { mauriceGrowth, passiveFuel })));
  const clicking = Object.entries(habits).flatMap(([habit, overrides]) =>
    Object.entries(variants).map(([variant, config]) =>
      summarize(simulate({ ...strategies.aggressive, ...overrides }, config, 30), { habit, variant })));
  return { horizons, sweep, clicking };
}

if (require.main === module) {
  const study = runStudy();
  if (process.argv.includes("--json")) console.log(JSON.stringify(study, null, 2));
  else {
    for (const [name, rows] of Object.entries(study)) {
      console.log(name);
      console.table(rows.map(({ milestones, checkpoints, affordability, ...row }) => ({
        ...row, eps: Math.round(row.eps), sustainableNps: Math.round(row.sustainableNps),
        lifetimeNuggets: Math.round(row.lifetimeNuggets),
        utilization: row.utilization === null ? null : Math.round(row.utilization * 100),
        starvedFraction: row.starvedFraction === null ? null : Math.round(row.starvedFraction * 100),
        nextMauriceHours: affordability.maurice.waitSeconds === null ? null : Math.round(affordability.maurice.waitSeconds / 3600),
      })));
    }
  }
}
module.exports = { multipliers, fuelCosts, habits, runStudy };
