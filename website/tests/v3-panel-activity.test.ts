import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Wallet,getBytes,verifyMessage} from 'ethers';
import {portfolioActivity} from '../src/v3-panel-activity';
import {portfolioSupport} from '../src/v3-support';

const wallet=vi.hoisted(()=>({request:vi.fn()}));
vi.mock('../src/wallet',()=>({getWalletProvider:()=>wallet}));
const member=Wallet.createRandom(),vault='0x'+'11'.repeat(20),origin='https://globaldroptrade.com';
const nonce='a'.repeat(48);
let selected=member.address,network='0x61';
const activityMessage=()=>['GlobalDropTrade 24-hour account activity','Origin: '+origin,'Chain: 97','Contract: '+vault,
 'Wallet: '+member.address,'Nonce: '+nonce,'Expires: '+new Date(Date.now()+300000).toISOString(),
 'Activate my account panel for 24 hours. No network fee, transaction or token approval.'].join('\n');
const now=()=>Math.floor(Date.now()/1000);
function service(message=activityMessage(),overrides={},serverPolicy=false){
 let recorded=false;
 const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
  const path=url.split('/activity/')[1],body=init.body?JSON.parse(init.body as string):null;
  expect(url).toContain('/api/v3/community/'+vault+'/activity/');expect(init.headers).not.toHaveProperty('Authorization');
  if(path==='challenge')expect(body).toEqual({wallet:member.address});
  if(path==='activate'){expect(body.nonce).toBe(nonce);expect(verifyMessage(message,body.signature)).toBe(member.address);recorded=true;}
  const result=path==='challenge'?{nonce,message}:{version:1,wallet:member.address,checkedAt:now(),active:recorded,
   activatedAt:recorded?now():null,activeUntil:recorded?now()+86400:null,...overrides};
  return new Response(JSON.stringify({...result,chainId:97,vault}));
 });
 vi.stubGlobal('fetch',fetcher);
 const support=portfolioSupport(vault,member.address,{token:'unrelated-ticket-session'});
 return {client:portfolioActivity(vault,member.address,support.request,serverPolicy),fetcher};
}
beforeEach(()=>{
 vi.stubGlobal('window',{location:{origin}});
 wallet.request.mockReset();selected=member.address;network='0x61';
 wallet.request.mockImplementation(async({method,params})=>{
  if(method==='eth_accounts')return [selected];
  if(method==='eth_chainId')return network;
  if(method==='personal_sign')return member.signMessage(getBytes(params[0]));
  throw Error('Unexpected wallet method '+method);
 });
});
afterEach(()=>vi.unstubAllGlobals());
describe('free portfolio panel activation',()=>{
 it('confirms V10 earnings activity with a message signature and no transaction',async()=>{
  const message=activityMessage().replace('Activate my account panel','Activate my test earnings activity');
  const {client}=service(message,{},true);
  expect((await client.activate(()=>true)).active).toBe(true);
  expect(wallet.request.mock.calls.map(([r])=>r.method).filter(m=>!['eth_chainId','eth_accounts'].includes(m))).toEqual(['personal_sign']);
  await expect(service(activityMessage(),{},true).client.activate(()=>true)).rejects.toThrow('does not match');
 });
 it('reads with no wallet call, signs exactly one message, verifies the receipt and never requests gas',async()=>{
  const {client,fetcher}=service();expect((await client.read()).active).toBe(false);expect(wallet.request).not.toHaveBeenCalled();
  const confirmed=await client.activate(()=>true);expect(confirmed.active).toBe(true);
  expect(confirmed.activeUntil).toBe(confirmed.activatedAt!+86400);expect((await client.read()).wallet).toBe(member.address);
  expect(wallet.request.mock.calls.map(([r])=>r.method).filter(m=>!['eth_chainId','eth_accounts'].includes(m))).toEqual(['personal_sign']);
  expect(fetcher.mock.calls.filter(([url])=>url.endsWith('activity/activate'))).toHaveLength(1);
 });
 it.each([['24-hour account activity','support sign-in'],[origin,'https://other.invalid'],['Chain: 97','Chain: 56'],
  ['No network fee, transaction or token approval.','Approve spending.'],[nonce,'b'.repeat(48)],['Contract: '+vault,'Contract: '+member.address]])(
  'refuses a challenge with altered %s before the wallet prompt',async(from,to)=>{
   const {client}=service(activityMessage().replace(from,to));await expect(client.activate(()=>true)).rejects.toThrow('does not match');
   expect(wallet.request.mock.calls.map(([r])=>r.method)).not.toContain('personal_sign');
  });
 it('stops when the wallet changes during approval and does not submit the signature',async()=>{
  const {client,fetcher}=service();
  wallet.request.mockImplementation(async({method,params})=>{
   if(method==='eth_chainId')return network;
   if(method==='eth_accounts')return [selected];
   if(method==='personal_sign'){selected=vault;return member.signMessage(getBytes(params[0]));}
  });
  await expect(client.activate(()=>true)).rejects.toThrow('same wallet');
  expect(fetcher.mock.calls.some(([url])=>url.endsWith('activity/activate'))).toBe(false);
 });
 it('rejects a receipt for a different wallet or invalid activity period',async()=>{
  await expect(service(undefined,{wallet:vault}).client.read()).rejects.toThrow('could not be verified');
  await expect(service(undefined,{activatedAt:now(),activeUntil:now()+86401}).client.read()).rejects.toThrow('could not be verified');
  network='0x38';const {client,fetcher}=service();await expect(client.activate(()=>true)).rejects.toThrow('same wallet');
  expect(fetcher).not.toHaveBeenCalled();
 });
});
