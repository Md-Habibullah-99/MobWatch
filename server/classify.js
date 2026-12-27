import { CATEGORIES } from './categories.js';

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';

// Words that contain violent language but are not about violence.
const NOT_VIOLENCE = new RegExp(
  [
    'cyber[- ]?attack', 'ransomware', 'hack(ers|ed|ing) (attack|group)', 'phishing', 'skimming', 'quantum', 'heart attack', 'asthma attack', 'panic attack',
    'shark', 'k-?9\\b', 'cattle', 'hunt(er|ers|ing)\\b', 'trophy', 'pupp(y|ies)', 'street fighter', 'eggnog', 'fiction', 'riot\\W?s? (latest|earnings|report)', 'earnings', 'child sexual abuse material', 'open thread', 'spoilers', 'hacker', '\\bbulls?\\b', 'assault (brigade|regiment|battalion|rifle|weapon|unit)', 'road homicide', 'blotter', 'slaughter gang', 'attack ads?\\b', 'crocodile', '(dog|bear|tiger|leopard|elephant|lion|wolf|bee|snake|hippo) (attack|kill|maul|bit)', '(attack|killed|mauled|bitten)\\w* by ([\\w-]+ ){0,3}(dogs?|bears?|tigers?|leopards?|elephants?|lions?|wolf|wolves|bees|snakes?|crocodiles?|bull)',
    'box office', 'trailer', 'movie', 'films?\\b', 'netflix', 'episode', 'season \\d', 'tv (show|series|drama)', 'video game', 'gameplay', 'novel\\b', 'recipe', 'review:', 'soap opera', 'eastenders', 'coronation street', 'emmerdale', 'hollyoaks', 'horoscope', 'documentary', 'podcast', 'festival lineup', 'theme park',
    'championship', 'premier league', '\\bnfl\\b', '\\bnba\\b', '\\bnhl\\b', '\\bipl\\b', 'playoff', 'quarterback', 'touchdown', 'striker', 'midfielder', 'coach\\b', 'odds\\b', 'cricket', 'world cup', 'half-time', 'free throw', 'three-point', 'innings', 'wickets?', '\\bufc\\b', 'title (fight|clash)', 'vs\\.? ',
    'shooting (records?|medal|gold|team|range)', 'held hostage by (digital|fear|the past)', 'photo ?shoot', 'shooting star', 'shooting (schedule|location|guard|percentage|range|for (a |the |her |his )?(film|movie|song))', 'flash mob', 'fans mob', 'mobbed by fans', 'mob wife', 'the mob boss', 'bombshell', 'photobomb', 'bath bomb', 'riot games', 'laugh riot', 'pussy riot', 'quiet riot', 'verbal (attack|assault|clash)', 'war of words', 'price war', 'trade war', 'culture war', 'star wars', 'war on (drugs|waste|christmas)', 'civil war (era|museum)', 'climate', 'stocks?\\b.*attack', 'shares',
  ].join('|'), 'i');

// Accidents, disasters and disease: only kept when the title is explicitly violent.
const ACCIDENT = /\b(crash(es|ed)?|collision|collid\w+|accident\w*|overturn\w*|derail\w*|flood\w*|earthquake|quakes?|landslide|storm|cyclone|hurricane|tornado|drown\w*|collapse[sd]?|avalanche|electrocut\w*|lightning|hit[- ]and[- ]run|outbreak|virus|cholera|ebola|carbon monoxide|kayak|capsiz\w*|plane|helicopter)\b/i;

