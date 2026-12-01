import {describe,expect,it} from 'vitest';
import {parseEther} from 'ethers';
import {renderToStaticMarkup} from 'react-dom/server';
import V3CycleCard from '../src/V3CycleCard';
import {V3_HOURLY_TEST} from '../src/v3-site-config';
import type {V3Snapshot} from '../src/v3-chain';

const base={block:321,asOf:10000,lastCheckIn:9000,eligible:true,registered:true,suspended:false,paused:false,
 capital:parseEther('1000'),vipKyc:false,dailyRateBps:70,
 positions:[{principal:parseEther('1000'),availableProfit:parseEther('2.5'),compoundedBasis:0n,lastAccruedAt:9000}]} as V3Snapshot;
const render=(overrides:Partial<V3Snapshot>={})=>renderToStaticMarkup(<V3CycleCard
 view={{...base,...overrides}} busy={false} onCheckIn={()=>{}} onPositions={()=>{}}/>);

describe('V3 cycle eligibility presentation',()=>{
 it('does not label a recent check-in as eligible when the contract reports otherwise',()=>{
  const html=render({eligible:false});
  expect(html).toContain('Eligibility not confirmed');
  expect(html).toContain('Eligibility was not confirmed at the last verified block');
  expect(html).toContain('Progress is hidden while eligibility is not confirmed');
  expect(html).not.toContain('Account eligible');
 });
 it('treats an expired check-in as ineligible even if the last snapshot was eligible',()=>{
  const html=render({asOf:100000,lastCheckIn:9000});
  expect(html).toContain('Eligibility not confirmed');
  expect(html).toContain('Check in on chain to renew the 24-hour activity window');
 });
 it('explains another unmet requirement instead of asking only for check-in',()=>{
  const html=render({eligible:false,capital:parseEther('1')});
  expect(html).toContain('A minimum of 10 USDT principal is required');
 });
 it('offers registration, a deposit or activation according to the confirmed portfolio account',()=>{
  const draw=(registered:boolean,principal:string,paused=false)=>renderToStaticMarkup(<V3CycleCard
   view={{...base,portfolio:true,registered,capital:parseEther(principal),lastCheckIn:0,eligible:false,paused,unifiedPage:null}}
   busy={false} unifiedEnabled registrationForm={<button>Register V3 wallet</button>}
   onCheckIn={()=>{}} onDeposit={()=>{}} onPositions={()=>{}}/>);
  const fresh=draw(false,'0');
  expect(fresh).toContain('Register V3 wallet');
  expect(fresh).toContain('Register with first deposit');
  expect(fresh).not.toContain('Renew panel activity');
  const unfunded=draw(true,'9.99');
  expect(unfunded).toContain('Open deposit form');
  expect(unfunded).not.toContain('Register V3 wallet');
  expect(unfunded).toContain('Activate panel · Free');
  expect(unfunded).not.toContain('Activate earnings · Free');
  expect(draw(true,'10')).toContain('Activate panel · Free');
  expect(draw(true,'0',true)).toMatch(/<button[^>]*disabled[^>]*>Open deposit form/);
 });
 it('keeps a free activity signature available when only contract writes are gated',()=>{
  const unused=()=>Promise.reject(Error('Static preview'));
  const html=renderToStaticMarkup(<V3CycleCard view={{...base,portfolio:true,unifiedPage:null}}
   busy panelBusy={false} panelClient={{read:unused,activate:unused}} onPanelActivation={unused}
   onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(html).toMatch(/<button[^>]*class="gdp-sign-activity"[^>]*>Activate panel · Free/);
  expect(html).not.toMatch(/<button[^>]*class="gdp-sign-activity"[^>]*disabled/);
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Renew earnings · Free/);
 });
 it('shows only confirmed server activation and removes wallet renewal actions for V9',()=>{
  const view={portfolio:true as const,serverActivation:true as const,unifiedPage:null};
  const active=render(view);
  expect(active).toContain('Server-managed earnings activation');
  expect(active).toContain('Active until 1970-01-02 02:30:00 UTC');
  expect(active).toContain('No wallet signature or fee is required.');
  expect(active).not.toContain('gdp-sign-activity');
  expect(active).not.toContain('Renew earnings');
  expect(render({...view,lastCheckIn:0,eligible:false})).toContain('Waiting for server activation.');
  expect(render({...view,asOf:100000})).toContain('Expired. Waiting for server renewal.');
  expect(render({...view,eligible:false,suspended:true})).toContain('This test account is suspended.');
 });
 it('offers the free V10 activation while waiting for confirmed server activity',()=>{
  const unused=()=>Promise.reject(Error('Static preview'));
  const html=renderToStaticMarkup(<V3CycleCard view={{...base,portfolio:true,serverActivation:true,serverPolicy:true,unifiedPage:null}}
   busy panelBusy={false} panelClient={{read:unused,activate:unused}} onPanelActivation={unused}
   onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(html).toContain('24-hour earnings activity');
  expect(html).toContain('Checking earnings activity');
  expect(html).not.toContain('Active until');
  expect(html).toMatch(/<button[^>]*class="gdp-sign-activity"[^>]*>Activate for 24 hours · Free/);
  expect(html).not.toMatch(/<button[^>]*class="gdp-sign-activity"[^>]*disabled/);
  expect(html).not.toContain('Renew earnings');
 });
 it('keeps the Pro tier visible after expiry and distinguishes both blockers for a due lot',()=>{
  const account={portfolio:true as const,tier:3,capital:parseEther('49000'),asOf:100000,lastCheckIn:1000,
   keeper:{operator:'keeper',gasWei:800000000000000n},
   unifiedPage:{start:0,totalLots:1,lots:[{principal:parseEther('49000'),basis:0n,lastAccruedAt:90000}]}};
  const draw=(active:boolean)=>renderToStaticMarkup(<V3CycleCard view={{...base,...account,
   lastCheckIn:active?95000:1000,eligible:active} as V3Snapshot} busy={false} unifiedEnabled onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(draw(false)).toContain('Plan 4 · Pro');
  expect(draw(false)).toContain('Waiting for account eligibility');
  expect(draw(false)).toContain('platform to fund its keeper');
  expect(draw(true)).toContain('Waiting for platform gas');
 });
 it('labels the accelerated hourly rate only for the hourly build',()=>{
  const html=render();
  expect(html).toContain('Account eligible');
  if(V3_HOURLY_TEST){
   expect(html).toContain('YOUR ONE-HOUR TEST CYCLE');
   expect(html).toContain('The full daily test rate is applied once per eligible one-hour test cycle');
  }else{
   expect(html).toContain('YOUR DAILY CYCLE');
   expect(html).not.toContain('The full daily test rate is applied once per eligible one-hour test cycle');
  }
 });
 it('preserves elapsed time across a remount and separates free reads from renewal',()=>{
  const html=render({portfolio:true,unifiedPage:null,observedAtMs:Date.now()-4000});
  expect(html).toContain('aria-label="Earnings countdown"');
  expect(html).toContain('aria-label="Panel activity countdown"');
  expect(html).toContain('aria-label="Contract activity countdown"');
  expect(html).toContain('23:43:16');
  expect(html).toContain('Check status · Free');
  expect(html).toContain('Renew earnings · Free');
  expect(html).toContain('Starts with an active deposit');
  const expired=render({portfolio:true,unifiedPage:null,observedAtMs:Date.now()-86400000});
  expect(expired).toContain('00:00:00');
  expect(expired).toContain('Expired 1970-01-02 02:30:00 UTC');
 });
 it('opens the expired earnings section and offers support when a free renewal is declined',()=>{
  const draw=(sponsorIssue?:string,lastCheckIn=1000)=>renderToStaticMarkup(<V3CycleCard
   view={{...base,asOf:100000,eligible:false,lastCheckIn,portfolio:true,unifiedPage:null}} busy={false} sponsorIssue={sponsorIssue}
   unifiedEnabled onSupport={()=>{}} onStatus={()=>{}} onCheckIn={()=>{}} onPositions={()=>{}}/>);
  const declined='The sponsor did not approve this renewal.';
  expect(draw()).toMatch(/<details class="gdp-chain-activation" open="">/);
  expect(draw()).not.toContain('Contact support about renewal');
  const html=draw(declined);
  for(const text of [declined,'Check status · Free','Renew earnings · Free','Contact support about renewal'])
   expect(html).toContain(text);
  expect(html).not.toContain('with tBNB fee');
 });
 it('derives the single-account hourly timer from its additions and labels partial coverage',()=>{
  const page={start:0,totalLots:2,lots:[
   {principal:parseEther('1000'),basis:parseEther('7'),lastAccruedAt:9000},
   {principal:parseEther('2000'),basis:0n,lastAccruedAt:9500}
  ]};
  const view={...base,capital:parseEther('3000'),dailyRateBps:90,singleCapital:true,unifiedPage:page,
   positions:[{...base.positions[0],principal:parseEther('3000'),lastAccruedAt:9999}]} as unknown as V3Snapshot;
  const html=renderToStaticMarkup(<V3CycleCard view={view} busy={false} unifiedEnabled onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(html).toContain('YOUR ONE-HOUR TEST CYCLE');
  expect(html).toContain('Estimated time remaining 00:43:20');
  expect(html).toContain('1970-01-01 03:30:00 UTC');
  expect(html).toContain('Each addition starts its own one-hour test cycle');
  expect(html).not.toContain('loaded additions');
  const manual=renderToStaticMarkup(<V3CycleCard view={{...view,manualReinvest:true}} busy={false} unifiedEnabled onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(manual).not.toContain('Personal compound estimate');
  const zeroBasis={...view,manualReinvest:true,unifiedPage:{...view.unifiedPage!,lots:view.unifiedPage!.lots.map(lot=>({...lot,basis:0n}))}};
  expect(manual).toEqual(renderToStaticMarkup(<V3CycleCard view={zeroBasis} busy={false} unifiedEnabled onCheckIn={()=>{}} onPositions={()=>{}}/>));
  const partial=renderToStaticMarkup(<V3CycleCard view={{...view,unifiedPage:{...page,totalLots:3}} as V3Snapshot}
   busy={false} unifiedEnabled onCheckIn={()=>{}} onPositions={()=>{}}/>);
  expect(partial).toContain('Timer and estimates cover the 2 loaded additions');
 });
});
