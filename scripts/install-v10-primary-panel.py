"""Install a verified V10 testnet build on the existing Global .online dashboard."""
from pathlib import Path
import fcntl
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

DOMAIN = 'globaldroptrade.online'
VAULT = '0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7'
KEEPER = '0x8C1991557A8C314E121F3964994A4931d293462A'
TX = '0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d'
BASE = '53d78b2c3182ea1264a29f09dc5c4a4eea713db1'
WEB = Path('/var/www/globaldroptrade-status')
WORKER = Path('/opt/global-v3-server-policy-worker') / BASE
NODE = '/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node'
UNIT = 'global-v10-primary-activity.service'
MARKER = '<meta name="global-v10-wallet-panel" content="chain-97">'
LOC = '/api/v3/community/' + VAULT.lower() + '/activity/'
CHECK = LOC + 'status?wallet=' + KEEPER
PAYLOAD = Path(__file__).resolve().parents[1]
ASSET = r'\./assets/[A-Za-z0-9._-]+'

def update_index(old, new):
    for pattern in [r'<script type="module" crossorigin src="('+ASSET+r')"></script>',
                    r'<link rel="stylesheet" crossorigin href="('+ASSET+r')">']:
        sources = re.findall(pattern, new)
        if len(sources) != 1 or len(re.findall(pattern, old)) != 1:
            raise RuntimeError('Unexpected public entry point')
        old = re.sub(pattern, lambda m: m.group().replace(m[1], sources[0]), old)
    if MARKER not in old:
        old = old.replace('</head>', MARKER+'\n</head>', 1)
    if MARKER not in old:
        raise RuntimeError('Missing panel metadata')
    return old

def update_nginx(current):
    tag = '# Global V10 member wallet activity'
    if tag in current:
        return current
    needle = '    location ^~ /api/ {'
    if current.count(needle) != 1 or 'root /var/www/globaldroptrade-status;' not in current:
        raise RuntimeError('Unexpected domain configuration')
    sections = [tag]
    for location in ['= /api/health', '^~ '+LOC]:
        sections.extend(['    location '+location+' {', '        proxy_pass http://127.0.0.1:3115;',
                         '        proxy_set_header Host $host;', '        client_max_body_size 4k;', '    }'])
    return current.replace(needle,'    '+'\n'.join(sections)+'\n'+needle)

def atomic(path, data, mode=0o644):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        temp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.fchmod(out.fileno(),mode)
            os.fsync(out.fileno())
            os.replace(temp,path)
        finally:
            temp.unlink(missing_ok=True)

def get(url):
    with urllib.request.urlopen(url,timeout=12) as res:
        return json.load(res)

def activity(url):
    result=get(url)
    return (result.get('chainId')==97 and result.get('vault')==VAULT and result.get('wallet')==KEEPER
            and isinstance(result.get('active'),bool))

def await_public(name, check):
    deadline=time.monotonic()+35
    failure='unexpected response'
    while time.monotonic()<deadline:
        try:
            if check(): return
        except (OSError,ValueError) as error:
            failure=str(error)
        time.sleep(1)
    raise RuntimeError(name+' failed after Nginx reload: '+failure)

def run(*args, **opts):
    return subprocess.run(args,check=True,**opts)

