import {useState} from 'react';
import {formatUnits, parseUnits} from 'ethers';
import {ArrowDownLeft, ArrowUpRight, ChevronDown, CirclePause, RefreshCw} from 'lucide-react';
import {formatTradeAmount, type Entry, type Feed, type StoreProduct} from './trading-activity';
import {formatShare} from './v3-format';
import {formatUtcTime} from './utc-time';
import {activityStatuses, useTradingActivity} from './use-trading-activity';

type Store = 'amazon'|'ebay';
type StoreRecord = Entry & {store:Store; delayed?:boolean};
type Filter = 'all'|'buy'|'sell';
const stores = {amazon:'Amazon Business', ebay:'eBay'};
const dateFormat = new Intl.DateTimeFormat('en-GB',{
  timeZone:'UTC',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
});

function ProductFields({product}:{product:StoreProduct|undefined}) {
  return <dl className="gv3-product-fields">
    <div><dt>Model</dt><dd>{product?.model??'Not reported'}</dd></div>
    <div><dt>Type</dt><dd>{product?.type??'Not reported'}</dd></div>
    {product?.quantity!=null&&<div><dt>Qty</dt><dd>{product.quantity}</dd></div>}
  </dl>;
}

function TradeRecord({row}:{row:StoreRecord}) {
  const purchase=row.side==='buy',first=row.products?.[0];
  const count=row.productCount??0, shown=row.products?.length??0;
  const profit=row.profit, net=profit?parseUnits(profit.net,18):null;
  return <li className="gv3-store-row">
    <div className="gv3-store-meta">
      <span className={'gv3-trade-side '+row.side}>{purchase?<ArrowDownLeft size={14}/>:<ArrowUpRight size={14}/>}
        {purchase?'Buy':'Sell'}</span>
      <span>{stores[row.store]}</span>
      {row.delayed&&<span className="gv3-store-delay">Last confirmed</span>}
      {row.refundStatus&&<span className="gv3-store-refund">{row.refundStatus==='full'?'Fully refunded':'Partially refunded'}</span>}
      <time dateTime={row.time} title={formatUtcTime(row.time)}>{purchase?'Charged':'Ordered'} {dateFormat.format(new Date(row.time))} UTC</time>
    </div>
    <div className="gv3-store-body">
      <div className="gv3-store-product"><strong>{first?.name??row.item}</strong><ProductFields product={first}/>
        {count>1&&<details className="gv3-store-items"><summary>{count} product lines</summary>
          {row.products?.slice(1).map((product,i)=><div key={i}><b>{product.name??'Product '+(i+2)}</b><ProductFields product={product}/></div>)}
          {count>shown&&<p>{count-shown} additional product lines without public details.</p>}
        </details>}
      </div>
      <div className="gv3-store-money"><small>{purchase?'Purchase charge':row.refundStatus?'Original order total':'Order total'}</small>
        <strong>{formatTradeAmount(row.amount)} <span>{row.unit}</span></strong></div>
      <div className="gv3-store-money"><small>Net profit</small>
        {net!==null&&profit?<><strong data-result={net<0n?'loss':net>0n?'gain':'flat'}>{net>0n?'+':''}{formatTradeAmount(formatUnits(net,18))} <span>{row.unit}</span></strong>
          <details className="gv3-store-profit"><summary>Margin {formatShare(net,parseUnits(profit.netSales,18))}</summary>
            <span>Net sales {formatTradeAmount(profit.netSales)} {row.unit}</span>
            <span>Matched costs {formatTradeAmount(profit.costs)} {row.unit}</span>
            {parseUnits(profit.netSales,18)===0n&&<span>Margin is undefined on zero net sales.</span>}
          </details></>:
          <span>{purchase?'Reported on sale':'Unverified'}</span>}
      </div>
    </div>
  </li>;
}

function MarketResults({rows,salesFeed}:{rows:StoreRecord[];salesFeed:Feed|null}) {
  const currencies=new Map<string,{buy:bigint;sell:bigint;net:bigint;netSales:bigint;covered:number;purchases:number;sales:number}>();
  for(const row of rows) {
    const totals=currencies.get(row.unit)??{buy:0n,sell:0n,net:0n,netSales:0n,covered:0,purchases:0,sales:0};
    totals[row.side]+=parseUnits(row.amount,18);
    if(row.side==='sell')totals.sales++;else totals.purchases++;
    if(row.profit){
      totals.net+=parseUnits(row.profit.net,18);
      totals.netSales+=parseUnits(row.profit.netSales,18);
      totals.covered++;
    }
    currencies.set(row.unit,totals);
  }
  const amount=(value:bigint)=>formatTradeAmount(formatUnits(value,18));
  return <section className="gv3-market-results" aria-label="Market profit and volume">
    <header><h4>Volume and profit for the latest records</h4>
      {rows.length>0&&<p>Based on all {rows.length} loaded {rows.length===1?'record':'records'}, grouped by currency.</p>}</header>
    {salesFeed?.snapshotStatus&&salesFeed.updatedAt&&<p className="gv3-market-coverage">Last sales snapshot · {formatUtcTime(salesFeed.updatedAt)}</p>}
    {(salesFeed?.status==='partial'||salesFeed?.snapshotStatus==='partial')&&
      <p className="gv3-market-coverage">The sales feed has partial history.</p>}
    {currencies.size===0&&<div className="gv3-market-result-empty"><strong>Reconciled net profit <span>—</span></strong>
      <p>Profit appears after the seller’s order is matched to supplier costs, fees and refunds.</p></div>}
    {[...currencies].sort(([a],[b])=>a.localeCompare(b)).map(([currency,total])=>{
      const {buy,sell,net,netSales,covered,purchases,sales}=total;
      const outcome=net>0n?'gain':net<0n?'loss':'flat';
      const basis=covered===0?(sales?'Awaiting matched costs and fees':'No sales in loaded records'):
        covered===sales?'All loaded sales matched':'Some loaded sales are unmatched';
      return <article className="gv3-market-currency" key={currency} aria-label={currency+' trade results'}>
        <div className="gv3-market-profit">
          <div className="gv3-market-profit-label"><span>Reconciled net profit</span><b>{currency}</b></div>
          <strong data-result={covered?outcome:'pending'}>{covered?`${net>0n?'+':''}${amount(net)} ${currency}`:'—'}</strong>
          {sales>0&&<small>{covered>0&&(outcome==='gain'?'Profit · ':outcome==='loss'?'Loss · ':'Break-even · ')}{covered}/{sales} sales matched</small>}
          <small>{basis}</small>
        </div>
        <dl className="gv3-market-volume">
          <div><dt>Purchase charges</dt><dd>{purchases?amount(buy)+' '+currency:'—'}</dd></div>
          <div><dt>Gross sales</dt><dd>{sales?amount(sell)+' '+currency:'—'}</dd></div>
          <div><dt>Margin on matched sales</dt><dd>{covered?formatShare(net,netSales):'—'}</dd></div>
        </dl>
        {covered>0&&<p>Matched net sales {amount(netSales)} {currency} less matched costs {amount(netSales-net)} {currency}.</p>}
      </article>;
    })}
    {currencies.size>0&&<p className="gv3-market-volume-note">Gross sales include refunded amounts. Purchase charges are shown separately.</p>}
  </section>;
}

