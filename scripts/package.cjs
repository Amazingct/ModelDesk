const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const dist = process.env.MODELDESK_INSTALL_BUILD_DIR || path.join(root, 'dist');

function appIcon() {
  const dir = path.join(dist, 'ModelDesk.iconset');
  const icon = path.join(dist, 'ModelDesk.icns');
  fs.mkdirSync(dir, {recursive:true});
  const png = path.join(dist, 'ModelDesk.png');
  execFileSync('/usr/bin/sips', ['-s','format','png',path.join(__dirname,'modeldesk.svg'),'--out',png]);
  for (const size of [16,32,128,256,512]) {
    for (const ratio of [1,2]) {
      const file = 'icon_' + size + 'x' + size + (ratio === 2 ? '@2x' : '') + '.png';
      execFileSync('/usr/bin/sips', ['-Z',String(size * ratio),png,'--out',path.join(dir,file)]);
    }
  }
  execFileSync('/usr/bin/iconutil', ['-c','icns',dir,'-o',icon]);
  return icon;
}

// Include only runtime files from the checkout, even when local projects sit beside the source.
const runtime = [
  /^\/package\.json$/, /^\/cli\.cjs$/, /^\/app$/, /^\/app\/[\w-]+\.(cjs|applescript)$/,
  /^\/app\/tabs\.(js|css|html)$/, /^\/app\/ui$/, /^\/app\/ui\/[\w-]+\.(js|mjs|css|html)$/,
  /^\/skills$/, /^\/skills\/modeldesk$/, /^\/skills\/modeldesk\/SKILL\.md$/,
  /^\/node_modules(?:\/|$)/,
];
async function build() {
  if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
    throw Error('Build ModelDesk on an Apple Silicon or Intel Mac.');
  }
  const { packager } = await import('@electron/packager');
  const [directory] = await packager({
    dir: root, name: 'ModelDesk', platform: 'darwin', arch: process.arch,
    asar: false, out: dist, overwrite: true,
    appBundleId: 'io.aceembedded.modeldesk', icon: appIcon(),
    extendInfo: { NSCameraUsageDescription: 'ModelDesk uses your camera to view and capture object references for CAD modelling.' },
    electronZipDir: process.env.ELECTRON_ZIP_DIR,
    ignore: [new RegExp('^(?!$|' + runtime.map(r => r.source).join('|') + ')'),
      /^\/node_modules\/occt-import-js\/(?!(?:package\.json|LICENSE\.md|dist)(?:$|\/))/,
    ],
  });
  const app = path.join(directory, 'ModelDesk.app');
  const resources = path.join(app, 'Contents/Resources/app');
  for (const file of ['cli.cjs', 'skills/modeldesk/SKILL.md', 'app/main.cjs', 'app/tabs.html', 'app/tabs.js', 'app/tabs.css', 'app/tab-preload.cjs', 'app/ui/index.html']) {
    fs.accessSync(path.join(resources, file));
  }
  console.log('Built', app);
}
build().catch(error => { console.error(error); process.exitCode = 1; });
