#!/usr/bin/env bash
# V10 online-only tools. No writes to contract, wallet, API or account data.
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
qr=$(mktemp)
trap 'rm -f -- "$qr"' EXIT
curl -fsSL --max-time 25 'https://raw.githubusercontent.com/Rezamoradifar/Gloucestershire/08662e17eace412301e123c22b8806b9212a4922/scripts/premium-v3/qrcode-generator-2.0.4.js' -o "$qr"
printf '%s  %s\n' d93e1ff1d978c259a16516d36651bfec44f416efd7149108901946043eea0c5f "$qr" | sha256sum -c -
python3 - "$webroot" "$backupdir" "${1:-live}" "$qr" <<'PY'
import os,sys,time,tempfile,shutil,struct,zlib,subprocess
from pathlib import Path
root=Path(sys.argv[1]);backups=Path(sys.argv[2]);live=sys.argv[3]=='live';qr=Path(sys.argv[4]).read_bytes()
index=root/'index.html'
assert root.resolve()==root and root.is_dir() and not root.is_symlink()
assert index.is_file() and not index.is_symlink() and index.stat().st_uid==os.geteuid()
original=index.read_text()
assert 'global-source-revision" content="53d78b2c3182ea1264a29f09dc5c4a4eea713db1"' in original
assert 'GLOBAL_PREMIUM_DASHBOARD_V2' in original and 'global-market-research-v1.js' in original
assert 'Testnet only' in original or 'TESTNET ONLY' in original
assert original.count('</head>')==1 and original.count('</body>')==1
def icon(size):
    def chunk(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
    rows=[]
    for y in range(size):
        row=bytearray([0])
        for x in range(size):
            a=x/size-.5;b=y/size-.5;d=a*a+b*b
            color=(12,16,24)
            if .32**2<d<.35**2:color=(77,123,246)
            if .16**2<d<.24**2 and not(a>0 and b<-.06):color=(231,236,248)
            if .0<a<.24 and -.015<b<.06:color=(231,236,248)
            row.extend(color)
        rows.append(row)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b'')
