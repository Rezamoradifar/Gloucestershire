// Independent V3 BNB TESTNET chain adapter. V2 stays installed and untouched.
// A V3 wallet or balance is NEVER shown until an operator-pinned public
// deployment has been verified against its actual on-chain runtime bytecode.
// No default/fabricated V3 address, old V2 state, mainnet, or demo balances.
import {BrowserProvider,Contract,FetchRequest,JsonRpcProvider,getAddress,
 isAddress,keccak256,toQuantity,ZeroAddress,type Eip1193Provider} from 'ethers';
import {V3_HOURLY_TEST,V3_TEST_TOKEN,V3_TESTNET_CHAIN_ID,v3ParseReleaseConfig,
 type V3SiteReleaseConfig} from './v3-site-config';
import type {V3ClaimLedger,V3ClaimPosition} from './v3-claim-balance';
import {v3PageRange} from './v3-pagination';
import {readGroupAddresses,readV3NetworkPreview,type V3NetworkPreview} from './v3-network-preview';
import {readWalletSelection} from './wallet-read';
import {readUnifiedPositionPage,readUnifiedWithdrawalPages,MAX_UNIFIED_WITHDRAWAL_LOTS,
 type UnifiedBookReader,type UnifiedPositionPage,type UnifiedVaultReader} from './v3-unified-position';

