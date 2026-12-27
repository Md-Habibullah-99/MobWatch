import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { classify, cleanTitle } from '../server/classify.js';
import { victimsFromTitle, victimsFromBody } from '../server/victims.js';
import { geocodeText, parseGdeltLocations, pickLocation } from '../server/geo.js';
import { openDb } from '../server/db.js';
import { Store } from '../server/store.js';
import { agree } from '../server/merge.js';
import { decodeEntities, parseStamp, toStamp, unzipFirst } from '../server/gdelt.js';
import { parseFeed } from '../server/feeds.js';
import { createApp, csvCell } from '../server/app.js';

const now = new Date('2026-12-25T12:00:00Z');
const cat = (t) => classify(t, { now })?.category ?? null;

test('classifies violent headlines', () => {
  const cases = {
    'Mob burns suspect to death in Nasarawa': 'mob_attack',
    'Two men lynched over theft rumour in village': 'mob_attack',
    'Man beaten to death by villagers on suspicion of theft': 'mob_attack',
    'Arunachal Mob Attack: Police Injured Serving Notice To CAPF Assault Accused': 'mob_attack',
    'Jewish rioters set fire to vehicles, spray racist graffiti near Nablus': 'riot',
    'Police clash with Awami League activists in Barguna': 'clash',
    'Suicide bomber kills 27 people, wounds about 20 at a funeral in northwestern Pakistan': 'bombing',
    'Israeli attacks kill 3 Palestinians, including couple, wound 12 in Gaza': 'war',
    '2 volunteers shot at Chicago toy giveaway': 'shooting',
    'Man stabbed to death in Millvale': 'assault',
    'Benue: Gunmen kidnap 19 bus passengers': 'kidnapping',
  };
  for (const [t, c] of Object.entries(cases)) assert.equal(cat(t), c, t);
});

test('ignores headlines that only sound violent', () => {
  for (const t of [
    'Canadian banks seek to ease cash shortage concerns after cyber-attack warning',
    'Firefighters respond to structure fire on Nod Road in Clinton',
    'Gingerbread Man brings some fancy footwork to Mary Lynch',
    'Lynchburg father trains for Ironman to raise money for research',
    'Fans Mob Ajith On DareDevil Sets, Police Steps In',
    'Rams vs. Seahawks Odds: Total Dropping Ahead of NFC West Clash on Christmas Day',
    'Six Killed in Head-On Ayodhya Collision, CM Orders Relief',
    'Surat Court Acquits 11 In 2002 Godhra Riots Case; Evidence Lacking',
    'Asian Kickboxing Championship: Ansh Makorwal wins Gold; brother Aditya clinches Bronze',
    'Woman attacked by off-leash dog at Drumbeg Provincial Park',
    'Cops make arrest 56 years after teenage girl was brutally murdered',
    'Kuwait is all set for the international shooting championship',
  ]) assert.equal(cat(t), null, t);
});

test('reaction headlines are weak', () => {
  assert.equal(classify('UAE condemns terrorist attack in Damascus that killed three', { now }).weak, true);
});

test('strips site names from headlines', () => {
  assert.equal(cleanTitle('Kwara: Police arrest six after attack on headquarters – Daily Trust'), 'Kwara: Police arrest six after attack on headquarters');
  assert.equal(cleanTitle('Man stabbed at Perkins Road overpass business in Baton Rouge | Crime/Police'), 'Man stabbed at Perkins Road overpass business in Baton Rouge');
});

