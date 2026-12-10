import {useState} from 'react';
import MediaImage from './MediaImage';
import {ArrowUpRight,Layers3,Sparkles,PackageSearch,Truck,Search,Headphones,ShoppingBag,LampDesk} from 'lucide-react';
const products=[
 {id:'audio',category:'Technology',name:'Wireless audio',Icon:Headphones,description:'Review features, demand signals and competing listings.',query:'wireless headphones'},
 {id:'carry',category:'Lifestyle',name:'Urban carry',Icon:ShoppingBag,description:'Compare material, shipping dimensions and supplier terms.',query:'travel carry bag'},
 {id:'projector',category:'Technology',name:'Portable cinema projector',Icon:PackageSearch,description:'Review projected image specifications, competing offers and delivery costs.',query:'portable cinema projector'},
 {id:'light',category:'Home',name:'Ambient lighting',Icon:LampDesk,description:'Check product specifications, safety and return conditions.',query:'ambient table lamp'}
] as const;
const phases=[
 {title:'Discover',Icon:PackageSearch,copy:'Identify products and compare public listings. AI research is a proposed integration, not an operating feed.'},
 {title:'Analyze',Icon:Search,copy:'Review demand, competing offers, landed costs and risks before choosing a product.'},
 {title:'Source',Icon:Layers3,copy:'Evaluate suppliers, quality, availability and shipping terms. No supplier order is placed here.'},
 {title:'Fulfill',Icon:Truck,copy:'Review the intended order-to-delivery workflow. Confirm fulfillment with the actual retailer or supplier.'}
];
function ProductArt({id}:{id:string}){
 return <svg aria-hidden="true" viewBox="0 0 200 155" className="ac-product-drawing">
 <defs><linearGradient id={'product-'+id} x1="0" y1="0" x2="1" y2="1"><stop stopColor={id==='audio'?'#8294af':id==='carry'?'#c3a27e':'#f3edc7'}/><stop offset="1" stopColor={id==='audio'?'#1c2b43':id==='carry'?'#6c4e35':'#91a7cd'}/></linearGradient></defs>
 <ellipse cx="100" cy="135" rx="66" ry="9" fill="#203149" opacity=".13"/>
 {id==='audio'?<><path d="M49 85V69a51 51 0 0 1 102 0v16" fill="none" stroke="#3b5279" strokeWidth="15"/><path d="M52 80V69a48 48 0 0 1 96 0v11" fill="none" stroke="#aab8d2" strokeWidth="3"/><rect x="34" y="78" width="36" height="52" rx="17" fill="url(#product-audio)"/><rect x="130" y="78" width="36" height="52" rx="17" fill="url(#product-audio)"/><rect x="62" y="83" width="11" height="42" rx="5" fill="#9eaec8"/><rect x="127" y="83" width="11" height="42" rx="5" fill="#9eaec8"/></>:id==='carry'?<><path d="M69 62V49a31 31 0 0 1 62 0v13" stroke="#8f6e4c" strokeWidth="8" fill="none"/><path d="M43 58H157L171 126Q171 136 160 136H40Q29 136 29 126Z" fill="url(#product-carry)"/><path d="M43 61H157V91H43Z" fill="#b28b64"/><rect x="89" y="85" width="22" height="16" rx="4" fill="#e9ceaa"/><path d="M44 97V128M156 97V128" stroke="#e8c79b" strokeDasharray="3 3" fill="none"/></>:<><rect x="95" y="77" width="10" height="54" rx="4" fill="#536e96"/><ellipse cx="100" cy="132" rx="37" ry="8" fill="#8497ba"/><path d="M44 82Q47 27 100 24Q153 27 156 82Z" fill="url(#product-light)" stroke="#a1b1cf"/><ellipse cx="100" cy="82" rx="56" ry="6" fill="#fff5c8"/><path d="M74 32Q61 52 60 76M88 25Q80 48 80 76M112 25Q120 48 120 76M126 32Q139 52 140 76" stroke="#8397ba" strokeOpacity=".45" fill="none"/></>}
 </svg>;
}
export default function EditorialProductResearch(){
 const [category,setCategory]=useState('All');
 const [selected,setSelected]=useState<string>('audio');
 const [phase,setPhase]=useState(0);
 const product=products.find(p=>p.id===selected)??products[0];
 return <>
 <section className="gdt-wrap ac-products" id="product-intelligence" aria-labelledby="ac-product-title">
  <div className="ac-section-head"><div><div className="ac-overline">PRODUCT INTELLIGENCE / INTERACTIVE EXAMPLE</div><h2 id="ac-product-title">Discover the next product.</h2><p>Choose an example to explore the research steps. These are not live listings or AI recommendations.</p></div><a href="#marketplace" className="ac-text-link">Browse marketplace <ArrowUpRight size={16}/></a></div>
  <div className="ac-filters" role="group" aria-label="Example product categories">{['All','Technology','Lifestyle','Home'].map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>{setCategory(c);if(c!=='All'&&product.category!==c){const next=products.find(p=>p.category===c);if(next){setSelected(next.id);setPhase(0);}}}}>{c}</button>)}</div>
  <div className="ac-product-grid">{products.filter(p=>category==='All'||p.category===category).map(p=><button key={p.id} data-depth type="button" aria-pressed={selected===p.id} onClick={()=>{setSelected(p.id);setPhase(0);}} className="ac-product"><div className={'ac-product-photo ac-photo-'+p.id}><span>{p.category}</span>{p.id==='projector'?<MediaImage name="opportunity-projector" alt="Illustrative photo of a compact cinema projector" sizes="(max-width: 550px) 45vw, 25vw" className="ed-product-photo"/>:<ProductArt id={p.id}/> }</div><div className="ac-product-info"><p>{p.name}</p><small>{p.description}</small><span>Explore workflow <ArrowUpRight size={15}/></span></div></button>)}</div>
  <div className="ac-workflow" aria-labelledby="ac-workflow-title"><div className="ac-workflow-head"><div><div className="ac-kicker"><Sparkles size={15}/> COMMERCE WORKFLOW / DEMONSTRATION</div><h2 id="ac-workflow-title">Your research workspace.</h2><p>Selected example: <strong>{product.name}</strong></p></div><a className="ac-secondary" href={'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(product.query)} target="_blank" rel="noopener noreferrer">Compare public offers <ArrowUpRight size={15}/></a></div>
  <div className="ac-step-grid" role="group" aria-label="Workflow steps">{phases.map(({title,Icon},i)=><button type="button" aria-pressed={phase===i} key={title} onClick={()=>setPhase(i)}><Icon size={22}/><span>0{i+1} / {title}</span></button>)}</div>
  <div className="ac-workflow-detail" aria-live="polite"><strong>{phases[phase].title}</strong><p>{phases[phase].copy}</p></div>
  </div>
 </section>
 </>;
}
