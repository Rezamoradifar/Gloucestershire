import http from 'node:http';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createCommunity} from './community.mjs';
import {readServerActivity} from '../scripts/v3-server-activity-policy.mjs';

export const vault='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7';
export const origin='https://globaldroptrade.online';
const prefix='/api/v3/community/'+vault.toLowerCase()+'/';
const panelMarker='name="global-v10-wallet-panel" content="chain-97"';

export async function createActivityServer({file,policy=readServerActivity,fetchStatus=fetch,
 readIndex=()=>fs.readFile('/var/www/globaldroptrade-status/index.html','utf8')}){
 const activity=await createCommunity({file,chainId:97,contract:vault,origin,prefix,
  isAdmin:async()=>false,serverPolicy:policy});
 const server=http.createServer(async(req,res)=>{
  const reply=(status,data)=>{
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   res.end(JSON.stringify(data));
  };
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/api/health'&&req.method==='GET'){
    const upstream=await fetchStatus('http://127.0.0.1:18765/api/health',{signal:AbortSignal.timeout(6000),redirect:'error'});
    const recovery=await upstream.json();
    const available=upstream.ok&&recovery.status==='ok'&&recovery.chainId===97&&recovery.keeperActive===true&&
     recovery.activeContractVersion===10&&recovery.contracts?.some(c=>c.version===10&&c.vault===vault);
    const enabled=available&&(await readIndex()).includes(panelMarker);
    reply(upstream.status,{...recovery,mode:enabled?'v10-testnet-wallet-panel':recovery.mode,
     recoveryApiWrites:false,financialWrites:enabled,transactionSigning:'member-wallet',payoutRequiresManager:true});return;
   }
   const method=new Map([['activity/status','GET'],['activity/challenge','POST'],['activity/activate','POST']]);
   if(!url.pathname.startsWith(prefix)||method.get(url.pathname.slice(prefix.length))!==req.method){
    reply(404,{error:'Unknown activity route.'});return;
   }
   if(req.method==='POST'&&(req.headers.origin!==origin&&req.headers.origin!=='https://www.globaldroptrade.online')){
    reply(403,{error:'Open the Global testnet dashboard to activate.'});return;
   }
   await activity(req,res);
  }catch{reply(503,{error:'Testnet service unavailable.'});}
 });
 server.requestTimeout=15000;
 server.headersTimeout=12000;
 server.once('close',()=>activity.close());
 return server;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const server=await createActivityServer({file:'/var/lib/global-v10-primary-activity/community.json'});
 server.listen(3115,'127.0.0.1');
}