test('reads victims from headlines', () => {
  const cases = [
    ['Suicide bomber kills 27 people, wounds about 20 at a funeral', 27, 20],
    ['12 killed, 20 injured in Pakistani airstrikes in Afghanistan', 12, 20],
    ['Israeli attacks kill 3 Palestinians, including couple, wound 12 in Gaza', 3, 12],
    ['Car bomb kills three and wounds seven in Damascus', 3, 7],
    ['Death toll in Pakistan suicide blast rises to 27', 27, null],
    ['Mob burns suspect to death in Nasarawa', 1, null],
    ['25-year-old man shot dead in Delhi', 1, null],
    ['Two men stabbed during altercation near Atwater Market', null, 2],
    ['Indian bus driver runs over 21, shot dead in Singapore', 1, null],
    ['Milwaukee shooting leaves at least 15 bullet holes in car; 1 hurt', null, 1],
    ['Officers investigate shooting on Broadway in Fort Myers', null, null],
  ];
  for (const [t, k, i] of cases) assert.deepEqual(victimsFromTitle(t), { killed: k, injured: i }, t);
});

test('body numbers count only for the same town', () => {
  const f = 'KILL#200##1#Sudan#SU;KILL#4##4#Khartoum, Al Khartum, Sudan#SU;WOUND#50#foxes#4#Khartoum, Al Khartum, Sudan#SU';
  assert.deepEqual(victimsFromBody(f, { name: 'Khartoum' }), { killed: 4, injured: null });
});

test('locates stories', () => {
  const locs = parseGdeltLocations('1#Indian#IN#IN##20#77#IN#10;4#Delhi, Delhi, India#IN#IN07##28.66#77.21#-1#300;4#Mumbai, Maharashtra, India#IN#IN16##18.97#72.82#-2#50');
  assert.equal(pickLocation('Boy shot dead in Delhi flat', locs).place, 'Delhi, India');
  assert.equal(locs[0].country, 'India', 'demonyms become country names');
  const usOnly = parseGdeltLocations('4#Jadavpur, West Bengal, India#IN#IN28##22.4#88.3#-3#851;1#United States#US#US##39.8#-98.5#US#49');
  assert.equal(pickLocation('Shooting: Davidson, NC police respond to incident', usOnly).country, 'United States');
  assert.equal(geocodeText('Clashes erupt in Chittagong', '', 'BD').country, 'Bangladesh');
  assert.equal(geocodeText('Stock prices climb again'), null);
  const gaza = parseGdeltLocations('4#Gaza, Israel (General), Israel#IS#IS00##31.4167#34.3333#-7#5')[0];
  assert.equal(gaza.country, 'Palestinian Territories');
});

const put = (s, url, title, loc, h = 0, site = new URL(url).host) => s.add({ url, site, title, at: now.getTime() + h * 3600e3, locate: () => loc });
const delhi = { name: 'Delhi', place: 'Delhi, India', country: 'India', lat: 28.66, lon: 77.21, precision: 'city' };
const near = { ...delhi, name: 'Noida', place: 'Noida, India', lat: 28.57, lon: 77.32 };
const mumbai = { ...delhi, name: 'Mumbai', place: 'Mumbai, India', lat: 18.97, lon: 72.82 };

test('merges reports of one event, keeps separate events apart', () => {
  const s = new Store(openDb(':memory:'));
  assert.equal(put(s, 'https://a.com/1', '17-year-old student shot dead inside rented Thar in Madhu Vihar', delhi), 'new');
  assert.equal(put(s, 'https://b.com/1', 'Student, 17, found shot dead in Thar in Madhu Vihar', near, 2), 'merged');
  assert.equal(put(s, 'https://b.com/1', 'Student, 17, found shot dead in Thar in Madhu Vihar', near, 2), 'skipped');
  assert.equal(put(s, 'https://a.com/2', 'Shopkeeper stabbed to death over parking row in Andheri', mumbai), 'new');
  assert.equal(put(s, 'https://c.com/2', 'Minister condemns stabbing in unknown hamlet', { ...mumbai, country: 'Nepal' }), 'skipped');
  const all = s.list({ since: 0 });
  assert.equal(all.length, 2);
  assert.equal(all.find((i) => i.place.startsWith('Delhi')).sources, 2);
  assert.equal(put(s, 'javascript:alert(1)', 'Man stabbed to death in Mumbai market', mumbai), 'skipped');
});