// Old cases, court process, statistics and commentary: not a new incident.
const NOT_NEW = new RegExp(
  [
    '\\b(sentenced?|sentencing|convict(ed|ion|s)?|acquit\\w*|trial|jury|juror|verdict|plead\\w*|pleas?|appeal(s|ed)? (court|against|over|denied|turned)|court|judge|chargesheets?|charge sheet|bail|parole|lawsuit|sue[sd]?|suing|jailed|life (in prison|imprisonment|term)|death (penalty|row|sentence)|gets \\d+|faces? (jail|prison|life|charges|new charges)|indict\\w*|extradit\\w*|inquest|inquiry|commission|testif\\w+|testimony|prosecutors?|defen[cs]e lawyer|attorney|executed|execution)\\b',
    'remanded', 'charged with possess\\w*', '\\bop-?ed\\b', 'exhibition', 'premieres?', 'licen[cs]ing', 'double standard', 'expos[eé]\\b', 'debunk\\w*', 'decades-old', '\\bsince (the )?(beginning|start|october|2\\d{3})', '\\bobits?\\b', '\\b(sentences|arraigned|voids)\\b', '\\b(years?|months?|decades?) (ago|after|later|on|since)\\b', 'anniversary', '\\banniv\\b', 'remember(s|ed|ing)\\b', 'commemorat\\w*', 'cold case', 'histor(y|ic|ical)\\b', 'survivor', 'memorial', 'looking back', 'revisited', 'explained', 'explainer', 'timeline', 'opinion\\b', 'editorial', 'analysis', 'year in review', 'top stories', 'what we know', 'who (is|was)\\b', 'biggest (stories|news)', '\\bof the year\\b',
    'domestic violence (awareness|survivor|shelter|bill|hotline|services)', 'gender[- ]based violence', 'violence against women', 'violence prevention', 'crime (rate|statistics|stats|figures|drops?|falls?|rises?)', 'homicides? (rate|drop|fall|down|up)', 'murder (rate|mystery)', 'per ?cent', '\\d pc\\b', '\\bpast\\b.*incidents', 'lessons from', 'commended', '\\d%', 'survey', 'study\\b', 'report (says|finds)', 'statistics', '\\b(claim|claims|deny|denies|denied|alleges?) (he|she|they)\\b',
    '\\bnew (law|bill|technology|safety)\\b', 'crossword', 'quiz', 'nuclear (deal|talks)', 'how to\\b', '^why\\b', '^how\\b', '^what\\b', 'could\\b', 'fake\\b', 'hoax', 'fact[- ]check',
    `\\b(${MONTHS}) (\\d{1,2} )?(shooting|stabbing|murder|killing|attack|homicide|assault|riots?|clashes)`,
  ].join('|'), 'i');

// Reaction and follow-up headlines. They may support an incident that is
// already on the map but never create one.
const REACTION = /\b(condemn\w*|condolence\w*|warns?|warned|warning|urges?|urged|calls? (for|on)|demands?|vows?|vowed|praises?|slams?|blasts [A-Z]\w+|reacts?|mourn\w*|tribute\w*|vigil|funeral of|fundraiser|gofundme|identified|probe|seeks?|appeals? for|statement|denounces?|deplores?|rejects?|accuses?|visits?|pledges?|promises?|compensation|protests? (against|over|after|alleged)|safety audit|talks|ceasefire|truce|summon\w*|threat(s|en\w*)?|fears?|should|plan(s|ned|ning)?|plot(s|ted)?|foiled|thwarted|averted|prevent\w*|drills?|simulat\w*|training|exploit\w*|incit\w*|brac(e|es|ing)|concerns?|fuel(s|ing|ling)?|amid|instigate|links?|linked|insurgency|displaced|discharged|recovering|motive|updates?|details|family says?|strike after|on edge|turbulent)\b/i;

const KILL = '(kill(s|ed|ing|ings)?|dead|die[sd]?|deaths?|fatal(ly)?|slain|murder(s|ed|ing)?)';
const CROWD = '(police|cops|protest(e|o)rs?|villagers?|residents|groups?|factions?|supporters|activists|workers|students|tribes?|tribal|communal|communit(y|ies)|gangs?|cult(ists)?|farmers|herders|settlers|fans|sect(arian|s)?|part(y|ies)|bjp|families|migrants|security forces|locals)';
const FORCES = '(army|armies|troops|soldiers|military|militants?|rebels?|insurgents?|militia\\w*|taliban|rsf|idf|jihadists?|hamas|hezbollah|houthis?|forces|terrorists?|naxals?|maoists?|paramilitar\\w*)';
const r = (s) => new RegExp(s, 'i');

