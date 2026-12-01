import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
const proxy={'/api':{target:'http://127.0.0.1:3115',changeOrigin:false}};
export default defineConfig({plugins:[react(),{name:'portfolio-primary-identity',transformIndexHtml(){
 const mode=process.env.VITE_V3_UNIFIED_PRIMARY,vault=process.env.VITE_V3_CONTRACT_ADDRESS;
 if(mode==='portfolio-testnet' && process.env.VITE_V3_LANDING_AT_ROOT==='true' && vault && /^0x[0-9a-f]{40}$/i.test(vault)){
  const tags=[{tag:'meta',attrs:{name:'global-portfolio-vault',content:vault},injectTo:'head' as const}];
  const sha=process.env.VITE_V3_SOURCE_SHA;
  if(sha&&/^[0-9a-f]{40}$/.test(sha))tags.push({tag:'meta',attrs:{name:'global-portfolio-release',content:sha},injectTo:'head'});
  return tags;
 }
 return [];
}}],base:'./',esbuild:{charset:'ascii'},server:{proxy},preview:{proxy}});
