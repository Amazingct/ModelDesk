const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('agent setup is repeatable, repairs a moved link and respects custom skill homes', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ModelDesk's test "));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME:home, CODEX_HOME:path.join(home,'codex config'), CLAUDE_CONFIG_DIR:path.join(home,'claude config') };
  const cli = path.join(home,'.local/bin/modeldesk');
  fs.mkdirSync(path.dirname(cli), { recursive:true });
  fs.symlinkSync(path.join(home,'gone/cli.cjs'),cli);
  const install = () => execFileSync(process.execPath, ['scripts/install-agent-tools.cjs'], {env,stdio:'pipe'});
  install();
  install();
  assert.match(execFileSync(cli,['help'],{env,encoding:'utf8'}), /modeldesk kicad open/);
  for (const dir of [env.CODEX_HOME,env.CLAUDE_CONFIG_DIR,path.join(home,'.agents')]) {
    assert.deepEqual(fs.readFileSync(path.join(dir,'skills/modeldesk/SKILL.md')),fs.readFileSync('skills/modeldesk/SKILL.md'));
  }
  assert.deepEqual(fs.readFileSync(path.join(home,'.local/share/modeldesk/modeldesk_preview.py')),fs.readFileSync('integrations/modeldesk_preview.py'));
  fs.writeFileSync(cli,'unrelated command');
  assert.throws(install,/Another command already exists/);
  assert.equal(fs.readFileSync(cli,'utf8'),'unrelated command');
});

test('source installer cleans its private bundle on success and failure, leaving manual builds alone',
  {skip: process.platform !== 'darwin' || process.getuid() === 0}, t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(),'ModelDesk installer '));
    t.after(() => fs.rmSync(root,{recursive:true,force:true}));
    const bin = path.join(root,'bin'), temp = path.join(root,'temp builds');
    const manual = path.join(root,'dist','ModelDesk-darwin-'+process.arch,'ModelDesk.app');
    for (const dir of [bin,temp,manual]) fs.mkdirSync(dir,{recursive:true});
    fs.copyFileSync('install.sh',path.join(root,'install.sh'));
    const env = {...process.env,PATH:bin+':'+process.env.PATH,TMPDIR:temp};
    // Run the real shell workflow without downloading dependencies or launching an app.
    const stub = (name,body) => fs.writeFileSync(path.join(bin,name),'#!/bin/bash\nset -eu\n'+body,{mode:0o755});
    stub('npm',`
      if [[ "$1" == run && "$2" == package ]]; then
        mkdir -p "$MODELDESK_INSTALL_BUILD_DIR/ModelDesk.app"
        echo "$MODELDESK_INSTALL_BUILD_DIR" > build-path
        if [[ "$FAIL_AT" == package ]]; then exit 31; fi
      fi
    `);
    stub('node',`
      if [[ "$1" == scripts/install-mac.cjs ]]; then
        test -d "$MODELDESK_INSTALL_BUILD_DIR/ModelDesk.app"
        if [[ "$FAIL_AT" == install ]]; then exit 32; fi
        cp -R "$MODELDESK_INSTALL_BUILD_DIR/ModelDesk.app" Installed.app
      fi
    `);
    for (const [step,status] of [['package',31],['install',32],['',0]]) {
      const run = () => execFileSync('/bin/bash',['install.sh','--verify'],{
        cwd:root,env:{...env,FAIL_AT:step},stdio:'pipe',
      });
      if (status) assert.throws(run,{status});
      else run();
      const built = fs.readFileSync(path.join(root,'build-path'),'utf8').trim();
      assert.equal(path.dirname(path.dirname(built)),temp);
      assert.deepEqual(fs.readdirSync(temp),[]);
      assert.ok(fs.existsSync(manual));
    }
    assert.ok(fs.existsSync(path.join(root,'Installed.app')));
  });