// First match wins, so the most specific categories come first.
const RULES = [
  ['mob_attack', r(`\\b(lynch(ed|ings?|es)\\b|lynch mob|mob (attack\\w*|violence|justice|lynch\\w*|beat\\w*|kill\\w*|burn\\w*|torch\\w*|storm\\w*|vandal\\w*|set\\w*|assault\\w*|ransack\\w*|action|fury|thrash\\w*|loot\\w*|stone[sd]?|destroy\\w*|drag\\w*|invade\\w*|raze[sd]?|sets?)|(angry|irate|violent|enraged|furious|armed|unruly|lawless|islamist|hindu|muslim) mob|(by|to|from) (a |an |the )?\\w* ?mob\\b|mob of \\d+|mobs\\b.*(attack|kill|burn|torch|loot)|jungle justice|vigilant(e|es) (kill|beat|attack|mob)\\w*|(beaten|thrashed|burn(ed|t)|stoned|hacked) (to death )?by (a |an |the )?(angry |irate )?(mob|crowd|villagers|locals|residents)|(villagers|locals|residents|crowd) (beat|lynch|thrash|burn|stone|kill|torch)\\w*)`)],
  ['sexual', r('\\b(gang-?\\s?rap(e|ed|es|ing)|rap(e|ed|es|ing)\\b|sexual(ly)? (assault|abuse|attack|violence|batter|molest)\\w*|molest(ed|ing|ation|s)?)\\b')],
  ['riot', r(`\\b(riot(s|ed|ers?|ing)?\\b|looting|looters?|arson attack|unrest\\b.*${KILL}|violen(t|ce)\\b.{0,30}\\b(protests?|demonstrations?|rall(y|ies)|unrest|polls?|election)|(protests?|protest(e|o)rs|demonstrat\\w+|rally)\\b.{0,60}\\b(turn(s|ed)? violent|violen(t|ce)|killed|kills|dead|injured|tear ?gas|torch(ed)?|set (fire|ablaze)|clash\\w*|storm(ed)?|vandali[sz]\\w+)|(tear ?gas|rubber bullets)\\b.{0,50}(protest|crowd|demonstrat)|(houses?|homes?|shops?|office|vehicles?|church|mosque|temple|police station)\\b.{0,25}\\b(torched|set ablaze|ransacked|set on fire|vandali[sz]ed))`)],
  ['clash', r(`(\\bclash(es|ed)?\\b.{0,60}\\b${CROWD}|\\b${CROWD}\\b.{0,40}\\bclash(es|ed)?\\b|\\b(communal|tribal|ethnic|sectarian|factional|cult|gang|intercommunal) (violence|clash\\w*|war|fight\\w*|attack\\w*|killings?|conflict)|\\b(gang|street|mass) (fights?|brawls?|wars?)\\b|\\bmass brawl|group clash)`)],
  ['bombing', r('\\b(suicide (bomb\\w*|attack\\w*|blast)|car bomb|(bomb|grenade|ied|crude bomb|roadside|landmine)s?\\b.{0,25}\\b(blasts?|explo\\w+|attacks?|kill\\w*|injur\\w*|wound\\w*|hits?|hurled|thrown|went off|detonat\\w*)|(car|vehicle) (blast|bomb\\w*|explod\\w+)|(blasts?|explosion)\\b.{0,40}\\b(attack|bomb\\w*|mosque|funeral|market|convoy|militants?)|bombings?\\b|bombers?\\b|terror(ist|ism)? (attack|strike|incident)\\w*|boko haram|islamic state|isis|iswap|al[- ]shabaab)\\b')],
  ['war', r(`\\b((air|drone|missile|rocket|artillery)[- ]?(strikes?|attacks?|barrage|raids?)|airstrikes?|shelling|shelled|(russian?|ukrainian?|israeli?|houthi|rsf|iranian?) (strikes?|attacks?|forces|army|fire|troops|drones?|bombardment)\\b.{0,60}\\b(${KILL}|wound\\w*|injur\\w*|hit|strike)|${FORCES}\\b.{0,50}\\b(clash\\w*|attack(s|ed)?|ambush\\w*|kill(s|ed)?|raid(s|ed)?|gunfight|massacre[ds]?)|ambush(ed|es)?|gun ?fights?|gun ?battles?|firefights?|crossfire|(kill(s|ed)?|clash\\w*|attack(s|ed)?|encounter)\\b.{0,40}\\b${FORCES}|massacre[ds]?)\\b`)],
  ['kidnapping', r('\\b(kidnap(s|ped|pers?|ping|pings)?|abduct(s|ed|ion|ions|ors?|ing)?|held hostage|hostage[- ]taking|taken hostage)\\b')],
  ['shooting', r(`\\b(shot (dead|at\\b|and (killed|wounded|injured))|(fatal(ly)?|mass|deadly|double|triple|school|drive[- ]by|police|officer[- ]involved|gang) (shot|shootings?)|shootings?\\b|shootout|gunm[ae]n|gunned down|gunfire|(opens|opened|opening) fire|open fire (on|at)|bandits? (kill|attack|shoot)\\w*|(man|woman|boy|girl|teen\\w*|officer|people|person|student|driver|child|volunteers?|male|female|worker|\\d+) (was |were |is |are )?(shot|wounded in shooting)|shoots?\\b.{0,30}\\b(man|woman|wife|husband|people|dead|police|officer|son|daughter|father|mother|neighbou?r|himself|student|suspect|driver))\\b`)],
  ['assault', r(`\\b(stab(s|bed|bing|bings)|hacked to death|knife (attack|crime)\\w*|knifed|machete|murder(s|ed|ing)?|homicide|behead\\w*|decapitat\\w*|dismember\\w*|strangl\\w*|slain|slaughtered|(beaten|bludgeoned|thrashed|burn(ed|t)|stoned|kicked|punched|stomp(ed|ing)) (to death|by|up)|acid attack|assault(s|ed|ing)?|beat(s|en)? up|(man|woman|boy|girl|teen\\w*|student|teacher|officer|driver|journalist|doctor|youth|victim)\\b.{0,30}\\b(attacked|assaulted|brutally|beaten)|attack(s|ed)?\\b.{0,50}\\b(${KILL}|injur\\w*|wound\\w*|hospital\\w*)|attack(s|ed)? (on|at) .{0,40}\\b(convoy|village|church|mosque|temple|homes?|school|hospital|market|camp|shop|police|journalists?|students?|woman|man|couple|family)|settler attacks?|${KILL}\\b.{0,50}\\battack(s|ed|ers?)?|killed by (police|a man|man|husband|wife|son|brother|gang|assailants|attackers|robbers))\\b`)],
];

