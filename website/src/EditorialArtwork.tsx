// Original vector illustration; no claims about operating facilities or transaction volume.
export default function EditorialArtwork(){
 return <svg className="editorial-artwork" viewBox="0 0 640 520" role="img" aria-labelledby="editorial-art-title" xmlns="http://www.w3.org/2000/svg">
  <title id="editorial-art-title">Concept illustration of a connected warehouse, market data and global delivery network</title>
  <g fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".18">
   <path d="M25 35H615M25 485H615M25 35V485M615 35V485"/>
   <path d="M320 35V166M25 166H615M25 392H615"/>
   {Array.from({length:6},(_,i)=><path key={i} d={`M${46+i*12} 57v64`}/>)}
  </g>
  <g transform="translate(145 48)" fill="none" stroke="currentColor" strokeWidth="2">
   <rect x="0" y="0" width="133" height="93" rx="3" fill="var(--ed-surface)"/>
   <path d="M15 74H119M16 19V74" opacity=".6"/>
   {[23,44,65,86].map((x,i)=><rect key={x} x={x} y={64-i*11} width="12" height={10+i*11} fill="var(--ed-blue)" stroke="none"/>)}
   <path d="M24 28l30 9 23-19 32 7" stroke="currentColor" strokeDasharray="3 4"/>
  </g>
  <g transform="translate(365 49)" fill="none" stroke="currentColor" strokeWidth="2">
   <circle cx="56" cy="48" r="44" fill="var(--ed-surface)"/>
   <ellipse cx="56" cy="48" rx="21" ry="44"/><path d="M12 48h88M20 24h72M20 72h72M56 4v88"/>
   <path d="M9 65l32-45 65 34" stroke="var(--ed-blue)" strokeWidth="4"/>
   {[{x:9,y:65},{x:41,y:20},{x:106,y:54}].map(n=><circle key={n.x} cx={n.x} cy={n.y} r="5" fill="var(--ed-blue)" stroke="none"/>)}
  </g>
  <g transform="translate(27 183)" strokeLinejoin="round" strokeLinecap="round" stroke="currentColor" strokeWidth="2">
   <path d="M4 174 291 56 580 178 297 292Z" fill="var(--ed-blue)" stroke="none"/>
   <path d="M36 181 291 79 541 181 296 265Z" fill="var(--ed-surface)" opacity=".92"/>
   <path d="M41 181 297 276 565 181M291 79v33" fill="none" stroke="currentColor" opacity=".35"/>
   <path d="M100 121 245 65 347 115 207 174Z" fill="var(--ed-paper)"/>
   <path d="M100 121v74l107 47v-68Z" fill="var(--ed-surface)"/>
   <path d="M207 174 347 115v75l-140 52Z" fill="var(--ed-paper)"/>
   <path d="m93 120 102-88 151 82-139 61Z" fill="var(--ed-surface)"/>
   <path d="m195 32 64-24 115 90-28 16Z" fill="var(--ed-paper)"/>
   <path d="M147 119l56-48 77 41-56 24Z" fill="var(--ed-blue)" stroke="none"/>
   <path d="m173 96 76 40M194 83l76 39M186 86l-52 45" fill="none" stroke="var(--ed-paper)" strokeWidth="1.5"/>
   <path d="M121 153l62 28v45l-62-29Z" fill="var(--ed-blue)" stroke="none"/>
   <path d="M129 174l16 7v15l-16-7zm20 9 23 10v15l-23-10z" fill="var(--ed-paper)" strokeWidth="1.2"/>
   <path d="M390 73l51-24 77 33-50 24Z" fill="var(--ed-paper)"/>
   <path d="M390 73v130l78 35V106Z" fill="var(--ed-surface)"/>
   <path d="M468 106l50-24v133l-50 23Z" fill="var(--ed-paper)"/>
   {[0,1,2,3].map(i=><g key={i} transform={`translate(0 ${i*26})`}><path d="M399 93l59 26v17l-59-26Z" fill="var(--ed-card)"/><circle cx="449" cy="124" r="3" fill="var(--ed-blue)" stroke="none"/><path d="m405 104 24 11" fill="none" opacity=".55"/></g>)}
   <path d="M274 199l64-25 76 33-65 27Z" fill="var(--ed-paper)"/>
   <path d="M274 199v44l75 34v-43Z" fill="var(--ed-surface)"/>
   <path d="M349 234l65-27 21 21v29l-86 20Z" fill="var(--ed-paper)"/>
   <path d="M401 218l14-6 14 17v12l-28 6Z" fill="var(--ed-blue)" stroke="none"/>
   <path d="m291 216 27 12-10 5 10 5-27-12Z" fill="var(--ed-blue)" stroke="none"/>
   <ellipse cx="302" cy="261" rx="10" ry="13" fill="var(--ed-bg)"/><ellipse cx="375" cy="269" rx="10" ry="13" fill="var(--ed-bg)"/><ellipse cx="421" cy="257" rx="9" ry="12" fill="var(--ed-bg)"/>
   <path d="M48 154V94m-19 34 19-44 19 44zm-19 12h38" fill="none"/>
   <path d="M34 79q14-12 28 0M26 69q22-20 44 0" fill="none" stroke="var(--ed-blue)" strokeWidth="3"/>
   <path d="M538 142l17-28 17 28Zm0 10 17-28 17 28Zm17 0v30" fill="var(--ed-surface)"/>
  </g>
  <g fill="currentColor" fontFamily="Inter,Arial,sans-serif" fontSize="11" letterSpacing="2">
   <text x="48" y="142">MARKET SIGNALS</text><text x="450" y="148">GLOBAL NETWORK</text>
   <text x="40" y="506">01 / RESEARCH</text><text x="235" y="506">02 / COMMERCE</text><text x="444" y="506">03 / LOGISTICS</text>
  </g>
 </svg>;
}
