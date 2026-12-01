#!/usr/bin/env python3
"""Verify the served portfolio release, sponsor quote and optional renewal receipt."""
import json
import re
import sys
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

SITE = 'https://globaldroptrade.com'
VAULT = '0x156a308187b1aa5897b82d617e583ad4687c8c09'
SPONSOR = 'https://bsc-megafuel-testnet.nodereal.io/'
READERS = ('https://bsc-testnet-dataseed.bnbchain.org', 'https://bsc-testnet-rpc.publicnode.com')
CHECK_IN = '0x183ff085'
CHECK_IN_EVENT = '0xa864a8b988e604bb05d6ce75d53efabb5620c45b15380b7bd0c51dcfa71dda03'
PERSONAL_EARNINGS = '0x33b74ba948e8dd7b135e64b755c6e4e5e0075d85e3e40f7602bcd7c05b1ead78'


def require(condition, code):
    if not condition:
        raise ValueError(code)


def read(url, body=None):
    request = Request(url, data=None if body is None else json.dumps(body).encode(),
                      headers={'Content-Type': 'application/json', 'Cache-Control': 'no-cache'})
    with urlopen(request, timeout=15) as result:
        require(result.geturl() == url, 'GLOBAL_FINAL_UNEXPECTED_REDIRECT')
        return result.read().decode()


