const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const runtimeRoot = () => process.env.MODELDESK_RUNTIME_DIR || path.join(os.homedir(), '.modeldesk');
function runtimeFile(id) {
  if (id && !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('Invalid tab ID');
  return path.join(runtimeRoot(), id ? 'tabs/' + id + '.json' : 'runtime.json');
}
function readRuntime(id) {
  try { return JSON.parse(fs.readFileSync(runtimeFile(id), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') throw Error(id ? 'ModelDesk tab ' + id + ' is not open. Run modeldesk tabs list.' : 'ModelDesk is not running. Run modeldesk start.');
    throw error;
  }
}
function writeRuntime(file, record) {
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(record), { mode: 0o600 });
  fs.renameSync(temp, file);
}
function activateRuntime(id) {
  writeRuntime(runtimeFile(), readRuntime(id));
}
function registerRuntime(record) {
  const file = runtimeFile(record.id);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeRuntime(file, record);
  try { process.kill(readRuntime().pid, 0); }
  catch { activateRuntime(record.id); }
  return () => {
    try { if (readRuntime(record.id).token === record.token) fs.unlinkSync(file); } catch {}
    try {
      if (readRuntime().token !== record.token) return;
      fs.unlinkSync(runtimeFile());
      for (const name of fs.readdirSync(path.dirname(file))) {
        try {
          const next = readRuntime(path.basename(name, '.json'));
          process.kill(next.pid, 0);
          activateRuntime(next.id);
          break;
        } catch {}
      }
    } catch {}
  };
}
module.exports = { runtimeRoot, runtimeFile, readRuntime, registerRuntime, activateRuntime };
