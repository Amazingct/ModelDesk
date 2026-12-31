// Exercise the real packaged app. macOS permissions can differ from the dev host.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { board, sch } = require('./kicad-fixture.cjs');

module.exports = function verifyInstalledKiCad(cli) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'modeldesk-installed-'));
  let tab;
  try {
    const base = path.join(root,'Board');
    fs.writeFileSync(base + '.kicad_pcb', board(40));
    fs.writeFileSync(base + '.kicad_sch', sch);
    tab = cli('tabs','new','Installation test','--background').id;
    const inTab = (...args) => cli('--tab',tab,...args);
    const opened = inTab('kicad','open',base+'.kicad_sch');
    assert.deepEqual(opened.kicad?.errors, []);
    assert.ok(opened.renderer.drawing?.ready && opened.renderer.drawing.view === 'schematic');
    const layout = inTab('kicad','view','layout');
    assert.ok(layout.renderer.drawing?.ready && layout.renderer.drawing.view === 'layout');
    const checks = inTab('kicad','check','all');
    assert.deepEqual(checks.ran,['erc','drc']);
    inTab('kicad','view','3d');
    const report = inTab('feedback');
    assert.ok(report.ready && !report.error && !report.stale && !report.pending);
    assert.equal(report.kicad.renderMode, 'detailed');
    assert.ok(report.parts.some(p => p.name === 'Front silkscreen' && p.visible));
    assert.ok(report.parts.some(p => p.visible && Math.abs(p.bounds.size[0]-40)<.02));
    console.log('Installed app verified with KiCad ' + opened.kicad.version + ', both drawings, ERC, DRC and a 40 mm 3D board.');
  } finally {
    if (tab) cli('tabs','close',tab);
    fs.rmSync(root,{recursive:true,force:true});
  }
};
