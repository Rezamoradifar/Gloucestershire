// The public TestMocks.sol:MockToken Sourcify exact match on chain 97 used solc
// 0.8.30+commit.73712a01. The historical artifacts/MockToken.json at
// 12de0606aaf2d3a047db53ebfe50aefe66a9efa1 matches the recompiled runtime.
// The only immutable is decimals = 18, 32 bytes at offset 821.
// https://sourcify.dev/server/v2/contract/97/0x000Cdf5F6E3B4761721a5F76205bAE6c8523Ab89?fields=runtimeBytecode,deployment,compilation
// Creation transaction: 0xe7d76ad2ad26e450db365fd4f532f07edc113f711a3d6c5323434c348bab472c
export const UNIFIED_TOKEN = '0x000Cdf5F6E3B4761721a5F76205bAE6c8523Ab89';
export const UNIFIED_TOKEN_RUNTIME_HASH = '0xbf2b1d4facfd078c696c0b96e69c3956fc1bd4530d18f4097996aba8f4051561';

// Solidity source at 8e8fd210ae7e33f8345a32cace551cef0d2c79ae. Includes
// the pinned manager, test token and fee receiver constructor arguments.
export const UNIFIED_INITCODE_HASH = '0x31c92f6efd0b21c271977758e9f59407dcbba1eeb88874603d10329acf2d8670';
export const UNIFIED_DEPLOYER = '0xCf6Eb63ba4D2174CA2759eff57a720a54416b71d';
export const UNIFIED_MANAGER = '0x5bC282A45A8a1d7D9b915f04fC1D4031156d7632';
export const UNIFIED_FEE_RECEIVER = '0x74015deDF36677485793f1714Ec7bD4893907b26';

export const UNIFIED_PROFILE = Object.freeze({
 status:'VERIFIED_UNIFIED_TESTNET_ONLY', mode:'unified-testnet', route:'/unified-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-unified-testnet',
 gasKey:'/etc/globaldroptrade/v3-unified-keeper-testnet-gas-only.key',
 timer:'global-v3-unified-keeper-testnet.timer', initcodeHash:UNIFIED_INITCODE_HASH
});
export const SINGLE_CAPITAL_PROFILE = Object.freeze({
 status:'VERIFIED_SINGLE_CAPITAL_TESTNET_ONLY', mode:'single-capital-testnet', route:'/single-capital-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-single-capital-testnet',
 gasKey:'/etc/globaldroptrade/v3-single-capital-keeper-testnet-gas-only.key',
 timer:'global-v3-single-capital-keeper-testnet.timer',
 // compileSingleCapitalTestnet() with the reviewed test constructor inputs above.
 initcodeHash:'0xff83d9ff867e0c683d44ad1949cbf430871f612c232ef2a881ec9d24ac548c5b'
});

export const DAILY_CAPITAL_PROFILE = Object.freeze({
 status:'VERIFIED_DAILY_CAPITAL_TESTNET_ONLY', mode:'daily-capital-testnet', route:'/daily-capital-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-daily-capital-testnet',
 gasKey:'/etc/globaldroptrade/v3-daily-capital-keeper-testnet-gas-only.key',
 timer:'global-v3-daily-capital-keeper-testnet.timer',
 initcodeHash:'0x0ea45b0a8db193a745cb7ac79a30698bfc9c65d5806d049d04a23a790c96db00'
});

export const REFERRAL_PROFIT_PROFILE = Object.freeze({
 status:'VERIFIED_REFERRAL_PROFIT_TESTNET_ONLY', mode:'referral-profit-testnet', route:'/referral-profit-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-referral-profit-testnet',
 gasKey:'/etc/globaldroptrade/v3-referral-profit-keeper-testnet-gas-only.key',
 timer:'global-v3-referral-profit-keeper-testnet.timer',
 initcodeHash:'0x460436d40acf99db439a1fe592ae6ccf26d6eca7a04c934122f77e39e2ecf05f'
});

export const MANUAL_REINVEST_PROFILE = Object.freeze({
 status:'VERIFIED_MANUAL_REINVEST_TESTNET_ONLY', mode:'manual-reinvest-testnet', route:'/manual-reinvest-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-manual-reinvest-testnet',
 gasKey:'/etc/globaldroptrade/v3-manual-reinvest-keeper-testnet-gas-only.key',
 timer:'global-v3-manual-reinvest-keeper-testnet.timer',
 initcodeHash:'0xf79ccaf9274da7d2a04039ab85a17053be3ef6207da2296a7fac722ad9af0b8a'
});

