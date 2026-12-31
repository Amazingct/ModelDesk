const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);

// Generated geometry and a separate runtime keep this test away from user projects.
async function fixture(folder) {
  const THREE = await import('three');
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const exporter = new STLExporter();
  const mesh = (geometry, x, y, z) => {
    const item = new THREE.Mesh(geometry); item.position.set(x, y, z); return item;
  };
  const cylinder = (radius, height, x, y, z) => {
    const item = mesh(new THREE.CylinderGeometry(radius, radius, height, 64), x, y, z);
    item.rotation.x = Math.PI / 2; return item;
  };
  const ring = (outer, inner, height, z) => {
    const shape = new THREE.Shape(); shape.absarc(0, 0, outer, 0, Math.PI * 2);
    const hole = new THREE.Path(); hole.absarc(0, 0, inner, 0, Math.PI * 2, true); shape.holes.push(hole);
    return mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .45, bevelThickness: .45, curveSegments: 48 }), 0, 0, z);
  };
  const plate = new THREE.Shape();
  plate.moveTo(-53, -43); plate.lineTo(53, -43); plate.quadraticCurveTo(60, -43, 60, -36); plate.lineTo(60, 36); plate.quadraticCurveTo(60, 43, 53, 43); plate.lineTo(-53, 43); plate.quadraticCurveTo(-60, 43, -60, 36); plate.lineTo(-60, -36); plate.quadraticCurveTo(-60, -43, -53, -43);
  for (const x of [-48,48]) for (const y of [-31,31]) { const hole = new THREE.Path(); hole.absarc(x,y,4,0,Math.PI*2,true); plate.holes.push(hole); }
  const base = mesh(new THREE.ExtrudeGeometry(plate,{depth:7,bevelEnabled:true,bevelSize:1,bevelThickness:1,bevelSegments:3}),0,0,1);
  const fins = new THREE.Group();
  fins.add(cylinder(27,45,0,0,34));
  for(let z=14;z<56;z+=5) fins.add(cylinder(33,2,0,0,z));
  const columns = new THREE.Group();
  for(const x of [-43,43]) for(const y of [-27,27]) columns.add(cylinder(4,56,x,y,37));
  const fasteners = new THREE.Group();
  for(const x of [-43,43]) for(const y of [-27,27]) { fasteners.add(cylinder(7,4,x,y,67)); fasteners.add(cylinder(3,2,x,y,70)); }
  const mount = new THREE.Group(); mount.add(ring(39,22,7,59));
  for(const x of [-43,43]) mount.add(mesh(new THREE.BoxGeometry(12,64,6),x,0,62));
  const parts = [['01 · Mounting plate',base],['02 · Motor housing',fins],['03 · Support columns',columns],['04 · Top carrier',mount],['05 · Bearing collar',ring(20,10,8,67)],['06 · Drive shaft',cylinder(9,34,0,0,77)],['07 · Fasteners',fasteners]];
  for(const [name,object] of parts) { object.updateMatrixWorld(true); fs.writeFileSync(path.join(folder,name+'.stl'),exporter.parse(object)); }
}

