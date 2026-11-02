const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startServer,listFiles,projectFileForFolder}=require('../app/server.cjs');
const stl='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid test';

test('a folder discovers models and restores its own settings on reopen',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'modeldesk-folder-')),nested=path.join(root,'sub'),privateDir=path.join(root,'_modeldesk','Print');fs.mkdirSync(nested);fs.mkdirSync(privateDir,{recursive:true});
 fs.writeFileSync(path.join(root,'a.stl'),stl);fs.writeFileSync(path.join(nested,'b.stl'),stl);fs.writeFileSync(path.join(privateDir,'ignore.stl'),stl);
 assert.deepEqual(listFiles(root).map(p=>path.relative(root,p)),['a.stl','sub/b.stl']);
 const api=async(server,route,body)=>{const response=await fetch(server.url+'/api/'+route,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${server.token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});assert.equal(response.status,200,route);return response.json()};
 let first=await startServer({runtime:false});try{
  let opened=await api(first,'folder',{path:root});assert.equal(opened.state.parts.length,2);assert.equal(opened.state.projectFile,projectFileForFolder(root));
  const firstPart=opened.state.parts.find(p=>p.source===path.join(root,'a.stl'));
  await api(first,'part',{id:firstPart.id,name:'Custom base',visible:false,color:[1,0,0],select:true});
  await api(first,'controls',{grid:false,section:{enabled:true,axis:'z',percent:35}});
  const state=await api(first,'state');
  await api(first,'feedback',{appliedControlsRevision:state.controlsRevision,camera:{position:[100,200,300],target:[0,0,0],up:[0,0,1],zoom:1,halfHeight:100,projection:'orthographic'}});
  await new Promise(resolve=>setTimeout(resolve,900));
  const saved=JSON.parse(fs.readFileSync(projectFileForFolder(root),'utf8'));
  assert.equal(saved.version,2);assert.deepEqual(saved.sources.map(s=>s.path),['a.stl','sub/b.stl']);assert.equal(saved.controls.grid,false);assert.deepEqual(saved.controls.camera.position,[100,200,300]);assert.equal(saved.sources[0].parts[0].name,'Custom base');
  const manual=await api(first,'save',{});assert.equal(manual.path,projectFileForFolder(root));
 }finally{first.close()}
 fs.writeFileSync(path.join(root,'c.stl'),stl);
 const second=await startServer({runtime:false});try{
  const reopened=await api(second,'folder',{path:root});assert.equal(reopened.state.parts.length,3);assert.equal(reopened.state.controls.grid,false);assert.deepEqual(reopened.state.controls.camera.position,[100,200,300]);assert.deepEqual(reopened.state.controls.section,{enabled:true,axis:'z',percent:35,flip:false,caps:true});
  const restored=reopened.state.parts.find(p=>p.source===path.join(root,'a.stl'));assert.equal(restored.name,'Custom base');assert.equal(restored.visible,false);assert.deepEqual(restored.color,[1,0,0]);assert.equal(reopened.state.selection,restored.id);
  const viaProject=await api(second,'project',{path:projectFileForFolder(root)});assert.equal(viaProject.parts.length,3);
 }finally{second.close();fs.rmSync(root,{recursive:true,force:true})}
});
