// ------------------------------
// js/generator.js
// Core name generation logic
// ------------------------------

let WORDS = null;

// ------------------------------
// Initialization: load wordlists
// ------------------------------
export async function initWordlists(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);

  const text = await res.text();
  WORDS = {};

  // Each line is JSON: { type, sub, words }
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const { type, sub, words } = JSON.parse(t);
    (WORDS[type] ??= {})[sub] = Array.isArray(words) ? words : [];
  }
}

// Helper: return array of words or []
function A(type, sub) {
  const arr = WORDS?.[type]?.[sub];
  return Array.isArray(arr) ? arr.filter(Boolean) : [];
}

// ------------------------------
// RNG Utilities
// ------------------------------
// Deterministic RNG for reproducibility
function hashString(str){ 
  let h=1779033703^str.length; 
  for(let i=0;i<str.length;i++){ 
    h=Math.imul(h^str.charCodeAt(i),3432918353); 
    h=(h<<13)|(h>>>19);
  } 
  return (h>>>0)/2**32; 
}

function mulberry32(a){ 
  return function(){ 
    let t=a+=0x6D2B79F5; 
    t=Math.imul(t^t>>>15,t|1); 
    t^=t+Math.imul(t^t>>>7,t|61); 
    return ((t^t>>>14)>>>0)/4294967296; 
  } 
}

function seededRng(seed){
  if (typeof seed === "number" && Number.isInteger(seed)) return mulberry32(seed>>>0);
  const base = Math.floor(hashString(String(seed||""))*2**32)>>>0;
  return mulberry32(base);
}

const choice = (rng, arr) => {
  if (!Array.isArray(arr) || arr.length===0) throw new Error("choice() received empty array");
  return arr[Math.floor(rng()*arr.length)];
};

// ------------------------------
// Title Case & Basic Phonology
// ------------------------------
const SMALL_PARTICLES = new Set(["de","von","of","la","le","da","del","di","du","de la"]);

// Capitalizes names properly (handles Mc/Mac, particles, hyphens)
function smartTitleCase(s){
  return s.split(/(\s+|-)/).map((tok, idx, arr) => {
    if (tok==="-" || tok.trim()==="") return tok;
    const lower = tok.toLowerCase();
    const prev = arr[idx-1];
    const afterHyphen = prev === "-";

    if (idx>0 && !afterHyphen && SMALL_PARTICLES.has(lower)) return lower;
    if (/^mc[a-z]/i.test(lower)) return "Mc"+lower.slice(2,3).toUpperCase()+lower.slice(3);
    if (/^mac[a-z]/i.test(lower)) return "Mac"+lower.slice(3,4).toUpperCase()+lower.slice(4);
    return lower.charAt(0).toUpperCase()+lower.slice(1);
  }).join("");
}

// Rough syllable counting
const VOWELS = /[aeiouy]+/gi;
function syllableCount(w){
  const s = (String(w).toLowerCase().match(VOWELS) || []).length;
  return Math.max(1, s - (/\w+e$/.test(String(w).toLowerCase()) ? 1 : 0));
}

// Extract last syllable-ish chunk
function lastSyllable(w){
  const chunks = (String(w).toLowerCase().match(/[^aeiouy]*[aeiouy]+[^aeiouy]*/g) || []);
  return (chunks[chunks.length-1] || String(w).toLowerCase());
}

// ------------------------------
// Trochaic Bias (optional)
// ------------------------------
const STOP_END = /(ck|[ptkbdg])$/i;
const PENULT_CLOSE = /[bcdfghjklmnpqrstvwxyz][aeiouy]+[bcdfghjklmnpqrstvwxyz]/i;

// Assigns score: longer words + final stops favored
function trochaicScore(w){
  const s = syllableCount(w);
  let score = 0;
  if (s > 1) score += 1;
  if (STOP_END.test(w)) score += 1;
  if (PENULT_CLOSE.test(w)) score += 0.5;
  return score;
}

// Weighted random selection
function weightedChoice(rng, arr, weightFn){
  const weights = arr.map(x => Math.max(0.0001, weightFn(x)));
  const total = weights.reduce((a,b)=>a+b,0);
  let pick = rng()*total;
  for (let i=0; i<arr.length; i++){
    pick -= weights[i];
    if (pick <= 0) return arr[i];
  }
  return arr[arr.length-1];
}

// Prefer strict trochaic words if possible
function pickWithTrochaicBias(rng, list){
  const strict = list.filter(w => syllableCount(w) > 1 && STOP_END.test(w));
  if (strict.length >= 50) return choice(rng, strict);
  const alpha = 1.25;
  return weightedChoice(rng, list, w => 1 + alpha * trochaicScore(w));
}

