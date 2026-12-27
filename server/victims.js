const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, couple: 2 };
const N = `(\\d{1,3}(?:,\\d{3})+|\\d{1,4}|${Object.keys(WORDS).join('|')})`;
const toNum = (s) => WORDS[s.toLowerCase()] ?? +s.replace(/,/g, '');

const DEAD = '(?:killed|dead|die[sd]?|deaths|slain|murdered|lynched|gunned down|massacred|(?:shot|stabbed|beaten|hacked|burn(?:ed|t)|stoned|bludgeoned) (?:to death|dead)|lose lives)';
const HURT = '(?:injured|wounded|hurt|hospitali[sz]ed|injuries|(?:shot|stabbed)(?! (?:dead|to death|and killed)))';
const PERSON = '(?:man|woman|boy|girl|teen(?:ager)?|student|teacher|officer|policeman|cop|constable|soldier|jawan|driver|businessman|farmer|child|toddler|baby|father|mother|husband|wife|son|daughter|brother|sister|suspect|thief|worker|trader|leader|activist|journalist|doctor|priest|pastor|imam|youth|person|techie|guard|vendor|labou?rer|resident|victim|lawmaker|councillor|influencer|nurse)';
const GAP = '(?:[\\s,]+(?!(?:and|after|when|among|as|in)\\b|injur|wound|hurt|kill|dead)[\\w\'’.-]+){0,5}?';
const FUZZ = '(?:at least |over |more than |around |about |nearly |up to |as many as |some )?';

const deadRx = [
  new RegExp(`\\b(?:death toll|toll)\\b[^\\d]{0,40}?\\b${N}\\b`, 'i'),
  new RegExp(`\\b(?:kill(?:s|ed|ing)?|claims?|leaves?(?=[^;:,]{0,40}\\b(?:dead|killed)\\b)|murder(?:s|ed)?|massacre[sd]?)\\s+${FUZZ}${N}\\b(?!\\s*(?:injur|wound|hurt|years?|hours?|days?|weeks?|months?|%|km|miles|homeless|displaced))`, 'i'),
  new RegExp(`\\b${N}(?!,)${GAP}[\\s,]+(?:\\w+ed |are |were |is |was |found |reported |feared )?${DEAD}\\b`, 'i'),
];
const hurtRx = [
  new RegExp(`\\b(?:injur(?:es|ed|ing)|wound(?:s|ed|ing)?|hurts?)\\s+${FUZZ}${N}\\b(?!\\s*(?:kill|dead|years?|hours?|days?))`, 'i'),
  new RegExp(`\\b${N}${GAP}[\\s,]+(?:\\w+ly |are |were |is |was |others? )?${HURT}\\b`, 'i'),
];
const oneDead = new RegExp(`\\b${PERSON}\\b[^.;:]{0,45}?\\b(?:killed|dead|dies|died|lynched|murdered|gunned down|beheaded|(?:shot|stabbed|beaten|hacked|burnt|burned|stoned|bludgeoned|strangled) (?:dead|to death|and killed))\\b|\\b(?:kills?|killed|murders?|murdered|lynch(?:es|ed)?|beheads?|(?:burns?|beats?|stabs?|hacks?|stones?|shoots?) (?:(?:the|a|an|his|her) )?(?:\\w+ ){0,3}?${PERSON}[^.;:]{0,20}(?:to death|dead))\\s*(?:(?:the|a|an|his|her)\\s+)?(?:\\w+\\s+){0,2}?${PERSON}?\\b`, 'i');
const oneHurt = new RegExp(`\\b${PERSON}\\b[^.;:]{0,40}?\\b(?:injured|wounded|hurt|stabbed|shot|assaulted|raped|gang-raped|beaten|thrashed|attacked)\\b`, 'i');

/** Read casualty numbers out of a headline. null means the headline gives no number. */
export function victimsFromTitle(title) {
  const t = String(title || '')
    .replace(/\b\d+[\s-]*(?:years?|yrs?|yo|y\/o|months?|weeks?)[\s-]*(?:old)?s?\b/gi, ' ')
    .replace(/,\s*\d{1,2}\s*,/g, ', ')
    .replace(/\b(?:aged?|sector|route|highway|i-|block|district|day|unit|flight|gate|no\.?|ward|phase|nh-?|class|grade)\s*-?\d+\b/gi, ' ')
    .replace(/\b(?:sh|us|fm|hwy|sr|rn)[\s-]\d{2,4}(?= (?:\w+ )?(?:man|woman|driver|crash|shooting)\b)/gi, ' ')
    .replace(new RegExp(`\\b(${PERSON}) \\d{1,2}\\b(?! (?:others?|people|persons|men|women|children|killed|dead|injured|wounded|hurt))`, 'gi'), '$1') // "girl 8 shot": an age
    .replace(/\b(?:911|999|112)(?= (?:call|dispatch|operator|tape)\w*)/gi, ' ')
    .replace(/\b\d+ (?=(?:\w+ )?(?:attacks|strikes|airstrikes|blasts|explosions|bombings|incidents|cases)\b)/gi, ' ')
    .replace(/\b(?:rs\.?|inr|tk|pkr|ngn|usd)\s?\d[\d.,]*\b/gi, ' ')
    .replace(/[₹$€£]\s?[\d.,]+\w*/g, ' ');
  const find = (list) => {
    for (const rx of list) {
      const m = t.match(rx);
      if (m) { const n = toNum(m[1]); if (n > 0 && n <= 5000 && !(n >= 1900 && n <= 2100)) return n; }
    }
    return null;
  };
  let killed = find(deadRx);
  let injured = find(hurtRx);
  if (killed === null && oneDead.test(t) && !/\b(people|men|women|villagers|soldiers|civilians|children|students|dozens|scores|hundreds|several|many)\b/i.test(t)) killed = 1;
  if (injured === null && killed === null && oneHurt.test(t)) injured = 1;
  return { killed, injured };
}

const NOT_PEOPLE = /\b(fox|lamb|cow|cattle|dog|cat|bird|chicken|sheep|goat|animal|pig|fish|job|bill|good)/i;

/** Casualties GDELT found in the article body, restricted to the incident's own town. */
export function victimsFromBody(countsField, loc) {
  let killed = null, injured = null;
  for (const c of String(countsField || '').split(';')) {
    const [type, n, who, locType, place = ''] = c.split('#');
    if (type !== 'KILL' && type !== 'WOUND') continue;
    const v = +n;
    if (!(v > 0 && v <= 100) || NOT_PEOPLE.test(who)) continue;
    // Body text is full of background totals. Only believe a number tied to this very place.
    if (locType !== '3' && locType !== '4') continue;
    if (!loc.name || !place.startsWith(loc.name + ',')) continue;
    if (type === 'KILL') killed ??= v; else injured ??= v;
  }
  return { killed, injured };
}
