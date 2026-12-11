#!/usr/bin/env bash
# Separate, non-financial maintenance services. Frontend archive only.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/global-frontend-backup-v1.py" <<'PYBACKUP'
#!/usr/bin/env python3
"""Root-only daily archive of the public frontend; never reads DBs or private keys."""
import sys, os, shutil, tempfile, tarfile, datetime, time
from pathlib import Path
src=Path(sys.argv[1]) if len(sys.argv)==3 else Path('/var/www/globaldroptrade-status')
dst=Path(sys.argv[2]) if len(sys.argv)==3 else Path('/var/backups/globaldroptrade/daily')
if src.resolve()!=src or dst.resolve()!=dst or not src.is_dir() or not dst.is_dir():
    raise SystemExit('Unsafe backup location')
if dst.stat().st_uid!=os.geteuid() or dst.stat().st_mode & 0o077:
    raise SystemExit('Backup directory must be owned by service user with mode 0700')
day=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d')
target=dst/('site-'+day+'.tar.gz')
def check(p):
    if p.is_symlink() or not p.is_file():raise RuntimeError('Invalid archive')
    with tarfile.open(p,'r:gz') as t:
        m=t.getmember(src.name+'/index.html')
        if not m.isfile():raise RuntimeError('Index not a regular file')
        data=t.extractfile(m).read()
        if b'GLOBAL_PREMIUM_DASHBOARD_V2' not in data or b'GLOBAL_CONTROL_V3' not in data:
            raise RuntimeError('Unexpected public build')
    # Read full compressed stream to verify CRC.
    import gzip
    with gzip.open(p,'rb') as f:
        while f.read(1024*1024):pass
if target.exists():
    check(target);print('FRONTEND_BACKUP_EXISTS',target.name)
else:
    if shutil.disk_usage(dst).free < max(100*1024*1024,sum(p.stat().st_size for p in src.rglob('*') if p.is_file() and not p.is_symlink())*2):
        raise SystemExit('Not enough backup disk space')
    fd,name=tempfile.mkstemp(prefix='.site-',suffix='.tar.gz',dir=dst);os.close(fd);tmp=Path(name)
    try:
        with tarfile.open(tmp,'w:gz',dereference=False) as t:t.add(src,arcname=src.name)
        check(tmp);os.chmod(tmp,0o600);os.replace(tmp,target)
        print('FRONTEND_BACKUP_OK',target.name,target.stat().st_size)
    finally:tmp.unlink(missing_ok=True)
for old in dst.glob('site-????-??-??.tar.gz'):
    if old!=target and old.is_file() and not old.is_symlink() and time.time()-old.stat().st_mtime>14*86400:old.unlink()
PYBACKUP
cat > "$tmp/global-public-health-v1.py" <<'PYMONITOR'
#!/usr/bin/env python3
"""Public endpoint monitoring; no credentials and no raw response bodies in logs."""
import urllib.request,urllib.error,json,datetime
base='https://globaldroptrade.online'
def fetch(path):
    try:
        r=urllib.request.urlopen(urllib.request.Request(base+path,headers={'Accept':'application/json','User-Agent':'Global-Testnet-Health/1.0'}),timeout=10)
        with r:
            if r.geturl()!=base+path:return {'http':None,'error':'redirect'}
            return {'http':r.status,'data':json.loads(r.read(65536))}
    except urllib.error.HTTPError as e:return {'http':e.code}
    except Exception:return {'http':None,'error':'unavailable'}
