import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ImmersiveHero from '../src/ImmersiveHero';
beforeEach(()=>vi.stubGlobal('window',{matchMedia:()=>({matches:false})}));
afterEach(()=>vi.unstubAllGlobals());
describe('AI commerce emerald landing',()=>{
 it('shows the commerce product workflow and accessible concept artwork',()=>{
  const html=renderToStaticMarkup(<ImmersiveHero/>);
  for(const copy of ['global-ai-commerce-v1','Discover.','Source.','Sell smarter.','Concept illustration of a floating commerce parcel','PRODUCT INTELLIGENCE','Wireless audio','Urban carry','Ambient lighting','Your research workspace.'])expect(html).toContain(copy);
  expect(html).toContain('AI and supplier integrations pending');
  expect(html).toContain('These are not live listings or AI recommendations.');
  expect(html).toContain('no deposits.');
 });
 it('preserves actual navigation, filters and motion control',()=>{
  const html=renderToStaticMarkup(<ImmersiveHero/>);
  for(const target of ['#product-intelligence','#marketplace','#our-ai','#how-it-works','#dashboard'])expect(html).toContain('href="'+target+'"');
  expect(html).toContain('Example product categories');
  expect(html).toContain('Workflow steps');
  expect(html).toContain('Pause motion');
  expect(html).not.toContain('Guaranteed returns');
 });
});
