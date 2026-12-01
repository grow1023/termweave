import {cpSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync,lstatSync,readlinkSync,realpathSync} from 'node:fs';import {resolve,join} from 'node:path';import {homedir,tmpdir} from 'node:os';import {createHash} from 'node:crypto';
import {installationSources} from './install-source.ts';
/**
 * Builds the swarm engine (Rust, swarm-engine/) into the install: only the binary stays, where
 * server/swarm/engine.ts looks for it. The engine is optional: without cargo, or when the build
 * fails, the install goes on and the app says that the swarm engine is not installed.
 */
export function buildSwarmEngine(root:string):boolean{
 const crate=join(root,'swarm-engine');if(!existsSync(join(crate,'Cargo.toml')))return false;
 // a server under launchd has no ~/.cargo/bin on its PATH
 const home=join(homedir(),'.cargo','bin','cargo');const cargo=Bun.which('cargo')??(existsSync(home)?home:null);
 if(!cargo){console.error('note  cargo not found: swarms stay off (install Rust from https://rustup.rs, then install again)');return false;}
 const out=mkdtempSync(join(tmpdir(),'tw-swarm-build-'));
 try{
  const built=Bun.spawnSync([cargo,'build','--release','--locked','--target-dir',out],{cwd:crate,stdout:'pipe',stderr:'pipe'});
  if(built.exitCode!==0){console.error('note  the swarm engine did not build: swarms stay off\n'+built.stderr.toString().slice(-600));return false;}
  mkdirSync(join(crate,'target','release'),{recursive:true});cpSync(join(out,'release','tw-swarm'),join(crate,'target','release','tw-swarm'));return true;
 }finally{rmSync(out,{recursive:true,force:true});}
}
export function installOwned(source:string,destination:string){
 const sources=installationSources(source);
 const root=resolve(destination);if(root===resolve(source)||root==='/'||root===process.env.HOME||existsSync(root))throw new Error('Install requires a new independent destination');
 if(realpathSync(resolve(root,'..'))!==resolve(root,'..'))throw new Error('Symlink ancestor refused');
 mkdirSync(root,{recursive:false});
 for(const name of sources){mkdirSync(resolve(root,name,'..'),{recursive:true});cpSync(join(source,name),join(root,name));}
 const child=Bun.spawnSync(['bun','install','--frozen-lockfile','--ignore-scripts'],{cwd:root,stdout:'pipe',stderr:'pipe'});if(child.exitCode!==0)throw new Error('Locked install failed');
 if(Bun.spawnSync(['bun','run','build'],{cwd:root,stdout:'pipe',stderr:'pipe'}).exitCode!==0)throw new Error('Build failed');
 buildSwarmEngine(root);
 const inventory:Record<string,string>={};const visit=(dir:string)=>{for(const name of readdirSync(dir)){const p=join(dir,name);const stat=lstatSync(p);if(stat.isSymbolicLink()){inventory[p.slice(root.length+1)]='symlink:'+readlinkSync(p);continue;}if(stat.isDirectory()){inventory[p.slice(root.length+1)]='directory';visit(p);}else inventory[p.slice(root.length+1)]=createHash('sha256').update(readFileSync(p)).digest('hex');}};visit(root);
 writeFileSync(join(root,'.termweave-owned.json'),JSON.stringify({product:'termweave',root,inventory}),{mode:0o600,flag:'wx'});
 return root;
}
if(import.meta.main)installOwned(resolve(import.meta.dir,'..'),process.argv[2]??'');
