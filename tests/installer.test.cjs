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
