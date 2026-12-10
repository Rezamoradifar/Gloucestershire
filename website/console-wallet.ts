import type {Eip1193Provider} from 'ethers';
type Provider=Eip1193Provider&{on?:(event:string,listener:()=>void)=>unknown;removeListener?:(event:string,listener:()=>void)=>unknown;disconnect?:()=>Promise<void>};
export async function connectMigrationWallet(kind:'injected'|'walletconnect'):Promise<Provider>{
 if(kind==='injected'){
  const w=window as typeof window&{safepalProvider?:Provider;ethereum?:Provider&{providers?:Array<Provider&{isSafePal?:boolean}>}};
  const provider=[w.safepalProvider,...(w.ethereum?.providers||[]).filter(p=>p.isSafePal),w.ethereum].find(p=>typeof p?.request==='function');
  if(!provider)throw Error('No browser wallet detected. Choose WalletConnect or open this page in your wallet browser.');
  await provider.request({method:'eth_requestAccounts'});return provider;
 }
 throw Error('WalletConnect QR is unavailable in the recovery preview.');
}
