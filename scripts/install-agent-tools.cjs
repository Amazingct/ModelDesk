const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const codexHome=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const skill=path.join(codexHome,'skills','modeldesk');
fs.mkdirSync(path.dirname(skill),{recursive:true});
fs.cpSync(path.join(root,'skills','modeldesk'),skill,{recursive:true,force:true});
const bin=path.join(os.homedir(),'.local','bin');fs.mkdirSync(bin,{recursive:true});
const command=path.join(bin,'modeldesk'),target=path.join(root,'cli.cjs');
if(fs.existsSync(command)||fs.lstatSync(command,{throwIfNoEntry:false})){
  if(!fs.lstatSync(command).isSymbolicLink()||fs.realpathSync(command)!==target)throw Error(`A different modeldesk command already exists at ${command}; resolve it manually`);
}else fs.symlinkSync(target,command);
console.log(`ModelDesk skill installed in ${skill}`);
console.log(`CLI available at ${command}; ensure ~/.local/bin is in PATH`);