module.exports = { fixture };
if (require.main === module) (async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-workspace-'));
  const env = { ...process.env, MODELDESK_RUNTIME_DIR: path.join(dir, 'runtime') };
  delete env.MODELDESK_TAB_ID;
  const cli = async (...args) => JSON.parse((await exec(process.execPath, [path.resolve('cli.cjs'), ...args], { env, maxBuffer: 3000000 })).stdout);
  const screenshots = process.env.MODELDESK_SCREENSHOTS;
  const screenshot = async (page,name) => { if(screenshots) { fs.mkdirSync(screenshots,{recursive:true}); await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); await page.screenshot({path:path.join(screenshots,name+'.png')}); } };
  let app;
  try {
    const folder = path.join(dir,'Rotary module'); fs.mkdirSync(folder); await fixture(folder);
    app = await electron.launch({ args: [path.resolve('app/main.cjs'), '--user-data-dir='+path.join(dir,'profile')], env });
    const page = await require('./viewer.cjs')(app), errors=[];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => window.modeldesk?.feedback().ready);
    await page.waitForFunction(() => document.querySelector('#tree').textContent.includes('Your assembly starts here'));
    await screenshot(page,'modeldesk-welcome');
    assert.equal(await page.locator('#rename').isDisabled(),true);
    assert.equal(await page.locator('#dx').textContent(),'—');
    await page.locator('#projectMenu summary').click();
    assert.equal(await page.locator('#folder').isVisible(),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#folder').isVisible(),false);
    let result = await cli('folder',folder); assert.equal(result.renderer.parts.length,7);
    const colours = ['#5c718e','#b29a71','#aebbc9','#658cbd','#a1aec4','#c3cedc','#53657d'];
    for(let i=0;i<7;i++) await cli('color', result.renderer.parts[i].id, colours[i]);
    await cli('controls',JSON.stringify({axes:false,view:'iso'}));
    await page.locator('.part').nth(3).click();
    await page.waitForFunction(() => window.modeldesk.state.selectionIds?.length===1);
    assert.equal(await page.locator('#rename').isEnabled(),true);
    await page.locator('.part').nth(4).click({modifiers:['Meta']});
    await page.waitForFunction(() => window.modeldesk.state.selectionIds?.length===2);
    await page.locator('.part').nth(3).click();
    await page.waitForFunction(() => window.modeldesk.state.selectionIds?.length===1);
    await page.keyboard.press('/'); await page.locator('#search').fill('no-such-part');
    await page.waitForFunction(() => document.querySelector('#tree').textContent.includes('No matching parts'));
    await page.locator('#search').fill(''); await page.locator('#search').blur();
    await page.locator('#filesTab').click(); assert.equal(await page.locator('#files button').count(),7);
    await page.locator('#partsTab').click();
    const before = await page.locator('#viewport').boundingBox();
    await page.locator('#focusMode').click();
    assert.ok((await page.locator('#viewport').boundingBox()).width>before.width+400);
    await page.keyboard.press('Shift+F');
    assert.equal(await page.locator('#assemblyPanel').isVisible(),true);
    const handle = await page.locator('#leftResize').boundingBox();
    await page.mouse.move(handle.x+2,handle.y+120); await page.mouse.down(); await page.mouse.move(handle.x+52,handle.y+120,{steps:5}); await page.mouse.up();
    await page.waitForFunction(x => document.querySelector('#leftResize').getBoundingClientRect().x > x+40, handle.x);
    await page.locator('#leftResize').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    await page.locator('#displayMenu summary').click(); await page.locator('#gridToggle').uncheck();
    await page.waitForFunction(() => !window.modeldesk.feedback().grid);
    await page.locator('#gridToggle').check(); await page.keyboard.press('Escape');
    await page.locator('#sectionTab').click(); await page.locator('#section').check(); await page.locator('#sectionAxis').selectOption('z');
    await page.waitForFunction(() => window.modeldesk.feedback().section.axis==='z'&&window.modeldesk.feedback().section.enabled);
    await page.locator('#sectionPercent').fill('60'); await page.locator('#sectionPercent').dispatchEvent('change');
    await page.waitForFunction(() => window.modeldesk.feedback().section.percent===60);
    await screenshot(page,'modeldesk-section');
    await cli('section','off');
    await page.locator('#measure').click(); assert.equal(await page.locator('#measurePanel').isVisible(),true);
    await cli('measure','0','0','0','3','4','0'); assert.equal((await cli('feedback')).measurement.distanceMm,5);
    await page.locator('#clearMeasure').click(); await page.waitForFunction(() => !window.modeldesk.feedback().measurement);
    await page.locator('#inspectTab').click();
    await screenshot(page,'modeldesk-workspace');
    await page.locator('#shortcutsToggle').click(); assert.equal(await page.locator('#shortcutsDialog').isVisible(),true);
    await page.keyboard.press('Escape');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(980,650));
    await page.waitForFunction(() => innerWidth===980);
    await page.waitForTimeout(250);
    const checkBounds = async () => {
      const bounds = await page.evaluate(() => {
        const viewport=document.querySelector('#viewport').getBoundingClientRect();
        return { viewport:{x:viewport.x,right:viewport.right,width:viewport.width}, buttons:[...document.querySelectorAll('.viewport-toolbar button,.bottomtools button,.bottomtools summary')].filter(e=>e.getBoundingClientRect().width>0).map(e=>({id:e.id,x:e.getBoundingClientRect().x,right:e.getBoundingClientRect().right})),overflow:document.documentElement.scrollWidth>innerWidth };
      });
      assert.equal(bounds.overflow,false);
      for(const b of bounds.buttons) assert.ok(b.x>=bounds.viewport.x-1 && b.right<=bounds.viewport.right+1,`${b.id} overflows viewport: ${JSON.stringify(bounds)}`);
    };
    await checkBounds(); await screenshot(page,'modeldesk-compact');
    const selected = (await cli('feedback')).selection;
    await page.locator('#rename').click(); await page.locator('#dialogInput').fill('Carrier assembly'); await page.locator('#textDialog button[value=ok]').click();
    await page.waitForFunction(() => document.querySelector('#partName').textContent==='Carrier assembly');
    await cli('save'); assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'_modeldesk/project.json'))).sources.flatMap(s=>s.parts).some(p=>p.name==='Carrier assembly'),true);
    await page.waitForFunction(async () => { const s=await window.modeldesk.api('state'); return s.renderer?.ready && s.renderer.appliedRevision>=s.revision; });
    for(let attempt=0;attempt<30;attempt++){ result=await cli('feedback'); if(result.ready)break; await page.waitForTimeout(100); }
    assert.equal(result.ready,true, JSON.stringify({pending:result.pending,error:result.error,revision:result.appliedRevision})); assert.equal(result.error,null); assert.equal(result.selection,selected);
    assert.deepEqual(errors,[]);
    console.log('Workspace smoke passed: empty state, project menu, selection, search, file browser, focus, resize, display, sections, measurement, shortcuts, minimum window layout, rename and saved state.');
  } finally { await app?.close(); fs.rmSync(dir,{recursive:true,force:true}); }
})().catch(error => { console.error(error); process.exitCode=1; });
