import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {unifiedWalletEnabled,v3ParseReleaseConfig,V3_OLD_V2_ADDRESS} from '../src/v3-site-config';
import {siteRoute} from '../src/site-route';

const confirmed={
 address:'0x1234567890123456789012345678901234567890',
 runtimeHash:'0x'+'a'.repeat(64),deploymentTx:'0x'+'b'.repeat(64)
};
const file=(path:string)=>fs.readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
describe('Global V3 testnet site: no unverified balances or automatic V2 migration',()=>{
 it('limits server-activation testnet wallet writes to its separate route',()=>{
  const mode='server-activation-testnet';
  const cfg=v3ParseReleaseConfig({...confirmed,unifiedMode:mode,
   book:'0x'+'2'.repeat(40),bookRuntimeHash:confirmed.runtimeHash,
   network:'0x'+'3'.repeat(40),networkRuntimeHash:confirmed.runtimeHash});
  expect(cfg?.unified).toMatchObject({serverActivation:true,portfolio:true,singleCapital:true,manualReinvest:true});
  const enabled=(path:string)=>unifiedWalletEnabled(cfg,path,true,'verified-testnet','verified-isolated-testnet',mode);
  expect(enabled('/server-activation-test/')).toBe(true);
  expect(enabled('/')).toBe(false);
  expect(enabled('/portfolio-test/')).toBe(false);
 });
 it('keeps the off-chain policy preview on its own route',()=>{
  const cfg=v3ParseReleaseConfig({...confirmed,unifiedMode:'server-policy-testnet',
   book:'0x'+'2'.repeat(40),bookRuntimeHash:confirmed.runtimeHash,
   network:'0x'+'3'.repeat(40),networkRuntimeHash:confirmed.runtimeHash});
  expect(cfg?.unified).toMatchObject({serverPolicy:true,serverActivation:true,portfolio:true});
  const enabled=(path:string)=>unifiedWalletEnabled(cfg,path,true,'verified-testnet','verified-isolated-testnet','server-policy-testnet');
  expect(enabled('/server-policy-test/')).toBe(true);
  expect(enabled('/server-activation-test/')).toBe(false);
  expect(enabled('/')).toBe(false);
 });
 it('enables the primary V10 panel only for its configured testnet deployment',()=>{
  const mode='server-policy-testnet';
  const cfg=v3ParseReleaseConfig({...confirmed,address:'0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7',
   deploymentTx:'0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d',
   unifiedMode:mode,book:'0x'+'2'.repeat(40),bookRuntimeHash:confirmed.runtimeHash,
   network:'0x'+'3'.repeat(40),networkRuntimeHash:confirmed.runtimeHash});
  const enabled=(path:string,primary=mode,writes='verified-isolated-testnet')=>
   unifiedWalletEnabled(cfg,path,true,'verified-testnet',writes,primary);
  expect(enabled('/')).toBe(true);
  expect(enabled('/index.html')).toBe(true);
  expect(enabled('/portfolio-test/')).toBe(false);
  expect(enabled('/','')).toBe(false);
  expect(enabled('/',mode,'')).toBe(false);
 });
 it('requires a real pinned NEW address plus exact runtime hash and deployment tx',()=>{
  expect(v3ParseReleaseConfig({})).toBe(null);
  expect(v3ParseReleaseConfig({...confirmed,address:V3_OLD_V2_ADDRESS})).toBe(null);
  expect(v3ParseReleaseConfig({...confirmed,runtimeHash:'0x123'})).toBe(null);
  expect(v3ParseReleaseConfig({...confirmed,deploymentTx:'0x000'})).toBe(null);
  expect(v3ParseReleaseConfig(confirmed)?.address).toBe(confirmed.address);
 });
 it('retires the V2 entry point in a verified V3 release',()=>{
  const root=file('Root.tsx');
  expect(root).toContain("const DashboardV2=!v3Only?lazy(()=>import('./V2Dashboard')):null");
  expect(root).toContain("const DashboardV3=lazy(()=>import('./V3Dashboard'))");
  expect(root).toContain("VITE_V3_PRIMARY_DASHBOARD==='verified-testnet'");
  const opts={v3Only:true,hourlyTest:false,landingAtRoot:true};
  expect(siteRoute('#v2-dashboard',opts)).toBe('v3');
  expect(siteRoute('#v3-dashboard',opts)).toBe('v3');
  expect(siteRoute('#dashboard',opts)).toBe('v3');
  for(const hash of ['#dashboard/admin','#dashboard/history','#dashboard/market','#dashboard/notifications','#dashboard/admin-notifications','#dashboard/tickets','#dashboard/announcements']){
   expect(siteRoute(hash,opts)).toBe('v3');
   expect(siteRoute(hash,{...opts,v3Only:false})).toBe('landing');
  }
  expect(file('V3Dashboard.tsx')).not.toContain('href="#v2-dashboard"');
 });
 it('preserves the main landing and keeps the isolated hourly page on the dashboard',()=>{
  const main={v3Only:true,hourlyTest:true,landingAtRoot:true};
  const hourly={...main,landingAtRoot:false};
  expect(siteRoute('',main)).toBe('landing');
  expect(siteRoute('#',main)).toBe('landing');
  expect(siteRoute('#dashboard',main)).toBe('v3');
  expect(siteRoute('',hourly)).toBe('v3');
  expect(siteRoute('#',hourly)).toBe('v3');
  expect(siteRoute('#marketplace',hourly)).toBe('landing');
 });
 it('V3 money reads require verified bytecode and do not import old V2 contract state',()=>{
  const code=file('v3-chain.ts');
  for(const required of [
   'v3ParseReleaseConfig','v3ReadSession(walletProvider,wallet,config,Boolean(config?.unified),startReader,deadlineAt,minimumBlock)',
   'readVerifiedV3Snapshot(session,wallet,config!',
   'const selection=readWalletSelection(walletProvider)',
   'Number(BigInt(String(chain)))!==V3_TESTNET_CHAIN_ID',
   "provider.getCode(config.address,'latest')",
   'provider.getTransactionReceipt(config.deploymentTx)',
   'V3_EXPECTED_MANAGER',
   'V3_EXPECTED_FEE_RECEIVER',
   "keccak256(code).toLowerCase()!==config.runtimeHash",
   'getAddress(asset)!==V3_TEST_TOKEN',
   'vault.users(wallet,options)',
   'vault.positionCount(wallet,options)',
   'vault.claimableDaily(wallet,id,options)',
   'vault.claimableCompound(wallet,id,options)',
   'vault.cashStatus(options)',
   'vault.profitWithdrawalCap(wallet,options)'
  ])expect(code).toContain(required);
  const walletReads=file('wallet-read.ts');
  expect(walletReads).toContain("readWalletValue(provider,'eth_accounts')");
  expect(walletReads).toContain("readWalletValue(provider,'eth_chainId')");
  expect(code).not.toContain('/api/config');
  expect(code).not.toContain('TRADES_VAULT_ADDRESS');
  expect(code).not.toContain('0x4C0F6141b18971db4b14e45c0bE8CddB09febc14');
 });
 it('uses reviewed Global theme/mobile nav while showing testnet USDT claims separately from funded payouts',()=>{
  const dashboard=file('V3Dashboard.tsx');
  expect(dashboard).toContain("import './v2-signature-dashboard.css'");
  expect(dashboard).toContain('gv2-mobile-bottom');
  expect(dashboard).toMatch(/<V3ClaimsReadout[^>]+verifiedLedger=\{view\.ledger\}/);
  const overview=dashboard.slice(dashboard.indexOf('<V3ClassicOverview'),dashboard.indexOf('</V3ClassicOverview>'));
  expect(overview).toMatch(/<V3ClaimsReadout[\s\S]+Personal accrued claims[\s\S]+Vault test-token cash[\s\S]+<V3LiveDeposits/);
  expect(file('v3-digital.css')).toMatch(/@media\(max-width:600px\)[\s\S]*?\.gv3-claims-readout \.gv3-claim-grid\{grid-template-columns:minmax\(0,1fr\)/);
  expect(dashboard).toContain('Test tokens only. No monetary value.');
  expect(dashboard).toContain('This test deposit locks principal for 90 days.');
  expect(dashboard).toContain("tab==='profile'&&<V3SeparateTestAccounts");
  expect(file('V3AccountWithdrawalForm.tsx')).toContain('Requests need manager approval and actual test-token funding before payment.');
  expect(dashboard).toContain('10% to each original fee wallet');
  expect(dashboard).toContain('Unfunded total obligations');
  expect(dashboard).not.toContain('DEMO_BALANCE');
  expect(dashboard).not.toContain('localStorage.setItem');
 });
 it('V3 profit-on-profit does not require manager sign-off and payments always do',()=>{
  const actions=file('v3-actions.ts');
  expect(actions).toContain("'checkInAndAccrue'");
  expect(actions).toContain("'approveWithdrawal'");
  expect(actions).toContain('Only the authorized V3 manager');
  expect(actions).toContain('sendV3FundWithdrawal');
  expect(actions).toContain('WithdrawalPaid');
  expect(actions).toContain('getAddress(row.beneficiary)');
  expect(actions).toContain('approve(config.address,amount)');
  expect(actions).toContain('v3ReadSession(walletProvider,wallet,config)');
  expect(actions).not.toMatch(/\bmint\(/);
 });
});