def main():
    if os.getuid()!=0 or socket.gethostname().split('.')[0]!='vps-luna-2585':
        raise RuntimeError('Run on vps-luna-2585 as root')
    lock=open('/run/lock/global-v10-primary-panel.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    site=Path('/etc/nginx/sites-enabled')/DOMAIN
    config=site.resolve(strict=True)
    index=WEB/'index.html'
    overlay=WEB/'global-control-v3.js'
    original=index.read_text()
    if ('global-registration-qa-link.js' not in original or not (WEB/'v10-registration-qa').is_dir()
        or not ('black-editorial' in original)):
        raise RuntimeError('Live edition changed. Review before publishing')
    if MARKER in original and activity('https://'+DOMAIN+CHECK) and get('https://'+DOMAIN+'/api/health').get('financialWrites') is True:
        print('V10_PRIMARY_ALREADY_ACTIVE')
        return
    if not site.exists() or WEB.resolve()!=WEB or config.stat().st_uid!=0:
        raise RuntimeError('Domain root identity changed')
    if any(p.stat().st_uid!=0 or p.stat().st_mode&0o022 for p in (WEB,index,overlay,config,WEB/'assets',WORKER)):
        raise RuntimeError('Untrusted deployment input')
    audit=run(NODE,str(WORKER/'scripts/audit-v10-recovery-readonly.mjs'),VAULT,'--limit','1','--tx',TX,capture_output=True,text=True)
    if json.loads(audit.stdout).get('status')!='PUBLIC_TESTNET_RELEASE_VERIFIED_READ_ONLY':
        raise RuntimeError('Live testnet proof unavailable')
    keeper=get('https://'+DOMAIN+'/api/automation/status')
    if not (keeper.get('vaultAddress')==VAULT and keeper.get('chainId')==97 and keeper.get('schedulerActive') is True and keeper.get('fresh') is True):
        raise RuntimeError('Current keeper is not ready')
    state=Path('/var/lib/globaldroptrade/v3-server-policy-testnet')
    ready=json.loads((state/'worker-ready.json').read_text())
    if ready.get('operator')!=KEEPER or ready.get('vault')!=VAULT:
        raise RuntimeError('Worker identity changed')
    check_role = """import {Contract,JsonRpcProvider,id,parseEther} from 'ethers';
const rpc=new JsonRpcProvider('https://bsc-testnet-dataseed.bnbchain.org');
try {
 const [vault,operator]=process.argv.slice(1);
 const v=new Contract(vault,['function paused() view returns(bool)','function hasRole(bytes32,address) view returns(bool)'],rpc);
 if((await rpc.getNetwork()).chainId!==97n || await v.paused() || !await v.hasRole(id('EARNINGS_KEEPER_ROLE'),operator) ||
    await rpc.getBalance(operator)<parseEther('0.001'))throw Error('Live V10 keeper, pause or gas check failed');
} finally {rpc.destroy();}
"""
    run(NODE,'--input-type=module','-e',check_role,VAULT,KEEPER,cwd=WORKER)
    unit=Path('/etc/systemd/system')/UNIT
    if not unit.exists():
        with socket.socket() as test:
            test.bind(('127.0.0.1',3115))
    assets=PAYLOAD/'website/dist/assets'
    page=update_index(original,(PAYLOAD/'website/dist/index.html').read_text())
    nginx=update_nginx(config.read_text())
    overlay_bytes=overlay.read_text()
    status_expr='valid()&&h.financialWrites===false?t(8):t(6)'
    new_expr='valid()&&h.financialWrites===true?t(7):('+status_expr+')'
    if new_expr not in overlay_bytes:
        if overlay_bytes.count(status_expr)!=1:
            raise RuntimeError('Review current wallet status widget')
        overlay_bytes=overlay_bytes.replace(status_expr,new_expr)
    release=Path(tempfile.mkdtemp(prefix='global-v10-primary-',dir='/opt'))
    release.chmod(0o755)
    for folder,names in {'server':['v10-primary-activity.mjs','community.mjs','portfolio-telegram.mjs','portfolio-notifications.mjs'],
                         'scripts':['v3-server-activity-policy.mjs','v3-unified-release-pins.mjs']}.items():
        (release/folder).mkdir()
        (release/folder).chmod(0o755)
        for name in names:
            dest=release/folder/name
            shutil.copyfile(PAYLOAD/folder/name,dest)
            dest.chmod(0o644)
    (release/'node_modules').symlink_to(WORKER/'node_modules',target_is_directory=True)
    unit_text=f"""[Unit]
Description=Global V10 testnet member activity
After=network.target

[Service]
Type=simple
DynamicUser=yes
StateDirectory=global-v10-primary-activity
StateDirectoryMode=0700
ExecStart={NODE} {release}/server/v10-primary-activity.mjs
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
UMask=0077

[Install]
WantedBy=multi-user.target
"""
    # All changed live pointers are reversible. Hashed assets may be shared by active clients.
    for src in assets.iterdir():
        if not src.is_file() or src.is_symlink() or not re.fullmatch(r'[\w.-]+',src.name):
            raise RuntimeError('Invalid build asset')
        dest=WEB/'assets'/src.name
        if dest.exists():
            if dest.read_bytes()!=src.read_bytes():
                raise RuntimeError('Public asset collision: '+src.name)
        else:
            atomic(dest,src.read_bytes())
    backup=Path(tempfile.mkdtemp(prefix='global-v10-primary-',dir='/var/backups'))
    originals={}
    for i,pathname in enumerate((unit,config,index,overlay)):
        if pathname.is_symlink(): raise RuntimeError('Unexpected live pointer')
        if pathname.exists():
            originals[pathname]=(pathname.read_bytes(),pathname.stat().st_mode&0o777)
            (backup/str(i)).write_bytes(originals[pathname][0])
        else:
            originals[pathname]=None
    (backup/'paths.json').write_text(json.dumps([str(p) for p in originals]))
    active=subprocess.run(['systemctl','is-active','--quiet',UNIT]).returncode==0
    enabled=subprocess.run(['systemctl','is-enabled','--quiet',UNIT]).returncode==0
    try:
        atomic(unit,unit_text.encode())
        run('systemctl','daemon-reload')
        run('systemctl','restart',UNIT)
        for i in range(25):
            try:
                if activity('http://127.0.0.1:3115'+CHECK): break
            except OSError: pass
            time.sleep(.4)
        else: raise RuntimeError('Activity service failed its local verification')
        atomic(config,nginx.encode(),originals[config][1])
        run('nginx','-t')
        run('systemctl','reload','nginx')
        await_public('Public activation',lambda: activity('https://'+DOMAIN+CHECK))
        atomic(overlay,overlay_bytes.encode())
        atomic(index,page.encode())
        with urllib.request.urlopen('https://'+DOMAIN+'/',timeout=12) as resp:
            if resp.read()!=page.encode(): raise RuntimeError('Public entry did not update')
        await_public('Public wallet panel health',lambda: get('https://'+DOMAIN+'/api/health').get('financialWrites') is True)
        run('systemctl','enable',UNIT)
    except BaseException:
        for path,prior in originals.items():
            if prior is not None: atomic(path,*prior)
            elif path!=unit: path.unlink(missing_ok=True)
        if not enabled: subprocess.run(['systemctl','disable',UNIT],check=False)
        if not active: subprocess.run(['systemctl','stop',UNIT],check=False)
        if originals[unit] is None: unit.unlink(missing_ok=True)
        run('systemctl','daemon-reload')
        if active: run('systemctl','restart',UNIT)
        run('nginx','-t')
        run('systemctl','reload','nginx')
        raise
    print('V10_PRIMARY_WALLET_PANEL_PUBLISHED https://'+DOMAIN+'/#dashboard')
    print('Backup:',backup)

if __name__=='__main__': main()
