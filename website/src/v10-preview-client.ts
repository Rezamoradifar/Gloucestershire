import {getAddress} from 'ethers';
import {signWorkspaceMessage} from './support-sign-in';
import type {PanelActivityStatus} from './v3-panel-activity';
export const V10_PREVIEW_VAULT='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7';
type Receipt=PanelActivityStatus&{scope:'preview-access';financialWrites:false;earningsEnabled:false};
export function v10PreviewActivity(vault:string,wallet:string){
 const member=getAddress(wallet);
 if(getAddress(vault)!==V10_PREVIEW_VAULT)throw Error('V10 preview vault mismatch.');
 async function request<T>(route:string,method='GET',body?:unknown):Promise<T>{
  const response=await fetch('/api/v10/preview-activity/'+route.replace(/^activity\//,''),{
   method,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
   headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw Error(typeof result?.error==='string'?result.error:'V10 preview access unavailable.');
  if(result?.version!==1||result?.chainId!==97||result?.vault!==V10_PREVIEW_VAULT||result?.scope!=='preview-access'||result?.financialWrites!==false||result?.earningsEnabled!==false)
   throw Error('V10 preview identity could not be verified.');
  return result as T;
 }
 function receipt(v:Receipt){
  const time=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
  if(v.wallet!==member||!time(v.checkedAt)||(v.activatedAt===null?v.activeUntil!==null:
    !time(v.activatedAt)||v.activatedAt>v.checkedAt||v.activeUntil!==v.activatedAt+86400)||
    v.active!==(v.activeUntil!==null&&v.checkedAt<v.activeUntil))throw Error('V10 preview receipt could not be verified.');
  return v;
 }
 return {async read(){return receipt(await request<Receipt>('status?wallet='+member));},async activate(valid:()=>boolean){
  const result=receipt(await signWorkspaceMessage<Receipt>('preview-activity',member,V10_PREVIEW_VAULT,97,valid,request));
  if(!result.active)throw Error('Preview activation was not confirmed.');return result;
 }};
}
