import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(join(root,path),'utf8');
const dir = 'public/living-room/';
const reader = 'public/family-story/';
const sourceE2 = JSON.parse(read(dir+'data/history-cards-e2.json'));
const sourceE3 = JSON.parse(read(dir+'data/treaty-cards-e3.json'));

test('all 24 historical events are source-linked and have local illustrations', () => {
  assert.equal(sourceE2.events.length,12);
  assert.equal(sourceE3.events.length,12);
  const ids = new Set();
  for (const event of [...sourceE2.events,...sourceE3.events]) {
    assert(!ids.has(event.id),'duplicate event ID: '+event.id);
    ids.add(event.id);
    assert.match(event.date,/^\d{4}-\d{2}-\d{2}$/);
    assert(event.sources?.length>0);
    assert(event.limit?.length>10);
    assert.equal(event.authority_effect,'NONE');
    assert.equal(event.artwork.classification,'ILLUSTRATIVE_NOT_PRIMARY_EVIDENCE');
    assert(existsSync(join(root,dir,event.artwork.path)), 'missing illustration '+event.id);
    for (const link of event.sources) {
      assert(link[1].startsWith('https://'),'nonsecure source: '+event.id);
    }
  }
  assert.equal(sourceE2.comprehensive,false);
  assert.equal(sourceE3.comprehensive,false);
  assert.match(sourceE3.family_graph_links,/NOT_INFERRED/);
});

test('Living Room is a complete static route and enters the unchanged family reader', () => {
  const html=read(dir+'index.html'), js=read(dir+'living-room.js');
  assert.match(html,/History has/);
  assert.match(html,/id="history-grid"/);
  assert.match(html,/id="native-treaty-grid"/);
  assert.equal((html.match(/class="history-card"/g)||[]).length,24);
  assert(html.includes('href="/family-story/index.html"'));
  assert(html.includes('href="/"'));
  assert(!html.includes('href="../index.html"'));
  for (const forbidden of ['fetch(', 'sendBeacon','XMLHttpRequest','WebSocket(']) assert(!js.includes(forbidden));
});

test('original family reader remains browser-only and requires a local manuscript', () => {
  const html=read(reader+'index.html'), js=read(reader+'app.js');
  assert(html.includes('id="pdfInput"'));
  assert(html.includes('id="contributionForm"'));
  assert(html.includes('contribution-warrant.js'));
  assert(js.includes('indexedDB'));
  assert(!js.includes('fetch('));
  assert(!js.includes('XMLHttpRequest'));
  assert(existsSync(join(root,reader+'assets/heritage-parchment.webp')));
});

test('existing AI provider family rooms and public ecosystem remain separate', () => {
  const app=read('src/App.tsx'), nav=read('src/components/ResearchRooms.tsx');
  const doors=read('src/components/ConnectedSpaces.tsx');
  assert(app.includes('<ConnectedSpaces />'));
  for (const url of ['/family-story/index.html','/living-room/index.html','/ecosystem.html','/flta.html'])
    assert(doors.includes(url),'missing door '+url);
  assert(nav.includes("href: '/family-rooms.html'"));
  assert(doors.includes('/family-rooms.html'));
  assert(existsSync(join(root,'public/family-rooms.html')));
  assert(existsSync(join(root,'public/recording-hall.html')));
  assert(existsSync(join(root,'public/ecosystem.html')));
  assert(existsSync(join(root,'public/funding.html')));
});

test('no actual private family material is bundled; FLTA is a truthfully scoped overview', () => {
  const family = read(reader+'index.html'), flta=read('public/flta.html');
  assert(!existsSync(join(root,reader+'2745_001.pdf')));
  assert(!existsSync(join(root,reader+'tree.ged')));
  assert(!existsSync(join(root,dir+'data/family-profile.json')));
  assert(family.includes('type="file"'));
  assert.match(flta,/not the FLTA application/i);
  assert(flta.includes('https://github.com/humanaios-ui/findlocaltattooartists'));
  assert(!flta.includes('<form'));
});

test('route aliases and main site navigation are additive',()=>{
  const redirects=read('public/_redirects');
  assert(redirects.includes('/living-room  /living-room/index.html  302'));
  assert(redirects.includes('/family-story  /family-story/index.html  302'));
  const nav=read('src/components/ResearchRooms.tsx');
  assert(nav.includes("name: 'Family Rooms'"));
  assert(nav.includes("name: 'Family Living Room'"));
  assert(nav.includes("name: 'FLTA project'"));
  const legacy=read('public/index.html');
  for (const href of ['living-room/index.html', 'family-story/index.html', 'ecosystem.html', 'flta.html']) {
    assert(legacy.includes('href="'+href+'"'),'missing fallback public-homepage link '+href);
  }
});
