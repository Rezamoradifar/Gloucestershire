// V10 preview access only: separate from every earnings policy, keeper and ledger.
import {randomBytes,randomUUID} from 'node:crypto';
import {open,stat,rename,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {getAddress,verifyMessage,ZeroAddress} from 'ethers';
export const PREVIEW_VAULT='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7';
const scope='preview-access',prefix='/api/v10/preview-activity/',duration=86400;
const origins=new Set(['https://globaldroptrade.online','https://www.globaldroptrade.online']);
const failure=(status,message)=>Object.assign(Error(message),{status});
const walletOf=value=>{try{const wallet=getAddress(value);if(wallet===ZeroAddress)throw Error();return wallet;}catch{throw failure(400,'Invalid wallet address.');}};
const seconds=value=>Number.isSafeInteger(value)&&value>0;
const identity={version:1,chainId:97,vault:PREVIEW_VAULT,scope,financialWrites:false,earningsEnabled:false};
async function readState(file){
 let handle;try{
  handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  const info=await handle.stat();
  if(!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077)!==0||info.size>2000000)throw Error('Unsafe preview state');
  const data=JSON.parse(await handle.readFile('utf8'));
  if(data.version!==1||data.chainId!==97||data.vault!==PREVIEW_VAULT||data.scope!==scope||!Array.isArray(data.records)||data.records.length>10000)throw Error('Invalid preview state');
  const records=new Map();
  for(const entry of data.records){if(!Array.isArray(entry)||entry.length!==2||walletOf(entry[0])!==entry[0]||!seconds(entry[1])||records.has(entry[0]))throw Error('Invalid preview record');records.set(entry[0],entry[1]);}
  return records;
 }catch(error){if(error.code==='ENOENT')return new Map();throw error;}finally{await handle?.close();}
}
export async function createPreviewActivity({file,verify=async()=>false,now=Date.now}){
 if(!file||!path.isAbsolute(file))throw Error('Private preview state file required');
 const directory=path.dirname(file),info=await stat(directory);
 if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077)!==0)throw Error('Private preview state directory required');
 let records=await readState(file),queue=Promise.resolve(),rateMinute=0,rateCount=0;
 const pending=new Map(),byWallet=new Map();
 const receipt=(wallet,at=records.get(wallet)??null)=>{
  const checkedAt=Math.floor(now()/1000),activeUntil=at===null?null:at+duration;
  if(at!==null&&at>checkedAt)throw failure(503,'Server clock requires verification.');
  return {...identity,wallet,activatedAt:at,activeUntil,checkedAt,active:activeUntil!==null&&activeUntil>checkedAt};
 };
 function prune(){
  const time=now();
  for(const [nonce,c] of pending)if(c.expires<=time){pending.delete(nonce);if(byWallet.get(c.key)===nonce)byWallet.delete(c.key);}
 }
 async function persist(next){
  const temp=file+'.'+randomUUID()+'.tmp';let h;
  try{
   h=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   await h.writeFile(JSON.stringify({version:1,chainId:97,vault:PREVIEW_VAULT,scope,records:[...next]}));await h.sync();await h.close();h=null;
   await rename(temp,file);
   records=next;
   const d=await open(directory,constants.O_RDONLY|constants.O_DIRECTORY);
   try{await d.sync();}finally{await d.close();}
  }finally{await h?.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
 async function body(req,keys){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw failure(415,'JSON required.');
  let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>1024)throw failure(413,'Request too large.');chunks.push(chunk);}
  let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw failure(400,'Invalid JSON.');}
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k)))throw failure(400,'Invalid fields.');
  return b;
 }
 return async function handle(req,res,url,send){
  if(!url.pathname.startsWith(prefix))return false;
  try{
   const route=url.pathname.slice(prefix.length),origin=req.headers.origin;
   if((origin!==undefined&&!origins.has(origin))||req.headers['sec-fetch-site']==='cross-site')throw failure(403,'Different website.');
   if(route==='status'&&req.method==='GET'){
    if([...url.searchParams.keys()].join(',')!=='wallet')throw failure(400,'A wallet is required.');
    send(200,receipt(walletOf(url.searchParams.get('wallet'))));return true;
   }
   if(!['challenge','activate','status'].includes(route))throw failure(404,'Unknown preview route.');
   if(route==='status'||req.method!=='POST'){res.setHeader('Allow',route==='status'?'GET':'POST');throw failure(405,'Unsupported method.');}
   if(!origins.has(origin)||url.search)throw failure(403,'Same-origin request required.');
   const minute=Math.floor(now()/60000);if(minute!==rateMinute){rateMinute=minute;rateCount=0;}if(++rateCount>180)throw failure(429,'Too many requests. Try again shortly.');
   prune();
   if(route==='challenge'){
    const {wallet:input}=await body(req,['wallet']),wallet=walletOf(input);
    if(!await verify())throw failure(503,'Verified testnet connection unavailable.');
    const key=origin+'/'+wallet,old=pending.get(byWallet.get(key));
    if(old&&old.expires>now()){send(200,{...identity,nonce:old.nonce,message:old.message});return true;}
    if(pending.size>=500)throw failure(429,'Too many pending challenges.');
    const nonce=randomBytes(24).toString('hex'),expires=now()+300000;
    const message=['GlobalDropTrade 24-hour preview access','Origin: '+origin,'Chain: 97','Contract: '+PREVIEW_VAULT,'Wallet: '+wallet,'Nonce: '+nonce,'Expires: '+new Date(expires).toISOString(),'Activate my V10 testnet preview access for 24 hours. No earnings, network fee, transaction or token approval.'].join('\n');
    pending.set(nonce,{nonce,key,origin,wallet,message,expires});byWallet.set(key,nonce);
    send(200,{...identity,nonce,message});return true;
   }
   const {nonce,signature}=await body(req,['nonce','signature']);
   if(typeof nonce!=='string'||!/^[a-f0-9]{48}$/.test(nonce)||typeof signature!=='string'||!/^0x[0-9a-f]{128,130}$/i.test(signature))throw failure(400,'Invalid signature request.');
   const c=pending.get(nonce);
   if(!c||c.expires<=now()||c.origin!==origin)throw failure(401,'Signing request expired or already used.');
   let signer;try{signer=verifyMessage(c.message,signature);}catch{throw failure(401,'Invalid signature.');}
   if(signer!==c.wallet)throw failure(401,'Signature does not match your wallet.');
   pending.delete(nonce);if(byWallet.get(c.key)===nonce)byWallet.delete(c.key);
   const job=queue.then(async()=>{
    if(c.expires<=now())throw failure(401,'Signing request expired.');
    if(!await verify())throw failure(503,'Verified testnet connection unavailable.');
    const previous=receipt(signer);if(previous.active)return previous;
    const current=Math.floor(now()/1000),next=new Map(records);
    for(const [wallet,at] of next)if(at+duration+604800<current)next.delete(wallet);
    if(!next.has(signer)&&next.size>=10000)throw failure(503,'Preview storage requires maintenance.');
    next.set(signer,current);await persist(next);
    return receipt(signer);
   });queue=job.catch(()=>{});
   send(200,await job);return true;
  }catch(error){send(error.status||503,{error:error.status?error.message:'Preview access temporarily unavailable. No financial operation was performed.'});return true;}
 };
}
