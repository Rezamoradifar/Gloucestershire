import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Wallet} from 'ethers';
import {createActivityServer,origin,vault} from '../server/v10-primary-activity.mjs';
import {readServerActivity,keeperActivityAllowed} from '../scripts/v3-server-activity-policy.mjs';

test('a signed V10 activity window survives restart and is visible to the keeper',async t=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'global-v10-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'community.json');
 const wallet=Wallet.createRandom();
 async function start(){
  const server=await createActivityServer({file,policy:(vault,wallet,options)=>
   readServerActivity(vault,wallet,{...options,filename:path.join(dir,'policy.json')})});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {base:'http://127.0.0.1:'+server.address().port,stop:()=>new Promise(resolve=>server.close(resolve))};
 }
 let app=await start();t.after(()=>app.stop());
 const route='/api/v3/community/'+vault.toLowerCase()+'/activity/';
 const post=(part,data,from=origin)=>fetch(app.base+route+part,{method:'POST',
  headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(data)});
 const keeper=()=>keeperActivityAllowed(vault,wallet.address,{request:url=>fetch(app.base+new URL(url).pathname+new URL(url).search)});
 assert.equal(await keeper(),false);
 assert.equal((await post('challenge',{wallet:wallet.address},'https://elsewhere.invalid')).status,403);
 const challenge=await (await post('challenge',{wallet:wallet.address})).json();
 assert.ok(challenge.message.includes('Origin: '+origin));
 const signed={nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)};
 const result=await (await post('activate',signed)).json();
 assert.equal(result.active,true);
 assert.equal(result.activeUntil-result.activatedAt,86400);
 assert.equal((await post('activate',signed)).status,401);
 await app.stop();app=await start();
 assert.equal(await keeper(),true);
});
