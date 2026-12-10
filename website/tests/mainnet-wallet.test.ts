import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const address='0x1111111111111111111111111111111111111111';
const target='0x2222222222222222222222222222222222222222';
let wallet:typeof import('../src/wallet')|undefined;
beforeEach(()=>{
 vi.resetModules();vi.clearAllMocks();wallet=undefined;
 vi.stubEnv('VITE_CHAIN_ID','56');vi.stubEnv('VITE_VAULT_ADDRESS',target);vi.stubEnv('VITE_WALLETCONNECT_PROJECT_ID','1'.repeat(32));
 vi.stubGlobal('window',{location:{origin:'https://globaldroptrade.com'}});

});
afterEach(async()=>{await wallet?.wallets.disconnect();vi.unstubAllGlobals();vi.unstubAllEnvs();});

describe('BNB mainnet wallet configuration',()=>{
 it('preserves verified runtime chain configuration while the QR SDK is disabled',async()=>{
  vi.stubEnv('VITE_CHAIN_ID','');vi.stubEnv('VITE_VAULT_ADDRESS','');
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({version:1,chainId:56,vaultAddress:target})));
  const config=await import('../src/config');await config.loadRuntimeConfig();
  expect(config.chainId).toBe(56);expect(config.chainName).toBe('BNB Smart Chain');
  wallet=await import('../src/wallet');
  expect(wallet.walletConnectReady).toBe(false);
  await expect(wallet.wallets.connect('walletconnect')).rejects.toThrow('temporarily unavailable');
  expect(()=>config.acceptPublicConfig({chainId:97,vaultAddress:target})).toThrow('different contracts');
 });
 it('adds and selects only mainnet in the SafePal browser when that network is missing',async()=>{
  const request=vi.fn().mockResolvedValue([address]);vi.stubGlobal('window',{safepalProvider:{request}});
  wallet=await import('../src/wallet');await wallet.wallets.connect('injected');request.mockClear();request.mockRejectedValueOnce({code:4902});
  await wallet.switchWalletNetwork();
  expect(request.mock.calls.map(([call])=>call.method)).toEqual(['wallet_switchEthereumChain','wallet_addEthereumChain','wallet_switchEthereumChain']);
  expect(request.mock.calls.every(([call])=>call.params[0].chainId==='0x38')).toBe(true);
  expect(request.mock.calls[1][0].params[0]).toMatchObject({chainName:'BNB Smart Chain',nativeCurrency:{name:'BNB',symbol:'BNB',decimals:18},rpcUrls:['https://bsc-dataseed.bnbchain.org'],blockExplorerUrls:['https://bscscan.com']});
 });
 it('rejects a testnet wallet before requesting a mainnet signer or contract read',async()=>{
  const request=vi.fn(async({method}:{method:string})=>method==='eth_chainId'?'0x61':[address]);vi.stubGlobal('window',{safepalProvider:{request}});
  wallet=await import('../src/wallet');await wallet.wallets.connect('injected');request.mockClear();
  const {session}=await import('../src/chain');await expect(session(address)).rejects.toThrow('different network');
  expect(request).toHaveBeenCalledExactlyOnceWith({method:'eth_chainId'});
 });
});
