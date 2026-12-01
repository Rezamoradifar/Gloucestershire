import {FetchRequest, JsonRpcProvider} from 'ethers';
import {setTimeout as delay} from 'node:timers/promises';
import {Agent} from 'node:https';
import fs from 'node:fs';
import {readZeroArchiveCandidate} from './zero-archive-candidate.mjs';

const publicNode = 'https://bsc-testnet-rpc.publicnode.com';
const dRpc = 'https://bsc-testnet.drpc.org';
const onFinality = 'https://bnb-testnet.api.onfinality.io/public';
const omnia = 'https://endpoints.omniatech.io/v1/bsc/testnet/public';
const zan = 'https://api.zan.top/bsc-testnet';
const deploymentRpc = 'https://bsc-testnet-dataseed.bnbchain.org';
const preBsc = 'https://bsc-prebsc-dataseed.bnbchain.org';
const bnbChainReaders = [deploymentRpc, preBsc, 'https://bsc-testnet.bnbchain.org'];
const deploymentHosts = new Set(bnbChainReaders.map(url => new URL(url).hostname));
const allowedPrimary = new Set([publicNode, deploymentRpc]);
const transportCodes = new Set([
  'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET', 'ECONNREFUSED',
  'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
]);

function rpcRateLimit(error) {
  return [429, -32029, -32005].includes(error?.code) && /too many requests|rate limit/i.test(error.message);
}

// Return only known codes from the transport. An RPC message can contain the
// entire request and must not be written into the install journal.
export function transportReason(error) {
  if (!error || typeof error !== 'object') return null;
  if (Array.isArray(error.errors) && error.errors.length) {
    const reasons = error.errors.map(transportReason);
    return reasons.every(Boolean) ? [...new Set(reasons)].join('+') : null;
  }
  if (transportCodes.has(error.code)) return error.code;
  if (error.code === 'PRIVATE_RPC_REDIRECT') return 'REDIRECT';
  if (error.code === 'SERVER_ERROR') {
    const status = error.response?.statusCode;
    if (Number.isInteger(status) && ([401, 403, 404, 408, 429].includes(status) || (status >= 500 && status < 600))) {
      return 'HTTP_' + status;
    }
  }
  // Some gateways return an explicit throttle as JSON-RPC in an HTTP 200.
  // Contract errors and every other RPC response keep their original meaning.
  if (error.code === 'UNKNOWN_ERROR') {
    const inner = error.error ?? error.info?.error;
    if (rpcRateLimit(inner)) return 'RPC_RATE_LIMIT';
  }
  return !error.code && error.cause !== error ? transportReason(error.cause) : null;
}

let rpcAgent;
const rpcOptions = {staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1};
function rpcRequest(url, timeout, privateReader, verificationSignal) {
  // Bound sockets per origin and honor the service's HTTPS proxy settings.
  rpcAgent ??= new Agent({keepAlive: true, maxSockets: 4, proxyEnv: process.env});
  const request = new FetchRequest(url);
  const getUrl = FetchRequest.createGetUrlFunc({agent: rpcAgent});
  let turn = Promise.resolve(), nextStart = 0;
  request.getUrlFunc = async (req, signal) => {
    // Getters at a pinned block may issue a dozen simultaneous requests.
    // Space public read starts while allowing previous responses to finish in parallel.
    if (verificationSignal && !privateReader) {
      const myTurn = turn.then(async () => {
        verificationSignal.throwIfAborted();
        const remaining = Math.ceil(nextStart - performance.now());
        if (remaining > 0) await delay(remaining, undefined, {signal:verificationSignal});
        nextStart = performance.now() + 150;
      });
      turn = myTurn.catch(() => {});
      await myTurn;
      verificationSignal.throwIfAborted();
    }
    const response = await getUrl(req, signal);
    if (privateReader && response.statusCode >= 300 && response.statusCode < 400) {
      throw Object.assign(Error('Private RPC redirected'), {code:'PRIVATE_RPC_REDIRECT'});
    }
    return response;
  };
  request.timeout = timeout;
  request.retryFunc = async () => false;
  return request;
}

