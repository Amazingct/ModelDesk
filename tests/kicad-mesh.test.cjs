const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const {readBoard,boardSlots} = require('../app/kicad-mesh.cjs');
const {modelFiles} = require('../app/kicad.cjs');

// Small in-memory example of the GLB that KiCad generates. One component has
// two materials. The mask is a distinct, single-primitive mesh.
function sample() {
  const primitive = material => ({attributes:{POSITION:0},material});
  const json = {
    asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0,1,2]}],
    nodes:[{mesh:0,name:'J1',translation:[0.02,0.0016,0.003]},
      {mesh:1,name:'=>[0:1:1:2]',translation:[0,0.0016,0]}, {mesh:2,name:'=>[0:1:1:3]'}],
    meshes:[
      {name:'Connector',primitives:[primitive(0),primitive(1)]},
      {name:'Demo_soldermask',primitives:[primitive(2)]},
      {name:'Demo_PCB',primitives:[primitive(0)]}
    ],
    materials:[[1,0,0,1],[0,1,0,1],[0,0,1,0.8]].map(baseColorFactor=>({
      pbrMetallicRoughness:{baseColorFactor},alphaMode:'BLEND'
    })),
    buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3,min:[0,0,0],max:[.001,0,.001]}]
  };
  const data=JSON.stringify(json);
  const chunk=Buffer.from(data.padEnd(Math.ceil(data.length/4)*4));
  const bin=Buffer.from(new Float32Array([0,0,0,.001,0,0,0,0,.001]).buffer);
  return Buffer.concat([Buffer.from(new Uint32Array([0x46546c67,2,28+chunk.length+bin.length,
    chunk.length,0x4e4f534a]).buffer),chunk,Buffer.from(new Uint32Array([bin.length,0x004e4942]).buffer),bin]);
}

test('KiCad face colors and mask opacity survive conversion to selectable millimetre parts',async()=>{
  const {meshes}=await readBoard(sample());
  assert.equal(meshes.length,3);
  const [part,pcb,mask]=meshes;
  assert.equal(part.name,'J1 · Connector');
  assert.equal(pcb.name,'Demo_PCB');
  assert.equal(mask.name,'Front soldermask');
  assert.ok(Math.abs(mask.opacity-.8)<1e-6);
  assert.deepEqual(part.colorRuns,[[0,1,0,0],[3,0,1,0]]);
  assert.deepEqual(part.index.array,[0,1,2,3,4,5]);
  const points=part.attributes.position.array.map(n=>Math.round(n*100)/100);
  assert.deepEqual(points.slice(0,9),[20,-3,1.6,21,-3,1.6,20,-4,1.6]);
  await assert.rejects(readBoard(Buffer.from('invalid preview')));
});

test('a newly resolved model cannot steal existing board or component slots',()=>{
  const a={boardKey:'part:C1:0'}, b={boardKey:'part:J1:0'}, pcb={boardKey:'layer:pcb:0'};
  assert.deepEqual(boardSlots([a,b,pcb],[]),[0,1,2]);
  assert.deepEqual(boardSlots([b,a,pcb],[{...a,index:0},{...pcb,index:1}]),[2,0,1]);
});

test('project-relative footprint library files can be excluded from assembly discovery',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pro=path.join(dir,'Example.kicad_pro');
  assert.equal(modelFiles(pro).size,0);
  fs.writeFileSync(path.join(dir,'Example.kicad_pcb'),'(footprint "J1" (model "${KIPRJMOD}/3dmodels/USB C.step"))');
  assert.deepEqual([...modelFiles(pro)],[path.join(dir,'3dmodels','USB C.step')]);
});
