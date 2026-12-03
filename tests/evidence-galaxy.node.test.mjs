import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
const root=process.env.GALAXY_PUBLIC_DIR||'public';
const assets=process.env.GALAXY_ASSET_DIR||root+'/assets/evidence-galaxy';
const html=readFileSync(root+'/evidence-galaxy.html','utf8');
test('The Witness is present and guided rather than claimed as a live AI',()=>{
  assert.match(html,/THE WITNESS/);
  assert.match(html,/Ask the Witness/);
  assert.match(html,/I cannot approve a finding or access your private workspace/);
  assert.match(html,/What remains unknown/);
});
test('Three existing public research pools and four independent project lenses remain separate',()=>{
  for(const x of ['data-pool="source"','data-pool="luminarium"','data-pool="commons"','data-world="intent"','data-world="flta"','data-world="family"','data-world="llai"'])assert(html.includes(x),x);
  for(const target of ['/living-pools.html#source','/living-pools.html#luminarium','/living-pools.html#commons','/project-research.html#intent-os','/project-research.html#flta','/project-research.html#family','/project-research.html#llai'])assert(html.includes(target),target);
});
test('Operator-supplied scenic art is decorative and not documentary evidence',()=>{
  assert.match(html,/Illustrative scene supplied for this design study/);
  assert.match(html,/not a photograph or a claim about real events/);
  for(const name of ['witness-paths.webp','witness-mark.webp']){
    const size=statSync(assets+'/'+name).size;
    assert(size>1000 && size<180000,`${name}: ${size}`);
  }
});
test('No forced gameplay, privacy collection, scoring or locked content',()=>{
  assert.match(html,/Prefer a simple path/);
  assert.match(html,/Calm map mode/);
  assert.match(html,/Nothing public is locked/);
  for(const fragment of ['fetch(', 'XMLHttpRequest', 'WebSocket(', 'sendBeacon(', 'localStorage', 'sessionStorage', '<form', 'api.supabase', '<iframe'])assert(!html.includes(fragment),fragment);
});
test('Public hero offers a route back to the standard framework Witness',()=>{
  for(const fragment of ['href="/"','href="/living-pools.html"','href="/project-research.html"','href="#map-title"'])assert(html.includes(fragment),fragment);
});