const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function locate() {
  const candidates = [process.env.KICAD_CLI];
  for (const base of [path.join(os.homedir(), 'Applications'), '/Applications']) {
    for (const folder of ['KiCad', '', 'KiCad-10']) {
      candidates.push(path.join(base, folder, 'KiCad.app/Contents/MacOS/kicad-cli'));
    }
  }
  candidates.push('/opt/homebrew/bin/kicad-cli', '/usr/local/bin/kicad-cli');
  for (const file of candidates) {
    if (!file || !path.isAbsolute(file) || !fs.existsSync(file)) continue;
    try {
      const version = execFileSync(file, ['version'], { encoding:'utf8', timeout:30000, stdio:['ignore','pipe','pipe'] }).trim();
      if (parseInt(version, 10) >= 10) return { file, version };
    } catch {}
  }
  return null;
}
module.exports = { locate };
