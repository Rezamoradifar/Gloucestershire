import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {getAddress, ZeroAddress} from 'ethers';

import {PORTFOLIO_PROFILE,SERVER_POLICY_PROFILE,UNIFIED_PROFILE} from './v3-unified-release-pins.mjs';

export function siteWorkerSource(siteSha,profile) {
  const portfolioSiteOnly=process.env.GLOBAL_V3_PRIMARY_SITE_ONLY==='1';
  const resumePolicySite=process.env.GLOBAL_V3_SERVER_POLICY_RESUME_SITE==='1';
  if (!portfolioSiteOnly&&!resumePolicySite) return siteSha;
  if (portfolioSiteOnly&&profile!==PORTFOLIO_PROFILE) throw Error('GLOBAL_PRIMARY_SITE_ONLY_PROFILE_INVALID');
  if (resumePolicySite&&profile!==SERVER_POLICY_PROFILE) throw Error('UNIFIED_SITE_ONLY_PROFILE_INVALID');
  // Read the commit header directly so this works with a shallow checkout.
  const header = execFileSync('git', ['cat-file','commit',siteSha], {encoding:'utf8'}).split('\n\n',1)[0];
  const parents = [...header.matchAll(/^parent ([0-9a-f]{40})$/gm)];
  if (parents.length !== 1)
    throw Error(portfolioSiteOnly?'GLOBAL_PRIMARY_SITE_ONLY_PARENT_INVALID':'UNIFIED_SITE_ONLY_PARENT_INVALID');
  return parents[0][1];
}

export function checkWorkerIdentity(ready, {sha, digest, vault}) {
  if (ready?.chainId !== 97 || ready.sourceSha !== sha || ready.proofSha256 !== digest ||
      getAddress(ready.vault) !== getAddress(vault) || getAddress(ready.operator) === ZeroAddress) {
    throw Error('UNIFIED_SITE_WORKER_IDENTITY_MISMATCH');
  }
  if (ready.gasReady !== undefined && typeof ready.gasReady !== 'boolean')
    throw Error('UNIFIED_SITE_WORKER_GAS_STATUS_INVALID');
}

export function verifyActiveWorker(expected,profile=UNIFIED_PROFILE) {
  const readyFile=path.join(profile.stateDirectory,'worker-ready.json');
  if (fs.realpathSync(readyFile) !== readyFile) throw Error('UNIFIED_SITE_WORKER_READY_FILE_INVALID');
  const fd = fs.openSync(readyFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let ready;
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.uid !== 0 || (st.mode & 0o077) || st.size === 0 || st.size > 8192) {
      throw Error('UNIFIED_SITE_WORKER_READY_FILE_INVALID');
    }
    ready=JSON.parse(fs.readFileSync(fd, 'utf8'));
    checkWorkerIdentity(ready, expected);
  } finally {
    fs.closeSync(fd);
  }
  if (ready.gasReady === false && profile === UNIFIED_PROFILE)
    throw Error('UNIFIED_SITE_WORKER_NEEDS_TEST_GAS');
  if(profile===SERVER_POLICY_PROFILE&&(ready.gasReady!==true||ready.roleReady!==true))
    throw Error('UNIFIED_SITE_POLICY_KEEPER_NOT_READY');
  execFileSync('systemctl', ['is-active', '--quiet', profile.timer], {stdio: 'ignore'});
  return ready;
}
