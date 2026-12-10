import {useEffect,useMemo,useRef,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {v10PreviewActivity} from './v10-preview-client';
import {useV3ChainClock} from './use-v3-chain-clock';
import {formatUtcTime} from './utc-time';
import {v3Countdown} from './v3-cycle';
import DigitalValue from './DigitalValue';
import type {PanelActivityStatus} from './v3-panel-activity';

export default function V10PreviewActivity({vault,wallet,chain,onConnect}:{vault:string;wallet:string;chain:number|null;onConnect:()=>void}){
 const client=useMemo(()=>wallet&&chain===97?v10PreviewActivity(vault,wallet):null,[vault,wallet,chain]);
 const [observed,setObserved]=useState<{status:PanelActivityStatus;at:number}|null>(null);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const generation=useRef(0),reads=useRef(0),signing=useRef(false);
 useEffect(()=>{
  const gen=++generation.current;setObserved(null);setBusy(false);setMessage('');signing.current=false;
  async function refresh(){
   if(!client||signing.current||document.hidden)return;
   const read=++reads.current;
   try{const status=await client.read();if(gen===generation.current&&read===reads.current){setObserved({status,at:Date.now()});setMessage('');}}
   catch{if(gen===generation.current&&read===reads.current)setMessage('Preview status unavailable. Retry after checking your connection.');}
  }
  void refresh();const timer=window.setInterval(refresh,20000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{generation.current++;window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[client]);
 const now=useV3ChainClock({asOf:observed?.status.checkedAt??0,hash:'v10-preview/'+wallet+'/'+(observed?.status.checkedAt??0),observedAtMs:observed?.at});
 const expires=observed?.status.activeUntil??null,remaining=expires===null?0:Math.max(0,expires-now),active=Boolean(observed?.status.active&&remaining);
 async function activate(){
  if(!client||signing.current||active)return;
  const gen=generation.current,valid=()=>gen===generation.current;
  signing.current=true;reads.current++;setBusy(true);setMessage('Review the preview-access message in your wallet.');
  try{const status=await client.activate(valid);if(valid()){setObserved({status,at:Date.now()});setMessage('24-hour preview access confirmed. No earnings were activated.');}}
  catch(e){if(valid()){setMessage(e instanceof Error?e.message:'Could not activate preview access.');try{const status=await client.read();if(valid())setObserved({status,at:Date.now()});}catch{/* No fabricated receipt. */}}}
  finally{if(valid()){signing.current=false;setBusy(false);}}
 }
 return <section className="gv2-panel gdp-clock gdp-activity-clock" aria-label="V10 preview access" data-active={active}>
  <h3><ShieldCheck size={18}/> V10 · 24-hour preview access</h3>
  <div role="timer" aria-live="off"><DigitalValue size="clock" value={expires===null?'--:--:--':v3Countdown(remaining)}/></div>
  <p>{!wallet?'Connect your BNB Testnet wallet.':chain!==97?'Switch to BNB Testnet (97).':expires!==null?(active?'Active until ':'Expired ')+formatUtcTime(expires):observed?'Ready for a free preview check-in.':'Checking preview access status…'}</p>
  {!wallet?<button type="button" className="gv2-primary" onClick={onConnect}>Connect wallet</button>:
   <button type="button" className="gdp-sign-activity" disabled={!client||busy||active} aria-busy={busy} onClick={()=>void activate()}>{busy?'Waiting for signature…':active?'Preview access active':expires!==null?'Renew for 24 hours · Free':'Activate for 24 hours · Free'}</button>}
  <small>Testnet preview only. One message signature, no gas, deposit, token approval, earnings or payment. This is not on-chain registration or an earnings-keeper activation.</small>
  {message&&<p role="status">{message}</p>}
 </section>;
}
