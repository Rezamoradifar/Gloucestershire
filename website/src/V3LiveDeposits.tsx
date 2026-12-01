import {useEffect,useState} from 'react';
import {ArrowDownLeft,ExternalLink,History,RefreshCw} from 'lucide-react';
import {formatUtcTime} from './utc-time';
import {V3_EXPLORER} from './v3-chain';
import {HistoryServerError,readServerRecentDeposits} from './v3-server-history';
import type {V3SiteReleaseConfig} from './v3-site-config';

const refreshDelay=20_000;
type Feed=Awaited<ReturnType<typeof readServerRecentDeposits>>;
type Props={wallet:string;config:V3SiteReleaseConfig;onHistory:()=>void};

export default function V3LiveDeposits({wallet,config,onHistory}:Props){
 const [feed,setFeed]=useState<Feed|null>(null);
 const [pending,setPending]=useState(true),[error,setError]=useState('');
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  let current:AbortController|undefined;
  async function refresh(){
   if(document.hidden||current)return;
   const controller=new AbortController();
   current=controller;
   setPending(true);
   let delay=refreshDelay;
   try{
    const result=await readServerRecentDeposits({wallet,config,signal:controller.signal});
    if(controller.signal.aborted)return;
    setFeed(result);
    setError('');
   }catch(error){
    if(controller.signal.aborted)return;
    setError(error instanceof HistoryServerError?error.message:'Unable to check confirmed deposits.');
    delay=60_000;
   }finally{
    if(!controller.signal.aborted){
     current=undefined;
     setPending(false);
     timer=setTimeout(()=>void refresh(),delay);
    }
   }
  }
  function stop(){
   clearTimeout(timer);
   current?.abort();
   current=undefined;
  }
  function visibility(){
   stop();
   if(!document.hidden)void refresh();
  }
  void refresh();
  document.addEventListener('visibilitychange',visibility);
  return()=>{stop();document.removeEventListener('visibilitychange',visibility);};
 },[wallet,config,attempt]);

 return <section className="gv1-panel gv3-live-deposits" aria-labelledby="gv3-live-deposits-title">
  <div className="gv1-panel-title">
   <div><h2 id="gv3-live-deposits-title">Live deposits</h2><p>Confirmed test USDT deposits for this wallet</p></div>
   <button type="button" className="gv1-text-button" onClick={()=>setAttempt(previous=>previous+1)} disabled={pending}>
    <RefreshCw size={15} aria-hidden="true"/> Refresh
   </button>
  </div>
  <p className="gv2-small" role="status">{error?(feed?'Refresh unavailable. Showing the last verified deposits. ':'')+error:
   feed?`Auto-refresh · 20 seconds · Confirmed through block ${feed.anchor.block.toLocaleString('en-US')}`:
   'Checking confirmed deposits…'}</p>
  {feed&&<>
   {feed.items.length?<ul className="gv3-live-deposit-list">
    {feed.items.slice(0,5).map(item=><li key={item.key}>
     <ArrowDownLeft size={17} aria-hidden="true"/>
     <span><strong>{item.value}</strong><small>{item.timestamp?formatUtcTime(item.timestamp):`Block ${item.block.toLocaleString('en-US')}`}</small></span>
     <a className="gv1-text-button" href={`${V3_EXPLORER}/tx/${item.transaction}`} target="_blank" rel="noreferrer">
      View transaction <ExternalLink size={14} aria-hidden="true"/>
     </a>
    </li>)}
   </ul>:<p>No confirmed deposits in the latest checked blocks.</p>}
  </>}
  <button type="button" className="gv1-text-button" onClick={onHistory}><History size={16} aria-hidden="true"/> Full transaction history</button>
 </section>;
}
