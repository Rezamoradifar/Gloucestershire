// Private/local commercial analysis. Monetary values are exact integer cents.
// No contract writes, estimated demand, invented sales, or payout calculation.
export const currencies=Object.freeze(['USD','EUR','GBP','CAD','AUD','CHF']);
export const costFields=Object.freeze(['supplier','shipping','marketFees','paymentFees','advertising','taxDuty','otherCosts','returnsReserve']);
export const orderCosts=Object.freeze(['supplier','shipping','marketFees','paymentFees','advertising','taxDuty','otherCosts']);
const text=(v,max=120)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
function currency(v){if(!currencies.includes(v))throw Error('Choose a supported two-decimal currency.');return v;}
function cents(v){
 if(typeof v!=='string'||!/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/.test(v))throw Error('Enter every amount as a nonnegative decimal with at most two places.');
 const [a,b='']=v.split('.');return BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
}
export function formatCents(n){
 const sign=n<0n?'-':'';if(n<0n)n=-n;
 return sign+String(n/100n)+'.'+String(n%100n).padStart(2,'0');
}
function margin(net,sale){return sale===0n?null:formatCents(net*10000n/sale);}
export function analyzeQuote(q){
 if(!q||!text(q.product)||!text(q.supplierName)||!text(q.evidenceRef,200))throw Error('Product, supplier and quote reference are required.');
 const cur=currency(q.currency),sale=cents(q.salePrice);
 if(sale===0n)throw Error('Sale price must be positive.');
 const costs=costFields.reduce((s,k)=>s+cents(q[k]),0n),net=sale-costs;
 return {basis:'operator-entered-estimate',product:q.product,supplierName:q.supplierName,evidenceRef:q.evidenceRef,currency:cur,
  salePrice:formatCents(sale),totalCosts:formatCents(costs),estimatedContribution:formatCents(net),
  estimatedMarginPct:margin(net,sale),breakEvenPriceAtEnteredCosts:formatCents(costs),negativeMargin:net<0n,
  caveat:'Estimate only. Not a completed sale, verified demand or financial return. Break-even holds only at the entered cost amounts.'};
}
export function compareQuotes(quotes){
 if(!Array.isArray(quotes)||quotes.length<1||quotes.length>100)throw Error('Supply 1–100 quotes.');
 const rows=quotes.map(analyzeQuote);
 if(!rows.every(q=>q.currency===rows[0].currency&&q.product===rows[0].product&&q.salePrice===rows[0].salePrice))throw Error('Compare the same product, sale price and currency.');
 return rows.sort((a,b)=>{const x=signedCents(a.estimatedContribution),y=signedCents(b.estimatedContribution);return x>y?-1:x<y?1:0;});
}
function signedCents(v){const negative=v.startsWith('-');const [a,b]=v.replace(/^-/,'').split('.');return (negative?-1n:1n)*(BigInt(a)*100n+BigInt(b));}
const payments=['pending','paid','partially_refunded','refunded','cancelled'];
const fulfillments=['not_started','processing','shipped','delivered','returned','cancelled','unknown'];
export function reconcileOrders(records){
 if(!Array.isArray(records)||records.length>10000)throw Error('Supply an array of at most 10,000 orders.');
 const ids=new Set(),groups=new Map(),rows=[];
 for(const r of records){
  if(!r||!text(r.orderId)||ids.has(r.orderId)||!payments.includes(r.paymentStatus)||!fulfillments.includes(r.fulfillmentStatus))throw Error('Invalid or duplicate order or status.');
  ids.add(r.orderId);const cur=currency(r.currency);
  const g=groups.get(cur)??{currency:cur,total:0,reconciled:0,incomplete:0,unsettled:0,gross:0n,refunds:0n,costs:0n,net:0n};
  groups.set(cur,g);g.total++;
  const row={orderId:r.orderId,currency:cur,paymentStatus:r.paymentStatus,fulfillmentStatus:r.fulfillmentStatus,status:'unsettled',contribution:null};
  if(!['paid','partially_refunded','refunded'].includes(r.paymentStatus)){g.unsettled++;rows.push(row);continue;}
  try{
   if(!text(r.paymentEvidence,200)||!text(r.costEvidence,200)||!text(r.orderRevision,100)||r.costOrderRevision!==r.orderRevision)throw Error();
   const gross=cents(r.gross),refunds=cents(r.refunds);
   if(gross===0n||refunds>gross||r.paymentStatus==='paid'&&refunds!==0n||
     r.paymentStatus==='refunded'&&refunds!==gross||
     r.paymentStatus==='partially_refunded'&&(refunds===0n||refunds===gross))throw Error();
   const costs=orderCosts.reduce((s,k)=>s+cents(r[k]),0n),net=gross-refunds-costs;
   g.reconciled++;g.gross+=gross;g.refunds+=refunds;g.costs+=costs;g.net+=net;
   row.status='operator-reconciled';row.contribution=formatCents(net);
  }catch{g.incomplete++;row.status='missing-or-inconsistent-evidence';}
  rows.push(row);
 }
 const totals=[...groups.values()].map(g=>({currency:g.currency,orders:g.total,reconciled:g.reconciled,incomplete:g.incomplete,unsettled:g.unsettled,
  reconciledGross:formatCents(g.gross),reconciledRefunds:formatCents(g.refunds),reconciledCosts:formatCents(g.costs),
  reconciledContribution:g.reconciled?formatCents(g.net):null,allOrdersReconciled:g.reconciled===g.total&&g.total>0}));
 return {basis:'operator-supplied-records-not-independently-verified',totals,orders:rows,warning:'Only matched records are aggregated. Unsettled or incomplete orders are excluded, not treated as zero profit. Contributions are not investment returns or guaranteed business profit; overhead and income taxes may remain.'};
}
