// Read-only recovery inventory. Never signs, deploys, funds, migrates or installs a proof.
import {Contract,FetchRequest,JsonRpcProvider,getAddress,keccak256} from 'ethers';
import {UNIFIED_TOKEN,UNIFIED_TOKEN_RUNTIME_HASH,UNIFIED_DEPLOYER,UNIFIED_MANAGER,UNIFIED_FEE_RECEIVER,PORTFOLIO_PROFILE,SERVER_POLICY_PROFILE} from './v3-unified-release-pins.mjs';
import {verifyUnifiedRelease} from './verify-v3-unified-release.mjs';
import {recheckUnifiedBlock} from './verify-v3-unified-deployment.mjs';

const rpcUrls=['https://bsc-testnet-dataseed.bnbchain.org','https://bsc-testnet-rpc.publicnode.com'];
const abi=[
 'function SINGLE_CAPITAL_VERSION() view returns(uint256)',
 'function asset() view returns(address)','function feeReceiver() view returns(address)',
 'function reinvestmentBook() view returns(address)','function networkPlan() view returns(address)',
 'function ACCRUAL_PERIOD() view returns(uint256)','function PROFIT_FEE_BPS() view returns(uint256)',
 'function PRINCIPAL_PENALTY_BPS() view returns(uint256)','function PROFIT_WITHDRAWAL_CAP_BPS() view returns(uint256)',
 'function memberCount() view returns(uint256)','function memberAt(uint256) view returns(address)',
 'function users(address) view returns(address referrer,bool registered,bool suspended,bool vipKyc,uint64 lastCheckIn,uint64 nextRequestAt,bool pendingRequest,uint256 capital,uint256 originalDeposits,uint256 reinvestments,uint256 referralAvailable,uint256 referralReserved,uint256 cumulativeReferral)',
 'function positionCount(address) view returns(uint256)',
 'function positionOf(address,uint256) view returns(tuple(uint256 principal,uint256 compoundedBasis,uint256 availableProfit,uint256 reservedProfit,uint256 reservedPrincipal,uint256 cumulativeDaily,uint256 cumulativeCompound,uint64 openedAt,uint64 lastAccruedAt,bool fromReinvestment))',
 'function networkAvailable(address) view returns(uint256)','function networkReserved(address) view returns(uint256)',
 'function withdrawalCount() view returns(uint256)','function userWithdrawalCount(address) view returns(uint256)',
 'function cashStatus() view returns(uint256 cash,uint256 principal,uint256 accruedProfit,uint256 escrowedCash,uint256 totalCashShortfall)'
];
const json=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?v.toString():v,2);
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function parseArgs(args){
 assert(/^0x[0-9a-f]{40}$/i.test(args[0]??''),'RECOVERY_PUBLIC_VAULT_REQUIRED');
 const opts={vault:getAddress(args[0].toLowerCase()),start:0,limit:10,block:null,tx:null};
 const seen=new Set();
 for(let i=1;i<args.length;i+=2){
  const flag=args[i],value=args[i+1];
  assert(value!==undefined&&!seen.has(flag),'RECOVERY_ARGUMENT_INVALID');seen.add(flag);
  if(flag==='--tx'){assert(/^0x[0-9a-f]{64}$/i.test(value),'RECOVERY_TX_INVALID');opts.tx=value.toLowerCase();continue;}
  assert(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value)),'RECOVERY_INDEX_INVALID');
  const n=Number(value);
  if(flag==='--start')opts.start=n;
  else if(flag==='--limit'){assert(n>=1&&n<=50,'RECOVERY_LIMIT_INVALID');opts.limit=n;}
  else if(flag==='--block'){assert(n>0,'RECOVERY_BLOCK_INVALID');opts.block=n;}
  else throw Error('RECOVERY_ARGUMENT_INVALID');
 }
 return opts;
}
function makeProvider(url){
 const request=new FetchRequest(url);request.timeout=15000;
 return new JsonRpcProvider(request,97,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});
}
const hashCode=async(p,address,block)=>{
 const code=await p.getCode(address,block);
 assert(/^0x(?:[0-9a-f]{2})+$/i.test(code),'RECOVERY_CODE_MISSING');
 return keccak256(code);
};
const utc=value=>value===0n?null:new Date(Number(value)*1000).toISOString();
async function snapshot(provider,opts,block){
 const at={blockTag:block.number},vault=new Contract(opts.vault,abi,provider);
 const [version,token,fees,book,network,period,profitFee,principalFee,withdrawalCap,members,withdrawals,cash]=await Promise.all([
  vault.SINGLE_CAPITAL_VERSION(at),vault.asset(at),vault.feeReceiver(at),vault.reinvestmentBook(at),vault.networkPlan(at),
  vault.ACCRUAL_PERIOD(at),vault.PROFIT_FEE_BPS(at),vault.PRINCIPAL_PENALTY_BPS(at),vault.PROFIT_WITHDRAWAL_CAP_BPS(at),
  vault.memberCount(at),vault.withdrawalCount(at),vault.cashStatus(at)
 ]);
 assert(version===7n||version===10n,'RECOVERY_NOT_SUPPORTED_PORTFOLIO');
 assert(getAddress(token)===getAddress(UNIFIED_TOKEN)&&getAddress(fees)===getAddress(UNIFIED_FEE_RECEIVER)
  &&period===3600n&&profitFee===200n&&principalFee===3000n&&withdrawalCap===1000n,'RECOVERY_PROFILE_MISMATCH');
 assert(new Set([opts.vault,getAddress(book),getAddress(network)]).size===3,'RECOVERY_COMPONENT_MISMATCH');
 const [vaultRuntimeHash,bookRuntimeHash,networkRuntimeHash,tokenRuntimeHash,bookVault,networkVault]=await Promise.all([
  hashCode(provider,opts.vault,block.number),hashCode(provider,book,block.number),hashCode(provider,network,block.number),
  hashCode(provider,token,block.number),new Contract(book,['function vault() view returns(address)'],provider).vault(at),
  new Contract(network,['function vault() view returns(address)'],provider).vault(at)
 ]);
 assert(tokenRuntimeHash===UNIFIED_TOKEN_RUNTIME_HASH&&getAddress(bookVault)===opts.vault&&getAddress(networkVault)===opts.vault,'RECOVERY_COMPONENT_MISMATCH');
 assert(members<=BigInt(Number.MAX_SAFE_INTEGER)&&BigInt(opts.start)<=members,'RECOVERY_MEMBER_PAGE_INVALID');
 const count=Number(members),end=Math.min(count,opts.start+opts.limit),page=[];
 for(let i=opts.start;i<end;i++){
  const wallet=getAddress(await vault.memberAt(i,at));
  const [u,positionCount,networkAvailable,networkReserved,requestCount]=await Promise.all([
   vault.users(wallet,at),vault.positionCount(wallet,at),vault.networkAvailable(wallet,at),vault.networkReserved(wallet,at),vault.userWithdrawalCount(wallet,at)
  ]);
  assert(u.registered&&positionCount<=1n,'RECOVERY_MEMBER_STATE_UNEXPECTED');
  const p=positionCount===1n?await vault.positionOf(wallet,0,at):null;
  page.push({index:i,wallet,referrer:u.referrer,suspended:u.suspended,vipKyc:u.vipKyc,
   originalDeposits:u.originalDeposits,capital:u.capital,reinvestments:u.reinvestments,
   referralAvailable:u.referralAvailable,referralReserved:u.referralReserved,cumulativeReferral:u.cumulativeReferral,
   networkAvailable,networkReserved,requestCount,pendingRequest:u.pendingRequest,nextRequestUtc:utc(u.nextRequestAt),
   position:p?{principal:p.principal,availableProfit:p.availableProfit,reservedProfit:p.reservedProfit,
    reservedPrincipal:p.reservedPrincipal,cumulativeDaily:p.cumulativeDaily,cumulativeCompound:p.cumulativeCompound,
    openedUtc:utc(p.openedAt),lastAccrualUtc:utc(p.lastAccruedAt)}:null});
 }
 await recheckUnifiedBlock(provider,block);
 return {vault:opts.vault,version:Number(version),token,fees,book,network,vaultRuntimeHash,bookRuntimeHash,networkRuntimeHash,tokenRuntimeHash,
  terms:{periodSeconds:Number(period),profitFeeBps:Number(profitFee),principalPenaltyBps:Number(principalFee),withdrawalCapBps:Number(withdrawalCap)},
  totals:{members:count,withdrawals,cash:cash.cash,principalLiability:cash.principal,profitLiability:cash.accruedProfit,
    reservedForPayout:cash.escrowedCash,cashShortfall:cash.totalCashShortfall},start:opts.start,nextStart:end<count?end:null,members:page};
}
async function verifiedProof(provider,opts,inventory){
 const profile=inventory.version===10?SERVER_POLICY_PROFILE:PORTFOLIO_PROFILE;
 const receipt=await provider.getTransactionReceipt(opts.tx);
 assert(receipt&&receipt.contractAddress&&getAddress(receipt.contractAddress)===opts.vault&&receipt.status===1,'RECOVERY_CREATION_RECEIPT_MISMATCH');
 const proof={status:profile.status,chainId:97,vault:opts.vault,book:inventory.book,network:inventory.network,
  token:inventory.token,manager:UNIFIED_MANAGER,feeReceiver:inventory.fees,
  deploymentTx:opts.tx,deploymentBlock:receipt.blockNumber,vaultRuntimeHash:inventory.vaultRuntimeHash,
  bookRuntimeHash:inventory.bookRuntimeHash,networkRuntimeHash:inventory.networkRuntimeHash,
  tokenRuntimeHash:inventory.tokenRuntimeHash,initcodeHash:profile.initcodeHash};
 await verifyUnifiedRelease(provider,proof,UNIFIED_DEPLOYER,profile);
 return proof;
}
async function main(){
 const opts=parseArgs(process.argv.slice(2)),providers=rpcUrls.map(makeProvider);
 try{
  const chains=await Promise.all(providers.map(p=>p.send('eth_chainId',[])));
  assert(chains.every(c=>BigInt(c)===97n),'RECOVERY_TESTNET_ONLY');
  const heads=await Promise.all(providers.map(p=>p.getBlockNumber()));
  const maxBlock=Math.min(...heads)-3,number=opts.block??maxBlock;
  assert(number>0&&number<=maxBlock,'RECOVERY_BLOCK_NOT_CONFIRMED');
  const blocks=await Promise.all(providers.map(p=>p.getBlock(number)));
  const block=blocks[0];
  assert(block&&blocks[1]&&block.hash&&block.hash===blocks[1].hash&&block.timestamp===blocks[1].timestamp,'RECOVERY_RPC_BLOCK_DISAGREEMENT');
  const inventories=await Promise.all(providers.map(p=>snapshot(p,opts,block)));
  assert(json(inventories[0])===json(inventories[1]),'RECOVERY_RPC_STATE_DISAGREEMENT');
  let proof=null;
  if(opts.tx){
   const proofs=await Promise.all(providers.map(p=>verifiedProof(p,opts,inventories[0])));
   assert(json(proofs[0])===json(proofs[1]),'RECOVERY_RPC_PROOF_DISAGREEMENT');proof=proofs[0];
  }
  await Promise.all(providers.map(p=>recheckUnifiedBlock(p,block)));
  console.log(json({status:proof?'PUBLIC_TESTNET_RELEASE_VERIFIED_READ_ONLY':'CANDIDATE_ONLY_CREATION_TX_REQUIRED',
   chainId:97,block:{number,hash:block.hash,utc:new Date(block.timestamp*1000).toISOString()},
   amounts:'Raw 18-decimal TEST token units; not money or commercial revenue',inventory:inventories[0],
   proofCandidate:proof,transactionSent:false,proofInstalled:false,localServerDataRecovered:false}));
 }finally{providers.forEach(p=>p.destroy());}
}
main().catch(error=>{console.error(/^RECOVERY_[A-Z0-9_]+$|^UNIFIED_[A-Z0-9_]+$/.test(error?.message??'')?error.message:'RECOVERY_READ_FAILED_NO_DATA_EXPORTED');process.exitCode=1;});
