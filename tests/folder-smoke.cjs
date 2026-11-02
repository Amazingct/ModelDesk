const {_electron:electron}=require('@playwright/test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),fixture='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid test';
(async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'modeldesk-desktop-folder-'));fs.mkdirSync(path.join(folder,'nested'));fs.writeFileSync(path.join(folder,'a.stl'),fixture);fs.writeFileSync(path.join(folder,'nested','b.stl'),fixture);
 async function launch(){const app=await electron.launch({args:[path.join(root,'app/main.cjs')],env:{...process.env,ELECTRON_DISABLE_SECURITY_WARNINGS:'true'}}),page=await app.firstWindow();await page.waitForFunction(()=>window.modeldesk);return {app,page}}
 try{
  let {app,page}=await launch();try{await page.evaluate(p=>window.modeldesk.api('folder',{path:p}),folder);await page.waitForFunction(()=>window.modeldesk.meshCount===2);assert.equal(await page.locator('.part').count(),2);assert.equal(await page.evaluate(()=>window.modeldesk.state.projectFile),path.join(folder,'_modeldesk','project.json'));const id=await page.evaluate(()=>window.modeldesk.state.parts[0].id);await page.evaluate(id=>window.modeldesk.api('part',{id,color:[1,0,0],visible:false}),id);await page.evaluate(()=>window.modeldesk.api('controls',{grid:false}));await page.waitForTimeout(900)}finally{await app.close()}
  ({app,page}=await launch());try{await page.evaluate(p=>window.modeldesk.api('folder',{path:p}),folder);await page.waitForFunction(()=>window.modeldesk.meshCount===2);const restored=await page.evaluate(()=>({controls:window.modeldesk.state.controls,part:window.modeldesk.state.parts[0]}));assert.equal(restored.controls.grid,false);assert.equal(restored.part.visible,false);assert.deepEqual(restored.part.color,[1,0,0]);assert.equal(await page.locator('#gridToggle').isChecked(),false)}finally{await app.close()}
  console.log('Folder project desktop reopen passed.');
 }finally{fs.rmSync(folder,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
