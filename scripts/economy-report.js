// Compare production rules using the same current simulation harness in both worktrees.
// The baseline directory is a trusted checkout of the base commit; never execute user saves.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { offlineSensitivity, restaurantSensitivity } = require("./economy-progression.js");
const targets = {maurice:[4,12],firstFactory:[0,24],secretSaucePurchase:[48,72],firstChickenTruck:[72,96],firstDriveThru:[96,120],distributionReveal:[168,240]};
function summary(rows) {
  return rows.map(r=>{
    const w=r.restaurant.phaseWindows.restaurant, all=r.restaurant.phaseWindows.restaurantAllPurchases;
    return {id:r.schedule+"/"+r.decision, milestones:Object.fromEntries(Object.keys(targets).map(k=>[k,r.milestones[k]===undefined?null:r.milestones[k]/3600])),
      sauceWaitHours:r.milestones.secretSaucePurchase!==undefined&&r.milestones.secretSauceReveal!==undefined?(r.milestones.secretSaucePurchase-r.milestones.secretSauceReveal)/3600:null,
      meaningfulSessions:w?.meaningfulPurchaseSessions??null, restaurantSessions:w?.sessions??null, meaningfulDroughtHours:w?w.longestMeaningfulDroughtSeconds/3600:null, anyDroughtHours:all?all.longestDroughtSeconds/3600:null};
  });
}
function compareRows(base,head) {
  const byId=new Map(base.map(r=>[r.id,r]));
  return head.map(r=>{
    const b=byId.get(r.id);
    if(!b) throw new Error("Missing baseline policy "+r.id);
    const delta=(a,b)=>a===null||b===null?null:a-b;
    return {id:r.id,base:b,head:r,deltaHours:Object.fromEntries(Object.keys(targets).map(k=>[k,delta(r.milestones[k],b.milestones[k])])),meaningfulDroughtDeltaHours:delta(r.meaningfulDroughtHours,b.meaningfulDroughtHours)};
  });
}
function markdown(report) {
  const lines=["# Economy comparison (informational)","","Same simulation harness for base and proposed production rules. Hours are elapsed from a fresh game; — means unreached.","","| Policy | Base teaser h | Head teaser h | Delta h | Head meaningful visits | Head meaningful drought h |","|---|---:|---:|---:|---:|---:|"];
  const show=x=>x??"—";
  for(const r of report.comparison)lines.push("| "+[r.id,show(r.base.milestones.distributionReveal),show(r.head.milestones.distributionReveal),show(r.deltaHours.distributionReveal),r.head.restaurantSessions===null?"—":r.head.meaningfulSessions+"/"+r.head.restaurantSessions,show(r.head.meaningfulDroughtHours)].join(" | ")+" |");
  lines.push("","## Provisional pacing targets (fourDaily/payback)","","| Milestone | Target hours | Observed hours |","|---|---:|---:|");
  const row=report.comparison.find(r=>r.id==="fourDaily/payback").head;
  for(const [k,[min,max]] of Object.entries(targets))lines.push("| "+k+" | "+min+"–"+max+" | "+show(row.milestones[k])+" |");
  lines.push("","See JSON for all milestone deltas and offline-cap sensitivity. These are scripted observations, not engagement predictions or CI balance gates.");
  return lines.join("\n")+"\n";
}
function main() {
  const baseline=process.argv[2], out=process.argv[3]??"economy-report";
  if(!baseline)throw new Error("Usage: node scripts/economy-report.js BASE_WORKTREE OUTPUT_DIR");
  // Copy only the current analysis harness into a temporary isolated directory,
  // alongside baseline core/persistence, leaving the baseline checkout untouched.
  const os=require("node:os"), tmp=fs.mkdtempSync(path.join(os.tmpdir(),"chicken-baseline-"));
  try {
    fs.mkdirSync(path.join(tmp,"scripts"));
    for(const file of ["game-core.js","persistence.js"])fs.copyFileSync(path.join(baseline,file),path.join(tmp,file));
    for(const file of ["economy-progression.js","economy-sim.js"])fs.copyFileSync(path.join(__dirname,file),path.join(tmp,"scripts",file));
    const base=require(path.join(tmp,"scripts","economy-progression.js"));
    const report={targets,comparison:compareRows(summary(base.restaurantSensitivity()),summary(restaurantSensitivity())),offline:offlineSensitivity().map(r=>({capHours:r.offlineCapHours,sessions:r.sessions,teaserHours:r.milestones.distributionReveal===undefined?null:r.milestones.distributionReveal/3600}))};
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,"comparison.json"),JSON.stringify(report,null,2)+"\n");
    fs.writeFileSync(path.join(out,"comparison.md"),markdown(report));
    console.log(markdown(report));
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
}
if(require.main===module)main();
module.exports={summary,compareRows,markdown,targets};
