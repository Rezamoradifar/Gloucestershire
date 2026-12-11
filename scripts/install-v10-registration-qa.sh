#!/usr/bin/env bash
# Narrow test registration only; leaves the financial dashboard read-only.
set -euo pipefail
if [[ ${1:-} == --self-test ]]; then
 [[ $# == 2 ]] || exit 2
 root=$2; backups="$root/.test-backups"; mode=test
else
 [[ $# == 0 && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || { echo 'Run as root on vps-luna-2585'; exit 1; }
 root=/var/www/globaldroptrade-status; backups=/var/backups/globaldroptrade; mode=live
fi
python3 - "$root" "$backups" "$mode" <<'PY'
import os,sys,time,tempfile,shutil,subprocess
from pathlib import Path
root,backups=Path(sys.argv[1]),Path(sys.argv[2])
live=sys.argv[3]=='live'
assert root.resolve()==root and root.is_dir() and not root.is_symlink()
index=root/'index.html';assert index.is_file() and not index.is_symlink() and index.stat().st_uid==os.geteuid()
original=index.read_text()
assert 'global-source-revision" content="53d78b2c3182ea1264a29f09dc5c4a4eea713db1"' in original
assert 'Testnet only' in original and original.count('</body>')==1
page=root/'v10-registration-qa';link=root/'global-registration-qa-link.js'
files={'index.html':r'''<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#0b1019"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://bsc-testnet-dataseed.bnbchain.org https://bsc-prebsc-dataseed.bnbchain.org; base-uri 'none'; form-action 'none'"><title>GLOBAL V10 · Registration QA</title><link rel="stylesheet" href="register.css"><script type="module" src="register.js"></script></head>
<body><main><a href="/#dashboard/profile">← Return to profile</a><header><small>GLOBAL · V10 · BNB TESTNET (97)</small><h1>Test wallet registration</h1><p>Registration-only QA on the existing V10 contract. No deposit, token approval, earnings or withdrawal is enabled by this tool.</p></header><aside>TESTNET ONLY — no monetary value. Use a dedicated test wallet. Never enter a seed phrase or private key. Registration is public on the test blockchain, permanent, and requires a small tBNB network fee.</aside>
<section><h2>1. Connect your test wallet</h2><p>Open this page in a supported wallet browser with BNB Testnet selected. Your public wallet address and transaction hash are read by two public testnet RPC nodes.</p><button id="connect" type="button">Connect test wallet</button><dl><dt>Wallet</dt><dd id="wallet">Not connected</dd><dt>Network</dt><dd id="network">Not verified</dd><dt>Contract</dt><dd class="mono">0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7</dd><dt>Registration</dt><dd id="state">Not checked</dd></dl><button id="check" type="button" disabled>Check registration and simulate</button></section>
<section><h2>2. Review and register</h2><p>Only the no-referrer registration call can be signed. Transaction value: 0 tBNB, plus network gas. Do not approve any token spending.</p><label><input id="ack" type="checkbox" disabled> I understand that this is a test wallet registration only, with no referral and no deposit.</label><button id="sign" type="button" disabled>Review and sign test registration</button></section>
<section><h2>3. Verify transaction</h2><p>If a wallet transaction is pending or you already signed, check its hash here before retrying.</p><label for="hash">Testnet transaction hash</label><input id="hash" type="text" autocomplete="off" spellcheck="false" maxlength="66" placeholder="0x…" dir="ltr"><button id="verify" type="button" disabled>Verify receipt</button><a id="explorer" hidden target="_blank" rel="noopener noreferrer">Open testnet explorer</a><p id="result" role="status" aria-live="polite">Connect a dedicated test wallet to begin.</p></section><footer>Registration QA only. The public financial dashboard remains read-only. No real money is accepted.</footer></main></body></html>''','register.css':r''':root{color-scheme:dark;--bg:#0b1019;--panel:#151e2b;--line:#354258;--ink:#f3f6fb;--muted:#aebdd0;--blue:#8eb1ff}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:780px;padding:24px 16px 48px;margin:auto}a{color:var(--blue);overflow-wrap:anywhere}header{margin:28px 0 16px}h1{font:700 clamp(1.9rem,6vw,2.7rem)/1.1 Georgia,serif;margin:8px 0 12px}h2{font-size:1.15rem;margin:0 0 10px}p,small,dt,footer{color:var(--muted)}aside{border-left:4px solid #d6b77c;padding:12px;background:#28241f;color:#f5e5c4;border-radius:8px}section{margin:16px 0;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px}button{border:1px solid #6f98ee;border-radius:10px;padding:10px 14px;min-height:44px;background:#2458dc;color:white;font:inherit;cursor:pointer;margin:8px 0}button:disabled{opacity:.5;cursor:not-allowed}button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--blue);outline-offset:3px}input[type=text]{width:100%;min-height:44px;margin:6px 0;border:1px solid var(--line);border-radius:8px;padding:8px;background:var(--bg);color:var(--ink);font:14px monospace}label{display:block;color:var(--ink)}input[type=checkbox]{width:19px;height:19px;vertical-align:middle}dl{display:grid;grid-template-columns:110px 1fr;gap:8px}dd{margin:0;overflow-wrap:anywhere}.mono,#wallet,#hash{font-family:ui-monospace,monospace}#result{white-space:pre-wrap;overflow-wrap:anywhere}#result[data-tone=ok]{color:#a7e8ba}#result[data-tone=warn]{color:#f4ce90}footer{font-size:.85rem}[hidden]{display:none!important}@media(max-width:500px){dl{grid-template-columns:1fr}dd{margin-bottom:8px}button{width:100%}}''','register.js':r'''// Narrow registration-only QA. No token calls, approval or financial write switch.
export const VAULT='0x1177e8725b8f233f5dab6d60c0393dc49938eaf7';
export const CODE_SHA='a285456a71cf93d15a4cca95284f5cf36c0ceb2f49fed3622c2d81d30994e541';
export const REGISTER='0x4420e486'+'0'.repeat(64);
const RPCS=['https://bsc-testnet-dataseed.bnbchain.org','https://bsc-prebsc-dataseed.bnbchain.org'];
const ADDRESS=/^0x[a-f0-9]{40}$/i, HASH=/^0x[a-f0-9]{64}$/i, HEX=/^0x(?:[a-f0-9]{2})*$/i;
const isAddress=v=>typeof v==='string'&&ADDRESS.test(v);
const isHash=v=>typeof v==='string'&&HASH.test(v);
const lower=v=>typeof v==='string'?v.toLowerCase():'';
function assert(ok,msg){if(!ok)throw Error(msg)}
export const usersData=a=>{assert(isAddress(a),'Invalid wallet');return '0xa87430ba'+lower(a).slice(2).padStart(64,'0')};
export function decodeBool(raw){assert(typeof raw==='string'&&/^0x[0-9a-f]{64}$/i.test(raw),'Unexpected boolean');const v=BigInt(raw);assert(v===0n||v===1n,'Unexpected boolean');return v===1n}
export function decodeUser(raw){
 assert(typeof raw==='string'&&/^0x[0-9a-f]{832}$/i.test(raw),'Unexpected V10 account result');
 const word=i=>'0x'+raw.slice(2+64*i,2+64*(i+1));
 return {registered:decodeBool(word(1)),suspended:decodeBool(word(2))};
}
export function validateTx(tx,a,h){
 return Boolean(tx&&lower(tx.hash)===lower(h)&&lower(tx.from)===lower(a)&&lower(tx.to)===VAULT&&lower(tx.input)===REGISTER&&typeof tx.value==='string'&&/^0x[0-9a-f]+$/i.test(tx.value)&&BigInt(tx.value)===0n&&(!tx.chainId||BigInt(tx.chainId)===97n));
}
export function validateReceipt(r,a,h){return Boolean(r&&lower(r.transactionHash)===lower(h)&&lower(r.from)===lower(a)&&lower(r.to)===VAULT&&isHash(r.blockHash)&&typeof r.blockNumber==='string'&&/^0x[0-9a-f]+$/i.test(r.blockNumber)&&BigInt(r.blockNumber)>0n&&['0x0','0x1'].includes(r.status))}
export async function codeMatches(code){
 if(typeof code!=='string'||!HEX.test(code)||code.length<100)return false;
 const bytes=Uint8Array.from(code.slice(2).match(/../g),v=>parseInt(v,16));
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')===CODE_SHA;
}
async function rpc(url,method,params=[]){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 assert(response.ok,'Independent testnet RPC unavailable');
 const data=await response.json();assert(data?.jsonrpc==='2.0'&&data.id===1&&!data.error&&Object.hasOwn(data,'result'),'RPC check failed');
 return data.result;
}
const call=(read,data,from,block='latest')=>read('eth_call',[{to:VAULT,data,...(from?{from}:{}),value:'0x0'},block]);
async function inspect(read,a,simulate=true){
 const chain=await read('eth_chainId');assert(chain==='0x61','Select BNB Testnet (97); no mainnet transactions');
 const [code,paused,raw]=await Promise.all([read('eth_getCode',[VAULT,'latest']),call(read,'0x5c975abb'),call(read,usersData(a))]);
 assert(await codeMatches(code),'V10 deployed code mismatch');
 const user=decodeUser(raw);assert(!decodeBool(paused),'V10 is paused');assert(!user.suspended,'Account suspended');
 if(simulate&&!user.registered)assert(await call(read,REGISTER,a)==='0x','Registration simulation failed');
 return user;
}
export async function verifyIndependent(a,h,readers=RPCS.map(url=>(m,p)=>rpc(url,m,p))){
 assert(isAddress(a)&&isHash(h),'Invalid wallet or hash');
 const results=await Promise.all(readers.map(async read=>{
  assert(await read('eth_chainId')==='0x61','RPC network mismatch');
  const [tx,receipt]=await Promise.all([read('eth_getTransactionByHash',[h]),read('eth_getTransactionReceipt',[h])]);
  if(!receipt)return {kind:'pending'};
  assert(validateTx(tx,a,h)&&validateReceipt(receipt,a,h),'Receipt does not match no-referrer registration');
  if(receipt.status==='0x0')return {kind:'failed',block:receipt.blockNumber,blockHash:lower(receipt.blockHash)};
  assert(await codeMatches(await read('eth_getCode',[VAULT,receipt.blockNumber])),'V10 code mismatch at receipt');
  assert(decodeUser(await call(read,usersData(a),undefined,receipt.blockNumber)).registered,'No registered state at receipt block');
  return {kind:'confirmed',block:receipt.blockNumber,blockHash:lower(receipt.blockHash)};
 }));
 assert(results.length===2,'Two independent readers required');
 if(results.some(r=>r.kind==='pending'))return {kind:'pending'};
 assert(JSON.stringify(results[0])===JSON.stringify(results[1]),'Independent receipts disagree');
 return results[0];
}
function start(){
 const $=id=>document.getElementById(id);
 const connect=$('connect'),check=$('check'),sign=$('sign'),verify=$('verify'),ack=$('ack'),hashInput=$('hash'),link=$('explorer');
 let provider=null,account='',epoch=0,busy=false,ready=false,checkedRegistered=null;
 function message(text,tone='warn'){$('result').textContent=text;$('result').dataset.tone=tone}
 const key=()=> 'global-v10-registration-qa:'+VAULT+':'+account;
 function pending(){try{return JSON.parse(localStorage.getItem(key())||'null')}catch{return {stage:'unknown'}}}
 function store(value){const k=key();if(value)localStorage.setItem(k,JSON.stringify(value));else localStorage.removeItem(k)}
 function controls(){connect.disabled=busy;check.disabled=busy||!account;verify.disabled=busy||!account;ack.disabled=busy||!ready||!!pending();sign.disabled=busy||!ready||!ack.checked||!!pending()}
 function invalidate(){epoch++;ready=false;ack.checked=false;checkedRegistered=null;$('state').textContent='Not checked';$('network').textContent='Recheck required';controls()}
 function resetWallet(){invalidate();account='';$('wallet').textContent='Reconnect required';hashInput.value='';link.hidden=true;controls();message('Wallet or network changed. Reconnect and verify before signing.')}
 async function sameWallet(e,a){
  assert(e===epoch&&provider===window.ethereum&&a===account,'Wallet changed');
  const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
  assert(e===epoch&&chain==='0x61'&&Array.isArray(accounts)&&lower(accounts[0])===a,'Wallet or network changed');
 }
 function readWallet(method,params=[]){return provider.request({method,params})}
 async function preflight(){
  const e=epoch,a=account;await sameWallet(e,a);
  const observations=await Promise.all([inspect(readWallet,a),...RPCS.map(url=>inspect((m,p)=>rpc(url,m,p),a))]);
  await sameWallet(e,a);
  assert(observations.every(v=>v.registered===observations[0].registered),'Independent account status differs');
  checkedRegistered=observations[0].registered;
  $('network').textContent='BNB Testnet (97) · verified';
  $('state').textContent=checkedRegistered?'Registered':'Not registered · simulation passed';
  if(checkedRegistered){ready=false;message('Wallet is already registered. No new transaction is needed.','ok');return}
  const gas=await readWallet('eth_getBalance',[a,'latest']);
  assert(typeof gas==='string'&&/^0x[0-9a-f]+$/i.test(gas)&&BigInt(gas)>0n,'Wallet needs testnet tBNB for gas');
  const estimate=await readWallet('eth_estimateGas',[{from:a,to:VAULT,data:REGISTER,value:'0x0'}]);
  assert(typeof estimate==='string'&&/^0x[0-9a-f]+$/i.test(estimate)&&BigInt(estimate)>0n,'Registration gas simulation failed');
  await sameWallet(e,a);
  ready=true;
  const p=pending();
  if(p){if(isHash(p.hash))hashInput.value=p.hash;message('A prior wallet request needs review. Verify its hash before making another request.')}
  else message('Two RPC nodes and the wallet agree. Registration simulation passed. Review and sign when ready.','ok');
 }
 async function run(fn){
  if(busy)return;busy=true;controls();
  try{await fn()}catch(err){ready=false;ack.checked=false;message(err instanceof Error?err.message:'Check failed. Review wallet history before retrying.')}
  finally{busy=false;controls()}
 }
 connect.addEventListener('click',()=>void run(async()=>{
  invalidate();account='';$('wallet').textContent='Not connected';
  const w=window.ethereum;assert(w&&typeof w.request==='function','Open in a supported wallet browser (e.g. MetaMask).');
  assert(await w.request({method:'eth_chainId'})==='0x61','Switch wallet to BNB Testnet (97) first');
  const a=await w.request({method:'eth_requestAccounts'});assert(Array.isArray(a)&&isAddress(a[0]),'No valid wallet account');
  provider=w;account=lower(a[0]);$('wallet').textContent=account;
  if(!w.__globalRegistrationListener){w.on?.('accountsChanged',resetWallet);w.on?.('chainChanged',resetWallet);w.on?.('disconnect',resetWallet);try{w.__globalRegistrationListener=true}catch{}}
  const p=pending();hashInput.value=isHash(p?.hash)?p.hash:'';
  await preflight();
 }));
 check.addEventListener('click',()=>void run(async()=>{ready=false;ack.checked=false;await preflight()}));
 ack.addEventListener('change',controls);
 function showHash(h){hashInput.value=h;link.href='https://testnet.bscscan.com/tx/'+h;link.hidden=false;link.textContent='Open testnet explorer'}
 async function verifyHash(){
  const a=account,e=epoch,h=hashInput.value.trim();assert(isHash(h),'Enter a valid transaction hash');
  await sameWallet(e,a);showHash(h);
  const status=await verifyIndependent(a,h);await sameWallet(e,a);
  if(status.kind==='pending'){message('Pending or not visible on both RPC nodes. Do not resend.');return}
  const p=pending();
  if(status.kind==='failed'){if(p&&lower(p.hash)===lower(h))store(null);ready=false;ack.checked=false;message('Registration transaction failed on both RPC nodes. Check wallet state again.');return}
  if(!p||!p.hash||lower(p.hash)===lower(h))store(null);
  ready=false;checkedRegistered=true;$('state').textContent='Registered · independently verified';message('Registration confirmed on both independent testnet RPC nodes. Block '+BigInt(status.block).toString()+'. No deposit was made.','ok');
 }
 sign.addEventListener('click',()=>void run(async()=>{
  assert(ready&&ack.checked&&!pending(),'Review the test registration first');
  const a=account,e=epoch;await preflight();assert(ready&&!checkedRegistered&&!pending(),'Registration already complete or pending');
  await sameWallet(e,a);
  store({stage:'wallet-review',hash:null});
  let h;
  try{h=await readWallet('eth_sendTransaction',[{from:a,to:VAULT,data:REGISTER,value:'0x0'}])}
  catch(err){if(account===a&&e===epoch&&err?.code===4001)store(null);throw Error('Wallet request not confirmed. Check wallet history before repeating.')}
  assert(isHash(h),'Wallet returned no valid hash; review wallet history');
  if(account===a&&e===epoch){store({stage:'submitted',hash:h});showHash(h);ready=false;ack.checked=false;await verifyHash()}
  else {try{localStorage.setItem('global-v10-registration-qa:'+VAULT+':'+a,JSON.stringify({stage:'submitted',hash:h}))}catch{}message('Wallet changed after submission. Reconnect the original test wallet and verify its hash.')}
 }));
 verify.addEventListener('click',()=>void run(verifyHash));
 controls();
}
if(typeof document!=='undefined')start();
'''}
linkdata=r'''// Add the narrow QA route only to the existing profile page, not the public landing.
(()=>{'use strict';let queued=false;const apply=()=>{queued=false;const w=document.querySelector('.gv3-workspace');if(!w)return;const current=w.querySelector('[data-global-registration-qa]');if(w.dataset.panelTab!=='profile'){current?.remove();return}const target=w.querySelector('.gv2-wrap');if(!target||target.contains(current))return;current?.remove();const s=document.createElement('section');s.className='gv2-panel';s.dataset.globalRegistrationQa='1';const h=document.createElement('h3');h.textContent='Test wallet registration';const p=document.createElement('p');p.textContent='Existing V10 · BNB Testnet · no deposit, token approval or real money.';const a=document.createElement('a');a.className='gp-tool';a.href='/v10-registration-qa/';a.textContent='Open registration QA';s.append(h,p,a);target.append(s)};const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(apply)}};new MutationObserver(schedule).observe(document.getElementById('root')||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-panel-tab']});addEventListener('hashchange',schedule);schedule()})();'''
test=r'''import assert from 'node:assert/strict';
import {REGISTER,VAULT,usersData,decodeUser,decodeBool,validateTx,validateReceipt,verifyIndependent,codeMatches} from './register.mjs';
const a='0x'+'1'.repeat(40),h='0x'+'a'.repeat(64),b='0x'+'b'.repeat(64);
const word=n=>BigInt(n).toString(16).padStart(64,'0');
assert.equal(REGISTER,'0x4420e486'+'0'.repeat(64));
assert.equal(usersData(a),'0xa87430ba'+a.slice(2).padStart(64,'0'));
assert.deepEqual(decodeUser('0x'+Array.from({length:13},(_,i)=>word(i===1?1:0)).join('')),{registered:true,suspended:false});
assert.throws(()=>decodeBool('0x'+word(2)));
assert.throws(()=>decodeUser('0x'));
const tx={hash:h,from:a,to:VAULT,input:REGISTER,value:'0x0',chainId:'0x61'};
const receipt={transactionHash:h,from:a,to:VAULT,blockHash:b,blockNumber:'0x123',status:'0x1'};
assert(validateTx(tx,a,h));assert(!validateTx({...tx,chainId:'0x38'},a,h));assert(!validateTx({...tx,input:'0xdeadbeef'},a,h));assert(!validateTx({...tx,value:'0x1'},a,h));
assert(validateReceipt(receipt,a,h));assert(!validateReceipt({...receipt,to:a},a,h));assert(!validateReceipt({...receipt,status:'0x2'},a,h));assert.equal(await codeMatches('0x'),false);
const reader=(m)=>Promise.resolve(m==='eth_chainId'?'0x61':m==='eth_getTransactionByHash'?tx:null);
assert.deepEqual(await verifyIndependent(a,h,[reader,reader]),{kind:'pending'});
const failed=(m)=>Promise.resolve(m==='eth_chainId'?'0x61':m==='eth_getTransactionByHash'?tx:{...receipt,status:'0x0'});
assert.equal((await verifyIndependent(a,h,[failed,failed])).kind,'failed');
const mainnet=()=>Promise.resolve('0x38');
await assert.rejects(verifyIndependent(a,h,[mainnet,mainnet]));
console.log('REGISTRATION_QA_UNIT_TESTS_PASS');
'''
marker='<!-- GLOBAL_REGISTRATION_QA_V1 -->'
tag=marker+'\n<script defer src="/global-registration-qa-link.js"></script>\n'
if marker in original:
 assert tag in original and all((page/n).read_text()==v for n,v in files.items()) and link.read_text()==linkdata
 print('REGISTRATION_QA_ALREADY_INSTALLED');raise SystemExit(0)
assert not page.exists() and not page.is_symlink() and not link.exists() and not link.is_symlink()
node='/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node'
if not Path(node).is_file():node=shutil.which('node')
if not node:raise RuntimeError('Node required')
with tempfile.TemporaryDirectory() as td:
 p=Path(td)
 (p/'register.mjs').write_text(files['register.js']);(p/'test.mjs').write_text(test);(p/'link.js').write_text(linkdata)
 subprocess.run([node,'--check',str(p/'register.mjs')],check=True)
 subprocess.run([node,'--check',str(p/'link.js')],check=True)
 subprocess.run([node,str(p/'test.mjs')],check=True)
backups.mkdir(mode=0o700,parents=True,exist_ok=True);assert not backups.is_symlink()
backup=backups/f'index-before-registration-qa-{time.time_ns()}.html';shutil.copy2(index,backup)
def atomic(path,content):
 fd,tmp=tempfile.mkstemp(dir=path.parent,prefix='.registration-')
 try:
  with os.fdopen(fd,'w') as f:f.write(content);f.flush();os.fsync(f.fileno())
  os.chmod(tmp,0o644);os.replace(tmp,path)
 finally:
  if os.path.exists(tmp):os.unlink(tmp)
try:
 page.mkdir(mode=0o755)
 for name,content in files.items():atomic(page/name,content)
 atomic(link,linkdata)
 updated=original.replace('</body>',tag+'</body>',1);atomic(index,updated)
 if live:
  for path,value in [('',updated),('global-registration-qa-link.js',linkdata)]+[('v10-registration-qa/'+n,v) for n,v in files.items()]:
   data=subprocess.check_output(['curl','-fsS','--max-time','20','https://globaldroptrade.online/'+path]).decode()
   if data!=value:raise RuntimeError('Public response mismatch '+path)
  # Registration QA is separate: verify general financial operations remain blocked.
  import json,urllib.request
  with urllib.request.urlopen('https://globaldroptrade.online/api/health',timeout=25) as response:
   h=json.load(response)
  assert h['chainId']==97 and h['activeContractVersion']==10 and h['financialWrites'] is False
except BaseException:
 atomic(index,original);link.unlink(missing_ok=True)
 shutil.rmtree(page,ignore_errors=True)
 raise
print('GLOBAL_REGISTRATION_QA_INSTALLED')
print('BACKUP='+str(backup))
PY
