import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Contract,Transaction,Wallet,ZeroAddress,ZeroHash,getAddress,id,parseEther} from 'ethers';
import {verifyUnifiedRelease} from './verify-v3-unified-release.mjs';
import {recheckUnifiedBlock} from './verify-v3-unified-deployment.mjs';
import {readPinnedProof} from './v3-unified-site-preview-preflight.mjs';
import {createUnifiedRpcProvider} from './v3-unified-verification-rpc.mjs';
import {openUnifiedJournal} from './v3-unified-keeper-journal.mjs';
import {initializeWorkerKey} from './run-v3-unified-worker.mjs';
import {SERVER_ACTIVATION_PROFILE,UNIFIED_DEPLOYER} from './v3-unified-release-pins.mjs';

const ACTIVATOR=id('SERVER_ACTIVATOR_ROLE');
const ROLE_IDS=[ZeroHash,...['MANAGER_ROLE','FUNDER_ROLE','GUARDIAN_ROLE'].map(id)];
const METHOD='setServerActivity';
const ABI=[
 'function hasRole(bytes32,address) view returns(bool)',
 'function users(address) view returns(address referrer,bool registered,bool suspended,bool vipKyc,uint64 lastCheckIn,uint64 nextRequestAt,bool pendingRequest,uint256 capital,uint256 originalDeposits,uint256 reinvestments,uint256 referralAvailable,uint256 referralReserved,uint256 cumulativeReferral)',
 'function paused() view returns(bool)',
 'function setServerActivity(address,uint64,bool)',
 'event CheckIn(address indexed user,uint256 at)',
 'event ServerActivityRevoked(address indexed user,uint256 at)'
];
const RENEW_AFTER=23n*3600n;
const MAX_GAS=125_000n;
const MAX_FEE=parseEther('0.001');
const MIN_CAPITAL=parseEther('10'),VIP_CAPITAL=parseEther('50000');
const KEY_FILE='/etc/globaldroptrade/v3-server-activator-testnet.key';
const RPCS=new Set(['https://bsc-testnet-dataseed.bnbchain.org','https://bsc-testnet-rpc.publicnode.com']);

export function parseActivationPolicy(entries){
 if(!Array.isArray(entries)||entries.length>50)throw Error('UNIFIED_SERVER_ACTIVITY_POLICY_INVALID');
 const seen=new Set();
 return entries.map(entry=>{
  if(typeof entry?.wallet!=='string'||typeof entry?.enabled!=='boolean')
   throw Error('UNIFIED_SERVER_ACTIVITY_POLICY_INVALID');
  const wallet=getAddress(entry.wallet);
  if(wallet===ZeroAddress||seen.has(wallet))throw Error('UNIFIED_SERVER_ACTIVITY_POLICY_INVALID');
  seen.add(wallet);
  return {wallet,enabled:entry.enabled};
 }).sort((a,b)=>Number(a.enabled)-Number(b.enabled));
}

async function nextDecision(vault,policy,block){
 const at={blockTag:block.number};
 const paused=await vault.paused(at);
 for(let offset=0;offset<policy.length;offset+=5){
  const entries=policy.slice(offset,offset+5);
  const states=await Promise.all(entries.map(({wallet})=>vault.users(wallet,at)));
  for(const [index,{wallet,enabled}] of entries.entries()){
   const state=states[index],prior=state.lastCheckIn;
   if(enabled?(!paused&&state.registered&&!state.suspended&&state.capital>=MIN_CAPITAL&&
     (state.capital<=VIP_CAPITAL||state.vipKyc)&&(prior===0n||BigInt(block.timestamp)>=prior+RENEW_AFTER)):prior!==0n)
    return {wallet,enabled,expectedCheckIn:prior.toString()};
  }
 }
 return null;
}

