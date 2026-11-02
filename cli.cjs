#!/usr/bin/env node
const fs=require('fs'),os=require('os'),path=require('path'),readline=require('node:readline');
const help=`ModelDesk — local CAD collaboration
Start the Mac app, then use:
  modeldesk folder DIRECTORY | files | save | reveal
  modeldesk open FILE [--replace] | project LEGACY_FILE.modeldesk.json
  modeldesk list | status | feedback | reload | show-all
  modeldesk hide|show|select|remove|restore|isolate PART_ID_OR_NAME
  modeldesk select PART_ID_OR_NAME --add  # add/remove from selection
  modeldesk rename PART_ID_OR_NAME NAME
  modeldesk color PART_ID_OR_NAME '#RRGGBB' | color-all
  modeldesk view iso|front|back|top|bottom|left|right|fit
  modeldesk grid|axes|edges|dimensions on|off
  modeldesk section x|y|z PERCENT [--flip] [--no-caps] | section off
  modeldesk explode MM | projection orthographic|perspective
  modeldesk camera '{"position":[300,400,300],"target":[0,0,120],"up":[0,0,1]}'
  modeldesk measure X1 Y1 Z1 X2 Y2 Z2 | measure angle|circle X1 Y1 Z1 X2 Y2 Z2 X3 Y3 Z3 | measure clear|on|off
  modeldesk search TEXT
  modeldesk print-part PART_ID_OR_NAME [--export-only]
  modeldesk live    # persistent newline-delimited JSON control session
  modeldesk controls JSON_OBJECT
  modeldesk snapshot OUTPUT.png
  modeldesk printer-status HOST | upload HOST FILE.gcode
All output is JSON. View changes wait for actual renderer acknowledgement.
Feedback reports camera, selection, visible parts, dimensions, section plane,
measurement and errors. Snapshot is optional; routine control needs no screenshot.
Source edits reload automatically. Remove only affects the saved project.
Section position is a percentage of non-removed assembly bounds (before explode).
No automatic slicing or print start. Printer upload is experimental.`;
async function run(argv){const [cmd,...args]=argv;if(!cmd||['help','--help','-h'].includes(cmd))return help;
const r=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.modeldesk/runtime.json'),'utf8'));
async function api(endpoint,body){const res=await fetch(r.url+'/api/'+endpoint,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+r.token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(['folder','project','reload'].includes(endpoint)?600000:150000)});const result=await res.json();if(!res.ok)throw Error(result.error||res.statusText);return result}
const required=(n=0)=>{if(args[n]===undefined)throw Error('Missing argument; run modeldesk help');return args[n]};
let endpoint=cmd,body={},wait=false;
switch(cmd){
case'list':case'status':case'feedback':endpoint='state';body=undefined;break;
case'files':body=undefined;break;
case'reveal':endpoint='reveal-folder';break;
case'open':body={path:path.resolve(required()),replace:args.includes('--replace')};wait=true;break;
case'folder':case'project':body={path:path.resolve(required())};wait=true;break;
case'save':body=args[0]?{path:path.resolve(args[0])}:{};break;
case'hide':case'show':case'select':case'remove':case'restore':endpoint='part';body={id:required(),...(cmd==='select'?{select:true,append:args.includes('--add')}:['remove','restore'].includes(cmd)?{removed:cmd==='remove'}:{visible:cmd==='show'})};wait=true;break;
case'isolate':body={id:required()};wait=true;break;
case'rename':endpoint='part';body={id:required(),name:required(1)};wait=true;break;
case'color':{if(!/^#[0-9a-f]{6}$/i.test(required(1)))throw Error('Use a #RRGGBB colour');const {Color}=await import('three');endpoint='part';body={id:required(),color:new Color(args[1]).toArray()};wait=true;break}
case'view':endpoint='controls';body={view:required()};wait=true;break;
case'grid':case'axes':case'edges':case'dimensions':if(!['on','off'].includes(required()))throw Error('Use on or off');endpoint='controls';body={[cmd]:args[0]==='on'};wait=true;break;
case'section':endpoint='controls';body={section:required()==='off'?{enabled:false}:{enabled:true,axis:args[0].toLowerCase(),percent:Number(required(1)),flip:args.includes('--flip'),caps:!args.includes('--no-caps')}};wait=true;break;
case'explode':case'projection':case'search':endpoint='controls';body={[cmd]:cmd==='explode'?Number(required()):required()};wait=true;break;
case'camera':endpoint='controls';body={camera:JSON.parse(required())};wait=true;break;
case'controls':body=JSON.parse(required());wait=true;break;
case'measure':endpoint='controls';if(args[0]==='clear')body={measurement:null};else if(['on','off'].includes(args[0]))body={measurementMode:args[0]==='on',measurement:null};else {const kind=['angle','circle'].includes(args[0])?args.shift():'distance',count=kind==='distance'?6:9;if(args.length!==count)throw Error(`Provide ${count/3} XYZ points (${count} numbers)`);const values=args.map(Number);if(!values.every(Number.isFinite))throw Error('Measurement coordinates must be numbers');body={measurementKind:kind,measurement:Array.from({length:count/3},(_,i)=>values.slice(i*3,i*3+3))}}wait=true;break;
case'snapshot':body={path:path.resolve(required())};break;
case'print-part':body={id:required(),open:!args.includes('--export-only')};break;
case'printer-status':endpoint='printer/status';body={host:required()};break;
case'upload':endpoint='printer/upload';body={host:required(),path:path.resolve(required(1))};break;
case'reload':case'show-all':case'color-all':wait=true;break;
default:throw Error('Unknown command; run modeldesk help')}
let result=await api(endpoint,body);
if(wait){const revision=result.state?.revision??result.revision,controlsRevision=result.controlsRevision,partCount=result.state?.parts?.length??result.parts?.length??0;const waitMs=['open','folder','project','reload'].includes(cmd)&&partCount>100?120000:30000;const deadline=Date.now()+waitMs;let observed;while(Date.now()<deadline){const current=await api('state');observed=current.renderer;if(observed?.ready&&(revision===undefined||observed.appliedRevision>=revision)&&(controlsRevision===undefined||observed.appliedControlsRevision>=controlsRevision)&&Date.now()-observed.lastSeen<5000)break;await new Promise(r=>setTimeout(r,100))}if(!observed?.ready||(revision!==undefined&&observed.appliedRevision<revision)||(controlsRevision!==undefined&&observed.appliedControlsRevision<controlsRevision)||Date.now()-observed.lastSeen>=5000)throw Error(`Change saved, but the viewer did not confirm it within ${waitMs/1000} seconds. `+(observed?.error||'Check that ModelDesk is open.'));result={ok:true,renderer:observed}}
if(cmd==='list'){if(!result.parts.length&&result.busy?.length)throw Error('STEP/STL import is still running; wait for modeldesk status to show no busy files before judging part count');if(!result.parts.length&&result.lastError)throw Error(result.lastError);result=result.parts}if(cmd==='feedback'){const pending=!!result.busy.length||result.revision>result.renderer?.appliedRevision;result={...(result.renderer||{}),ready:!!result.renderer?.ready&&!pending,available:!!result.renderer,stale:!result.renderer||Date.now()-result.renderer.lastSeen>5000,pending,importing:result.busy,importErrors:result.importErrors,lastError:result.lastError}};
return result;
}
function compact(output){if(!output||typeof output!=='object')return output;const r=output.renderer||output;if(!r.camera)return output;return {ready:r.ready,pending:r.pending,importing:r.importing,importErrors:r.importErrors,lastError:r.lastError,appliedRevision:r.appliedRevision,appliedControlsRevision:r.appliedControlsRevision,error:r.error,camera:r.camera,grid:r.grid,axes:r.axes,dimensions:r.dimensions,selectedPartDimensions:r.selectedPartDimensions,section:r.section,selection:r.selection,selectionIds:r.selectionIds,visibleParts:r.parts?.filter(p=>p.visible).map(p=>p.name),assemblyBounds:r.assemblyBounds,measurement:r.measurement}}
if(process.argv[2]==='live'){const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity});console.log(JSON.stringify({ready:true,mode:'live'}));let chain=Promise.resolve();lines.on('line',line=>{chain=chain.then(async()=>{let id=null;try{const input=JSON.parse(line);id=input.id??null;const command=input.command||input.cmd;const args=input.args||[];const output=await run([command,...args]);console.log(JSON.stringify({id,ok:true,result:input.verbose?output:compact(output)}))}catch(e){console.log(JSON.stringify({id,ok:false,error:e.message}))}})})}else run(process.argv.slice(2)).then(result=>console.log(typeof result==='string'?result:JSON.stringify(result,null,2))).catch(e=>{console.error(JSON.stringify({ok:false,error:e.message}));process.exitCode=1});
