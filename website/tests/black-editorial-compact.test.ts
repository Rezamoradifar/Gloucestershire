import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../src/black-editorial.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

describe('compact black editorial edition',()=>{
 it('uses a bounded display scale instead of the oversized hero and dashboard titles',()=>{
  expect(css).toContain('font-size:clamp(2rem,4.2vw,3.5rem)');
  expect(css).toContain('font-size:clamp(1.75rem,7.8vw,2.25rem)');
  expect(css).toContain('font-size:clamp(1.375rem,2.4vw,1.875rem)');
  expect(css).not.toContain('clamp(44px,6.1vw,94px)');
  expect(css).not.toContain('clamp(30px,3.8vw,52px)');
 });
 it('keeps the light edition and the accessible viewport',()=>{
  expect(css).toContain('[data-theme="light"]');
  expect(html).toContain('name="global-ui-edition" content="black-editorial-test-token-lab"');
  expect(html).toContain('width=device-width,initial-scale=1.0');
  expect(html).not.toContain('user-scalable=no');
 });
});
