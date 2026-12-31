const token=location.hash.slice(1),$=id=>document.getElementById(id),video=$('webcamVideo'),panel=$('webcamPanel');
let stream=null,devices=[],error=null,serial=Promise.resolve();
async function api(route,body){const r=await fetch('/api/'+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error);return data}
function status(){const track=stream?.getVideoTracks()[0];return {active:!!track&&track.readyState==='live',devices,error,deviceId:track?.getSettings().deviceId||null,width:video.videoWidth,height:video.videoHeight}}
async function report(){await api('webcam/report',status())}
async function list(){devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput').map((d,i)=>({id:d.deviceId,label:d.label||`Camera ${i+1}`}));$('webcamDevices').replaceChildren(...devices.map(d=>{const o=document.createElement('option');o.value=d.id;o.textContent=d.label;return o}));$('webcamDevices').value=stream?.getVideoTracks()[0]?.getSettings().deviceId||devices[0]?.id||'';return devices}
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null}
async function perform(b){error=null;try{
 if(b.action==='devices')await list();
 if(b.action==='on'){panel.hidden=false;$('webcamStatus').textContent='Connecting camera…';stop();stream=await navigator.mediaDevices.getUserMedia({video:b.deviceId?{deviceId:{exact:b.deviceId},width:{ideal:1280},height:{ideal:720}}:{width:{ideal:1280},height:{ideal:720}},audio:false});video.srcObject=stream;await video.play();await list();stream.getVideoTracks()[0].onended=()=>{stop();error='Camera disconnected';$('webcamStatus').textContent=error;report().catch(()=>{})};$('webcamStatus').textContent='Live · captures are saved only when requested';}
 if(b.action==='off'){stop();panel.hidden=true;}
 let png;if(b.action==='capture'){if(!status().active||!video.videoWidth)throw Error('Turn the camera on before capturing');const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(video,0,0);png=canvas.toDataURL('image/png');}
 await report();return {result:status(),...(png?{png}:{})};
 }catch(e){error=e.message;$('webcamStatus').textContent=error;await report();throw e}}
function queued(b){const result=serial.then(()=>perform(b));serial=result.catch(()=>{});return result}
const events=new EventSource('/api/events?token='+token);events.addEventListener('webcam',async e=>{const b=JSON.parse(e.data);try{await api('webcam/result',{id:b.id,...await queued(b)})}catch(e){await api('webcam/result',{id:b.id,error:e.message}).catch(()=>{})}});
const progress=$('buildProgress');
let previousBuild, hideProgress;
events.onmessage=e=>{
 const build=JSON.parse(e.data).build;
 if(!build||build.updatedAt===previousBuild&&build.status===progress.dataset.status)return;
 previousBuild=build.updatedAt;
 clearTimeout(hideProgress);
 progress.dataset.status=build.status;
 progress.hidden=build.status==='idle';
 const label={working:'Building',complete:'Ready',error:'Build failed',idle:'Idle'}[build.status];
 progress.textContent=[label,build.stage].filter(Boolean).join(' · ');
 if(build.status==='complete')hideProgress=setTimeout(()=>{progress.hidden=true},4000);
};
$('webcamToggle').onclick=()=>queued({action:status().active?'off':'on'}).catch(()=>{});
$('webcamClose').onclick=()=>queued({action:'off'}).catch(()=>{});
$('webcamDevices').onchange=()=>queued({action:'on',deviceId:$('webcamDevices').value}).catch(()=>{});
$('webcamCapture').onclick=async()=>{try{const result=await api('webcam',{action:'capture'});$('webcamStatus').textContent='Saved '+result.path}catch(e){$('webcamStatus').textContent=e.message}};
$('webcamDrag').onpointerdown=e=>{if(e.target.closest('button'))return;const rect=panel.getBoundingClientRect(),x=e.clientX,y=e.clientY;const handle=e.currentTarget;handle.setPointerCapture(e.pointerId);handle.onpointermove=move=>{panel.style.right='auto';panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,rect.left+move.clientX-x))+'px';panel.style.top=Math.max(0,Math.min(innerHeight-80,rect.top+move.clientY-y))+'px'};handle.onpointerup=()=>{handle.onpointermove=null;handle.onpointerup=null}};
navigator.mediaDevices?.addEventListener('devicechange',()=>list().then(report).catch(()=>{}));
window.addEventListener('beforeunload',stop);report().catch(()=>{});