// ------------------------------
// Diminutives
// ------------------------------
const DIMINUTIVES = [
  "ito","ita","ette","ling","let","kins","kin","ino","ina",
  "ers","ster","ski","sy","sie","zie","zo","y","ie",
  "paws","bean","beans","bun","buns","belle","bug","boop","bop","boo","cub","pup","paw",
  "cake","cakey","snack","snacks","chip","chips","crumb","berry","muff","pie","tart","scone","jam","nugget",
  "doodle","doodles","noodle","noodles","wiggle","snuggle","cuddle","fluff","fluffy","fuzzle",
  "tron","bot","droid","zilla","oid","spark","core","byte","prime","scope","nator","borg",
  "aroo","arooz","wump","wumpy","pants","pantses","meister","man","o","ums","umsies","kinses"
];

// Attach diminutive suffix (removes final vowel if suffix starts w/vowel)
function attachDiminutive(noun, suf){
  const startsWithVowel = /^[aeiou]/i.test(suf);
  let base = noun;
  if (startsWithVowel) {
    base = base.replace(/[aeiouy]+$/i, "");
    if (!base) base = noun;
  }
  return base + suf;
}

// ------------------------------
// Reduplication
// ------------------------------
function syllablesOf(w){
  return (String(w).toLowerCase().match(/[^aeiouy]*[aeiouy]+[^aeiouy]*/g) || []);
}
function firstSyllable(w){ 
  return syllablesOf(w)[0] || String(w).slice(0, Math.max(1, Math.ceil(w.length/3))); 
}

// Repeat noun in playful ways
function reduplicate(rng, noun){
  const syl = syllableCount(noun);
  const n = noun.toLowerCase();

  if (syl <= 1 || n.length <= 4) {
    return rng() < 0.85 ? `${noun} ${noun}` : `${noun}-${noun}`;
  }
  if (syl === 2) {
    return rng() < 0.7 ? `${noun} ${noun}` : `${noun}-${lastSyllable(noun)}`;
  }
  return rng() < 0.6
    ? `${noun}-${lastSyllable(noun)}`
    : `${firstSyllable(noun)}-${noun}`;
}

// ------------------------------
// Alliteration
// ------------------------------
const DEFAULT_ADJ_FALLBACKS = ["tiny","little","lovely","lively","lucky","gentle","gnarly","grand","glossy","silky","sassy","super"];

function adjectivePool(){
  return [
    ...A("adjectives","size"),
    ...A("adjectives","age"),
    ...A("adjectives","emotions"),
    ...A("adjectives","taste"),
    ...A("adjectives","colors"),
    ...A("adjectives","speed"),
    ...A("adjectives","sound"),
    ...A("adjectives","shape"),
    ...A("adjectives","materials"),
    ...A("adjectives","weather"),
    ...A("adjectives","physics"),
    ...A("adjectives","temperature"),
    ...A("adjectives","appearance"),
    ...A("adjectives","corporate_prefixes"),
  ];
}

// Picks adjective sharing 1–2 starting letters with noun
function alliterativeAdjFor(rng, noun){
  const a = adjectivePool();
  const key2 = (noun.toLowerCase().replace(/[^a-z]/g,"").slice(0,2)) || "";
  const key1 = key2.slice(0,1);

  const two = key2 ? a.filter(x => x.toLowerCase().startsWith(key2)) : [];
  if (two.length) return choice(rng, two);

  const one = key1 ? a.filter(x => x[0]?.toLowerCase() === key1) : [];
  if (one.length) return choice(rng, one);

  return choice(rng, DEFAULT_ADJ_FALLBACKS);
}

// ------------------------------
// Titles
// ------------------------------
const TITLES = [
  "Sir","Lady","Lord","Dame","Baron","Baroness","Viscount","Viscountess","Count","Countess",
  "Marquess","Marchioness","Duke","Duchess","Prince","Princess","King","Queen","Emperor","Empress",
  "Captain","Commander","Commodore","Admiral","Major","Colonel","General","Marshal","Warden","Ranger","Constable",
  "Lieutenant","Corporal","Private","Ensign","Sergeant","First Officer",
  "Professor","Doctor","Chief","Director","Master","Mistress","Archon","Chancellor","Dean","Officer","Engineer",
  "Mr.","Mrs.","Ms.","Miss","Mx.","Dude","Bro","Buddy","Pal","Boss","Coach","Neighbor","Homie","Bestie","Champ",
  "Mayor","Sheriff","Detective","Agent","Spy","Ninja","Sensei","Guru","Judge","Overlord","Manager","Intern",
  "Counselor","Guide","Mentor","Leader","Captain-General",
  "Saint","Oracle","Sage","Wizard","Witch","Magister","Magus","Seer","Prophet","Sorcerer","Warlock","Shaman",
  "Cleric","Priest","Priestess","Cardinal","Pope","Reverend",
  "Champion","Hero","Legend","Icon","Celebrity","Star","Superstar","Rockstar","Idol","Queen Bee",
  "Kingpin","Big Cheese","Top Cat","Number One","Chosen One","Boss Cat"
];

