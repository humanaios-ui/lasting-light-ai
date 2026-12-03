import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const page=read('public/living-pools.html');
const witness=read('src/components/WitnessNav.tsx');
const staticNav=read('public/witness-nav.js');
const pools=read('src/components/ResearchRooms.tsx');
const app=read('src/App.tsx');
test('Living Pools is a real read-only site with 3 pools and feedback stages',()=>{
  for(const token of ['id="source"','id="luminarium"','id="commons"','Receive','Extract','Assess','Test','Decide','Retest','Release','id="corrections"','Operations #1114'])
    assert(page.includes(token),token);
  assert.match(page,/The research does not end at publication/);
  assert.equal((page.match(/<form/gi)||[]).length,0);
  assert(!/<script[^>]*src="https?:/i.test(page));
});
test('statuses are honest about external research and claims',()=>{
  for(const term of ['OUTCOME UNKNOWN','NOT TESTED','HYPOTHESIS','UNVERIFIED CORRECTION','NOT CONFIRMED','not empirical equivalence','not a live'])
    assert(page.toLowerCase().includes(term.toLowerCase()),term);
  assert(page.includes('https://github.com/humanaios-ui/operations/issues/1114'));
  assert(page.includes('https://apartresearch.com/sprints/projects/loadedphrase-protocol-for-llm-epistemic-behavior-offline-design-wl1pqvn3kp'));
});
test('human personal product prototypes are not hosted or published',()=>{
  assert(!page.includes('href="/family-story/index.html"'));
  assert(!page.includes('href="/living-room/index.html"'));
  assert(!page.includes('href="/flta.html"'));
  assert(!page.includes('href="/intent-os"'));
  assert(!page.includes('api.supabase'));
  assert(!page.includes('POST '));
  assert(page.includes('independent product homepage and user interface'));
  assert(page.includes('not yet implemented across all three products'));
  assert(read('public/project-research.html').includes('not yet implemented across all three products'));
});
test('Witness navs and React research pools point to the same research home',()=>{
  for(const part of [witness,staticNav,pools,app])assert(part.includes('/living-pools.html'));
  for(const part of [witness,staticNav])for(const l of ['THE SOURCE','THE LUMINARIUM','THE COMMONS']) assert(part.includes(l));
  assert(pools.includes('Research and corrections'));
  assert(pools.includes('Corrections trail'));
});
test('existing public rooms are not dropped by navigator reorganization',()=>{
  for(const part of [witness,staticNav])for(const url of ['/observatory.html','/lantern-room.html','/witness-arena.html','/acat-enterprise.html','/research.html','/funding.html']) assert(part.includes(url),url);
  const legacy=read('public/index.html');
  assert(legacy.includes('href="/living-pools.html"'));
  assert(read('public/research.html').includes('href="/living-pools.html"'));
});

test('all four project sources and falsifiable claims are visible without user UIs',()=>{
  const page=read('public/project-research.html');
  for(const id of ['intent-os','flta','family','llai'])assert(page.includes('id="'+id+'"'));
  for(const token of ['Research hypothesis','Negative control','Measure','Current standing','UNKNOWN','NOT VERIFIED','UNVERIFIED','NOT TESTED jointly'])
    assert(page.includes(token),token);
  for(const path of ['operations/issues/588','findlocaltattooartists','heritage-miner','lasting-light-ai'])
    assert(page.includes('https://github.com/humanaios-ui/'+path),path);
  for(const f of [witness,staticNav,pools,read('public/living-pools.html')])
    assert(f.includes('/project-research.html'));
  assert(!page.includes('<form'));
  assert(!page.includes('href="/family-story/index.html"'));
  assert(!page.includes('href="/living-room/index.html"'));
  assert(!page.includes('href="/flta.html"'));
});

test('Empirica remains reachable and the experiment mapping targets the crosswalk',()=>{
  for(const nav of [witness,staticNav]) assert.match(nav,/href:\s*'\/empirica\.html'/);
  assert(read('public/empirica.html').includes('Empirica Coordination'));
  assert.match(pools,/name: 'External experiment mapping', href: '\/living-pools\.html#experiment-crosswalk'/);
  assert.match(page,/<section id="experiment-crosswalk"[^>]*>[\s\S]*?One research question, several challenges\./);
});
