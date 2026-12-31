// Display-only finishes; embedded PNG artwork travels with the saved project.
function validateMaterial(input){
 if(input===null||input===undefined)return null;
 if(typeof input!=='object'||Array.isArray(input))throw Error('Material must be an object');
 const m={};
 for(const k of ['metalness','roughness','emissiveIntensity'])if(input[k]!==undefined){const v=input[k];if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>(k==='emissiveIntensity'?2:1))throw Error('Invalid '+k);m[k]=v;}
 if(input.texture!==undefined){
  const t=input.texture;if(!t||typeof t!=='object')throw Error('Invalid texture');
  if(typeof t.png!=='string'||t.png.length>1500000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(t.png))throw Error('Texture must be an embedded PNG under 1 MB');
  const bytes=Buffer.from(t.png.split(',')[1],'base64');if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid PNG signature');
  const vec=k=>{if(!Array.isArray(t[k])||t[k].length!==3||!t[k].every(Number.isFinite))throw Error('Invalid texture '+k);return [...t[k]];};
  const origin=vec('origin'),u=vec('u'),v=vec('v'),norm=a=>Math.hypot(...a),dot=u.reduce((s,x,i)=>s+x*v[i],0);
  if(Math.abs(norm(u)-1)>.001||Math.abs(norm(v)-1)>.001||Math.abs(dot)>.001)throw Error('Texture axes must be perpendicular unit vectors');
  if(![t.width,t.height].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0))throw Error('Texture dimensions must be positive');
  m.texture={png:t.png,origin,u,v,width:t.width,height:t.height};
 }
 return m;
}
module.exports={validateMaterial};
