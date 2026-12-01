import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet,ZeroAddress,parseEther,toQuantity} from 'ethers';
import {deployUnifiedIsolated} from '../scripts/deploy-v3-unified-isolated.mjs';
import {deploymentArtifact} from '../scripts/v3-unified-deploy-preflight.mjs';
import {planUnifiedPreviewSite} from '../scripts/v3-unified-site-preview-preflight.mjs';
import {runUnifiedKeeperCycle} from '../scripts/run-v3-unified-keeper-cycle.mjs';
import {keeperActivityAllowed,prepareServerActivityStorage,readServerActivity,updateServerActivity} from '../scripts/v3-server-activity-policy.mjs';
import {SERVER_POLICY_PROFILE as profile,UNIFIED_MANAGER,UNIFIED_TOKEN} from '../scripts/v3-unified-release-pins.mjs';
import {createPortfolioCommunity} from '../server/community.mjs';
import {createApiServer} from '../server/trades-api.mjs';

const mined=async sent=>(await sent).wait();

test('the policy migrates to a service-readable path and is not reset by reinstalling', t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'server-policy-storage-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const legacyDirectory=path.join(directory,'private');
 fs.mkdirSync(legacyDirectory,{mode:0o700});
 const legacy=path.join(legacyDirectory,'policy.json'),filename=path.join(directory,'activity','policy.json');
 const options={filename,legacy,owner:process.getuid(),now:()=>100000};
 updateServerActivity(UNIFIED_MANAGER,UNIFIED_TOKEN,true,{...options,filename:legacy});
 const original=fs.readFileSync(legacy);
 const mask=process.umask(0o077);
 try{prepareServerActivityStorage(UNIFIED_MANAGER,options);}finally{process.umask(mask);}
 assert.equal(fs.statSync(legacyDirectory).mode&0o777,0o700);
 assert.equal(fs.statSync(path.dirname(filename)).mode&0o777,0o755);
 assert.equal(fs.statSync(filename).mode&0o777,0o644);
 assert.equal(readServerActivity(UNIFIED_MANAGER,UNIFIED_TOKEN,options).activatedAt,100000);
 updateServerActivity(UNIFIED_MANAGER,UNIFIED_TOKEN,false,options);
 prepareServerActivityStorage(UNIFIED_MANAGER,options);
 assert.equal(readServerActivity(UNIFIED_MANAGER,UNIFIED_TOKEN,options).active,false);
 assert.deepEqual(fs.readFileSync(legacy),original);
 fs.chmodSync(path.dirname(filename),0o777);
 assert.throws(()=>prepareServerActivityStorage(UNIFIED_MANAGER,options),/POLICY_DIRECTORY_UNSAFE/);
});

