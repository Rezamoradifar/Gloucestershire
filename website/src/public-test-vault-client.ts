import {BrowserProvider,Contract,FetchRequest,Interface,JsonRpcProvider,getAddress,keccak256,parseEther,type TransactionReceipt} from 'ethers';
import type {WalletProvider} from './wallet';
import artifact from './generated/public-test-vault.json';

export const TEST_TOKEN=artifact.token;
export const TEST_VAULT_HASH=artifact.runtimeHash;
export const TEST_CHAIN=97;
export const TEST_LIMIT=parseEther('10000');
export const tokenABI=['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)','function mint(address,uint256)'];
const vaultABI=['function principal(address) view returns(uint256)','function registered(address) view returns(bool)','function reserveStatus() view returns(uint256,uint256,bool)','function deposit(uint256)','function withdraw(uint256)','function memberCount() view returns(uint256)'];
const rpc=['https://bsc-testnet-dataseed.bnbchain.org','https://bsc-testnet-rpc.publicnode.com'];
export type TestProof={version:1;chainId:97;address:string;deploymentTx:string};
export type VerifiedProof=TestProof&{checkedBlock:number};
export function testAmount(input:string){
 if(!/^(?:0|[1-9]\d{0,4})(?:\.\d{1,6})?$/.test(input))throw Error('Enter 0.000001 to 10,000 TUSDT; maximum 6 decimal places.');
 const value=parseEther(input);if(value<=0n||value>TEST_LIMIT)throw Error('Amount must be greater than zero and at most 10,000 test tokens.');return value;
}
export function parseProof(x:unknown):TestProof|null{
 if(x===null)return null;
 if(!x||typeof x!=='object')throw Error('Invalid test vault deployment proof.');
 const v=x as Record<string,unknown>;
 if(v.version===1&&v.chainId===97&&v.status==='pending'&&Object.keys(v).every(k=>['version','chainId','status'].includes(k)))return null;
 if(v.version!==1||v.chainId!==97||typeof v.address!=='string'||typeof v.deploymentTx!=='string'||!/^0x[0-9a-f]{64}$/i.test(v.deploymentTx))throw Error('Invalid test vault deployment proof.');
 const address=getAddress(v.address);
 if(address.toLowerCase()===TEST_TOKEN.toLowerCase())throw Error('Test vault address cannot equal token address.');
 return {version:1,chainId:97,address,deploymentTx:v.deploymentTx.toLowerCase()};
}
function readers(){return rpc.map(url=>{const req=new FetchRequest(url);req.timeout=12000;return new JsonRpcProvider(req,97,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});});}
async function consensus<T>(work:(p:JsonRpcProvider,block:number)=>Promise<T>){
 const ps=readers();
 try{
  const chains=await Promise.all(ps.map(p=>p.send('eth_chainId',[])));
  if(chains.some(c=>Number(c)!==97))throw Error('A public RPC returned an incorrect chain.');
  const heads=await Promise.all(ps.map(p=>p.getBlockNumber()));const block=Math.min(...heads)-3;
  const blocks=await Promise.all(ps.map(p=>p.getBlock(block)));
  if(block<=0||!blocks[0]?.hash||blocks[0].hash!==blocks[1]?.hash)throw Error('Confirmed Testnet RPCs disagree.');
  const values=await Promise.all(ps.map(p=>work(p,block)));
  const serialize=(x:T)=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
  if(serialize(values[0])!==serialize(values[1]))throw Error('Confirmed Testnet state differs between providers.');
  const again=await Promise.all(ps.map(p=>p.getBlock(block)));
  if(again.some(b=>b?.hash!==blocks[0]?.hash))throw Error('Testnet block changed.');
  return {value:values[0],block};
 }finally{ps.forEach(p=>p.destroy());}
}
export async function verifyTestToken(){
 await consensus(async(p,b)=>{if(keccak256(await p.getCode(TEST_TOKEN,b))!==artifact.tokenRuntimeHash)throw Error('Test USDT runtime identity mismatch.');return true;});
}
export async function verifyTestProof(proof:TestProof):Promise<VerifiedProof>{
 const {block}=await consensus(async(p,b)=>{
  const [token,vault,receipt,tx]=await Promise.all([p.getCode(TEST_TOKEN,b),p.getCode(proof.address,b),p.getTransactionReceipt(proof.deploymentTx),p.getTransaction(proof.deploymentTx)]);
  if(keccak256(token)!==artifact.tokenRuntimeHash||keccak256(vault)!==artifact.runtimeHash||
     !receipt||receipt.status!==1||!receipt.contractAddress||getAddress(receipt.contractAddress)!==proof.address||receipt.blockNumber>b||
     !tx||tx.to!==null||tx.chainId!==97n||tx.value!==0n||keccak256(tx.data)!==artifact.creationHash)
   throw Error('Independent test-vault deployment could not be verified.');
  return {address:proof.address,block:receipt.blockNumber,hash:receipt.blockHash};
 });
 return {...proof,checkedBlock:block};
}
export async function readTestVault(proof:VerifiedProof,wallet:string){
 const member=getAddress(wallet);
 const {value,block}=await consensus(async(p,b)=>{
  if(keccak256(await p.getCode(proof.address,b))!==artifact.runtimeHash||keccak256(await p.getCode(TEST_TOKEN,b))!==artifact.tokenRuntimeHash)throw Error('Test vault or token changed.');
  const token=new Contract(TEST_TOKEN,tokenABI,p),vault=new Contract(proof.address,vaultABI,p),at={blockTag:b};
  const [balance,allowance,principal,registered,reserve,members]=await Promise.all([token.balanceOf(member,at),token.allowance(member,proof.address,at),vault.principal(member,at),vault.registered(member,at),vault.reserveStatus(at),vault.memberCount(at)]);
  return {balance:BigInt(balance),allowance:BigInt(allowance),principal:BigInt(principal),registered:Boolean(registered),cash:BigInt(reserve[0]),claims:BigInt(reserve[1]),covered:Boolean(reserve[2]),members:BigInt(members)};
 });
 return {...value,block};
}
export async function walletIdentity(provider:WalletProvider){
 const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
 const wallet=Array.isArray(accounts)&&typeof accounts[0]==='string'?getAddress(accounts[0]):'';
 return {wallet,chain:Number(chain)};
}
async function signerFor(provider:WalletProvider,wallet:string){
 const current=await walletIdentity(provider);
 if(current.wallet!==wallet||current.chain!==97)throw Error('Use the selected wallet on BNB Testnet (97).');
 const browser=new BrowserProvider(provider,97,{cacheTimeout:-1});const signer=await browser.getSigner(wallet);
 if(await signer.getAddress()!==wallet)throw Error('Wallet changed.');
 if(keccak256(await browser.getCode(TEST_TOKEN))!==artifact.tokenRuntimeHash)throw Error('Wallet RPC token identity mismatch.');
 return {browser,signer};
}
async function submit(provider:WalletProvider,wallet:string,proof:VerifiedProof|null,op:'approve'|'deposit'|'withdraw'|'revoke'|'mint'|'deploy',n=0n){
 if(op!=='deploy'){
  if(!proof)throw Error('Verified independent test vault is not published.');
  await verifyTestProof(proof);
 }else await verifyTestToken();
 const {browser,signer}=await signerFor(provider,wallet);
 try{
  const token=new Contract(TEST_TOKEN,tokenABI,browser);
  const target=proof?.address;
  let to:string|null=null,data:string;
  if(op==='deploy')data=artifact.bytecode;
  else{
   if(!target||keccak256(await browser.getCode(target))!==artifact.runtimeHash)throw Error('Wallet RPC test vault identity mismatch.');
   const v=new Contract(target,vaultABI,browser);
   if(op==='mint'||op==='approve'||op==='revoke'){to=TEST_TOKEN;
    if(op==='mint'){if(n<=0n||n>TEST_LIMIT)throw Error('Test faucet limit per request exceeded.');data=token.interface.encodeFunctionData('mint',[wallet,n]);}
    else{
     const allowance=BigInt(await token.allowance(wallet,target));
     if(op==='approve'&&(n<=0n||n>TEST_LIMIT||allowance!==0n))throw Error('Revoke existing allowance before granting the exact new amount.');
     if(op==='approve'&&(BigInt(await v.principal(wallet))+n>TEST_LIMIT||BigInt(await token.balanceOf(wallet))<n))throw Error('Amount exceeds local test cap or wallet balance.');
     data=token.interface.encodeFunctionData('approve',[target,op==='revoke'?0n:n]);
    }
   }else{
    to=target;const reserve=await v.reserveStatus();
    if(!reserve[2])throw Error('Test reserve is underfunded.');
    if(n<=0n||n>TEST_LIMIT)throw Error('Invalid test amount.');
    const principal=BigInt(await v.principal(wallet));
    if(op==='deposit'&&(principal+n>TEST_LIMIT||BigInt(await token.allowance(wallet,target))!==n||BigInt(await token.balanceOf(wallet))<n))throw Error('Exact allowance, test balance or cap is not satisfied.');
    if(op==='withdraw'&&principal<n)throw Error('Only your recorded mock principal can be returned.');
    data=new Interface(vaultABI).encodeFunctionData(op,[n]);
   }
  }
  const last=await walletIdentity(provider);if(last.wallet!==wallet||last.chain!==97)throw Error('Wallet changed before confirmation.');
  const tx=await signer.sendTransaction({to:to??undefined,data,value:0n,chainId:97});
  if(tx.chainId!==97n||tx.from!==wallet||tx.value!==0n||tx.data.toLowerCase()!==data.toLowerCase()||(to===null?tx.to!==null:tx.to!==to))throw Error('Unexpected submitted test transaction; check your wallet.');
  const receipt=await tx.wait(1,180000);
  if(!receipt||receipt.status!==1)throw Error('Test transaction not confirmed.');
  return {hash:receipt.hash,address:receipt.contractAddress??null};
 }finally{browser.destroy();}
}
export const submitTestAction=submit;