export const UPLINE_RATES_PROFILE = Object.freeze({
 status:'VERIFIED_UPLINE_RATES_TESTNET_ONLY', mode:'upline-rates-testnet', route:'/upline-rates-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-upline-rates-testnet',
 gasKey:'/etc/globaldroptrade/v3-upline-rates-keeper-testnet-gas-only.key',
 timer:'global-v3-upline-rates-keeper-testnet.timer',
 initcodeHash:'0x8e89c48076c1b1e7c9bcdde76f37eda12efe5534183e34d97592f32e92b7590a'
});

export const ACCOUNT_REINVEST_PROFILE = Object.freeze({
 status:'VERIFIED_ACCOUNT_REINVEST_TESTNET_ONLY', mode:'account-reinvest-testnet', route:'/account-reinvest-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-account-reinvest-testnet',
 gasKey:'/etc/globaldroptrade/v3-account-reinvest-keeper-testnet-gas-only.key',
 timer:'global-v3-account-reinvest-keeper-testnet.timer',
 initcodeHash:'0xbf92c75741fffe3f2d5df3efc4d36ea168824f3f4c2c9c46e9b7fe68ff3b2d03'
});

export const PORTFOLIO_PROFILE = Object.freeze({
 status:'VERIFIED_PORTFOLIO_TESTNET_ONLY', mode:'portfolio-testnet', route:'/portfolio-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-portfolio-testnet',
 gasKey:'/etc/globaldroptrade/v3-portfolio-keeper-testnet-gas-only.key',
 timer:'global-v3-portfolio-keeper-testnet.timer',
 initcodeHash:'0x97e0a2fe523e1924f84f0d3e1a1651d2d030a1a60db3dc60ee3b0e71a9c27579'
});

// V8 keeps its own proof, keeper and route. Existing V7 accounts remain on V7.
export const PLAN_PORTFOLIO_PROFILE = Object.freeze({
 status:'VERIFIED_PLAN_PORTFOLIO_TESTNET_ONLY', mode:'plan-portfolio-testnet', route:'/plan-portfolio-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-plan-portfolio-testnet',
 gasKey:'/etc/globaldroptrade/v3-plan-portfolio-keeper-testnet-gas-only.key',
 timer:'global-v3-plan-portfolio-keeper-testnet.timer',
 initcodeHash:'0x1cd7c82eebb3927cd8f83757d7013525d15406242bf53c328a1bf2bbbf9ba2a6'
});

export const SERVER_ACTIVATION_PROFILE = Object.freeze({
 status:'VERIFIED_SERVER_ACTIVATION_TESTNET_ONLY', mode:'server-activation-testnet', route:'/server-activation-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-server-activation-testnet',
 gasKey:'/etc/globaldroptrade/v3-server-activation-keeper-testnet-gas-only.key',
 timer:'global-v3-server-activation-keeper-testnet.timer',
 initcodeHash:'0x3b26ad0c1d65d473a787b3c974a43bfa09e42b8f409475546e77132d1b6033bc'
});

export const SERVER_POLICY_PROFILE = Object.freeze({
 status:'VERIFIED_SERVER_POLICY_TESTNET_ONLY', mode:'server-policy-testnet', route:'/server-policy-test/',
 stateDirectory:'/var/lib/globaldroptrade/v3-server-policy-testnet',
 gasKey:'/etc/globaldroptrade/v3-server-policy-keeper-testnet-gas-only.key',
 timer:'global-v3-server-policy-keeper-testnet.timer',
 initcodeHash:'0x3277be91323a803f673f5f87c7f01e0791961f1fd3aaa2e3a98be91c0314f6a8'
});

export function unifiedProfileForFlag(flag) {
 if(flag==='--server-policy')return SERVER_POLICY_PROFILE;
 if(flag==='--server-activation')return SERVER_ACTIVATION_PROFILE;
 if(flag==='--plan-portfolio')return PLAN_PORTFOLIO_PROFILE;
 if(flag==='--portfolio')return PORTFOLIO_PROFILE;
 if(flag==='--account-reinvest')return ACCOUNT_REINVEST_PROFILE;
 if(flag==='--upline-rates')return UPLINE_RATES_PROFILE;
 if(flag===undefined)return UNIFIED_PROFILE;
 if(flag==='--manual-reinvest')return MANUAL_REINVEST_PROFILE;
 if(flag==='--referral-profit')return REFERRAL_PROFIT_PROFILE;
 if(flag==='--daily-capital')return DAILY_CAPITAL_PROFILE;
 if(flag==='--single-capital')return SINGLE_CAPITAL_PROFILE;
 throw Error('UNIFIED_RELEASE_PROFILE_INVALID');
}
