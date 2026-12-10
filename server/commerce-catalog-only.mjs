// Separate public catalog only, no order, balance, wallet or signing routes.
import http from 'node:http';
import {createMarketplace} from './marketplace.mjs';
const approved=process.env.GLOBAL_PUBLIC_CATALOG==='1';
const env=approved?Object.fromEntries(['AMAZON_CLIENT_ID','AMAZON_CLIENT_SECRET','AMAZON_PARTNER_TAG','EBAY_CLIENT_ID','EBAY_CLIENT_SECRET','MARKETPLACE_DAILY_LIMIT'].map(k=>[k,process.env[k]])):{};
const marketplace=createMarketplace({env});
let active=0;
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 function send(status,data){if(res.writableEnded||res.destroyed)return;res.writeHead(status);res.end(JSON.stringify(data));}
 if(req.method!=='GET'){res.setHeader('Allow','GET');return send(405,{error:'Read-only catalog'});}
 if((req.url||'').length>1024)return send(414,{error:'Request too long'});
 if(active>=10)return send(429,{error:'Catalog busy'});
 active++;
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/api/catalog-health')return send(200,{status:'ok',mode:'read-only-catalog',amazon:!!(env.AMAZON_CLIENT_ID&&env.AMAZON_CLIENT_SECRET&&env.AMAZON_PARTNER_TAG)?'credentials_configured':'not_configured',ebay:!!(env.EBAY_CLIENT_ID&&env.EBAY_CLIENT_SECRET)?'credentials_configured':'not_configured',ordersEnabled:false});
  if(url.pathname!=='/api/marketplace')return send(404,{error:'Not found'});
  const keys=[...url.searchParams.keys()];
  if(keys.length!==new Set(keys).size||keys.some(k=>!['q','provider','sort'].includes(k)))return send(400,{error:'Invalid query'});
  await marketplace(req,res,url);
 }catch{send(503,{error:'Catalog temporarily unavailable'});}finally{active--;}
});
server.headersTimeout=8000;server.requestTimeout=15000;server.keepAliveTimeout=2000;server.maxConnections=60;
const port=Number(process.env.PORT||18766);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');
server.listen(port,'127.0.0.1',()=>console.log('Read-only catalog listening'));
