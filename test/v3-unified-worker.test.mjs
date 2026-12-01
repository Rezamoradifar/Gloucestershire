import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {FetchRequest, toUtf8Bytes} from 'ethers';
import {combinedCycle, initializeWorkerKey, selectWorkerProvider, workerExitCode} from '../scripts/run-v3-unified-worker.mjs';
import {WorkerRpcProvider} from '../scripts/v3-unified-verification-rpc.mjs';

test('worker installation reads verified balance without retaining its RPC', async () => {
  const check = {balance:10n, block:123};
  const result = await selectWorkerProvider('--check', 'proof', 'operator', 'profile', {
    createProvider:() => assert.fail('Installation selected a transaction provider'),
    async readOnly(preferred, phase, verify) {
      assert.equal(preferred, 'https://bsc-testnet-dataseed.bnbchain.org');
      assert.equal(phase, 'worker-check');
      return verify('read-only provider');
    },
    async verifyOperator(...args) {
      assert.deepEqual(args, ['read-only provider', 'proof', 'operator', 'profile']);
      return check;
    }
  });
  assert.deepEqual(result, check);
  assert.equal(result.provider, undefined);
});

test('timer selects one live public provider after completing its pre-signature checks', async () => {
  const opened = [], checked = [], closed = [];
  const result = await selectWorkerProvider('--tick', 'proof', 'operator', 'profile', {
    readOnly:() => assert.fail('A timer attempted to read private RPC settings'),
    createProvider(url, timeout) {
      assert.equal(timeout, 12000);
      opened.push(url);
      return {url, destroy:() => closed.push(url)};
    },
    async verifyOperator(provider, ...args) {
      assert.deepEqual(args, ['proof', 'operator', 'profile']);
      checked.push(provider.url);
      if (checked.length <= 3) throw Object.assign(new Error('throttled'), {code:'SERVER_ERROR', response:{statusCode:429}});
      return {balance:10n, block:123};
    }
  });
  assert.deepEqual(opened, ['https://bsc-testnet-dataseed.bnbchain.org','https://bsc-testnet-rpc.publicnode.com',
    'https://bsc-testnet.bnbchain.org','https://bsc-prebsc-dataseed.bnbchain.org']);
  assert.deepEqual(checked, opened);
  assert.deepEqual(closed, opened.slice(0,-1));
  assert.equal(result.provider.url, opened.at(-1));
  assert.equal(result.balance, 10n);
  result.provider.destroy();
  assert.deepEqual(closed, opened);
});

test('invalid contract proof, paused vault or privileged worker stops timer provider selection', async () => {
  for (const reason of ['UNIFIED_COMPONENT_RUNTIME_MISMATCH','UNIFIED_WORKER_VAULT_PAUSED','UNIFIED_WORKER_PRIVILEGED_OPERATOR']) {
    let calls = 0, closed = 0;
    await assert.rejects(selectWorkerProvider('--tick', {}, 'operator', {}, {
      createProvider() { calls++; return {destroy:() => { closed++; }}; },
      async verifyOperator() { throw Error(reason); }
    }), error => error.message === reason);
    assert.equal(calls, 1);
    assert.equal(closed, 1);
  }
});

test('only exhausted pre-signature transports get the temporary start failure code', async () => {
  let opened = 0, closed = 0;
  await assert.rejects(selectWorkerProvider('--tick', {}, 'operator', {}, {
    createProvider() { opened++; return {destroy:() => { closed++; }}; },
    async verifyOperator() {
      throw Object.assign(Error('upstream request details'), {code:'SERVER_ERROR', response:{statusCode:403}});
    }
  }), error => error.code === 'UNIFIED_WORKER_PREFLIGHT_RPC_UNAVAILABLE' &&
                error.message === 'UNIFIED_WORKER_PREFLIGHT_HTTP_403');
  assert.equal(opened, 4);
  assert.equal(closed, opened);
});

const testRpc = 'https://bsc-testnet-dataseed.bnbchain.org';
function workerWire(t, respond) {
  const calls = [];
  t.mock.method(FetchRequest, 'createGetUrlFunc', () => async req => {
    const payload = JSON.parse(Buffer.from(req.body).toString());
    calls.push({...payload, url:req.url, at:performance.now()});
    const reply = respond(payload);
    if (reply.statusCode) return {statusMessage:'Too Many Requests', body:new Uint8Array(), headers:{}, ...reply};
    return {statusCode:200, statusMessage:'OK', headers:{},
      body:toUtf8Bytes(JSON.stringify({jsonrpc:'2.0', id:payload.id, ...reply}))};
  });
  return calls;
}

