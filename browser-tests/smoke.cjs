const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const artifactDir = path.resolve('browser-artifacts');
async function screenshot(page, name) {
  await fs.mkdir(artifactDir, {recursive:true});
  await page.screenshot({path:path.join(artifactDir,name+'.png'),fullPage:true,timeout:10000});
}
const key = 'chicken_clicker_save_v1';
const server = spawn('python3', ['-m','http.server','8765','--bind','127.0.0.1'], {stdio:'ignore'});
const url = 'http://127.0.0.1:8765';
let browser, failures = 0;
const advanced = {eggs:6000000,lifetimeEggs:12000000,eggsPerClick:5,totalClicks:300,nuggets:1000,totalNuggets:1000,totalFlameClicks:0,totalNuggetUpgradesPurchased:0,producers:[{id:'maurice',owned:1}],nuggetUpgrades:[]};
async function scenario(name, fn, options = {}) {
  const context = await browser.newContext(options.mobile ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3} : {viewport:{width:1280,height:900}});
  const page = await context.newPage();
  const errors = [], consoleMessages = [];
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
  page.on('pageerror', e => { errors.push(e.message); consoleMessages.push('pageerror: '+e.stack); });
  page.on('console', msg => consoleMessages.push(msg.type()+': '+msg.text()));
  await page.addInitScript(({key, raw, fail}) => {
    if (sessionStorage.getItem('seeded') !== 'yes') {
      if (raw !== null) localStorage.setItem(key, raw);
      sessionStorage.setItem('seeded','yes');
    }
    window.storageFailures = {read:fail === 'read',write:fail === 'write',remove:fail === 'remove'};
    for (const [method, flag] of [['getItem','read'],['setItem','write'],['removeItem','remove']]) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function(k,...args) {
        if (this === localStorage && k === key && window.storageFailures[flag]) throw new Error('simulated storage failure');
        return original.call(this,k,...args);
      };
    }
  }, {key,raw:options.raw ?? (options.save ? JSON.stringify(options.save) : null),fail:options.fail});
  let failed = false;
  await context.tracing.start({screenshots:true,snapshots:true,sources:true});
  try {
    await page.goto(url);
    await fn(page);
    assert.deepEqual(errors,[]);
    console.log('PASS '+name);
  } catch(e) {
    failed = true;
    failures++;
    console.error('FAIL '+name+': '+e.stack);
    try { await screenshot(page, 'failure-'+slug); }
    catch (diagnosticError) { console.error('Screenshot failed:', diagnosticError); }
    try {
      await fs.writeFile(path.join(artifactDir,'failure-'+slug+'.log'),
        [e.stack, ...consoleMessages].join('\n')+'\n');
    } catch (diagnosticError) { console.error('Log capture failed:', diagnosticError); }
  } finally {
    try {
      await context.tracing.stop(failed ? {path:path.join(artifactDir,'trace-'+slug+'.zip')} : {});
    } catch (diagnosticError) {
      console.error('Trace capture failed:', diagnosticError);
      if (!failed) failures++;
    } finally { await context.close(); }
  }
}
const value = (p, expression) => p.evaluate(expression);
const saved = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)),key);
const raw = p => p.evaluate(k => localStorage.getItem(k),key);
const hidden = (p,id) => p.locator(id).evaluate(el=>el.hidden);
async function reset(p,accept) {
  p.once('dialog',d=>accept?d.accept():d.dismiss());
  await p.locator('#reset').click();
}
(async()=>{
  try {
    for(let i=0;i<50;i++){try{if((await fetch(url)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
    await fs.mkdir(artifactDir, {recursive:true});
    browser=await chromium.launch({headless:true});
    await scenario('compact number formatting preserves large-balance precision',async p=>{
      const cases = [
        [0,'0'], [48546,'48,546'], [99999,'99,999'], [100000,'100K'],
        [525999,'525K'], [999999,'999K'], [1000000,'1.00M'],
        [2123456,'2.12M'], [21234567,'21.23M'], [99999999,'99.99M'],
        [100000000,'100.0M'], [212345678,'212.3M'], [999999999,'999.9M'],
        [1000000000,'1.00B'], [2123456789,'2.12B'], [21234567890,'21.23B'],
        [99999999999,'99.99B'], [100000000000,'100.0B'],
        [212345678900,'212.3B'], [999999999999,'999.9B'],
        [1000000000000,'1.00T'], [2123456789000,'2.12T'],
        [212345678900000,'212.3T'], [2000000000000000,'2.00Qa'],
        [2000000000000000000,'2.00Qi'], [-2123456789,'-2.12B'],
      ];
      const actual = await p.evaluate(cases=>cases.map(([n])=>formatNumber(n)),cases);
      assert.deepEqual(actual,cases.map(([,expected])=>expected));
      assert.equal(await value(p,'formatNumber(0.3, { preserveFractionBelowTen: true })'),'0.3');
      await p.evaluate(()=>{state.eggs=2123456789;renderStats();});
      assert.equal(await p.locator('#eggs').textContent(),'2.12B');
    });
    await scenario('fresh game, rapid pointer clicks, keyboard and producer purchase',async p=>{
      assert.equal(await value(p,'state.eggs'),0);
      assert.equal(await p.locator('[data-control="nest-buy"]').textContent(),'Buy for 15 🥚');
      assert.equal(await p.locator('[data-control="nest-buy"]').getAttribute('aria-label'),'Buy Nest for 15 eggs');
      assert.equal(await p.locator('[data-control="hen-buy"]').textContent(),'Buy for 100 🥚');
      assert.equal(await p.locator('[data-control="hen-buy"]').isDisabled(),true);
      assert.equal(await p.locator('[data-control="maurice-buy"]').textContent(),'Locked');
      assert.equal(await p.locator('[data-control="maurice-buy"]').getAttribute('aria-label'),null);
      await screenshot(p,'desktop-fresh-game');
      const button=p.locator('#chicken');
      await button.click({clickCount:20,delay:5});
      assert.equal(await value(p,'state.totalClicks'),20);
      await button.focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Space');
      assert.equal(await value(p,'state.totalClicks'),22);
      await p.locator('[data-control="nest-buy"]').click();
      assert.equal(await value(p,'producers[0].owned'),1);
      assert.equal(await p.locator('[data-control="nest-buy"]').textContent(),'Buy for 17 🥚');
      assert.equal((await saved(p)).totalClicks,22);
      await p.reload();
      assert.equal(await value(p,'producers[0].owned'),1);
    });
    await scenario('welcome back shows only offline production and dismisses without changing progress',async p=>{
      assert.equal(await p.locator('#offline-time').textContent(),'12h away');
      assert.ok(await p.locator('#offline-limit').isVisible());
      assert.equal(await p.locator('#offline-limit').textContent(),'Offline production is limited to 8 hours.');
      assert.equal(await p.locator('#offline-gains').textContent(),'🥚 28,800 eggs laid');
      await screenshot(p,'mobile-welcome-back');
      await p.locator('#dismiss-welcome').click();
      assert.ok(await hidden(p,'#welcome-back'));
      assert.ok(await value(p,'state.eggs >= 28800'));
      await p.reload();
      assert.ok(await hidden(p,'#welcome-back'));
    },{mobile:true,save:{lastSaved:Date.now()-12*3600000,producers:[{id:'hen',owned:1}]}});
    await scenario('shorter absences show time away without a limit notice',async p=>{
      assert.equal(await p.locator('#offline-time').textContent(),'1h 15m away');
      assert.ok(await hidden(p,'#offline-limit'));
    },{save:{lastSaved:Date.now()-75*60000,producers:[{id:'hen',owned:1}]}});
    await scenario('welcome back counts cooked and sold nuggets and clears on reset',async p=>{
      assert.equal(await p.locator('#offline-gains').textContent(),'🥚 345.6M eggs laid · 🍗 8,640 nuggets cooked · 💵 $8,640 earned');
      await screenshot(p,'desktop-welcome-back');
      await reset(p,true);
      assert.ok(await hidden(p,'#welcome-back'));
    },{save:{...advanced,lastSaved:Date.now()-9*3600000,nuggets:0,nuggetUpgrades:[{id:'fryer',owned:1}],secretSauce:true,nuggetStands:1}});
    await scenario('advanced save, purchase, immediate consumption, pause/resume and focus',async p=>{
      assert.equal(await value(p,'state.totalClicks'),300);
      assert.equal(await p.locator('[data-control="maurice-buy"]').getAttribute('aria-label'),'Buy Maurice for 6,250,000 eggs');
      assert.equal(await p.locator('[data-control="fryer-buy"]').textContent(),'Buy for 75 🍗');
      assert.equal(await p.locator('[data-control="fryer-buy"]').getAttribute('aria-label'),'Buy Auto Fryer for 75 nuggets');
      assert.equal(await hidden(p,'#egg-spend-stat'),true);
      await p.locator('[data-control="fryer-buy"]').click();
      assert.equal(await hidden(p,'#egg-spend-stat'),false);
      assert.equal(await p.locator('#nps').textContent(),'0.3');
      assert.equal(await p.locator('[data-control="fryer-buy"]').textContent(),'Buy for 90 🍗');
      await screenshot(p,'desktop-nugget-factory');
      const pause=p.locator('[data-control="fryer-pause"]');
      await pause.focus(); await p.keyboard.press('Enter');
      assert.equal(await hidden(p,'#egg-spend-stat'),true);
      assert.equal(await value(p,'document.activeElement.dataset.control'),'fryer-pause');
      await p.keyboard.press('Enter');
      assert.equal(await hidden(p,'#egg-spend-stat'),false);
      assert.equal((await saved(p)).nuggetUpgrades[0].paused,false);
      await p.locator('#flame-btn').click();
      assert.equal(await value(p,'state.totalFlameClicks'),1);
      await p.reload();
      assert.equal(await value(p,'nuggetUpgrades[0].owned'),1);
    },{save:advanced});
    await scenario('automatic fuel cost is independent of manual cooking history',async p=>{
      await p.evaluate(()=>{state.eggs=100000000;state.totalFlameClicks=1000;state.totalNuggetUpgradesPurchased=20;nuggetUpgrades[4].owned=1;render();});
      assert.equal(await value(p,'passiveEggCost()'),30);
      assert.equal(await value(p,'flameEggCost(state)'),1270);
      assert.equal(await p.locator('#egg-spend').textContent(),await value(p,'formatNumber(5100, { preserveFractionBelowTen: true })'));
      assert.equal(await hidden(p,'#fuel-warning'),true);
      await p.locator('#flame-btn').click();
      assert.equal(await value(p,'state.totalFlameClicks'),1001);
      assert.equal(await p.locator('#egg-spend').textContent(),await value(p,'formatNumber(5100, { preserveFractionBelowTen: true })'));
    },{save:advanced});
    await scenario('fuel starvation and recovery',async p=>{
      await p.evaluate(()=>{state.eggs=0; nuggetUpgrades[4].owned=100;render();});
      assert.equal(await hidden(p,'#fuel-warning'),false);
      await screenshot(p,'fuel-starvation-warning');
      await p.evaluate(()=>{state.eggs=100000000;render();});
      assert.equal(await hidden(p,'#fuel-warning'),true);
    },{save:advanced});
    await scenario('corrupt save survives purchase, autosave, unload and canceled reset',async p=>{
      assert.equal(await hidden(p,'#save-warning'),false);
      await screenshot(p,'corrupt-save-warning');
      await p.locator('#chicken').click({clickCount:20});
      await p.locator('[data-control="nest-buy"]').click();
      await p.waitForTimeout(5200);
      await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload')));
      assert.equal(await raw(p),'{');
      await reset(p,false);
      assert.equal(await raw(p),'{');
      await reset(p,true);
      assert.equal(await hidden(p,'#save-warning'),true);
      assert.equal((await saved(p)).eggs,0);
      await p.locator('#chicken').click();
      await p.waitForTimeout(5200);
      assert.equal((await saved(p)).eggs,1);
    },{raw:'{'});
    await scenario('read failure remains blocked after storage recovers',async p=>{
      await p.evaluate(()=>{window.storageFailures.read=false;save();});
      assert.equal(await hidden(p,'#save-warning'),false);
      assert.equal((await saved(p)).eggs,6000000);
      await p.reload();
      await p.evaluate(()=>{window.storageFailures.read=false;load();render();});
      assert.equal(await hidden(p,'#save-warning'),true);
      assert.equal(await value(p,'state.totalClicks'),300);
    },{save:advanced,fail:'read'});
    await scenario('write failure retries, removal failure preserves state',async p=>{
      await p.evaluate(()=>{window.storageFailures.write=true;save();});
      assert.equal(await hidden(p,'#save-warning'),false);
      await p.evaluate(()=>{window.storageFailures.write=false;save();window.storageFailures.remove=true;});
      assert.equal(await hidden(p,'#save-warning'),true);
      await reset(p,true);
      assert.equal(await value(p,'state.totalClicks'),300);
      assert.equal((await saved(p)).totalClicks,300);
      await p.evaluate(()=>{window.storageFailures.remove=false;});
      await reset(p,true);
      assert.equal(await value(p,'state.totalClicks'),0);
      assert.equal((await saved(p)).totalClicks,0);
    },{save:advanced});
    await scenario('mobile viewport, touch, zoom metadata and scroll',async p=>{
      assert.equal(await p.locator('meta[name=viewport]').getAttribute('content'),'width=device-width, initial-scale=1.0');
      await p.locator('#chicken').tap();
      assert.equal(await value(p,'state.totalClicks'),301);
      await p.locator('[data-control="fryer-buy"]').tap();
      await p.locator('[data-control="fryer-pause"]').tap();
      assert.equal(await value(p,'nuggetUpgrades[0].paused'),true);
      assert.ok(await value(p,'document.documentElement.scrollWidth <= innerWidth + 1'));
      await screenshot(p,'mobile-nugget-factory');
    },{save:advanced,mobile:true});
    await scenario('lifetime statistics and factory-wide pause survive reload',async p=>{
      await p.locator('#lifetime-stats summary').click();
      await p.waitForFunction(()=>document.getElementById('lifetime-chicken-clicks').textContent==='300');
      await p.locator('#chicken').click();
      assert.equal(await p.locator('#lifetime-chicken-clicks').textContent(),'301');
      await p.locator('[data-control="fryer-buy"]').click();
      assert.equal(await p.locator('#lifetime-upgrades').textContent(),'1');
      await p.locator('#factory-toggle').click();
      assert.equal(await p.locator('#factory-toggle').textContent(),'Resume factory');
      assert.equal(await hidden(p,'#egg-spend-stat'),true);
      assert.equal(await hidden(p,'#fuel-warning'),true);
      assert.equal(await value(p,'state.factoryPaused'),true);
      assert.equal(await p.locator('[data-control="fryer-pause"]').isDisabled(),true);
      const before=await value(p,'state.nuggets');
      await p.waitForTimeout(300);
      assert.equal(await value(p,'state.nuggets'),before);
      await screenshot(p,'factory-paused');
      await p.reload();
      assert.equal(await p.locator('#factory-toggle').textContent(),'Resume factory');
      await p.locator('#factory-toggle').click();
      assert.equal(await hidden(p,'#egg-spend-stat'),false);
      assert.equal(await p.locator('[data-control="fryer-pause"]').isDisabled(),false);
      assert.equal((await saved(p)).factoryPaused,false);
      if (!(await p.locator('#lifetime-stats').evaluate(el=>el.open))) await p.locator('#lifetime-stats summary').click();
      await p.waitForFunction(()=>document.getElementById('lifetime-chicken-clicks').textContent==='301');
      await reset(p,true);
      assert.equal(await p.locator('#lifetime-chicken-clicks').textContent(),'0');
      assert.equal(await p.locator('.nugget-lifetime').first().evaluate(el=>el.hidden),true);
    },{save:advanced});
    for (const mobile of [false, true]) {
    const viewport = mobile ? 'mobile' : 'desktop';
    await scenario(viewport+' restaurant discovery, purchase, sales, pause, reload and reset',async p=>{
      assert.equal(await p.locator('#secret-sauce').isVisible(),false);
      assert.equal(await p.locator('#restaurant-section').isVisible(),false);
      await p.locator('#lifetime-stats summary').click();
      assert.equal(await p.locator('.restaurant-lifetime').first().isVisible(),false);
      // Use a consistent pre-threshold save and reload before attempting discovery.
      await p.evaluate(()=>{state.totalNuggets=SECRET_SAUCE.revealAt-1;state.nuggets=SECRET_SAUCE.revealAt-1;save();});
      await p.reload();
      assert.equal(await value(p,'state.totalNuggets'),49999999);
      assert.equal(await p.locator('#secret-sauce').isVisible(),false);
      assert.equal(await p.locator('#restaurant-section').isVisible(),false);
      assert.equal(await p.locator('#buy-secret-sauce').isDisabled(),true);
      if (!(await p.locator('#lifetime-stats').evaluate(el=>el.open))) await p.locator('#lifetime-stats summary').click();
      assert.equal(await p.locator('.restaurant-lifetime').first().isVisible(),false);
      await screenshot(p,viewport+'-before-secret-sauce');
      // A real manual cooking action crosses the exact boundary; no explicit render.
      await p.locator('#flame-btn').click();
      assert.equal(await value(p,'state.totalNuggets'),50000000);
      assert.equal(await p.locator('#secret-sauce').isVisible(),true);
      assert.equal(await p.locator('#buy-secret-sauce').isDisabled(),true);
      assert.equal(await p.locator('#restaurant-section').isVisible(),false);
      assert.equal(await p.locator('.restaurant-lifetime').first().isVisible(),false);
      await screenshot(p,viewport+'-secret-sauce-revealed');
      await p.evaluate(()=>{state.totalNuggets=SECRET_SAUCE.cost+20000;state.nuggets=SECRET_SAUCE.cost+20000;render();});
      assert.equal(await p.locator('#buy-secret-sauce').getAttribute('aria-label'),'Buy Secret Sauce for 100,000,000 nuggets');

      await p.locator('#buy-secret-sauce').click();
      assert.equal(await p.locator('#secret-sauce').isVisible(),false);
      assert.equal(await p.locator('#restaurant-section').isVisible(),true);
      assert.equal(await p.locator('.restaurant-lifetime').first().isVisible(),true);
      assert.equal(await p.locator('#buy-stand').getAttribute('aria-label'),'Buy Nugget Stand for 10,000 nuggets');
      await p.locator('#buy-stand').click();
      assert.equal(await value(p,'state.nuggetStands'),1);
      await p.waitForFunction(()=>state.dollars>=1);
      await p.locator('#pause-stand').click();
      assert.equal(await p.locator('#restaurant-scene-state').textContent(),'Restaurants paused.');
      await p.locator('#pause-stand').click();
      assert.equal(await p.locator('#restaurant-scene-state').textContent(),'Open for business!');
      await screenshot(p,viewport+'-restaurants-active');
      await p.locator('#restaurant-toggle').click();
      const before=await value(p,'state.dollars');
      await p.waitForTimeout(250);
      assert.equal(await value(p,'state.dollars'),before);
      await p.reload();
      assert.equal(await value(p,'state.dollars'),before);
      assert.equal(await p.locator('#restaurant-toggle').textContent(),'Resume restaurants');
      await p.locator('#restaurant-toggle').click();
      await p.waitForFunction(previous=>state.dollars>previous,before);
      await p.evaluate(()=>{state.nuggets=0;render();});
      assert.equal(await hidden(p,'#restaurant-warning'),false);
      await screenshot(p,viewport+'-restaurants-starved');
      await p.evaluate(()=>{state.nuggets=100;render();});
      assert.equal(await hidden(p,'#restaurant-warning'),true);
      assert.ok(await value(p,'document.documentElement.scrollWidth <= innerWidth + 1'));
      await screenshot(p,viewport+'-restaurants-recovered');
      await reset(p,true);
      assert.equal(await p.locator('#restaurant-section').isVisible(),false);
      assert.equal(await p.locator('#secret-sauce').isVisible(),false);
      assert.equal(await value(p,'state.dollars'),0);
      assert.equal(await value(p,'state.nuggetStands'),0);
    },{save:advanced,mobile});
    }
    for (const mobile of [false, true]) {
      const viewport = mobile ? 'mobile' : 'desktop';
      await scenario(viewport+' full restaurant expansion and distribution', async p=>{
        assert.equal(await hidden(p,'#distribution-card'),true);
        assert.equal(await p.locator('#distribution-card').isVisible(),false);
        assert.equal(await p.locator('#distribution-card').evaluate(el=>getComputedStyle(el).display),'none');
        assert.equal(await p.locator('#resource-bar').evaluate(el=>getComputedStyle(el).position),'sticky');
        assert.equal(await p.locator('.restaurant-scene').evaluate(el=>getComputedStyle(el).position),'relative');
        assert.match(await p.locator('#restaurant-section').evaluate(el=>getComputedStyle(el).backgroundImage),/rgb\(255, 247, 238\)/);
        await p.locator('#buy-truck').click();
        await p.locator('#buy-drive').click();
        assert.equal(await value(p,'state.chickenTrucks'),1);
        assert.equal(await value(p,'state.driveThrus'),1);
        assert.match(await p.locator('.roadside-stand').first().textContent(),/🛖/);
        assert.match(await p.locator('.roadside-truck').first().textContent(),/🚚/);
        assert.match(await p.locator('.roadside-drive').first().textContent(),/🏪🍗/);
        assert.equal(await p.locator('#distribution-card').isVisible(),false);
        assert.equal(await p.locator('#resource-bar button:visible').count(),3);
        await p.locator('[data-phase="farm"]').click();
        await p.locator('[data-phase="restaurant-section"]').click();
        assert.equal(await p.locator('#resource-bar').isVisible(),true);
        await p.waitForFunction(()=>document.getElementById('resource-bar').getBoundingClientRect().top >= 0 && document.getElementById('resource-bar').getBoundingClientRect().top <= 9);
        await screenshot(p,viewport+'-unified-resource-bar');
        await p.locator('#restaurant-toggle').click();
        await p.locator('#pause-truck').click();
        assert.equal(await value(p,'state.truckPaused'),true);
        assert.equal(await value(p,'restaurantCapacity(state)'),310);
        await p.reload();
        assert.equal(await value(p,'state.truckPaused'),true);
        await p.locator('#pause-truck').click();
        assert.equal(await value(p,'restaurantCapacity(state)'),360);
        await p.locator('#restaurant-toggle').click();
        await screenshot(p,viewport+'-restaurant-expansion');
        await p.evaluate(()=>{state.lifetimeDollars=DISTRIBUTION_CENTER.revealAt-1;state.dollars=DISTRIBUTION_CENTER.revealAt-1;save();});
        await p.reload();
        assert.equal(await p.locator('#distribution-card').isVisible(),false);
        await p.evaluate(()=>{state.lifetimeDollars=DISTRIBUTION_CENTER.revealAt;render();});
        assert.equal(await p.locator('#distribution-card').isVisible(),true);
        assert.ok(await p.locator('#open-depot').isEnabled());
        assert.ok(await hidden(p,'#freight'));
        await p.evaluate(()=>save());
        await p.reload();
        assert.equal(await p.locator('#distribution-card').isVisible(),true);
        assert.equal(await value(p,'state.chickenTrucks'),1);
        assert.equal(await value(p,'state.driveThrus'),1);
        assert.ok(await value(p,'document.documentElement.scrollWidth <= innerWidth + 1'));
        await p.locator('#open-depot').click();
        assert.ok(await hidden(p,'#distribution-card'));
        assert.equal(await p.locator('#resource-bar button:visible').count(),4);
        assert.equal(await value(p,'state.vans'),1);
        assert.ok(!await p.locator('#buy-semis').isVisible());
        await p.locator('#restaurant-toggle').click();
        await p.locator('[data-phase="freight"]').click();
        await p.waitForFunction(()=>state.delivered>0);
        await screenshot(p,viewport+'-depot');
        await p.locator('#freight-toggle').click();
        await p.reload();
        assert.equal(await p.locator('#freight-toggle').textContent(),'Resume fleet');
        assert.equal(await value(p,'state.vans'),1);
        await p.locator('#freight-toggle').click();
        for (const field of ['semis','trains','ships','planes']) {
          await p.evaluate(field=>{
            state.delivered=FLEET.find(item=>item.field===field).unlock;
            state.dollars=state.lifetimeDollars=100e9;
            render();
          },field);
          await p.locator('#buy-'+field).click();
          assert.equal(await p.evaluate(field=>state[field],field),1);
          assert.ok(await p.locator('#port-'+field).isVisible());
        }
        await p.reload();
        await p.locator('[data-phase="freight"]').click();
        assert.equal(await value(p,'state.planes'),1);
        assert.ok(await p.locator('#contracts').isVisible());
        assert.ok(await value(p,'document.documentElement.scrollWidth <= innerWidth + 1'));
        assert.ok(await hidden(p,'#mystery-order'));
        await screenshot(p,viewport+'-transportation');
        await p.locator('#buy-planes').click();
        assert.equal(await value(p,'state.planes'),2);
        assert.ok(await p.locator('#mystery-order').isVisible());
        await p.reload();
        assert.ok(await p.locator('#mystery-order').isVisible());
        await screenshot(p,viewport+'-mystery-order');
        await reset(p,true);
        assert.equal(await p.locator('#restaurant-section').isVisible(),false);
        assert.equal(await p.locator('#resource-bar button:visible').count(),1);
        assert.ok(await hidden(p,'#freight'));
        assert.equal(await value(p,'state.delivered'),0);
        assert.ok(await hidden(p,'#mystery-order'));
        assert.equal(await p.locator('#distribution-card').isVisible(),false);
      },{save:{...advanced,secretSauce:true,restaurantsPaused:true,nuggetStands:1,dollars:15750000,lifetimeDollars:15750000,totalNuggets:101000000},mobile});
    }
    await scenario('elapsed time simulation independent of rendering throttle',async p=>{
      const result=await p.evaluate(()=>{
        const before=state.eggs;
        const eps=totalEps(producers);
        const original=Date.now;
        const start=original();
        const raf=window.requestAnimationFrame;
        window.requestAnimationFrame=()=>0;
        state.lastTick=start+1000;
        lastStatsRender=start+1000;
        Date.now=()=>start;
        tick();
        const afterRollback=state.eggs;
        Date.now=()=>start+20;
        tick();
        Date.now=()=>start+40;
        tick();
        Date.now=()=>start+100;
        tick();
        const refreshed=lastStatsRender===start+100;
        Date.now=()=>start+9*3600000;
        tick();
        Date.now=original;
        window.requestAnimationFrame=raf;
        state.lastTick=original();
        return {afterRollback,before,refreshed,actual:state.eggs-before,expected:eps*9*3600};
      });
      assert.equal(result.afterRollback,result.before);
      assert.ok(result.refreshed);
      assert.ok(Math.abs(result.actual-result.expected)<0.01);
    },{save:advanced});
  } finally {if(browser)await browser.close();server.kill();}
  if(failures)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
