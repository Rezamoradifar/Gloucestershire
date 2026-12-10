// Presentation-only V10 palette. Map former green/teal UI paint to blue,
// including inherited styles and positive statuses. Keep neutral, red and
// warning colors, text labels, financial values and behavior unchanged.
import type {Plugin} from 'postcss';

function blueRGB(r:number,g:number,b:number):[number,number,number]|null{
 const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
 if(delta===0)return null;
 const h=60*((max===r?((g-b)/delta+6)%6:max===g?(b-r)/delta+2:(r-g)/delta+4));
 if(h<65||h>200)return null;
 // Preserve channel extrema and the alpha channel, but change hue to 218°.
 return [min,Math.round(min+delta*(240-218)/60),max];
}
const hex=/(^|[^\w-])#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![\w-])/gi;
const rgb=/\b(rgba?)\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(\s*,\s*[\d.]+%?)?\s*\)/gi;
const modernRGB=/\b(rgb|rgba)\(\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(\s*\/\s*[\d.]+%?)?\s*\)/gi;
const hsl=/\b(hsla?)\(\s*(-?[\d.]+)(deg)?(?=[\s,])/gi;
const named=/(?<![\w-])(?:green|lime|limegreen|seagreen|springgreen|teal|forestgreen|darkgreen|palegreen|lightgreen|mediumseagreen|mediumspringgreen|darkseagreen|chartreuse|yellowgreen|greenyellow|olivedrab|olive)(?![\w-])/gi;
export function bluePalette(value:string):string{
 // Do not change asset URLs, quoted strings, or identifiers.
 return value.split(/(url\([^)]*\)|"[^"]*"|'[^']*')/gi).map((part,i)=>{
  if(i%2)return part;
  return part.replace(hex,(whole,prefix:string,digits:string)=>{
   const full=digits.length<=4?digits.split('').map(x=>x+x).join(''):digits;
   const mapped=blueRGB(...[0,2,4].map(n=>parseInt(full.slice(n,n+2),16)) as [number,number,number]);
   return mapped?prefix+'#'+mapped.map(n=>n.toString(16).padStart(2,'0')).join('')+full.slice(6):whole;
  }).replace(rgb,(whole,fn:string,r:string,g:string,b:string,a:string|undefined)=>{
   const channels=[Number(r),Number(g),Number(b)] as [number,number,number];
   if(channels.some(n=>n>255))return whole;
   const mapped=blueRGB(...channels);
   return mapped?fn+'('+mapped.join(',')+(a??'')+')':whole;
  }).replace(modernRGB,(whole,fn:string,r:string,g:string,b:string,a:string|undefined)=>{
   const channels=[Number(r),Number(g),Number(b)] as [number,number,number];
   if(channels.some(n=>n>255))return whole;
   const mapped=blueRGB(...channels);
   return mapped?fn+'('+mapped.join(' ')+(a??'')+')':whole;
  }).replace(hsl,(whole,fn:string,hue:string,deg:string|undefined)=>{
   const h=((Number(hue)%360)+360)%360;
   return h>=65&&h<=200?fn+'(218'+(deg??''):whole;
  }).replace(named,word=>word.toLowerCase()==='teal'?'#22568a':'#2764bf');
 }).join('');
}
export const bluePalettePlugin:Plugin={postcssPlugin:'global-v10-blue-palette',Once(root){
 root.walkDecls(decl=>{decl.value=bluePalette(decl.value);});
}};
