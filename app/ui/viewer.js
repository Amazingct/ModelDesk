import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {measurePoints} from './measurement-math.mjs';
const $=id=>document.getElementById(id),token=location.hash.slice(1);let state={parts:[],sources:[]},selected=null,selectedIds=new Set(),lastCommand=0,measuring=false,points=[],loadedSources=new Map(),updating=false,pending=null;
const meshes=new Map(),scene=new THREE.Scene(),container=$('viewport'),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:true,stencil:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.localClippingEnabled=true;container.appendChild(renderer.domElement);renderer.outputColorSpace=THREE.SRGBColorSpace;
let camera=new THREE.OrthographicCamera(-150,150,150,-150,.1,100000);camera.up.set(0,0,1);camera.position.set(300,-450,320);let controls;let renderDirty=true;let lastFolder=null;let appliedControlsRevision=-1,appliedRevision=-1,feedbackTimer,viewError=null,lastRenderedAt=0;const capHelpers=[];
function makeControls(target=new THREE.Vector3()){controls?.dispose();controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(target);controls.enableDamping=true;controls.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.PAN};controls.addEventListener('change',()=>{renderDirty=true;scheduleFeedback()});controls.update()}
makeControls();renderer.domElement.addEventListener('pointerdown',e=>{if(e.button===1)controls.mouseButtons.MIDDLE=e.shiftKey?THREE.MOUSE.ROTATE:THREE.MOUSE.PAN},{capture:true});
scene.add(new THREE.HemisphereLight(0xf3f6ff,0x344457,2.3));const light=new THREE.DirectionalLight(0xffffff,3.2);light.position.set(100,-150,400);scene.add(light);const fill=new THREE.DirectionalLight(0x94c5ff,1.2);fill.position.set(-200,100,30);scene.add(fill);
const grid=new THREE.GridHelper(1000,100,0x52627a,0x344052);grid.rotation.x=Math.PI/2;grid.position.z=-.2;grid.material.transparent=true;grid.material.opacity=.32;scene.add(grid);const axes=new THREE.AxesHelper(35);scene.add(axes);const markers=new THREE.Group();scene.add(markers);let selectionBoxes=[];
const clip=new THREE.Plane(new THREE.Vector3(0,0,-1),100);
async function api(url,data){const r=await fetch('/api/'+url,{method:data===undefined?'GET':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error||r.statusText);return v}
function ask(title,value=''){return new Promise(resolve=>{$('dialogTitle').textContent=title;$('dialogInput').value=value;$('textDialog').showModal();$('dialogInput').focus();$('textDialog').onclose=()=>resolve($('textDialog').returnValue==='ok'?$('dialogInput').value:null)})}
function fail(e){viewError=e.message;$('status').textContent=e.message;console.error(e);scheduleFeedback()}
function action(id,fn){$(id).onclick=()=>Promise.resolve().then(fn).catch(fail)}
async function choose(kind){if(window.desktop)return window.desktop.choose(kind);const p=await ask(`Enter the absolute ${kind} path`);return p?[p]:null}
async function openModels(){const paths=await choose('model');if(paths)for(const path of paths)await api('open',{path})}
action('open',openModels);action('emptyOpen',openModels);action('folder',async()=>{const p=await choose('folder');if(!p)return;const r=await api('folder',{path:p[0]});showFiles(r.files)});action('project',async()=>{const p=await choose('project');if(p)await api('project',{path:p[0]})});action('save',async()=>{if(state.folder){const result=await api('save',{});$('status').textContent=`Project saved in ${result.path}`;return}let p=state.projectFile;if(!p){p=await choose('save');if(Array.isArray(p))p=p[0]}if(p){await api('save',{path:p});$('status').textContent='Project saved'}});
action('revealFolder',async()=>{const result=await api('reveal-folder',{});$('status').textContent=`Opened ${result.path} in Finder`});
function showFiles(files){$('files').replaceChildren();for(const p of files){const b=document.createElement('button');b.textContent=state.folder?p.replace(state.folder+'/',''):p;b.onclick=()=>api('open',{path:p}).catch(fail);$('files').appendChild(b)}}
function bounds(visible=true){const b=new THREE.Box3();for(const m of meshes.values())if(!visible||m.visible)b.expandByObject(m);return b}
function fit(){const b=bounds();if(b.isEmpty())return;const center=b.getCenter(new THREE.Vector3()),size=b.getSize(new THREE.Vector3()),radius=Math.max(size.length()/2,1),aspect=container.clientWidth/container.clientHeight;const dir=camera.position.clone().sub(controls.target).normalize();camera.position.copy(center).addScaledVector(dir,radius*3);controls.target.copy(center);if(camera.isOrthographicCamera){const half=radius*1.3;camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.zoom=1}camera.near=Math.max(radius/10000,.001);camera.far=radius*100+1000;camera.updateProjectionMatrix();controls.update();inspect()}
function view(name){const dirs={iso:[1,-1,0.85],front:[0,-1,0],top:[0,0,1],right:[1,0,0],back:[0,1,0],left:[-1,0,0],bottom:[0,0,-1]};const d=dirs[name]||dirs.iso;camera.up.set(0,0,1);if(name==='top'||name==='bottom')camera.up.set(0,1,0);camera.position.copy(controls.target).add(new THREE.Vector3(...d).normalize().multiplyScalar(500));fit()}
const changeControls=data=>api('controls',data);
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>changeControls({view:b.dataset.view}).catch(fail);action('fit',()=>changeControls({view:'fit'}));
function projection(value){if((value==='orthographic')===!!camera.isOrthographicCamera)return;const pos=camera.position.clone(),target=controls.target.clone(),up=camera.up.clone();camera=value==='perspective'?new THREE.PerspectiveCamera(40,container.clientWidth/container.clientHeight,.1,100000):new THREE.OrthographicCamera(-150,150,150,-150,.1,100000);camera.position.copy(pos);camera.up.copy(up);makeControls(target);fit()}
action('projection',()=>changeControls({projection:camera.isOrthographicCamera?'perspective':'orthographic'}));
function renderView(){renderDimensions();renderer.render(scene,camera);lastRenderedAt=Date.now()}
async function snapshotPng(){renderView();const overlay=$('dimensionOverlay');if(!overlay.querySelector('.dim-label'))return renderer.domElement.toDataURL('image/png');const w=container.clientWidth,h=container.clientHeight,copy=overlay.cloneNode(true);copy.setAttribute('xmlns','http://www.w3.org/2000/svg');copy.setAttribute('width',w);copy.setAttribute('height',h);const style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent='.dim-line,.dim-extension{stroke:#a8c7ff;stroke-width:1.5}.dim-extension{opacity:.48;stroke-dasharray:3 3}.dim-label{fill:#e8f0ff;font:bold 12px sans-serif;paint-order:stroke;stroke:#202630;stroke-width:5;stroke-linejoin:round}.dim-dot{fill:#a8c7ff}';copy.prepend(style);const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Could not render dimension labels in snapshot'));img.src=url});const canvas=document.createElement('canvas');canvas.width=renderer.domElement.width;canvas.height=renderer.domElement.height;const ctx=canvas.getContext('2d');ctx.drawImage(renderer.domElement,0,0);ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png')}}
function renderDimensions(){const overlay=$('dimensionOverlay');overlay.replaceChildren();if(!state.controls?.dimensions||selectedIds.size!==1)return;const m=meshes.get(selected);if(!m?.visible)return;const b=new THREE.Box3().setFromObject(m),size=b.getSize(new THREE.Vector3());if(b.isEmpty())return;const center=b.getCenter(new THREE.Vector3()),near={x:camera.position.x>=center.x?b.max.x:b.min.x,y:camera.position.y>=center.y?b.max.y:b.min.y,z:camera.position.z>=center.z?b.max.z:b.min.z},w=container.clientWidth,h=container.clientHeight;overlay.setAttribute('viewBox',`0 0 ${w} ${h}`);const screen=v=>{const p=v.clone().project(camera);return {x:(p.x+1)*w/2,y:(1-p.y)*h/2,behind:p.z>1||p.z< -1}},svg=(tag,attrs)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attrs))el.setAttribute(key,value);overlay.appendChild(el);return el},midScreen=screen(center);
 for(const axis of ['x','y','z']){if(size[axis]<.01)continue;const a=new THREE.Vector3(near.x,near.y,near.z),z=a.clone();a[axis]=b.min[axis];z[axis]=b.max[axis];const p=screen(a),q=screen(z);if(p.behind||q.behind)continue;const mid={x:(p.x+q.x)/2,y:(p.y+q.y)/2},away={x:mid.x-midScreen.x,y:mid.y-midScreen.y};let len=Math.hypot(away.x,away.y);if(len<4){away.x=axis==='z'?1:0;away.y=axis==='z'?0:1;len=1}const offset={x:away.x/len*22,y:away.y/len*22},p2={x:p.x+offset.x,y:p.y+offset.y},q2={x:q.x+offset.x,y:q.y+offset.y};for(const [start,end]of [[p,p2],[q,q2]])svg('line',{class:'dim-extension',x1:start.x,y1:start.y,x2:end.x,y2:end.y});svg('line',{class:'dim-line',x1:p2.x,y1:p2.y,x2:q2.x,y2:q2.y});for(const point of [p2,q2])svg('circle',{class:'dim-dot',cx:point.x,cy:point.y,r:2.5});const label=svg('text',{class:'dim-label',x:mid.x+offset.x*1.55,y:mid.y+offset.y*1.55,'text-anchor':'middle','dominant-baseline':'middle'});label.textContent=`${axis.toUpperCase()} ${size[axis].toFixed(2)} mm`}}
