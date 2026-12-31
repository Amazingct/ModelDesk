const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runtimeFile,readRuntime,registerRuntime}=require('../app/runtime.cjs');
test('tab discovery starts with a default, fails over and removes only its own record',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'md-runtime-')),prior=process.env.MODELDESK_RUNTIME_DIR;process.env.MODELDESK_RUNTIME_DIR=dir;
 try{const first=registerRuntime({id:'tab-1',pid:process.pid,url:'http://127.0.0.1:1',token:'one'}),second=registerRuntime({id:'tab-2',pid:process.pid,url:'http://127.0.0.1:2',token:'two'});
 assert.equal(readRuntime().id,'tab-1');assert.equal(readRuntime('tab-2').token,'two');assert.equal(fs.statSync(runtimeFile('tab-1')).mode&0o777,0o600);assert.throws(()=>readRuntime('../runtime'),/Invalid/);
 first();assert.equal(readRuntime().id,'tab-2');second();assert.throws(()=>readRuntime(),/not running/);assert.throws(()=>readRuntime('tab-1'),/not open/);
 }finally{if(prior===undefined)delete process.env.MODELDESK_RUNTIME_DIR;else process.env.MODELDESK_RUNTIME_DIR=prior;fs.rmSync(dir,{recursive:true,force:true});}
});
