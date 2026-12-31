const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {promisify}=require('node:util'),exec=promisify(require('node:child_process').execFile);
const {fixture}=require('./workspace-smoke.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'md-materials-ui-')),folder=path.join(dir,'parts');fs.mkdirSync(folder);await fixture(folder);
 const env={...process.env,MODELDESK_RUNTIME_DIR:path.join(dir,'runtime')};delete env.MODELDESK_TAB_ID;
 const cli=async(...args)=>JSON.parse((await exec(process.execPath,[path.resolve('cli.cjs'),...args],{env,maxBuffer:5000000})).stdout);
 let app;try{
  app=await electron.launch({args:[path.resolve('app/main.cjs'),'--user-data-dir='+path.join(dir,'profile')],env});
  const page=await require('./viewer.cjs')(app),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.waitForFunction(()=>window.modeldesk?.feedback().ready);
  const loaded=await cli('folder',folder),id=loaded.renderer.parts[0].id;
  let f=await cli('material',id,JSON.stringify({metalness:.9,roughness:.22}));assert.equal(f.renderer.parts.find(p=>p.id===id).material.metalness,.9);
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=16;const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,16,16);return c.toDataURL('image/png')});
  const material={roughness:.15,emissiveIntensity:.5,texture:{png,origin:[0,0,0],u:[1,0,0],v:[0,1,0],width:10,height:10}},file=path.join(dir,'material.json');fs.writeFileSync(file,JSON.stringify(material));
  f=await cli('material',id,file);assert.equal(f.renderer.parts.find(p=>p.id===id).material.textured,true);
  await cli('save');await cli('folder',folder);f=await cli('feedback');assert.equal(f.parts.find(p=>p.id===id).material.textured,true);
  await cli('reload');f=await cli('feedback');assert.equal(f.parts.find(p=>p.id===id).material.emissiveIntensity,.5);
  f=await cli('material',id,'null');assert.equal(f.renderer.parts.find(p=>p.id===id).material.textured,false);
  assert.deepEqual(errors,[]);console.log('Metal finish, screen texture, reset, reload and project persistence verified');
 }finally{if(app)await app.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