function partInView(p){const m=meshes.get(p.id);if(!m)return {inCameraFrustum:false,sectionStatus:'unknown'};const box=new THREE.Box3().setFromObject(m);const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));let sectionStatus='uncut';if(state.controls?.section.enabled){const axis=state.controls.section.axis,low=box.min[axis]*clip.normal[axis]+clip.constant,high=box.max[axis]*clip.normal[axis]+clip.constant;sectionStatus=Math.max(low,high)<0?'fully-clipped':Math.min(low,high)<0?'intersects':'uncut'}return {inCameraFrustum:m.visible&&frustum.intersectsBox(box),sectionStatus}}
function cameraState(){return {position:camera.position.toArray(),target:controls.target.toArray(),up:camera.up.toArray(),zoom:camera.zoom,halfHeight:camera.isOrthographicCamera?camera.top:undefined}}
function feedback(){const c=state.controls||{},section=c.section||{},b=assemblyBounds(),measurementPoints=points.map(p=>p.toArray());let measurement=null;try{if(points.length===(c.measurementKind==='distance'?2:3))measurement={points:measurementPoints,...measurePoints(c.measurementKind||'distance',measurementPoints)}}catch(e){measurement={points:measurementPoints,error:e.message}}return {drawing:window.drawingStatus||null,ready:!updating&&!state.busy?.length&&!viewError,appliedRevision,appliedControlsRevision,error:viewError,camera:{...cameraState(),projection:camera.isOrthographicCamera?'orthographic':'perspective'},viewport:{width:container.clientWidth,height:container.clientHeight},grid:grid.visible,axes:axes.visible,edges:!!c.edges,dimensions:!!c.dimensions,explode:c.explode||0,section:{...section,coordinateMm:section.enabled&&!b.isEmpty()?b.min[section.axis]+(b.max[section.axis]-b.min[section.axis])*section.percent/100:null,normal:clip.normal.toArray(),planeConstant:clip.constant},selection:selected,selectionIds:[...selectedIds],groups:(state.groups||[]).map(g=>({...g,visibleCount:g.partIds.filter(id=>meshes.get(id)?.visible).length})),parts:state.parts.map(p=>({id:p.id,boardId:p.boardId,name:p.name,triangles:p.triangles,visible:!!meshes.get(p.id)?.visible,removed:p.removed,...partInView(p),bounds:p.bounds,color:'#'+new THREE.Color(...p.color).getHexString(),material:{vertexColors:!!meshes.get(p.id)?.material.vertexColors,opacity:meshes.get(p.id)?.material.opacity,metalness:meshes.get(p.id)?.material.metalness,roughness:meshes.get(p.id)?.material.roughness,emissiveIntensity:meshes.get(p.id)?.material.emissiveIntensity,textured:!!meshes.get(p.id)?.material.map}})),assemblyBounds:b.isEmpty()?null:{min:b.min.toArray(),max:b.max.toArray(),size:b.getSize(new THREE.Vector3()).toArray()},selectedPartDimensions:selectedIds.size===1?state.parts.find(p=>p.id===selected)?.bounds.size:null,measurement,measurementMode:measuring,measurementKind:c.measurementKind||'distance',renderedAt:lastRenderedAt}}
function scheduleFeedback(){clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{if(updating){scheduleFeedback();return}renderView();renderDirty=false;api('feedback',feedback()).catch(()=>{})},120)}
function applyControls(force=false){const c=state.controls;if(!c)return;const previous=window.appliedModelDeskControls||{};for(const [id,key] of [['gridToggle','grid'],['axesToggle','axes'],['edges','edges'],['dimensionsToggle','dimensions']])$(id).checked=c[key];$('measurementKind').value=c.measurementKind||'distance';$('explode').value=c.explode;for(const [id,key] of [['section','enabled'],['sectionFlip','flip'],['sectionCaps','caps']])$(id).checked=c.section[key];$('sectionAxis').value=c.section.axis;$('sectionPercent').value=$('cut').value=c.section.percent;
 if(appliedControlsRevision!==state.controlsRevision||force){projection(c.projection);if(force||c.view!==previous.view||state.viewRequest!==previous.viewRequest){c.view==='fit'?fit():view(c.view)}if(c.camera&&(force||JSON.stringify(c.camera)!==JSON.stringify(previous.camera))){camera.position.fromArray(c.camera.position);camera.up.fromArray(c.camera.up);controls.target.fromArray(c.camera.target);camera.zoom=c.camera.zoom||1;if(camera.isOrthographicCamera&&c.camera.halfHeight){camera.top=c.camera.halfHeight;camera.bottom=-camera.top;camera.left=-camera.top*container.clientWidth/container.clientHeight;camera.right=-camera.left}camera.updateProjectionMatrix();controls.update()}
 if(c.measurementKind!==previous.measurementKind||JSON.stringify(c.measurement)!==JSON.stringify(previous.measurement)){clearMeasurement();if(c.measurement)drawMeasurement(c.measurement)}
 measuring=!!c.measurementMode;$('measure').classList.toggle('active',measuring);if(c.search!==previous.search){$('search').value=c.search||'';tree()}
 appliedControlsRevision=state.controlsRevision;window.appliedModelDeskControls={...structuredClone(c),viewRequest:state.viewRequest};}
 $('projection').textContent=c.projection==='orthographic'?'Orthographic':'Perspective';effects();}
