import {getAddress} from 'ethers';
import {signWorkspaceMessage} from './support-sign-in';
import type {SupportClient} from './v3-support';

export type PanelActivityStatus={
 version:1;chainId:97;vault:string;wallet:string;activatedAt:number|null;activeUntil:number|null;checkedAt:number;active:boolean;
};

export function portfolioActivity(vault:string,wallet:string,request:SupportClient['request'],serverPolicy=false){
 const address=getAddress(vault),member=getAddress(wallet);
 function receipt(value:PanelActivityStatus){
  const validTime=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
  if(value?.version!==1||value.chainId!==97||value.vault!==address||value.wallet!==member||!validTime(value.checkedAt)||
     (value.activatedAt===null?value.activeUntil!==null:
      !validTime(value.activatedAt)||value.activatedAt>value.checkedAt||value.activeUntil!==value.activatedAt+86400)||
     value.active!==(value.activeUntil!==null&&value.checkedAt<value.activeUntil)){
   throw Error('Activity could not be verified for this wallet and portfolio.');
  }
  return value;
 }
 return {
  async read(){return receipt(await request<PanelActivityStatus>('activity/status?wallet='+member));},
  async activate(valid:()=>boolean){
   const purpose=serverPolicy?'server-activity':'activity';
   const result=receipt(await signWorkspaceMessage<PanelActivityStatus>(purpose,member,address,97,valid,request));
   if(!result.active)throw Error('The activity service did not confirm activation. Check your status.');
   return result;
  }
 };
}
export type PanelActivityClient=ReturnType<typeof portfolioActivity>;
