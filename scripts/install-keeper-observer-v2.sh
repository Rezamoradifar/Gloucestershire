#!/usr/bin/env bash
# Read-only status fix. No changes to the financial worker or wallet permissions.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node=/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node
base=/opt/globaldroptrade-recovery-api/server
api=recovery-readonly-api.mjs
mod=keeper-observer-v2.mjs
expected=7fe641e8d15575a3e3868ec16a76fe9b5b46288bf36414566d3e2bf40dc707f9
pub=global-keeper-status-v2.py
svc=global-keeper-status-v2.service
timer=global-keeper-status-v2.timer
cat > "$tmp/$mod" <<'MODULE'
// Read-only observer of the V10 testnet worker. Not a financial readiness gate.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
const directory='/var/lib/global-v3-server-policy-keeper-testnet-public';
const identity={version:1,chainId:97,vault:'0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7',deploymentTx:'0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d',operator:'0x8C1991557A8C314E121F3964994A4931d293462A'};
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
// Separate root-owned timer observation. The web service needs no DBus access.
const scheduleDir='/run/global-keeper-status-v2';
export function classifySchedule(r,mtime,now=Date.now()){
 const unknown=[null,null];
 if(!r||r.version!==1||r.unit!=='global-v3-server-policy-keeper-testnet.timer')return unknown;
 const at=time(r.capturedAt);
 if(!Number.isFinite(at)||at>now+5000||now-at>90000||!Number.isFinite(mtime)||Math.abs(mtime-at)>10000)return unknown;
 if(![true,false,null].includes(r.timerActive)||![true,false,null].includes(r.serviceFailed))return unknown;
 return [r.timerActive,r.serviceFailed];
}
async function schedule(){
 const dir=await fs.lstat(scheduleDir);
 if(!dir.isDirectory()||dir.uid!==0||(dir.mode&0o022)!==0)throw Error('Invalid timer observation directory');
 const file=await fs.open(scheduleDir+'/status.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const st=await file.stat();
  if(!st.isFile()||st.uid!==0||(st.mode&0o022)!==0||st.size>4096||st.size<2)throw Error('Invalid timer observation');
  const bytes=Buffer.alloc(4097),r=await file.read(bytes,0,bytes.length,0);
  if(r.bytesRead!==st.size)throw Error('Timer observation changed');
  return classifySchedule(JSON.parse(bytes.subarray(0,r.bytesRead).toString('utf8')),st.mtimeMs);
 }finally{await file.close()}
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
  const [r,s]=await Promise.all([report().catch(()=>[null,NaN]),schedule().catch(()=>[null,null])]);
  cached=classify(r[0],r[1],s[0],s[1]);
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
import {classify,keeperObservation,classifySchedule} from './keeper-observer-v2.mjs';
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
const sched={version:1,unit:'global-v3-server-policy-keeper-testnet.timer',capturedAt:date,timerActive:true,serviceFailed:false};
assert.deepEqual(classifySchedule(sched,now,now),[true,false]);
assert.deepEqual(classifySchedule(sched,now,now+90001),[null,null]);
assert.deepEqual(classifySchedule({...sched,unit:'other'},now,now),[null,null]);
assert.deepEqual(classifySchedule({...sched,timerActive:'true'},now,now),[null,null]);
assert.deepEqual(classifySchedule(sched,now-11000,now),[null,null]);
console.log('KEEPER_OBSERVER_V2_TESTS_PASS');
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
s=s.replace(old_import,old_import+"\nimport {automationStatus,keeperObservation} from './keeper-observer-v2.mjs';")
s=s.replace(old_health,"    const keeper=await keeperObservation();\n"+old_health.replace('keeperActive:false','keeperActive:ok&&keeper.status===\'running\',keeperStatus:keeper.status,keeperCheckedAt:keeper.checkedAt'))
s=s.replace(old_auto,"   const value=await automationStatus(p);\n   return send(value.status==='running'?200:503,value);")
assert 'financialWrites:false' in s
p.write_text(s)
PATCH
cat > "$tmp/$pub" <<'PUBLISH'
#!/usr/bin/env python3
"""Read systemd status of two fixed units, publish only booleans and time."""
import os,sys,json,datetime,subprocess,tempfile
from pathlib import Path
timer='global-v3-server-policy-keeper-testnet.timer'
service='global-v3-server-policy-keeper-testnet.service'
def show(unit,fields):
    try:
        args=['/usr/bin/systemctl','show',unit,'--no-pager']
        for field in fields:args+=['-p',field]
        text=subprocess.check_output(args,timeout=4,text=True,stderr=subprocess.DEVNULL)
        return dict(line.split('=',1) for line in text.splitlines() if '=' in line)
    except (OSError,subprocess.SubprocessError):return {}
if len(sys.argv)==3 and sys.argv[1]=='--self-test':
    directory=Path(sys.argv[2])
elif len(sys.argv)==1 and os.geteuid()==0:
    directory=Path('/run/global-keeper-status-v2')
else:raise SystemExit('Invalid publisher invocation')
st=directory.lstat()
if not directory.is_dir() or directory.is_symlink() or st.st_uid!=os.geteuid() or st.st_mode&0o022:raise SystemExit('Invalid status directory')
t=show(timer,['ActiveState','Unit']);s=show(service,['Result','ExecMainStatus'])
active=None
if t.get('Unit')==service:
    active={'active':True,'inactive':False,'failed':False}.get(t.get('ActiveState'))
failed=False if s.get('Result')=='success' and s.get('ExecMainStatus')=='0' else True if s.get('Result') not in (None,'','success') else None
record={'version':1,'unit':timer,'capturedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z'),'timerActive':active,'serviceFailed':failed}
fd,name=tempfile.mkstemp(prefix='.status-',dir=directory)
try:
    with os.fdopen(fd,'w') as f:
        json.dump(record,f,separators=(',',':'));f.write('\n');f.flush();os.fsync(f.fileno())
    os.chmod(name,0o644);os.replace(name,directory/'status.json')
