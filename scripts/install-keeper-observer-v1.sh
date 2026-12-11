#!/usr/bin/env bash
# Reconnect read-only V10 automation status to its actual public worker heartbeat.
# Does not change the keeper, financialWrites, contract, wallets, or ledger.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node=/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node
base=/opt/globaldroptrade-recovery-api/server
api=recovery-readonly-api.mjs
mod=keeper-observer-v1.mjs
expected=7fe641e8d15575a3e3868ec16a76fe9b5b46288bf36414566d3e2bf40dc707f9
cat > "$tmp/$mod" <<'MODULE'
// Read-only observer of the V10 testnet worker. Not a financial readiness gate.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const directory='/var/lib/global-v3-server-policy-keeper-testnet-public';
const identity={version:1,chainId:97,vault:'0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7',deploymentTx:'0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d',operator:'0x8C1991557A8C314E121F3964994A4931d293462A'};
const timer='global-v3-server-policy-keeper-testnet.timer';
const service='global-v3-server-policy-keeper-testnet.service';
const utc=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const hash=/^0x[a-f0-9]{64}$/i;
const goodAccrual=new Set([null,'IDLE_CHECKPOINT_RECORDED','CONFIRMED_CHECKPOINT_RECORDED']);
const goodVolume=new Set([null,'NO_DUE_VOLUME','VOLUME_CONFIRMED','VOLUME_SCAN_CONTINUES','NO_PENDING_VOLUME']);
const time=v=>typeof v==='string'&&utc.test(v)?Date.parse(v):NaN;
const validHash=v=>v===null||(typeof v==='string'&&hash.test(v));
export function classify(report,mtime,timerActive,serviceFailed,now=Date.now()){
 const base={status:'unavailable',checkedAt:null,lastSuccessfulAt:null,fresh:false,schedulerActive:timerActive,serviceFailed,cycleCompleted:false,receipts:[],source:'local-worker-report',receiptsVerified:false,financialWrites:false};
 if(!report||typeof report!=='object'||Array.isArray(report)||!Object.entries(identity).every(([k,v])=>report[k]===v))return base;
 const at=time(report.checkedAt),last=report.lastSuccessfulAt===null?null:time(report.lastSuccessfulAt);
 if(!Number.isFinite(at)||at>now+5000||!Number.isFinite(mtime)||Math.abs(at-mtime)>15000||
    (last!==null&&(!Number.isFinite(last)||last>at))||!validHash(report.lastAccrual)||!validHash(report.lastVolume)||
    ![report.accrual,report.volume].every(v=>v===null||(typeof v==='string'&&/^[A-Z_]{1,80}$/.test(v))))return base;
 const fresh=now-at<=180000;
 const latestOk=last===at&&goodAccrual.has(report.accrual)&&goodVolume.has(report.volume)&&!(report.accrual===null&&report.volume===null);
 // Only a fresh successful observation and a separately observed active timer
 // qualify as running. Never assert a payment or verified receipt from a hash.
 const status=!fresh?'stale':timerActive===true&&serviceFailed===false&&latestOk?'running':'waiting';
 return {...base,status,checkedAt:report.checkedAt,lastSuccessfulAt:report.lastSuccessfulAt,fresh,
   accrualState:report.accrual,volumeState:report.volume};
}
async function show(unit,props){
 try{
  const args=['show',unit,'--no-pager',...props.flatMap(p=>['-p',p])];
  const {stdout}=await exec('/usr/bin/systemctl',args,{timeout:2500,maxBuffer:8192,encoding:'utf8'});
  return Object.fromEntries(stdout.trim().split('\n').filter(l=>l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1)];}));
 }catch{return {}}
}
async function report(){
 const dir=await fs.lstat(directory);
 if(!dir.isDirectory()||dir.isSymbolicLink()||(dir.mode&0o022)!==0||dir.uid!==997)throw Error('Invalid public worker directory');
 const file=await fs.open(directory+'/run.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const st=await file.stat();
  if(!st.isFile()||st.uid!==dir.uid||(st.mode&0o022)!==0||st.size>8192||st.size<2)throw Error('Invalid public worker report');
  const bytes=Buffer.alloc(8193),r=await file.read(bytes,0,bytes.length,0);
  if(r.bytesRead!==st.size)throw Error('Report changed while reading');
  return [JSON.parse(bytes.subarray(0,r.bytesRead).toString('utf8')),st.mtimeMs];
 }finally{await file.close()}
}
let cached=null,expires=0,inflight=null;
export async function keeperObservation(){
 if(cached&&Date.now()<expires)return cached;
 if(inflight)return inflight;
 inflight=(async()=>{
  const [r,t,s]=await Promise.all([report().catch(()=>[null,NaN]),show(timer,['ActiveState','Unit']),show(service,['Result','ExecMainStatus','ActiveState'])]);
  const active=t.Unit===service?(t.ActiveState==='active'?true:['inactive','failed'].includes(t.ActiveState)?false:null):null;
  const failed=s.Result==='success'&&s.ExecMainStatus==='0'?false:s.Result&&s.Result!=='success'?true:null;
  cached=classify(r[0],r[1],active,failed);
  expires=Date.now()+3000;
  return cached;
 })().finally(()=>{inflight=null});
 return inflight;
}
export function legacyUnavailable(p){
 return {version:2,chainId:97,vaultAddress:p.vault,deploymentTx:p.tx,profile:p.mode,status:'unavailable',checkedAt:null,lastSuccessfulAt:null,fresh:false,schedulerActive:null,cycleCompleted:false,receipts:[],financialWrites:false};
}
export async function automationStatus(p){
 if(p.version!==10)return legacyUnavailable(p);
 return {...legacyUnavailable(p),...await keeperObservation()};
}
MODULE
cat > "$tmp/test.mjs" <<'TEST'
import assert from 'node:assert/strict';
import {classify,keeperObservation} from './keeper-observer-v1.mjs';
const now=Date.now(),date=new Date(now).toISOString();
const r={version:1,chainId:97,vault:'0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7',deploymentTx:'0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d',operator:'0x8C1991557A8C314E121F3964994A4931d293462A',checkedAt:date,lastSuccessfulAt:date,accrual:'IDLE_CHECKPOINT_RECORDED',volume:'NO_DUE_VOLUME',lastAccrual:null,lastVolume:null};
const check=(patch={},at=now,t=true,f=false,n=now)=>classify({...r,...patch},at,t,f,n);
const ok=check();assert.equal(ok.status,'running');assert.equal(ok.fresh,true);assert.equal(ok.cycleCompleted,false);assert.equal(ok.financialWrites,false);assert.deepEqual(ok.receipts,[]);
assert.equal(check({},now,false).status,'waiting');
assert.equal(check({},now,true,true).status,'waiting');
assert.equal(check({},now,null).status,'waiting');
assert.equal(check({},now,true,null).status,'waiting');
assert.equal(check({},now,true,false,now+180001).status,'stale');
assert.equal(check({chainId:56}).status,'unavailable');
assert.equal(check({operator:'0x0000000000000000000000000000000000000000'}).status,'unavailable');
assert.equal(check({vault:'other'}).status,'unavailable');
assert.equal(check({lastSuccessfulAt:null}).status,'waiting');
assert.equal(check({accrual:'FAILED'}).status,'waiting');
assert.equal(check({lastAccrual:'not a hash'}).status,'unavailable');
assert.equal(check({},now-16000).status,'unavailable');
assert.equal(check({},now,true,false,now-6000).status,'unavailable');
assert.equal(check({checkedAt:'bad'}).status,'unavailable');
assert.equal(check({accrual:null,volume:null}).status,'waiting');
assert.deepEqual(check({lastAccrual:'0x'+'f'.repeat(64)}).receipts,[]);
console.log('KEEPER_OBSERVER_TESTS_PASS');
console.log(JSON.stringify(await keeperObservation()));
TEST
cat > "$tmp/patch.py" <<'PATCH'
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
old_import="import {createPreviewActivity} from './v10-preview-activity.mjs';"
old_health="    return send(ok?200:503,{status:ok?'ok':'unavailable',mode:'read-only-recovery',chainId:97,configured:ok,verifiedAt,activeContractVersion:10,previewActivity:true,contracts:pins.map(({version,vault,tx})=>({version,vault,deploymentTx:tx})),financialWrites:false,keeperActive:false});"
old_auto="   return send(503,{version:2,chainId:97,vaultAddress:p.vault,deploymentTx:p.tx,profile:p.mode,status:'unavailable',checkedAt:null,fresh:false,schedulerActive:false,receipts:[]});"
assert all(s.count(x)==1 for x in (old_import,old_health,old_auto)), 'Unexpected recovery source'
s=s.replace(old_import,old_import+"\nimport {automationStatus,keeperObservation} from './keeper-observer-v1.mjs';")
s=s.replace(old_health,"    const keeper=await keeperObservation();\n"+old_health.replace('keeperActive:false','keeperActive:ok&&keeper.status===\'running\',keeperStatus:keeper.status,keeperCheckedAt:keeper.checkedAt'))
s=s.replace(old_auto,"   const value=await automationStatus(p);\n   return send(value.status==='running'?200:503,value);")
assert 'financialWrites:false' in s
p.write_text(s)
PATCH
[[ -x $node ]] || { echo "Pinned Node runtime missing"; exit 1; }
"$node" --check "$tmp/$mod"
"$node" "$tmp/test.mjs"
if [[ ${1:-} == --self-test ]]; then
  cp "$base/$api" "$tmp/$api"
  printf '%s  %s\n' "$expected" "$tmp/$api" | sha256sum -c -
  python3 "$tmp/patch.py" "$tmp/$api"
  "$node" --check "$tmp/$api"
  echo KEEPER_API_SELF_TEST_PASS
  exit
