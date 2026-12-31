const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const exec = require('node:util').promisify(require('node:child_process').execFile);

const { board, sch } = require('./kicad-fixture.cjs');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-board-'));
  const env = {...process.env,MODELDESK_RUNTIME_DIR:path.join(dir,'runtime')};
  delete env.MODELDESK_TAB_ID;
  const cli = async (...args) => JSON.parse((await exec(process.execPath,[path.resolve('cli.cjs'),...args],{env,maxBuffer:16000000})).stdout);
  const folder = path.join(dir,'Controller');
  fs.mkdirSync(folder);
  const base = path.join(folder,'Control');
  const custom = process.env.MODELDESK_TEST_KICAD;
  if (custom) {
    for (const ext of ['pcb','sch','pro']) fs.copyFileSync(custom + '.kicad_' + ext,base + '.kicad_' + ext);
  } else {
    fs.writeFileSync(base + '.kicad_pcb',board(40));
    fs.writeFileSync(base + '.kicad_sch',sch);
    fs.writeFileSync(path.join(folder,'bracket.stl'),'solid bracket\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid bracket');
  }
  let app;
  try {
    app = await electron.launch({args:[path.resolve('app/main.cjs'),'--user-data-dir='+path.join(dir,'profile')],env});
    const bar = await app.firstWindow();
    const page = await require('./viewer.cjs')(app), errors=[];
    page.on('pageerror', e => errors.push(e.message));
    const shot = async name => {
      if (process.env.MODELDESK_SCREENSHOTS) {
        await page.waitForTimeout(250);
        await page.screenshot({path:path.join(process.env.MODELDESK_SCREENSHOTS, name+'.png')});
      }
    };
    await page.waitForFunction(()=>window.modeldesk?.feedback().ready);
    await shot('start');
    const a = await cli('kicad','open',base+'.kicad_sch');
    assert.deepEqual(a.kicad.errors,[]);
    assert.ok(a.kicad.sheets.length && a.kicad.layers.length === 2 && a.kicad.step);
    await page.waitForFunction(()=>window.drawingStatus?.ready && window.drawingStatus.view==='schematic');
    if (process.env.MODELDESK_SCREENSHOTS) await bar.screenshot({path:path.join(process.env.MODELDESK_SCREENSHOTS,'bar.png'),clip:{x:0,y:0,width:1050,height:44}});
    await shot('sch');
    await page.locator('[data-mode=layout]').click();
    await page.waitForFunction(()=>window.drawingStatus?.ready && window.drawingStatus.view==='layout');
    await shot('layout');
    await page.locator('#drawings button').last().click();
    await page.waitForFunction(()=>window.drawingStatus?.index===1);
    await page.locator('#zoomIn').click();
    assert.equal(await page.locator('#zoomValue').textContent(),'125%');
    const checks = await cli('kicad','check');
    assert.deepEqual(checks.ran,['erc','drc']);
    await page.locator('#boardHealth').click();
    await page.waitForFunction(()=>document.querySelector('#ruleSummary').textContent.includes('DRC'));
    await shot('checks');
    await page.locator('#hideReport').click();
    await cli('kicad','view','3d');
    await cli('view','fit');
    await shot('pcb3d');
    if (!custom) {
      assert.equal(a.kicad.renderMode,'detailed');
      assert.ok(a.renderer.parts.some(p=>p.name==='Front silkscreen' && p.triangles>0));
      assert.ok(a.renderer.parts.some(p=>p.name.endsWith('_copper') && p.triangles>0));
      assert.ok(a.renderer.parts.some(p=>p.name==='bracket'));
      const count=a.renderer.parts.length;
      const refreshedBoard=await cli('reload');
      assert.equal(refreshedBoard.renderer.parts.length,count);
      assert.equal((await cli('kicad','status')).renderMode,'detailed');
      assert.ok(a.renderer.parts.some(p=>Math.abs(p.bounds.size[0]-40)<.02));
      fs.writeFileSync(base+'.kicad_pcb',board(52));
      await page.waitForFunction(()=>window.modeldesk.feedback().parts.some(p=>Math.abs(p.bounds.size[0]-52)<.02),null,{timeout:60000});
      const refreshed = await cli('kicad','status');
      assert.equal(refreshed.checks,null);
      assert.deepEqual(refreshed.errors,[]);
      assert.equal((await cli('list')).length,count);
      const stepTime = fs.statSync(refreshed.step).mtimeMs;
      fs.writeFileSync(base+'.kicad_sch',sch.replace('Connector test','Pinout updated'));
      await page.waitForFunction(rev => {
        const board = window.modeldesk.state.kicad;
        return !board.syncing && board.revision > rev;
      }, refreshed.revision);
      assert.equal(fs.statSync(refreshed.step).mtimeMs,stepTime);
      const housing = path.join(dir,'Separate housing');
      fs.mkdirSync(housing);
      fs.copyFileSync(path.join(folder,'bracket.stl'),path.join(housing,'mount.stl'));
      const tab = await cli('tabs','new','Enclosure','--background');
      const inHousing = (...args) => cli('--tab',tab.id,...args);
      await inHousing('folder',housing);
      const linked = await inHousing('kicad','link',base+'.kicad_pcb');
      assert.deepEqual(linked.kicad.errors,[]);
      assert.equal(linked.renderer.parts.length,count);
      const shifted = await inHousing('kicad','origin','10','5');
      assert.deepEqual(shifted.kicad.errors,[]);
      const pcb = shifted.renderer.parts.find(p=>Math.abs(p.bounds.size[0]-52)<.02);
      assert.ok(Math.abs(pcb.bounds.min[0]+10)<.02);
      await inHousing('save');
      const reopened = await inHousing('folder',housing);
      assert.deepEqual(reopened.kicad.origin,[10,5]);
      assert.equal(reopened.renderer.parts.length,count);
      assert.deepEqual((await cli('kicad','status')).origin,[0,0]);
      await cli('tabs','close',tab.id);
      await bar.waitForFunction(()=>document.querySelectorAll('[role=tab]').length===1);
      const saved = JSON.parse(fs.readFileSync(path.join(housing,'_modeldesk/project.json')));
      assert.deepEqual(saved.kicad.origin,[10,5]);
      assert.equal(path.resolve(housing,saved.kicad.file),base+'.kicad_pcb');
    }
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(980,650));
    await cli('kicad','view','layout');
    await page.waitForFunction(()=>window.drawingStatus?.ready);
    await shot('compact');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);
    console.log('KiCad schematic, front/back layout, checks, 3D and compact controls verified.',checks.errors,'errors and',checks.warnings,'warnings reported by KiCad.');
  } finally {await app?.close(); fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
