// Use the official universal suite without requiring Homebrew or administrator access.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { locate } = require('../app/kicad-cli.cjs');
const version = '10.0.9';
const sha = '1d4ee0a26649559b257616255f1efbfbf4094ebd3fe493bb72cf7a5a6a8ec742';

function install() {
  const base = path.join(os.homedir(), 'Applications');
  const target = path.join(base, 'KiCad-10');
  if (fs.existsSync(target)) throw Error('Could not use existing ' + target + '. Install KiCad 10 or newer from https://www.kicad.org/download/macos/');
  fs.mkdirSync(base, { recursive: true });
  const work = fs.mkdtempSync(path.join(base, '.modeldesk-kicad-'));
  const image = path.join(work, 'kicad.dmg');
  const mount = path.join(work, 'volume');
  const stage = path.join(work, 'KiCad');
  console.log('Downloading the official KiCad ' + version + ' universal suite (1.4 GB) to install in ' + target);
  try {
    execFileSync('/usr/bin/curl', ['-fLsS','--retry','3','--proto','=https','-o',image,
      'https://github.com/KiCad/kicad-source-mirror/releases/download/' + version + '/kicad-unified-universal-' + version + '.dmg'], {stdio:'inherit'});
    const sum = execFileSync('/usr/bin/shasum', ['-a','256',image], {encoding:'utf8'}).split(/\s/)[0];
    if (sum !== sha) throw Error('KiCad disk image checksum mismatch');
    execFileSync('/usr/bin/hdiutil', ['attach','-readonly','-nobrowse','-mountpoint',mount,image]);
    try {
      execFileSync('/usr/bin/ditto', [path.join(mount,'KiCad'),stage]);
    } finally { execFileSync('/usr/bin/hdiutil', ['detach',mount]); }
    fs.renameSync(stage,target);
  } finally {
    if (!fs.existsSync(mount)) fs.rmSync(work,{recursive:true,force:true});
  }
}
async function ensureKiCad() {
  let cli = await locate();
  if (!cli) { install(); cli = await locate(); }
  if (!cli) throw Error('KiCad 10+ CLI verification failed. Check https://www.kicad.org/download/macos/');
  console.log('Verified KiCad ' + cli.version);
}
ensureKiCad().catch(error => { console.error(error.message); process.exitCode = 1; });