export function createUnifiedRpcProvider(url, timeout = 15000, privateReader = false, verificationSignal) {
  return new JsonRpcProvider(rpcRequest(url, timeout, privateReader, verificationSignal), 97, rpcOptions);
}

// Only preparation can move to another official endpoint. The caller seals
// the attempt before persisting a signed intent, even if persistence fails.
export async function withUnifiedDeployRpc(preferred, deploy, createProvider = createUnifiedRpcProvider) {
  if (!allowedPrimary.has(preferred)) throw Error('UNIFIED_DEPLOYMENT_RPC_NOT_ALLOWED');
  const endpoints = bnbChainReaders.includes(preferred) ? [...new Set([preferred, ...bnbChainReaders])] : [preferred];
  for (const [index, url] of endpoints.entries()) {
    let provider;
    let sealed = false;
    try {
      provider = createProvider(url);
      return await deploy(provider, () => { sealed = true; });
    } catch (error) {
      const reason = transportReason(error);
      if (sealed || !reason || index === endpoints.length - 1) throw error;
      console.error('UNIFIED_DEPLOYMENT_RPC_UNREACHABLE phase=prepare-transaction endpoint=' + url + ' reason=' + reason);
    } finally {
      provider?.destroy();
    }
  }
}

const workerReads = new Set([
  'eth_chainId', 'eth_blockNumber', 'eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_feeHistory',
  'eth_maxPriorityFeePerGas', 'eth_getBalance', 'eth_getCode', 'eth_getStorageAt', 'eth_getLogs',
  'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getTransactionByHash',
  'eth_getTransactionCount', 'eth_getTransactionReceipt',
]);

function rpcRetryDelay(error, fallback) {
  const header = error.response?.headers?.['retry-after'];
  if (!header) return fallback;
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isNaN(ms) ? fallback : Math.max(fallback, ms);
}

export class WorkerRpcProvider extends JsonRpcProvider {
  #turn = Promise.resolve();
  #nextStart = 0;
  #stop = new AbortController();
  #blocked;
  #onThrottle;

  constructor(url, timeout = 12000, onThrottle = () => {}) {
    super(rpcRequest(url, timeout, false), 97, rpcOptions);
    this.#onThrottle = onThrottle;
  }

