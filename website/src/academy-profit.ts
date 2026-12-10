export const costFields=[['product','Product cost'],['shipping','Shipping'],['fees','Channel & payment fees'],['ads','Advertising'],['returns','Expected returns / refunds'],['duties','Unrecoverable duties / taxes'],['overhead','Allocated overhead']] as const;
export type CostKey=typeof costFields[number][0];
export type Scenario={sale:string}&Record<CostKey,string>;
export const example:Scenario={sale:'80',product:'32',shipping:'8',fees:'7',ads:'12',returns:'4',duties:'3',overhead:'2'};
export function cents(input:string):number|null{
 if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(input))return null;
 const [d,f='']=input.split('.');return Number(d)*100+Number(f.padEnd(2,'0'));
}
export function commerceScenario(s:Scenario){
 const sale=cents(s.sale),costs=costFields.map(([key])=>cents(s[key]));
 if(sale===null||costs.some(v=>v===null))return null;
 const total=costs.reduce<number>((sum,v)=>sum+(v??0),0),net=sale-total;
 return {sale,total,net,margin:sale===0?null:net/sale*100,breakEvenAds:sale-(total-(cents(s.ads)??0))};
}
