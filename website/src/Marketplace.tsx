import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Search,Radio,ShoppingBag,RefreshCw} from 'lucide-react';
import {formatUtcTime,parseZonedTimestamp} from './utc-time';
type Product={id:string;provider:'amazon'|'ebay';title:string;url:string;image:string|null;price:{amount:string;currency:string}|null;condition:string};
type Source={provider:'amazon'|'ebay';status:'live'|'not_configured'|'unavailable'|'rate_limited';updatedAt:string|null;items:Product[]};
const labels={live:'Connected',not_configured:'Connection pending',unavailable:'Temporarily unavailable',rate_limited:'Refresh limit reached'};
const safeLink=(url:string,provider:string)=>{try{const u=new URL(url),host=provider==='amazon'?'amazon.com':'ebay.com';return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname===host||u.hostname.endsWith('.'+host));}catch{return false;}};
function validSource(s:Source){return s&&['amazon','ebay'].includes(s.provider)&&Object.hasOwn(labels,s.status)&&Array.isArray(s.items)&&s.items.length<=8&&(s.updatedAt===null||Number.isFinite(parseZonedTimestamp(s.updatedAt)))&&s.items.every(p=>p&&p.provider===s.provider&&typeof p.title==='string'&&typeof p.id==='string'&&safeLink(p.url,p.provider)&&(p.price===null||(/^\d+(\.\d+)?$/.test(p.price.amount)&&/^[A-Z]{3}$/.test(p.price.currency)))&&(p.image===null||/^https:\/\//.test(p.image)));}
export default function Marketplace({showLiveTrades=false}:{showLiveTrades?:boolean}){
 const [query,setQuery]=useState('wireless headphones'),[search,setSearch]=useState('wireless headphones'),[provider,setProvider]=useState('all'),[sort,setSort]=useState('relevance'),[version,setVersion]=useState(0);
 const [sources,setSources]=useState<Source[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(false),[visible,setVisible]=useState(false),[foreground,setForeground]=useState(document.visibilityState==='visible');
 const section=useRef<HTMLElement>(null);
 useEffect(()=>{if(!('IntersectionObserver' in window)){setVisible(true);return;}const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{rootMargin:'160px'});if(section.current)observer.observe(section.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{const change=()=>setForeground(document.visibilityState==='visible');document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change);},[]);
 useEffect(()=>{
  if(!visible||!foreground)return;
  const controller=new AbortController();let stopped=false,timer:ReturnType<typeof setTimeout>;
  const timeout=setTimeout(()=>controller.abort(),12000);setBusy(true);setError(false);setSources([]);
  fetch('/api/marketplace?'+new URLSearchParams({q:search,provider,sort}),{signal:controller.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.providers)||data.providers.length>2||!data.providers.every(validSource))throw Error();if(!stopped)setSources(data.providers);}).catch(()=>{if(!stopped)setError(true);}).finally(()=>{clearTimeout(timeout);if(!stopped){setBusy(false);timer=setTimeout(()=>setVersion(v=>v+1),60000);}});
  return()=>{stopped=true;controller.abort();clearTimeout(timeout);clearTimeout(timer);};
 },[visible,foreground,search,provider,sort,version]);
 const products=sources.flatMap(s=>s.items);
 return <section ref={section} className="gdt-wrap gdt-section gdt-market" id="marketplace" aria-labelledby="market-title">
  <div className="gdt-section-top"><div className="gdt-eyebrow"><span/>THE MARKETPLACE EDIT</div><span className="gdt-market-region">US MARKET / USD</span></div>
  <div className="gdt-split"><h2 id="market-title">Discover globally.<br/><em>Choose intelligently.</em></h2>
   <p>Explore product listings from Amazon and eBay. Check the latest offer, then complete your purchase directly with the retailer.
    {showLiveTrades&&<span className="gdt-market-live-access"><a className="gdt-market-live-link" href="#transactions">
     <Radio size={16} aria-hidden="true"/> Live buys &amp; sales <ArrowUpRight size={14} aria-hidden="true"/>
    </a></span>}
   </p>
  </div>
  <form className="gdt-market-search" onSubmit={e=>{e.preventDefault();if(query.trim().length>=2){setSearch(query.trim());setVersion(v=>v+1);}}}>
   <label className="gdt-search-field"><Search size={20}/><span className="gdt-sr-only">Search products</span><input value={query} onChange={e=>setQuery(e.target.value)} minLength={2} maxLength={80} required placeholder="Search products, brands, inspiration…"/></label>
   <label className="gdt-market-sort"><span className="gdt-sr-only">Sort products</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="relevance">Best match</option><option value="price">Price: low to high</option></select></label>
   <button className="gdt-button" disabled={busy}><Search size={16}/>Search</button>
  </form>
  <div className="gdt-market-toolbar"><div role="group" aria-label="Choose marketplace">{[['all','All markets'],['amazon','Amazon'],['ebay','eBay']].map(([id,label])=><button key={id} aria-pressed={provider===id} onClick={()=>setProvider(id)}>{label}</button>)}</div><button aria-label="Refresh product listings" disabled={busy} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={15}/>Refresh</button></div>
  <div className="gdt-source-strip" aria-live="polite">{sources.map(s=><span key={s.provider}><i className={s.status==='live'?'connected':''}/><b>{s.provider==='amazon'?'Amazon':'eBay'}</b>{labels[s.status]}{s.updatedAt&&<time dateTime={s.updatedAt}>{formatUtcTime(s.updatedAt)}</time>}</span>)}{busy&&<span><Radio size={15}/>Checking retailer listings…</span>}{error&&<span>Product search is temporarily unavailable. Please try again.</span>}</div>
  {!!products.length&&<div className="gdt-market-grid">{products.map(p=><article data-depth key={p.id} className="gdt-market-card"><div className="gdt-market-photo">{p.image?<img src={p.image} alt={p.title} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>:<ShoppingBag size={50} aria-label="Image unavailable"/>}<span>{p.provider==='amazon'?'Amazon':'eBay'}</span></div><div className="gdt-market-copy"><small>{p.condition||'View condition at retailer'}</small><h3>{p.title}</h3><strong>{p.price?new Intl.NumberFormat('en-US',{style:'currency',currency:p.price.currency}).format(Number(p.price.amount)):'See retailer price'}</strong><a href={p.url} target="_blank" rel="noopener noreferrer sponsored">View at {p.provider==='amazon'?'Amazon':'eBay'}<ArrowUpRight size={17}/></a></div></article>)}</div>}
  {!products.length&&!busy&&<div className="gdt-market-empty"><div className="gdt-market-empty-art"><img src="/assets/commerce-world.webp" alt="" loading="lazy"/></div><div><ShoppingBag size={24}/><h3>{sources.some(s=>s.status==='live')?'No matching products.':'A world of products. One place to explore.'}</h3><p>{sources.some(s=>s.status==='live')?'Try another product name or select a different marketplace.':'Retailer listings will appear when the marketplace connections are activated. You can browse the stores directly now.'}</p><div className="gdt-market-direct"><a href={'https://www.amazon.com/s?k='+encodeURIComponent(search)} target="_blank" rel="noopener noreferrer">Search Amazon<ArrowUpRight size={14}/></a><a href={'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(search)} target="_blank" rel="noopener noreferrer">Search eBay<ArrowUpRight size={14}/></a></div></div></div>}
  <p className="gdt-market-note">Listings are offers, not completed sales. Prices and availability may change; shipping and taxes are confirmed by the retailer. Results retain each retailer’s order. {sources.some(s=>s.provider==='amazon'&&s.status==='live')&&'As an Amazon Associate I earn from qualifying purchases.'}</p>
 </section>;
}
