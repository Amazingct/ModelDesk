#!/usr/bin/env node
const fs=require('fs'),os=require('os'),path=require('path'),readline=require('node:readline');
const {readRuntime}=require('./app/runtime.cjs');
const help=`ModelDesk — local CAD viewer
  modeldesk start    # open the installed Mac app and wait for the renderer
  modeldesk tabs list | new [NAME] [--background] | focus TAB_ID | close TAB_ID
  modeldesk --tab TAB_ID COMMAND [ARGUMENTS]
  MODELDESK_TAB_ID=TAB_ID modeldesk COMMAND [ARGUMENTS]
  modeldesk folder DIRECTORY | files | save | reveal
  modeldesk open FILE [--replace] | project LEGACY_FILE.modeldesk.json
  modeldesk kicad open FILE | link FILE | status | refresh | check [all|erc|drc]
  modeldesk kicad view schematic|layout|3d | origin X_MM Y_MM
  modeldesk kicad list | select BOARD_ID | unlink BOARD_ID
  modeldesk kicad place X_MM Y_MM Z_MM RX_DEG RY_DEG RZ_DEG [BOARD_ID]
  modeldesk list | status | feedback | reload | show-all
  modeldesk hide|show|select|remove|restore|isolate PART_ID_OR_NAME
  modeldesk select PART_ID_OR_NAME --add  # add/remove from selection
  modeldesk group list | create NAME [PART_ID_OR_NAME ...]
  modeldesk group add|subtract GROUP [PART_ID_OR_NAME ...]
  modeldesk group show|hide|select|isolate|collapse|expand|delete GROUP
  modeldesk group rename GROUP NAME | color GROUP '#RRGGBB'
  modeldesk rename PART_ID_OR_NAME NAME
  modeldesk color PART_ID_OR_NAME '#RRGGBB' | color-all
  modeldesk material PART_ID_OR_NAME JSON_OR_FILE  # display finish; null resets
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
  modeldesk webcam on|off|devices|status|capture [DEVICE_ID or OUTPUT.png]
  modeldesk build working|complete|error|idle STAGE [PREVIEW.step]
  modeldesk snapshot OUTPUT.png
  modeldesk printer-status HOST | upload HOST FILE.gcode
All output is JSON. View changes wait for actual renderer acknowledgement.
Feedback reports camera, selection, visible parts, dimensions, section plane,
measurement and errors. Snapshot is optional; routine control needs no screenshot.
Source edits reload automatically. Remove only affects the saved project.
Section position is a percentage of non-removed assembly bounds (before explode).
No automatic slicing or print start. Printer upload is experimental.`;
async function start() {
  // Reuse a live app without changing its active project.
  let running = false;
  try { running = Array.isArray(await run(['tabs', 'list'])); } catch {}
  if (!running) {
    const app = process.versions.electron
      ? path.resolve(process.execPath, '../../..')
      : [path.join(os.homedir(), 'Applications/ModelDesk.app'), '/Applications/ModelDesk.app'].find(p => fs.existsSync(p));
    if (!app || path.basename(app) !== 'ModelDesk.app') throw Error('Install ModelDesk with bash install.sh first.');
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const runtime = env.MODELDESK_RUNTIME_DIR;
    const args = runtime
      ? ['-n', '--env', 'MODELDESK_RUNTIME_DIR=' + runtime, app, '--args', '--user-data-dir=' + path.join(runtime, 'profile')]
      : [app];
    require('node:child_process').execFileSync('/usr/bin/open', args, { env });
  }
  const deadline = Date.now() + 60000;
  let last;
  do {
    try {
      last = await run(['feedback']);
      if (last.ready && !last.stale && !last.pending && !last.error) {
        return { ready: true, tabId: last.tabId, reused: running };
      }
    } catch (e) { last = { error: e.message }; }
    await new Promise(resolve => setTimeout(resolve, 400));
  } while (Date.now() < deadline);
  throw Error(last?.error || 'No fresh renderer feedback yet. Check modeldesk status for imports.');
}
async function run(argv){let tabId=process.env.MODELDESK_TAB_ID;if(argv[0]==='--tab'){tabId=argv[1];if(!tabId)throw Error('Provide a tab ID');argv=argv.slice(2);}const [cmd,...args]=argv;if(!cmd||['help','--help','-h'].includes(cmd))return help;
if(cmd==='start')return start();
const r=readRuntime(cmd==='tabs' ? undefined : tabId);
async function api(endpoint,body){const res=await fetch(r.url+'/api/'+endpoint,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+r.token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(endpoint.startsWith('kicad/')||['folder','project','reload'].includes(endpoint)?900000:150000)});const result=await res.json();if(!res.ok)throw Error(result.error||res.statusText);return result}
const required=(n=0)=>{if(args[n]===undefined)throw Error('Missing argument; run modeldesk help');return args[n]};
let endpoint=cmd,body={},wait=false;
switch(cmd){
case'tabs':{const op=required();if(op==='list'){endpoint='tabs';body=undefined;}else if(op==='new'){endpoint='tabs/new';body={label:args.slice(1).filter(x=>x!=='--background').join(' '),background:args.includes('--background')};}else if(['focus','close'].includes(op)){endpoint='tabs/'+op;body={id:required(1)};}else throw Error('Use tabs list|new [NAME] [--background]|focus ID|close ID');break;}

case'group':{
 const action=required();
 if(action==='list'){endpoint='groups';body=undefined;break;}
 const allowed=['create','add','subtract','show','hide','select','isolate','collapse','expand','delete','rename','color'];
 if(!allowed.includes(action))throw Error('Unknown group command; run modeldesk help');
 endpoint='group';body={action,...(action==='create'?{name:required(1)}:{id:required(1)})};
 if(['create','add','subtract'].includes(action)&&args.length>2)body.parts=args.slice(2);
 if(action==='rename')body.name=required(2);
 if(action==='color'){if(!/^#[0-9a-f]{6}$/i.test(required(2)))throw Error('Use a #RRGGBB colour');const {Color}=await import('three');body.color=new Color(args[2]).toArray();}
 wait=true;break;
}
case'list':case'status':case'feedback':endpoint='state';body=undefined;break;
case'files':body=undefined;break;
case'reveal':endpoint='reveal-folder';break;
case'kicad':{
 const op=required();
 if(!['open','link','status','check','view','origin','refresh','list','select','unlink','place'].includes(op))throw Error('Run modeldesk help for KiCad commands');
 endpoint='kicad/'+op;
 if(op==='open'||op==='link')body={path:path.resolve(required(1))};
 if(op==='status'||op==='list')body=undefined;
 if(op==='select'||op==='unlink')body={id:required(1)};
 if(op==='place'){
  const values=[1,2,3,4,5,6].map(i=>Number(required(i)));
  body={position:values.slice(0,3),rotation:values.slice(3),id:args[7]};
 }
 if(op==='check')body={kind:args[1]||'all'};
 if(op==='view')body={view:required(1)};
 if(op==='origin')body={x:Number(required(1)),y:Number(required(2))};
 wait=!['status','list','check'].includes(op);break;
}
case'open':if(/\.kicad_(pro|sch|pcb)$/i.test(required()))endpoint='kicad/open';body={path:path.resolve(required()),replace:args.includes('--replace')};wait=true;break;
case'folder':case'project':body={path:path.resolve(required())};wait=true;break;
case'save':body=args[0]?{path:path.resolve(args[0])}:{};break;
case'hide':case'show':case'select':case'remove':case'restore':endpoint='part';body={id:required(),...(cmd==='select'?{select:true,append:args.includes('--add')}:['remove','restore'].includes(cmd)?{removed:cmd==='remove'}:{visible:cmd==='show'})};wait=true;break;
case'isolate':body={id:required()};wait=true;break;
case'rename':endpoint='part';body={id:required(),name:required(1)};wait=true;break;
case'color':{if(!/^#[0-9a-f]{6}$/i.test(required(1)))throw Error('Use a #RRGGBB colour');const {Color}=await import('three');endpoint='part';body={id:required(),color:new Color(args[1]).toArray()};wait=true;break}
case'material':{const value=required(1);endpoint='material';body={ids:[required()],material:JSON.parse(fs.existsSync(value)?fs.readFileSync(value,'utf8'):value)};wait=true;break;}
case'view':endpoint='controls';body={view:required()};wait=true;break;
case'grid':case'axes':case'edges':case'dimensions':if(!['on','off'].includes(required()))throw Error('Use on or off');endpoint='controls';body={[cmd]:args[0]==='on'};wait=true;break;
case'section':endpoint='controls';body={section:required()==='off'?{enabled:false}:{enabled:true,axis:args[0].toLowerCase(),percent:Number(required(1)),flip:args.includes('--flip'),caps:!args.includes('--no-caps')}};wait=true;break;
case'explode':case'projection':case'search':endpoint='controls';body={[cmd]:cmd==='explode'?Number(required()):required()};wait=true;break;
case'camera':endpoint='controls';body={camera:JSON.parse(required())};wait=true;break;
case'controls':body=JSON.parse(required());wait=true;break;
case'measure':endpoint='controls';if(args[0]==='clear')body={measurement:null};else if(['on','off'].includes(args[0]))body={measurementMode:args[0]==='on',measurement:null};else {const kind=['angle','circle'].includes(args[0])?args.shift():'distance',count=kind==='distance'?6:9;if(args.length!==count)throw Error(`Provide ${count/3} XYZ points (${count} numbers)`);const values=args.map(Number);if(!values.every(Number.isFinite))throw Error('Measurement coordinates must be numbers');body={measurementKind:kind,measurement:Array.from({length:count/3},(_,i)=>values.slice(i*3,i*3+3))}}wait=true;break;
case'webcam':endpoint=required()==='status'?'webcam/status':'webcam';body=args[0]==='status'?undefined:{action:args[0],...(args[0]==='on'&&args[1]?{deviceId:args[1]}:{}),...(args[0]==='capture'&&args[1]?{path:path.resolve(args[1])}:{})};break;
case'build':body={status:required(),stage:required(1),...(args[2]?{path:path.resolve(args[2])}:{})};wait=!!args[2];break;
case'snapshot':body={path:path.resolve(required())};break;
case'print-part':body={id:required(),open:!args.includes('--export-only')};break;
case'printer-status':endpoint='printer/status';body={host:required()};break;
case'upload':endpoint='printer/upload';body={host:required(),path:path.resolve(required(1))};break;
case'reload':case'show-all':case'color-all':wait=true;break;
default:throw Error('Unknown command; run modeldesk help')}
let result=await api(endpoint,body);
function awaitingDrawing(s) {
 const board=s.kicad;
 if(!board||board.view==='3d'||board.errors?.length)return false;
 const drawing=s.renderer?.drawing;
 return !drawing?.ready||drawing.boardId!==board.id||drawing.view!==board.view||drawing.revision!==board.revision;
}
if(wait){const revision=result.state?.revision??result.revision,controlsRevision=result.controlsRevision,partCount=result.state?.parts?.length??result.parts?.length??0;const waitMs=['open','folder','project','reload','kicad'].includes(cmd)&&partCount>100?120000:30000;const deadline=Date.now()+waitMs;let observed;while(Date.now()<deadline){const current=await api('state');observed=current.renderer;if(awaitingDrawing(current))observed=null;if(observed?.ready&&(revision===undefined||observed.appliedRevision>=revision)&&(controlsRevision===undefined||observed.appliedControlsRevision>=controlsRevision)&&Date.now()-observed.lastSeen<5000)break;await new Promise(r=>setTimeout(r,100))}if(!observed?.ready||(revision!==undefined&&observed.appliedRevision<revision)||(controlsRevision!==undefined&&observed.appliedControlsRevision<controlsRevision)||Date.now()-observed.lastSeen>=5000)throw Error(`Change saved, but the viewer did not confirm it within ${waitMs/1000} seconds. `+(observed?.error||'Check that ModelDesk is open.'));result={ok:true,tabId:r.id||null,renderer:observed,...(result.kicad||result.state?.kicad?{kicad:result.kicad||result.state.kicad}:{})}}
if(cmd==='list'){if(!result.parts.length&&result.busy?.length)throw Error('STEP/STL import is still running; wait for modeldesk status to show no busy files before judging part count');if(!result.parts.length&&result.lastError)throw Error(result.lastError);result=result.parts}if(cmd==='feedback'){const pending=!!result.busy.length||!!result.kicadBoards?.some(b=>b.syncing)||awaitingDrawing(result)||result.revision>result.renderer?.appliedRevision;result={...(result.renderer||{}),tabId:result.tabId||r.id||null,ready:!!result.renderer?.ready&&!pending,webcam:result.webcam,build:result.build,kicad:result.kicad,kicadBoards:result.kicadBoards,available:!!result.renderer,stale:!result.renderer||Date.now()-result.renderer.lastSeen>5000,pending,importing:result.busy,importErrors:result.importErrors,lastError:result.lastError}};
return result;
}
function compact(output){if(!output||typeof output!=='object')return output;const r=output.renderer||output;if(!r.camera)return output;return {tabId:output.tabId||r.tabId,ready:r.ready,pending:r.pending,importing:r.importing,importErrors:r.importErrors,lastError:r.lastError,appliedRevision:r.appliedRevision,appliedControlsRevision:r.appliedControlsRevision,error:r.error,camera:r.camera,grid:r.grid,axes:r.axes,dimensions:r.dimensions,selectedPartDimensions:r.selectedPartDimensions,section:r.section,selection:r.selection,selectionIds:r.selectionIds,groups:r.groups,visibleParts:r.parts?.filter(p=>p.visible).map(p=>p.name),assemblyBounds:r.assemblyBounds,measurement:r.measurement}}
let argv=process.argv.slice(2),liveTarget=[];if(argv[0]==='--tab'){liveTarget=argv.slice(0,2);argv=argv.slice(2);}if(argv[0]==='live'){const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity});console.log(JSON.stringify({ready:true,mode:'live'}));let chain=Promise.resolve();lines.on('line',line=>{chain=chain.then(async()=>{let id=null;try{const input=JSON.parse(line);id=input.id??null;const command=input.command||input.cmd;const args=input.args||[];const output=await run([...liveTarget,command,...args]);console.log(JSON.stringify({id,ok:true,result:input.verbose?output:compact(output)}))}catch(e){console.log(JSON.stringify({id,ok:false,error:e.message}))}})})}else run([...liveTarget,...argv]).then(result=>console.log(typeof result==='string'?result:JSON.stringify(result,null,2))).catch(e=>{console.error(JSON.stringify({ok:false,error:e.message}));process.exitCode=1});
