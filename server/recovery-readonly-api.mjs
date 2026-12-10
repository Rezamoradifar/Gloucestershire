// Isolated testnet recovery API. Never receives signing keys or financial writes.
import http from 'node:http';
import fs from 'node:fs/promises';
import {getAddress} from 'ethers';
import {createV3MemberHistory, memberHistoryFailure} from './v3-member-history.mjs';
import {createCommerceStatus} from './commerce-ebay.mjs';
import {createPreviewActivity} from './v10-preview-activity.mjs';
const pins=[
 {version:7,vault:'0x156a308187b1Aa5897b82d617E583AD4687c8c09',tx:'0x6f7f5b5525e065c51a02e3e06bce7eecfdd3a1ab417c63384ff09b342bc7e997',status:'VERIFIED_PORTFOLIO_TESTNET_ONLY',mode:'portfolio-testnet'},
 {version:10,vault:'0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7',tx:'0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d',status:'VERIFIED_SERVER_POLICY_TESTNET_ONLY',mode:'server-policy-testnet'}
];
const profiles=JSON.parse(await fs.readFile(new URL('./v3-history-profiles.json',import.meta.url),'utf8'));
if(!Array.isArray(profiles)||profiles.length!==2||!pins.every(p=>profiles.some(q=>q.chainId===97&&q.vault===p.vault&&q.deploymentTx===p.tx&&q.status===p.status)))throw Error('Recovery profile mismatch');
const history=createV3MemberHistory({proofs:profiles,env:{}});
const commerce=createCommerceStatus({env:{}});
const publicWallet='0xCf6Eb63ba4D2174CA2759eff57a720a54416b71d';
let verifiedAt=null, checking;
async function verify(){
 if(verifiedAt&&Date.now()-Date.parse(verifiedAt)<120000)return true;
 if(checking)return checking;
 checking=Promise.all(pins.map(p=>history.get(new URLSearchParams({wallet:publicWallet,vault:p.vault}),'events')))
 .then(results=>{if(!results.every((r,i)=>r.chainId===97&&r.vault===pins[i].vault))throw Error('Verification mismatch');verifiedAt=new Date().toISOString();return true;})
 .catch(()=>false).finally(()=>{checking=null;});
 return checking;
}
const previewActivity=await createPreviewActivity({file:process.env.V10_PREVIEW_STATE,verify});
const routes=new Map([['/api/v3/member-history','events'],['/api/v3/member-withdrawals','withdrawals'],['/api/v3/payout-receipt','payout']]);
let active=0;
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 const send=(code,data)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(code);res.end(JSON.stringify(data));};
 if((req.url||'').length>2048)return send(414,{error:'Request too long'});
 if(active>=12)return send(429,{error:'Recovery API busy'});
 active++;
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(await previewActivity(req,res,url,send))return;
  if(req.method!=='GET'){res.setHeader('Allow','GET');return send(405,{error:'Read-only testnet API; financial writes disabled.'});}
  const q=url.searchParams;
  if(url.pathname==='/api/health'){
    const ok=await verify();
    return send(ok?200:503,{status:ok?'ok':'unavailable',mode:'read-only-recovery',chainId:97,configured:ok,verifiedAt,activeContractVersion:10,previewActivity:true,contracts:pins.map(({version,vault,tx})=>({version,vault,deploymentTx:tx})),financialWrites:false,keeperActive:false});
  }
  if(routes.has(url.pathname)){
   try{return send(200,await history.get(q,routes.get(url.pathname)));}
   catch(e){const failure=memberHistoryFailure(e);return send(failure.status,{error:failure.error});}
  }
  if(url.pathname==='/api/automation/status'){
   if([...q.keys()].some(k=>k!=='vault')||q.getAll('vault').length>1)return send(400,{error:'Invalid automation target'});
   let addr;try{addr=q.has('vault')?getAddress(q.get('vault')):pins[1].vault;}catch{return send(400,{error:'Invalid automation target'});}
   const p=pins.find(x=>x.vault===addr);
   if(!p)return send(404,{error:'No verified recovery worker for this contract'});
   return send(503,{version:2,chainId:97,vaultAddress:p.vault,deploymentTx:p.tx,profile:p.mode,status:'unavailable',checkedAt:null,fresh:false,schedulerActive:false,receipts:[]});
  }
  if(url.pathname==='/api/commerce/activity'){
   if([...q.keys()].some(k=>k!=='source')||q.getAll('source').length!==1||!['amazon','ebay','kraken'].includes(q.get('source')))return send(400,{error:'Unknown activity source'});
   return send(200,{source:q.get('source'),status:'not_configured',updatedAt:null,rows:[]});
  }
  if(url.pathname==='/api/commerce/status')return send(200,await commerce.get());
  if(url.pathname==='/api/config'||url.pathname==='/api/trades'||url.pathname.startsWith('/api/v3/community/')||url.pathname.startsWith('/api/team/')||url.pathname.startsWith('/api/event-history/'))return send(503,{error:'This service has not been restored',financialWrites:false});
  return send(404,{error:'Not found'});
 }catch{return send(503,{error:'Verified recovery service temporarily unavailable'});}
 finally{active--;}
});
server.requestTimeout=25000;server.headersTimeout=10000;server.keepAliveTimeout=3000;server.maxConnections=80;
const port=Number(process.env.PORT||18765);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid loopback port');
server.listen(port,'127.0.0.1',()=>console.log('Global recovery API listening on loopback; financial writes disabled'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{server.close(()=>{history.close();process.exit(0)});setTimeout(()=>process.exit(1),5000).unref();});