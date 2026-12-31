const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-tabs-'));
  const env = { ...process.env, MODELDESK_RUNTIME_DIR: path.join(dir, 'runtime') };
  delete env.MODELDESK_TAB_ID;
  const cli = async (...args) => JSON.parse((await exec(process.execPath, [path.resolve('cli.cjs'), ...args], {env})).stdout);
  const projects = ['first','second','third'].map(name => {
    const folder = path.join(dir, name);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, name + '.stl'), 'solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid part');
    return folder;
  });
  let app;
  try {
    app = await electron.launch({ args: [path.resolve('app/main.cjs'), '--user-data-dir=' + path.join(dir,'profile')], env });
    const bar = await app.firstWindow();
    const first = await require('./viewer.cjs')(app);
    await first.waitForFunction(() => window.modeldesk?.feedback().ready);
    await cli('folder', projects[0]);
    const created = await cli('tabs','new','Review','--background');
    assert.equal(created.active, false);
    assert.equal(created.id, 'tab-2');
    await cli('--tab','tab-2','folder',projects[1]);
    await Promise.all([cli('--tab','tab-1','grid','on'), cli('--tab','tab-2','grid','off')]);
    const a = await cli('feedback'), b = await cli('--tab','tab-2','feedback');
    assert.equal(a.tabId,'tab-1');
    assert.ok(a.ready && b.ready && a.grid && !b.grid);
    assert.notEqual(a.parts[0].name, b.parts[0].name);
    const list = await cli('tabs','list');
    assert.equal(list.length, 2);
    assert.equal(JSON.stringify(list).includes('token'),false);
    assert.equal(list[1].label, 'Review');
    await assert.rejects(cli('--tab','tab-2','folder',projects[0]), /already open in tab-1/);
    const link = path.join(dir,'alias');
    fs.symlinkSync(projects[0],link);
    await assert.rejects(cli('--tab','tab-2','folder',link), /already open/);
    await bar.getByRole('tab',{name:'second'}).click();
    await bar.waitForFunction(() => document.querySelector('[aria-selected=true]').textContent === 'second');
    assert.equal((await cli('status')).folder,projects[1]);
    await cli('tabs','focus','tab-1');
    const choose = async folder => {
      await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({canceled:false,filePaths:[file]}); }, folder);
      await first.evaluate(() => window.desktop.choose('folder'));
    };
    await choose(projects[2]);
    assert.equal((await cli('status')).folder,projects[2]);
    assert.equal((await cli('tabs','list')).length,3);
    await cli('tabs','focus','tab-1');
    await choose(link);
    assert.equal((await cli('tabs','list')).length,3);
    await bar.getByRole('button',{name:'Close third'}).click();
    await bar.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 2);
    await bar.getByRole('button',{name:'New tab'}).click();
    await bar.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 3);
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find(i => i.label === 'File').submenu.items.find(i => i.label === 'Close Tab').click());
    await bar.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 2);
    await cli('tabs','close','tab-1');
    await bar.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 1);
    assert.equal((await cli('feedback')).tabId,'tab-2');
    await assert.rejects(cli('--tab','tab-1','status'), /not open/);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length), 1);
    await cli('tabs','close','tab-2');
    await bar.waitForFunction(() => document.querySelector('[role=tab]')?.textContent === 'New tab');
    assert.equal((await cli('tabs','list')).length,1);
    console.log('One window, independent tabs, active targeting, duplicate prevention, auto-open and close verified.');
  } finally {
    await app?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(error => {console.error(error);process.exitCode=1;});
