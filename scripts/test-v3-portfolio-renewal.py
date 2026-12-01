import contextlib
import io
import json
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import unittest
from unittest.mock import patch

SPEC = spec_from_file_location('renewal', Path(__file__).with_name('check-v3-portfolio-renewal.py'))
CHECK = module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)
SHA = 'a' * 40
WALLET = '0x' + '1' * 40
WALLET_TOPIC = '0x' + WALLET[2:].zfill(64)
TX = '0x' + '2' * 64
HASH = '0x' + '3' * 64


class PortfolioRenewal(unittest.TestCase):
    def test_refuses_a_stale_site_revision(self):
        with patch.object(CHECK, 'read', return_value='<html></html>') as read:
            with self.assertRaisesRegex(ValueError, 'SITE_REVISION_NOT_LIVE'):
                CHECK.main([SHA, WALLET])
            self.assertEqual(read.call_count, 1)

    def test_checks_the_v7_keeper_before_asking_for_an_unsigned_quote(self):
        markup = (f'<meta name="global-portfolio-release" content="{SHA}">'
                  f'<meta name="global-portfolio-vault" content="{CHECK.VAULT}">')
        keeper = dict(chainId=97, vaultAddress=CHECK.VAULT, profile='portfolio-testnet', status='running',
                      fresh=True, schedulerActive=True, cycleCompleted=True)
        calls = []

        def rpc(endpoint, method, params):
            calls.append((endpoint, method, params))
            return {'eth_chainId': '0x61', 'eth_estimateGas': '0x7530', 'pm_isSponsorable': {'Sponsorable': True}}[method]

        with patch.object(CHECK, 'read', side_effect=[markup, json.dumps(keeper)]), patch.object(CHECK, 'rpc', side_effect=rpc), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(CHECK.main([SHA, WALLET]), 0)
        self.assertIn('GLOBAL_FINAL_SPONSOR_QUOTE_APPROVED', output.getvalue())
        self.assertEqual(calls[-1], (CHECK.SPONSOR, 'pm_isSponsorable', [{
            'to': CHECK.VAULT, 'data': CHECK.CHECK_IN, 'value': '0x0', 'gas': hex(37500), 'from': WALLET}]))

    def test_rejects_a_wallet_paid_receipt_even_if_it_succeeded(self):
        tx = {'hash': TX, 'from': WALLET, 'to': CHECK.VAULT, 'input': CHECK.CHECK_IN, 'value': '0x0', 'gasPrice': '0x1'}
        receipt = {'transactionHash': TX, 'status': '0x1', 'effectiveGasPrice': '0x1'}
        with patch.object(CHECK, 'rpc', side_effect=[tx, receipt]):
            with self.assertRaisesRegex(ValueError, 'GAS_WAS_CHARGED'):
                CHECK.check_renewal(CHECK.READERS[0], WALLET, TX)

    def test_checks_zero_fee_confirmation_and_looks_only_after_the_renewal(self):
        tx = {'hash': TX, 'from': WALLET, 'to': CHECK.VAULT, 'input': CHECK.CHECK_IN, 'value': '0x0', 'gasPrice': '0x0'}
        event = {'address': CHECK.VAULT, 'topics': [CHECK.CHECK_IN_EVENT, WALLET_TOPIC], 'data': '0x1234'}
        receipt = {'transactionHash': TX, 'status': '0x1', 'effectiveGasPrice': '0x0',
                   'blockHash': HASH, 'blockNumber': '0x10', 'logs': [event]}
        with patch.object(CHECK, 'rpc', side_effect=[tx, receipt, {'hash': HASH, 'timestamp': '0x1234'}, '0x14', '0x1']):
            self.assertEqual(CHECK.check_renewal(CHECK.READERS[0], WALLET, TX), 16)
        anchor = {'block': 33, 'hash': HASH}
        data = dict(chainId=97, vault=CHECK.VAULT, wallet=WALLET, anchor=anchor,
                    logs=[{'address': CHECK.VAULT, 'topics': [CHECK.PERSONAL_EARNINGS, WALLET_TOPIC],
                           'data': '0x' + '1'.zfill(64), 'blockNumber': 17, 'transactionHash': TX}])
        with patch.object(CHECK, 'read', side_effect=[json.dumps({'anchor': anchor}), json.dumps(data)]) as read, contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertTrue(CHECK.check_recorded_earnings(WALLET, 16))
        self.assertIn('from=17', read.call_args.args[0])
        self.assertIn('GLOBAL_FINAL_EARNINGS_CONFIRMED=' + TX, output.getvalue())


if __name__ == '__main__':
    unittest.main()