function select(id,append=false){api('part',{id,select:true,append}).catch(fail)}
function inspect(){renderDirty=true;$('groupSelected').disabled=!selectedIds.size;const p=state.parts.find(x=>x.id===selected&&!x.removed),m=meshes.get(selected);$('partName').textContent=p?.name||'Assembly overview';$('partColor').disabled=!p;for(const id of ['rename','remove','isolate','exportSelected'])$(id).disabled=!p;if(p)$('partColor').value='#'+new THREE.Color(...p.color).getHexString();$('source').textContent=p?p.source.split('/').at(-1):'Select a part to inspect it.';const size=p?.bounds.size||bounds().getSize(new THREE.Vector3()).toArray();['dx','dy','dz'].forEach((id,i)=>$(id).textContent=Number.isFinite(size[i])?state.parts.length?size[i].toFixed(2):'—':'—');$('triangles').textContent=p?`${Math.round(p.triangles).toLocaleString()} triangles · ${p.visible?'Visible':'Hidden'}`:`${state.parts.filter(x=>!x.removed).length} parts`;for(const box of selectionBoxes){scene.remove(box);box.geometry.dispose();box.material.dispose()}selectionBoxes=[];for(const [id,item]of meshes){let edge=item.children[0];const highlight=selectedIds.has(id)&&item.visible;if((highlight||state.controls?.edges)&&!edge){edge=new THREE.LineSegments(new THREE.EdgesGeometry(item.geometry,30),new THREE.LineBasicMaterial({color:0xa8c7ff,transparent:true,opacity:.8}));item.add(edge)}if(edge){edge.visible=item.visible&&(highlight||!!state.controls?.edges);edge.material.color.set(highlight?0xa8c7ff:0x172236);edge.material.opacity=highlight?.8:.4;edge.material.clippingPlanes=state.controls?.section?.enabled?[clip]:[];edge.renderOrder=10001}if(highlight){const box=new THREE.BoxHelper(item,0x9cbaff);scene.add(box);selectionBoxes.push(box)}}if(selectedIds.size>1){const group=selectedGroup();if(group?.boardId)$('rename').disabled=true;$('partName').textContent=group?group.name:`${selectedIds.size} parts selected`;$('source').textContent=group?'Component group · '+selectedIds.size+' parts':'Multiple parts';for(const id of ['remove','exportSelected'])$(id).disabled=true;const b=new THREE.Box3();for(const p of state.parts.filter(p=>selectedIds.has(p.id)))b.union(new THREE.Box3(new THREE.Vector3(...p.bounds.min),new THREE.Vector3(...p.bounds.max)));const size=b.getSize(new THREE.Vector3());['dx','dy','dz'].forEach((id,i)=>$(id).textContent=size.getComponent(i).toFixed(2));$('triangles').textContent=selectedIds.size+' parts selected'}}
function groupAction(action,group,extra={}){return api('group',{action,id:group.id,...extra})}
function selectedGroup(){return (state.groups||[]).find(g=>g.partIds.length===selectedIds.size&&g.partIds.every(id=>selectedIds.has(id)))}
function partRow(p,parent){
 const row=document.createElement('div');row.className='part'+(selectedIds.has(p.id)?' selected':'');row.tabIndex=0;row.setAttribute('role','group');row.setAttribute('aria-label',p.name+(selectedIds.has(p.id)?', selected':''));
 const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=p.visible;checkbox.title='Show or hide part';checkbox.setAttribute('aria-label','Show '+p.name);checkbox.onchange=()=>api('part',{id:p.id,visible:checkbox.checked}).catch(fail);
 const swatch=document.createElement('span');swatch.className='part-swatch';swatch.style.background='#'+new THREE.Color(...p.color).getHexString();swatch.setAttribute('aria-hidden','true');
 const label=document.createElement('label');label.textContent=p.name;label.title=p.group.join(' / ')||p.name;
 row.onclick=e=>{if(e.target!==checkbox)select(p.id,e.metaKey||e.ctrlKey)};
 row.onkeydown=e=>{if(e.target!==row||!['Enter',' '].includes(e.key))return;e.preventDefault();select(p.id,e.metaKey||e.ctrlKey)};
 row.oncontextmenu=e=>showPartMenu(e,p.id);row.append(checkbox,swatch,label);parent.append(row);
}
let menuGroup=null;
function openGroupMenu(e,group){e.preventDefault();menuGroup=group;const menu=$('groupMenu');
 for(const button of menu.querySelectorAll('[data-group-action]')){
  button.hidden=!!group.boardId&&['rename','add','subtract','delete'].includes(button.dataset.groupAction);
 }
 menu.hidden=false;menu.style.left=Math.min(e.clientX,innerWidth-menu.offsetWidth-8)+'px';menu.style.top=Math.min(e.clientY,innerHeight-menu.offsetHeight-8)+'px';menu.querySelector('button').focus()}