files={
 'global-control-v3.css':r'''
.gv3-workspace .gpx-panel{margin:16px 0;padding:16px;border:1px solid var(--gp-border);border-radius:16px;background:var(--gp-card);color:var(--gp-ink);min-width:0}
.gv3-workspace .gpx-panel h3{margin:0 0 8px;font-size:1.13rem;line-height:1.4}
.gv3-workspace .gpx-panel p,.gv3-workspace .gpx-panel small{color:var(--gp-muted);font-size:.84rem;line-height:1.55;overflow-wrap:anywhere}
.gv3-workspace .gpx-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0}
.gv3-workspace .gpx-button,.gv3-workspace .gpx-input{font:inherit;min-height:44px;padding:8px 12px;border:1px solid var(--gp-border);border-radius:10px;color:var(--gp-ink);background:var(--gp-raised);max-width:100%;box-sizing:border-box}
.gv3-workspace .gpx-button{cursor:pointer}
.gv3-workspace .gpx-button:hover{border-color:var(--gp-blue)}
.gv3-workspace .gpx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px}
.gv3-workspace .gpx-stat{background:var(--gp-raised);border:1px solid var(--gp-border);border-radius:12px;padding:12px;min-width:0;display:grid;gap:7px;overflow-wrap:anywhere}
.gv3-workspace .gpx-stat strong{font-size:.95rem;font-variant-numeric:tabular-nums}
.gv3-workspace .gpx-stat[data-kind=ok] strong{color:var(--gp-blue)}
.gv3-workspace .gpx-stat[data-kind=attention] strong{color:var(--gp-gold)}
.gv3-workspace .gpx-dialog{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(1100px,96vw);height:min(820px,94dvh);max-width:100%;max-height:100%;border:1px solid var(--gp-border);border-radius:16px;background:var(--gp-card);color:var(--gp-ink);padding:16px;overflow:auto;z-index:10000}
.gv3-workspace .gpx-dialog::backdrop{background:#000b}
.gv3-workspace .gpx-dialog .gp-tree-scroll{max-height:calc(94dvh - 220px);min-height:180px}
.gv3-workspace .gpx-dialog .gp-tree-node{font-size:.9rem}
.gv3-workspace .gpx-qr{background:#fff;max-width:180px;width:100%;height:auto;image-rendering:pixelated;padding:4px;border-radius:6px;display:block;margin:10px auto}
.gv3-workspace .gpx-dialog h2{margin:0;color:var(--gp-ink)}
.gv3-workspace .gpx-lang{margin-left:auto}
@media(max-width:600px){.gv3-workspace .gpx-panel{padding:12px}.gv3-workspace .gpx-dialog{width:100vw;height:100dvh;border-radius:0;padding:12px}.gv3-workspace .gpx-input{width:100%}}
@media print{.gv3-workspace .gpx-panel,.gv3-workspace .gpx-dialog,.gv3-workspace .gpx-button{display:none!important}}
'''.encode(),
 'global-control-v3.js':r'''
(()=>{'use strict';
const q=(p,s)=>p.querySelector(s),qa=(p,s)=>Array.from(p.querySelectorAll(s)),txt=(p,s)=>q(p,s)?.textContent?.trim()||'';
const el=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
const addr=/^0x[0-9a-f]{40}$/i,hash=/^0x[0-9a-f]{64}$/i;
const explorer='https://testnet.bscscan.com';
const short=s=>s.slice(0,8)+'…'+s.slice(-6);
const words={
en:['System & security','Network status','Wallet transactions','Keeper','Commerce feed','Refresh','Not verified','Available','Disabled','Not configured','Online only','Install app','Wallet explorer QR','Network explorer','Search wallet','Close','Export visible CSV','Transaction lookup','Open explorer','Language for new tools','Notifications','Testnet only. No real money.','UTC month reports use existing History filters; only visible records are exported.','Use your browser’s Install app / Add to Home Screen menu if no prompt appears.','Verified relationships on this page only. Missing ancestors are not inferred.','Do not share seed phrases or approve unexpected signatures.','Control center','Public status snapshot','No loaded records','No matching wallet','Enter a valid testnet transaction hash.','No private information is sent to a QR service.'],
fa:['وضعیت سیستم و امنیت','وضعیت شبکه','تراکنش کیف پول','موتور Keeper','منبع فروش','به‌روزرسانی','تأیید نشده','در دسترس','غیرفعال','تنظیم نشده','فقط آنلاین','نصب اپلیکیشن','QR مرورگر کیف پول','نمایشگر شبکه','جستجوی کیف پول','بستن','خروجی CSV موارد نمایش‌داده‌شده','استعلام تراکنش','باز کردن مرورگر بلاکچین','زبان ابزارهای جدید','اعلان‌ها','فقط شبکه آزمایشی؛ بدون پول واقعی.','برای گزارش ماهانه از فیلترهای تاریخچه استفاده کنید؛ فقط موارد نمایش‌داده‌شده صادر می‌شوند.','اگر پیام نصب ظاهر نشد، از گزینه افزودن به صفحه اصلی مرورگر استفاده کنید.','فقط روابط تأییدشده همین صفحه؛ والدهای بارگذاری‌نشده حدس زده نمی‌شوند.','عبارت بازیابی را به اشتراک نگذارید و امضای ناشناس را تأیید نکنید.','مرکز مدیریت','تصویر وضعیت عمومی','رکوردی بارگذاری نشده','کیف پولی پیدا نشد','هش معتبر تراکنش آزمایشی را وارد کنید.','هیچ اطلاعات خصوصی به سرویس QR ارسال نمی‌شود.'],
ar:['حالة النظام والأمان','حالة الشبكة','معاملات المحفظة','المحرك الآلي','مصدر المبيعات','تحديث','غير مؤكد','متاح','معطل','غير مهيأ','متصل فقط','تثبيت التطبيق','رمز المحفظة','مستكشف الشبكة','بحث عن محفظة','إغلاق','تصدير CSV المعروض','بحث عن معاملة','فتح المستكشف','لغة الأدوات الجديدة','الإشعارات','شبكة اختبار فقط، دون أموال حقيقية.','استخدم مرشحات السجل للتقرير الشهري. يتم تصدير السجلات المعروضة فقط.','استخدم إضافة إلى الشاشة الرئيسية من قائمة المتصفح.','العلاقات المؤكدة في الصفحة الحالية فقط.','لا تشارك عبارة الاسترداد أو توقع طلبات غير متوقعة.','مركز التحكم','حالة عامة','لا سجلات محملة','لا توجد محفظة مطابقة','أدخل معرف معاملة اختبار صالحاً.','لا ترسل بيانات خاصة إلى خدمة QR.'],
tr:['Sistem ve güvenlik','Ağ durumu','Cüzdan işlemleri','Otomasyon','Satış kaynağı','Yenile','Doğrulanmadı','Erişilebilir','Devre dışı','Yapılandırılmadı','Yalnızca çevrimiçi','Uygulamayı yükle','Cüzdan QR kodu','Ağ gezgini','Cüzdan ara','Kapat','Görünen CSV’yi indir','İşlem sorgula','Gezgini aç','Yeni araçların dili','Bildirimler','Yalnızca test ağı. Gerçek para yok.','Aylık rapor için geçmiş filtrelerini kullanın; yalnızca görünen kayıtlar dışa aktarılır.','Tarayıcı menüsünden Ana ekrana ekle seçeneğini kullanın.','Yalnızca bu sayfada doğrulanan ilişkiler.','Kurtarma kelimelerini paylaşmayın, beklenmeyen imzaları onaylamayın.','Yönetim merkezi','Genel durum','Yüklenmiş kayıt yok','Eşleşen cüzdan yok','Geçerli bir test işlemi karması girin.','QR hizmetine özel bilgi gönderilmez.'],
de:['System und Sicherheit','Netzwerkstatus','Wallet-Transaktionen','Automatisierung','Verkaufsquelle','Aktualisieren','Nicht verifiziert','Erreichbar','Deaktiviert','Nicht konfiguriert','Nur online','App installieren','Wallet-QR-Code','Netzwerkansicht','Wallet suchen','Schließen','Sichtbare CSV exportieren','Transaktion suchen','Explorer öffnen','Sprache der neuen Werkzeuge','Hinweise','Nur Testnetz. Kein Echtgeld.','Monatsberichte über die Verlaufsfilter; nur sichtbare Einträge werden exportiert.','Im Browsermenü Zum Startbildschirm hinzufügen wählen.','Nur verifizierte Beziehungen auf dieser Seite.','Keine Wiederherstellungsphrase teilen oder unerwartet signieren.','Kontrollzentrum','Öffentlicher Status','Keine geladenen Einträge','Keine passende Wallet','Gültigen Testnetz-Transaktionshash eingeben.','Keine privaten Daten an einen QR-Dienst gesendet.']};
let lang='en';try{const saved=localStorage.getItem('gpx-lang');if(Object.hasOwn(words,saved))lang=saved}catch{}
const t=i=>words[lang][i];
let deferredInstall=null,health=null,automation=null,commerce=null,lastCheck=0,checkedAt='',pending=false,queued=false;
const sigs=new WeakMap();
function btn(label,fn){const b=el('button','gpx-button',label);b.type='button';b.addEventListener('click',fn);return b}
function localize(n){n.lang=lang;n.dir=['fa','ar'].includes(lang)?'rtl':'ltr';return n}
function panel(title){const x=localize(el('section','gpx-panel'));x.append(el('h3','',title),el('small','',t(21)));return x}
function mount(host,key,sig,build){const old=q(host,'.'+key);if(old&&sigs.get(old)===sig)return;const x=build();x.classList.add(key);sigs.set(x,sig);if(old)old.replaceWith(x);else host.append(x)}
function stat(label,value,kind){const n=el('div','gpx-stat');if(kind)n.dataset.kind=kind;n.append(el('small','',label),el('strong','',value));return n}
async function endpoint(path){try{const r=await fetch(path,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)return {http:r.status};return {http:r.status,data:await r.json()}}catch{return {http:null}}}
async function refresh(force=false){if(pending||(!force&&Date.now()-lastCheck<60000))return;pending=true;lastCheck=Date.now();[health,automation,commerce]=await Promise.all([endpoint('/api/health'),endpoint('/api/automation/status'),endpoint('/api/commerce/status')]);pending=false;checkedAt=new Date().toISOString();schedule()}
const valid=()=>health?.data?.status==='ok'&&health.data.chainId===97&&health.data.activeContractVersion===10&&health.data.configured===true;
function statusBox(admin,w){
 const x=panel(admin?t(26):t(0)),grid=el('div','gpx-grid'),h=health?.data;
 grid.append(stat(t(1),valid()?'BNB Testnet · V10':t(6),valid()?'ok':'attention'));
 grid.append(stat(t(2),valid()&&h.financialWrites===false?t(8):t(6),'attention'));
 grid.append(stat(t(3),!valid()?t(6):h.keeperActive===false?t(8):h.keeperActive===true&&automation?.data?.schedulerActive===true?t(7):t(6),'attention'));
 grid.append(stat(t(4),commerce?.data?.status==='not_configured'?t(9):commerce?.data?.status==='configured'?t(7):t(6),'attention'));
 if(admin){
  const wanted=new Set(['Total recorded V3 principal claims','Accrued test-profit liabilities','V3 test-token cash','Cash reserved for approved requests','Unfunded total liability']);
  for(const d of qa(w,'.gv2-detail')){
   const label=txt(d,'span'),value=txt(d,'b');
   if(wanted.has(label)&&value){grid.append(stat(label,value,label.includes('Unfunded')?'attention':undefined));wanted.delete(label)}
  }
 }
 x.append(grid,el('p','',t(27)+': '+(checkedAt||'—')+' · Health HTTP '+(health?.http??'—')+' · Automation HTTP '+(automation?.http??'—')+' · Commerce HTTP '+(commerce?.http??'—')));
 if(h?.verifiedAt&&typeof h.verifiedAt==='string')x.append(el('p','','Server snapshot: '+h.verifiedAt+' (not a fresh blockchain verification)'));
 const row=el('div','gpx-row');row.append(btn(t(5),()=>void refresh(true)));x.append(row);
 if(!admin){
  x.append(el('h3','',t(20)),el('p','',valid()&&h.financialWrites===false?t(2)+': '+t(8):t(2)+': '+t(6)),el('p','',t(25)));
  const form=el('form','gpx-row'),input=el('input','gpx-input');input.placeholder='0x…';input.setAttribute('aria-label',t(17));input.autocomplete='off';input.spellcheck=false;input.maxLength=66;
  const submit=el('button','gpx-button',t(18));submit.type='submit';const message=el('p','');message.setAttribute('role','status');
  form.append(input,submit);form.addEventListener('submit',ev=>{ev.preventDefault();const value=input.value.trim();if(!hash.test(value)){message.textContent=t(30);return}message.textContent='';window.open(explorer+'/tx/'+value,'_blank','noopener,noreferrer')});
  x.append(el('h3','',t(17)),form,message);
 }
 return x;
}
function profile(w){
 const host=q(w,'.gdp-profile')||q(w,'.gv2-wrap');if(!host)return;
 const wallet=txt(w,'.gdp-profile .gdp-identity code');
 qa(w,'.gpx-profile-tools').filter(n=>!host.contains(n)).forEach(n=>n.remove());
 const base=JSON.stringify([lang,wallet,!!deferredInstall]);
 mount(host,'gpx-profile-tools',base,()=>{
  const x=panel(t(11));const row=el('div','gpx-row');
  const select=el('select','gpx-input');select.setAttribute('aria-label',t(19));
  Object.entries({en:'English',fa:'فارسی',ar:'العربية',tr:'Türkçe',de:'Deutsch'}).forEach(([value,label])=>{const option=el('option','',label);option.value=value;select.append(option)});select.value=lang;select.addEventListener('change',()=>{lang=select.value;try{localStorage.setItem('gpx-lang',lang)}catch{}schedule()});
  row.append(btn(t(11),async()=>{if(deferredInstall){const event=deferredInstall;deferredInstall=null;try{await event.prompt();await event.userChoice}catch{}schedule()}else message.textContent=t(23)}),select);
  const message=el('p','',t(10)+' · '+t(23));x.append(row,message,el('p','',t(19)));
  if(addr.test(wallet)&&typeof window.qrcode==='function'){
   try{
    const code=window.qrcode(0,'M');const url=explorer+'/address/'+wallet;code.addData(url);code.make();
    const n=code.getModuleCount(),canvas=el('canvas','gpx-qr'),size=5;canvas.width=canvas.height=(n+8)*size;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',t(12));
    const c=canvas.getContext('2d');if(!c)throw Error('canvas');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.fillStyle='#111';for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(code.isDark(r,k))c.fillRect((k+4)*size,(r+4)*size,size,size);
    const a=el('a','gpx-button',t(12)+' · '+short(wallet));a.href=url;a.target='_blank';a.rel='noopener noreferrer';
    x.append(canvas,a,el('p','',t(31)+' · Testnet explorer, not proof of funds or identity.'));
   }catch{}
  }
  return x;
 });
}
function genealogy(w){
 const host=q(w,'.gv3-team-directory');if(!host)return;
 const row=q(host,'.gv2-panel-head');if(!row)return;
 mount(row,'gpx-network-open',lang,()=>btn(t(13),()=>{
  const records=qa(host,'ul > li').flatMap(li=>{
   const wallet=txt(li,'a[href*="/address/"]'),level=Number(txt(li,'div > strong').match(/^Level (\d+)/)?.[1]);
   const line=qa(li,'small').map(x=>x.textContent.trim()).find(s=>s.startsWith('Referred by '))||'';
   const parent=line.slice(12);
   if(!addr.test(wallet)||!Number.isSafeInteger(level)||level<1||!(parent==='you'||addr.test(parent))||(level===1)!==(parent==='you'))return [];
   return [{wallet:wallet.toLowerCase(),level,parent:parent.toLowerCase(),status:txt(li,'div > span'),capital:txt(li,'b')}]
  });
  const d=localize(el('dialog','gpx-dialog'));d.setAttribute('aria-label',t(13));
  const top=el('div','gpx-row'),heading=el('h2','',t(13)),close=btn(t(15),()=>{if(typeof d.close==='function')d.close();else d.remove()});top.append(heading,close);
  const tools=el('div','gpx-row'),search=el('input','gpx-input');search.placeholder=t(14);search.setAttribute('aria-label',t(14));search.type='search';
  const scroll=el('div','gp-tree-scroll'),canvas=el('div','gp-tree'),caption=el('p','',t(24)),out=el('p','');out.setAttribute('role','status');
  let scale=100;const label=el('span','','100%'),zoom=step=>{scale=Math.min(170,Math.max(60,scale+step));canvas.style.zoom=String(scale/100);label.textContent=scale+'%'};
  tools.append(search,btn('−',()=>zoom(-10)),label,btn('+',()=>zoom(10)));scroll.append(canvas);
  function render(){
   const needle=search.value.trim().toLowerCase(),all=new Map(records.map(r=>[r.wallet,r])),shown=new Set();
   for(const r of records){if(needle&&!r.wallet.includes(needle))continue;let p=r;while(p&&!shown.has(p.wallet)){shown.add(p.wallet);p=all.get(p.parent)}}
   const chosen=records.filter(r=>shown.has(r.wallet)),parents=new Map(),seen=new Set();for(const r of chosen){if(!parents.has(r.parent))parents.set(r.parent,[]);parents.get(r.parent).push(r)}
   canvas.replaceChildren();out.textContent=records.length?chosen.length+' / '+records.length: t(28);
   if(!chosen.length){if(records.length)out.textContent=t(29);return}
   function draw(key,record,kind,path){
    const branch=el('div','gp-tree-branch'),node=el('div','gp-tree-node');node.dataset.kind=kind;node.title=key;
    node.append(el('strong','',key==='you'?'Connected wallet':short(key)),el('small','',record?'Level '+record.level+' · '+record.status:kind==='outside'?'Parent not loaded':'Testnet root'));
    if(record){const a=el('a','',record.capital||'Explorer');a.href=explorer+'/address/'+key;a.target='_blank';a.rel='noopener noreferrer';node.append(a)}
    branch.append(node);if(path.has(key))return branch;seen.add(key);const next=new Set(path);next.add(key);
    const children=el('div','gp-tree-children');for(const r of parents.get(key)||[])if(!next.has(r.wallet)&&!seen.has(r.wallet)&&(!record||r.level===record.level+1))children.append(draw(r.wallet,r,'member',next));
    if(children.childElementCount)branch.append(children);return branch;
   }
   canvas.append(draw('you',null,'root',new Set()));
   for(const [parent] of parents)if(parent!=='you'&&!all.has(parent))canvas.append(draw(parent,null,'outside',new Set()));
   for(const r of chosen)if(!seen.has(r.wallet))canvas.append(draw(r.wallet,r,'outside',new Set()));
  }
  search.addEventListener('input',render);d.append(top,caption,tools,out,scroll);w.append(d);d.addEventListener('close',()=>d.remove(),{once:true});render();
  if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
 }));
}
function history(w){
 const host=q(w,'.gv3-history');if(!host)return;
 mount(host,'gpx-report',lang,()=>{
  const x=panel(t(16)),b=btn(t(16),()=>{
   const rows=qa(host,'.gdp-ledger-entry').map(r=>[txt(r,'.gv3-history-event strong'),txt(r,'.gv3-history-event small'),txt(r,'.gv3-history-amount b'),txt(r,'.gdp-ledger-detail code')]);
   if(!rows.length){message.textContent=t(28);return}
   const cell=v=>'"'+(/^[\s]*[=+\-@\t\r]/.test(String(v))?"'"+v:v).replace(/"/g,'""')+'"';
   const content=[['GLOBAL V10 BNB Testnet - no monetary value','Visible records only','Export time UTC',new Date().toISOString()],['Activity','Date or block','Recorded test amount','Transaction hash'],...rows].map(r=>r.map(cell).join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob(['\ufeff',content],{type:'text/csv;charset=utf-8'})),a=el('a','');a.href=url;a.download='global-v10-visible-history.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message.textContent=rows.length+' records';
  }),message=el('p','',t(22));message.setAttribute('role','status');x.append(message,b);return x;
 });
}
function apply(){
 const w=document.querySelector('.gv3-workspace');if(!w)return;const tab=w.dataset.panelTab;
 if(tab==='profile'||tab==='admin'||tab==='overview')void refresh();
 if(tab==='profile'){
  profile(w);const host=q(w,'.gv2-wrap');
  if(host){const draft=q(host,'.gpx-security form input')?.value||'';mount(host,'gpx-security',JSON.stringify([lang,checkedAt]),()=>{const x=statusBox(false,w);const input=q(x,'form input');if(input)input.value=draft;return x})}
 }
 if(tab==='admin'){
  const host=q(w,'.gv2-wrap');const authorized=qa(w,'.gv2-sidebar nav button').some(b=>b.getAttribute('aria-current')==='page'&&/admin/i.test(b.textContent||''));
  if(host&&authorized){
   const snapshot=qa(w,'.gv2-detail').map(d=>txt(d,'span')+'='+txt(d,'b')).join('|');
   mount(host,'gpx-admin-health',JSON.stringify([lang,checkedAt,snapshot]),()=>statusBox(true,w));
  }else q(w,'.gpx-admin-health')?.remove();
 }
 if(tab==='team')genealogy(w);
 if(tab==='history')history(w);
 // Clean direct children when React keeps the workspace across routes.
 if(tab!=='profile'){qa(w,'.gpx-security,.gpx-profile-tools').forEach(n=>n.remove())}
 if(tab!=='admin')qa(w,'.gpx-admin-health').forEach(n=>n.remove());
}
function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;apply()})}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;schedule()});
window.addEventListener('appinstalled',()=>{deferredInstall=null;schedule()});
window.addEventListener('hashchange',schedule);window.addEventListener('focus',schedule);
new MutationObserver(schedule).observe(document.getElementById('root')||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-panel-tab','aria-current']});
setInterval(()=>{if(!document.hidden){const w=document.querySelector('.gv3-workspace');if(w&&['profile','admin'].includes(w.dataset.panelTab))void refresh()}},60000);
schedule();
})();'''.encode(),
 'global-qrcode-generator-2.0.4.js':qr,
 'global-testnet.webmanifest':r'''{
  "id": "/global-testnet-dashboard",
  "name": "Global Drop Trade — Testnet",
  "short_name": "GLOBAL Testnet",
  "description": "Online testnet account viewer — no real funds",
  "start_url": "/#dashboard",
  "scope": "/",
  "display": "standalone",
  "background_color": "#0b0d12",
  "theme_color": "#0b0d12",
  "icons": [
    {
      "src": "/global-testnet-icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/global-testnet-icon-512.png",
      "sizes": "512x512",
      "type": "image/png"
    }
  ]
}
'''.encode(),
 'global-testnet-icon-192.png':icon(192),
 'global-testnet-icon-512.png':icon(512)
}
marker='<!-- GLOBAL_CONTROL_V3 -->'
head=marker+'\n<link rel="manifest" href="/global-testnet.webmanifest">\n<link rel="apple-touch-icon" href="/global-testnet-icon-192.png">\n<link rel="stylesheet" href="/global-control-v3.css">\n'
tail='<script defer src="/global-qrcode-generator-2.0.4.js"></script>\n<script defer src="/global-control-v3.js"></script>\n'
if marker in original:
    assert head in original and tail in original
    assert all((root/n).read_bytes()==v for n,v in files.items())
    print('GLOBAL_CONTROL_V3_ALREADY_INSTALLED');raise SystemExit(0)