export const V3_EXPLORER='https://testnet.bscscan.com';
const V3_EXPECTED_MANAGER=getAddress('0x5bC282A45A8a1d7D9b915f04fC1D4031156d7632');
const V3_EXPECTED_FEE_RECEIVER=getAddress('0x74015dedf36677485793f1714ec7bd4893907b26');
export const V3_DEPOSIT_FEE_1=getAddress('0x7037cc199499d7a3431285a01e435454eae51265');
export const V3_DEPOSIT_FEE_2=getAddress('0x5bc282a45a8a1d7d9b915f04fc1d4031156d7632');
export const V3_OPERATIONS=getAddress('0x8c4ac9b009808a0b49ba77b58e3871e7cdba463c');
export const V3_ABI=[
 'function asset() view returns(address)',
 'function ACCRUAL_PERIOD() view returns(uint256)',
 'function CYCLE_VOLUME() view returns(uint256)',
 'function CYCLE_REWARD() view returns(uint256)',
 'function cycleProgress(address,uint256) view returns(uint256 stage,uint256 preparedUsd,uint256 cursor,uint256 branches)',
 'function cyclePreview(address,uint256) view returns(bool eligible,uint256 volumeUsd,uint256 rewardUsd,uint256[] consume)',
 'function prepareNetworkCycle(uint256,uint256,uint256)',
 'function claimNetworkCycles(uint256,uint256,uint8)',
 'function fundPlanReserve(uint256)',
 'event PlanReserveFunded(address indexed funder,uint256 amount)',
 'event CyclePrepared(address indexed user,uint256 indexed group,uint256 cycle,uint256 preparedUsd,uint256 cursor)',
 'event CycleEarned(address indexed user,uint256 indexed group,uint256 cycle,uint256 volumeUsd,uint256 rewardUsd)',
 'function SINGLE_CAPITAL_VERSION() view returns(uint256)','function AUTO_REWARD_GROUP_VERSION() view returns(uint256)',
 'function BPS() view returns(uint256)',
 'function PROFIT_WITHDRAWAL_CAP_BPS() view returns(uint256)',
 'function planWithdrawalBps(uint256 tier) view returns(uint16)',
 'function PROFIT_FEE_BPS() view returns(uint256)',
 'function PRINCIPAL_PENALTY_BPS() view returns(uint256)',
 'function feeReceiver() view returns(address)',
 'function reinvestmentBook() view returns(address)',
 'function networkPlan() view returns(address)',
 'function vault() view returns(address)',
 'function reinvestmentPositionPlusOne(address) view returns(uint256)',
 'function FEE_WALLET_1() view returns(address)',
 'function FEE_WALLET_2() view returns(address)',
 'function OPERATIONS_WALLET() view returns(address)',
 'function DEPOSIT_FEE_EACH_BPS() view returns(uint256)',
 'function paused() view returns(bool)',
 'function users(address) view returns(address referrer,bool registered,bool suspended,bool vipKyc,uint64 lastCheckIn,uint64 nextRequestAt,bool pendingRequest,uint256 capital,uint256 originalDeposits,uint256 reinvestments,uint256 referralAvailable,uint256 referralReserved,uint256 cumulativeReferral)',
 'function isEligible(address) view returns(bool)',
 'function nextAccrual(address,uint256) view returns(uint256 due,uint16 bps,uint8 tier)',
 'function tierOf(address) view returns(uint8)',
 'function referralBps(uint8,uint8) pure returns(uint16)','function currentReferralBps(address,uint8) view returns(uint16)',
 'function dailyBps(uint8) view returns(uint16)',
 'function effectiveDailyBps(address) view returns(uint16)',
 'function qualifiedDirects(address) view returns(uint256)',
 'function qualifiedVolume(address,uint8) view returns(uint256)',
 'function upgradeTerms(uint8) view returns(uint256 target,uint256 directs,uint16 maximumBps)',
 'function networkAvailable(address) view returns(uint256)',
 'function networkReserved(address) view returns(uint256)',
 'function cumulativeNetwork(address) view returns(uint256)',
 'function networkBranchCount(address) view returns(uint256)',
 'function networkBranch(address,uint256) view returns(address)',
 'function branchVolumeUsd(address,address) view returns(uint256)',
 'function groupedBranch(address,address) view returns(bool)',
 'function rewardGroupCount(address) view returns(uint256)',
 'function rewardProgress(address,uint256) view returns(uint8 stage,uint256 preparedUsd,uint256 cursor,uint256 branches)',
 'function rewardGroup(address,uint256) view returns(tuple(address[] branches,uint256[] consumedUsd,uint8 stage,uint256 preparedUsd,uint256 cursor))',
 'function rewardStage(uint256) pure returns(uint256 volumeUsd,uint256 rewardUsd)',
 'function rewardPreview(address,uint256) view returns(bool eligible,uint256 volumeUsd,uint256 rewardUsd,uint256[] consume)',
 'function principalLiability() view returns(uint256)',
 'function profitLiability() view returns(uint256)',
 'function reservedForPayout() view returns(uint256)',
 'function principalEscrowed() view returns(uint256)',
 'function profitWithdrawalCap(address) view returns(uint256)',
 'function claimableDaily(address,uint256) view returns(uint256)',
 'function claimableCompound(address,uint256) view returns(uint256)',
 'function positionCount(address) view returns(uint256)',
 'function positionOf(address,uint256) view returns(tuple(uint256 principal,uint256 compoundedBasis,uint256 availableProfit,uint256 reservedProfit,uint256 reservedPrincipal,uint256 cumulativeDaily,uint256 cumulativeCompound,uint64 openedAt,uint64 lastAccruedAt,bool fromReinvestment))',
 'function withdrawalCount() view returns(uint256)',
 'function withdrawalOf(uint256) view returns(tuple(address beneficiary,uint256 positionId,uint256 gross,uint256 fee,uint64 requestedAt,uint8 status,uint8 kind))',
 'function userWithdrawalCount(address) view returns(uint256)',
 'function userWithdrawalId(address,uint256) view returns(uint256)',
 'function memberCount() view returns(uint256)',
 'function memberAt(uint256) view returns(address)',
 'function MANAGER_ROLE() view returns(bytes32)',
 'function FUNDER_ROLE() view returns(bytes32)',
 'function GUARDIAN_ROLE() view returns(bytes32)',
 'function setSuspended(address member,bool suspended)',
 'function hasRole(bytes32,address) view returns(bool)',
 'function cashStatus() view returns(uint256 cash,uint256 principal,uint256 accruedProfit,uint256 escrowedCash,uint256 totalCashShortfall)',
 'function register(address)',
 'function setVipKyc(address member,bool approved)',
 'function checkIn()',
 'function checkInAndAccrue(uint256[])',
 'function deposit(uint256,address)',
 'function reinvest(uint256,uint256)',
 'function reinvestAccountEarnings(tuple(uint256 positionId,uint256 amount,uint256 start,uint256 limit)[] pages,uint256 referral,uint256 network)',
 'function reinvestMany(tuple(uint256 positionId,uint256 amount,uint256 start,uint256 limit)[])',
 'function withdrawalAllocation(uint256) view returns(uint256 personal,uint256 referral,uint256 network,uint256 principal)',
 'function requestAccountWithdrawal((uint256 personal,uint256 referral,uint256 network,uint256 principal),uint256,uint256)',
 'event AccountWithdrawalAllocated(uint256 indexed id,address indexed user,uint256 personal,uint256 referral,uint256 network,uint256 principal)',
 'function requestProfit(uint256,uint256)',
 'function requestProfitFromPage(uint256,uint256,uint256,uint256)',
 'function requestReferral(uint256)',
 'function requestNetworkReward(uint256)',
 'function createRewardGroup(address[])',
 'function addRewardBranches(uint256,address[])',
 'function prepareNetworkReward(uint256,uint8,uint256)',
 'function claimNetworkRewards(uint256,uint8,uint8)',
 'function requestPrincipal(uint256,uint256)',
 'function requestPrincipalFromPage(uint256,uint256,uint256,uint256)',
 'function cancelWithdrawal(uint256)',
 'function approveWithdrawal(uint256)',
 'function rejectWithdrawal(uint256)',
 'function reserveExistingCash(uint256)',
 'function fundWithdrawal(uint256)',
 'function payWithdrawal(uint256)',
 'event DailyClaimAccrued(address indexed user,uint256 indexed positionId,uint256 personal,uint256 compounded,uint256 total,uint256 at)',
 'event DepositRouted(address indexed user,uint256 indexed positionId,uint256 amount,uint256 fee1,uint256 fee2,uint256 operations)',
 'event ReferralClaimAccrued(address indexed upline,address indexed source,uint8 level,uint256 amount)',
 'event NetworkClaimAccrued(address indexed user,uint256 indexed group,uint256 amount,uint8 stages)',
 'event AccountEarningsReinvested(address indexed user,uint256 indexed positionId,uint256 personal,uint256 referral,uint256 network,uint256 total)',
 'event ProfitReinvested(address indexed user,uint256 indexed fromPosition,uint256 newPositionId,uint256 amount)',
 'event CheckIn(address indexed user,uint256 at)',
 'event ServerActivityRevoked(address indexed user,uint256 at)',
 'event StatusChanged(address indexed user,bool suspended)',
 'event NetworkVolumeQueued(uint256 indexed job,address indexed source,uint256 usd)',
 'event RewardGroupCreated(address indexed user,uint256 indexed group,address[] branches)',
 'event RewardBranchesAdded(address indexed user,uint256 indexed group,address[] branches)',
 'event NetworkRewardPrepared(address indexed user,uint256 indexed group,uint8 stage,uint256 preparedUsd,uint256 cursor)',
 'event NetworkRewardEarned(address indexed user,uint256 indexed group,uint8 stage,uint256 volumeUsd,uint256 rewardUsd)',
 'event WithdrawalRequested(uint256 indexed id,address indexed user,uint8 kind,uint256 gross,uint256 fee)',
 'event WithdrawalApproved(uint256 indexed id,address indexed manager)',
 'event WithdrawalReleased(uint256 indexed id,uint8 status)',
 'event WithdrawalEscrowFunded(uint256 indexed id,address indexed funder,uint256 gross)',
 'event WithdrawalExistingCashReserved(uint256 indexed id,uint256 gross)',
 'event WithdrawalPaid(uint256 indexed id,address indexed beneficiary,uint256 net,uint256 fee)'
];
export const V3_UNIFIED_BOOK_ABI=[
 'function PERIOD() view returns(uint256)',
 'function vault() view returns(address)',
 'function position(address) view returns(uint256 principal,uint256 reservedPrincipal,uint256 daily,uint256 compound,uint256 basis,uint256 reservedProfit,uint256 cumulativeDaily,uint256 cumulativeCompound,uint256 lots)',
 'function lot(address,uint256) view returns(tuple(uint256 principal,uint256 reservedPrincipal,uint256 daily,uint256 compound,uint256 basis,uint256 reservedProfit,uint64 openedAt,uint64 lastAccruedAt))'
];
export const V3_TEST_TOKEN_ABI=[
 'function balanceOf(address) view returns(uint256)',
 'function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)',
 'function decimals() view returns(uint8)'
];
const endpoints=[
 'https://bsc-testnet-dataseed.bnbchain.org',
 'https://bnb-testnet.api.onfinality.io/public',
 'https://bsc-prebsc-dataseed.bnbchain.org',
 'https://bsc-testnet-rpc.publicnode.com'
] as const;
export const V3_INDEPENDENT_READER_COUNT=endpoints.length;
const rpcRequestTimeoutMs=8_000;
// Verification reads several dependent rounds, including an anchor recheck.
const verificationTimeoutMs=60_000;
// Verification and all fallback attempts share one dashboard refresh budget.
// Individual read failures can retry, but cannot restart this clock.
const accountSnapshotTimeoutMs=120_000;
const withTimeout=<T,>(promise:Promise<T>,milliseconds:number,code='V3_RPC_TIMEOUT')=>Promise.race([
 promise,new Promise<T>((_,reject)=>{
  const timer=setTimeout(()=>reject(Error(code)),milliseconds);
  void promise.finally(()=>clearTimeout(timer)).catch(()=>{});
 })
]);
const remainingTimeout=(limit:number,deadlineAt?:number)=>{
 if(deadlineAt===undefined)return limit;
 const remaining=deadlineAt-Date.now();
 if(remaining<=0)throw Error('V3_ACCOUNT_READ_TIMEOUT');
 return Math.min(limit,remaining);
};
export const v3ReleaseConfig:V3SiteReleaseConfig|null=v3ParseReleaseConfig({
 address:import.meta.env.VITE_V3_CONTRACT_ADDRESS,
 runtimeHash:import.meta.env.VITE_V3_RUNTIME_HASH,
 deploymentTx:import.meta.env.VITE_V3_DEPLOYMENT_TX,
 unifiedMode:import.meta.env.VITE_V3_UNIFIED_MODE,
 book:import.meta.env.VITE_V3_UNIFIED_BOOK,
 bookRuntimeHash:import.meta.env.VITE_V3_UNIFIED_BOOK_HASH,
 network:import.meta.env.VITE_V3_UNIFIED_NETWORK,
 networkRuntimeHash:import.meta.env.VITE_V3_UNIFIED_NETWORK_HASH,
 keeper:import.meta.env.VITE_V3_UNIFIED_KEEPER
});
export type V3WalletPosition=V3ClaimPosition&{
 openedAt:number;lastAccruedAt:number;reservedPrincipal:bigint;
 fromReinvestment:boolean;compoundedBasis:bigint
};
export type V3Withdrawal={
 id:number;beneficiary:string;positionId:number;gross:bigint;fee:bigint;
 requestedAt:number;status:number;kind:number;allocation?:{personal:bigint;referral:bigint;network:bigint;principal:bigint}
};
export type V3NetworkBranch={address:string;volume:bigint;grouped:boolean};
export type V3NetworkGroup={id:number;stage:number;prepared:bigint;branches:number;target:bigint;reward:bigint;preview:V3NetworkPreview|null;branchAddresses?:string[]};
export type V3Snapshot={
 wallet:string;block:number;asOf:number;hash:string;observedAtMs?:number;registered:boolean;
 suspended:boolean;vipKyc:boolean;eligible:boolean;
 referrer:string;lastCheckIn:number;nextRequestAt:number;
 pendingWithdrawal:boolean;capital:bigint;originalDeposits:bigint;
 reinvestments:bigint;referralAvailable:bigint;referralReserved:bigint;cumulativeReferral:bigint;
 tier:number;dailyRateBps:number;paused:boolean;canManage:boolean;canFund:boolean;
 qualifiedDirects:number;qualifiedVolume:bigint;requiredDirects:number;requiredVolume:bigint;maximumRateBps:number;
 networkAvailable:bigint;networkReserved:bigint;cumulativeNetwork:bigint;
 networkBranches:V3NetworkBranch[];networkBranchCount:number;
 networkGroups:V3NetworkGroup[];networkGroupCount:number;networkLoaded:boolean;networkLoadError?:true;
 networkBranchPage:number;networkGroupPage:number;
 positions:V3WalletPosition[];withdrawals:V3Withdrawal[];
 unifiedPage?:UnifiedPositionPage|null;
 singleCapital?:true;dailyPlan?:true;baseProfitReferrals?:true;manualReinvest?:true;uplineRates?:true;accountReinvest?:true;portfolio?:true;planPortfolio?:true;serverActivation?:true;serverPolicy?:true;earningsCapBps?:number;
 unifiedWithdrawalPages?:UnifiedPositionPage[];
 withdrawalCoverageError?:string;
 withdrawalPage?:UnifiedPositionPage;
 withdrawCount:number;memberCount:number;totalWithdrawalCount:number;
 walletTestTokenBalance:bigint;allowance:bigint;gasWei:bigint;
 keeper?:{operator:string;gasWei:bigint|null};
 ledger:V3ClaimLedger;
};
export function verifiedPortfolioCapBps(rate:bigint,basis:bigint,cap:bigint){
 if(rate<0n||rate>10000n||basis<0n||cap!==basis*rate/10000n)
  throw Error('The earnings withdrawal percentage does not match the verified contract cap.');
 return Number(rate);
}
const toSafeCount=(raw:bigint,label:string)=>{
 const n=Number(raw);
 if(!Number.isSafeInteger(n)||n<0||n>1000000)throw Error('Invalid V3 '+label+' index.');
 return n;
};
export async function v3ReadSession(walletProvider:Eip1193Provider,wallet:string,
 config:V3SiteReleaseConfig|null=v3ReleaseConfig,requireIndependent=false,startReader=0,deadlineAt?:number,minimumBlock=0){
 if(!Number.isInteger(startReader)||startReader<0||startReader>endpoints.length)throw Error('Invalid V3 reader index.');
 if(deadlineAt!==undefined&&!Number.isFinite(deadlineAt))throw Error('Invalid V3 account read deadline.');
 if(!config)throw Error('The V3 testnet contract has not been deployed and verified for this site.');
 if(!isAddress(wallet))throw Error('Connect a valid testnet wallet.');
 wallet=getAddress(wallet);
 const selectionTimeout=remainingTimeout(rpcRequestTimeoutMs,deadlineAt);
 const selection=readWalletSelection(walletProvider);
 const {chainId:chain,accounts}=await (deadlineAt===undefined?selection:
  withTimeout(selection,selectionTimeout,'V3_ACCOUNT_READ_TIMEOUT'));
 if(Number(BigInt(String(chain)))!==V3_TESTNET_CHAIN_ID||
  !Array.isArray(accounts)||!accounts.some(a=>typeof a==='string'&&a.toLowerCase()===wallet.toLowerCase()))
  throw Error('Select the same connected wallet on BNB Testnet (chain 97).');
 const verify=async(provider:JsonRpcProvider|BrowserProvider,checkChain:boolean)=>{
  const [chainId,height]=await Promise.all([
   checkChain?provider.send('eth_chainId',[]):chain,provider.getBlockNumber()
  ]);
  if(Number(BigInt(String(chainId)))!==97)throw Error('V3 source returned a different chain.');
  if(height<4||height-3<minimumBlock)throw Error('The confirmed BNB Testnet block is behind the transaction receipt.');
  const observedAtMs=Date.now();
  const [block,code,receipt]=await Promise.all([
   provider.getBlock(height-3),provider.getCode(config.address,'latest'),
   provider.getTransactionReceipt(config.deploymentTx)
  ]);
  if(!block||!block.hash||code==='0x'||keccak256(code).toLowerCase()!==config.runtimeHash||
   !receipt||receipt.status!==1||receipt.blockNumber>block.number||
   !receipt.contractAddress||getAddress(receipt.contractAddress)!==config.address)
   throw Error('V3 runtime, confirmed deployment transaction or BNB Testnet block mismatched.');
  const vault=new Contract(config.address,V3_ABI,provider);
  const options={blockTag:block.number};
  const [asset,fees,managerRole,depositFee1,depositFee2,operations,depositBps]=await Promise.all([
   vault.asset(options),vault.feeReceiver(options),vault.MANAGER_ROLE(options),
   vault.FEE_WALLET_1(options),vault.FEE_WALLET_2(options),
   vault.OPERATIONS_WALLET(options),vault.DEPOSIT_FEE_EACH_BPS(options)
  ]);
  const daily=config.unified?.dailyPlan===true;
  if(config.unified&&(daily===V3_HOURLY_TEST))throw Error('The configured test period does not match the unified release.');
  const [adminAllowed,period,singleCapitalVersion]=await Promise.all([
   vault.hasRole(managerRole,V3_EXPECTED_MANAGER,options),
   (V3_HOURLY_TEST||daily)?vault.ACCRUAL_PERIOD(options):null,
   config.unified?.singleCapital?vault.SINGLE_CAPITAL_VERSION(options):null
  ]);
  if(getAddress(asset)!==V3_TEST_TOKEN||
    getAddress(fees)!==V3_EXPECTED_FEE_RECEIVER||!adminAllowed||
    getAddress(depositFee1)!==V3_DEPOSIT_FEE_1||getAddress(depositFee2)!==V3_DEPOSIT_FEE_2||
    getAddress(operations)!==V3_OPERATIONS||BigInt(depositBps)!==1000n)
   throw Error('V3 asset, routing destinations, fees or manager role was not verified.');
  // Never show an accelerated clock against the existing 24-hour contract.
  if((V3_HOURLY_TEST||daily)&&BigInt(period)!==(daily?86400n:3600n))
   throw Error('The test contract accrual period was not verified.');
  let network=vault,book:Contract|null=null;
  if(config.unified){
   const expectedVersion=config.unified.serverPolicy?10n:config.unified.serverActivation?9n:config.unified.planPortfolio?8n:config.unified.portfolio?7n:config.unified.accountReinvest?6n:config.unified.uplineRates?5n:config.unified.manualReinvest?4n:daily?2n:config.unified.baseProfitReferrals?3n:1n;
   if(config.unified.singleCapital&&BigInt(singleCapitalVersion)!==expectedVersion)
    throw Error('The verified contract does not support a single investment account.');
   const [bookAddress,networkAddress,bookCode,networkCode]=await Promise.all([
    vault.reinvestmentBook(options),vault.networkPlan(options),
    provider.getCode(config.unified.book,block.number),provider.getCode(config.unified.network,block.number)
   ]);
   if(getAddress(bookAddress)!==config.unified.book||getAddress(networkAddress)!==config.unified.network||
      bookCode==='0x'||networkCode==='0x'||keccak256(bookCode).toLowerCase()!==config.unified.bookRuntimeHash||
      keccak256(networkCode).toLowerCase()!==config.unified.networkRuntimeHash)
    throw Error('The unified testnet components do not match the pinned deployment.');
   book=new Contract(config.unified.book,V3_UNIFIED_BOOK_ABI,provider);
   network=new Contract(config.unified.network,V3_ABI,provider);
   if(config.unified.manualReinvest){
    const [fee,principalFee,groupVersion]=await Promise.all([vault.PROFIT_FEE_BPS(options),
     vault.PRINCIPAL_PENALTY_BPS(options),network.AUTO_REWARD_GROUP_VERSION(options)]);
    if(fee!==200n||principalFee!==3000n||groupVersion!==1n)throw Error('The manual reinvestment terms could not be verified.');
   }
   if(daily){
    const [bookPeriod,volume,reward]=await Promise.all([book.PERIOD(options),network.CYCLE_VOLUME(options),network.CYCLE_REWARD(options)]);
    if(bookPeriod!==86400n||volume!==500n*10n**18n||reward!==35n*10n**18n)throw Error('The daily test plan terms could not be verified.');
   }
   const [bookVault,networkVault]=await Promise.all([book.vault(options),network.vault(options)]);
   if(getAddress(bookVault)!==config.address||getAddress(networkVault)!==config.address)
    throw Error('The unified components are not bound to this testnet vault.');
  }
  const canonical=await provider.getBlock(block.number);
  if(!canonical?.hash||canonical.hash.toLowerCase()!==block.hash.toLowerCase())
   throw Error('The verified V3 block changed.');
  return {provider,vault,network,book,options,block,config,observedAtMs,deploymentBlock:receipt.blockNumber};
 };
 // Try independent sources sequentially; retain the successful provider only
 // for the scoped read, so its connection is not destroyed prematurely.
 for(let index=startReader;index<endpoints.length;index++){
  const timeout=remainingTimeout(verificationTimeoutMs,deadlineAt);
  const request=new FetchRequest(endpoints[index]);request.timeout=rpcRequestTimeoutMs;
  const provider=new JsonRpcProvider(request,97,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});
  try{
   const session=await withTimeout(verify(provider,true),timeout);
   remainingTimeout(verificationTimeoutMs,deadlineAt);
   return {...session,readerIndex:index};
  }
  catch{provider.destroy();}
 }
 const timeout=remainingTimeout(verificationTimeoutMs,deadlineAt);
 if(requireIndependent)throw Error('An independently verified V3 BNB Testnet RPC is unavailable. Check transaction history before retrying.');
 const browser=new BrowserProvider(walletProvider,undefined,{cacheTimeout:-1});
 try{
  const session=await withTimeout(verify(browser,false),timeout);
  remainingTimeout(verificationTimeoutMs,deadlineAt);
  return {...session,readerIndex:endpoints.length};
 }
 catch{
  browser.destroy();
  remainingTimeout(verificationTimeoutMs,deadlineAt);
  throw Error('Verified V3 BNB Testnet reads unavailable. No financial values will be shown; retry.');
 }
}
export async function readV3Snapshot(walletProvider:Eip1193Provider,wallet:string,
 config:V3SiteReleaseConfig|null=v3ReleaseConfig,
 networkPage:{branches:number;groups:number}|null=null,unifiedPageStart=0,withdrawalCoverage=false,minimumBlock=0):Promise<V3Snapshot>{
 // Verification can succeed before an RPC starts throttling account reads.
 // Retry the complete snapshot on the next independently verified source. Each
 // attempt gets its own confirmed block; partial balances are never combined.
 const deadlineAt=Date.now()+accountSnapshotTimeoutMs;
 let startReader=0;
 while(startReader<=endpoints.length){
  const session=await v3ReadSession(walletProvider,wallet,config,Boolean(config?.unified),startReader,deadlineAt,minimumBlock);
  try{
   const timeout=remainingTimeout(accountSnapshotTimeoutMs,deadlineAt);
   const result=await withTimeout(
    readVerifiedV3Snapshot(session,wallet,config!,networkPage,unifiedPageStart,withdrawalCoverage),
    timeout,'V3_ACCOUNT_READ_TIMEOUT');
   remainingTimeout(accountSnapshotTimeoutMs,deadlineAt);
   return result;
  }
  catch(error){
   startReader=session.readerIndex+1;
   if(startReader>endpoints.length||(config?.unified&&startReader===endpoints.length))throw error;
  }finally{session.provider.destroy();}
 }
 throw Error('Verified V3 account reads unavailable. Retry using a healthy BNB Testnet RPC.');
}
async function readNetworkGroups(network:Contract,wallet:string,options:{blockTag:number},page:{branches:number;groups:number},daily:boolean,automatic:boolean){
 const [rawBranches,rawGroups]=await Promise.all([network.networkBranchCount(wallet,options),network.rewardGroupCount(wallet,options)]);
 const branchCount=toSafeCount(rawBranches,'network branch');
 const groupCount=toSafeCount(rawGroups,'network group');
 const branchRange=v3PageRange(branchCount,page.branches,20);
 const groupRange=v3PageRange(groupCount,page.groups,20);
 const networkBranches:V3NetworkBranch[]=[];
 // Keep public RPC concurrency bounded while reading the extra assignment flag.
 for(let start=0;start<branchRange.length;start+=5){
  const count=Math.min(5,branchRange.length-start);
  const page=await Promise.all(Array.from({length:count},async(_,offset)=>{
   const address=getAddress(await network.networkBranch(wallet,branchRange.start+start+offset,options));
   const [volume,grouped]=await Promise.all([
    network.branchVolumeUsd(wallet,address,options),network.groupedBranch(wallet,address,options)
   ]);
   return {address,volume:BigInt(volume),grouped:Boolean(grouped)};
  }));
  networkBranches.push(...page);
 }
 const networkGroups:V3NetworkGroup[]=[];
 for(let start=0;start<groupRange.length;start+=5){
  const count=Math.min(5,groupRange.length-start);
  const page=await Promise.all(Array.from({length:count},async(_,offset)=>{
   const id=groupRange.start+start+offset;
   const progress=daily?await network.cycleProgress(wallet,id,options):await network.rewardProgress(wallet,id,options);
   const stage=Number(progress.stage);
   if(!Number.isSafeInteger(stage)||stage<0||(!daily&&stage>14))throw Error('Invalid V3 network stage.');
   const terms=daily?{volumeUsd:500n*10n**18n,rewardUsd:35n*10n**18n}:stage<14?await network.rewardStage(stage,options):null;
   const branches=toSafeCount(progress.branches,'group branch');
   const target=terms?BigInt(terms.volumeUsd):0n,reward=terms?BigInt(terms.rewardUsd):0n;
   const prepared=BigInt(progress.preparedUsd);
   if(prepared<0n||prepared>target)throw Error('Invalid prepared group volume.');
   const [preview,branchAddresses]=await Promise.all([
    readV3NetworkPreview(network,wallet,id,branches,target,reward,options,daily,prepared),
    automatic&&id===groupCount-1?readGroupAddresses(network,wallet,id,stage,branches,prepared,options):undefined
   ]);
   return {id,stage,prepared,branches,target,reward,preview,branchAddresses};
  }));
  networkGroups.push(...page);
 }
 return {networkBranches,networkGroups,branchCount,groupCount,branchPage:branchRange.page,groupPage:groupRange.page};
}

