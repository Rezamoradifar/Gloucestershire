// A user-selected teaching example, never a provider feed or member ledger.
import {useState} from 'react';
const examples=[
 {product:'Example desk lamp',sale:50,cost:30,fees:6,refunds:0},
 {product:'Example travel bag',sale:80,cost:67,fees:12,refunds:10},
 {product:'Example cable organizer',sale:20,cost:15,fees:5,refunds:0}
] as const;
const usd=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
export default function TradingDemo(){
 const [index,setIndex]=useState(0);
 const example=examples[index];
 const netSales=example.sale-example.refunds;
 const net=netSales-example.cost-example.fees;
 return <section className="gv3-store-tape" aria-label="Simulated commerce teaching example" data-mode="simulation">
  <p role="status"><strong>SIMULATION ONLY</strong> — fictional examples, not live orders, market prices, earnings, or historical records.</p>
  <div className="gv3-tape-summary"><div><h3>{example.product}</h3><p>Illustrative purchase and sale reconciliation.</p></div></div>
  <dl className="gv3-tape-description">
   <dt>Example purchase cost</dt><dd>{usd(example.cost)}</dd>
   <dt>Example gross sale</dt><dd>{usd(example.sale)}</dd>
   <dt>Example refunds</dt><dd>{usd(example.refunds)}</dd>
   <dt>Example fees and other costs</dt><dd>{usd(example.fees)}</dd>
   <dt>Illustrative net result</dt><dd><strong>{usd(net)}</strong></dd>
  </dl>
  <p>No orders or transactions are placed. These figures never affect a wallet, balance, withdrawal, or commercial performance report.</p>
  <div className="gv3-store-filters" role="group" aria-label="Choose a fictional example">
   {examples.map((item,i)=><button type="button" key={item.product} aria-pressed={i===index} onClick={()=>setIndex(i)}>Example {i+1}</button>)}
  </div>
 </section>;
}