def rpc(endpoint, method, params):
    value = json.loads(read(endpoint, {'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}))
    require(value.get('jsonrpc') == '2.0' and value.get('id') == 1 and 'result' in value and
            'error' not in value, 'GLOBAL_FINAL_RPC_READ_FAILED')
    return value['result']


def with_testnet_reader(check):
    for endpoint in READERS:
        try:
            require(int(rpc(endpoint, 'eth_chainId', []), 16) == 97, 'GLOBAL_FINAL_CHAIN_MISMATCH')
            return check(endpoint)
        except (URLError, TimeoutError, ValueError, TypeError) as error:
            last_error = error
    raise last_error


def check_site(sha):
    html = read(f'{SITE}/?portfolio-release={sha}')
    require(f'<meta name="global-portfolio-release" content="{sha}">' in html,
            'GLOBAL_FINAL_SITE_REVISION_NOT_LIVE')
    require(f'<meta name="global-portfolio-vault" content="{VAULT}">' in html.lower(),
            'GLOBAL_FINAL_SITE_VAULT_MISMATCH')
    keeper = json.loads(read(f'{SITE}/api/automation/status'))
    require(keeper.get('chainId') == 97 and str(keeper.get('vaultAddress')).lower() == VAULT and
            keeper.get('profile') == 'portfolio-testnet' and keeper.get('status') == 'running' and
            all(keeper.get(key) is True for key in ('fresh', 'schedulerActive', 'cycleCompleted')),
            'GLOBAL_FINAL_KEEPER_NOT_VERIFIED')
    print('GLOBAL_FINAL_SITE_AND_KEEPER_VERIFIED', flush=True)


def check_quote(wallet):
    call = {'from': wallet, 'to': VAULT, 'data': CHECK_IN, 'value': '0x0'}
    estimate = with_testnet_reader(lambda endpoint: int(rpc(endpoint, 'eth_estimateGas', [{**call, 'gasPrice': '0x0'}]), 16))
    gas = (estimate * 125 + 99) // 100
    require(estimate > 0 and gas <= 8_000_000, 'GLOBAL_FINAL_RENEWAL_GAS_INVALID')
    quote = rpc(SPONSOR, 'pm_isSponsorable', [{**call, 'gas': hex(gas)}])
    decisions = [quote[key] for key in ('sponsorable', 'Sponsorable') if key in quote] if isinstance(quote, dict) else []
    require(decisions and all(type(value) is bool and value == decisions[0] for value in decisions),
            'GLOBAL_FINAL_SPONSOR_REPLY_INVALID')
    require(decisions[0], 'GLOBAL_FINAL_SPONSOR_DECLINED')
    print('GLOBAL_FINAL_SPONSOR_QUOTE_APPROVED', flush=True)


def check_renewal(endpoint, wallet, tx_hash):
    tx = rpc(endpoint, 'eth_getTransactionByHash', [tx_hash])
    receipt = rpc(endpoint, 'eth_getTransactionReceipt', [tx_hash])
    require(tx and receipt and tx.get('hash') == tx_hash and receipt.get('transactionHash') == tx_hash and
            str(tx.get('from')).lower() == wallet and str(tx.get('to')).lower() == VAULT and
            tx.get('input') == CHECK_IN and int(tx.get('value', '0x1'), 16) == 0 and
            int(receipt.get('status', '0x0'), 16) == 1, 'GLOBAL_FINAL_RENEWAL_RECEIPT_MISMATCH')
    require(all(int(value, 16) == 0 for value in (tx.get('gasPrice', '0x1'), receipt.get('effectiveGasPrice', '0x1'))),
            'GLOBAL_FINAL_RENEWAL_GAS_WAS_CHARGED')
    block_number = receipt['blockNumber']
    block = rpc(endpoint, 'eth_getBlockByNumber', [block_number, False])
    head = int(rpc(endpoint, 'eth_blockNumber', []), 16)
    require(block and block['hash'] == receipt['blockHash'] and head >= int(block_number, 16) + 4,
            'GLOBAL_FINAL_RENEWAL_AWAITING_CONFIRMATIONS')
    wallet_word = wallet[2:].zfill(64)
    events = [log for log in receipt['logs'] if log['address'].lower() == VAULT and
              log['topics'] == [CHECK_IN_EVENT, f'0x{wallet_word}'] and int(log['data'], 16) == int(block['timestamp'], 16)]
    require(len(events) == 1, 'GLOBAL_FINAL_RENEWAL_EVENT_MISSING')
    eligible = rpc(endpoint, 'eth_call', [{'to': VAULT, 'data': f'0x66e305fd{wallet_word}'}, block_number])
    require(int(eligible, 16) == 1, 'GLOBAL_FINAL_RENEWAL_ELIGIBILITY_UNCONFIRMED')
    return int(block_number, 16)


def check_recorded_earnings(wallet, renewed_at):
    route = f'{SITE}/api/v3/member-history?'
    scope = {'wallet': wallet, 'vault': VAULT}
    anchor = json.loads(read(route + urlencode(scope)))['anchor']
    start = max(renewed_at + 1, anchor['block'] - 15999)
    if start <= anchor['block']:
        scope.update(anchor=anchor['block'], hash=anchor['hash'], **{'from': start, 'to': anchor['block']}, category='earnings')
        data = json.loads(read(route + urlencode(scope)))
        require(data.get('chainId') == 97 and str(data.get('wallet')).lower() == wallet and
                str(data.get('vault')).lower() == VAULT and data.get('anchor') == anchor,
                'GLOBAL_FINAL_EARNINGS_HISTORY_MISMATCH')
        for log in data['logs']:
            if (log['address'].lower() == VAULT and log['topics'][:2] == [PERSONAL_EARNINGS, f'0x{wallet[2:].zfill(64)}'] and
                    start <= log['blockNumber'] <= anchor['block'] and int(log['data'][2:66], 16) > 0):
                print('GLOBAL_FINAL_EARNINGS_CONFIRMED=' + log['transactionHash'])
                return True
    print('GLOBAL_FINAL_EARNINGS_PENDING_IN_CHECKED_RANGE')
    return False


def main(args):
    require(len(args) in (2, 3) and re.fullmatch('[a-f0-9]{40}', args[0]) and
            re.fullmatch('0x[a-fA-F0-9]{40}', args[1]) and
            (len(args) == 2 or re.fullmatch('0x[a-fA-F0-9]{64}', args[2])),
            'Usage: check-v3-portfolio-renewal.py RELEASE_SHA WALLET [RENEWAL_TX]')
    sha, wallet, *receipt = (value.lower() for value in args)
    check_site(sha)
    if not receipt:
        check_quote(wallet)
        return 0
    renewed_at = with_testnet_reader(lambda endpoint: check_renewal(endpoint, wallet, receipt[0]))
    print('GLOBAL_FINAL_ZERO_FEE_RENEWAL_VERIFIED=' + receipt[0], flush=True)
    return 0 if check_recorded_earnings(wallet, renewed_at) else 2


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError, TypeError, KeyError) as error:
        code = str(error)
        sys.exit(code if code.startswith(('GLOBAL_FINAL_', 'Usage:')) else 'GLOBAL_FINAL_NETWORK_OR_RESPONSE_ERROR')