fi
[[ $# == 0 && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || { echo "Run on vps-luna-2585 as root"; exit 1; }
[[ $(id -u global-v3-server-policy) == 997 ]] || exit 1
[[ ! -L "$base/$api" && ! -L "$base/$mod" ]] || exit 1
if grep -Fq "import {automationStatus,keeperObservation} from './keeper-observer-v1.mjs';" "$base/$api"; then
  cmp "$tmp/$mod" "$base/$mod"
  echo KEEPER_API_ALREADY_PATCHED
  curl -sS --max-time 20 https://globaldroptrade.online/api/automation/status
  echo
  exit
fi
[[ ! -e "$base/$mod" ]] || { echo "Observer path already exists"; exit 1; }
printf '%s  %s\n' "$expected" "$base/$api" | sha256sum -c -
cp "$base/$api" "$tmp/$api"
python3 "$tmp/patch.py" "$tmp/$api"
"$node" --check "$tmp/$api"
backupdir=/var/backups/globaldroptrade
[[ ! -L "$backupdir" ]] || exit 1
install -d -m 0700 "$backupdir"
backup=$(mktemp "$backupdir/recovery-api-before-keeper.XXXXXXXX.mjs")
cp "$base/$api" "$backup"
changed=0
rollback(){
 rc=$?
 if (( rc != 0 && changed == 1 )); then
   install -m 0644 "$backup" "$base/$api.rollback"
   mv -f "$base/$api.rollback" "$base/$api"
   rm -f -- "$base/$mod"
   systemctl restart global-recovery-api.service || :
   echo "ROLLED_BACK"
 fi
 rm -rf -- "$tmp"
 exit "$rc"
}
trap rollback EXIT
changed=1
install -m 0644 "$tmp/$mod" "$base/$mod"
install -m 0644 "$tmp/$api" "$base/$api.new"
mv -f "$base/$api.new" "$base/$api"
systemctl restart global-recovery-api.service
# Only restart the read-only API. Never trigger a keeper or financial action.
sleep 2
systemctl is-active --quiet global-recovery-api.service
python3 - <<'PYVERIFY'
import json,urllib.request,urllib.error,time
base='https://globaldroptrade.online'
def fetch(path):
    try:
        with urllib.request.urlopen(base+path,timeout=25) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,json.load(e)
for _ in range(3):
    hc,h=fetch('/api/health');ac,a=fetch('/api/automation/status')
    if hc==200 and h.get('financialWrites') is False and h.get('activeContractVersion')==10 and a.get('source')=='local-worker-report' and a.get('checkedAt') and a.get('schedulerActive') is True:
        assert a.get('chainId')==97 and a.get('vaultAddress')=='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7'
        assert a.get('financialWrites') is False and a.get('receiptsVerified') is False
        assert ac in (200,503)
        print('HEALTH:',json.dumps(h));print('AUTOMATION:',json.dumps(a))
        if a.get('status')=='running' and ac==200 and h.get('keeperActive') is True:print('KEEPER_STATUS_RUNNING_VERIFIED')
        else:print('KEEPER_REPORT_CONNECTED_NOT_RUNNING')
        break
    time.sleep(2)
else:raise SystemExit('Public API could not read verified worker report; rolling back')
PYVERIFY
changed=0
echo "KEEPER_API_PATCH_INSTALLED"
echo "BACKUP=$backup"
