#!/usr/bin/env bash
# Presentation-only: no contract, API, ledger, or wallet changes.
set -euo pipefail
if [[ ${1:-} == --self-test ]]; then
  [[ $# == 2 ]] || exit 2
  webroot=$2
  backupdir="$webroot/.test-backups"
else
  [[ $# == 0 && $(id -u) == 0 && $(hostname -s) == vps-luna-2585 ]] || { echo 'Run as root on vps-luna-2585'; exit 1; }
  webroot=/var/www/globaldroptrade-status
  backupdir=/var/backups/globaldroptrade
fi
python3 - "$webroot" "$backupdir" "${1:-live}" <<'PY'
import os,sys,tempfile,time,shutil,subprocess
from pathlib import Path
root=Path(sys.argv[1]);backups=Path(sys.argv[2]);live=sys.argv[3]=='live'
index=root/'index.html'
assert root.is_dir() and not root.is_symlink() and root.resolve()==root
assert index.is_file() and not index.is_symlink() and index.stat().st_uid==os.geteuid()
original=index.read_text()
assert 'global-source-revision" content="53d78b2c3182ea1264a29f09dc5c4a4eea713db1"' in original,'Unexpected base build'
assert 'Testnet only' in original or 'Read-only BNB Testnet' in original or 'TESTNET ONLY' in original,'Testnet disclosure missing'
assert original.count('</head>')==1 and original.count('</body>')==1
css_name='global-premium-dashboard-v2.css';js_name='global-premium-dashboard-v2.js'
css=r'''/* GLOBAL Premium V2 - scoped to existing V10 dashboard, never landing. */
.gv3-workspace{--gp-bg:#0b0d12;--gp-card:#11151d;--gp-raised:#181e29;--gp-border:#303a4b;--gp-ink:#f2f5fa;--gp-muted:#aab5c6;--gp-blue:#8baaff;--gp-fill:#2458dc;--gp-gold:#d6b77c;--gp-shadow:0 10px 24px #0002;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:dark}
[data-theme=light] .gv3-workspace,.gv3-workspace[data-theme=light]{--gp-bg:#f3f5f9;--gp-card:#fff;--gp-raised:#edf1f7;--gp-border:#d2dae6;--gp-ink:#172033;--gp-muted:#4c5b70;--gp-blue:#194ab9;--gp-fill:#2458dc;--gp-gold:#846021;--gp-shadow:0 6px 20px #142c4c0b;color-scheme:light}
.gv3-workspace,.gv3-workspace .gv2-workspace{background:var(--gp-bg);color:var(--gp-ink)}
.gv3-workspace .gv2-wrap{max-width:1440px;min-width:0}
.gv3-workspace .gv2-heading{margin-bottom:24px;gap:16px}
.gv3-workspace .gv2-heading h1{font-family:Georgia,"Times New Roman",serif;letter-spacing:-.035em;line-height:1.15;font-size:clamp(1.85rem,3.2vw,2.8rem);color:var(--gp-ink)}
.gv3-workspace :is(.gv2-page-label,.gv3-kicker){font-size:.72rem;font-weight:700;letter-spacing:.09em;color:var(--gp-blue)}
.gv3-workspace :is(.gv2-panel,.gv2-metric,.gv3-cycle,.gv3-trading-desk,.gv3-withdrawal-row,.gv3-position-card,.gv1-asset-card,.gv1-panel){background:var(--gp-card);border:1px solid var(--gp-border);border-radius:18px;box-shadow:var(--gp-shadow);min-width:0}
.gv3-workspace .gv2-panel{padding:clamp(16px,2vw,26px);margin-bottom:16px}
.gv3-workspace :is(.gv2-panel h2,.gv2-panel h3,.gdp-title h2,.gv1-panel h2){color:var(--gp-ink);letter-spacing:-.025em;line-height:1.3}
.gv3-workspace .gv2-panel h3{font-size:clamp(1rem,1.5vw,1.22rem)}
.gv3-workspace :is(.gv2-metric,.gv1-asset-card){padding:clamp(14px,2vw,22px)}
.gv3-workspace :is(.gv2-metric small,.gdp-overview small,.gdp-profile small,.gv1-asset-card small){color:var(--gp-muted)}
.gv3-workspace :is(.gv2-metric strong,.gdp-large,.gdp-amount,.gv3-history-amount,.gv3-asset-amount,.gdp-clock,.gv1-asset-card strong){font-variant-numeric:tabular-nums;letter-spacing:-.025em;overflow-wrap:anywhere}
.gv3-workspace :is(.gv2-summary,.gv1-asset-grid,.gv3-stage-grid){gap:12px}
.gv3-workspace :is(.gv2-panel-head,.gdp-title,.gv3-account-shortcuts,.gv3-admin-sections){gap:12px;flex-wrap:wrap}
.gv3-workspace :is(.gv3-account-shortcuts,.gv3-admin-sections) button{border-radius:11px;min-height:44px}
.gv3-workspace .gv2-primary:not(:disabled){background:var(--gp-fill);color:#fff;border-radius:11px;min-height:44px;font-weight:650;box-shadow:none}
.gv3-workspace button:disabled{cursor:not-allowed;opacity:.65;box-shadow:none}
.gv3-workspace :is(button,a,input,select,textarea):focus-visible{outline:2px solid var(--gp-blue);outline-offset:3px}
.gv3-workspace :is(.gv3-input-row,.gv3-history-filters,.gdp-filters,.gv1-field) :is(input,select,textarea){min-width:0;max-width:100%;min-height:44px;border:1px solid var(--gp-border);border-radius:11px;background:var(--gp-raised);color:var(--gp-ink);font-size:16px}
.gv3-workspace :is(.gv3-history-event,.gdp-ledger-entry,.gv2-detail){border-color:var(--gp-border)}
.gv3-workspace :is(.gv3-network-group,.gv3-network-hero,.gdp-profile){border-radius:18px}
.gv3-workspace :is(.gv3-cycle-clock,.gdp-next-cycle,.gdp-clocks){font-variant-numeric:tabular-nums}
.gv3-workspace .gdp-clock{background:var(--gp-raised);border-color:var(--gp-border);border-radius:14px}
.gv3-workspace .gv2-mobile-bottom{border-top:1px solid var(--gp-border);background:var(--gp-card);color:var(--gp-muted);box-shadow:0 -5px 24px #0002}
.gv3-workspace .gv2-mobile-bottom :is(button,a){min-height:44px;border-radius:12px}
.gv3-workspace .gp-action-note{display:block;margin:10px 0;padding:10px 12px;border-left:3px solid var(--gp-gold);background:var(--gp-raised);color:var(--gp-ink);border-radius:6px 10px 10px 6px;font-size:.82rem;line-height:1.5}
.gv3-workspace .gp-tool{border:1px solid var(--gp-border);border-radius:10px;padding:9px 13px;min-height:44px;background:var(--gp-raised);color:var(--gp-ink);font:inherit;cursor:pointer}
.gv3-workspace .gp-extension{background:var(--gp-card);border:1px solid var(--gp-border);padding:16px;border-radius:14px;margin:16px 0;min-width:0;color:var(--gp-ink)}
.gv3-workspace .gp-extension h3{margin:0 0 8px;font-size:1.1rem}
.gv3-workspace .gp-extension p{color:var(--gp-muted);font-size:.86rem;line-height:1.6;margin:8px 0}
.gv3-workspace .gp-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.gv3-workspace .gp-tools [aria-pressed=true]{border-color:var(--gp-blue);color:var(--gp-blue)}
.gv3-workspace .gp-tree-scroll{overflow:auto;max-height:520px;overscroll-behavior:contain;padding:12px;background:var(--gp-bg);border-radius:12px}
.gv3-workspace .gp-tree{display:flex;flex-direction:column;align-items:center;min-width:max-content;transform-origin:top left}
.gv3-workspace .gp-tree-children{display:flex;gap:14px;align-items:flex-start;justify-content:center;position:relative;padding:16px 0 0;border-top:1px solid var(--gp-border)}
.gv3-workspace .gp-tree-children>.gp-tree-branch{position:relative}
.gv3-workspace .gp-tree-children>.gp-tree-branch:before{content:"";position:absolute;top:-16px;left:50%;height:16px;border-left:1px solid var(--gp-border)}
.gv3-workspace .gp-tree-branch{display:flex;flex-direction:column;align-items:center;gap:14px}
.gv3-workspace .gp-tree-node{background:var(--gp-raised);border:1px solid var(--gp-border);border-radius:10px;padding:10px;min-width:132px;max-width:190px;overflow-wrap:anywhere;display:flex;flex-direction:column;gap:6px;text-align:center;color:var(--gp-ink)}
.gv3-workspace .gp-tree-node small{color:var(--gp-muted);font-size:.72rem}
.gv3-workspace .gp-tree-node[data-kind=root]{border-color:var(--gp-blue)}
.gv3-workspace .gp-tree-node[data-kind=outside]{border-style:dashed}
.gv3-workspace .gp-member-card{border:1px solid var(--gp-border);border-radius:18px;background:var(--gp-raised);padding:20px;margin:14px 0;display:grid;gap:12px}
.gv3-workspace .gp-member-card[data-vip=true]{border-color:var(--gp-gold);background:linear-gradient(125deg,var(--gp-raised),var(--gp-card));box-shadow:inset 0 0 0 1px var(--gp-border)}
.gv3-workspace .gp-member-card[data-vip=true] .gp-member-title{color:var(--gp-gold)}
.gv3-workspace .gp-member-title{font:700 1.4rem Georgia,serif;letter-spacing:.04em}
.gv3-workspace .gp-member-card small{color:var(--gp-muted);font-size:.78rem}
.gv3-workspace .gp-chart-row{display:grid;grid-template-columns:104px minmax(0,1fr) minmax(65px,auto);align-items:center;gap:8px;margin:9px 0;font-size:.8rem}
.gv3-workspace .gp-chart-row progress{width:100%;accent-color:var(--gp-fill)}
.gv3-workspace .gp-chart-row b{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
@media(max-width:600px){.gv3-workspace .gv2-wrap{padding-left:14px;padding-right:14px}.gv3-workspace .gv2-heading{margin-bottom:16px}.gv3-workspace :is(.gv2-panel,.gv2-metric,.gv1-asset-card){border-radius:14px}.gv3-workspace :is(.gv2-summary,.gv1-asset-grid){gap:10px}.gv3-workspace .gv2-metric{padding:14px}.gv3-workspace .gv3-account-deposit{overflow-wrap:anywhere}.gv3-workspace .gv3-input-row input{width:100%;box-sizing:border-box}.gv3-workspace .gp-chart-row{grid-template-columns:80px minmax(0,1fr) minmax(52px,auto)}}
@media(prefers-reduced-motion:reduce){.gv3-workspace *{scroll-behavior:auto!important;animation-duration:.01ms!important;transition-duration:.01ms!important}}
@media print{body:has(.gv3-workspace[data-panel-tab=history]){background:white!important;color:black!important}.gv3-workspace[data-panel-tab=history]{--gp-bg:#fff;--gp-card:#fff;--gp-raised:#fff;--gp-border:#999;--gp-ink:#111;--gp-muted:#333;--gp-blue:#1743a3;--gp-shadow:none;color-scheme:light}.gv3-workspace[data-panel-tab=history] :is(.gv2-sidebar,.gv2-mobile-bottom,.gv2-classic-topbar,.gp-tools,.gp-print-report,.gv3-history-search-actions,.gv2-scrim){display:none!important}.gv3-workspace[data-panel-tab=history] .gv2-workspace{margin:0!important;width:100%!important}.gv3-workspace[data-panel-tab=history] .gv2-panel{box-shadow:none;break-inside:auto}.gv3-workspace[data-panel-tab=history] .gdp-ledger-entry{break-inside:avoid}.gv3-workspace[data-panel-tab=history] .gdp-ledger-detail{display:block!important}}'''
js=r'''/* No wallet calls, signing, deposits, profit credits, or ledger mutations. */
(()=>{
'use strict';
const q=(p,s)=>p.querySelector(s), qa=(p,s)=>Array.from(p.querySelectorAll(s));
const txt=(p,s)=>q(p,s)?.textContent?.trim()||'';
const element=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const addr=/^0x[0-9a-f]{40}$/i,short=s=>addr.test(s)?s.slice(0,6)+'…'+s.slice(-4):s;
const button=(label,fn)=>{const b=element('button','gp-tool',label);b.type='button';b.addEventListener('click',fn);return b};
let queued=false,lastCheck=0,pending=false,readOnly=null;
const signatures=new WeakMap();
function update(key,host,signature,make){
  const old=q(host,'.'+key);
  if(old&&signatures.get(old)===signature)return;
  const item=make();item.classList.add(key);signatures.set(item,signature);
  if(old)old.replaceWith(item);else host.append(item);
}
function health(){
 if(pending||Date.now()-lastCheck<60000)return;
 pending=true;lastCheck=Date.now();
 fetch('/api/health',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)})
 .then(r=>{if(!r.ok)throw Error();return r.json()})
 .then(d=>{readOnly=d.chainId===97&&d.configured===true&&d.financialWrites===false?true:null})
 .catch(()=>{readOnly=null}).finally(()=>{pending=false;schedule()});
}
function deposit(w){
 for(const panel of qa(w,'.gv3-account-deposit')){
  const b=qa(panel,'button').find(x=>/review\s*&\s*sign test deposit/i.test(x.textContent||''));
  const note=q(panel,'.gp-action-note');
  if(b?.disabled&&readOnly===true){if(!note){const p=element('p','gp-action-note','Public V10 is read-only. Deposits are disabled in this release; wallet balance alone cannot enable them.');p.setAttribute('role','status');b.insertAdjacentElement('afterend',p)}}
  else note?.remove();
 }
}
function genealogy(w){
 const host=q(w,'.gv3-team-directory');if(!host)return;
 const records=[];
 for(const li of qa(host,'ul > li')){
  const wallet=txt(li,'a[href*="/address/"]');
  const label=txt(li,'div > strong'),level=Number(label.match(/^Level (\d+)/)?.[1]);
  const parentText=qa(li,'small').map(x=>x.textContent.trim()).find(x=>x.startsWith('Referred by '))||'';
  const parent=parentText.slice('Referred by '.length);
  if(!addr.test(wallet)||!Number.isSafeInteger(level)||level<1||!(parent==='you'||addr.test(parent)))continue;
  if((level===1)!==(parent==='you'))continue;
  records.push({wallet:wallet.toLowerCase(),level,parent:parent.toLowerCase(),status:txt(li,'div > span'),capital:txt(li,'b')});
 }
 const status=txt(host,'p[role=status]');
 update('gp-genealogy',host,JSON.stringify([records,status]),()=>{
  const wrap=element('section','gp-extension');wrap.append(element('h3','','Team genealogy'));
  wrap.append(element('p','','Verified relationships on the currently displayed team page. Filters and pagination limit coverage; missing ancestors are labeled, not guessed.'));
  if(!records.length){wrap.append(element('p','','No team relationships loaded on this page.'));return wrap}
  const children=new Map(), byWallet=new Map(records.map(r=>[r.wallet,r]));
  const add=(parent,r)=>{if(!children.has(parent))children.set(parent,[]);children.get(parent).push(r)};
  records.forEach(r=>add(r.parent,r));
  const tools=element('div','gp-tools'),scroll=element('div','gp-tree-scroll'),canvas=element('div','gp-tree');
  let zoom=100;const label=element('span','','100%');
  const set=v=>{zoom=Math.min(150,Math.max(60,v));canvas.style.zoom=String(zoom/100);label.textContent=zoom+'%';};
  tools.append(button('−',()=>set(zoom-10)),label,button('+',()=>set(zoom+10)),button('Reset',()=>set(100)));
  const seen=new Set();
  function draw(key,record,kind,path){
   const branch=element('div','gp-tree-branch'),node=element('div','gp-tree-node');
   node.dataset.kind=kind;
   node.append(element('strong','',kind==='root'?'Connected wallet':short(key)));
   node.title=kind==='root'?'Connected wallet':key;
   node.append(element('small','',kind==='outside'?'Parent not in this page':kind==='root'?'Team root':'Level '+record.level+' · '+record.status));
   if(record?.capital)node.append(element('small','',record.capital));
   branch.append(node);if(path.has(key))return branch;
   seen.add(key);
   const next=new Set(path);next.add(key);
   const list=element('div','gp-tree-children');
   for(const r of children.get(key)||[]){
    if(next.has(r.wallet)||seen.has(r.wallet))continue;
    if(record&&r.level!==record.level+1)continue;
    list.append(draw(r.wallet,r,'member',next));
   }
   if(list.childElementCount)branch.append(list);
   return branch;
  }
  canvas.append(draw('you',null,'root',new Set()));
  for(const [parent] of children)if(parent!=='you'&&!byWallet.has(parent))canvas.append(draw(parent,null,'outside',new Set()));
  for(const r of records)if(!seen.has(r.wallet)){
   const separate=element('div','gp-tree-branch');
   separate.append(element('small','','Relationship cannot be connected within this page'),draw(r.wallet,r,'member',new Set()));canvas.append(separate);
  }
  scroll.append(canvas);wrap.append(tools,scroll);return wrap;
 });
}
function memberCard(w){
 const host=q(w,'.gdp-profile');if(!host)return;
 const fields=new Map(qa(host,'dl > div').map(x=>[txt(x,'dt'),txt(x,'dd')]));
 const profile=txt(host,'.gdp-title p'),wallet=txt(host,'.gdp-identity code'),status=fields.get('Account status')||'Unverified',kyc=fields.get('VIP verification')||'Unverified';
 if(!addr.test(wallet))return;
 const vip=/^VIP plan\b/.test(profile)&&kyc==='Manager verified'&&status==='Registered';
 const signature=JSON.stringify([wallet,profile,status,kyc]);
 update('gp-digital-member',host,signature,()=>{
  const c=element('section','gp-member-card');c.dataset.vip=String(vip);
  c.append(element('small','','GLOBAL · DIGITAL TESTNET MEMBERSHIP'),element('strong','gp-member-title',vip?'VIP MEMBER':'MEMBER PROFILE'),
   element('span','',short(wallet)),element('small','',profile||'Plan unavailable'),element('small','','Account: '+status+' · VIP: '+kyc),
   element('small','','Derived from the displayed account snapshot. Not a payment card or proof of funds.'));
  return c;
 });
}
const allowedEarnings=new Set(['Daily claim recorded','Referral commission recorded','Network claim recorded']);
function historyChart(w){
 const host=q(w,'.gv3-history');if(!host)return;
 const header=q(host,'.gv2-panel-head');
 if(header&&!q(header,'.gp-print-report')){
  const b=button('Print / Save PDF',()=>window.print());b.classList.add('gp-print-report');b.title='Print the currently displayed testnet records only';header.append(b);
 }
 const rows=qa(host,'.gdp-ledger-entry').map(row=>({title:txt(row,'.gv3-history-event strong'),time:txt(row,'.gv3-history-event small'),value:txt(row,'.gv3-history-amount b')}));
 const status=txt(host,'.gv3-history-count')||txt(host,'.gv3-history-range')||'';
 update('gp-history-chart',host,JSON.stringify([rows,status]),()=>{
  const sec=element('section','gp-extension');sec.append(element('h3','','Recorded test earnings · visible records'));
  sec.append(element('p','','7 / 30 / 90-day filter of the current history page only. Not a full-period statement, forecast, or commercial revenue.'));
  const toolbar=element('div','gp-tools'),chart=element('div',''),note=element('p','','');
  const buttons=[];
  const data=rows.flatMap(r=>{
   if(!allowedEarnings.has(r.title))return [];
   const m=r.value.match(/^([\d,]+(?:\.\d+)?)\s+USDT$/);
   const date=r.time.match(/^(\d{4}-\d{2}-\d{2})/);
   if(!m||!date)return [];
   const n=Number(m[1].replace(/,/g,'')),t=Date.parse(date[1]+'T00:00:00Z');
   if(!Number.isFinite(n)||n<0||!Number.isFinite(t))return [];
   return [{date:date[1],t,n}];
  });
  const render=days=>{
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.days===String(days))));
   chart.replaceChildren();const sums=new Map(),start=Date.now()-days*86400000;
   data.filter(r=>r.t>=start-86400000&&r.t<=Date.now()).forEach(r=>sums.set(r.date,(sums.get(r.date)||0)+r.n));
   const entries=[...sums].sort((a,b)=>a[0].localeCompare(b[0]));
   if(!entries.length){note.textContent='No matching dated earnings in the displayed records. Missing history is not treated as zero.';return}
   const max=Math.max(...entries.map(x=>x[1]),1);
   entries.forEach(([date,value])=>{
    const row=element('div','gp-chart-row'),bar=element('progress','');bar.max=max;bar.value=value;bar.setAttribute('aria-label',date+' recorded test earnings');
    row.append(element('span','',date),bar,element('b','',value.toLocaleString('en-US',{maximumFractionDigits:6})));chart.append(row);
   });
   note.textContent='Test USDT · rounded display · '+entries.length+' observed day(s).';
  };
  [7,30,90].forEach(days=>{const b=button(days+'D',()=>render(days));b.dataset.days=String(days);buttons.push(b);toolbar.append(b)});
  sec.append(toolbar,chart,note);render(7);return sec;
 });
}
function apply(){
 const w=document.querySelector('.gv3-workspace');if(!w)return;
 health();deposit(w);genealogy(w);memberCard(w);historyChart(w);
}
function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;apply()})}
new MutationObserver(schedule).observe(document.getElementById('root')||document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','data-panel-tab']});
addEventListener('hashchange',schedule);addEventListener('focus',schedule);schedule();
})();'''
marker='<!-- GLOBAL_PREMIUM_DASHBOARD_V2 -->'
addition=marker+'\n<link rel="stylesheet" href="/'+css_name+'">\n'
script='<script defer src="/'+js_name+'"></script>\n'
if marker in original:
    assert addition in original and script in original
    assert (root/css_name).read_text()==css and (root/js_name).read_text()==js
    print('GLOBAL_PREMIUM_UI_ALREADY_INSTALLED')
    raise SystemExit(0)
assert css_name not in original and js_name not in original
for name in (css_name,js_name):
    assert not (root/name).exists() and not (root/name).is_symlink()
base=original.replace('<!-- GLOBAL_PREMIUM_DASHBOARD_V1 -->\n<link rel="stylesheet" href="/global-premium-dashboard-v1.css">\n','').replace('<script defer src="/global-premium-dashboard-v1.js"></script>\n','')
assert 'GLOBAL_PREMIUM_DASHBOARD_V1' not in base and 'global-premium-dashboard-v1.' not in base
backups.mkdir(mode=0o700,parents=True,exist_ok=True)
assert not backups.is_symlink()
backup=backups/f'index-before-premium-v2-{time.time_ns()}.html'
shutil.copy2(index,backup)
def atomic(path,content):
    fd,temp=tempfile.mkstemp(dir=path.parent,prefix='.global-ui-')
    try:
        with os.fdopen(fd,'w') as f:f.write(content);f.flush();os.fsync(f.fileno())
        os.chmod(temp,0o644);os.replace(temp,path)
    finally:
        if os.path.exists(temp):os.unlink(temp)
try:
    atomic(root/css_name,css);atomic(root/js_name,js)
    node='/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node'
    if not Path(node).is_file():node=shutil.which('node')
    if not node:raise RuntimeError('Node.js required for syntax check')
    subprocess.run([node,'--check',str(root/js_name)],check=True)
    result=base.replace('</head>',addition+'</head>',1).replace('</body>',script+'</body>',1)
    atomic(index,result)
    if live:
        for name,expected in [('',result),(css_name,css),(js_name,js)]:
            response=subprocess.check_output(['curl','-fsS','--max-time','20','https://globaldroptrade.online/'+name]).decode()
            if response!=expected:raise RuntimeError('Public response differs: '+name)
except BaseException:
    atomic(index,original)
    (root/css_name).unlink(missing_ok=True);(root/js_name).unlink(missing_ok=True)
    raise
print('GLOBAL_PREMIUM_UI_V2_FILES_READY')
print('BACKUP='+str(backup))
PY
echo 'GLOBAL_PREMIUM_UI_INSTALLED'
