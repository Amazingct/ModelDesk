const {test}=require('node:test'),assert=require('node:assert/strict');
const {defaults,validateControls}=require('../app/controls.cjs');

test('measurement controls validate display and three-point tools',()=>{
 const controls=validateControls({dimensions:false,measurementKind:'circle',measurement:[[1,0,0],[0,1,0],[-1,0,0]]},defaults());
 assert.equal(controls.dimensions,false);
 assert.equal(controls.measurementKind,'circle');
 assert.equal(controls.measurement.length,3);
 assert.throws(()=>validateControls({measurementKind:'circle',measurement:[[0,0,0],[1,0,0]]},defaults()),/three|3/i);
});

test('distance, angle, and circle dimensions use picked 3D points',async()=>{
 const {measurePoints}=await import('../app/ui/measurement-math.mjs');
 assert.deepEqual(measurePoints('distance',[[0,0,0],[3,4,0]]),{kind:'distance',distanceMm:5});
 assert.ok(Math.abs(measurePoints('angle',[[1,0,0],[0,0,0],[0,1,0]]).angleDeg-90)<1e-10);
 const circle=measurePoints('circle',[[1,0,0],[0,1,0],[-1,0,0]]);
 assert.ok(Math.abs(circle.diameterMm-2)<1e-10);
 assert.ok(Math.abs(circle.circumferenceMm-2*Math.PI)<1e-10);
 assert.throws(()=>measurePoints('circle',[[0,0,0],[1,0,0],[2,0,0]]),/around the circle/);
});