async function assertOperator(vault,signer){
 const [allowed,...otherRoles]=await Promise.all([ACTIVATOR,...ROLE_IDS].map(role=>vault.hasRole(role,signer.address)));
 if(!allowed||otherRoles.some(Boolean))throw Error('UNIFIED_SERVER_ACTIVITY_LIMITED_ROLE_REQUIRED');
}

async function observe(provider,vault,operator,record,journal){
 const tx=Transaction.from(record.raw);
 if(record.method!==METHOD||tx.chainId!==97n||tx.from!==operator||tx.to!==vault.target||
    tx.hash!==record.hash||tx.nonce!==record.nonce||tx.value!==0n||
    tx.data!==vault.interface.encodeFunctionData(METHOD,[record.wallet,record.expectedCheckIn,record.enabled]))
  throw Error('UNIFIED_SERVER_ACTIVITY_JOURNAL_MISMATCH');
 const receipt=await provider.getTransactionReceipt(record.hash);
 if(!receipt)return null;
 if(await provider.getBlockNumber()<receipt.blockNumber+2)return {state:'PENDING',hash:record.hash};
 await recheckUnifiedBlock(provider,{number:receipt.blockNumber,hash:receipt.blockHash});
 if(receipt.hash!==tx.hash||receipt.from!==operator||receipt.to!==vault.target||![0,1].includes(receipt.status))
  throw Error('UNIFIED_SERVER_ACTIVITY_RECEIPT_MISMATCH');
 if(receipt.status===1){
  const event=record.enabled?'CheckIn':'ServerActivityRevoked';
  const filter=vault.interface.getEvent(event).topicHash;
  const events=receipt.logs.filter(log=>log.address===vault.target&&log.topics[0]===filter);
  if(events.length!==1||vault.interface.parseLog(events[0]).args.user!==record.wallet)
   throw Error('UNIFIED_SERVER_ACTIVITY_EVENT_MISMATCH');
 }
 if(record.status!=='CONFIRMED')journal.markConfirmed(record.hash);
 journal.archiveConfirmed(record.hash);
 return {state:receipt.status===0?'REVERTED':record.enabled?'ACTIVE_CONFIRMED':'REVOKED_CONFIRMED',
  hash:record.hash,wallet:record.wallet,block:receipt.blockNumber,serverFeeWei:receipt.fee.toString()};
}

