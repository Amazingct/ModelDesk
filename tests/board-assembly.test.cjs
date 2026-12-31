const { test } = require('node:test');
const assert = require('node:assert/strict');
const { boardLinks, placeMesh, bounds } = require('../app/board-assembly.cjs');

test('assembly placement rotates normals, moves vertices and never accumulates drift', () => {
  const raw = {attributes:{position:{array:[1,0,0, 2,0,0, 1,1,0]},normal:{array:[0,0,1]}}};
  const moved = placeMesh(raw,[10,5,3],[90,0,90]);
  assert.deepEqual(bounds(moved),{min:[10,6,3],max:[10,7,4],size:[0,1,1]});
  assert.ok(Math.abs(moved.attributes.normal.array[0]-1)<1e-9);
  assert.deepEqual(placeMesh(moved,[0,0,0],[0,0,0]),raw);
  assert.deepEqual(placeMesh(moved,[10,5,3],[90,0,90]),moved);
});
test('single-board settings migrate and explicit open never duplicates a saved design', () => {
  const kicad = {file:'control.kicad_pcb',origin:[10,20]};
  const links = boardLinks('/assembly',{kicad},'/assembly/control.kicad_sch');
  assert.equal(links.length,1);
  assert.deepEqual(links[0].origin,[10,20]);
  assert.deepEqual(boardLinks('/assembly',{kicadBoards:[]}),[]);
  assert.equal(boardLinks('/assembly',{kicadBoards:[kicad]},'/assembly/sub/control.kicad_pcb').length,2);
});