function tree(){
 const query=$('search').value.toLowerCase(),root=$('tree'),grouped=new Set();root.replaceChildren();let shown=0;
 for(const group of state.groups||[]){
  const all=state.parts.filter(p=>group.partIds.includes(p.id)&&!p.removed);all.forEach(p=>grouped.add(p.id));
  const matchesName=group.name.toLowerCase().includes(query),parts=all.filter(p=>matchesName||p.name.toLowerCase().includes(query));
  if(query&&!parts.length&&!matchesName)continue;shown++;
  const wrapper=document.createElement('section');wrapper.className='part-group';wrapper.dataset.groupId=group.id;
  const selectedCount=all.reduce((count,p)=>count+Number(selectedIds.has(p.id)),0);
  const header=document.createElement('div');header.className='group-header';
  if(selectedCount)header.classList.add(selectedCount===all.length?'selected':'contains-selection');
  const toggle=document.createElement('button');toggle.className='group-disclosure';toggle.textContent=group.collapsed&&!query?'▸':'▾';toggle.setAttribute('aria-label',(group.collapsed?'Expand ':'Collapse ')+group.name);toggle.setAttribute('aria-expanded',String(!group.collapsed||!!query));toggle.onclick=()=>groupAction(group.collapsed?'expand':'collapse',group).catch(fail);
  const check=document.createElement('input');check.type='checkbox';check.checked=all.length>0&&all.every(p=>p.visible);check.indeterminate=all.some(p=>p.visible)&&!check.checked;check.setAttribute('aria-label','Show group '+group.name);check.onchange=()=>groupAction(check.checked?'show':'hide',group).catch(fail);
  const name=document.createElement('button');name.className='group-name';name.textContent=group.name;name.title='Select '+group.name;name.onclick=()=>groupAction('select',group).catch(fail);
  const count=document.createElement('span');count.className='count';count.textContent=selectedCount ? selectedCount+' / '+all.length : String(all.length);
  if(selectedCount){
   const summary=selectedCount+' of '+all.length+' parts selected';
   count.title=summary;
   name.setAttribute('aria-description',summary);
  }
  const more=document.createElement('button');more.className='group-more';more.textContent='⋯';more.setAttribute('aria-label','Actions for '+group.name);more.onclick=e=>openGroupMenu(e,group);
  header.oncontextmenu=e=>openGroupMenu(e,group);header.append(toggle,check,name,count,more);wrapper.append(header);
  if(!group.collapsed||query){const children=document.createElement('div');children.className='group-children';for(const p of parts)partRow(p,children);wrapper.append(children)}root.append(wrapper);
 }
 let last='';
 for(const p of state.parts.filter(p=>!p.removed&&!grouped.has(p.id)&&p.name.toLowerCase().includes(query))){
  shown++;if(last!==p.source){last=p.source;const label=document.createElement('div');label.className='group';label.textContent=last.split('/').at(-1);label.title=label.textContent;root.append(label)}partRow(p,root);
 }
 if(!shown){const empty=document.createElement('div');empty.className='tree-empty';const title=document.createElement('strong');title.textContent=query?'No matching parts':'Your assembly starts here';empty.append(title,document.createTextNode(query?'Try another part or group name.':'Open a model to explore its parts.'));root.append(empty)}
 $('count').textContent=state.parts.filter(p=>!p.removed).length;
}
action('groupSelected',async()=>{const parts=[...selectedIds];const name=await ask('Group name');if(name)return api('group',{action:'create',name,parts})});
for(const button of $('groupMenu').querySelectorAll('[data-group-action]'))button.onclick=async()=>{
 const group=menuGroup,action=button.dataset.groupAction;$('groupMenu').hidden=true;
 try{const extra=action==='rename'?{name:await ask('Group name',group.name)}:['add','subtract'].includes(action)?{parts:[...selectedIds]}:{};if(action==='rename'&&!extra.name)return;await groupAction(action,group,extra)}catch(e){fail(e)}
};
window.addEventListener('pointerdown',e=>{if(!$('groupMenu').contains(e.target))$('groupMenu').hidden=true});
window.addEventListener('keydown',e=>{if(e.key==='Escape')$('groupMenu').hidden=true});
$('search').oninput=()=>{tree();changeControls({search:$('search').value}).catch(fail)};action('showAll',()=>api('show-all',{}));action('isolate',()=>selectedGroup()?groupAction('isolate',selectedGroup()):api('isolate',{id:selected}));action('remove',()=>{if(selected)return api('part',{id:selected,removed:true})});action('rename',async()=>{const group=selectedGroup();if(group){const name=await ask('Group name',group.name);if(name)return groupAction('rename',group,{name});return}const p=state.parts.find(x=>x.id===selected);if(p){const name=await ask('Part name',p.name);if(name)return api('part',{id:selected,name})}});
let materialEnvironment=null;
async function applyFinish(mesh,part){
 const spec=part.material||{},key=JSON.stringify(spec);
 if(mesh.userData.finishKey===key)return;
 const mat=mesh.material;
 if(part.material&&!materialEnvironment){const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();materialEnvironment=pmrem.fromScene(room,.04);scene.environment=materialEnvironment.texture;room.dispose();pmrem.dispose();}
 mat.map?.dispose();mat.map=null;mat.emissiveMap=null;
 mat.metalness=spec.metalness??.12;mat.roughness=spec.roughness??.42;
 mat.emissive.set('#ffffff');mat.emissiveIntensity=spec.emissiveIntensity??0;
 if(spec.texture){
  const t=spec.texture,img=await new THREE.TextureLoader().loadAsync(t.png);
  // Fit the app icon, preserving its aspect ratio, onto the dark screen.
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=Math.max(1,Math.round(512*t.height/t.width));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#06080b';ctx.fillRect(0,0,canvas.width,canvas.height);
  const scale=Math.min(canvas.width*.84/img.image.width,canvas.height*.84/img.image.height),w=img.image.width*scale,h=img.image.height*scale;
  ctx.drawImage(img.image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);img.dispose();
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());mat.map=tex;mat.emissiveMap=tex;
  const points=mesh.geometry.attributes.position,uv=new Float32Array(points.count*2);
  for(let i=0;i<points.count;i++){const p=[points.getX(i)-t.origin[0],points.getY(i)-t.origin[1],points.getZ(i)-t.origin[2]];uv[2*i]=p.reduce((n,x,j)=>n+x*t.u[j],0)/t.width;uv[2*i+1]=p.reduce((n,x,j)=>n+x*t.v[j],0)/t.height;}
  mesh.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 }
 mat.needsUpdate=true;mesh.userData.finishKey=key;
}
function disposeMesh(m){m.material?.map?.dispose();m.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose()});scene.remove(m)}
function makeMesh(data){
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(data.attributes.position.array,3));
 if(data.attributes.normal)g.setAttribute('normal',new THREE.Float32BufferAttribute(data.attributes.normal.array,3));
 if(data.index)g.setIndex(data.index.array);
 if(!data.attributes.normal)g.computeVertexNormals();
 if(data.colorRuns){
  const colors=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
  data.colorRuns.forEach(([start,r,g,b],i)=>{
   const end=data.colorRuns[i+1]?.[0]??colors.count;
   for(let j=start;j<end;j++)colors.setXYZ(j,r,g,b);
  });
  g.setAttribute('color',colors);
 }
 const opacity=data.opacity??1;
 const mat=new THREE.MeshStandardMaterial({roughness:.42,metalness:.12,side:THREE.DoubleSide,
  opacity,transparent:opacity<1,depthWrite:opacity===1,clippingPlanes:[]});
 return new THREE.Mesh(g,mat);
}
function setPartColor(mesh,part){
 const mat=mesh.material;
 // A solid color or artwork overrides the library finish. White restores it.
 const useFaces=!!mesh.geometry.attributes.color&&!mat.map&&part.color.every(v=>v===1);
 if(mat.vertexColors!==useFaces){mat.vertexColors=useFaces;mat.needsUpdate=true}
 mat.color.setRGB(...part.color);
}
async function update(s){pending=s;if(updating)return;updating=true;try{while(pending){const next=pending;pending=null;const wasEmpty=!meshes.size;state=next;if(state.folder!==lastFolder){lastFolder=state.folder;api('files').then(r=>showFiles(r.files)).catch(fail)}selected=state.selection;selectedIds=new Set(state.selectionIds||[selected].filter(Boolean));const alive=new Set(state.parts.map(p=>p.id));for(const [id,m] of meshes)if(!alive.has(id)){disposeMesh(m);meshes.delete(id)}for(const p of state.parts){const source=state.sources.find(s=>s.path===p.source),stamp=source?`${source.mtime}:${source.size}:${source.placementRevision||0}`:'';let m=meshes.get(p.id);if(!m||loadedSources.get(p.id)!==stamp){const data=await api('mesh/'+p.id);if(m)disposeMesh(m);m=makeMesh(data);m.userData.id=p.id;scene.add(m);meshes.set(p.id,m);loadedSources.set(p.id,stamp)}await applyFinish(m,p);m.visible=p.visible&&!p.removed;setPartColor(m,p)}
 const welcome=!meshes.size&&!state.kicad&&!state.busy.length&&!state.folder&&!state.projectFile;
 $('empty').hidden=!welcome;
 document.body.classList.toggle('welcome',welcome);
 container.classList.toggle('is-empty',!meshes.size);$('projectName').textContent=state.name+(state.dirty?' •':'');$('revealFolder').disabled=!state.folder;$('status').textContent=state.busy.length?'Importing '+state.busy.map(p=>p.split('/').at(-1)).join(', ')+'…':state.lastError||(welcome?'Ready':(state.parts.length+' parts · Watching '+state.sources.length+' source files'));tree();applyControls(wasEmpty&&meshes.size>0);inspect();window.dispatchEvent(new CustomEvent('modeldesk:state',{detail:state}));appliedRevision=state.revision;viewError=null;if(state.command&&state.command.nonce!==lastCommand){lastCommand=state.command.nonce;if(state.command.snapshot){await api('feedback',{...feedback(),ready:!state.busy.length});await api('snapshot-result',{id:state.command.snapshot,png:await snapshotPng()})}}
 }}finally{updating=false;scheduleFeedback()}}
