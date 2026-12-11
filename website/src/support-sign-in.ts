import {BrowserProvider,isAddress} from 'ethers';
import {getWalletProvider} from './wallet';
import {readWalletSelection} from './wallet-read';

type AuthRequest = <T>(route:string, method:string, body:unknown)=>Promise<T>;

type WalletPurpose='support'|'activity'|'server-activity'|'preview-activity';

export async function signWorkspaceMessage<T>(purpose:WalletPurpose,who:string,contract:string,chainId:number,valid:()=>boolean,request:AuthRequest):Promise<T>{
 const activity=purpose!=='support';
 if(!isAddress(who))throw Error('Connect a valid wallet.');
 const wallet=getWalletProvider();if(!wallet)throw Error('Connect a wallet before signing in.');
 const check=async()=>{
  if(!valid()||wallet!==getWalletProvider())throw Error('Wallet context changed.');
  const {chainId:chain,accounts}=await readWalletSelection(wallet);
  if(!valid()||wallet!==getWalletProvider()||Number(chain)!==chainId||!Array.isArray(accounts)||
    accounts[0]?.toLowerCase()!==who.toLowerCase())
   throw Error('Connect the same wallet on BNB Testnet (97).');
 };
 await check();
 const challenge=await request<{nonce:string;message:string}>(activity?'activity/challenge':'challenge','POST',{wallet:who});
 const origin=window.location.origin;
 const allowed=[origin];
 if(origin==='https://www.globaldroptrade.online')allowed.push('https://globaldroptrade.online');
 if(origin==='https://www.globaldroptrade.com')allowed.push('https://globaldroptrade.com');
 if(origin==='https://globaldroptrade.com')allowed.push('https://www.globaldroptrade.com');
 const lines=challenge.message?.split('\n');
 if(!/^[a-f0-9]{48}$/.test(challenge.nonce)||lines?.length!==8||
  lines[0]!==(purpose==='preview-activity'?'GlobalDropTrade 24-hour preview access':activity?'GlobalDropTrade 24-hour account activity':'GlobalDropTrade support sign-in')||!lines[1]?.startsWith('Origin: ')||
  !allowed.includes(lines[1].slice(8))||lines[2]!=='Chain: '+chainId||
  lines[3]?.toLowerCase()!=='Contract: '.concat(contract).toLowerCase()||
  lines[4]?.toLowerCase()!=='Wallet: '.concat(who).toLowerCase()||
  lines[5]!=='Nonce: '+challenge.nonce||!lines[6]?.startsWith('Expires: ')||
  !Number.isFinite(Date.parse(lines[6].slice(9)))||Date.parse(lines[6].slice(9))<=Date.now()||
  (activity&&Date.parse(lines[6].slice(9))>Date.now()+360000)||
  lines[7]!==(purpose==='preview-activity'?'Activate my V10 testnet preview access for 24 hours. No earnings, network fee, transaction or token approval.':activity?purpose==='server-activity'?
   'Activate my test earnings activity for 24 hours. No network fee, transaction or token approval.':
   'Activate my account panel for 24 hours. No network fee, transaction or token approval.':
   'This signature authenticates support access only. It does not authorize a transaction.'))
  throw Error((activity?'Activity':'Support')+' challenge does not match this wallet and workspace.');
 const provider=new BrowserProvider(wallet);
 try{
  await check();
  const signer=await provider.getSigner(who);
  await check();
  if(Date.parse(lines[6].slice(9))<=Date.now())throw Error('Signing request expired. Please try again.');
  const signature=await signer.signMessage(challenge.message);
  await check();
  if(Date.parse(lines[6].slice(9))<=Date.now())throw Error('Signing request expired. Please try again.');
  const result=await request<T>(activity?'activity/activate':'session','POST',{nonce:challenge.nonce,signature});
  await check();return result;
 }finally{provider.destroy();}
}

export async function signInSupport(who:string,contract:string,chainId:number,valid:()=>boolean,request:AuthRequest):Promise<string>{
 const result=await signWorkspaceMessage<{token:string;wallet:string}>('support',who,contract,chainId,valid,request);
 if(!/^[a-f0-9]{64}$/.test(result.token)||result.wallet?.toLowerCase()!==who.toLowerCase())throw Error('Invalid support session.');
 return result.token;
}