// Core terms for headlines GDELT collected in other widely spoken languages.
const FOREIGN = [
  ['mob_attack', /\blinch(a|ar|an|aron|ad[oa]s?|amiento)\b|linciamento|\blynch(é|er|age)\w*|turba (enfurecida|mata|golpea|quema)|গণপিটুনি|मॉब लिंचिंग|भीड़ ने|হামলা চালিয়েছে জনতা|ہجوم کا تشدد|dikeroyok|pengeroyokan|amuk massa|самосуд|\blin[çc] (edil|girişim)\w*/i],
  ['sexual', /violaci[óo]n (sexual|grupal|de una)|agresi[óo]n sexual|estupro|\bviol(ée|er|s)? (d'|en r[ée]union|collectif)|agression sexuelle|ধর্ষণ|दुष्कर्म|बलात्कार|زیادتی|اغتصاب|pemerkosaan|изнасилова\w+/i],
  ['riot', /disturbios|saqueos?|\bmotines?\b|protestas? violent\w+|[ée]meutes?|saccag\w+|দাঙ্গা|ভাঙচুর|অগ্নিসংযোগ|दंगा|उपद्रव|तोड़फोड़|أعمال شغب|kerusuhan|беспорядк\w+/i],
  ['clash', /সংঘর্ষ|দুই পক্ষের|झड़प|मारपीट|bentrok(an)?|tawuran|\brixe\b|pelea (campal|masiva)|briga generalizada|массов\w+ драк\w+/i],
  ['bombing', /atentado (suicida|terrorista|con bomba)|coche bomba|attentat|ataque terrorista|বোমা (হামলা|বিস্ফোরণ)|ককটেল বিস্ফোরণ|बम (धमाका|विस्फोट)|आत्मघाती|خودکش (حملہ|دھماک)|تفجير|انفجار عبوة|serangan bom|теракт|bombalı saldırı/i],
  ['war', /ataques? a[ée]reos?|bombardeos?|frappes? (a[ée]riennes?|isra[ée]liennes?|russes?)|ড্রোন হামলা|বিমান হামলা|हवाई हमला|मुठभेड़|غارة|غارات|قصف|serangan (udara|drone)|обстрел\w*|авиаудар\w*|hava saldırısı/i],
  ['kidnapping', /secuestr(o|an|aron|ad[oa]s?)|sequestr(o|ad[oa]s?|am)|enl[èe]vement|অপহরণ|अपहरण|اغوا|اختطاف|penculikan|похищен\w+/i],
  ['shooting', /tiroteos?|balacera|a (tiros|balazos)|muert[oa]s? a tiros|tiroteio|baleado|a tiros|fusillade|tu[ée]\w* par balles?|গুলিতে নিহত|গুলি করে হত্যা|गोली मार(कर)?|فائرنگ|إطلاق نار|penembakan|стрельб\w+|silahlı saldırı/i],
  ['assault', /asesin(ad[oa]s?|ato|an|aron)|apuñal\w+|homicidio|assassinat(o|é|ée)|assassinad[oa]|esfaquead[oa]|homic[íi]dio|poignard\w+|meurtre|homicide|কুপিয়ে (হত্যা|জখম)|পিটিয়ে হত্যা|হত্যা|हत्या|चाकू|قتل|طعن|pembunuhan|penusukan|убийств\w+|зарезал\w*|öldürüldü|bıçakla\w*/i],
];
const FOREIGN_SKIP = /pel[íi]cula|filme?\b|s[ée]rie|tribunal|juicio|condenad\w+|sentenci\w+|julgamento|proc[èe]s|condamn\w+|aniversario|anivers[áa]rio|anniversaire|f[úu]tbol|futebol|ciber|cyber|মামলা|রায়|আদালত|কারাদণ্ড|চলচ্চিত্র|বার্ষিকী|अदालत|कोर्ट|फिल्म|محكمة|عدالت|فيلم|pengadilan|sidang|vonis|суд\w*|приговор\w*|фильм|mahkeme|accident|accidente|acidente|দুর্ঘটনা|दुर्घटना|kecelakaan|ДТП|huelga|колони|осужд\w+|фигурант\w*|непричастн\w*|невиновн\w*|предотврат\w*|задержали|হত্যাকাণ্ডের বিচার|exposici[óo]n|pol[íi]tic\w+|cinema|teatro|\bfilem\b|\bpeur\b|proiezione|\bebriedad|pasca ?kerusuhan|(usai|soal|terdampak).{0,25}kerusuhan|গাড়ি|মোটরসাইকেল|ট্রাক|বাসের|টোটো|মুখোমুখি|مقدمہ|ہائیکورٹ|سال بعد|ضمانت|जमानत|ज़मानत|साल बाद|মামলার|تصادم|تدين|يدين|يعزي|condena(n|ron)? (el|la|os|o|a)\b|k[ıi]nad[ıi]|kutuk|осудил\w*|соболезн\w*|निंदा|নিন্দা|مذمت/i;

const OTHER_LATIN = /\b(il|del|della|di|les|une?|una|der|das|und|och|yang|dan|bakal|jadi|een|het|que|com|por|para|dei|nel|dos|das)\b/i;
const LATIN_ENGLISH = /\b(the|in|of|to|after|for|on|at|by|with|and|is|are|a|as|from|over|man|police|killed|dead)\b/i;

/** Decode the site name out of a headline: "Story text | Site - Section" → "Story text". */
export function cleanTitle(t) {
  let s = String(t || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(arab news|watch|video|photos?|breaking( news)?|urgent|update[d]?|exclusive|1st ld|just in|live( updates?)?)\s*[:|]\s*/i, '');
  // Drop trailing " | Site" chunks, then a short trailing " - Site".
  const parts = s.split(/\s+\|+\s+/);
  if (parts.length > 1) s = parts.reduce((a, b) => (b.length > a.length ? b : a));
  const m = s.match(/^(.{25,}?)\s+[-–—]\s+([^-–—]{2,60})$/);
  if (m && !/\b(kill|dead|injur|police|attack|shot|stab|report|official)/i.test(m[2]) && m[2].split(' ').length <= 7) s = m[1];
  return s.trim();
}

/**
 * Decide whether a headline reports a violent incident.
 * @returns {{category:string, group:string, weak:boolean}|null}
 */
export function classify(rawTitle, { now = new Date() } = {}) {
  const title = cleanTitle(rawTitle);
  if (title.length < 15) return null;
  const year = now.getUTCFullYear();
  for (const m of title.matchAll(/\b(19\d\d|20\d\d)\b/g)) if (+m[1] !== year && !/\d/.test(title[m.index - 1] || '')) return null;

  const nonLatin = /[^\u0000-\u024F\u2000-\u20CF]/.test(title);
  if (nonLatin || !LATIN_ENGLISH.test(title)) {
    if (!FOREIGN_SKIP.test(title)) {
      for (const [category, rx] of FOREIGN) if (rx.test(title)) return out(category, false);
    }
    // The English rules below still apply to bare URL slugs, but not to accented text.
    if (nonLatin || /[\u00c0-\u024f]/.test(title) || OTHER_LATIN.test(title)) return null;
  }
  if (NOT_VIOLENCE.test(title) || NOT_NEW.test(title)) return null;
  for (const [category, rx] of RULES) {
    if (!rx.test(title)) continue;
    if (ACCIDENT.test(title) && !/\b(shot|shooting|stab\w*|mob|lynch\w*|bomb\w*|gunm[ae]n|strikes?|airstrikes?|drone|missile|attack\w*|murder\w*|kidnap\w*|rap(e|ed))\b/i.test(title)) return null;
    return out(category, REACTION.test(title));
  }
  return null;
}
const out = (category, weak) => ({ category, group: CATEGORIES[category].group, weak });
