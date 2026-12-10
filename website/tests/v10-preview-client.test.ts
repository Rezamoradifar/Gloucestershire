import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Wallet,getBytes,verifyMessage} from 'ethers';
import {v10PreviewActivity,V10_PREVIEW_VAULT as vault} from '../src/v10-preview-client';
const injected=vi.hoisted(()=>({request:vi.fn()}));
vi.mock('../src/wallet',()=>({getWalletProvider:()=>injected}));
const wallet=Wallet.createRandom(),origin='https://globaldroptrade.online',nonce='a'.repeat(48);
const identity={version:1,chainId:97,vault,scope:'preview-access',financialWrites:false,earningsEnabled:false};
function service(change=(x:string)=>x,overrides={}){
 const message=change(['GlobalDropTrade 24-hour preview access','Origin: '+origin,'Chain: 97','Contract: '+vault,'Wallet: '+wallet.address,'Nonce: '+nonce,'Expires: '+new Date(Date.now()+300000).toISOString(),'Activate my V10 testnet preview access for 24 hours. No earnings, network fee, transaction or token approval.'].join('\n'));
 const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
  expect(url).toContain('/api/v10/preview-activity/');
  if(url.endsWith('/challenge'))return new Response(JSON.stringify({...identity,nonce,message}));
  if(url.endsWith('/activate'))expect(verifyMessage(message,JSON.parse(init.body as string).signature)).toBe(wallet.address);
  const at=Math.floor(Date.now()/1000);
  return new Response(JSON.stringify({...identity,wallet:wallet.address,checkedAt:at,activatedAt:at,activeUntil:at+86400,active:true,...overrides}));
 });
 vi.stubGlobal('fetch',fetcher);return v10PreviewActivity(vault,wallet.address);
}
beforeEach(()=>{
 vi.stubGlobal('window',{location:{origin}});
 injected.request.mockReset();
 injected.request.mockImplementation(async({method,params})=>{
  if(method==='eth_accounts')return [wallet.address];
  if(method==='eth_chainId')return '0x61';
  if(method==='personal_sign')return wallet.signMessage(getBytes(params[0]));
  throw Error('Unexpected wallet method '+method);
 });
});
afterEach(()=>vi.unstubAllGlobals());
describe('V10 preview access',()=>{
 it('signs only one access message, no transaction',async()=>{
  const result=await service().activate(()=>true);expect(result.active).toBe(true);
  expect(injected.request.mock.calls.map(([r])=>r.method).filter(m=>!['eth_chainId','eth_accounts'].includes(m))).toEqual(['personal_sign']);
 });
 it('rejects altered consent before prompting the wallet',async()=>{
  await expect(service(x=>x.replace('No earnings,','Earnings enabled,')).activate(()=>true)).rejects.toThrow('does not match');
  expect(injected.request.mock.calls.map(([r])=>r.method)).not.toContain('personal_sign');
 });
 it('rejects a receipt that claims financial activity',async()=>{
  await expect(service(undefined,{earningsEnabled:true}).read()).rejects.toThrow('identity');
 });
});
