import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useV3ChainClock} from './use-v3-chain-clock';
import {ArrowRight,Clock3,RefreshCw,ShieldCheck} from 'lucide-react';
import type {V3Snapshot} from './v3-chain';
import {v3Countdown,v3CycleView,V3_PERIOD_SECONDS} from './v3-cycle';
import {V3_HOURLY_TEST} from './v3-site-config';
import {formatV3Amount as money,v3TierName} from './v3-format';
import DigitalValue from './DigitalValue';
import {formatUtcTime} from './utc-time';
import V3PanelActivity,{type PanelActivation,type PanelActivityObservation} from './V3PanelActivity';
import type {PanelActivityClient,PanelActivityStatus} from './v3-panel-activity';

export default function V3CycleCard({view,busy,onCheckIn,onPositions,unifiedEnabled=false,onStatus,checking=false,sponsorIssue,onSupport,registrationForm,onDeposit,transactionMessages,panelClient,onPanelActivation,panelBusy=busy}:{
 view:V3Snapshot;busy:boolean;unifiedEnabled?:boolean;onStatus?:()=>void|Promise<number|undefined>;checking?:boolean;onCheckIn:()=>void;onPositions:()=>void;sponsorIssue?:string;onSupport?:()=>void;
 registrationForm?:ReactNode;onDeposit?:()=>void;transactionMessages?:ReactNode;panelClient?:PanelActivityClient|null;onPanelActivation?:PanelActivation;panelBusy?:boolean;
}){
 const previewOnly=view.serverPolicy&&import.meta.env.VITE_V10_PREVIEW_ACTIVITY==='true';
 const now=useV3ChainClock(view);
 const [checkedBlock,setCheckedBlock]=useState<number|null>(null);
 const [statusRequest,setStatusRequest]=useState(0);
 const [serverPolicy,setServerPolicy]=useState<PanelActivityObservation|null>();
 const serverReads=useRef(0);
 useEffect(()=>{
  if(!view.serverPolicy||!view.registered||!panelClient)return;
  let live=true,pending=false;
  async function refresh(){
   if(pending||document.hidden)return;
   pending=true;
   const request=++serverReads.current;
   try{
    const status=await panelClient!.read();
    if(live&&request===serverReads.current)setServerPolicy({status,observedAtMs:Date.now()});
   }catch{if(live&&request===serverReads.current)setServerPolicy(null);}
   finally{pending=false;}
  }
  void refresh();
  const timer=window.setInterval(refresh,20000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{live=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[view.serverPolicy,view.registered,panelClient,statusRequest]);
 function recordServerStatus(status:PanelActivityStatus){
  serverReads.current++;
  setServerPolicy({status,observedAtMs:Date.now()});
 }
 const serverStatus=serverPolicy?.status;
 const policyNow=useV3ChainClock(serverPolicy&&serverStatus?{
  asOf:serverStatus.checkedAt,hash:serverStatus.vault+'/'+serverStatus.wallet+'/'+serverStatus.checkedAt,
  observedAtMs:serverPolicy.observedAtMs
 }:view);
 const elapsed=now-view.asOf;
 const unified=view.unifiedPage!==undefined;
 if(unified&&!view.portfolio&&(!unifiedEnabled||!view.unifiedPage))return <section className="gv3-cycle" aria-label="Unified test cycle">
  <div className="gv3-cycle-head"><div><span className="gv3-kicker">{view.dailyPlan?'DAILY CYCLE':'ONE-HOUR TEST CYCLE'}</span>
   <h2>Each addition has its own cycle</h2><p>Review accrual times in the {view.singleCapital?'investment account':'reinvestment position'}.</p></div></div>
  <div className="gv3-cycle-copy"><p>{unifiedEnabled?(view.manualReinvest?'See recorded earnings for each capital addition.':'See the recorded daily and compound claims for each addition.'):'Estimates are unavailable while the unified account is in read-only preview.'}</p>
   <button type="button" onClick={onPositions}>{view.singleCapital?'View investment account':'View positions'} <ArrowRight size={15}/></button></div>
 </section>;
 const hourly=!view.dailyPlan&&(V3_HOURLY_TEST||unified);
 const periodSeconds=view.dailyPlan?86400:hourly?3600:V3_PERIOD_SECONDS;
 const positions=unified?(view.unifiedPage?.lots??[]).map(lot=>({
  principal:lot.principal,compoundedBasis:view.manualReinvest?0n:lot.basis,lastAccruedAt: view.dailyPlan?lot.nextAccrualAt-periodSeconds:lot.lastAccruedAt
 })):view.manualReinvest?view.positions.map(position=>({...position,compoundedBasis:0n})):view.positions;
 const partial=Boolean(view.unifiedPage&&(view.unifiedPage.start!==0||view.unifiedPage.lots.length!==view.unifiedPage.totalLots));
 let cycle:ReturnType<typeof v3CycleView>;
 try{cycle=v3CycleView(positions,view.asOf,elapsed,view.lastCheckIn,view.dailyRateBps,periodSeconds);}
 catch{return <section className="gv3-cycle-error" role="alert">Cycle timing could not be verified. Refresh the account before acting.</section>;}
 const remaining=cycle.secondsRemaining;
 const progress=remaining===null?0:Math.min(1,Math.max(0,1-remaining/periodSeconds));
 const due=remaining===0;
 // A recent check-in alone does not prove contract eligibility. A snapshot can
 // also expire locally before the next verified block refresh.
 const needsCapital=(view.portfolio||view.dailyPlan)&&(view.capital<10n*10n**18n||(view.capital>50000n*10n**18n&&!view.vipKyc));
 const serverRemaining=Math.max(0,(serverStatus?.activeUntil??0)-policyNow);
 const active=view.eligible&&!view.paused&&(view.serverPolicy?Boolean(serverStatus?.active&&serverRemaining):cycle.activityRemaining>0);
 const activityReason=view.paused?'The test contract is paused.':
  !view.registered?'Register this test wallet first.':
  view.suspended?'This test account is suspended.':
  view.capital<10n*10n**18n?'A minimum of 10 USDT principal is required.':
  view.capital>50_000n*10n**18n&&!view.vipKyc?'VIP verification is required for this principal amount.':
  view.portfolio&&!view.lastCheckIn?'Activate on-chain earnings to start the contract activity window.':
  cycle.activityRemaining===0?'Check in on chain to renew the 24-hour activity window.':
  !view.eligible?'Eligibility was not confirmed at the last verified block. Refresh your account.':
  'Check-in expires in '+v3Countdown(cycle.activityRemaining)+'.';
 const checkInWait=view.lastCheckIn>0?Math.max(0,view.lastCheckIn+3600-(view.asOf+elapsed)):0;
 const forecast=<div className="gv3-cycle-forecast"><span className="gv3-kicker gv3-forecast-kicker">LIVE ESTIMATED PROGRESS</span>
     <strong className="gv3-forecast-main"><DigitalValue value={active?money(cycle.progressDaily+cycle.progressCompound):'—'} unit="USDT"/></strong>
     <p>{active?'A visual estimate through the current cycle. Claims are recorded only after an eligible, confirmed transaction.':
      view.serverActivation?'Progress appears after the server activates earnings.':'Progress is hidden while eligibility is not confirmed. Refresh or check in as needed.'}</p>
     <div className="gv3-forecast-row gv3-forecast-row--daily"><span>{hourly?'Cycle base estimate so far':'Daily estimate so far'}</span><b><DigitalValue value={active?money(cycle.progressDaily):'—'}/></b></div>
     {!view.manualReinvest&&<div className="gv3-forecast-row gv3-forecast-row--compound"><span>Personal compound estimate so far</span><b><DigitalValue value={active?money(cycle.progressCompound):'—'}/></b></div>}
     <div className="gv3-forecast-row gv3-forecast-row--cycle"><span>CONDITIONAL CYCLE ESTIMATE</span><b><DigitalValue value={money(cycle.estimatedDaily+cycle.estimatedCompound)} unit="USDT"/></b></div>
     <small>At the verified {view.dailyRateBps/100}% test rate, if each {unified?'addition':'position'} becomes eligible. {hourly&&'The full daily test rate is applied once per eligible one-hour test cycle; this is accelerated test accounting. '}Estimates are not recorded claims, cash or guaranteed profit.</small>
    </div>;
 if(view.portfolio){
  const expiry=view.serverPolicy?serverStatus?.activeUntil??null:view.lastCheckIn?view.lastCheckIn+86400:null;
  const activityRemaining=view.serverPolicy?serverRemaining:cycle.activityRemaining;
  const activationStatus=active?'Active until '+formatUtcTime(expiry!):
   view.paused||view.suspended||!view.registered||needsCapital?activityReason:
   expiry!==null&&activityRemaining===0?'Expired. Waiting for server renewal.':'Waiting for server activation.';
  const keeperLow=view.keeper?.gasWei!=null&&view.keeper.gasWei<1000000000000000n;
  const dueStatus=!active?'Waiting for account eligibility':keeperLow?'Waiting for platform gas':'Due for keeper verification';
  const activityDisabled=busy||needsCapital||!unifiedEnabled||!view.registered||view.suspended||view.paused||checkInWait>0;
  const needsDeposit=view.capital<10n*10n**18n;
  const readyForActivity=view.registered&&!needsDeposit;
  const checkStatus=async()=>{
   setCheckedBlock(null);setStatusRequest(n=>n+1);
   const block=await onStatus?.();
   if(typeof block==='number')setCheckedBlock(block);
  };
  return <section className="gv3-cycle gdp-timing" aria-labelledby="portfolio-timing-title">
   <header><div><h2 id="portfolio-timing-title" tabIndex={-1}>Account timing</h2>
    {view.registered&&Number.isInteger(view.tier)&&<strong>Plan {view.tier+1} · {v3TierName(view.tier)}</strong>}</div>
    <button type="button" className="gdp-free-check" aria-busy={checking} disabled={checking} onClick={checkStatus}>
     <RefreshCw size={16} aria-hidden="true"/>{checking?'Checking status…':'Check status · Free'}</button></header>
   <div className="gdp-clocks">
    <div className="gdp-clock gdp-next-cycle"><h3><Clock3 size={17} aria-hidden="true"/>Next earnings cycle</h3>
     <div role="timer" aria-live="off" aria-label="Earnings countdown">
      <DigitalValue size="clock" value={remaining===null?'--:--:--':v3Countdown(remaining)}/></div>
     <p>{remaining===null?'Starts with an active deposit':due?dueStatus:formatUtcTime(cycle.nextAt!)}</p>
     <small>{hourly?'1-hour test cycle':'24-hour cycle'}{partial?' · Loaded additions only':''}</small>
    </div>
    {view.serverActivation&&!view.serverPolicy&&<div className="gdp-clock gdp-activity-clock" data-active={active}>
     <h3><ShieldCheck size={17} aria-hidden="true"/>Server-managed earnings activation</h3>
     <div role="timer" aria-live="off" aria-label="Activation countdown">
      <DigitalValue size="clock" value={expiry===null?'--:--:--':v3Countdown(activityRemaining)}/></div>
     <p>{activationStatus}</p>
     <small>The server handles activation and renewal. No wallet signature or fee is required.</small>
    </div>}
    {previewOnly?<div className="gdp-clock"><h3>Financial activity disabled</h3><p>Preview access does not activate the earnings keeper or record profit.</p></div>:<V3PanelActivity view={view} client={panelClient} activate={onPanelActivation} busy={panelBusy} refreshId={statusRequest}
     serverStatus={serverPolicy} onServerStatus={recordServerStatus}
     estimate={positions.length||!view.capital?cycle.estimatedDaily+cycle.estimatedCompound:null} hourly={hourly} partial={partial} earningsEligible={active}/>}
   </div>
   <div className="gdp-timing-actions"><span role="status">{checking?'Reading account status…':
    checkedBlock===view.block?'Status checked at block '+view.block.toLocaleString('en-US')+'. No gas used.':
    'Viewing status uses no gas or signature.'}</span></div>
   {!view.registered&&registrationForm}
   {!readyForActivity&&onDeposit&&<button type="button" disabled={busy||!unifiedEnabled||view.suspended||view.paused}
    onClick={onDeposit}>{view.registered?'Open deposit form':'Register with first deposit'}</button>}
   {keeperLow&&<p className="gdp-sponsor-status">Automatic earnings are waiting for the platform to fund its keeper.</p>}
   {readyForActivity&&!view.serverActivation&&<details className="gdp-chain-activation" open={!active||Boolean(sponsorIssue)}><summary>On-chain earnings activation</summary>
    <p>{active?'Earnings eligibility confirmed.':activityReason}</p>
    {expiry!==null&&<p>Contract activity <span role="timer" aria-live="off" aria-label="Contract activity countdown">{v3Countdown(cycle.activityRemaining)}</span>
     {' · '}{cycle.activityRemaining?'Expires ':'Expired '}{formatUtcTime(expiry)}</p>}
    <button type="button" disabled={activityDisabled} onClick={onCheckIn}>{expiry===null?'Activate earnings · Free':'Renew earnings · Free'}</button>
    {checkInWait>0&&<small>Renewal opens {formatUtcTime(view.lastCheckIn+3600)}.</small>}
    {sponsorIssue&&<div className="gdp-sponsor-status"><p role="status">{sponsorIssue}</p>
     {onSupport&&<button type="button" onClick={onSupport}>Contact support about renewal</button>}</div>}
   </details>}
   {transactionMessages}
   {!previewOnly&&<details><summary>Cycle estimate and positions</summary>{forecast}
    <button type="button" onClick={onPositions}>View investment account <ArrowRight size={15}/></button></details>}
  </section>;
 }
 return <section className="gv3-cycle" aria-label={hourly?'One-hour test position cycle':'Twenty-four hour position cycle'}>
  <div className="gv3-cycle-head"><div><span className="gv3-kicker">{hourly?'YOUR ONE-HOUR TEST CYCLE':'YOUR DAILY CYCLE'}</span>
   <h2>Track every eligible period</h2><p>Each {unified?'addition':'position'} starts its own {hourly?'one-hour test':'24-hour'} cycle.</p>
   {partial&&<p>Timer and estimates cover the {positions.length} loaded additions. Open the investment account to review the other additions.</p>}</div>
   <span className={'gv3-cycle-state '+(active?'active':'')}><span/> {active?'Eligible at last check':'Eligibility not confirmed'}</span></div>
  <div className="gv3-cycle-body">
   <div className="gv3-cycle-clock">
    <div className="gv3-clock-console" role="timer" aria-live="off">
     <div className="gv3-clock-console-head"><span>{hourly?'ONE-HOUR TEST CYCLE':'DAILY CYCLE'}</span><Clock3/></div>
     <DigitalValue size="clock" value={remaining===null?'--:--:--':v3Countdown(remaining)}
      label={remaining===null?'No active position':`Estimated time remaining ${v3Countdown(remaining)}`}/>
     <div className="gv3-clock-console-foot"><span>{remaining===null?'NO POSITION':due?'DUE · VERIFY ON CHAIN':'HOURS : MIN : SEC'}</span><span>{hourly?'1H TEST':'24H'}</span></div>
     <div className="gv3-clock-progress" aria-hidden="true"><span style={{width:`${progress*100}%`}}/></div>
    </div>
    <div className="gv3-cycle-copy"><span className="gv3-kicker">{unified?'NEXT ADDITION':'NEXT POSITION'}</span>
     <h3>{remaining===null?'No active position':due?'Ready for on-chain confirmation':'Next eligibility window'}</h3>
     <p>{cycle.nextAt===null?'Open a test position to start its timer.':formatUtcTime(cycle.nextAt)}</p>
     <small>The timer is an estimate based on the last verified block. Reaching zero does not itself credit or pay profit.</small>
     <button type="button" onClick={onPositions}>View positions <ArrowRight size={15}/></button>
    </div>
   </div>
   <div className="gv3-cycle-side">
    {forecast}
    <div className="gv3-activity"><ShieldCheck size={19}/><div><strong>{active?'Account eligible':'Eligibility needs attention'}</strong>
     <small>{activityReason}
      {checkInWait>0&&' · Next check-in in '+v3Countdown(checkInWait)}</small></div>
     <button type="button" disabled={busy||needsCapital||!view.registered||view.suspended||view.paused||checkInWait>0} onClick={onCheckIn}>
      <RefreshCw size={14}/> Check in</button></div>
   </div>
  </div>
 </section>;
}
