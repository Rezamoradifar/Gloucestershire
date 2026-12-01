import {useEffect,useRef,useState} from 'react';
import {isError} from 'ethers';
import {ShieldCheck} from 'lucide-react';
import DigitalValue from './DigitalValue';
import {useV3ChainClock} from './use-v3-chain-clock';
import {v3Countdown} from './v3-cycle';
import {formatUtcTime} from './utc-time';
import {formatV3Amount as money} from './v3-format';
import {availableAccountEarnings} from './v3-account-earnings';
import type {V3Snapshot} from './v3-chain';
import type {PanelActivityClient,PanelActivityStatus} from './v3-panel-activity';

export type PanelActivation=(valid:()=>boolean)=>Promise<PanelActivityStatus>;

export default function V3PanelActivity({view,client,activate,busy,refreshId,estimate,hourly,partial,earningsEligible}:{
 view:V3Snapshot;client?:PanelActivityClient|null;activate?:PanelActivation;busy:boolean;refreshId:number;
 estimate:bigint|null;hourly:boolean;partial:boolean;earningsEligible:boolean;
}){
 const [saved,setSaved]=useState<{status:PanelActivityStatus;observed:number}|null>(null);
 const [pending,setPending]=useState(false),[message,setMessage]=useState('');
 const scope=useRef(0),reads=useRef(0),signing=useRef(false);
 useEffect(()=>{
  scope.current++;setSaved(null);setMessage('');setPending(false);signing.current=false;
  return ()=>{scope.current++;reads.current++;};
 },[client]);
 useEffect(()=>{
  if(!client||!view.registered||signing.current)return;
  const id=++reads.current;
  void client.read().then(status=>{
   if(id===reads.current){setSaved({status,observed:Date.now()});setMessage('');}
  },()=>{if(id===reads.current)setMessage('Could not refresh panel activity. Use Check status to retry.');});
  return ()=>{reads.current++;};
 },[client,view.registered,refreshId]);
 async function sign(){
  if(!client||!activate||busy||signing.current)return;
  const generation=scope.current,valid=()=>scope.current===generation;
  signing.current=true;reads.current++;setPending(true);setMessage('Confirm the activity message in your wallet.');
  try{
   const status=await activate(valid);
   if(valid()){setSaved({status,observed:Date.now()});setMessage('Your 24-hour panel activity is confirmed.');}
  }catch(error){
   if(!valid())return;
   const cancelled=isError(error,'ACTION_REJECTED')||(error as {code?:number})?.code===4001;
   setMessage(cancelled?'You declined the activity signature. You can try again.':
    (error instanceof Error?error.message:'Could not confirm activation. Check your status before retrying.'));
   // A response can be lost after the server saves a valid signature.
   if(!cancelled)try{
    const status=await client.read();
    if(valid())setSaved({status,observed:Date.now()});
   }catch{/* Keep the last confirmed receipt. */}
  }finally{if(valid()){signing.current=false;setPending(false);}}
 }
 const status=saved?.status;
 const now=useV3ChainClock(status&&saved?{asOf:status.checkedAt,hash:'panel/'+status.wallet+'/'+status.checkedAt,observedAtMs:saved.observed}:view);
 const expires=status?.activeUntil,started=status?.activatedAt;
 const active=Boolean(status?.active&&expires&&now<expires);
 const cooldown=Boolean(active&&started&&now<started+3600);
 const disabled=busy||pending||cooldown||!client||!activate||view.suspended||view.paused;
 return <>
  {!view.serverActivation&&<div className="gdp-clock gdp-activity-clock" data-active={active}>
   <h3><ShieldCheck size={17} aria-hidden="true"/>24-hour panel activity</h3>
   <div role="timer" aria-live="off" aria-label="Panel activity countdown"><DigitalValue size="clock"
    value={expires?v3Countdown(Math.max(0,expires-now)):'--:--:--'}/></div>
   <p>{expires?(active?'Active until ':'Expired ')+formatUtcTime(expires):
    !view.registered?'Register this wallet to activate your account.':status?'Ready to activate':!client||message&&!pending?'Panel activity status unavailable':'Checking panel activity…'}</p>
   {view.registered&&<>
    <button className="gdp-sign-activity" type="button" disabled={disabled} aria-busy={pending} onClick={()=>void sign()}>
     {pending?'Waiting for signature…':cooldown?'Panel activity is active':started?'Renew panel activity · Free':'Activate panel · Free'}</button>
    <small>{view.suspended?'This test account is suspended.':view.paused?'The test contract is paused.':cooldown&&started?
     'Renewal opens '+formatUtcTime(started+3600)+'.':'Sign one wallet message. No network fee.'}</small>
   </>}
   {message&&<p role="status">{message}</p>}
  </div>}
  {view.registered&&<div className="gdp-clock gdp-panel-earnings" aria-label="Personal account earnings">
   <div><h3>Recorded personal earnings</h3><strong>{money(availableAccountEarnings(view).personal)} USDT</strong>
    <small>Available personal profit at verified block {view.block.toLocaleString('en-US')}.</small></div>
   <div><h3>Estimated per eligible {hourly?'test hour':'day'}</h3><strong>{estimate===null?'Unavailable':money(estimate)+' USDT'}</strong>
    <small>{partial?'Loaded additions only. ':''}The contract credits eligible periods after confirmation.
     {earningsEligible?'':' On-chain earnings eligibility is pending.'}</small></div>
  </div>}
 </>;
}