finally:
    if os.path.exists(name):os.unlink(name)
print(json.dumps(record))
PUBLISH
cat > "$tmp/$svc" <<'UNIT'
[Unit]
Description=GLOBAL V10 read-only systemd timer observation
[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/python3 /usr/local/libexec/global-keeper-status-v2.py
RuntimeDirectory=global-keeper-status-v2
RuntimeDirectoryMode=0755
RuntimeDirectoryPreserve=yes
UMask=0022
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
RestrictAddressFamilies=AF_UNIX
TimeoutStartSec=15
UNIT
cat > "$tmp/$timer" <<'UNIT'
[Unit]
Description=GLOBAL V10 publish timer health every 20 seconds
[Timer]
OnBootSec=20s
OnUnitInactiveSec=20s
AccuracySec=1s
Unit=global-keeper-status-v2.service
[Install]
WantedBy=timers.target
UNIT
"$node" --check "$tmp/$mod"
"$node" "$tmp/test.mjs"
python3 -m py_compile "$tmp/$pub"
if [[ ${1:-} == --self-test ]]; then
    cp "$base/$api" "$tmp/$api"
    printf '%s  %s\n' "$expected" "$tmp/$api" | sha256sum -c -
    python3 "$tmp/patch.py" "$tmp/$api"
    "$node" --check "$tmp/$api"
    mkdir -m 755 "$tmp/status"
    python3 "$tmp/$pub" --self-test "$tmp/status"
    python3 -m json.tool "$tmp/status/status.json"
    echo KEEPER_API_V2_SELF_TEST_PASS
    exit
fi
[[ $# == 0 && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || { echo "Run on vps-luna-2585 as root"; exit 1; }
[[ $(id -u global-v3-server-policy) == 997 ]] || exit 1
[[ ! -L "$base/$api" && ! -L "$base/$mod" ]] || exit 1
if grep -Fq "import {automationStatus,keeperObservation} from './keeper-observer-v2.mjs';" "$base/$api"; then
    cmp "$tmp/$mod" "$base/$mod"
    cmp "$tmp/$pub" "/usr/local/libexec/$pub"
    cmp "$tmp/$svc" "/etc/systemd/system/$svc"
    cmp "$tmp/$timer" "/etc/systemd/system/$timer"
    systemctl is-active "$timer"
    curl -sS --max-time 15 https://globaldroptrade.online/api/automation/status
    echo
    exit
fi
for path in "$base/$mod" "/usr/local/libexec/$pub" "/etc/systemd/system/$svc" "/etc/systemd/system/$timer" /run/global-keeper-status-v2; do
    [[ ! -e "$path" && ! -L "$path" ]] || { echo "Path conflict: $path"; exit 1; }
done
printf '%s  %s\n' "$expected" "$base/$api" | sha256sum -c -
cp "$base/$api" "$tmp/$api"
python3 "$tmp/patch.py" "$tmp/$api"
"$node" --check "$tmp/$api"
backupdir=/var/backups/globaldroptrade
[[ ! -L "$backupdir" && ! -L /usr/local/libexec ]] || exit 1
install -d -m 0700 "$backupdir"
if [[ ! -d /usr/local/libexec ]]; then install -d -m 0755 /usr/local/libexec; fi
backup=$(mktemp "$backupdir/recovery-api-before-keeper-v2.XXXXXXXX.mjs")
cp "$base/$api" "$backup"
changed=0
rollback(){
    rc=$?
    if (( rc != 0 && changed == 1 )); then
        echo "Verification failed; recent read-only API and publisher logs:"
        journalctl -u global-recovery-api.service -u "$svc" -n 25 --no-pager || :
        install -m 0644 "$backup" "$base/$api.rollback"
        mv -f "$base/$api.rollback" "$base/$api"
        systemctl restart global-recovery-api.service || :
        systemctl disable --now "$timer" || :
        systemctl stop "$svc" || :
        rm -f -- "$base/$mod" "/usr/local/libexec/$pub" "/etc/systemd/system/$svc" "/etc/systemd/system/$timer"
        rm -f -- /run/global-keeper-status-v2/status.json
        rmdir /run/global-keeper-status-v2 2>/dev/null || :
        systemctl daemon-reload || :
        echo ROLLED_BACK
    fi
    rm -rf -- "$tmp"
    exit "$rc"
}
trap rollback EXIT
changed=1
install -m 0644 "$tmp/$pub" "/usr/local/libexec/$pub"
install -m 0644 "$tmp/$svc" "/etc/systemd/system/$svc"
install -m 0644 "$tmp/$timer" "/etc/systemd/system/$timer"
systemd-analyze verify "/etc/systemd/system/$svc" "/etc/systemd/system/$timer"
systemctl daemon-reload
systemctl start "$svc"
systemctl enable --now "$timer"
systemctl is-active --quiet "$timer"
cat /run/global-keeper-status-v2/status.json
install -m 0644 "$tmp/$mod" "$base/$mod"
install -m 0644 "$tmp/$api" "$base/$api.new"
mv -f "$base/$api.new" "$base/$api"
systemctl restart global-recovery-api.service
systemctl is-active --quiet global-recovery-api.service
# Check the local endpoint first, independently of slow blockchain health checks.
python3 - <<'PYVERIFY'
import json,time,urllib.request,urllib.error
def fetch(base,path):
    try:
        with urllib.request.urlopen(base+path,timeout=15) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,json.load(e)
def check(a):
    assert a.get('source')=='local-worker-report'
    assert a.get('chainId')==97
    assert a.get('vaultAddress')=='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7'
    assert a.get('checkedAt') and a.get('schedulerActive') is True
    assert a.get('financialWrites') is False and a.get('receiptsVerified') is False
for attempt in range(6):
    try:
        code,a=fetch('http://127.0.0.1:18765','/api/automation/status')
        print('LOCAL:',code,json.dumps(a),flush=True)
        check(a)
        assert code in (200,503)
        break
    except Exception as e:
        print('LOCAL_CHECK:',type(e).__name__,str(e),flush=True)
        time.sleep(2)
else:raise SystemExit('Local observer not connected')
# Public connectivity may temporarily fail; local validation is the release gate.
try:
    code,a=fetch('https://globaldroptrade.online','/api/automation/status')
    print('PUBLIC:',code,json.dumps(a),flush=True)
    check(a)
    if code==200 and a.get('status')=='running':print('KEEPER_STATUS_RUNNING_VERIFIED')
    else:print('KEEPER_REPORT_CONNECTED_NOT_RUNNING')
except Exception as e:print('PUBLIC_CHECK_PENDING:',type(e).__name__,str(e),flush=True)
PYVERIFY
changed=0
echo KEEPER_API_V2_INSTALLED
echo "BACKUP=$backup"
