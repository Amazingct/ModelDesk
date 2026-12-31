const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);

// KiCad scans user plugins even for 'version'. Do not require Documents
// permission just to inspect a board from an unrelated project directory.
// Keep the GUI's own preferences and any explicit library paths intact.
function cliEnvironment() {
  const env = { ...process.env };
  env.KICAD_DOCUMENTS_HOME ||= path.join(os.homedir(), 'Library', 'Application Support', 'ModelDesk', 'KiCad');
  return env;
}

async function locate() {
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
      const { stdout } = await run(file, ['version'], { env:cliEnvironment(), timeout:30000 });
      const version = stdout.trim();
      if (parseInt(version, 10) >= 10) return { file, version };
    } catch {}
  }
  return null;
}
module.exports = { locate, cliEnvironment };
