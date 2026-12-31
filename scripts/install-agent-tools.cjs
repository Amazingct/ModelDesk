const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const home = os.homedir();
const appName = 'ModelDesk.app';
const userApp = path.join(home, 'Applications', appName);
const systemApp = path.join('/Applications', appName);
const command = path.join(home, '.local/bin/modeldesk');
const preview = path.join(home, '.local/share/modeldesk/modeldesk_preview.py');
const previewSource = fs.readFileSync(path.join(root, 'integrations/modeldesk_preview.py'));
const marker = '#!/bin/sh\n# ModelDesk CLI launcher\n';
const skill = fs.readFileSync(path.join(root, 'skills/modeldesk/SKILL.md'));
const destinations = [...new Set([
  process.env.CODEX_HOME || path.join(home, '.codex'),
  path.join(home, '.agents'),
  process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
].map(base => path.resolve(base, 'skills/modeldesk/SKILL.md')))];

function checkDestinations() {
  if (fs.existsSync(preview) && !fs.readFileSync(preview, 'utf8').startsWith('"""Optional CadQuery previews for a running ModelDesk tab.')) {
    throw Error('An unrelated Python module already exists at ' + preview);
  }
  const entry = fs.lstatSync(command, { throwIfNoEntry: false });
  if (entry) {
    // Migrate legacy links, including a link whose original checkout has moved.
    const legacy = entry.isSymbolicLink() && path.basename(fs.readlinkSync(command)) === 'cli.cjs'
      && (!fs.existsSync(command) || fs.readFileSync(command, 'utf8').includes('ModelDesk — local CAD'));
    const ours = entry.isFile() && fs.readFileSync(command, 'utf8').startsWith(marker);
    if (!legacy && !ours) throw Error('Another command already exists at ' + command);
  }
  for (const file of destinations) {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile() || !/^---\r?\nname: modeldesk\r?\n/.test(fs.readFileSync(file, 'utf8'))) {
      throw Error('Another skill already exists at ' + file);
    }
  }
}

function write(file, data, mode) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const staging = fs.mkdtempSync(path.join(dir, '.modeldesk-install-'));
  try {
    const temp = path.join(staging, 'file');
    fs.writeFileSync(temp, data, { mode });
    fs.renameSync(temp, file);
  } finally { fs.rmSync(staging, { recursive: true, force: true }); }
}

const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
function installTools(app) {
  checkDestinations();
  const cli = path.join(root, 'cli.cjs');
  let launcher;
  if (app) {
    const executable = path.join(app, 'Contents/MacOS/ModelDesk');
    const bundled = path.join(app, 'Contents/Resources/app/cli.cjs');
    fs.accessSync(executable, fs.constants.X_OK);
    if (!fs.readFileSync(cli).equals(fs.readFileSync(bundled))) throw Error('Rebuild ModelDesk to update the bundled CLI.');
    launcher = 'export ELECTRON_RUN_AS_NODE=1\nexec ' + quote(executable) + ' ' + quote(bundled);
  } else {
    // Source-only development. The full installer always uses the standalone app.
    launcher = 'exec ' + quote(process.execPath) + ' ' + quote(cli);
    console.log('Developer CLI uses this checkout. Run bash install.sh for a standalone installation.');
  }
  for (const file of destinations) {
    write(file, skill, 0o644);
    console.log('Installed skill', file);
  }
  write(command, marker + launcher + ' "$@"\n', 0o755);
  write(preview, previewSource, 0o644);
  console.log('Installed CLI', command);
  console.log('Installed optional preview helper', preview);
}

if (require.main === module) {
  const app = [userApp, systemApp].find(bundle => {
    const file = path.join(bundle, 'Contents/Resources/app/cli.cjs');
    return fs.existsSync(file) && fs.readFileSync(file).equals(fs.readFileSync(path.join(root, 'cli.cjs')));
  });
  installTools(app);
}
module.exports = { checkDestinations, installTools, command, userApp, systemApp };
