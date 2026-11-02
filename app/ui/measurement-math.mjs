const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=a=>Math.hypot(...a);

export function measurePoints(kind,points){
 if(kind==='distance'){
  if(points.length!==2)throw Error('Distance needs two points');
  return {kind,distanceMm:length(sub(points[1],points[0]))};
 }
 if(points.length!==3)throw Error(`${kind} needs three points`);
 const [a,b,c]=points;
 if(kind==='angle'){
  const u=sub(a,b),v=sub(c,b),lu=length(u),lv=length(v);
  if(lu<1e-7||lv<1e-7)throw Error('Choose three distinct points');
  return {kind,angleDeg:Math.atan2(length(cross(u,v)),dot(u,v))*180/Math.PI};
 }
 if(kind==='circle'){
  const u=sub(a,b),v=sub(c,b),w=sub(c,a),area2=length(cross(u,v));
  if(area2<1e-7)throw Error('Choose three points around the circle');
  const diameterMm=length(u)*length(v)*length(w)/area2;
  return {kind,diameterMm,radiusMm:diameterMm/2,circumferenceMm:Math.PI*diameterMm};
 }
 throw Error('Unknown measurement type');
}
