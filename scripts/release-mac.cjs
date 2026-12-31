const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const app = path.join(root, 'dist', 'ModelDesk-darwin-' + process.arch, 'ModelDesk.app');
if (!fs.existsSync(app)) throw Error('Build the app first with npm run package');
const out = path.join(root, 'dist', 'releases');
fs.mkdirSync(out, { recursive: true });
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'modeldesk-release-'));
const dmg = path.join(out, 'ModelDesk-' + pkg.version + '-mac-' + process.arch + '.dmg');
try {
  execFileSync('/usr/bin/ditto', [app, path.join(stage, 'ModelDesk.app')]);
  fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
  execFileSync('hdiutil', ['create', '-volname', 'ModelDesk', '-srcfolder', stage, '-ov', '-format', 'UDZO', dmg], { stdio: 'inherit' });
  const sum = crypto.createHash('sha256').update(fs.readFileSync(dmg)).digest('hex');
  fs.writeFileSync(dmg + '.sha256', sum + '  ' + path.basename(dmg) + '\n');
  console.log(dmg);
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
