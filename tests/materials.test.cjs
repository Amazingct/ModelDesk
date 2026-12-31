const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateMaterial}=require('../app/materials.cjs');
test('material validation rejects malformed values and unsafe image sources',()=>{
 assert.deepEqual(validateMaterial({metalness:.9,roughness:.2}),{metalness:.9,roughness:.2});
 for(const m of [{metalness:2},{roughness:NaN},{emissiveIntensity:-1},{texture:{png:'https://example.com/a.png'}}])assert.throws(()=>validateMaterial(m));
 assert.equal(validateMaterial(null),null);
});
