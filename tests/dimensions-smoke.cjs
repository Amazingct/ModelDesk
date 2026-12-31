const {_electron:electron}=require('@playwright/test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
(async()=>{
 const app=await electron.launch({args:[path.join(__dirname,'../app/main.cjs')],env:{...process.env,ELECTRON_DISABLE_SECURITY_WARNINGS:'true'}});
 try{
  const page=await require('./viewer.cjs')(app),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>window.modeldesk);
  await page.evaluate(file=>window.modeldesk.api('open',{path:file}),process.env.MODELDESK_TEST_STEP);
  await page.waitForFunction(()=>window.modeldesk.meshCount===10);
  const id=await page.evaluate(()=>window.modeldesk.state.parts[0].id);
  await page.evaluate(id=>window.modeldesk.api('part',{id,select:true}),id);
  await page.waitForFunction(()=>document.querySelectorAll('#dimensionOverlay .dim-label').length===3);
  assert.equal((await page.locator('#dimensionOverlay .dim-label').allTextContents()).every(s=>/^[XYZ] \d+\.\d{2} mm$/.test(s)),true);
  if(process.env.MODELDESK_DIMENSIONS_SCREENSHOT)await page.screenshot({path:process.env.MODELDESK_DIMENSIONS_SCREENSHOT});
  const snapshot=path.join(os.tmpdir(),`modeldesk-dimensions-${process.pid}.png`);
  try{await page.evaluate(file=>window.modeldesk.api('snapshot',{path:file}),snapshot)}catch(e){console.error('Viewer status:',await page.locator('#status').textContent(),'Page errors:',errors);throw e}
  assert.ok(fs.statSync(snapshot).size>10000);
  fs.unlinkSync(snapshot);
  await page.evaluate(()=>window.modeldesk.api('controls',{dimensions:false}));
  await page.waitForFunction(()=>document.querySelectorAll('#dimensionOverlay .dim-label').length===0);
  await page.evaluate(()=>window.modeldesk.api('controls',{measurementKind:'angle',measurement:[[1,0,0],[0,0,0],[0,1,0]]}));
  await page.waitForFunction(()=>window.modeldesk.feedback().measurement?.angleDeg===90);
  assert.match(await page.locator('#measurement').textContent(),/90\.00°/);
  await page.evaluate(()=>window.modeldesk.api('controls',{measurementKind:'circle',measurement:[[1,0,0],[0,1,0],[-1,0,0]]}));
  await page.waitForFunction(()=>Math.abs(window.modeldesk.feedback().measurement?.circumferenceMm-2*Math.PI)<1e-8);
  assert.match(await page.locator('#measurement').textContent(),/circumference 6\.28 mm/);
  assert.deepEqual(errors,[]);
  console.log('Dimension overlay, snapshot, angle and circle smoke passed.');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