export async function runServerActivation({provider,signer,proof,policy,journalDirectory,apply=false,
 expectedDeployer=UNIFIED_DEPLOYER}){
 if(!(signer instanceof Wallet)||signer.provider!==provider)throw Error('UNIFIED_SERVER_ACTIVITY_SIGNER_REQUIRED');
 const approvals=parseActivationPolicy(policy);
 const verified=await verifyUnifiedRelease(provider,proof,expectedDeployer,SERVER_ACTIVATION_PROFILE);
 const vault=new Contract(verified.proof.vault,ABI,signer);
 const journal=openUnifiedJournal(journalDirectory);
 try{
  const record=journal.read();
  if(record&&!apply)return {state:'PENDING_RECONCILIATION',hash:record.hash};
  if(record){
   const result=await observe(provider,vault,signer.address,record,journal);
   if(result)return result;
   if(record.status!=='PREPARED'||await provider.getTransaction(record.hash))return {state:'PENDING',hash:record.hash};
   if(!approvals.some(({wallet,enabled})=>wallet===record.wallet&&enabled===record.enabled))
    throw Error('UNIFIED_SERVER_ACTIVITY_PREPARED_POLICY_CHANGED');
   await assertOperator(vault,signer);
   await vault[METHOD].staticCall(record.wallet,record.expectedCheckIn,record.enabled);
   const returned=await provider.broadcastTransaction(record.raw);
   if(returned.hash!==record.hash)throw Error('UNIFIED_SERVER_ACTIVITY_HASH_MISMATCH');
   journal.markBroadcast(record.hash);
   return {state:'SUBMITTED',hash:record.hash,wallet:record.wallet};
  }
  await assertOperator(vault,signer);
  const decision=await nextDecision(vault,approvals,verified.block);
  if(!decision)return {state:'NO_ACTIVITY_CHANGE'};
  if(!apply)return {state:'DRY_RUN',...decision};
  const args=[decision.wallet,decision.expectedCheckIn,decision.enabled];
  await vault[METHOD].staticCall(...args);
  const request=await vault[METHOD].populateTransaction(...args);
  const [estimate,fees,balance,nonce,pending]=await Promise.all([
   vault[METHOD].estimateGas(...args),provider.getFeeData(),provider.getBalance(signer.address),
   provider.getTransactionCount(signer.address,'latest'),provider.getTransactionCount(signer.address,'pending')
  ]);
  const gasLimit=(estimate*125n+99n)/100n,gasPrice=fees.gasPrice;
  if(nonce!==pending||!Number.isSafeInteger(nonce)||nonce<0)throw Error('UNIFIED_SERVER_ACTIVITY_NONCE_UNRESOLVED');
  if(!gasPrice||gasLimit>MAX_GAS||gasLimit*gasPrice>MAX_FEE||balance<gasLimit*gasPrice)
   throw Error('UNIFIED_SERVER_ACTIVITY_GAS_UNAVAILABLE');
  await recheckUnifiedBlock(provider,verified.block);
  const raw=await signer.signTransaction({...request,chainId:97,type:0,value:0,nonce,gasLimit,gasPrice});
  const {hash}=Transaction.from(raw);
  journal.prepare({status:'PREPARED',chainId:97,nonce,hash,method:METHOD,raw,...decision});
  const sent=await provider.broadcastTransaction(raw);
  if(sent.hash!==hash)throw Error('UNIFIED_SERVER_ACTIVITY_HASH_MISMATCH');
  journal.markBroadcast(hash);
  return {state:'SUBMITTED',hash,wallet:decision.wallet};
 }finally{journal.close();}
}

function readPrivate(filename,maxBytes){
 const fd=fs.openSync(filename,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const stat=fs.fstatSync(fd);
  if(!stat.isFile()||stat.uid!==process.getuid()||(stat.mode&0o077)!==0||stat.size>maxBytes)
   throw Error('UNIFIED_SERVER_ACTIVITY_PRIVATE_FILE_REQUIRED');
  return fs.readFileSync(fd,'utf8');
 }finally{fs.closeSync(fd);}
}

async function main(){
 const [mode,rpc,digest,...rest]=process.argv.slice(2);
 if(mode==='--init-key'&&rpc===undefined&&process.getuid()===0){
  console.log('UNIFIED_SERVER_ACTIVATOR_ADDRESS='+initializeWorkerKey(KEY_FILE));
  return;
 }
 if(!['--check','--apply'].includes(mode)||!RPCS.has(rpc)||rest.length)
  throw Error('UNIFIED_SERVER_ACTIVITY_ARGUMENTS_INVALID');
 const directory=SERVER_ACTIVATION_PROFILE.stateDirectory;
 const proof=readPinnedProof(path.join(directory,'deployment-proof.json'),digest);
 const policy=JSON.parse(readPrivate(path.join(directory,'approved-wallets.json'),8192));
 const provider=createUnifiedRpcProvider(rpc);
 try{
  const signer=new Wallet(readPrivate(KEY_FILE,128).trim(),provider);
  const result=await runServerActivation({provider,signer,proof,policy,
   journalDirectory:path.join(directory,'activation-journal'),apply:mode==='--apply'});
  console.log('UNIFIED_SERVER_ACTIVITY '+JSON.stringify(result));
  if(result.state==='REVERTED')process.exitCode=1;
 }finally{provider.destroy();}
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))
 main().catch(error=>{
  const code=String(error?.message);
  console.error(/^UNIFIED_[A-Z0-9_]{3,110}$/.test(code)?code:'UNIFIED_SERVER_ACTIVITY_FAILED');
  process.exitCode=1;
 });
