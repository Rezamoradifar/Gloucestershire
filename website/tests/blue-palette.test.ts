import {describe,expect,it} from 'vitest';
import {bluePalette} from '../blue-palette';
describe('V10 no-green UI palette',()=>{
 it('changes former green and teal paint, including transparent paint',()=>{
  expect(bluePalette('#7bdcb1')).toBe('#7b9fdc');
  expect(bluePalette('#136844')).toBe('#133268');
  expect(bluePalette('rgba(70,176,144,.3)')).toBe('rgba(70,109,176,.3)');
  expect(bluePalette('rgb(70 176 144 / 30%)')).toBe('rgb(70 109 176 / 30%)');
  expect(bluePalette('hsl(160deg 40% 40%)')).toBe('hsl(218deg 40% 40%)');
  expect(bluePalette('#0f08')).toBe('#005eff88');
 });
 it('keeps warning, negative and neutral paint and exact non-color asset text',()=>{
  for(const s of ['#080808','#f5f5f4','#ff9b9b','#f0c986','#1754e8','url("/assets/green.png")','"green"','var(--green)','var(--green-accent)'])expect(bluePalette(s)).toBe(s);
 });
});