test('portfolio accrual follows the server policy without a wallet or contract activation transaction',
 {timeout:300000},async t=>{
 const artifacts=deploymentArtifact(profile).compile();
 const chain=ganache.provider({logging:{quiet:true},chain:{chainId:97,hardfork:'shanghai'},
  miner:{blockGasLimit:30000000,timestampIncrement:1},wallet:{unlockedAccounts:[UNIFIED_MANAGER]}});
 const provider=new BrowserProvider(chain,undefined,{cacheTimeout:-1});
 provider.pollingInterval=20;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'global-server-policy-'));
 t.after(async()=>{provider.destroy();await chain.disconnect();fs.rmSync(directory,{recursive:true,force:true});});
 const mine=()=>chain.request({method:'evm_mine',params:[]});
 const confirm=async()=>{await mine();await mine();};
 const advance=async seconds=>{await chain.request({method:'evm_increaseTime',params:[seconds]});await mine();await confirm();};
 const confirmed=async(reader,hash)=>{await confirm();return reader.getTransactionReceipt(hash);};
 const [funder,member,other]=await provider.listAccounts();
 const mock=JSON.parse(fs.readFileSync('artifacts/MockToken.json'));
 const tokenImplementation=await new ContractFactory(mock.abi,mock.evm.bytecode.object,funder).deploy(18);
 await tokenImplementation.waitForDeployment();
 await chain.request({method:'evm_setAccountCode',params:[UNIFIED_TOKEN,await provider.getCode(tokenImplementation.target)]});
 await chain.request({method:'evm_setAccountBalance',params:[UNIFIED_MANAGER,toQuantity(parseEther('5'))]});
 await confirm();
 const keys=Object.values(chain.getInitialAccounts());
 const deployer=new Wallet(keys[8].secretKey,provider),keeper=new Wallet(keys[7].secretKey,provider);
 const proof=await deployUnifiedIsolated({provider,signer:deployer,directory,expectedDeployer:deployer.address,
  profile,compile:()=>artifacts,waitReceipt:confirmed});
 const sha='1'.repeat(40);
 const site=await planUnifiedPreviewSite({provider,proof,sourceSha:sha,expectedSourceSha:sha,profile});
 assert.equal(site.routeCandidate,'/server-policy-test/');
 assert.equal(site.env.VITE_V3_UNIFIED_MODE,'server-policy-testnet');
 const manager=await provider.getSigner(UNIFIED_MANAGER);
 const vault=new Contract(proof.vault,artifacts.GlobalV3ServerPolicyTestnet.abi,manager);
 const book=new Contract(proof.book,artifacts.SingleCapitalBook.abi,provider);
 const token=new Contract(UNIFIED_TOKEN,mock.abi,funder);
 const role=await vault.EARNINGS_KEEPER_ROLE();
 const wallet=member.address;
 for(const account of [member,other]){
  await mined(token.mint(account.address,parseEther('1000')));
  await mined(token.connect(account).approve(vault.target,parseEther('1000')));
  await mined(vault.connect(account).deposit(parseEther('1000'),ZeroAddress,{gasLimit:7_000_000}));
 }
 await assert.rejects(vault.connect(member).checkIn(),/ServerActivityManaged/);
 await assert.rejects(vault.connect(member).checkInAndAccrue([0]),/ServerActivityManaged/);
 await assert.rejects(vault.accrueDaily.staticCall(wallet,0),/AccessControlUnauthorizedAccount/);
 await assert.rejects(vault.connect(member).accrueReinvestmentPage.staticCall(wallet,0,1),/AccessControlUnauthorizedAccount/);
 assert.equal(vault.interface.hasFunction('setServerActivity'),false);
 await mined(vault.grantRole(role,keeper.address));
 await advance(3601);
 assert.equal(await vault.isEligible(wallet),true);

 let now=100000;
 const options={filename:path.join(directory,'policy.json'),owner:process.getuid(),now:()=>now};
 const read=who=>readServerActivity(vault.target,who,options);
 const set=enabled=>updateServerActivity(vault.target,wallet,enabled,options);
 const run=()=>runUnifiedKeeperCycle({provider,signer:keeper,proof,waitReceipt:confirmed,
  journalDirectory:path.join(directory,'journal'),activityAllowed:async who=>read(who).active});
 const originalMemberNonce=await provider.getTransactionCount(wallet);
 const originalMemberBalance=await provider.getBalance(wallet);
 const originalKeeperNonce=await provider.getTransactionCount(keeper.address);

 await t.test('missing approval prevents the normal keeper from accruing',async()=>{
  assert.equal((await run()).state,'IDLE_CHECKPOINT_RECORDED');
  assert.equal((await book.position(wallet)).daily,0n);
  assert.equal(await provider.getTransactionCount(keeper.address),originalKeeperNonce);
 });
 await t.test('approving on the server uses no gas, then the keeper records the same V7 claim',async()=>{
  const active=set(true);
  assert.equal(active.active,true);
  assert.equal(active.activeUntil,now+86400);
  assert.equal(await provider.getTransactionCount(keeper.address),originalKeeperNonce);
  assert.equal((await run()).state,'CONFIRMED_CHECKPOINT_RECORDED');
  assert.equal((await book.position(wallet)).daily,parseEther('7'));
  assert.equal((await book.position(other.address)).daily,0n);
  assert.equal(await provider.getBalance(wallet),originalMemberBalance);
  assert.equal(await provider.getTransactionCount(wallet),originalMemberNonce);
  assert.equal((await vault.users(wallet)).lastCheckIn,0n);
 });
 await t.test('expiry and revocation follow the server clock while on-chain eligibility stays valid',async()=>{
  const previousNonce=await provider.getTransactionCount(keeper.address);
  await advance(3601);
  now+=86400;
  assert.equal(read(wallet).active,false);
  assert.equal(await vault.isEligible(wallet),true);
  assert.equal((await run()).state,'IDLE_CHECKPOINT_RECORDED');
  assert.equal(await provider.getTransactionCount(keeper.address),previousNonce);
  assert.equal((await book.position(wallet)).daily,parseEther('7'));
  set(true);
  assert.equal(read(wallet).active,true);
  assert.equal(set(false).active,false);
  assert.equal((await run()).state,'IDLE_CHECKPOINT_RECORDED');
  assert.equal(await provider.getTransactionCount(keeper.address),previousNonce);
 });
 await t.test('a one-use wallet message activates the same live policy read by the keeper',async()=>{
  const reader={portfolioProfiles:[{proof,profile}],supportAuthority:()=>async()=>false};
  const community=createPortfolioCommunity(reader,{directory:path.join(directory,'community'),telegram:null,now:()=>now*1000,
   policyStatus:(target,who,activity)=>readServerActivity(target,who,{...options,...activity})});
  const server=createApiServer({publicConfig:{}},{portfolioCommunity:community});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const base=origin+'/api/v3/community/'+vault.target.toLowerCase()+'/activity/';
  const signedBy=new Wallet(keys[1].secretKey);
  assert.equal(signedBy.address,wallet);
  const keeperOptions={now:()=>now,request:(url,init)=>{
   const route=new URL(url);
   assert.equal(route.origin,'http://127.0.0.1:3115');
   return fetch(origin+route.pathname+route.search,init);
  }};
  const allowed=()=>keeperActivityAllowed(vault.target,wallet,keeperOptions);
  try{
   const status=async()=>await (await fetch(base+'status?wallet='+wallet)).json();
   const post=(route,body)=>fetch(base+route,{method:'POST',body:JSON.stringify(body)});
   const challenge=async()=>await (await post('challenge',{wallet})).json();
   async function signActivation(){
    const request=await challenge();
    return {nonce:request.nonce,signature:await signedBy.signMessage(request.message)};
   }
   assert.equal((await status()).active,false);
   assert.equal(await allowed(),false);
   const approved=set(true);
   assert.deepEqual(await status(),approved);
   set(false);now++;
   const nonceBefore=await provider.getTransactionCount(wallet);
   const request=await challenge();
   assert.match(request.message,/Activate my test earnings activity for 24 hours/);
   const invalid={nonce:request.nonce,signature:await keeper.signMessage(request.message)};
   assert.equal((await post('activate',invalid)).status,401);
   const activation={nonce:request.nonce,signature:await signedBy.signMessage(request.message)};
   const accepted=await post('activate',activation);
   assert.equal(accepted.status,200);
   const activated=await accepted.json();
   assert.equal(activated.activeUntil,now+86400);
   assert.deepEqual(await status(),activated);
   assert.equal(await allowed(),true);
   assert.equal(await provider.getTransactionCount(wallet),nonceBefore);
   assert.equal((await post('activate',activation)).status,401);
   now+=3601;
   assert.deepEqual((await (await post('activate',await signActivation())).json()).activeUntil,activated.activeUntil);
   now=activated.activeUntil;
   assert.equal(await allowed(),false);
   const renewed=await (await post('activate',await signActivation())).json();
   assert.equal(renewed.activeUntil,now+86400);
   assert.equal(await allowed(),true);
   set(false);
   assert.equal(await allowed(),false);
   fs.chmodSync(options.filename,0o666);
   const unsafe=await fetch(base+'status?wallet='+wallet);
   assert.equal(unsafe.status,500);
   await assert.rejects(allowed(),/UNIFIED_SERVER_ACTIVITY_API_UNAVAILABLE/);
   fs.chmodSync(options.filename,0o644);
   set(true);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 });
 await t.test('a revoked wallet cannot resume its saved accrual until approved again',async()=>{
  const balance=await provider.getBalance(keeper.address);
  const nonce=await provider.getTransactionCount(keeper.address);
  const original=provider.broadcastTransaction.bind(provider);
  provider.broadcastTransaction=async()=>{throw Error('interrupted before broadcast');};
  try{await assert.rejects(run(),/interrupted before broadcast/);}
  finally{provider.broadcastTransaction=original;}
  set(false);
  const blocked=await run();
  assert.equal(blocked.state,'RECEIPT_NOT_OBSERVED');
  assert.equal(blocked.transactionSent,false);
  assert.equal(await provider.getBalance(keeper.address),balance);
  assert.equal(await provider.getTransactionCount(keeper.address),nonce);
  set(true);
  assert.equal((await run()).state,'CONFIRMED_CHECKPOINT_RECORDED');
 });
});
