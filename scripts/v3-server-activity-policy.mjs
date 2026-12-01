import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {getAddress,ZeroAddress} from 'ethers';
import {SERVER_POLICY_PROFILE} from './v3-unified-release-pins.mjs';

const POLICY='/var/lib/globaldroptrade-v10-activity/policy.json';
const LEGACY_POLICY='/etc/globaldroptrade/v3-server-policy-activity.json';
const DAY=86400;
const MAX_ACCOUNTS=5000;
const unixNow=()=>Math.floor(Date.now()/1000);
const validTime=time=>Number.isSafeInteger(time)&&time>0;
const address=value=>{
 const result=getAddress(value);
 if(result===ZeroAddress)throw Error('UNIFIED_SERVER_POLICY_ADDRESS_INVALID');
 return result;
};

function readPolicy(vault,filename,owner){
 let fd;
 try{fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 try{
  const stat=fs.fstatSync(fd);
  if(!stat.isFile()||stat.uid!==owner||(stat.mode&0o022)!==0||stat.size>400000)
   throw Error('UNIFIED_SERVER_POLICY_FILE_UNSAFE');
  const raw=JSON.parse(fs.readFileSync(fd,'utf8'));
  if(raw?.version!==1||raw.vault!==vault||!raw.accounts||typeof raw.accounts!=='object'||Array.isArray(raw.accounts))
   throw Error('UNIFIED_SERVER_POLICY_IDENTITY_INVALID');
  const revocations=raw.revocations??{};
  if(typeof revocations!=='object'||Array.isArray(revocations))
   throw Error('UNIFIED_SERVER_POLICY_IDENTITY_INVALID');
  const entries=[...Object.entries(raw.accounts),...Object.entries(revocations)];
  if(entries.length>MAX_ACCOUNTS||entries.some(([wallet,time])=>address(wallet)!==wallet||!validTime(time)))
   throw Error('UNIFIED_SERVER_POLICY_ENTRY_INVALID');
  return {accounts:raw.accounts,revocations};
 }finally{fs.closeSync(fd);}
}

export function readServerActivity(vault,wallet,{filename=POLICY,owner=0,now=unixNow,signedAt=null}={}){
 const target=address(vault),member=address(wallet),checkedAt=now();
 if(!validTime(checkedAt))throw Error('UNIFIED_SERVER_POLICY_TIME_INVALID');
 if(signedAt!==null&&!validTime(signedAt))throw Error('UNIFIED_SERVER_POLICY_TIME_INVALID');
 const policy=readPolicy(target,filename,owner);
 const revokedAt=policy?.revocations[member]??0;
 const activatedAt=Math.max(policy?.accounts[member]??0,signedAt>revokedAt?signedAt:0)||null;
 if(activatedAt!==null&&activatedAt>checkedAt)throw Error('UNIFIED_SERVER_POLICY_TIME_INVALID');
 const activeUntil=activatedAt===null?null:activatedAt+DAY;
 return {version:1,chainId:97,vault:target,wallet:member,activatedAt,activeUntil,checkedAt,
  active:activeUntil!==null&&checkedAt<activeUntil};
}

// The API is the only writer of signed activations. Recheck its status each
// time the keeper considers a member for scanning, signing, or retrying.
export async function keeperActivityAllowed(vault,wallet,{request=fetch,now=unixNow}={}){
 const target=address(vault),member=address(wallet),started=now();
 const url='http://127.0.0.1:3115/api/v3/community/'+target.toLowerCase()+'/activity/status?wallet='+member;
 try{
  const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!response.ok)throw Error();
  const {version,chainId,vault:actualVault,wallet:actualWallet,checkedAt,activatedAt,activeUntil,active}=await response.json();
  const checkedNow=now();
  if(version!==1||chainId!==97||actualVault!==target||actualWallet!==member||
     !validTime(checkedAt)||checkedAt<started||checkedAt>checkedNow||
     (activatedAt===null?activeUntil!==null:(!validTime(activatedAt)||activatedAt>checkedAt||activeUntil!==activatedAt+DAY))||
     active!==(activeUntil!==null&&checkedAt<activeUntil))throw Error();
  return active&&checkedNow<activeUntil;
 }catch{throw Error('UNIFIED_SERVER_ACTIVITY_API_UNAVAILABLE');}
}