function emptyText(feeds:(Feed|null)[]) {
  if(feeds.some(f=>!f))return 'Checking store records…';
  if(feeds.every(f=>f?.status==='not_configured'))return 'No connected store feed. Purchase charges and paid orders will appear here when shared by Global.';
  if(feeds.some(f=>f?.snapshotStatus))return 'No matching transactions in the available snapshots.';
  if(feeds.every(f=>f?.status==='connected'))return 'No matching transactions in the past seven days.';
  if(feeds.some(f=>f?.status==='partial'))return 'No matching transactions in the available records.';
  if(feeds.some(f=>f?.status==='connected'))return 'No matching transactions from the available store.';
  return 'Store activity is currently unavailable.';
}

type Props = {amazon:Feed|null; ebay:Feed|null; pending:boolean; onRefresh:()=>void};
export function DropshippingRecords({amazon,ebay,pending,onRefresh}:Props) {
  const [filter,setFilter]=useState<Filter>('all'),[expanded,setExpanded]=useState(false);
  const sources=[['amazon',amazon],['ebay',ebay]] as const;
  const rows:StoreRecord[]=sources.flatMap(([store,feed])=>(feed?.rows??[]).map(row=>({...row,store,delayed:Boolean(feed?.snapshotStatus)})))
    .sort((a,b)=>Date.parse(b.time)-Date.parse(a.time)||a.id.localeCompare(b.id));
  const filtered=rows.filter(row=>filter==='all'||row.side===filter);
  const feeds=filter==='all'?[amazon,ebay]:[filter==='buy'?amazon:ebay];
  return <div className="gv3-store-tape">
    <div className="gv3-tape-summary"><div><h3>Product trades</h3><p className="gv3-tape-description">Latest purchases and sales in the past seven days, up to 20 per store. Refreshes automatically while the page is open.</p></div>
      <button type="button" className="gv3-tape-refresh" disabled={pending} onClick={onRefresh} aria-label="Refresh dropshipping trades"><RefreshCw size={16}/></button>
    </div>
    <div className="gv3-store-sources" role="status">{sources.map(([store,feed])=>
      <div key={store} className="gv3-tape-state" data-state={feed?.snapshotStatus?'delayed':feed?.status??'loading'}>
        <i aria-hidden="true"/><b>{stores[store]}</b><span>{feed?.snapshotStatus?'Delayed · '+activityStatuses[feed.status]:feed?activityStatuses[feed.status]:'Checking…'}</span>
        {feed?.updatedAt&&<time dateTime={feed.updatedAt}>
          {feed.snapshotStatus==='partial'?'Last partial snapshot ':feed.snapshotStatus?'Last confirmed ':'Checked '}{formatUtcTime(feed.updatedAt)}
        </time>}
      </div>)}</div>
    <MarketResults rows={rows} salesFeed={ebay}/>
    <div className="gv3-store-toolbar">
      <div className="gv3-store-filters" role="group" aria-label="Filter dropshipping trades">
        {([['all','All'],['buy','Buys'],['sell','Sales']] as const).map(([id,label])=>
          <button type="button" key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);setExpanded(false);}}>{label}</button>)}
      </div>
      <small>Time · UTC</small>
    </div>
    {filtered.length?<ol className="gv3-store-rows" aria-label="Dropshipping transactions, newest first">
      {(expanded?filtered:filtered.slice(0,6)).map(row=><TradeRecord key={row.store+row.id} row={row}/>)}
    </ol>:<div className="gv3-tape-empty"><CirclePause size={18} aria-hidden="true"/><span>{emptyText(feeds)}</span></div>}
    {filtered.length>6&&<div className="gv3-tape-foot"><button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?'Show fewer':'Show all '+filtered.length} <ChevronDown size={14}/></button></div>}
  </div>;
}

export default function V3DropshippingTape() {
  const [attempt,setAttempt]=useState(0);
  const amazon=useTradingActivity('amazon',attempt), ebay=useTradingActivity('ebay',attempt);
  return <DropshippingRecords amazon={amazon.feed} ebay={ebay.feed} pending={amazon.pending||ebay.pending}
    onRefresh={()=>setAttempt(n=>n+1)}/>;
}