h=fetch('/api/health');a=fetch('/api/automation/status');c=fetch('/api/commerce/status')
d=h.get('data',{});auto=a.get('data',{});com=c.get('data',{})
d=d if isinstance(d,dict) else {};auto=auto if isinstance(auto,dict) else {};com=com if isinstance(com,dict) else {}
valid=h.get('http')==200 and d.get('status')=='ok' and d.get('chainId')==97 and d.get('activeContractVersion')==10 and d.get('configured') is True
report={'checked_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'health_http':h.get('http'),'automation_http':a.get('http'),'commerce_http':c.get('http'),'testnet_v10':valid,'financial_writes':d.get('financialWrites') if valid and isinstance(d.get('financialWrites'),bool) else None,'keeper_active':d.get('keeperActive') if valid and isinstance(d.get('keeperActive'),bool) else None,'scheduler_active':auto.get('schedulerActive') if isinstance(auto.get('schedulerActive'),bool) else None,'commerce_status':com.get('status') if com.get('status') in ('not_configured','configured','unavailable','error','ok') else 'unverified'}
healthy=valid and report['keeper_active'] is True and report['scheduler_active'] is True and c.get('http')==200 and report['commerce_status'] in ('configured','ok')
report['status']='OK' if healthy else 'DEGRADED_OR_NOT_CONFIGURED'
print(json.dumps(report,ensure_ascii=True,sort_keys=True))
PYMONITOR
cat > "$tmp/global-frontend-backup-v1.service" <<'UNIT'
[Unit]
Description=GLOBAL V10 public frontend daily archive
ConditionPathIsDirectory=/var/www/globaldroptrade-status
[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/python3 /usr/local/libexec/global-frontend-backup-v1.py
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
PrivateNetwork=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/backups/globaldroptrade/daily
TimeoutStartSec=180
UNIT
cat > "$tmp/global-frontend-backup-v1.timer" <<'UNIT'
[Unit]
Description=GLOBAL V10 public frontend daily archive timer
[Timer]
OnCalendar=*-*-* 02:20:00 UTC
Persistent=true
Unit=global-frontend-backup-v1.service
[Install]
WantedBy=timers.target
UNIT
cat > "$tmp/global-public-health-v1.service" <<'UNIT'
[Unit]
Description=GLOBAL V10 public API health check
After=network-online.target
[Service]
Type=oneshot
DynamicUser=yes
ExecStart=/usr/bin/python3 /usr/local/libexec/global-public-health-v1.py
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
TimeoutStartSec=45
UNIT
cat > "$tmp/global-public-health-v1.timer" <<'UNIT'
[Unit]
Description=GLOBAL V10 public API health check every five minutes
[Timer]
OnCalendar=*-*-* *:00/5:00
Persistent=true
Unit=global-public-health-v1.service
[Install]
WantedBy=timers.target
UNIT
python3 -m py_compile "$tmp/"*.py
systemd-analyze calendar '*-*-* 02:20:00 UTC' >/dev/null
systemd-analyze calendar '*-*-* *:00/5:00' >/dev/null
if [[ ${1:-} == --self-test ]]; then
  mkdir -m 700 "$tmp/site" "$tmp/daily"
  printf '%s\n' '<!-- GLOBAL_PREMIUM_DASHBOARD_V2 --><!-- GLOBAL_CONTROL_V3 -->' > "$tmp/site/index.html"
  python3 "$tmp/global-frontend-backup-v1.py" "$tmp/site" "$tmp/daily"
  python3 "$tmp/global-frontend-backup-v1.py" "$tmp/site" "$tmp/daily"
  python3 "$tmp/global-public-health-v1.py"
  echo GLOBAL_OPS_SELF_TEST_PASS
  exit
fi
[[ $# == 0 && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || { echo 'Run as root on vps-luna-2585'; exit 1; }
grep -Fq 'GLOBAL_CONTROL_V3' /var/www/globaldroptrade-status/index.html
for d in /var/backups/globaldroptrade /var/backups/globaldroptrade/daily /usr/local/libexec; do
  [[ ! -L "$d" ]] || { echo "Unsafe directory: $d"; exit 1; }
done
install -d -m 0700 /var/backups/globaldroptrade/daily
if [[ ! -d /usr/local/libexec ]]; then install -d -m 0755 /usr/local/libexec; fi
# Refuse to overwrite nonidentical files or symlinks.
for f in "$tmp/"*.py "$tmp/"*.service "$tmp/"*.timer; do
  name=${f##*/}
  case "$name" in *.py) dest=/usr/local/libexec/$name;; *) dest=/etc/systemd/system/$name;; esac
  [[ ! -L "$dest" ]] || exit 1
  if [[ -e "$dest" ]]; then cmp -s "$f" "$dest" || { echo "Conflict: $dest"; exit 1; }; fi
done
created=()
rollback(){
  rc=$?
  if ((rc!=0)); then
    for f in "${created[@]}"; do
      if [[ $f == *.timer ]]; then systemctl disable --now "${f##*/}" || :; fi
    done
    for f in "${created[@]}"; do rm -f -- "$f"; done
    systemctl daemon-reload || :
  fi
  rm -rf -- "$tmp"
  exit "$rc"
}
trap rollback EXIT
for f in "$tmp/"*.py "$tmp/"*.service "$tmp/"*.timer; do
  name=${f##*/}
  case "$name" in *.py) dest=/usr/local/libexec/$name;; *) dest=/etc/systemd/system/$name;; esac
  if [[ ! -e "$dest" ]]; then install -m 0644 "$f" "$dest"; created+=("$dest"); fi
done
systemd-analyze verify /etc/systemd/system/global-frontend-backup-v1.service /etc/systemd/system/global-frontend-backup-v1.timer /etc/systemd/system/global-public-health-v1.service /etc/systemd/system/global-public-health-v1.timer
systemctl daemon-reload
systemctl start global-frontend-backup-v1.service global-public-health-v1.service
systemctl enable --now global-frontend-backup-v1.timer global-public-health-v1.timer
systemctl is-active global-frontend-backup-v1.timer global-public-health-v1.timer
echo GLOBAL_OPS_INSTALLED
