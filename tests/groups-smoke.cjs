const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {promisify}=require('node:util'),exec=promisify(require('node:child_process').execFile);
const {fixture}=require('./workspace-smoke.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'md-groups-ui-')),folder=path.join(dir,'parts');fs.mkdirSync(folder);await fixture(folder);
 const env={...process.env,MODELDESK_RUNTIME_DIR:path.join(dir,'runtime')};delete env.MODELDESK_TAB_ID;
 const cli=async(...args)=>JSON.parse((await exec(process.execPath,[path.resolve('cli.cjs'),...args],{env,maxBuffer:3000000})).stdout);
 let app;try{
  app=await electron.launch({args:[path.resolve('app/main.cjs'),'--user-data-dir='+path.join(dir,'profile')],env});
  const page=await require('./viewer.cjs')(app),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>window.modeldesk?.feedback().ready);
  const loaded=await cli('folder',folder),ids=loaded.renderer.parts.slice(0,3).map(p=>p.id);
  await cli('select',ids[0]);await cli('select',ids[1],'--add');
  await page.locator('#groupSelected').click();await page.locator('#dialogInput').fill('Keypad PCB');await page.locator('#textDialog button[value="ok"]').click();
  await page.waitForFunction(()=>window.modeldesk.state.groups?.length===1);
  await cli('select',ids[0]);
  await page.waitForFunction(()=>document.querySelector('.group-header.contains-selection .count')?.textContent==='1 / 2');
  await cli('select',ids[1],'--add');
  await page.waitForFunction(()=>document.querySelector('.group-header.selected .count')?.textContent==='2 / 2');
  await page.getByRole('checkbox',{name:'Show group Keypad PCB',exact:true}).uncheck();
  await page.waitForFunction(()=>window.modeldesk.feedback().groups[0].visibleCount===0);
  let feedback;
  for(let i=0;i<40;i++){feedback=await cli('feedback');if(feedback.ready&&feedback.groups?.[0]?.visibleCount===0)break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(feedback.groups[0].count,2);assert.equal(feedback.groups[0].visibleCount,0);
  await cli('group','show','Keypad PCB');
  await page.getByRole('button',{name:'Expand Keypad PCB',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.group-children .part').length===2);
  await page.locator('.group-name').click();await page.waitForFunction(()=>window.modeldesk.state.selectionIds.length===2);
  await page.locator('#isolate').click();await page.waitForFunction(()=>window.modeldesk.feedback().parts.filter(p=>p.visible).length===2);
  await cli('group','add','Keypad PCB',ids[2]);
  await cli('group','color','Keypad PCB','#ff8800');
  feedback=await cli('feedback');assert.equal(feedback.groups[0].count,3);assert.ok(feedback.parts.filter(p=>ids.includes(p.id)).every(p=>p.color==='#ff8800'));
  await cli('save');await cli('folder',folder);assert.equal((await cli('group','list')).groups[0].count,3);
  await page.locator('#search').fill('Keypad');await page.waitForFunction(()=>document.querySelectorAll('.group-children .part').length===3);
  await page.locator('#search').fill('');
  await page.getByRole('button',{name:'Actions for Keypad PCB',exact:true}).click();await page.getByRole('button',{name:'Ungroup (keep parts)',exact:true}).click();
  await page.waitForFunction(()=>window.modeldesk.state.groups.length===0);
  assert.equal((await cli('list')).length,7);assert.deepEqual(errors,[]);
  console.log('Group UI, CLI, visibility, selection, color and persistence verified');
 }finally{if(app)await app.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