assert 'rel="manifest"' not in original and all(n not in original for n in files)
for n in files:assert not (root/n).exists() and not (root/n).is_symlink()
backups.mkdir(mode=0o700,parents=True,exist_ok=True)
assert not backups.is_symlink()
backup=backups/f'index-before-control-v3-{time.time_ns()}.html'
shutil.copy2(index,backup)
def atomic(path,data):
    fd,temp=tempfile.mkstemp(dir=path.parent,prefix='.global-control-')
    try:
        with os.fdopen(fd,'wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
        os.chmod(temp,0o644);os.replace(temp,path)
    finally:
        if os.path.exists(temp):os.unlink(temp)
try:
    for n,v in files.items():atomic(root/n,v)
    node='/opt/globaldroptrade-node/node-v22.23.3-linux-x64/bin/node'
    if not Path(node).is_file():node=shutil.which('node')
    if not node:raise RuntimeError('Node.js required')
    for n in files:
        if n.endswith('.js'):subprocess.run([node,'--check',str(root/n)],check=True)
    subprocess.run([node,'-e','const q=require(process.argv[1]); const x=q(0,"M");x.addData("https://testnet.bscscan.com/address/0x0000000000000000000000000000000000000000");x.make(); if(x.getModuleCount()<21)process.exit(1)',str(root/'global-qrcode-generator-2.0.4.js')],check=True)
    result=original.replace('</head>',head+'</head>',1).replace('</body>',tail+'</body>',1).encode()
    atomic(index,result)
    if live:
        for n,v in [('',result),*files.items()]:
            got=subprocess.check_output(['curl','-fsS','--max-time','20','https://globaldroptrade.online/'+n])
            if got!=v:raise RuntimeError('Public response differs: '+n)
except BaseException:
    atomic(index,original.encode())
    for n in files:(root/n).unlink(missing_ok=True)
    raise
print('GLOBAL_CONTROL_V3_INSTALLED')
print('BACKUP='+str(backup))
PY
