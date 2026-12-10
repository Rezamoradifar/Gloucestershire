import {describe,expect,it} from 'vitest';
import data from '../src/academy-content.json';
import {cents,commerceScenario,example} from '../src/academy-profit';
describe('commerce academy',()=>{
 it('has unique, complete original guides and HTTPS references',()=>{
  expect(data.books).toHaveLength(6);
  expect(new Set(data.books.map(b=>b.id)).size).toBe(6);
  expect(data.sources.length).toBeGreaterThanOrEqual(20);
  expect(new Set(data.sources.map(s=>s.id)).size).toBe(data.sources.length);
  for(const s of data.sources)expect(new URL(s.url).protocol).toBe('https:');
  for(const b of data.books){expect(b.chapters).toHaveLength(2);expect(b.exercise.length).toBeGreaterThanOrEqual(4);expect(b.pages).toBe(4);expect(b.refs.every(id=>data.sources.some(s=>s.id===id))).toBe(true);}
 });
 it('uses exact integer cents and correctly models losses',()=>{
  expect(cents('1.01')).toBe(101);
  expect(cents('-1')).toBeNull();expect(cents('1.001')).toBeNull();
  expect(cents('NaN')).toBeNull();expect(cents('1e3')).toBeNull();
  expect(commerceScenario(example)).toEqual({sale:8000,total:6800,net:1200,margin:15,breakEvenAds:2400});
  expect(commerceScenario({...example,ads:'28'})?.net).toBe(-400);
  expect(commerceScenario({...example,sale:'0'})?.margin).toBeNull();
 });
});
