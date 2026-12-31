const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkDestinations, installTools, command, userApp, systemApp } = require('./install-agent-tools.cjs');
const { readRuntime } = require('../app/runtime.cjs');
const dist = process.env.MODELDESK_INSTALL_BUILD_DIR || path.resolve(__dirname, '../dist');
const source = path.join(dist, 'ModelDesk-darwin-' + process.arch, 'ModelDesk.app');
let app = fs.existsSync(userApp) || !fs.existsSync(systemApp) || process.env.MODELDESK_RUNTIME_DIR
  ? userApp : systemApp;

function running() {
  try { process.kill(readRuntime().pid, 0); return true; } catch { return false; }
}
function installApp() {
  const dir = path.dirname(app);
  fs.mkdirSync(dir, { recursive: true });
  const current = fs.lstatSync(app, { throwIfNoEntry: false });
  if (current) {
    const metadata = path.join(app, 'Contents/Resources/app/package.json');
    if (!current.isDirectory() || !fs.existsSync(metadata) || require(metadata).name !== 'modeldesk') {
      throw Error('Refusing to replace an unrecognized installation at ' + app);
    }
  }
  if (running()) {
    if (current && require(path.join(app, 'Contents/Resources/app/package.json')).version === require('../package.json').version) {
      console.log('Reusing the running installation. Quit ModelDesk first to rebuild this same version.');
      return;
    }
    throw Error('Save your work and quit ModelDesk, then rerun bash install.sh to upgrade. No tabs were closed.');
  }
  const stage = fs.mkdtempSync(path.join(dir, '.modeldesk-'));
  const next = path.join(stage, 'ModelDesk.app');
  const previous = path.join(stage, 'previous.app');
  try {
    execFileSync('/usr/bin/ditto', [source, next]);
    if (current) fs.renameSync(app, previous);
    try { fs.renameSync(next, app); }
    catch (error) {
      if (current) fs.renameSync(previous, app);
      throw error;
    }
  } finally {
    // Keep a backup if restoring or removing an older, admin-owned app fails.
    if (fs.existsSync(app) && fs.existsSync(previous)) {
      try { fs.rmSync(previous, { recursive: true }); } catch {}
    }
    if (fs.existsSync(previous)) console.warn('Previous installation retained at', previous);
    else fs.rmSync(stage, { recursive: true, force: true });
  }
  console.log('Installed', app);
}
async function main() {
  if (!await require('../app/kicad-cli.cjs').locate()) throw Error('KiCad 10+ is required. Run bash install.sh.');
  checkDestinations();
  try { installApp(); }
  catch (error) {
    if (app !== systemApp || !['EACCES','EPERM','EROFS'].includes(error.code) || !fs.existsSync(systemApp)) throw error;
    console.warn('The system installation is protected. Leaving it in place and installing in your Applications folder.');
    app = userApp;
    installApp();
  }
  installTools(app);
  const env = { ...process.env };
  delete env.MODELDESK_TAB_ID;
  delete env.MODELDESK_INSTALL_BUILD_DIR;
  const cli = (...args) => JSON.parse(execFileSync(command, args, { env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
  const { tabId } = cli('start');
  const tabs = cli('tabs', 'list');
  const report = cli('--tab', tabId, 'feedback');
  if (!tabs.some(w => w.id === tabId) || !report.ready || report.pending || report.stale || report.error) {
    throw Error('ModelDesk launched but the renderer is not ready. Check modeldesk feedback.');
  }
  if (process.argv.includes('--verify')) require('../tests/installed-kicad.cjs')(cli);
  console.log('ModelDesk is ready in ' + tabId + '. Run ' + command + ' feedback');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