function writePolicy(filename,vault,policy){
 const directory=path.dirname(filename),temp=path.join(directory,'.v3-activity-'+randomBytes(12).toString('hex'));
 const fd=fs.openSync(temp,'wx',0o600);
 try{
  try{
   fs.writeFileSync(fd,JSON.stringify({version:1,vault,...policy})+'\n');
   fs.fchmodSync(fd,0o644);fs.fsyncSync(fd);
  }finally{fs.closeSync(fd);}
  fs.renameSync(temp,filename);
  const parent=fs.openSync(directory,'r');try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
 }finally{fs.rmSync(temp,{force:true});}
}

// Keep live policy reads available to both services without granting access to /etc/globaldroptrade.
export function prepareServerActivityStorage(vault,{filename=POLICY,legacy=LEGACY_POLICY,owner=0}={}){
 const target=address(vault),directory=path.dirname(filename);
 try{fs.mkdirSync(directory,{mode:0o755});}catch(error){if(error.code!=='EEXIST')throw error;}
 const stat=fs.lstatSync(directory);
 if(!stat.isDirectory()||fs.realpathSync(directory)!==directory||stat.uid!==owner||(stat.mode&0o022)!==0)
  throw Error('UNIFIED_SERVER_POLICY_DIRECTORY_UNSAFE');
 // The installer runs with umask 077. Only this dedicated root-owned directory needs to be traversable.
 if((stat.mode&0o777)!==0o755)fs.chmodSync(directory,0o755);
 if(readPolicy(target,filename,owner)===null)
  writePolicy(filename,target,readPolicy(target,legacy,owner)??{accounts:{},revocations:{}});
}

export function updateServerActivity(vault,wallet,enabled,{filename=POLICY,owner=0,now=unixNow}={}){
 const target=address(vault),member=address(wallet),time=now();
 if(typeof enabled!=='boolean'||!validTime(time))throw Error('UNIFIED_SERVER_POLICY_DECISION_INVALID');
 const policy=readPolicy(target,filename,owner)??{accounts:{},revocations:{}};
 const {accounts,revocations}=policy;
 // Remove elapsed windows on writes to keep the policy bounded.
 for(const entries of [accounts,revocations])
  for(const [key,started] of Object.entries(entries))if(started+DAY<=time)delete entries[key];
 if(enabled){accounts[member]=time;delete revocations[member];}
 else{delete accounts[member];revocations[member]=time;}
 if(Object.keys(accounts).length+Object.keys(revocations).length>MAX_ACCOUNTS)throw Error('UNIFIED_SERVER_POLICY_LIMIT');
 writePolicy(filename,target,policy);
 return readServerActivity(target,member,{filename,owner,now});
}

async function main(){
 const [operation,wallet,...extra]=process.argv.slice(2);
 const prepare=operation==='--prepare-storage';
 if(process.getuid()!==0||extra.length||(prepare?wallet!==undefined:!['enable','disable','status'].includes(operation)||!wallet))
  throw Error('UNIFIED_SERVER_POLICY_ARGUMENTS_INVALID');
 const directory=SERVER_POLICY_PROFILE.stateDirectory;
 const proof=JSON.parse(fs.readFileSync(path.join(directory,'deployment-proof.json'),'utf8'));
 if(proof.status!==SERVER_POLICY_PROFILE.status||proof.chainId!==97)
  throw Error('UNIFIED_SERVER_POLICY_PROOF_INVALID');
 if(operation==='status'){
  console.log('UNIFIED_SERVER_POLICY '+JSON.stringify(readServerActivity(proof.vault,wallet)));
  return;
 }
 const {openUnifiedJournal}=await import('./v3-unified-keeper-journal.mjs');
 const lock=openUnifiedJournal(path.join(directory,'activity-policy-lock'));
 try{
  if(prepare){
   prepareServerActivityStorage(proof.vault);
   console.log('UNIFIED_SERVER_POLICY_STORAGE_READY');
   return;
  }
  console.log('UNIFIED_SERVER_POLICY '+JSON.stringify(updateServerActivity(proof.vault,wallet,operation==='enable')));
 }finally{lock.close();}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))
 main().catch(error=>{
  const code=String(error?.message);
  console.error(/^UNIFIED_[A-Z0-9_]+$/.test(code)?code:'UNIFIED_SERVER_POLICY_FAILED');
  process.exitCode=1;
 });
