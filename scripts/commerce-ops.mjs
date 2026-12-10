import fs from 'node:fs/promises';
import {compareQuotes,reconcileOrders} from '../website/public/commerce-lab/commerce-core.mjs';
import {reviewPublicProduct} from '../server/commerce-ai-review.mjs';
import {createCommerceStatus} from '../server/commerce-ebay.mjs';
const [command,file,confirmation]=process.argv.slice(2);
async function input(){
 if(!file)throw Error('Input JSON path required');
 const f=await fs.open(file,'r');
 try{const st=await f.stat();if(!st.isFile()||st.size>4*1024*1024)throw Error('Invalid input file');return JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
}
function output(value){console.log(JSON.stringify(value,null,2));}
try{
 if(command==='quotes')output(compareQuotes(await input()));
 else if(command==='orders')output(reconcileOrders(await input()));
 else if(command==='ai'){
  if(confirmation!=='--send-public-product-data')throw Error('Explicit confirmation required: --send-public-product-data. Never send order or personal data.');
  output(await reviewPublicProduct(await input()));
 }else if(command==='seller-summary'){
  // Private operator report, never a public route. Keep detailed activity off.
  const env={...process.env,EBAY_SELLER_PUBLIC_SUMMARY:'1',EBAY_SELLER_PUBLIC_PERFORMANCE:'1',EBAY_SELLER_PUBLIC_ACTIVITY:'0'};
  output(await createCommerceStatus({env}).get());
 }else if(command==='seller-orders'){
  const env={...process.env,EBAY_SELLER_PUBLIC_ACTIVITY:'1'};
  const seller=createCommerceStatus({env});
  if(!seller.activityOrderPage)output({status:'not_configured',orders:[]});
  else{
   const end=Date.now()-60000,start=end-7*86400000,rows=[],ids=new Set();
   let offset=0,total=null;
   do{
    const p=await seller.activityOrderPage(start,end,offset,100);
    if(!Number.isSafeInteger(p?.total)||p.total<0||p.total>1000)throw Error('Order export incomplete or too large');
    total??=p.total;
    if(total!==p.total||p.offset!==undefined&&p.offset!==offset)throw Error('Seller order range changed');
    const page=p.orders??[];
    if(!Array.isArray(page)||page.length!==Math.min(100,total-offset))throw Error('Order page incomplete');
    for(const o of page){
     if(typeof o.orderId!=='string'||!o.orderId||ids.has(o.orderId))throw Error('Duplicate or invalid order');
     ids.add(o.orderId);
     rows.push({orderId:o.orderId,orderRevision:o.lastModifiedDate??null,paymentStatus:o.orderPaymentStatus??'unknown',fulfillmentStatus:o.orderFulfillmentStatus??'unknown',gross:o.pricingSummary?.total?.value??null,currency:o.pricingSummary?.total?.currency??null});
    }
    offset+=page.length;
   }while(offset<total);
   output({status:'retrieved',source:'ebay',from:new Date(start).toISOString(),to:new Date(end).toISOString(),orders:rows});
  }
 }else if(command==='telegram-health'){
  if(file!=='--send-private-alert')throw Error('Explicit private delivery confirmation required');
  const token=process.env.GLOBAL_OPS_TELEGRAM_TOKEN,chat=process.env.GLOBAL_OPS_TELEGRAM_CHAT_ID;
  if(!/^\d+:[A-Za-z0-9_-]{25,100}$/.test(token??'')||!/^[1-9]\d{0,15}$/.test(chat??''))output({status:'not_configured'});
  else{
   const response=await fetch('https://globaldroptrade.online/api/health',{signal:AbortSignal.timeout(12000),redirect:'error'});
   const info=await response.json();
   if(!response.ok||info.chainId!==97||info.financialWrites!==false)throw Error('Unable to verify recovery API');
   const sent=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:'Global operations: recovery API healthy; chain 97, financial writes disabled. '+new Date().toISOString()})});
   const result=await sent.json();
   output({status:sent.ok&&result.ok&&String(result.result?.chat?.id)===chat?'sent':'not_confirmed'});
  }
 }else output({commands:['quotes INPUT.json','orders INPUT.json','ai PUBLIC_PRODUCT.json --send-public-product-data','seller-summary','seller-orders','telegram-health --send-private-alert']});
}catch{console.error('Operation failed; check input, source availability or local configuration. No credentials printed.');process.exitCode=1;}
