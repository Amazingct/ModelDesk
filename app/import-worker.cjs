const {parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs');
(async()=>{
 const bytes=fs.readFileSync(workerData.path); let out;
 if(workerData.boardPreview){
  out=await require('./kicad-mesh.cjs').readBoard(bytes);
 }else if(/\.st[ep]+$/i.test(workerData.path)){
  const occt=await require('occt-import-js')();
  out=occt.ReadStepFile(bytes,{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:0.1,angularDeflection:0.3});
  if(!out.success)throw Error('OpenCascade could not read this STEP file');
 }else{
  const {STLLoader}=await import('three/addons/loaders/STLLoader.js');
  const g=new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  out={success:true,root:{name:'STL',meshes:[0],children:[]},meshes:[{name:require('path').basename(workerData.path,'.stl'),attributes:{position:{array:Array.from(g.attributes.position.array)},normal:{array:Array.from(g.attributes.normal.array)}},index:g.index?{array:Array.from(g.index.array)}:null}]};
 }
 parentPort.postMessage(out);
})().catch(e=>{parentPort.postMessage({error:e.message});process.exitCode=1});
