// Deterministic compile only; no signing or network calls.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import solc from 'solc';
import {keccak256} from 'ethers';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export function compilePublicTestVault(){
 if(!solc.version().startsWith('0.8.30+commit.73712a01.'))throw Error('PINNED_SOLC_REQUIRED');
 const file='contracts/v3/PublicTestTokenVault.sol';
 const input={language:'Solidity',sources:{[file]:{content:fs.readFileSync(path.join(root,file),'utf8')}},
  settings:{optimizer:{enabled:true,runs:200},evmVersion:'shanghai',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
 const resolved={};
 const out=JSON.parse(solc.compile(JSON.stringify(input),{import:p=>{
  if(!p.startsWith('@openzeppelin/contracts/'))return {error:'Unexpected import'};
  const content=fs.readFileSync(path.join(root,'node_modules',p),'utf8');resolved[p]={content};return {contents:content};
 }}));
 const errors=(out.errors??[]).filter(e=>e.severity==='error');if(errors.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'));
 const a=out.contracts[file].PublicTestTokenVault;
 const bytecode='0x'+a.evm.bytecode.object,runtime='0x'+a.evm.deployedBytecode.object;
 return {version:1,chainId:97,name:'PublicTestTokenVault',compiler:solc.version(),abi:a.abi,bytecode,runtimeHash:keccak256(runtime),creationHash:keccak256(bytecode),
  token:'0x000Cdf5F6E3B4761721a5F76205bAE6c8523Ab89',tokenRuntimeHash:'0xbf2b1d4facfd078c696c0b96e69c3956fc1bd4530d18f4097996aba8f4051561',standardInput:{...input,sources:{...input.sources,...resolved}}};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const {standardInput,...a}=compilePublicTestVault();
 const dir=path.join(root,'website/src/generated');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'public-test-vault.json'),JSON.stringify(a,null,2)+'\n');
 const out=path.join(root,'artifacts/PublicTestTokenVault');
 fs.mkdirSync(out,{recursive:true});
 fs.writeFileSync(path.join(out,'standard-input.json'),JSON.stringify(standardInput,null,2)+'\n');
 console.log('PUBLIC_TEST_VAULT_COMPILED',a.runtimeHash,a.creationHash);
}
