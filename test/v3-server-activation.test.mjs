import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet,ZeroAddress,parseEther,toQuantity} from 'ethers';
import {deployUnifiedIsolated} from '../scripts/deploy-v3-unified-isolated.mjs';
import {deploymentArtifact} from '../scripts/v3-unified-deploy-preflight.mjs';
import {planUnifiedPreviewSite} from '../scripts/v3-unified-site-preview-preflight.mjs';
import {parseActivationPolicy,runServerActivation} from '../scripts/run-v3-server-activation.mjs';
import {SERVER_ACTIVATION_PROFILE,UNIFIED_MANAGER,UNIFIED_TOKEN} from '../scripts/v3-unified-release-pins.mjs';

const profile=SERVER_ACTIVATION_PROFILE;
const mined=async sent=>(await sent).wait();

test('server approval policy rejects malformed, zero and duplicate wallets',()=>{
 const wallet='0x'+'1'.repeat(40);
 assert.deepEqual(parseActivationPolicy([{wallet,enabled:false}]),[{wallet,enabled:false}]);
 for(const entries of [null,[{wallet}],[{wallet,enabled:'true'}],[{wallet:ZeroAddress,enabled:true}],
  [{wallet,enabled:true},{wallet,enabled:false}]]){
  assert.throws(()=>parseActivationPolicy(entries),/UNIFIED_SERVER_ACTIVITY_POLICY_INVALID/);
 }
});

