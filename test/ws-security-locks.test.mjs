import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => JSON.parse(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
const fixed = {7: '7.5.14', 8: '8.23.0'};

test('both lockfiles pin patched ws versions without changing ethers major', () => {
  for (const prefix of ['', 'website/']) {
    const pkg = read(prefix + 'package.json');
    const lock = read(prefix + 'package-lock.json');
    assert.equal(pkg.dependencies.ethers, '6.17.0');
    const copies = Object.entries(lock.packages).filter(([name]) => name.endsWith('/ws'));
    assert.ok(copies.length > 0);
    for (const [name, entry] of copies) {
      const expected = fixed[Number(entry.version.split('.')[0])];
      assert.ok(expected, name + ': unreviewed ws major');
      assert.equal(entry.version, expected, name);
      assert.equal(entry.resolved, 'https://registry.npmjs.org/ws/-/ws-' + expected + '.tgz');
      assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/);
    }
    if (!prefix) assert.equal(pkg.overrides.ws, fixed[8]);
    else {
      assert.equal(pkg.overrides.ethers.ws, fixed[8]);
      assert.equal(pkg.dependencies['@walletconnect/ethereum-provider'], undefined);
      assert.equal(Object.keys(lock.packages).some(name=>name.startsWith('node_modules/@reown/')||name.startsWith('node_modules/@walletconnect/')), false);
    }
  }
});