async function readVerifiedV3Snapshot(session:Awaited<ReturnType<typeof v3ReadSession>>,wallet:string,
 config:V3SiteReleaseConfig,networkPage:{branches:number;groups:number}|null,
 unifiedPageStart:number,withdrawalCoverage:boolean):Promise<V3Snapshot>{
 const {vault,network,book,provider,options,block}=session;
 wallet=getAddress(wallet);
 const [user,eligible,nPosition,nWithdraw,tWithdraw,nMember,cap,paused,managerRole,funderRole,cashStatus]=await Promise.all([
  vault.users(wallet,options),vault.isEligible(wallet,options),
  vault.positionCount(wallet,options),vault.userWithdrawalCount(wallet,options),
  vault.withdrawalCount(options),vault.memberCount(options),
  vault.profitWithdrawalCap(wallet,options),vault.paused(options),
  vault.MANAGER_ROLE(options),vault.FUNDER_ROLE(options),vault.cashStatus(options)
 ]);
 const [canManage,canFund,tier,tokenBalance,allowance,gasWei,netAvailable,netReserved,netCumulative,rawDirects,keeperGasWei]=await Promise.all([
  vault.hasRole(managerRole,wallet,options),
  vault.hasRole(funderRole,wallet,options),
  vault.tierOf(wallet,options),
  new Contract(V3_TEST_TOKEN,V3_TEST_TOKEN_ABI,provider).balanceOf(wallet,options),
  new Contract(V3_TEST_TOKEN,V3_TEST_TOKEN_ABI,provider).allowance(wallet,config!.address,options),
  provider.getBalance(wallet,block.number),vault.networkAvailable(wallet,options),
  vault.networkReserved(wallet,options),vault.cumulativeNetwork(wallet,options),
  network.qualifiedDirects(wallet,options),
  config!.unified?.keeper?provider.getBalance(config!.unified.keeper,block.number).catch(()=>null):null
 ]);
 const groups=networkPage?await readNetworkGroups(network,wallet,options,networkPage,Boolean(config.unified?.dailyPlan),Boolean(config.unified?.manualReinvest)).catch(()=>null):null;
 const count=toSafeCount(nPosition,'position');
 if(count>100)throw Error('V3 account has more than 100 positions; load a verified paginated indexer before displaying incomplete claims.');
 const positions=await Promise.all(Array.from({length:count},async(_,id)=>{
  const [p,daily,compound]=await Promise.all([
   vault.positionOf(wallet,id,options),
   vault.claimableDaily(wallet,id,options),
   vault.claimableCompound(wallet,id,options)
  ]);
  return {
   id,principal:BigInt(p.principal),compoundedBasis:BigInt(p.compoundedBasis),
   availableProfit:BigInt(p.availableProfit),
   availableDaily:BigInt(daily),availableCompound:BigInt(compound),
   reservedProfit:BigInt(p.reservedProfit),
   reservedPrincipal:BigInt(p.reservedPrincipal),
   cumulativeDaily:BigInt(p.cumulativeDaily),cumulativeCompound:BigInt(p.cumulativeCompound),
   openedAt:Number(p.openedAt),lastAccruedAt:Number(p.lastAccruedAt),
   fromReinvestment:Boolean(p.fromReinvestment)
  } as V3WalletPosition;
 }));
 let unifiedPage:UnifiedPositionPage|null=null;
 let unifiedWithdrawalPages:UnifiedPositionPage[]|undefined;
 let withdrawalCoverageError:string|undefined;
 if(config!.unified){
  if(!book)throw Error('The verified reinvestment book is unavailable.');
  const plusOne=toSafeCount(await vault.reinvestmentPositionPlusOne(wallet,options),'unified position');
  const flagged=positions.filter(position=>position.fromReinvestment);
  if((plusOne===0&&flagged.length!==0)||(plusOne!==0&&
      (plusOne>positions.length||flagged.length!==1||flagged[0].id!==plusOne-1)))
   throw Error('The verified unified position index is inconsistent.');
  if(config!.unified.singleCapital&&(count>1||plusOne!==count||
     (positions[0]?.principal??0n)!==BigInt(user.capital)))
   throw Error('The verified single investment account does not reconcile.');
  if(plusOne!==0){
   unifiedPage=await readUnifiedPositionPage(vault as unknown as UnifiedVaultReader,
    book as unknown as UnifiedBookReader,wallet,plusOne-1,block.number,block.timestamp,unifiedPageStart,withdrawalCoverage&&config!.unified.singleCapital?16:8,config!.unified.dailyPlan?86400:3600);
   if(withdrawalCoverage&&unifiedPage.totalLots<=MAX_UNIFIED_WITHDRAWAL_LOTS){
    try{unifiedWithdrawalPages=await readUnifiedWithdrawalPages(vault as unknown as UnifiedVaultReader,
     book as unknown as UnifiedBookReader,unifiedPage);}
    catch{withdrawalCoverageError='Withdrawal addition records are unavailable. Refresh to retry.';}
   }
  }
 }
 const withdrawCount=toSafeCount(nWithdraw,'withdrawal');
 const withdrawalIds=await Promise.all(Array.from({length:Math.min(20,withdrawCount)},(_,i)=>
  vault.userWithdrawalId(wallet,withdrawCount-1-i,options) as Promise<bigint>));
 const withdrawals=await Promise.all(withdrawalIds.map(async id=>{
  const w=await vault.withdrawalOf(id,options);
  return {
   id:toSafeCount(id,'withdrawal ID'),beneficiary:getAddress(w.beneficiary),
   positionId:toSafeCount(w.positionId,'withdrawal position'),gross:BigInt(w.gross),
   fee:BigInt(w.fee),requestedAt:Number(w.requestedAt),status:Number(w.status),
   kind:Number(w.kind)
  } as V3Withdrawal;
 }));
 const ledger:V3ClaimLedger={
  chainId:97,runtimeVerified:true,block:block.number,
  registered:Boolean(user.registered),suspended:Boolean(user.suspended),paused:Boolean(paused),
  pendingWithdrawal:Boolean(user.pendingRequest),
  asOf:block.timestamp,nextRequestAt:Number(user.nextRequestAt),
  requestCap:BigInt(cap),referralAvailable:BigInt(user.referralAvailable),referralReserved:BigInt(user.referralReserved),
  networkAvailable:BigInt(netAvailable),networkReserved:BigInt(netReserved),
  principalLiability:BigInt(cashStatus.principal),
  profitLiability:BigInt(cashStatus.accruedProfit),
  cash:BigInt(cashStatus.cash),escrow:BigInt(cashStatus.escrowedCash),
  positions
 };
 const t=Number(tier);
 if(t<0||t>4)throw Error('Unknown verified V3 tier');
 const [rate,eligibleVolume,terms,capRate]=await Promise.all([
  vault.effectiveDailyBps(wallet,options),network.qualifiedVolume(wallet,t,options),vault.upgradeTerms(t,options),
  config.unified?.planPortfolio?vault.planWithdrawalBps(t,options):
   config.unified?.portfolio?vault.PROFIT_WITHDRAWAL_CAP_BPS(options):null
 ]);
 const earningsCapBps=capRate===null?undefined:verifiedPortfolioCapBps(BigInt(capRate),BigInt(user.originalDeposits)+BigInt(user.reinvestments),BigInt(cap));
 const dailyRateBps=Number(rate);
 if(![50,70,90,100,110,120,130,150,180,200].includes(dailyRateBps))
  throw Error('V3 deployed daily rate differs from the reviewed test contract.');
 if(config!.unified){
  const canonical=await provider.send('eth_getBlockByNumber',[toQuantity(block.number),false]) as {hash?:unknown}|null;
  if(!canonical||typeof canonical.hash!=='string'||canonical.hash.toLowerCase()!==block.hash!.toLowerCase())
   throw Error('The confirmed unified account block changed.');
 }
 return {
  wallet,block:block.number,asOf:block.timestamp,hash:block.hash!,observedAtMs:session.observedAtMs,
  registered:Boolean(user.registered),suspended:Boolean(user.suspended),
  vipKyc:Boolean(user.vipKyc),eligible:Boolean(eligible),
  referrer:getAddress(user.referrer),lastCheckIn:Number(user.lastCheckIn),
  nextRequestAt:Number(user.nextRequestAt),pendingWithdrawal:Boolean(user.pendingRequest),
  capital:BigInt(user.capital),originalDeposits:BigInt(user.originalDeposits),
  reinvestments:BigInt(user.reinvestments),
  referralAvailable:BigInt(user.referralAvailable),
  referralReserved:BigInt(user.referralReserved),cumulativeReferral:BigInt(user.cumulativeReferral),
  tier:t,dailyRateBps,paused:Boolean(paused),
  qualifiedDirects:toSafeCount(rawDirects,'qualified directs'),qualifiedVolume:BigInt(eligibleVolume),
  requiredDirects:toSafeCount(terms.directs,'required directs'),requiredVolume:BigInt(terms.target),
  maximumRateBps:Number(terms.maximumBps),networkAvailable:BigInt(netAvailable),
  networkReserved:BigInt(netReserved),cumulativeNetwork:BigInt(netCumulative),
  networkBranches:groups?.networkBranches??[],networkBranchCount:groups?.branchCount??0,
  networkGroups:groups?.networkGroups??[],networkGroupCount:groups?.groupCount??0,networkLoaded:Boolean(groups),
  ...(networkPage&&!groups?{networkLoadError:true as const}:{}),
  networkBranchPage:groups?.branchPage??0,networkGroupPage:groups?.groupPage??0,
  canManage:Boolean(canManage),canFund:Boolean(canFund),
  positions,withdrawals,...(config!.unified?{unifiedPage,unifiedWithdrawalPages,withdrawalCoverageError,
   withdrawalPage:withdrawalCoverage&&unifiedPage&&unifiedPage.totalLots>MAX_UNIFIED_WITHDRAWAL_LOTS?unifiedPage:undefined,
   singleCapital:config!.unified.singleCapital,dailyPlan:config!.unified.dailyPlan,baseProfitReferrals:config!.unified.baseProfitReferrals,manualReinvest:config!.unified.manualReinvest,uplineRates:config!.unified.uplineRates,accountReinvest:config!.unified.accountReinvest,portfolio:config!.unified.portfolio,
   planPortfolio:config.unified.planPortfolio,serverActivation:config.unified.serverActivation,serverPolicy:config.unified.serverPolicy,earningsCapBps}:{}),withdrawCount,memberCount:toSafeCount(nMember,'member'),
  totalWithdrawalCount:toSafeCount(tWithdraw,'global withdrawal'),
  walletTestTokenBalance:BigInt(tokenBalance),allowance:BigInt(allowance),
  ...(config!.unified?.keeper?{keeper:{operator:config!.unified.keeper,gasWei:keeperGasWei}}:{}),
  gasWei:BigInt(gasWei),ledger
 };
}