test('V9 server-only activation gates actual portfolio accrual on isolated chain 97', {timeout:300000},async t=>{
 const artifacts=deploymentArtifact(profile).compile();
 const chain=ganache.provider({logging:{quiet:true},chain:{chainId:97,hardfork:'shanghai'},
  miner:{blockGasLimit:30000000,timestampIncrement:1},wallet:{unlockedAccounts:[UNIFIED_MANAGER]}});
 const provider=new BrowserProvider(chain,undefined,{cacheTimeout:-1});
 provider.pollingInterval=20;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'global-server-activation-'));
 t.after(async()=>{provider.destroy();await chain.disconnect();fs.rmSync(directory,{recursive:true,force:true});});
 const mine=()=>chain.request({method:'evm_mine',params:[]});
 const confirm=async()=>{await mine();await mine();};
 const advance=async seconds=>{await chain.request({method:'evm_increaseTime',params:[seconds]});await mine();await confirm();};
 const [operator,member,other]=await provider.listAccounts();
 const mock=JSON.parse(fs.readFileSync('artifacts/MockToken.json'));
 const tokenImplementation=await new ContractFactory(mock.abi,mock.evm.bytecode.object,operator).deploy(18);
 await tokenImplementation.waitForDeployment();
 await chain.request({method:'evm_setAccountCode',params:[UNIFIED_TOKEN,await provider.getCode(tokenImplementation.target)]});
 await chain.request({method:'evm_setAccountBalance',params:[UNIFIED_MANAGER,toQuantity(parseEther('5'))]});
 await confirm();
 const keys=Object.values(chain.getInitialAccounts());
 const deployer=new Wallet(keys[8].secretKey,provider),activator=new Wallet(keys[7].secretKey,provider);
 const proof=await deployUnifiedIsolated({provider,signer:deployer,directory,expectedDeployer:deployer.address,profile,
  compile:()=>artifacts,waitReceipt:async(reader,hash)=>{await confirm();return reader.getTransactionReceipt(hash);}});
 const sha='1'.repeat(40);
 const site=await planUnifiedPreviewSite({provider,proof,sourceSha:sha,expectedSourceSha:sha,profile});
 assert.equal(site.routeCandidate,'/server-activation-test/');
 assert.equal(site.env.VITE_V3_UNIFIED_MODE,'server-activation-testnet');
 const manager=await provider.getSigner(UNIFIED_MANAGER);
 const vault=new Contract(proof.vault,artifacts.GlobalV3ServerActivationTestnet.abi,manager);
 const book=new Contract(proof.book,artifacts.SingleCapitalBook.abi,provider);
 const token=new Contract(UNIFIED_TOKEN,mock.abi,operator);
 const wallet=member.address,approvals=[{wallet,enabled:true}];
 const run=(policy=approvals,apply=true)=>runServerActivation({provider,signer:activator,proof,policy,apply,
  expectedDeployer:deployer.address,journalDirectory:path.join(directory,'activation')});
 const role=await vault.SERVER_ACTIVATOR_ROLE();
 const set=vault.connect(activator).setServerActivity;
 const inactive=async()=>assert.equal(await vault.isEligible(wallet),false);
 const activate=async(policy=approvals)=>{
  const submitted=await run(policy);
  assert.equal(submitted.state,'SUBMITTED');
  await confirm();
  const confirmed=await run(policy);
  assert.equal(confirmed.wallet,wallet);
  assert.equal(confirmed.hash,submitted.hash);
  assert.ok(BigInt(confirmed.serverFeeWei)>0n);
  return confirmed;
 };

 await t.test('rejects wallet and manager self-activation and preserves V7 eligibility requirements',async()=>{
  await assert.rejects(run(),/UNIFIED_SERVER_ACTIVITY_LIMITED_ROLE_REQUIRED/);
  await mined(vault.grantRole(role,activator.address));
  await assert.rejects(set.staticCall(wallet,0,true),/NotEligible/);
  await mined(vault.connect(member).register(ZeroAddress));
  await assert.rejects(set.staticCall(wallet,0,true),/NotEligible/);
  await mined(token.mint(wallet,parseEther('1000')));
  await mined(token.connect(member).approve(vault.target,parseEther('1000')));
  await mined(vault.connect(member).deposit(parseEther('1000'),ZeroAddress,{gasLimit:7_000_000}));
  await confirm();
  await assert.rejects(vault.connect(member).checkIn(),/ServerActivationRequired/);
  await assert.rejects(vault.connect(member).checkInAndAccrue([0]),/ServerActivationRequired/);
  await assert.rejects(vault.connect(member).setServerActivity.staticCall(wallet,0,true),/AccessControlUnauthorizedAccount/);
  await assert.rejects(vault.setServerActivity.staticCall(wallet,0,true),/AccessControlUnauthorizedAccount/);
  await inactive();
  await assert.rejects(vault.accrueDaily.staticCall(wallet,0),/NotEligible/);
  assert.equal((await run([])).state,'NO_ACTIVITY_CHANGE');
  assert.equal((await run(approvals,false)).state,'DRY_RUN');
  await inactive();
 });

 await t.test('charges only the activator and records the existing hourly test rate after activation',async()=>{
  const [balance,nonce]=await Promise.all([provider.getBalance(wallet),provider.getTransactionCount(wallet)]);
  assert.equal((await activate()).state,'ACTIVE_CONFIRMED');
  assert.equal(await provider.getBalance(wallet),balance);
  assert.equal(await provider.getTransactionCount(wallet),nonce);
  assert.equal(await vault.isEligible(wallet),true);
  assert.equal((await run()).state,'NO_ACTIVITY_CHANGE');
  await assert.rejects(set.staticCall(wallet,0,true),/WrongState/);
  await assert.rejects(set.staticCall(wallet,(await vault.users(wallet)).lastCheckIn,true),/Locked/);
  await advance(3601);
  await mined(vault.connect(operator).accrueDaily(wallet,0,{gasLimit:3_000_000}));
  const position=await book.position(wallet);
  assert.equal(position.daily,parseEther('7'));
  assert.equal(position.compound,0n);
 });

 await t.test('retries the same journaled transaction, renews before expiry, and observes expiry and revocation',async()=>{
  const previous=(await vault.users(wallet)).lastCheckIn;
  await advance(22*3600);
  const broadcast=provider.broadcastTransaction.bind(provider);
  provider.broadcastTransaction=async()=>{throw Error('interrupted before broadcast');};
  try{await assert.rejects(run(),/interrupted before broadcast/);}
  finally{provider.broadcastTransaction=broadcast;}
  assert.equal((await run(approvals,false)).state,'PENDING_RECONCILIATION');
  const prepared=JSON.parse(fs.readFileSync(path.join(directory,'activation','pending.json')));
  await assert.rejects(run([]),/UNIFIED_SERVER_ACTIVITY_PREPARED_POLICY_CHANGED/);
  assert.equal((await run()).hash,prepared.hash);
  await confirm();
  assert.equal((await run()).state,'ACTIVE_CONFIRMED');
  assert.ok((await vault.users(wallet)).lastCheckIn>previous);
  assert.equal(await vault.isEligible(wallet),true);
  await advance(86401);
  await inactive();
  await assert.rejects(vault.accrueReinvestmentPage.staticCall(wallet,0,1),/NotEligible/);
  assert.equal((await activate()).state,'ACTIVE_CONFIRMED');
  await mined(vault.setPaused(true));
  await confirm();
  assert.equal((await activate([{wallet,enabled:false}])).state,'REVOKED_CONFIRMED');
  assert.equal((await vault.users(wallet)).lastCheckIn,0n);
  assert.equal((await run()).state,'NO_ACTIVITY_CHANGE');
  await mined(vault.setPaused(false));
  await mined(vault.setSuspended(wallet,true));
  await confirm();
  assert.equal((await run()).state,'NO_ACTIVITY_CHANGE');
  await assert.rejects(set.staticCall(wallet,0,true),/NotEligible/);
  await inactive();
 });

 await t.test('checks VIP and role revocation separately from capital',async()=>{
  await mined(vault.connect(other).register(ZeroAddress));
  await mined(vault.setVipKyc(other.address,true));
  await mined(token.mint(other.address,parseEther('50001')));
  await mined(token.connect(other).approve(vault.target,parseEther('50001')));
  await mined(vault.connect(other).deposit(parseEther('50001'),ZeroAddress,{gasLimit:7_000_000}));
  await mined(vault.setVipKyc(other.address,false));
  await confirm();
  const vip=[{wallet:other.address,enabled:true}];
  assert.equal((await run(vip)).state,'NO_ACTIVITY_CHANGE');
  await assert.rejects(set.staticCall(other.address,0,true),/NotEligible/);
  await mined(vault.setVipKyc(other.address,true));
  await confirm();
  assert.equal((await run(vip,false)).state,'DRY_RUN');
  await mined(vault.revokeRole(role,activator.address));
  await assert.rejects(run(vip),/UNIFIED_SERVER_ACTIVITY_LIMITED_ROLE_REQUIRED/);
 });
});
