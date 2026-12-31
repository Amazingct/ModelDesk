const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startServer}=require('../app/server.cjs');
const {changeGroup}=require('../app/groups.cjs');
const stl='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid test';

test('group edits are atomic, exact, and do not delete geometry',()=>{
 const state={groups:[],parts:[{id:'a-0',name:'same',visible:true},{id:'b-0',name:'same',visible:true},{id:'c-0',name:'other',visible:true}],selectionIds:[]};
 assert.throws(()=>changeGroup(state,{action:'create',name:'Board',parts:['same']}),/Ambiguous/);
 assert.equal(state.groups.length,0);
 const group=changeGroup(state,{action:'create',name:'Board',parts:['a-0','b-0','a-0']});
 assert.deepEqual(group.partIds,['a-0','b-0']);
 assert.throws(()=>changeGroup(state,{action:'create',name:'board',parts:['c-0']}),/already exists/);
 const snapshot=structuredClone(state);
 assert.throws(()=>changeGroup(state,{action:'add',id:group.id,parts:['c-0','missing']}),/not found/);
 assert.deepEqual(state,snapshot);
 assert.throws(()=>changeGroup(state,{action:'color',id:group.id,color:[1,2,0]}),/Color/);
 assert.deepEqual(state,snapshot);
 changeGroup(state,{action:'select',id:group.id});assert.deepEqual(state.selectionIds,['a-0','b-0']);
 changeGroup(state,{action:'isolate',id:group.id});assert.deepEqual(state.parts.map(p=>p.visible),[true,true,false]);
 changeGroup(state,{action:'hide',id:group.id});assert.ok(state.parts.every(p=>!p.visible));
 changeGroup(state,{action:'show',id:group.id});assert.deepEqual(state.parts.map(p=>p.visible),[true,true,false]);
 changeGroup(state,{action:'delete',id:group.id});assert.equal(state.groups.length,0);assert.equal(state.parts.length,3);
});

test('groups survive source reload, folder relocation and legacy project save',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'modeldesk-groups-')),root=path.join(dir,'project'),moved=path.join(dir,'moved');fs.mkdirSync(root);
 for(const name of ['a','b','c'])fs.writeFileSync(path.join(root,name+'.stl'),stl);
 const server=await startServer({runtime:false});
 const api=async(route,body)=>{const r=await fetch(server.url+'/api/'+route,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${server.token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data};
 try{
  await api('feedback',{appliedRevision:4,renderedAt:20});
  await api('feedback',{appliedRevision:3,renderedAt:30});
  assert.equal((await api('state')).renderer.appliedRevision,4);
  await api('feedback',{appliedRevision:4,renderedAt:10});
  assert.equal((await api('state')).renderer.renderedAt,20);
  let state=(await api('folder',{path:root})).state;
  const created=await api('group',{action:'create',name:'Keypad',parts:state.parts.slice(0,2).map(p=>p.id)}),id=created.group.id;
  await api('group',{action:'hide',id});
  let groups=(await api('groups')).groups;assert.equal(groups[0].visibleCount,0);
  await api('part',{id:state.parts[0].id,visible:true});assert.equal((await api('groups')).groups[0].visibility,'mixed');
  await api('group',{action:'expand',id});
  await api('reload',{});assert.equal((await api('groups')).groups[0].count,2);
  await api('save',{});
  const saved=JSON.parse(fs.readFileSync(path.join(root,'_modeldesk/project.json')));
  assert.deepEqual(saved.groups[0].members.map(m=>m.source),['a.stl','b.stl']);
  fs.cpSync(root,moved,{recursive:true});
  state=(await api('folder',{path:moved})).state;
  assert.equal(state.groups[0].id,id);assert.equal(state.groups[0].count,2);assert.equal(state.groups[0].collapsed,false);
  assert.ok(state.groups[0].partIds.every(id=>state.parts.some(p=>p.id===id)));
  assert.equal(state.groups[0].visibility,'mixed');
  const legacy=path.join(dir,'copy.modeldesk.json');await api('save',{path:legacy});
  state=await api('project',{path:legacy});assert.equal(state.groups[0].count,2);
  await api('group',{action:'rename',id,name:'Populated keypad'});
  await api('group',{action:'add',id,parts:[state.parts[2].id]});assert.equal((await api('groups')).groups[0].count,3);
  await api('group',{action:'subtract',id,parts:[state.parts[2].id]});assert.equal((await api('groups')).groups[0].count,2);
  await api('open',{path:path.join(moved,'c.stl'),replace:true});assert.equal((await api('groups')).groups.length,0);
 }finally{server.close();fs.rmSync(dir,{recursive:true,force:true});}
});