test('joins the same event across languages', () => {
  const s = new Store(openDb(':memory:'));
  const t = ['Suicide bomber kills 27 at funeral in Khyber', 'Funeral bombing in Khyber kills 27', 'Khyber funeral suicide bombing kills 27', 'Suicide bombing at Khyber funeral kills at least 27', 'At least 27 killed in Khyber funeral suicide bombing', 'Khyber: suicide bomber kills 27 at funeral prayers'];
  const loc = { name: 'Khyber', place: 'Khyber, Pakistan', country: 'Pakistan', lat: 34, lon: 71.3, precision: 'region' };
  t.forEach((x, n) => put(s, `https://s${n}.com/`, x, loc, n / 10));
  put(s, 'https://f.com/', 'Atentado suicida en funeral de Pakistán deja al menos 27 muertos', { ...loc, place: 'Pakistan', precision: 'country' });
  s.consolidate(24 * 3650);
  const [i, ...rest] = s.list({ since: 0 });
  assert.equal(rest.length, 0);
  assert.equal(i.killed, 27);
  assert.equal(i.sources, 7);
});

test('agree() prefers backed tolls', () => {
  assert.equal(agree([12, 12, 27, 27, 27, 500]), 27);
  assert.equal(agree([null, null]), null);
});

test('GDELT helpers', () => {
  const body = Buffer.from('hello\tworld'), z = deflateRawSync(body), name = Buffer.from('x.csv');
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(z.length, 20); cd.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(30 + name.length + z.length, 16);
  assert.equal(unzipFirst(Buffer.concat([lh, name, z, cd, name, end])).toString(), 'hello\tworld');
  assert.equal(toStamp(parseStamp('20261225123000')), '20261225123000');
  assert.equal(decodeEntities('&#x628;&amp;&quot;&bogus;'), 'ب&"&bogus;');
});

test('parses RSS, including Google News style titles', () => {
  const d = new Date().toUTCString();
  const xml = `<rss><channel><item><title>Two lynched in Bogura over theft - The Example</title><link>https://n.example/1</link><pubDate>${d}</pubDate><source url="https://x">The Example</source></item>
    <item><title>Old story</title><link>https://n.example/2</link><pubDate>Mon, 01 Jan 2001 00:00:00 GMT</pubDate></item></channel></rss>`;
  const list = [...parseFeed(xml, 'BD')];
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Two lynched in Bogura over theft');
  assert.equal(list[0].locate(list[0].title).country, 'Bangladesh');
});

test('CSV cells are safe for spreadsheets', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell(-12.5), '-12.5');
  assert.equal(csvCell(null), '');
});

test('HTTP API', async () => {
  const s = new Store(openDb(':memory:'));
  s.add({ url: 'https://a.com/1', site: 'a.com', at: Date.now(), title: 'Mob beats man to death in Delhi market', locate: () => delhi });
  const server = createApp({ store: s, status: {}, webDir: new URL('../web', import.meta.url).pathname, retentionDays: 30 }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const { incidents } = await (await fetch(`${base}/incidents?hours=24`)).json();
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0].group, 'mob');
    const d = await (await fetch(`${base}/incidents/${incidents[0].id}`)).json();
    assert.equal(d.articles[0].url, 'https://a.com/1');
    assert.equal((await fetch(`${base}/incidents/999`)).status, 404);
    assert.equal((await (await fetch(`${base}/alerts`)).json()).cursor, incidents[0].id);
    assert.equal((await (await fetch(`${base}/alerts?after=0&group=mob`)).json()).incidents.length, 1);
    assert.equal((await (await fetch(`${base}/alerts?after=0&group=crime`)).json()).incidents.length, 0);
    assert.match(await (await fetch(`${base}/export.csv`)).text(), /Mob beats man to death/);
  } finally { server.close(); }
});
