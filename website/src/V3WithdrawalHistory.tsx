import V3PayoutReceipt from './V3PayoutReceipt';
import {useEffect,useRef,useState} from 'react';
import {getWalletProvider} from './wallet';
import {HistoryServerError,readServerWithdrawals} from './v3-server-history';
import {formatV3Amount} from './v3-format';
import {formatUtcTime} from './utc-time';
import {readV3WithdrawalPage,type V3WithdrawalAnchor,type V3WithdrawalPage} from './v3-withdrawal-history';
import type {V3SiteReleaseConfig} from './v3-site-config';

const kinds=['Profit','Principal','Referral','Network milestone','Combined withdrawal'];
const statuses=['Requested','Manager approved','Cash escrowed','Paid','Rejected','Cancelled'];
export default function V3WithdrawalHistory({wallet,config}:{wallet:string;config:V3SiteReleaseConfig}){
 const [page,setPage]=useState(0),[version,setVersion]=useState(0);
 const [data,setData]=useState<V3WithdrawalPage|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [status,setStatus]=useState('all');
 const anchor=useRef<V3WithdrawalAnchor|null>(null);
 useEffect(()=>{
  const abort=new AbortController();
  setLoading(true);setData(null);setError('');
  async function load(){
   if(config.unified?.portfolio)return readServerWithdrawals({wallet,config,signal:abort.signal},page,anchor.current);
   const provider=getWalletProvider();
   if(!provider)throw Error('Wallet disconnected');
   return readV3WithdrawalPage(provider,wallet,config,page,anchor.current);
  }
  void load().then(result=>{
   if(!abort.signal.aborted){anchor.current=result.anchor;setData(result);}
  }).catch(error=>{if(!abort.signal.aborted)setError(error instanceof HistoryServerError?error.message:'Unable to verify withdrawal requests. Refresh and try again.');})
   .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
  return()=>abort.abort();
 },[wallet,config,page,version]);
 const refresh=()=>{anchor.current=null;setPage(0);setVersion(v=>v+1);};
 return <section className="gv2-panel gv3-withdrawal-history" aria-labelledby="gv3-withdrawal-history-title"><div className="gv2-panel-head"><div><h3 id="gv3-withdrawal-history-title">Withdrawal requests</h3>
  <p>Current status from the confirmed test contract.</p></div><button type="button" disabled={loading} onClick={refresh}>Refresh</button></div>
  {loading&&<p role="status">Loading verified requests…</p>}{error&&<p className="gv2-error" role="alert">{error}</p>}
  {data&&<>
   <p className="gv3-history-range">{data.total} total · confirmed block {data.anchor.block.toLocaleString('en-US')}</p>
   <div className="gdp-filters"><label>Request status on this page<select value={status} onChange={e=>setStatus(e.target.value)}>
    <option value="all">All statuses</option>{statuses.map((label,i)=><option key={label} value={i}>{label}</option>)}</select></label></div>
   {data.items.length>0&&status!=='all'&&!data.items.some(r=>String(r.status)===status)&&<p>No requests match this status on this page.</p>}
   {data.items.filter(r=>status==='all'||String(r.status)===status).map(r=><article className="gv3-withdrawal-row" key={r.id}>
    <div><strong>Request #{r.id+1} · {kinds[r.kind]??'Unknown'}</strong>
     <small>{formatUtcTime(r.requestedAt)}</small>
     {r.allocation&&<details className="gdp-member-more"><summary>Withdrawal breakdown</summary><dl>
      {([['personal','Personal profit'],['referral','Referral commission'],['network','Network rewards'],['principal','Principal']] as const).map(([key,label])=>
       <div key={key}><dt>{label}</dt><dd>{formatV3Amount(r.allocation![key])} test USDT</dd></div>)}</dl></details>}</div>
    <div><b>{formatV3Amount(r.gross)} USDT</b><small>Net {formatV3Amount(r.gross-r.fee)} · Fee {formatV3Amount(r.fee)}</small></div>
    <div><span className="gv3-request-status">{statuses[r.status]??'Unverified'}</span>{config.unified?.portfolio&&r.status===3&&<V3PayoutReceipt key={config.address+'/'+r.beneficiary+'/'+r.id} vault={config.address} row={r}/>}</div>
   </article>)}
   {!data.items.length&&<p>No confirmed withdrawal requests for this wallet.</p>}
   <div className="gv2-buttons"><button type="button" disabled={loading||page===0} onClick={()=>setPage(p=>p-1)}>Newer requests</button>
    <button type="button" disabled={loading||(page+1)*20>=data.total} onClick={()=>setPage(p=>p+1)}>Older requests</button></div>
  </>}
  <p className="gv2-small">The list shows the status at its confirmed block; use Refresh for a newer status. A request is a payment only when marked Paid.</p>
 </section>;
}
