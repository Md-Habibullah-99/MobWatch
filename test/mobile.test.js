import test from 'node:test';
import assert from 'node:assert/strict';
import { victimsFromTitle } from '../server/victims.js';
import { parseEvents, prettyTitle, titleFromUrl } from '../mobile/events.js';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { phoneBuild } from '../mobile/options.js';

// Tested as built for the phone, which has no list of towns.
const built = await build({ ...phoneBuild, entryPoints: [fileURLToPath(new URL('../mobile/store.js', import.meta.url))], format: 'esm', write: false });
const { PhoneStore } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);

const stamp = new Date(Date.now() - 3600e3).toISOString().replace(/[-:T]/g, '').slice(0, 14);
const row = (url, geo) => { const c = Array(61).fill(''); geo.split('#').forEach((v, i) => { c[51 + i] = v; }); c[59] = stamp; c[60] = url; return c.join('\t'); };
const DELHI = '4#Delhi, Delhi, India#IN#IN07#17911#28.66#77.21#-1';

test('reads headlines from links', () => {
  assert.equal(titleFromUrl('https://x.com/news/man-shot-dead-in-delhi-market-101798132474095.html'), 'man shot dead in delhi market');
  assert.equal(titleFromUrl('https://x.com/a/police_arrest_one_suspect_after_fatal_stabbing_2026_12_25'), 'police arrest one suspect after fatal stabbing');
  assert.equal(titleFromUrl('https://x.com/?p=123'), '');
  assert.equal(prettyTitle('bjp workers clash in west bengal', ['West Bengal']), 'BJP workers clash in West Bengal');
});

test('builds, joins, saves and restores incidents', () => {
  const text = [row('https://a.com/mob-beats-man-to-death-in-delhi-market', DELHI), row('https://b.com/man-beaten-to-death-by-mob-in-delhi-market-over-theft', DELHI),
    row('https://c.com/new-cafe-opens-its-doors-in-delhi', DELHI), row('https://d.com/index.php?id=9', DELHI)].join('\n');
  const s = new PhoneStore();
  for (const a of parseEvents(text)) s.add(a);
  s.consolidate();
  const [i, ...rest] = s.list(0);
  assert.equal(rest.length, 0);
  assert.deepEqual([i.category, i.group, i.killed, i.place, i.sources], ['mob_attack', 'mob', 1, 'Delhi, India', 2]);
  assert.equal(s.get(i.id).articles.length, 2);
  assert.equal(s.alerts({ after: 0, group: 'mob', country: '', minKilled: 1 }).incidents.length, 1);
  assert.equal(s.alerts({ after: -1, group: '', country: '', minKilled: 0 }).incidents.length, 0);
  const again = new PhoneStore(JSON.parse(JSON.stringify(s)));
  for (const a of parseEvents(text)) again.add(a);
  assert.equal(again.list(0).length, 1, 'the same links are not added twice');
});

test('numbers that are not victims, and one attack filed under two countries', () => {
  assert.equal(victimsFromTitle('911 caller detained woman found shot dead texas highway').killed, 1);
  assert.equal(victimsFromTitle('sh 99 woman dead homicide shooting montgomery county').killed, 1);
  assert.equal(victimsFromTitle('bla claims 19 attacks in balochistan 35 personnel killed').killed, 35);
  assert.deepEqual(victimsFromTitle('girl 8 shot in the face by killer'), { killed: null, injured: 1 });
  assert.equal(victimsFromTitle('man 34 shot dead in delhi').killed, 1);
  assert.equal(titleFromUrl('https://x.uk/news/25727.waltham-cross-train-assault'), 'waltham cross train assault');
  assert.equal(victimsFromTitle('rs 100 dispute man shot dead by shopkeeper').killed, 1);
  assert.equal(victimsFromTitle('19 killed in us strikes').killed, 19);
  const s = new PhoneStore();
  const text = [row('https://a.com/boko-haram-attack-kills-56-chadian-soldiers', '4#Ndjamena, , Chad#CD#CD04#1#12.11#15.05#-1'), row('https://b.com/boko-haram-attack-kills-56-chadian-soldiers-army-says', '4#Ndjamena, , Chad#CD#CD04#1#12.11#15.05#-1'),
    row('https://c.fr/boko-haram-attack-kills-56-chadian-soldiers-army', '4#Paris, France (general), France#FR#FR00#1#48.87#2.33#-1')].join('\n');
  for (const a of parseEvents(text)) s.add(a);
  s.consolidate();
  assert.deepEqual(s.list(0).map((i) => [i.country, i.killed, i.sources]), [['Chad', 56, 3]]);
});
