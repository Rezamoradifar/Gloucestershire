import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {Wallet} from 'ethers';
import {createPreviewActivity,PREVIEW_VAULT} from '../server/v10-preview-activity.mjs';
test('V10 access requires a correct single-use signature; persists and renews after 24 hours, with no earnings',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'v10-preview-')),file=path.join(directory,'activity.json');
 const wallet=Wallet.createRandom(),wrong=Wallet.createRandom(),origin='https://globaldroptrade.online';
 let now=Date.now(),verified=true,server,handler;
 async function start(){
  handler=await createPreviewActivity({file,verify:async()=>verified,now:()=>now});
  server=http.createServer(async(req,res)=>{
   const send=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
   if(!await handler(req,res,new URL(req.url,'http://localhost'),send))send(404,{error:'unknown'});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 }
 async function stop(){if(server?.listening)await new Promise(resolve=>server.close(resolve));}
 async function call(route,body,from=origin){
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/v10/preview-activity/'+route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json',Origin:from}:{},body:body?JSON.stringify(body):undefined});
  return [res.status,await res.json()];
 }
 const status=()=>call('status?wallet='+wallet.address);
 const challenge=()=>call('challenge',{wallet:wallet.address});
 try{
  await start();
  assert.equal((await status())[1].active,false);
  assert.equal((await call('challenge',{wallet:wallet.address},'https://other.invalid'))[0],403);
  verified=false;assert.equal((await challenge())[0],503);verified=true;
  const [code,c]=await challenge();assert.equal(code,200);assert.equal(c.vault,PREVIEW_VAULT);
  assert.match(c.message,/No earnings, network fee, transaction or token approval\./);
  assert.equal((await challenge())[1].nonce,c.nonce);
  assert.equal((await call('activate',{nonce:c.nonce,signature:await wrong.signMessage(c.message)}))[0],401);
  const input={nonce:c.nonce,signature:await wallet.signMessage(c.message)};
  const [ok,r]=await call('activate',input);assert.equal(ok,200);assert.equal(r.active,true);assert.equal(r.activeUntil-r.activatedAt,86400);assert.equal(r.earningsEnabled,false);assert.equal(r.financialWrites,false);
  assert.equal((await call('activate',input))[0],401);
  const [,repeat]=await challenge();now+=120000;
  const [,same]=await call('activate',{nonce:repeat.nonce,signature:await wallet.signMessage(repeat.message)});
  assert.equal(same.activeUntil,r.activeUntil);
  await stop();await start();assert.equal((await status())[1].activeUntil,r.activeUntil);
  now=(r.activeUntil+1)*1000;assert.equal((await status())[1].active,false);
  const [,expired]=await challenge();now+=301000;
  assert.equal((await call('activate',{nonce:expired.nonce,signature:await wallet.signMessage(expired.message)}))[0],401);
  const [,next]=await challenge();const [,renewed]=await call('activate',{nonce:next.nonce,signature:await wallet.signMessage(next.message)});
  assert.equal(renewed.active,true);assert.equal(renewed.activeUntil-renewed.activatedAt,86400);
 }finally{await stop();await rm(directory,{recursive:true,force:true});}
});