test('a verified timer tick paces concurrent reads and honors Retry-After on the selected provider', async t => {
  let throttled = false;
  const calls = workerWire(t, ({method}) => {
    if (method === 'eth_chainId') return {result:'0x61'};
    if (method === 'eth_getBalance' && !throttled) {
      throttled = true;
      return {statusCode:429, headers:{'retry-after':'2'}};
    }
    return {result:'0x12'};
  });
  const {provider} = await selectWorkerProvider('--tick', {}, 'operator', {}, {
    async verifyOperator(p) {
      assert.equal(await p.send('eth_chainId', []), '0x61');
      return {balance:10n, block:18};
    }
  });
  try {
    const results = await Promise.all([provider.send('eth_getBalance', ['0x01','0x12']),
      provider.send('eth_blockNumber', []), provider.send('eth_blockNumber', [])]);
    assert.deepEqual(results, Array(3).fill('0x12'));
    assert.deepEqual(calls.map(c => c.method), ['eth_chainId','eth_getBalance','eth_blockNumber','eth_blockNumber','eth_getBalance']);
    assert.ok(calls[2].at - calls[1].at >= 1950);
    assert.ok(calls[3].at - calls[2].at >= 170);
    assert.ok(calls.every(c => c.url === testRpc));
    assert.deepEqual(calls[1].params, calls[4].params);
  } finally { provider.destroy(); }
});

test('receipt throttling retries only the read and preserves the submitted hash', async t => {
  let receipts = 0;
  const hash = '0x' + '1'.repeat(64);
  const calls = workerWire(t, ({method}) => {
    if (method === 'eth_sendRawTransaction') return {result:hash};
    return ++receipts === 1 ? {error:{code:-32029, message:'Too Many Requests'}} : {result:{transactionHash:hash}};
  });
  const provider = new WorkerRpcProvider(testRpc);
  try {
    assert.equal(await provider.send('eth_sendRawTransaction', ['0x1234']), hash);
    assert.deepEqual(await provider.send('eth_getTransactionReceipt', [hash]), {transactionHash:hash});
    assert.deepEqual(calls.map(c => c.method), ['eth_sendRawTransaction','eth_getTransactionReceipt','eth_getTransactionReceipt']);
    assert.deepEqual(calls[1].params, calls[2].params);
  } finally { provider.destroy(); }
});

test('writes, unknown methods and contract errors are never replayed by the transport', async t => {
  const calls = workerWire(t, ({method}) => method === 'eth_call'
    ? {error:{code:3, message:'execution reverted', data:'0x'}}
    : {statusCode:429});
  for (const method of ['eth_sendRawTransaction','eth_sendTransaction','custom_action','eth_call']) {
    const provider = new WorkerRpcProvider(testRpc);
    try {
      const code = method === 'eth_call' ? 1 : 76;
      await assert.rejects(provider.send(method, method === 'eth_call' ? [{},'latest'] : []),
        err => workerExitCode(err, '--tick') === code);
    } finally { provider.destroy(); }
  }
  assert.deepEqual(calls.map(c => c.method), ['eth_sendRawTransaction','eth_sendTransaction','custom_action','eth_call']);
});

test('a later normal tick respects persisted Retry-After and verifies the next provider before use', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-rpc-cooldown-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const calls = workerWire(t, ({method}) => method === 'eth_sendRawTransaction'
    ? {statusCode:429, headers:{'retry-after':'120'}}
    : {result:'0x61'});
  const options = {stateDirectory:dir, async verifyOperator(p) {
    assert.equal(await p.send('eth_chainId', []), '0x61');
    return {balance:10n, block:123};
  }};
  const first = await selectWorkerProvider('--tick', {}, 'operator', {}, options);
  const before = Date.now();
  try {
    await assert.rejects(first.provider.send('eth_sendRawTransaction', ['0x1234']),
      err => workerExitCode(err, '--tick') === 76);
  } finally { first.provider.destroy(); }
  const file = path.join(dir, 'rpc-cooldown-' + new URL(testRpc).hostname);
  assert.ok(Number(fs.readFileSync(file, 'utf8')) >= before + 120000);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const next = await selectWorkerProvider('--tick', {}, 'operator', {}, options);
  next.provider.destroy();
  fs.writeFileSync(file, '1\n');
  const later = await selectWorkerProvider('--tick', {}, 'operator', {}, options);
  later.provider.destroy();
  assert.deepEqual(calls.map(c => [c.url, c.method]), [[testRpc,'eth_chainId'], [testRpc,'eth_sendRawTransaction'],
    ['https://bsc-testnet-rpc.publicnode.com','eth_chainId'], [testRpc,'eth_chainId']]);
});