// ------------------------------
// Theme Pools
// ------------------------------
// Returns nouns for a given theme, with fallbacks to broader sets.
function themePool(theme){
  const pool = {
    cheese:  A("nouns","cheese"),
    food:    [...A("nouns","food"), ...A("nouns","fruit"), ...A("nouns","seasonings"), ...A("nouns","fast_food"), ...A("nouns","meat"), ...A("nouns","baked_goods")],
    cottagecore: [...A("nouns","plants"), ...A("nouns","birds"), ...A("nouns","wood"), ...A("nouns","geography"), ...A("nouns","mushrooms")],
    human:   [...A("names","surnames_english"), ...A("names","people_founders"), ...A("names","people_butlers")],
    chaos:   [...A("nouns","gaming"), ...A("nouns","startups"), ...A("nouns","ghosts"), ...A("nouns","apex_predators"), ...A("nouns","myth")],
    mixed:   [...A("nouns","cats"), ...A("nouns","dogs"), ...A("nouns","birds"), ...A("nouns","astronomy"), ...A("nouns","cheese"), ...A("nouns","food")],
    space:   [...A("nouns","astronomy"), ...A("nouns","geometry"), ...A("nouns","radio"), ...A("nouns","physics"), ...A("nouns","metals")],
    ocean:   [...A("nouns","water"), ...A("nouns","fish"), ...A("nouns","geography"), ...A("nouns","ships"), ...A("nouns","weather")],
    flora:   [...A("nouns","plants"), ...A("nouns","fruit"), ...A("nouns","seasonings"), ...A("nouns","wood"), ...A("nouns","mushrooms")],
    animals: [...A("nouns","cats"), ...A("nouns","dogs"), ...A("nouns","birds"), ...A("nouns","snakes"), ...A("nouns","monkeys"), ...A("nouns","fish"), ...A("nouns","apex_predators")]
  }[theme] || [];

  if (pool.length) return pool;

  // Fallback: all nouns
  if (WORDS?.nouns) {
    const allNouns = Object.values(WORDS.nouns).flat().filter(Boolean);
    if (allNouns.length) return allNouns;
  }

  // Last resort: everything
  if (WORDS) {
    const everything = Object.values(WORDS).flatMap(o => Object.values(o)).flat().filter(Boolean);
    if (everything.length) return everything;
  }

  throw new Error(`Empty pool for theme "${theme}"`);
}

// ------------------------------
// Main Generators
// ------------------------------
export function generateOne(rng, opts){
  const { theme, allit, trochee, dimin, title, redup, neoseed } = opts;

  let nouns = themePool(theme);

  // Trochaic mode: add more technical wordlists
  if (trochee) {
    nouns = [
      ...nouns,
      ...A("nouns","geometry"),
      ...A("nouns","tools"),
      ...A("nouns","metals"),
      ...A("nouns","minerals"),
      ...A("nouns","vehicles"),
      ...A("nouns","sports"),
      ...A("nouns","instruments"),
    ].filter(Boolean);
  }

  // Pick noun (with or without trochaic weighting)
  let noun = trochee ? pickWithTrochaicBias(rng, nouns) : choice(rng, nouns);

  // Apply diminutive suffix
  if (dimin) {
    const suf = choice(rng, DIMINUTIVES);
    noun = attachDiminutive(noun, suf);
  }

  // Apply reduplication
  if (redup) {
    noun = reduplicate(rng, noun);
  }

  // Apply alliteration (adjective + noun)
  let phrase = allit ? `${alliterativeAdjFor(rng, noun)} ${noun}` : noun;

  // Append/prepend custom seed word if provided
  if (neoseed && String(neoseed).trim()) {
    const seedWord = String(neoseed).trim();
    phrase = (rng() < 0.5) ? `${seedWord} ${phrase}` : `${phrase} ${seedWord}`;
  }

  // Apply title
  if (title) {
    phrase = `${choice(rng, TITLES)} ${phrase}`;
  }

  // Final polish: title-case + normalize whitespace
  return smartTitleCase(phrase.replace(/\s+/g," ").trim());
}

// Generate multiple names
export function generateMany({ count=10, seed, ...opts }){
  if (!WORDS) throw new Error("Wordlists not loaded yet");
  const rng = seededRng(Number.isInteger(seed) ? seed : `${Date.now()}-${Math.random()}`);
  const out = [];
  for (let i=0; i<count; i++) out.push(generateOne(rng, opts));
  return out;
}