  #waitForTurn() {
    const turn = this.#turn.then(async () => {
      // Another in-flight read can extend Retry-After while this request waits.
      for (;;) {
        this.#stop.signal.throwIfAborted();
        if (this.#blocked) throw this.#blocked;
        const remaining = Math.ceil(this.#nextStart - performance.now());
        if (remaining <= 0) break;
        await delay(remaining, undefined, {signal:this.#stop.signal});
      }
      this.#nextStart = performance.now() + 200;
    });
    this.#turn = turn.catch(() => {});
    return turn;
  }

  async _send(payload) {
    for (let attempt = 0; ; attempt++) {
      await this.#waitForTurn();
      try {
        const replies = await super._send(payload);
        const reply = replies[0];
        if (replies.length === 1 && reply && reply.id === payload.id && rpcRateLimit(reply.error)) {
          throw Object.assign(Error('UNIFIED_WORKER_RPC_RATE_LIMIT'), {code:'UNKNOWN_ERROR', error:reply.error});
        }
        return replies;
      } catch (error) {
        const reason = transportReason(error);
        if (reason !== 'HTTP_429' && reason !== 'RPC_RATE_LIMIT') throw error;
        const wait = rpcRetryDelay(error, 1000 * (2 ** attempt));
        // Only allowlisted reads can repeat in this process. Leave a cooldown
        // for the next timer invocation before handing off to journal recovery.
        if (!workerReads.has(payload.method) || attempt >= 2 || wait > 30000) {
          this.#blocked = error;
          this.#onThrottle(Math.max(30000, wait));
          throw error;
        }
        this.#nextStart = Math.max(this.#nextStart, performance.now() + wait);
      }
    }
  }

  destroy() {
    this.#stop.abort();
    super.destroy();
  }
}

function managedArchiveRpc() {
  if (process.getuid?.() !== 0) return null;
  const directory = '/etc/globaldroptrade';
  const file = directory + '/archive-rpc-url';
  try {
    const dir = fs.lstatSync(directory, {throwIfNoEntry:false});
    if (!dir) return null;
    if (!dir.isDirectory() || dir.uid !== 0 || (dir.mode & 0o022)) throw Error('Unsafe RPC directory');
    if (!fs.lstatSync(file, {throwIfNoEntry:false})) return null;
    return readZeroArchiveCandidate(file).url;
  } catch {
    console.error('UNIFIED_VERIFICATION_PRIVATE_RPC_CONFIG_IGNORED');
    return null;
  }
}

// Each attempt runs the entire verification on one RPC. A proof mismatch is final.
export async function withUnifiedReadRpc(preferred, phase, read, createProvider = createUnifiedRpcProvider,
    {readPrivateRpc = managedArchiveRpc, wait = delay} = {}) {
  if (!allowedPrimary.has(preferred)) throw Error('UNIFIED_VERIFICATION_RPC_NOT_ALLOWED');
  const recovering = phase === 'recover-deploy';
  const independent = recovering || phase === 'existing-proof' || phase === 'pre-deploy-check';
  const managed = readPrivateRpc();
  const endpoints = new Set([managed, preferred, preBsc, publicNode, dRpc, onFinality, omnia, zan, ...bnbChainReaders].filter(url =>
    url && !(independent && deploymentHosts.has(new URL(url).hostname.replace(/\.$/, '')))));
  // The shell retries existing proofs. Retry a complete read after transient
  // failures during preflight and builds while preserving the proof checks.
  const rounds = ['pre-deploy-check', 'pre-build', 'post-build', 'primary-build'].includes(phase) ? 2 : 1;
  const deferred = new Set();
  let backoff = 10000;
  let receiptStatus;
  for (let round = 0; round < rounds; round++) {
    if (round > 0) {
      if (deferred.size === endpoints.size) break;
      console.error('UNIFIED_VERIFICATION_RPC_RETRY phase=' + phase);
      await wait(backoff);
    }
    for (const url of endpoints) {
      if (deferred.has(url)) continue;
      const isPrivate = url === managed;
      const attempt = new AbortController();
      let provider;
      try {
        provider = createProvider(url, undefined, isPrivate, attempt.signal);
        if (isPrivate && await provider.send('eth_chainId', []) !== '0x61') throw Error('UNIFIED_TESTNET_CHAIN_REQUIRED');
        return await read(provider);
      } catch (error) {
        if (recovering && error?.message === 'UNIFIED_ORIGINAL_RECEIPT_UNAVAILABLE') {
          receiptStatus ??= 'UNIFIED_ORIGINAL_RECEIPT_UNAVAILABLE';
          continue;
        }
        if (recovering && error?.message === 'UNIFIED_DEPLOYMENT_NOT_CONFIRMED') {
          receiptStatus = 'UNIFIED_DEPLOYMENT_NOT_CONFIRMED';
          continue;
        }
        const reason = transportReason(error);
        if (!reason) {
          // Ethers may attach the entire credential-bearing request to an error.
          if (isPrivate) throw Error(/^UNIFIED_[A-Z0-9_]{1,100}$/.test(error?.message)
            ? error.message : 'UNIFIED_PRIVATE_RPC_VERIFICATION_FAILED');
          throw error;
        }
        if (reason === 'HTTP_429' || reason === 'RPC_RATE_LIMIT') {
          const retryAfter = rpcRetryDelay(error, 10000);
          if (retryAfter > 30000) deferred.add(url);
          else backoff = Math.max(backoff, retryAfter);
        }
        if (['HTTP_401', 'HTTP_403', 'HTTP_404'].includes(reason)) deferred.add(url);
        console.error('UNIFIED_VERIFICATION_RPC_UNREACHABLE phase=' + phase + ' endpoint=' + (isPrivate ? 'managed-archive' : url) + ' reason=' + reason);
      } finally {
        attempt.abort();
        provider?.destroy();
      }
    }
  }
  throw Error(receiptStatus ?? 'UNIFIED_VERIFICATION_RPC_UNAVAILABLE');
}
