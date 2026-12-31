const express=require('express'), fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {Worker}=require('node:worker_threads');
const WebSocket=require('ws');
const {execFile}=require('node:child_process');
const {defaults,validateControls}=require('./controls.cjs');
const {validateMaterial}=require('./materials.cjs');
const kicad=require('./kicad.cjs');
const {createAssembly,boardLinks,designKey,bounds}=require('./board-assembly.cjs');
const {boardSlots}=require('./kicad-mesh.cjs');
const {registerRuntime}=require('./runtime.cjs');
const {changeGroup,describeGroups,saveGroups,restoreGroups}=require('./groups.cjs');
const supported=p=>/\.(stl|step|stp)$/i.test(p);
function decode(file,boardPreview=false){return new Promise((resolve,reject)=>{const w=new Worker(path.join(__dirname,'import-worker.cjs'),{workerData:{path:file,boardPreview}});const t=setTimeout(()=>{w.terminate();reject(Error('Import exceeded two minutes'))},120000);w.once('message',r=>{clearTimeout(t);r.error?reject(Error(r.error)):resolve(r)});w.once('error',e=>{clearTimeout(t);reject(e)})})}
function hasTriangles(mesh){const p=mesh?.attributes?.position?.array;const i=mesh?.index?.array;if(!p||p.length<9||p.length%3||i&&i.length<3)return false;for(const value of p)if(!Number.isFinite(value))return false;return true}
const projectFileForFolder=folder=>path.join(folder,'_modeldesk','project.json');
function listFiles(dir){const files=[];function walk(current){for(const entry of fs.readdirSync(current,{withFileTypes:true})){if(entry.name.startsWith('.')||['_modeldesk','node_modules','dist','Print'].includes(entry.name))continue;const file=path.join(current,entry.name);if(entry.isSymbolicLink())continue;if(entry.isDirectory())walk(file);else if(entry.isFile()&&supported(file))files.push(file)}}walk(dir);return files.sort((a,b)=>a.localeCompare(b))}
function insideFolder(root,file){const relative=path.relative(fs.realpathSync(root),fs.realpathSync(file));return relative!==''&&!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)}
function printerHost(value){if(!/^[\w.-]+(?::\d+)?$/.test(value||''))throw Error('Enter a printer IP address or hostname, without a URL');return value}
function printerStatus(host){printerHost(host);return new Promise((resolve,reject)=>{const ws=new WebSocket(`ws://${host.split(':')[0]}:9999`);let timer=setTimeout(()=>{ws.terminate();reject(Error('Printer did not respond on port 9999'))},6000);ws.on('open',()=>ws.send(JSON.stringify({method:'get',params:{}})));ws.on('message',b=>{try{const result=JSON.parse(b.toString());clearTimeout(timer);ws.close();resolve(result)}catch{}});ws.on('error',e=>{clearTimeout(timer);reject(e)})})}
async function startServer({port=0,runtime=true,tabId=null,tabManager=null}={}){
 const app=express(),token=crypto.randomBytes(24).toString('hex'), clients=new Set();
 let state={version:2,name:'Untitled project',folder:null,projectFile:null,sources:[],parts:[],groups:[],selection:null,selectionIds:[],revision:0,dirty:false,lastError:null,importErrors:[],controls:defaults(),controlsRevision:0,viewRequest:0}, geometries=new Map(),busy=new Set(), command=null;
 const assembly=createAssembly({state,geometries,load,emit,changed});
 let rendererReport=null,openingFolder=false,saveTimer=null,lastSavedJSON=null;const shots=new Map();
 let webcam={active:false,devices:[],error:null},build={status:'idle',stage:'',updatedAt:null};const cameraJobs=new Map();
 const publicState=()=>({...state,...assembly.status(),groups:describeGroups(state),tabId,webcam,build,busy:[...busy],command,renderer:rendererReport});
 function emit(){tabManager?.update?.(state);state.revision++;for(const c of clients)c.write(`data: ${JSON.stringify(publicState())}\n\n`)}
 function partByIdOrName(value) {
  const exact = state.parts.find(p => p.id === value);
  if (exact) return exact;
  const matches = state.parts.filter(p => p.name === value);
  if (matches.length > 1) throw Error('Ambiguous part name. Use a part ID from modeldesk list.');
  return matches[0];
 }
 function savedControls(){const controls=structuredClone(state.controls);if(rendererReport?.appliedControlsRevision===state.controlsRevision&&rendererReport?.camera){const {projection,...camera}=rendererReport.camera;controls.camera=camera}return controls}
 function folderProjectData(){const root=state.folder;return {version:2,name:state.name,...assembly.save(),groups:saveGroups(state,root),controls:savedControls(),selection:state.selectionIds.map(id=>{const part=state.parts.find(p=>p.id===id);return part?{source:path.relative(root,part.source),index:Number(part.id.split('-').at(-1))}:null}).filter(Boolean),sources:state.sources.map(source=>({path:path.relative(root,source.path),parts:state.parts.filter(p=>p.source===source.path).map(p=>({index:Number(p.id.split('-').at(-1)),boardKey:p.boardKey,name:p.name,visible:p.visible,removed:p.removed,color:p.color,material:p.material||null}))}))}}
 function saveFolderProject(){if(!state.folder||openingFolder||busy.size)return null;const file=projectFileForFolder(state.folder),json=JSON.stringify(folderProjectData(),null,2);if(json!==lastSavedJSON){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',json);fs.renameSync(file+'.tmp',file);lastSavedJSON=json}state.projectFile=file;state.dirty=false;return file}
 function queueAutoSave(){if(closed||!state.folder||openingFolder||state.projectFile!==projectFileForFolder(state.folder))return;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(busy.size){queueAutoSave();return}try{const wasDirty=state.dirty,previous=lastSavedJSON;saveFolderProject();if(wasDirty||lastSavedJSON!==previous)emit()}catch(e){state.lastError=`Could not save project: ${e.message}`;emit()}},600);saveTimer.unref()}
 function changed(){state.dirty=true;emit();queueAutoSave()}
 async function load(file,reload=false,preview=false,boardPreview=null,priorParts=[],boardId){file=path.resolve(file);if(!supported(file))throw Error('Choose a STEP or STL file');if(busy.has(file))throw Error('This file is already importing');busy.add(file);state.lastError=null;emit();try{
 const result=await decode(boardPreview||file,!!boardPreview);if(closed)throw Error('Tab closed');if(!result.meshes?.length)throw Error('No solid meshes found');if(!result.meshes.some(hasTriangles))throw Error('The importer produced no triangles from this file. Try separately exported STL parts or a re-exported STEP file.');const key=crypto.createHash('sha1').update(file).digest('hex').slice(0,12);
 const old=new Map(state.parts.filter(p=>p.source===file).map(p=>[p.id,p]));state.parts=state.parts.filter(p=>p.source!==file);for(const id of old.keys())geometries.delete(id);
 const groups=new Map();function walk(n,trail=[]){const names=[...trail,n.name].filter(Boolean);for(const i of n.meshes||[])groups.set(i,names);for(const c of n.children||[])walk(c,names)}walk(result.root);
 const slots=boardPreview ? boardSlots(result.meshes,old.size ? [...old.values()].map(p=>({boardKey:p.boardKey,index:Number(p.id.split('-').at(-1))})) : priorParts) : null;
 result.meshes.forEach((m,i)=>{if(!hasTriangles(m))return;const id=`${key}-${slots?.[i]??i}`,prev=old.get(id),box=bounds(m);if(!box.min.every(Number.isFinite))return;
 const part={id,source:file,boardId,boardKey:m.boardKey,name:(!preview&&prev?.name)||m.name||groups.get(i)?.at(-1)||`Body ${i+1}`,group:groups.get(i)||[],visible:prev?.visible??true,removed:prev?.removed??false,color:prev?.color||m.color||[0.47,0.68,0.59],material:prev?.material||null,bounds:box,triangles:(m.index?.array.length||m.attributes.position.array.length/3)/3};state.parts.push(part);geometries.set(id,m)});
 const stat=fs.statSync(file);state.sources=state.sources.filter(s=>s.path!==file);state.sources.push({path:file,boardId,mtime:stat.mtimeMs,size:stat.size});if((!reload||preview)&&!state.folder)state.name=path.basename(file);if(!boardId)changed();
 }catch(e){state.lastError=`${path.basename(file)}: ${e.message}`;emit();throw e}finally{busy.delete(file);if(!boardId)emit();queueAutoSave()}return publicState()}
 async function openFolder(folder,explicit){if(busy.size||assembly.busy()||openingFolder)throw Error('Wait for imports to finish');folder=path.resolve(folder);if(!fs.statSync(folder).isDirectory())throw Error('Choose a folder');const projectFile=projectFileForFolder(folder);let saved=null;if(fs.existsSync(projectFile)){saved=JSON.parse(fs.readFileSync(projectFile,'utf8'));if(saved.version!==2||!Array.isArray(saved.sources))throw Error('Invalid _modeldesk/project.json')}
 const links=boardLinks(folder,saved,explicit);
 const embedded=new Set(links.flatMap(link=>[...kicad.modelFiles(link.source)]));
 const files=listFiles(folder).filter(file=>!embedded.has(file));
 tabManager?.claim?.(fs.realpathSync(folder));assembly.close();const prior=new Map((saved?.sources||[]).map(s=>[s.path,s]));clearTimeout(saveTimer);openingFolder=true;lastSavedJSON=null;state.parts=[];state.sources=[];state.groups=[];geometries.clear();state.selection=null;state.selectionIds=[];state.folder=folder;state.projectFile=projectFile;state.name=saved?.name||path.basename(folder);state.controls=validateControls(saved?.controls||{},defaults());state.controlsRevision++;state.importErrors=[];state.lastError=null;emit();try{for(const file of files){if(closed)throw Error('Tab closed');try{await load(file);const settings=prior.get(path.relative(folder,file));for(const setting of settings?.parts||[]){const part=state.parts.find(p=>p.source===file&&Number(p.id.split('-').at(-1))===setting.index);if(part)Object.assign(part,{name:setting.name,visible:setting.visible,removed:setting.removed,color:setting.color,material:validateMaterial(setting.material)})}}catch(e){state.importErrors.push({path:file,error:e.message})}}

 if (!links.length && saved?.kicadBoards) assembly.restoreEmpty();
 for (const link of links) {
  if (closed) break;
  const {source}=link;
  try {
   await assembly.attach(link,prior);
   const output=assembly.current().state.step;
   if(output)for(const part of state.parts.filter(p=>p.source===output)){
    const pref=prior.get(path.relative(folder,output))?.parts?.find(v=>v.index===Number(part.id.split('-').at(-1)));
    if(pref){
     const legacy=part.boardKey&&!pref.boardKey;
     // Old STEP saves persisted the fallback mint even when no color was chosen.
     const defaultTint=legacy&&String(pref.color)==='0.47,0.68,0.59';
     const defaultName=legacy&&part.name.endsWith(' · '+pref.name);
     Object.assign(part,{name:defaultName?part.name:pref.name,visible:pref.visible,removed:pref.removed,
       color:defaultTint?part.color:pref.color,material:validateMaterial(pref.material)});
    }
   }
  }catch(error){state.importErrors.push({path:source,error:error.message})}
 }
 state.groups=restoreGroups(saved?.groups,state,folder);
 assembly.groups();
 const active=assembly.list().find(({state:b})=>explicit ? designKey(b.source)===designKey(explicit) : b.id===saved?.activeBoardId);
 if(active)assembly.activate(active.state.id,saved?.kicadView ?? active.state.view);
 for(const entry of saved?.selection||[]){const source=path.resolve(folder,entry.source),part=state.parts.find(p=>p.source===source&&Number(p.id.split('-').at(-1))===entry.index);if(part)state.selectionIds.push(part.id)}state.selection=state.selectionIds.at(-1)||null;state.lastError=state.importErrors.length?`${state.importErrors.length} model file${state.importErrors.length===1?'':'s'} could not be imported`:null;state.dirty=false;emit()}finally{openingFolder=false}if(!closed)saveFolderProject();return {files,state:publicState()}}
 app.use((req,res,next)=>{if(req.headers.host&&!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host))return res.sendStatus(403);next()});
 app.use(express.json({limit:'24mb'}));
 app.use('/api',(req,res,next)=>{if(req.headers.authorization!==`Bearer ${token}`&&!(req.path==='/events'&&req.query.token===token))return res.sendStatus(401);next()});
 const route=(method,url,fn)=>app[method](url,async(req,res)=>{try{res.json(await fn(req.body,req))}catch(e){res.status(400).json({error:e.message})}});
 route('get','/api/state',()=>publicState());
 route('post','/api/kicad/open',async b=>{
  const source=kicad.project(b.path);
  return openFolder(path.dirname(source),source);
 });
 route('post','/api/kicad/link',async b=>{
  if(openingFolder||busy.size||assembly.busy())throw Error('Wait for board imports and checks to finish');
  await assembly.attach({source:kicad.project(b.path)});
  changed();
  return publicState();
 });
 route('get','/api/kicad/list',()=>assembly.status());
 route('post','/api/kicad/select',b=>{
  if(!b.id)throw Error('Provide a board ID');
  if(openingFolder)throw Error('Wait for imports to finish');
  assembly.activate(b.id);
  changed();
  return publicState();
 });
 route('post','/api/kicad/unlink',b=>{
  if(!b.id)throw Error('Provide a board ID');
  if(openingFolder||busy.size)throw Error('Wait for imports to finish');
  assembly.unlink(b.id);
  return publicState();
 });
 route('post','/api/kicad/place',b=>{
  const {state:board}=assembly.current(b.id);
  if(openingFolder||board.syncing)throw Error('Wait for board import to finish');
  assembly.transform(board,b.position,b.rotation);
  changed();
  return publicState();
 });
 route('get','/api/kicad/reports',(_,req)=>assembly.current(req.query.id).reports());
 route('get','/api/kicad/status',(_,req)=>assembly.current(req.query.id).state);
 route('get','/api/kicad/drawing/:view/:index',(_,req)=>assembly.current(req.query.id).drawing(req.params.view,Number(req.params.index)));
 route('post','/api/kicad/check',b=>assembly.current(b.id).check(b.kind));
 route('post','/api/kicad/view',b=>{assembly.current().view(b.view);queueAutoSave();return publicState()});
 route('post','/api/kicad/refresh',async b=>{await assembly.current(b.id).refresh();return publicState()});
 route('post','/api/kicad/origin',async b=>{await assembly.current(b.id).origin(b.x,b.y);queueAutoSave();return publicState()});
 if(tabManager){route('get','/api/tabs',()=>tabManager.list());route('post','/api/tabs/new',b=>tabManager.create(b));route('post','/api/tabs/focus',b=>tabManager.focus(b.id));route('post','/api/tabs/close',b=>tabManager.close(b.id));}
 route('post','/api/webcam/report',b=>{webcam={...b,updatedAt:Date.now()};return {ok:true}});
 route('get','/api/webcam/status',()=>webcam);
 route('post','/api/webcam',b=>{
  if(!['on','off','devices','capture'].includes(b.action))throw Error('Use on, off, devices or capture');
  if(cameraJobs.size)throw Error('A camera request is already running');
  if(b.action==='capture'&&b.path&&!/\.png$/i.test(b.path))throw Error('Camera capture requires a .png path');
  const id=crypto.randomUUID();return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{cameraJobs.delete(id);reject(Error('Camera did not respond; check ModelDesk and camera permission'))},30000);
   cameraJobs.set(id,{resolve,reject,timer,path:b.path});
   for(const c of clients)c.write(`event: webcam\ndata: ${JSON.stringify({...b,id})}\n\n`);
  });
 });
 route('post','/api/webcam/result',b=>{
  const job=cameraJobs.get(b.id);if(!job)throw Error('Camera request expired');cameraJobs.delete(b.id);clearTimeout(job.timer);
  if(b.error){job.reject(Error(b.error));return {ok:true}}
  try{let file=null;if(b.png){if(!b.png.startsWith('data:image/png;base64,'))throw Error('Expected PNG');const root=state.folder||path.dirname(state.sources[0]?.path||path.join(os.homedir(),'Documents','ModelDesk','model.step'));file=job.path?path.resolve(job.path):path.join(root,'_modeldesk','References',`camera-${Date.now()}.png`);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(b.png.split(',')[1],'base64'))}job.resolve({ok:true,...b.result,...(file?{path:file}:{} )});return {ok:true}}catch(e){job.reject(e);throw e}
 });
 route('post','/api/build',async b=>{
  if(!['working','complete','error','idle'].includes(b.status))throw Error('Invalid build status');
  const file=b.path?path.resolve(b.path):null;
  if(file&&state.folder&&!insideFolder(state.folder,file))throw Error('Preview must be inside the current project folder');
  if(file&&busy.has(file))throw Error('This preview is already importing');
  if(file&&state.sources.some(s=>s.path===file&&s.boardId))throw Error('Use KiCad refresh for linked boards');
  build={status:file?'working':b.status,stage:String(b.stage||'').slice(0,500),updatedAt:Date.now(),path:file};
  if(file){
   try{
    await load(file,true,true);
    build={...build,status:b.status,updatedAt:Date.now()};
   }catch(e){build={...build,status:'error',stage:e.message};emit();throw e}
  }
  emit();
  return {ok:true,build,revision:state.revision};
 });

 app.get('/api/events',(req,res)=>{res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();clients.add(res);res.write(`data: ${JSON.stringify(publicState())}\n\n`);req.on('close',()=>clients.delete(res))});
 route('get','/api/mesh/:id',(_,req)=>{const g=geometries.get(req.params.id);if(!g)throw Error('Part not found');return g});
 route('post','/api/open',async b=>{if(b.replace&&(openingFolder||assembly.busy()))throw Error('Wait for board imports to finish');const file=path.resolve(b.path);if(state.sources.some(s=>s.path===file&&s.boardId))throw Error('Use KiCad refresh for linked boards');if(state.folder&&!b.replace&&!insideFolder(state.folder,file))throw Error('Model is outside the open project folder; use Open Folder or --replace');await load(file);if(b.replace){assembly.close();tabManager?.claim?.(null);clearTimeout(saveTimer);state.sources=state.sources.filter(s=>s.path===file);state.parts=state.parts.filter(p=>p.source===file);const kept=new Set(state.parts.map(p=>p.id));for(const id of geometries.keys())if(!kept.has(id))geometries.delete(id);state.selection=null;state.selectionIds=[];state.projectFile=null;state.folder=null;state.groups=[];state.importErrors=[];state.name=path.basename(file);changed()}return publicState()});
 route('post','/api/folder',async b=>openFolder(b.path));
 route('get','/api/files',()=>({files:state.folder?listFiles(state.folder):[]}));
 route('post','/api/reveal-folder',async()=>{if(!state.folder)throw Error('Open a project folder first');if(!fs.statSync(state.folder).isDirectory())throw Error('Project folder is missing');await new Promise((resolve,reject)=>execFile('/usr/bin/open',[state.folder],{timeout:10000},e=>e?reject(Error(`Finder could not open the folder: ${e.message}`)):resolve()));return {opened:true,path:state.folder}});
 route('post','/api/part',b=>{const p=partByIdOrName(b.id);if(!p)throw Error('Part not found');for(const k of ['visible','removed'])if(typeof b[k]==='boolean')p[k]=b[k];if(typeof b.name==='string')p.name=b.name;if(b.color!==undefined){if(!Array.isArray(b.color)||b.color.length!==3||!b.color.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1))throw Error('Color must be three numbers from 0 to 1');p.color=b.color;}if(b.select){state.selectionIds=b.append?(state.selectionIds.includes(p.id)?state.selectionIds.filter(id=>id!==p.id):[...state.selectionIds,p.id]):[p.id];state.selection=state.selectionIds.at(-1)||null}changed();return publicState()});
 route('get','/api/groups',()=>({groups:describeGroups(state)}));
 route('post','/api/group',b=>{if(busy.size)throw Error('Wait for imports to finish');const group=changeGroup(state,b);changed();return {group:describeGroups(state).find(g=>g.id===group.id)||null,revision:state.revision}});
 route('post','/api/material',b=>{const parts=Array.isArray(b.ids)?b.ids.map(id=>{const matches=state.parts.filter(p=>p.id===id||p.name===id);if(matches.length!==1)throw Error('Part not found or ambiguous');return matches[0]}):[];if(!parts.length)throw Error('Provide material part IDs');const material=validateMaterial(b.material);for(const p of parts)p.material=structuredClone(material);changed();return publicState()});
 route('post','/api/color-all',async()=>{const {Color}=await import('three');const palette=['#8bd3b5','#e9ac73','#83b9ef','#d99bdd','#ead875','#89d6df','#e7959b','#a8b5eb','#a5ce80','#d8bca5'];state.parts.filter(p=>!p.removed).forEach((p,i)=>p.color=new Color(palette[i%palette.length]).toArray());changed();return publicState()});
 route('post','/api/show-all',()=>{state.parts.forEach(p=>{p.visible=true;p.removed=false});changed();return publicState()});
 route('post','/api/isolate',b=>{const part=partByIdOrName(b.id);if(!part)throw Error('Select a part first');state.parts.forEach(p=>p.visible=p.id===part.id);changed();return publicState()});
 route('post','/api/view',b=>{state.controls=validateControls(b,state.controls);state.controlsRevision++;if('view'in b)state.viewRequest++;changed();return {ok:true,controlsRevision:state.controlsRevision}});
 route('post','/api/controls',b=>{state.controls=validateControls(b,state.controls);state.controlsRevision++;if('view'in b)state.viewRequest++;changed();return {ok:true,controls:state.controls,controlsRevision:state.controlsRevision}});
 route('post','/api/feedback',b=>{
  // Concurrent renderer posts can arrive out of order. Never roll confirmation back.
  if(rendererReport && (b.appliedRevision < rendererReport.appliedRevision ||
    (b.appliedRevision === rendererReport.appliedRevision && b.renderedAt < rendererReport.renderedAt))) return {ok:true,ignored:true};
  rendererReport={...b,lastSeen:Date.now()};queueAutoSave();return {ok:true};
 });
 route('post','/api/snapshot',async b=>{if(shots.size)throw Error('A snapshot is already in progress');if(!b.path)throw Error('Provide a PNG output path');const id=crypto.randomUUID();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{shots.delete(id);reject(Error('Viewer did not return a snapshot within 15 seconds'))},15000);shots.set(id,{file:path.resolve(b.path),resolve,reject,timer});command={snapshot:id,nonce:Date.now()};emit()})});
 route('post','/api/snapshot-result',b=>{const job=shots.get(b.id);if(!job)throw Error('Unknown snapshot');try{if(!b.png?.startsWith('data:image/png;base64,'))throw Error('Expected a PNG image');fs.writeFileSync(job.file,Buffer.from(b.png.split(',')[1],'base64'));clearTimeout(job.timer);shots.delete(b.id);job.resolve({path:job.file,renderer:rendererReport});return {ok:true}}catch(e){clearTimeout(job.timer);shots.delete(b.id);job.reject(e);throw e}});
 route('post','/api/print-part',async b=>{const part=partByIdOrName(b.id);if(!part||part.removed)throw Error('Part not found');const mesh=geometries.get(part.id);if(!mesh)throw Error('Part geometry not ready');const vertices=mesh.attributes.position.array,indices=mesh.index?.array;const count=indices?indices.length/3:vertices.length/9;if(count>3000000)throw Error('Part is too large to export');const bytes=Buffer.alloc(84+50*count);bytes.write('ModelDesk exported part: '+part.name,0,80,'ascii');bytes.writeUInt32LE(count,80);const offset=[(part.bounds.min[0]+part.bounds.max[0])/2,(part.bounds.min[1]+part.bounds.max[1])/2,part.bounds.min[2]];const point=(i)=>[vertices[i*3]-offset[0],vertices[i*3+1]-offset[1],vertices[i*3+2]-offset[2]];for(let t=0;t<count;t++){const pts=[0,1,2].map(j=>point(indices?indices[t*3+j]:t*3+j)),a=pts[0],u=pts[1].map((x,j)=>x-a[j]),v=pts[2].map((x,j)=>x-a[j]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;let o=84+t*50;for(const x of n)bytes.writeFloatLE(x/len,o),o+=4;for(const vertex of pts)for(const x of vertex)bytes.writeFloatLE(x,o),o+=4}const dir=path.join(state.projectFile?path.dirname(state.projectFile):state.folder||path.join(os.homedir(),'Documents','ModelDesk'),'Print');fs.mkdirSync(dir,{recursive:true});const safe=part.name.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,70)||'part';const file=path.join(dir,`${safe}_${part.id}.stl`);fs.writeFileSync(file,bytes);if(b.open!==false){const appPath='/Applications/Creality Print.app';if(!fs.existsSync(appPath))throw Error('STL saved, but Creality Print is not installed in Applications');await new Promise((resolve,reject)=>execFile('/usr/bin/osascript',['-e',fs.readFileSync(path.join(__dirname,'creality-import.applescript'),'utf8'),file],{timeout:20000},e=>e?reject(Error('STL saved, but Creality Print could not import it: '+e.message)):resolve()))}return {path:file,part:part.name,triangles:count,imported:b.open!==false,started:false}});
 route('post','/api/reload',async()=>{for(const s of [...state.sources]){
  if(!s.boardId)await load(s.path,true);
 }
 for(const b of assembly.list())await b.refresh();
 return publicState()});
 route('post','/api/save',b=>{if(busy.size)throw Error('Wait for imports to finish');if(state.folder&&(!b.path||path.resolve(b.path)===projectFileForFolder(state.folder))){const file=saveFolderProject();emit();return {path:file}}const file=path.resolve(b.path||state.projectFile||path.join(os.homedir(),'project.modeldesk.json'));const saved={version:1,name:state.name,groups:saveGroups(state,path.dirname(file)),controls:savedControls(),folder:state.folder?path.relative(path.dirname(file),state.folder):null,sources:state.sources.map(s=>({path:path.relative(path.dirname(file),s.path),parts:state.parts.filter(p=>p.source===s.path).map(p=>({index:Number(p.id.split('-').at(-1)),boardKey:p.boardKey,name:p.name,visible:p.visible,removed:p.removed,color:p.color,material:p.material||null}))}))};fs.writeFileSync(file+'.tmp',JSON.stringify(saved,null,2));fs.renameSync(file+'.tmp',file);if(!state.folder)state.projectFile=file;state.dirty=false;emit();return {path:file}});
 route('post','/api/project',async b=>{if(busy.size||assembly.busy()||openingFolder)throw Error('Wait for imports to finish');const file=path.resolve(b.path);if(fs.statSync(file).isDirectory())return (await openFolder(file)).state;const s=JSON.parse(fs.readFileSync(file,'utf8'));if(s.version===2&&path.basename(path.dirname(file))==='_modeldesk')return (await openFolder(path.dirname(path.dirname(file)))).state;if(s.version!==1||!Array.isArray(s.sources))throw Error('Not a ModelDesk project');tabManager?.claim?.(s.folder===null?fs.realpathSync(file):fs.realpathSync(path.resolve(path.dirname(file),s.folder||'.')));assembly.close();clearTimeout(saveTimer);state.parts=[];state.sources=[];state.groups=[];geometries.clear();state.selection=null;state.selectionIds=[];state.name=s.name;state.controls=validateControls(s.controls||{},defaults());state.controlsRevision++;state.folder=s.folder===null?null:path.resolve(path.dirname(file),s.folder||'.');state.projectFile=file;state.importErrors=[];for(const source of s.sources){const p=path.resolve(path.dirname(file),source.path);await load(p);for(const saved of source.parts||[]){const part=state.parts.find(x=>x.source===p&&Number(x.id.split('-').at(-1))===saved.index);if(part)Object.assign(part,{name:saved.name,visible:saved.visible,removed:saved.removed,color:saved.color,material:validateMaterial(saved.material)})}}state.groups=restoreGroups(s.groups,state,path.dirname(file));state.projectFile=file;state.dirty=false;emit();return publicState()});
 route('post','/api/printer/status',b=>printerStatus(b.host));
 route('post','/api/printer/upload',async b=>{printerHost(b.host);if(!/\.gcode$/i.test(b.path))throw Error('Select sliced .gcode, not a model or 3MF');const file=path.resolve(b.path),name=path.basename(file).replace(/[^a-zA-Z0-9_.-]/g,'_');if(fs.statSync(file).size>200*1024*1024)throw Error('G-code exceeds 200 MB');const form=new FormData();form.append('file',new Blob([fs.readFileSync(file)]),name);form.append('path','');const response=await fetch(`http://${b.host}/upload/${encodeURIComponent(name)}`,{method:'POST',body:form,signal:AbortSignal.timeout(120000)});const reply=await response.text();if(!response.ok)throw Error(`Printer rejected upload: HTTP ${response.status}`);return {uploaded:true,name,reply:reply.slice(0,1000),started:false}});
 app.use('/vendor/three',express.static(path.join(__dirname,'../node_modules/three')));app.use(express.static(path.join(__dirname,'ui')));
 const server=await new Promise(resolve=>{const s=app.listen(port,'127.0.0.1',()=>resolve(s))});const address=`http://127.0.0.1:${server.address().port}`;
 let closed=false;const unregister=runtime?registerRuntime({id:tabId||'server-'+server.address().port,url:address,token,pid:process.pid}):()=>{};
 const observed=new Map();const timer=setInterval(()=>{for(const source of state.sources){if(busy.has(source.path)||source.boardId)continue;try{const st=fs.statSync(source.path),stamp=`${st.mtimeMs}:${st.size}`;if(st.mtimeMs===source.mtime&&st.size===source.size){observed.delete(source.path);continue}const previous=observed.get(source.path);if(previous?.stamp!==stamp){observed.set(source.path,{stamp,at:Date.now()});continue}if(Date.now()-previous.at<600)continue;observed.delete(source.path);load(source.path,true).catch(()=>{})}catch{}}},400);timer.unref();
 return {url:address,token,app,load,getState:publicState,close:()=>{if(closed)return;closed=true;clearInterval(timer);clearTimeout(saveTimer);if(state.folder&&!openingFolder&&!busy.size)try{saveFolderProject()}catch{}assembly.close();for(const job of shots.values()){clearTimeout(job.timer);job.reject(Error('Viewer closed'))}shots.clear();for(const job of cameraJobs.values()){clearTimeout(job.timer);job.reject(Error('Viewer closed'))}cameraJobs.clear();clients.forEach(c=>c.end());server.close();unregister();}};
}
module.exports={startServer,decode,listFiles,printerStatus,hasTriangles,projectFileForFolder};
if(require.main===module)startServer({port:Number(process.env.MODELDESK_PORT)||0}).then(s=>console.log('ModelDesk running on '+s.url));
