import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,BookOpen,Download,FileText,Search,ShieldCheck,Globe2,Calculator,Layers3,Info} from 'lucide-react';
import data from './academy-content.json';
import {commerceScenario,costFields,example,type Scenario} from './academy-profit';
import MediaImage from './MediaImage';
import './academy.css';

const money=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const categories=['All','Stores','Sourcing','Research','API','Learning','Compliance'];
type Channel={name:string;status:'checking'|'not_configured'|'unavailable'|'live'|'rate_limited'};
export default function Academy(){
 const [category,setCategory]=useState('All'),[query,setQuery]=useState('');
 const [level,setLevel]=useState('All'),[values,setValues]=useState<Scenario>(example);
 const [channels,setChannels]=useState<Channel[]>(['amazon','ebay'].map(name=>({name,status:'checking'})));
 const resources=useMemo(()=>data.sources.filter(s=>(category==='All'||s.category===category)&&[s.name,s.description,s.category].join(' ').toLowerCase().includes(query.trim().toLowerCase())),[category,query]);
 const books=data.books.filter(b=>level==='All'||b.level===level);
 const result=commerceScenario(values);
 useEffect(()=>{
  const controller=new AbortController();let alive=true;
  const refresh=async()=>{
   const statuses=await Promise.all(['amazon','ebay'].map(async name=>{
    try{const response=await fetch('/api/commerce/activity?source='+name,{cache:'no-store',signal:controller.signal});
     if(!response.ok)throw Error();
     const body=await response.json();
     const status=body?.source===name&&['not_configured','unavailable','live','rate_limited'].includes(body.status)?body.status:'unavailable';
     return {name,status} as Channel;
    }catch{return {name,status:'unavailable'} as Channel;}
   }));
   if(alive)setChannels(statuses);
  };
  void refresh();return()=>{alive=false;controller.abort();};
 },[]);
 return <div className="academy">
  <section className="gdt-wrap academy-head" id="academy" aria-labelledby="academy-title">
   <div><div className="academy-kicker"><BookOpen size={16}/> GLOBAL / LEARNING & RESOURCES</div>
    <h2 id="academy-title">Global Commerce <em>Academy.</em></h2>
    <p>Original practical learning guides, public provider documentation, compliance references and a transparent commercial calculator. Explore the workflow before committing to a real transaction.</p>
    <div className="academy-jump"><a className="gdt-button" href="#downloads">PDF library <Download size={17}/></a><a href="#resources">Official resources <ArrowUpRight size={17}/></a><a href="#profit-lab">Profit lab <Calculator size={17}/></a></div>
    <small>English edition · Sources reviewed {data.edition} · Educational material, not financial or legal advice.</small>
   </div>
   <div className="academy-visual" aria-hidden="true"><div className="academy-visual-image"><MediaImage name="model-ai" alt=""/></div><div className="academy-visual-book"><span>GLOBAL / ACADEMY</span><strong>COMMERCE<br/>INTELLIGENCE</strong><span>THE PRACTICAL SERIES</span><BookOpen size={35} strokeWidth={1}/></div></div>
  </section>
  <section id="downloads" className="gdt-wrap academy-section" aria-labelledby="academy-download-title">
   <div className="academy-kicker"><Download size={15}/> DOWNLOADS / ORIGINAL PDF GUIDES</div>
   <h2 id="academy-download-title">The learning library.</h2><p>Six original illustrated mini-guides with exercises and links to official references. All files are available without signing in.</p>
   <div className="academy-filters" role="group" aria-label="Guide level">{['All','Foundation','Intermediate','Advanced'].map(x=><button type="button" key={x} aria-pressed={x===level} onClick={()=>setLevel(x)}>{x}</button>)}</div>
   <div className="academy-grid">{books.map((b,i)=><article className="academy-card" key={b.id}>
    <div className="academy-book-scene"><div className="academy-book"><MediaImage name={b.image} alt=""/><div><span>GLOBAL / ACADEMY</span><strong>{b.title}</strong><small>FIELD GUIDE {String(data.books.indexOf(b)+1).padStart(2,'0')}</small></div></div></div>
    <div className="academy-card-body"><span className="academy-meta">{b.level} / {b.pages} pages / PDF</span><h3>{b.title}</h3><p>{b.description}</p><div className="academy-download"><a href={'/downloads/'+b.id+'.pdf'} download><Download size={17}/> Download PDF</a><a href={'/downloads/'+b.id+'.pdf'} target="_blank" rel="noopener noreferrer" aria-label={'Read '+b.title+' PDF'}><BookOpen size={16}/> Read</a></div></div>
   </article>)}</div>
  </section>
  <section id="resources" className="gdt-wrap academy-section" aria-labelledby="academy-resource-title">
   <div className="academy-kicker"><Globe2 size={16}/> ECOSYSTEM / OFFICIAL SOURCES</div>
   <h2 id="academy-resource-title">The connected resource directory.</h2>
   <p>Curated links to public merchant, sourcing, API, training and regulator resources. External services are independent; links do not establish partnerships or live API connections.</p>
   <div className="academy-connection-strip" aria-label="Commerce feed status">{channels.map(c=><div key={c.name}><span>{c.name==='amazon'?'Amazon':'eBay'} commerce feed</span><strong>{c.status==='live'?'Connected source':c.status==='not_configured'?'Not configured':c.status==='checking'?'Checking':c.status==='rate_limited'?'Rate limited':'Unavailable'}</strong></div>)}<div><span>Other providers</span><strong>Reference links only</strong></div></div>
   <label className="academy-search"><Search size={19}/><span className="academy-sr">Search resources</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search platform, API or policy"/></label>
   <div className="academy-filters" role="group" aria-label="Resource category">{categories.map(x=><button type="button" key={x} aria-pressed={x===category} onClick={()=>setCategory(x)}>{x}</button>)}</div>
   <div className="academy-results" aria-live="polite">{resources.length} resources</div>
   <div className="academy-directory">{resources.map(s=><a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer" className="academy-resource"><span className="academy-resource-symbol" aria-hidden="true">{s.name.split(' ').map(x=>x[0]).join('').slice(0,3).toUpperCase()}</span><div><span className="academy-meta">{s.category}</span><strong>{s.name}</strong><p>{s.description}</p></div><ArrowUpRight size={17}/></a>)}</div>
   {!resources.length&&<p>No resources match your search.</p>}
  </section>
  <section id="profit-lab" className="gdt-wrap academy-section" aria-labelledby="academy-profit-title">
   <div className="academy-kicker"><Calculator size={16}/> COMMERCIAL ECONOMICS / INTERACTIVE EXAMPLE</div>
   <h2 id="academy-profit-title">Profit & cash flow lab.</h2><p>Change the values to estimate contribution on a hypothetical order. No actual Global Drop Trade sales, investor returns, or payouts are represented.</p>
   <div className="academy-lab"><div className="academy-inputs"><label>Net selling price (USD; excluding collected sales tax)<input type="text" inputMode="decimal" value={values.sale} onChange={e=>setValues(v=>({...v,sale:e.target.value}))}/></label>
    {costFields.map(([key,label])=><label key={key}>{label} (USD)<input inputMode="decimal" type="text" value={values[key]} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))}/></label>)}
    <button className="academy-reset" type="button" onClick={()=>setValues({...example})}>Reset illustrative example</button></div>
    <div className="academy-output" aria-live="polite"><div className="academy-meta">HYPOTHETICAL PER-ORDER ESTIMATE</div>{result?<><h3>{money(result.net)}</h3><p>{result.net<0?'Modeled loss':'Modeled contribution'} after listed costs</p>
     <dl><div><dt>Net sale</dt><dd>{money(result.sale)}</dd></div><div><dt>Total modeled costs</dt><dd>{money(result.total)}</dd></div><div><dt>Contribution margin</dt><dd>{result.margin===null?'Not applicable':result.margin.toFixed(1)+'%'}</dd></div><div><dt>Advertising break-even budget</dt><dd>{result.breakEvenAds<0?'No budget; other costs exceed sales':money(result.breakEvenAds)}</dd></div></dl>
     {result.sale>0&&<div className="academy-costbar" aria-label="Costs as a proportion of net sale"><span style={{width:Math.min(100,result.total/result.sale*100)+'%'}}/></div>}<p className="academy-note">Actual accounting requires settled orders, invoices, taxes, refunds, FX and operating expenses. Results can be negative.</p></>:<p role="status">Enter valid nonnegative amounts with no more than two decimal places.</p>}<a href="#transactions">View reported commercial activity <ArrowUpRight size={16}/></a></div>
   </div>
  </section>
  <section id="licences" className="gdt-wrap academy-section" aria-labelledby="academy-licence-title">
   <div className="academy-kicker"><ShieldCheck size={16}/> COMPLIANCE / VERIFICATION</div><h2 id="academy-licence-title">Licences & business records.</h2>
   <div className="academy-compliance"><div><h3>Document publication status</h3><p>No original company registration or operating licence has been provided and independently verified for this publication. No regulator authorization or business partnership is claimed.</p><a href="#company-documents">View company document records <ArrowUpRight size={16}/></a></div><div><h3>Verify at the issuer</h3><p>Registration, tax, consumer protection, packaging and product safety requirements depend on the market. Financial-service authorization is separate from ordinary business registration.</p><a href="#resources" onClick={()=>{setCategory('Compliance');setQuery('');}}>Browse regulator references <ArrowUpRight size={16}/></a></div></div>
   <p className="academy-note"><Info size={15}/> BNB Testnet V10 is a separate preview. No deposits, payouts or financial services are activated by the Academy.</p>
  </section>
 </div>;
}