setInterval(()=>{if(!updating)api('feedback',feedback()).catch(()=>{})},2000);
new EventSource('/api/events?token='+token).onmessage=e=>update(JSON.parse(e.data)).catch(fail);api('files').then(r=>showFiles(r.files)).catch(fail);
function assemblyBounds(){const all=new THREE.Box3();state.parts.filter(p=>!p.removed).forEach(p=>all.union(new THREE.Box3(new THREE.Vector3(...p.bounds.min),new THREE.Vector3(...p.bounds.max))));return all}
function clearCaps(){for(const o of capHelpers){scene.remove(o);o.material.dispose();if(o.userData.ownGeometry)o.geometry.dispose()}capHelpers.length=0}
function addCap(m,index,span){for(const side of [THREE.BackSide,THREE.FrontSide]){const op=side===THREE.BackSide?THREE.IncrementWrapStencilOp:THREE.DecrementWrapStencilOp;const material=new THREE.MeshBasicMaterial({depthWrite:false,depthTest:false,colorWrite:false,stencilWrite:true,stencilFunc:THREE.AlwaysStencilFunc,side,clippingPlanes:[clip],stencilFail:op,stencilZFail:op,stencilZPass:op});const mask=new THREE.Mesh(m.geometry,material);mask.position.copy(m.position);mask.renderOrder=index*3;scene.add(mask);capHelpers.push(mask)}const cap=new THREE.Mesh(new THREE.PlaneGeometry(span,span),new THREE.MeshStandardMaterial({color:m.material.color.clone().lerp(new THREE.Color('#e6fff1'),.25),roughness:.8,side:THREE.DoubleSide,stencilWrite:true,stencilRef:0,stencilFunc:THREE.NotEqualStencilFunc,stencilFail:THREE.ReplaceStencilOp,stencilZFail:THREE.ReplaceStencilOp,stencilZPass:THREE.ReplaceStencilOp}));clip.coplanarPoint(cap.position);cap.lookAt(cap.position.clone().sub(clip.normal));cap.renderOrder=index*3+1;cap.onAfterRender=r=>r.clearStencil();cap.userData.ownGeometry=true;scene.add(cap);capHelpers.push(cap)}
function effects(){const c=state.controls;if(!c)return;const all=assemblyBounds(),center=all.isEmpty()?new THREE.Vector3():all.getCenter(new THREE.Vector3()),s=c.section;const coordinate=all.isEmpty()?0:all.min[s.axis]+(all.max[s.axis]-all.min[s.axis])*s.percent/100;clip.normal.set(0,0,0);clip.normal[s.axis]=s.flip?1:-1;clip.constant=s.flip?-coordinate:coordinate;grid.visible=c.grid;axes.visible=c.axes;clearCaps();let i=0;const span=Math.max(1000,all.isEmpty()?0:all.getSize(new THREE.Vector3()).length()*4+center.length()*2);for(const [id,m]of meshes){const p=state.parts.find(x=>x.id===id);if(!p)continue;const pc=new THREE.Vector3().addVectors(new THREE.Vector3(...p.bounds.min),new THREE.Vector3(...p.bounds.max)).multiplyScalar(.5);m.position.copy(pc.sub(center).normalize().multiplyScalar(c.explode));m.material.clippingPlanes=s.enabled?[clip]:[];m.renderOrder=10000;let edge=m.children[0];if(c.edges&&!edge){edge=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry,25),new THREE.LineBasicMaterial({color:0x172236,transparent:true,opacity:.4}));m.add(edge)}if(edge){edge.visible=c.edges;edge.material.clippingPlanes=s.enabled?[clip]:[];edge.renderOrder=10001}if(s.enabled&&s.caps&&m.visible)addCap(m,i++,span)}$('sectionInfo').textContent=s.enabled?`${s.axis.toUpperCase()} = ${coordinate.toFixed(2)} mm · ${s.percent}% · keeping ${s.flip?'above':'below'} the plane`:'Position is measured from the assembly minimum to maximum.';inspect()}
for(const [id,key]of [['gridToggle','grid'],['axesToggle','axes'],['edges','edges'],['dimensionsToggle','dimensions']])$(id).onchange=()=>changeControls({[key]:$(id).checked}).catch(fail);
$('explode').oninput=()=>changeControls({explode:Number($('explode').value)}).catch(fail);
for(const [id,key]of [['section','enabled'],['sectionFlip','flip'],['sectionCaps','caps']])$(id).onchange=()=>changeControls({section:{[key]:$(id).checked}}).catch(fail);
$('sectionAxis').onchange=()=>changeControls({section:{axis:$('sectionAxis').value}}).catch(fail);
for(const id of ['cut','sectionPercent'])$(id).oninput=()=>changeControls({section:{percent:Number($(id).value)}}).catch(fail);
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=[0,0];renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);
function hit(e){const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects([...meshes.values()].filter(m=>m.visible),false).find(h=>!$('section').checked||clip.distanceToPoint(h.point)>=0)}
function drawMeasurement(coords){clearMeasurement();points=coords.map(p=>new THREE.Vector3(...p));for(const point of points){const marker=new THREE.Mesh(new THREE.SphereGeometry(Math.max(bounds().getSize(new THREE.Vector3()).length()/500,.3)),new THREE.MeshBasicMaterial({color:0xc4f7db}));marker.position.copy(point);markers.add(marker)}if(points.length>1)markers.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xc4f7db,depthTest:false})));const kind=state.controls?.measurementKind||'distance',needed=kind==='distance'?2:3;if(points.length===needed){try{const result=measurePoints(kind,coords),text=kind==='distance'?`${result.distanceMm.toFixed(2)} mm · point to point`:kind==='angle'?`${result.angleDeg.toFixed(2)}° · angle`:`Ø ${result.diameterMm.toFixed(2)} mm · circumference ${result.circumferenceMm.toFixed(2)} mm`;$('measurement').textContent=text;$('measureLabel').textContent=text}catch(e){$('measurement').textContent=e.message;$('measureLabel').textContent=e.message}}else if(points.length)$('measurement').textContent=`Select ${needed-points.length} more point${needed-points.length===1?'':'s'} for ${kind}.`;renderDirty=true}
renderer.domElement.addEventListener('pointerup',e=>{if(e.button!==0||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return;const h=hit(e);if(!h)return;if(measuring){const needed=(state.controls?.measurementKind||'distance')==='distance'?2:3;if(points.length===needed)clearMeasurement();const coords=[...points.map(p=>p.toArray()),h.point.toArray()];drawMeasurement(coords);if(coords.length===needed)changeControls({measurement:coords}).catch(fail);scheduleFeedback()}else select(h.object.userData.id,e.metaKey||e.ctrlKey)});
renderer.domElement.addEventListener('contextmenu',e=>{e.preventDefault();const h=hit(e);if(h)showPartMenu(e,h.object.userData.id)});
renderer.domElement.addEventListener('dblclick',e=>{const h=hit(e);if(h){controls.target.copy(new THREE.Box3().setFromObject(h.object).getCenter(new THREE.Vector3()));controls.update()}});
function clearMeasurement(){renderDirty=true;points=[];for(const m of [...markers.children]){markers.remove(m);m.geometry.dispose();m.material.dispose()}$('measureLabel').textContent='';$('measurement').textContent='Choose Measure, then click two points on the model.'}
action('measure',()=>changeControls({measurementMode:!measuring,measurement:null}));
 $('measurementKind').onchange=()=>changeControls({measurementKind:$('measurementKind').value,measurement:null,measurementMode:true}).catch(fail);
window.addEventListener('keydown',e=>{if(document.body.classList.contains('drawing-mode')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.isContentEditable||document.querySelector('dialog[open]')||e.metaKey||e.ctrlKey||e.altKey)return;if(e.key.toLowerCase()==='f'&&!e.shiftKey)changeControls({view:'fit'}).catch(fail);if(e.key.toLowerCase()==='m')$('measure').click();if(e.key==='Escape')changeControls({measurementMode:false,measurement:null}).catch(fail)});
action('shot',async()=>{const a=document.createElement('a');a.download='ModelDesk-view.png';a.href=await snapshotPng();a.click()});
action('printerStatus',async()=>{$('printerResult').textContent='Connecting…';try{$('printerResult').textContent=JSON.stringify(await api('printer/status',{host:$('host').value}),null,2)}catch(e){$('printerResult').textContent=e.message}});
action('upload',async()=>{const p=await choose('gcode');if(!p)return;$('printerResult').textContent='Uploading…';try{$('printerResult').textContent=JSON.stringify(await api('printer/upload',{host:$('host').value,path:p[0]}),null,2)}catch(e){$('printerResult').textContent=e.message}});
new ResizeObserver(()=>{const w=container.clientWidth,h=container.clientHeight;renderer.setSize(w,h);renderDirty=true;if(camera.isPerspectiveCamera)camera.aspect=w/h;else{const half=camera.top;camera.left=-half*w/h;camera.right=half*w/h}camera.updateProjectionMatrix();scheduleFeedback()}).observe(container);
renderer.setAnimationLoop(()=>{controls.update();if(renderDirty){renderView();renderDirty=false}});
let menuPart=null;function showPartMenu(e,id){e.preventDefault();if(!selectedIds.has(id))select(id);menuPart=id;const menu=$('partMenu');menu.hidden=false;menu.style.left=Math.min(e.clientX,innerWidth-menu.offsetWidth-8)+'px';menu.style.top=Math.min(e.clientY,innerHeight-menu.offsetHeight-8)+'px'}
function hidePartMenu(){ $('partMenu').hidden=true}
window.addEventListener('pointerdown',e=>{if(!$('partMenu').contains(e.target))hidePartMenu()});
action('menuPrint',async()=>{hidePartMenu();const result=await api('print-part',{id:menuPart});$('status').textContent=`Opened ${result.part} in Creality Print for slicing`});
action('menuIsolate',()=>{hidePartMenu();return api('isolate',{id:menuPart})});
action('menuHide',()=>{hidePartMenu();return api('part',{id:menuPart,visible:false})});
for(const [id,key]of [['leftResize','left-width'],['rightResize','right-width']]){
 const handle=$(id),main=document.querySelector('main'),saved=Number(localStorage.getItem('modeldesk-'+key));
 if(Number.isFinite(saved)&&saved>=190)main.style.setProperty('--'+key,Math.min(560,saved)+'px');
 const setWidth=width=>{const minimum=id==='leftResize'?190:250;const next=Math.min(560,Math.max(minimum,width));main.style.setProperty('--'+key,next+'px');handle.setAttribute('aria-valuenow',String(next))};
 const finish=()=>{handle.classList.remove('dragging');document.body.classList.remove('resizing');localStorage.setItem('modeldesk-'+key,parseInt(getComputedStyle(main).getPropertyValue('--'+key)))};
 handle.onpointerdown=e=>{e.preventDefault();handle.setPointerCapture(e.pointerId);handle.classList.add('dragging');document.body.classList.add('resizing')};
 handle.onpointermove=e=>{if(handle.hasPointerCapture(e.pointerId))setWidth(Math.round(id==='leftResize'?e.clientX:innerWidth-e.clientX))};
 handle.onpointerup=e=>{if(handle.hasPointerCapture(e.pointerId))setWidth(Math.round(id==='leftResize'?e.clientX:innerWidth-e.clientX));finish()};handle.onpointercancel=finish;
 handle.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const width=id==='leftResize'?handle.getBoundingClientRect().left:innerWidth-handle.getBoundingClientRect().right;setWidth(width+(e.key==='ArrowRight'?1:-1)*(id==='leftResize'?1:-1)*20);finish()};
}
window.modeldesk={api,get state(){return state},get meshCount(){return meshes.size},feedback,fit};

$('partColor').onchange=()=>{if(selected){const c=new THREE.Color($('partColor').value);(selectedGroup()?groupAction('color',selectedGroup(),{color:c.toArray()}):api('part',{id:selected,color:c.toArray()})).catch(fail)}};
action('colorAll',()=>api('color-all',{}));