test('a long cooldown stops queued calls and an exhausted read defers only the normal timer', async t => {
  let longWait = true;
  const calls = workerWire(t, () => longWait
    ? {statusCode:429, headers:{'retry-after':new Date(Date.now() + 120000).toUTCString()}}
    : {error:{code:-32005, message:'rate limit exceeded'}});
  const provider = new WorkerRpcProvider(testRpc);
  try {
    const results = await Promise.allSettled([provider.send('eth_blockNumber', []), provider.send('eth_chainId', [])]);
    assert.ok(results.every(r => r.status === 'rejected' && workerExitCode(r.reason, '--tick') === 76));
    assert.equal(calls.length, 1);
  } finally { provider.destroy(); }
  longWait = false;
  const next = new WorkerRpcProvider(testRpc);
  try {
    await assert.rejects(next.send('eth_call', [{},'0x12']), err =>
      workerExitCode(err, '--tick') === 76 && workerExitCode(err, '--check') === 1);
    assert.equal(calls.length, 4);
    assert.ok(calls.slice(1).every(c => c.method === 'eth_call'));
  } finally { next.destroy(); }
  assert.equal(workerExitCode({code:'UNIFIED_WORKER_PREFLIGHT_RPC_UNAVAILABLE'}, '--tick'), 75);
});

function hooks(options = {}) {
  const events = [];
  const run = (name, result) => async () => { events.push(name); return result; };
  return {events, args:{hasAccrual:false, hasVolume:false,
    recoverVolume:run('recover',{status:'VOLUME_CONFIRMED'}), checkVolume:run('gate',{}),
    accrue:run('accrue',{state:'IDLE_CHECKPOINT_RECORDED'}), volume:run('volume',{status:'NO_DUE_VOLUME'}),...options}};
}

test('the common gate resolves pending work before another transaction', async () => {
  for (const [a,v,expected] of [[false,true,['recover']], [true,false,['gate','accrue']], [false,false,['gate','accrue','volume']]]) {
    const {events,args} = hooks({hasAccrual:a,hasVolume:v});
    await combinedCycle(args);
    assert.deepEqual(events,expected);
  }
  const {events,args} = hooks({hasAccrual:true,hasVolume:true});
  await assert.rejects(combinedCycle(args), /CONFLICTING_PENDING/);
  assert.deepEqual(events,[]);
});
test('an uncertain accrual or canonicality failure prevents another signature', async () => {
  const {events,args}=hooks({accrue:async()=>({state:'RECEIPT_NOT_OBSERVED'})});
  await combinedCycle(args);
  assert.deepEqual(events,['gate']);
  args.checkVolume=async()=>{throw Error('UNIFIED_CONFIRMED_BLOCK_CHANGED')};
  await assert.rejects(combinedCycle(args), /BLOCK_CHANGED/);
  assert.deepEqual(events,['gate']);
});
test('a worker restart retains its private signer and rejects replaced credentials', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unified-worker-'));
  const key=path.join(dir,'keeper-key');
  try {
    const address=initializeWorkerKey(key);
    assert.match(address,/^0x[0-9a-f]{40}$/i);
    assert.equal(initializeWorkerKey(key),address);
    assert.equal(fs.statSync(key).mode & 0o777,0o600);
    fs.chmodSync(key,0o644);
    assert.throws(()=>initializeWorkerKey(key),/CREDENTIAL_INVALID/);
    fs.symlinkSync(key,key+'-link');
    assert.throws(()=>initializeWorkerKey(key+'-link'));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
