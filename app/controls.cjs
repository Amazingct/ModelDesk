const defaults=()=>({grid:true,axes:true,edges:false,dimensions:true,explode:0,projection:'orthographic',view:'iso',section:{enabled:false,axis:'y',percent:50,flip:false,caps:true},measurement:null,measurementMode:false,measurementKind:'distance',search:'',camera:null});
function validateControls(input,previous=defaults()){
 const next=structuredClone(previous);for(const key of ['grid','axes','edges','dimensions','measurementMode'])if(key in input){if(typeof input[key]!=='boolean')throw Error(`${key} must be boolean`);next[key]=input[key]}
 if('measurementKind'in input){if(!['distance','angle','circle'].includes(input.measurementKind))throw Error('Measurement type must be distance, angle, or circle');next.measurementKind=input.measurementKind}
 if('explode'in input){if(!Number.isFinite(input.explode)||input.explode<0||input.explode>150)throw Error('Explode must be 0–150 mm');next.explode=input.explode}
 if('projection'in input){if(!['orthographic','perspective'].includes(input.projection))throw Error('Invalid projection');next.projection=input.projection}
 if('view'in input){if(!['iso','front','back','top','bottom','left','right','fit'].includes(input.view))throw Error('Invalid view');next.view=input.view;next.camera=null}
 if('section'in input){const s=input.section;if(!s||typeof s!=='object')throw Error('Invalid section');for(const k of ['enabled','flip','caps'])if(k in s){if(typeof s[k]!=='boolean')throw Error(`${k} must be boolean`);next.section[k]=s[k]}if('axis'in s){if(!['x','y','z'].includes(s.axis))throw Error('Section axis must be x, y or z');next.section.axis=s.axis}if('percent'in s){if(!Number.isFinite(s.percent)||s.percent<0||s.percent>100)throw Error('Section percent must be 0–100');next.section.percent=s.percent}}
 if('search'in input){if(typeof input.search!=='string')throw Error('Search must be text');next.search=input.search}
 const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 if('measurement'in input){const count=next.measurementKind==='distance'?2:3;if(input.measurement!==null&&(!Array.isArray(input.measurement)||input.measurement.length!==count||!input.measurement.every(vector)))throw Error(`Measurement needs ${count} XYZ points`);next.measurement=input.measurement}
 if('camera'in input){const c=input.camera;if(c!==null&&(!vector(c.position)||!vector(c.target)||!vector(c.up)||Math.hypot(...c.up)<1e-6||Math.hypot(...c.position.map((v,i)=>v-c.target[i]))<1e-6))throw Error('Camera needs distinct position/target and nonzero up XYZ vectors');if(c)for(const k of ['zoom','halfHeight'])if(k in c&&(!Number.isFinite(c[k])||c[k]<=0))throw Error(`${k} must be positive`);next.camera=c}
 return next;
}
module.exports={defaults,validateControls};
