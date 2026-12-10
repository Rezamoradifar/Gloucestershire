import {useState} from 'react';
import {ArrowRight,ArrowUpRight,ArrowDown,ScanLine,Layers3,ShieldCheck,Sparkles,PackageSearch,Truck,Search,Headphones,ShoppingBag,LampDesk} from 'lucide-react';
import DepthMotion from './DepthMotion';

const products=[
 {id:'audio',category:'Technology',name:'Wireless audio',Icon:Headphones,description:'Review features, demand signals and competing listings.',query:'wireless headphones'},
 {id:'carry',category:'Lifestyle',name:'Urban carry',Icon:ShoppingBag,description:'Compare material, shipping dimensions and supplier terms.',query:'travel carry bag'},
 {id:'light',category:'Home',name:'Ambient lighting',Icon:LampDesk,description:'Check product specifications, safety and return conditions.',query:'ambient table lamp'}
] as const;
const phases=[
 {title:'Discover',Icon:PackageSearch,copy:'Identify products and compare public listings. AI research is a proposed integration, not an operating feed.'},
 {title:'Analyze',Icon:Search,copy:'Review demand, competing offers, landed costs and risks before choosing a product.'},
 {title:'Source',Icon:Layers3,copy:'Evaluate suppliers, quality, availability and shipping terms. No supplier order is placed here.'},
 {title:'Fulfill',Icon:Truck,copy:'Review the intended order-to-delivery workflow. Confirm fulfillment with the actual retailer or supplier.'}
];
const destinations=[
 {number:'01',name:'RESEARCH',Icon:ScanLine,title:'Market intelligence',description:'Understand the proposed research workflow and its validation requirements.',href:'#our-ai'},
 {number:'02',name:'COMMERCE',Icon:Layers3,title:'Sourcing & fulfillment',description:'Explore dropshipping and compare listings without placing an order here.',href:'#how-it-works'},
 {number:'03',name:'WORKSPACE',Icon:ShieldCheck,title:'Contract transparency',description:'Review the existing BNB Testnet account records. Financial operations remain disabled.',href:'#dashboard'}
];
function ParcelArt(){
 return <svg viewBox="0 0 480 420" className="ac-parcel-art" role="img" aria-labelledby="parcel-title">
 <title id="parcel-title">Concept illustration of a floating commerce parcel and orbiting data signals</title>
 <defs>
 <radialGradient id="ac-halo"><stop stopColor="#c9f69b" stopOpacity=".33"/><stop offset="1" stopColor="#a4e982" stopOpacity="0"/></radialGradient>
 <linearGradient id="ac-top" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#f5f4d9"/><stop offset="1" stopColor="#a9c5a0"/></linearGradient>
 <linearGradient id="ac-front" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#c6d9bb"/><stop offset="1" stopColor="#6d9477"/></linearGradient>
 <linearGradient id="ac-side" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#587d5f"/><stop offset="1" stopColor="#294b39"/></linearGradient>
 <linearGradient id="ac-beam"><stop stopColor="#dcffa2" stopOpacity="0"/><stop offset=".5" stopColor="#dcffa2"/><stop offset="1" stopColor="#dcffa2" stopOpacity="0"/></linearGradient>
 </defs>
 <circle cx="240" cy="210" r="205" fill="url(#ac-halo)"/>
 <ellipse cx="240" cy="345" rx="150" ry="27" fill="#051c15" opacity=".42"/>
 <g className="ac-orbit"><ellipse cx="240" cy="210" rx="194" ry="91" fill="none" stroke="#dcffa2" strokeOpacity=".36" transform="rotate(-28 240 210)"/><ellipse cx="240" cy="210" rx="168" ry="132" fill="none" stroke="#bce9ad" strokeDasharray="3 8" strokeOpacity=".45"/><circle cx="407" cy="122" r="4" fill="#ddffa4"/><circle cx="73" cy="298" r="3" fill="#e1ffc6"/></g>
 <g className="ac-box-float">
 <path d="M116 132 L236 65 L366 135 L244 207 Z" fill="url(#ac-top)" stroke="#d3e2be"/>
 <path d="M116 132 L244 207 L244 335 L116 260 Z" fill="url(#ac-front)" stroke="#a9c8a9"/>
 <path d="M244 207 L366 135 L366 264 L244 335 Z" fill="url(#ac-side)" stroke="#8dad88"/>
 <path d="M163 106 L290 179 L313 166 L186 93 Z" fill="#f3f5d6" opacity=".63"/>
 <path d="M163 159 L187 173 L187 221 L163 207Z" fill="#f0f3d9" opacity=".8"/>
 <path d="M268 245 L343 202 M268 255 L343 212 M268 265 L326 232" stroke="#d4ecc0" strokeOpacity=".6" strokeWidth="2"/>
 <g transform="translate(134 233) skewY(29)"><rect width="68" height="28" rx="2" fill="#edf1db"/><path d="M6 4V19M11 4V19M15 4V19M21 4V19M25 4V19M32 4V19M38 4V19M42 4V19M48 4V19M53 4V19M60 4V19" stroke="#35563e" strokeWidth="2"/></g>
 <text x="267" y="290" fill="#d9e9cc" fontSize="12" fontWeight="700" transform="rotate(-30 267 290)">GLOBAL / AI</text>
 </g>
 <g className="ac-scan"><path d="M54 210H426" stroke="url(#ac-beam)" strokeWidth="3"/><path d="M54 210H426" stroke="url(#ac-beam)" strokeWidth="14" opacity=".12"/></g>
 <g fill="#e4ffc3"><circle cx="65" cy="83" r="2"/><circle cx="389" cy="74" r="2"/><circle cx="426" cy="278" r="2"/><circle cx="83" cy="338" r="1.8"/></g>
 </svg>;
}
function ProductArt({id}:{id:string}){
 return <svg aria-hidden="true" viewBox="0 0 200 155" className="ac-product-drawing">
 <defs><linearGradient id={'product-'+id} x1="0" y1="0" x2="1" y2="1"><stop stopColor={id==='audio'?'#778d80':id==='carry'?'#c3a27e':'#f3edc7'}/><stop offset="1" stopColor={id==='audio'?'#213a2f':id==='carry'?'#6c4e35':'#a1af84'}/></linearGradient></defs>
 <ellipse cx="100" cy="135" rx="66" ry="9" fill="#21372d" opacity=".13"/>
 {id==='audio'?<><path d="M49 85V69a51 51 0 0 1 102 0v16" fill="none" stroke="#3b5848" strokeWidth="15"/><path d="M52 80V69a48 48 0 0 1 96 0v11" fill="none" stroke="#a7b6a4" strokeWidth="3"/><rect x="34" y="78" width="36" height="52" rx="17" fill="url(#product-audio)"/><rect x="130" y="78" width="36" height="52" rx="17" fill="url(#product-audio)"/><rect x="62" y="83" width="11" height="42" rx="5" fill="#9aaa99"/><rect x="127" y="83" width="11" height="42" rx="5" fill="#9aaa99"/></>:id==='carry'?<><path d="M69 62V49a31 31 0 0 1 62 0v13" stroke="#8f6e4c" strokeWidth="8" fill="none"/><path d="M43 58H157L171 126Q171 136 160 136H40Q29 136 29 126Z" fill="url(#product-carry)"/><path d="M43 61H157V91H43Z" fill="#b28b64"/><rect x="89" y="85" width="22" height="16" rx="4" fill="#e9ceaa"/><path d="M44 97V128M156 97V128" stroke="#e8c79b" strokeDasharray="3 3" fill="none"/></>:<><rect x="95" y="77" width="10" height="54" rx="4" fill="#657d59"/><ellipse cx="100" cy="132" rx="37" ry="8" fill="#819274"/><path d="M44 82Q47 27 100 24Q153 27 156 82Z" fill="url(#product-light)" stroke="#a1b291"/><ellipse cx="100" cy="82" rx="56" ry="6" fill="#fff5c8"/><path d="M74 32Q61 52 60 76M88 25Q80 48 80 76M112 25Q120 48 120 76M126 32Q139 52 140 76" stroke="#849575" strokeOpacity=".45" fill="none"/></>}
 </svg>;
}
export default function ImmersiveHero(){
 const [category,setCategory]=useState('All');
 const [selected,setSelected]=useState<string>('audio');
 const [phase,setPhase]=useState(0);
 const product=products.find(p=>p.id===selected)??products[0];
 return <>
 <section className="ac-hero" aria-labelledby="hero-title" data-landing-release="global-ai-commerce-v1">
  <div className="ac-hero-layout">
   <div className="ac-hero-copy">
    <div className="ac-kicker"><Sparkles size={14}/> GLOBAL / COMMERCE INTELLIGENCE</div>
    <h1 id="hero-title">Discover.<br/>Source.<br/><em>Sell smarter.</em></h1>
    <p>Explore products, supplier comparison and the proposed AI-assisted dropshipping workflow. Review public listings and verified testnet account records separately.</p>
    <div className="ac-actions"><a className="ac-primary" href="#product-intelligence">Explore product research <ArrowUpRight size={18}/></a><a className="ac-secondary" href="#dashboard">Account workspace <ArrowRight size={16}/></a></div>
    <p className="ac-disclosure">Commerce workflow concept · AI and supplier integrations pending · BNB Testnet account preview, no deposits.</p>
    <DepthMotion/>
   </div>
   <div className="ac-visual"><ParcelArt/><div className="ac-float-label ac-label-top"><ScanLine size={20}/><span><b>Product discovery</b><small>Research workflow</small></span></div><div className="ac-float-label ac-label-bottom"><PackageSearch size={20}/><span><b>Global sourcing</b><small>Supplier evaluation</small></span></div><span className="ac-concept">CONCEPT ART / 01</span></div>
  </div>
  <div className="ac-process"><span>01 Discover</span><ArrowRight size={15}/><span>02 Analyze</span><ArrowRight size={15}/><span>03 Source</span><ArrowRight size={15}/><span>04 Fulfill</span><a href="#product-intelligence" className="ac-scroll">Explore <ArrowDown size={16}/></a></div>
 </section>
 <section className="gdt-wrap ac-products" id="product-intelligence" aria-labelledby="ac-product-title">
  <div className="ac-section-head"><div><div className="ac-overline">PRODUCT INTELLIGENCE / INTERACTIVE EXAMPLE</div><h2 id="ac-product-title">Discover the next product.</h2><p>Choose an illustrated example to explore the research steps. These are not live listings or AI recommendations.</p></div><a href="#marketplace" className="ac-text-link">Browse marketplace <ArrowUpRight size={16}/></a></div>
  <div className="ac-filters" role="group" aria-label="Example product categories">{['All','Technology','Lifestyle','Home'].map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>{setCategory(c);if(c!=='All'&&product.category!==c){const next=products.find(p=>p.category===c);if(next){setSelected(next.id);setPhase(0);}}}}>{c}</button>)}</div>
  <div className="ac-product-grid">{products.filter(p=>category==='All'||p.category===category).map(p=><button key={p.id} data-depth type="button" aria-pressed={selected===p.id} onClick={()=>{setSelected(p.id);setPhase(0);}} className="ac-product"><div className={'ac-product-photo ac-photo-'+p.id}><span>{p.category}</span><ProductArt id={p.id}/></div><div className="ac-product-info"><p>{p.name}</p><small>{p.description}</small><span>Explore workflow <ArrowUpRight size={15}/></span></div></button>)}</div>
  <div className="ac-workflow" aria-labelledby="ac-workflow-title"><div className="ac-workflow-head"><div><div className="ac-kicker"><Sparkles size={15}/> COMMERCE WORKFLOW / DEMONSTRATION</div><h2 id="ac-workflow-title">Your research workspace.</h2><p>Selected example: <strong>{product.name}</strong></p></div><a className="ac-secondary" href={'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(product.query)} target="_blank" rel="noopener noreferrer">Compare public offers <ArrowUpRight size={15}/></a></div>
  <div className="ac-step-grid" role="group" aria-label="Workflow steps">{phases.map(({title,Icon},i)=><button type="button" aria-pressed={phase===i} key={title} onClick={()=>setPhase(i)}><Icon size={22}/><span>0{i+1} / {title}</span></button>)}</div>
  <div className="ac-workflow-detail" aria-live="polite"><strong>{phases[phase].title}</strong><p>{phases[phase].copy}</p></div>
  </div>
 </section>
 <section className="gdt-wrap ac-destinations" id="capabilities" aria-labelledby="ac-capabilities-title"><div className="ac-overline">GLOBAL / EXPLORE THE PLATFORM</div><h2 id="ac-capabilities-title">One connected experience.</h2><div className="ac-destination-grid">{destinations.map(({number,name,Icon,title,description,href})=><a key={number} href={href} className="ac-destination" data-depth><div><span>{number} / {name}</span><Icon size={23}/></div><h3>{title}</h3><p>{description}</p><ArrowUpRight size={19}/></a>)}</div></section>
 </>;
}
