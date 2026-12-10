import {useEffect,useRef,useState} from 'react';
import {formatEther,getAddress} from 'ethers';
import {ArrowUpRight,ShieldCheck,Wallet,BookOpen} from 'lucide-react';
import {selectInjectedWalletProvider,type WalletProvider} from './wallet';
import {parseProof,readTestVault,submitTestAction,testAmount,verifyTestProof,walletIdentity,TEST_TOKEN,type VerifiedProof} from './public-test-vault-client';
import './public-test-vault.css';

type Snapshot=Awaited<ReturnType<typeof readTestVault>>;
export default function PublicTestVault({setup=false}:{setup?:boolean}){
 const provider=useRef<WalletProvider|null>(null);
 const [wallet,setWallet]=useState(''),[chain,setChain]=useState(0),[proof,setProof]=useState<VerifiedProof|null>(null);
 const [proofState,setProofState]=useState('Checking independent test vault deployment…');
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [amount,setAmount]=useState('1000'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [tx,setTx]=useState(''),[newAddress,setNewAddress]=useState('');
 const locked=useRef(false);
 useEffect(()=>{let alive=true;
  if(!setup)void (async()=>{try{
   const r=await fetch('/test-token-vault.json',{cache:'no-store',redirect:'error'});
   if(!r.ok)throw Error('Deployment manifest unavailable.');
   const p=parseProof(await r.json());
   if(!p){if(alive)setProofState('Independent test vault not yet deployed. Transactions remain disabled.');return;}
   const verified=await verifyTestProof(p);if(alive){setProof(verified);setProofState('Independent test vault verified by two public RPCs.');}
  }catch{if(alive)setProofState('Test vault verification unavailable. Transactions remain disabled.');}})();
  return()=>{alive=false;};
 },[setup]);
 useEffect(()=>{
  if(!provider.current)return;
  const p=provider.current,changed=()=>{setSnapshot(null);void walletIdentity(p).then(s=>{setWallet(s.wallet);setChain(s.chain);}).catch(()=>{setWallet('');setChain(0);});};
  p.on?.('accountsChanged',changed);p.on?.('chainChanged',changed);p.on?.('disconnect',changed);
  return()=>{p.removeListener?.('accountsChanged',changed);p.removeListener?.('chainChanged',changed);p.removeListener?.('disconnect',changed);};
 },[wallet,chain]);
 async function refresh(){
  if(!proof||!wallet||chain!==97){setSnapshot(null);return;}
  const s=await readTestVault(proof,wallet);
  if(provider.current){const now=await walletIdentity(provider.current);if(now.wallet!==wallet||now.chain!==97){setSnapshot(null);return;}}
  setSnapshot(s);
 }
 useEffect(()=>{setSnapshot(null);if(proof&&wallet&&chain===97)void refresh().catch(()=>setMessage('Confirmed balances unavailable; refresh before any test action.'));},[proof,wallet,chain]);
 async function connect(){
  try{
   const p=selectInjectedWalletProvider(window);if(!p)throw Error('Open this page in a wallet browser supporting BNB Testnet.');
   await p.request({method:'eth_requestAccounts'});provider.current=p;
   const s=await walletIdentity(p);setWallet(s.wallet);setChain(s.chain);setMessage('');
  }catch(e){setMessage(e instanceof Error?e.message:'Wallet connection was cancelled.');}
 }
 async function switchChain(){
  const p=provider.current;if(!p)return;
  try{
   await p.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x61'}]});
   const s=await walletIdentity(p);setWallet(s.wallet);setChain(s.chain);
  }catch{setMessage('Select BNB Smart Chain Testnet (97) manually in the wallet, then reconnect. Never select mainnet.');}
 }
 async function run(op:'approve'|'deposit'|'withdraw'|'revoke'|'mint'|'deploy'){
  if(locked.current||!provider.current||!wallet||chain!==97||(!proof&&op!=='deploy')||(op==='deploy'&&!setup))return;
  locked.current=true;setBusy(true);setTx('');setMessage('Review the exact testnet transaction in your wallet. Reject if anything differs.');
  try{
   const n=op==='deploy'||op==='revoke'?0n:testAmount(amount);
   const p=provider.current;
   const result=await submitTestAction(p,wallet,proof,op,n);
   setTx(result.hash);if(result.address)setNewAddress(getAddress(result.address));
   setMessage('Testnet transaction confirmed. Confirmed reserve data may take a few blocks to update.');
   if(op!=='deploy')await refresh().catch(()=>{setSnapshot(null);});
  }catch(e){setMessage((e as Error)?.message?.slice(0,240)||'Test action rejected.');}
  finally{locked.current=false;setBusy(false);}
 }
 const enabled=Boolean(proof&&wallet&&chain===97&&snapshot?.covered&&!busy);
 const shown=(v:bigint|undefined)=>v===undefined?'Not available':formatEther(v)+' TUSDT';
 return <main className="gdt-page ptv-page" dir="ltr">
  <header className="ptv-top"><a href="#"><ShieldCheck size={23}/> GLOBAL DROP TRADE</a><nav><a href="#dashboard">V10 read-only records</a><a href="#academy"><BookOpen size={16}/> Academy</a></nav></header>
  <div className="ptv-wrap">
   <div className="ptv-kicker">BNB TESTNET / CHAIN ID 97 / INDEPENDENT TEST CONTRACT</div>
   <h1>{setup?'Publish the independent test vault.':'Test your own wallet.'}</h1>
   <p className="ptv-notice">Test USDT (TUSDT) only. These tokens have no monetary value. This separate contract retains your test tokens and returns your own deposited principal. No investment, fees, automatic earnings, network commissions, administrator withdrawal or migration to the original V10. Do not send real USDT, real BNB, or any other asset. Test transactions may use valueless tBNB for gas.</p>
   <section className="ptv-card"><h2><Wallet size={19}/> Wallet connection</h2><p>{wallet?wallet:'No wallet connected'}</p><p>{wallet?'Wallet network: '+chain:'Use a dedicated testnet wallet.'}</p><div className="ptv-actions"><button type="button" disabled={busy} onClick={()=>void connect()}>Connect wallet</button>{wallet&&chain!==97&&<button type="button" disabled={busy} onClick={()=>void switchChain()}>Switch to BNB Testnet</button>}</div></section>
   {setup?<section className="ptv-card"><h2>One-time test-only deployment</h2><p>This creates a new, ownerless test token vault on chain 97. It does not activate the existing V10 or change a public configuration. There is no admin role or profit mechanism. Review the source and verify the deployment receipt before publishing the address.</p><button disabled={busy||!wallet||chain!==97||Boolean(newAddress)} type="button" onClick={()=>void run('deploy')}>Review deployment in wallet</button>
    {newAddress&&<div><h3>Confirmed new contract address</h3><code>{newAddress}</code><p>Send the transaction hash below to the operator to verify the two public RPCs and publish the deployment manifest. No private key or seed phrase is needed.</p></div>}
   </section>:<>
    <section className="ptv-card"><h2>Independent test vault</h2><p role="status">{proofState}</p><p>Test token: <a href={'https://testnet.bscscan.com/token/'+TEST_TOKEN} target="_blank" rel="noopener noreferrer">{TEST_TOKEN} <ArrowUpRight size={14}/></a></p>{proof&&<p>New test vault: <a href={'https://testnet.bscscan.com/address/'+proof.address} target="_blank" rel="noopener noreferrer">{proof.address}</a></p>}
     <div className="ptv-metrics">{[['Wallet test tokens',shown(snapshot?.balance)],['Your recorded principal',shown(snapshot?.principal)],['Verified reserve',shown(snapshot?.cash)],['Total principal claims',shown(snapshot?.claims)],['Your exact allowance',shown(snapshot?.allowance)],['Registration',snapshot?(snapshot.registered?'Registered':'Not registered'):'Not available']].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
     <p>{snapshot?'Confirmed block '+snapshot.block+' | '+(snapshot.covered?'Principal covered':'Insufficient reserve'):'Awaiting verified state'}</p><button disabled={busy||!proof||!wallet||chain!==97} onClick={()=>void refresh().catch(()=>{setSnapshot(null);setMessage('Verified state unavailable.');})}>Refresh confirmed balances</button>
    </section>
    <section className="ptv-card"><h2>Test token exercise</h2><label>Amount (TUSDT, up to 10,000)<input type="text" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
     <p>Request free mock tokens to your own wallet, then approve exactly the amount you wish to deposit, submit the deposit, and return your own principal. Each action requires its own wallet confirmation. No unlimited approval.</p>
     <div className="ptv-actions"><button disabled={!enabled} onClick={()=>void run('mint')}>Request mock tokens</button><button disabled={!enabled||Boolean(snapshot?.allowance)} onClick={()=>void run('approve')}>Approve exact amount</button><button disabled={!enabled||!snapshot?.allowance} onClick={()=>void run('deposit')}>Deposit test tokens</button><button disabled={!enabled||!snapshot?.principal} onClick={()=>void run('withdraw')}>Return own principal</button><button disabled={!proof||!wallet||chain!==97||busy} onClick={()=>void run('revoke')}>Revoke allowance</button></div>
     <p className="ptv-small">The free mock token contract has no monetary value. Registration occurs on the first successful test deposit. No simulated income is credited to the on-chain account.</p>
    </section>
    <section className="ptv-card"><h2>Learn separately from the token exercise</h2><p>Explore hypothetical commercial costs and profits in the Academy. Simulation results cannot become token claims and are not evidence of real commercial performance.</p><a href="#profit-lab">Open educational profit calculator <ArrowUpRight size={15}/></a></section>
   </>}
   <p className="ptv-message" role="status" aria-live="polite">{message}</p>
   {tx&&<section className="ptv-card"><h2>Last confirmed test transaction</h2><a href={'https://testnet.bscscan.com/tx/'+tx} target="_blank" rel="noopener noreferrer">{tx} <ArrowUpRight size={15}/></a></section>}
   <a href="#">Return to Global Drop Trade</a>
  </div>
 </main>;
}
