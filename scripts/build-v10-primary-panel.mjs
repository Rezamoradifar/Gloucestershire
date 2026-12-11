import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {SERVER_POLICY_PROFILE,UNIFIED_TOKEN} from './v3-unified-release-pins.mjs';

const [reportFile,keeper]=process.argv.slice(2);
const report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
const p=report.proofCandidate;
if(report.status!=='PUBLIC_TESTNET_RELEASE_VERIFIED_READ_ONLY'||p?.status!==SERVER_POLICY_PROFILE.status||
 p.chainId!==97||p.token!==UNIFIED_TOKEN||p.vault!=='0x1177E8725b8F233F5dAB6D60c0393dC49938eAF7'||
 p.deploymentTx!=='0x79d83b28fc505c65c4a38b891b7ecb70f289f8113fe95a64684700ecdb10216d'||
 keeper!=='0x8C1991557A8C314E121F3964994A4931d293462A')throw Error('Verified V10 release required');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('VITE_')));
Object.assign(env,{VITE_V3_PRIMARY_DASHBOARD:'verified-testnet',VITE_V3_HOURLY_TEST:'isolated-1h',
 VITE_V3_LANDING_AT_ROOT:'true',VITE_V3_UNIFIED_MODE:SERVER_POLICY_PROFILE.mode,
 VITE_V3_UNIFIED_PRIMARY:SERVER_POLICY_PROFILE.mode,VITE_V3_UNIFIED_WALLET_ACTIONS:'verified-isolated-testnet',
 VITE_V3_CONTRACT_ADDRESS:p.vault,VITE_V3_RUNTIME_HASH:p.vaultRuntimeHash,VITE_V3_DEPLOYMENT_TX:p.deploymentTx,
 VITE_V3_UNIFIED_BOOK:p.book,VITE_V3_UNIFIED_BOOK_HASH:p.bookRuntimeHash,VITE_V3_UNIFIED_NETWORK:p.network,
 VITE_V3_UNIFIED_NETWORK_HASH:p.networkRuntimeHash,VITE_V3_UNIFIED_KEEPER:keeper});
if(process.env.GLOBAL_EXISTING_WALLETCONNECT_ID){
 if(!/^[a-f0-9]{32}$/.test(process.env.GLOBAL_EXISTING_WALLETCONNECT_ID))throw Error('Invalid WalletConnect project ID');
 env.VITE_WALLETCONNECT_PROJECT_ID=process.env.GLOBAL_EXISTING_WALLETCONNECT_ID;
}
const result=spawnSync('npm',['run','build','--prefix','website'],{env,stdio:'inherit'});
if(result.status!==0)process.exit(result.status||1);
