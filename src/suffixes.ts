/**
 * Turkish word endings: which ones a word takes, and what the result looks like
 * ("renk" → rengi, "burun" → burnum, "gitmek" → gidiyor).
 *
 * The sound rules live here; what can't be known from a word's spelling (does it
 * soften, does it drop a vowel, is it a noun at all) comes from `lexicon/`.
 * A word that isn't in there gets no endings: rather none than a wrong one.
 */

export interface Stem {
  /** As in the word list ("renk", "gitmek"). */
  word: string;
  noun: boolean;
  /** Says how or what someone is: "güzelsin". Many are nouns too. */
  adjective: boolean;
  verb: boolean;
  /** What stands before an ending that starts with a vowel: "reng", "burn", "hakk", "gid". */
  softBase: string;
  /** What stands before any other: "renk", "burun", "hak", "git". */
  base: string;
  /** Sources disagree on `softBase` ("bloku", "bloğu"): only endings that leave it alone. */
  unsure: boolean;
  /** Takes front vowels in spite of its own: "saat" → saatler. */
  front: boolean;
  /** Ends in a possessive already ("zeytinyağı"): only cases follow. */
  possessed: boolean;
  /** Plural in meaning ("evrak"): no plural ending. */
  noPlural: boolean;
  /** Aorist vowel is ı/i/u/ü ("gelir") rather than a/e ("yapar"). */
  narrowAorist: boolean;
  /** Said of things only ("yağmak", "belirtilmek", "ucuz"): no "I", "you" or "we". */
  impersonal: boolean;
  /** 0 (hardly ever seen in print) … 9 (everyday). */
  known: number;
  /** Takes endings, but not freely ("kadar", "mümkün", "iki"): only those seen in print. */
  onlySeen: boolean;
  /** Takes no endings, and is never meant as a form of another word: "hatta" isn't "hat" + "ta". */
  alone: boolean;
  /** How often each of its forms is seen in print, a digit for each of `endingsOf`: 0 (never) … 9. */
  seen: string;
}

const VOWELS = "aıoueiöüâîû";
const FRONT = "eiöüî";
const ROUND = "ouöüû";
const VOICELESS = "fstkçşhp";
export const isVowel = (ch = "") => ch !== "" && VOWELS.includes(ch);
const vowelsOf = (word: string) => [...word].filter(isVowel);

const SOFT: Record<string, string> = { p: "b", ç: "c", t: "d", k: "ğ", g: "ğ" };
const soften = (word: string) =>
  word.endsWith("nk") ? word.slice(0, -1) + "g" : word.slice(0, -1) + (SOFT[word.at(-1)!] ?? word.at(-1)!);

/** One line of the lexicon: word, flags, how well known, how often each form is seen. */
export function parseStem(line: string): Stem {
  const [word, flags, known, seen = ""] = line.split("\t");
  const has = (f: string) => flags.includes(f);
  const verb = has("v");
  const base = verb ? word.slice(0, -3) : word;
  let softBase = base;
  if (has("d")) softBase = softBase.slice(0, -2) + softBase.at(-1);
  if (has("s")) softBase = soften(softBase);
  if (has("g")) softBase += softBase.at(-1);
  return {
    word, verb, base, softBase,
    noun: has("n"), adjective: has("a"),
    unsure: has("u"), front: has("f"), possessed: has("p"), noPlural: has("l"),
    narrowAorist: has("i"), impersonal: has("x"),
    known: Number(known), onlySeen: has("o"), alone: has("="), seen,
  };
}

/**
 * Write `ending` after `stem`. In an ending, A is a/e, I is ı/i/u/ü, D is d/t, C is c/ç,
 * a first letter in brackets is there only to keep two vowels or two consonants
 * apart, R is the aorist ("gelir", "yapar") and P the vowel before "yor".
 */
export function attach(stem: Stem, ending: string): { base: string; ending: string } | null {
  let base = stem.base;
  let rest = ending;
  const vowel = vowelsOf(base).at(-1)!;
  let front = stem.front || FRONT.includes(vowel);
  let round = ROUND.includes(vowel);
  const endsInVowel = isVowel(base.at(-1)!);

  if (rest[0] === "P") {
    if (!endsInVowel) rest = "I" + rest.slice(1);
    else {
      rest = rest.slice(1);
      if ("ae".includes(base.at(-1)!)) {
        // başla → başlıyor, söyle → söylüyor, de → diyor
        base = base.slice(0, -1);
        round = ROUND.includes(vowelsOf(base).at(-1)!);
        rest = "I" + rest;
      }
    }
  } else if (rest[0] === "R") {
    rest = (endsInVowel ? "" : stem.narrowAorist ? "I" : "A") + "r" + rest.slice(1);
  } else if (rest[0] === "(") {
    const [letter, tail] = [rest[1], rest.slice(3)];
    rest = (letter === "I") === endsInVowel ? tail : letter + tail;
  }
  const startsWithVowel = rest !== "" && ("AI".includes(rest[0]) || isVowel(rest[0]));
  if (startsWithVowel && !endsInVowel) {
    if (stem.unsure) return null;
    base = stem.softBase;
  }
  // demek and yemek: diyecek, yiyen, yiyince — but deyip, deyince.
  if (stem.verb && (base === "de" || base === "ye") && rest[0] === "y" && (rest[1] === "A" || base === "ye")) base = base[0] + "i";

  let out = "";
  let last = base.at(-1)!;
  for (const ch of rest) {
    let c = ch;
    if (ch === "A") c = front ? "e" : "a";
    else if (ch === "I") c = front ? (round ? "ü" : "i") : round ? "u" : "ı";
    else if (ch === "D") c = VOICELESS.includes(last) ? "t" : "d";
    else if (ch === "C") c = VOICELESS.includes(last) ? "ç" : "c";
    if (isVowel(c)) { front = FRONT.includes(c); round = ROUND.includes(c); }
    out += c;
    last = c;
  }
  return { base, ending: out };
}

/**
 * Endings, and how readily each is offered for a form never seen in print, 3 … 1.
 * Those with 0 are right too, but only welcome where people do say them: there is
 * "renkli" but hardly "savcılıklı". The lexicon has a digit for each, in this order.
 */
const spread = (weight: number, list: string): [string, number][] => list.split(" ").map((e) => [e, weight]);

const NOUN = [
  ...spread(3, "lAr (I)m (s)I (y)I (y)A DA DAn (n)In (I)n"),
  ...spread(2, "lArI (y)lA (I)mIz lArA lArIn lArDA lArDAn (s)InI (s)InA (s)IndA (s)IndAn (s)InIn"),
  ...spread(1, "(I)nIz lArlA lArIm lArImIz lArInI lArInA lArIndA lArIndAn lArInIn (I)mI (I)mA (I)mdA (I)mdAn (I)mIn (I)mIzI (I)mIzA (I)mIzdA (I)mIzdAn (I)mIzIn (s)IylA"),
  ...spread(0, "lI sIz DAki lArInIz lArIylA lArImI lArImA lArImIzI lArImIzA (I)mlA (I)mIzlA lArDAki (s)IndAki lArIndAki"),
];
const POSSESSED = [...spread(3, "nI nA ndA ndAn nIn"), ...spread(1, "ylA"), ...spread(0, "ndAki")];
/** An adjective used as a noun: "güzeller", "güzeli". */
const ADJECTIVE_AS_NOUN = [...spread(3, "lAr (s)I (y)I"), ...spread(2, "(y)A (n)In lArI lArA lArIn lArDAn"), ...spread(1, "DA DAn (y)lA (s)InI (s)InA (s)InIn lArDA lArlA lArInI lArInA lArInIn")];
const PREDICATE = [...spread(3, "DIr"), ...spread(2, "(y)DI"), ...spread(1, "(y)mIş (y)sA")];
const PREDICATE_PERSON = [...spread(3, "(y)Im sIn"), ...spread(2, "(y)Iz"), ...spread(1, "sInIz (y)DIm (y)DIk")];
const VERB = [
  ...spread(3, "DI Pyor R (y)An mIş (y)AcAk (y)Ip"),
  ...spread(2, "sIn DIlAr Pyorlar Pyordu RlAr (y)AcAklAr (y)ArAk (y)IncA Rken mAdAn sA mAlI mAsI mAyA mIştI mIşlAr DIğI RsA"),
  ...spread(1, "Pyorsa RdI (y)AcAktI (y)AcAğI sAlAr (y)AnlAr DIklArI mAyI mAsInI mAktA sInlAr"),
  ...spread(0, "(y)AlI Pyormuş mAlIdIr sAydI DIğIndA DIğInI mAlArI RmIş DIysA mIşsA mAktAn mAsInA (y)AcAksA (y)AnA (y)AnI (y)AnlArI (y)AnlArA (y)AnlArIn (y)AcAğInI DIktAn DIkçA DIğInA mIştIr mAlIydI"),
];
/** "I", "you" and "we": not for what only things do ("belirtilmek", "yağmak"). */
const VERB_PERSON = [
  ...spread(3, "DIm DIk Pyorum RIm"),
  ...spread(2, "DIn Pyorsun Pyoruz RsIn RIz (y)AcAğIm (y)AcAğIz (y)AlIm (y)AyIm"),
  ...spread(1, "DInIz mIşIm mIşsIn mIşIz mIştIm mIştIk Pyorsunuz Pyordum Pyorduk RsInIz RdIm (y)AcAksIn sAm sAn sAk sAnIz mAlIyIm mAlIyIz mAlIsIn DIğIm DIğIn DIğImIz"),
  ...spread(0, "mIşsInIz (y)AcAksInIz RsAm RsAn RsAnIz RdIk mAmIz mAm mAn"),
];
/** Not for "-ebilmek": it has a negative of its own ("gelemez"), and no imperative. */
const NEGATIVE = [
  ...spread(3, "mA mAdI mAz"),
  ...spread(2, "mIyor mAyAn mAsIn (y)AmAz (y)AmAdI (y)AmIyor"),
  ...spread(1, "mAdIlAr mAmIş mIyorlar mIyordu mAyAcAk mAzlAr mAyIncA mAdIğI mAsA (y)AmAyAn (y)AmAdIlAr (y)AmAmIş (y)AmAyAcAk (y)AmAdAn"),
  ...spread(0, "mAmIştI mAyAcAklAr mAzdI mAzsA mAyIp mAmAk (y)AmAzlAr (y)AmIyorlAr (y)AmAyIncA (y)AmAyIp (y)AmAmAk mAdIğInI mAmIştIr mAmAlI"),
];
const NEGATIVE_PERSON = [
  ...spread(3, " "),
  ...spread(2, "(y)In mAdIm mAdIk mIyorum (y)AmAm (y)AmAdIm (y)AmIyorum"),
  ...spread(1, "mAdIn mIyorsun mIyoruz mAyAcAğIm mAyAcAğIz mAzsIn mAyIz mAyIn mAyAlIm (y)AmAdIk (y)AmAzsIn (y)AmAyIz (y)AmIyoruz (y)AmIyorsun"),
  ...spread(0, "mAdInIz mAyAyIm mAdIğIm mAyAcAksIn mAzdIm mAzsInIz (y)AmAdIn (y)AmAyAcAğIm (y)AmAyAcAğIz (y)AmAzdIm (y)InIz"),
];

/** Only where the word list has the result: it can't be told from the spelling who has a "-lık" or a "-cı". */
const DERIVED: [string, (s: Stem) => boolean][] = [
  ["lIk", (s) => !s.verb && !s.possessed],
  ["CI", (s) => s.noun && !s.possessed],
  ["lI", (s) => s.noun && !s.possessed],
  ["sIz", (s) => s.noun && !s.possessed],
  ["CA", (s) => s.adjective],
  ["(y)Iş", (s) => s.verb],
  ["(y)IcI", (s) => s.verb],
];
/** Look derived, but aren't, or have long meant something else. */
const NOT_DERIVED = new Set(`elli belli keklik çığlık çıtlık temlik gemlik inci sancı zenci salcı akça ayrıca başlıca boyluca bozca çatalca çekmece
  doğmaca oğlancı düzmece gerekçe gökçe kaplıca karaca karlıca karmaca kesmece kırca kızılca ortaca önce sarıca taşça tümce yarımca`.split(/\s+/));

const ABLE = /[ae]bil$/; // "gelebil"
const QUALITY = /(l[ıiuü]|s[ıiuü]z)l[ıiuü]k$/; // "işsizlik": no "işsizliksiz", just as no "güzelli"
/** Which endings a word takes, in a fixed order. */
export function endingsOf(stem: Stem): [string, number][] {
  if (stem.verb) {
    const able = ABLE.test(stem.base);
    return [...VERB, ...(stem.impersonal ? [] : VERB_PERSON), ...(able ? [] : NEGATIVE), ...(able || stem.impersonal ? [] : NEGATIVE_PERSON)];
  }
  if (!stem.noun && !stem.adjective) return [];
  if (stem.possessed) return POSSESSED;
  const quality = stem.adjective || QUALITY.test(stem.word);
  return [...(stem.noun ? NOUN : ADJECTIVE_AS_NOUN), ...(stem.adjective ? PREDICATE : []), ...(stem.adjective && !stem.impersonal ? PREDICATE_PERSON : [])]
    .filter(([e]) => !(stem.noPlural && e.startsWith("lAr")) && !(quality && (e === "lI" || e === "sIz")));
}

export interface Inflected {
  word: string;
  /** The word it is a form of. */
  of: string;
  /** How `word` splits: "reng" + "i". */
  base: string;
  ending: string;
  /** How readily it is offered though never seen in print, 3 … 0. */
  weight: number;
  /** How often this very form is seen in print, 0 (never) … 9. */
  seen: number;
}

export function formsOf(stem: Stem): Inflected[] {
  const forms = new Map<string, Inflected>();
  endingsOf(stem).forEach(([template, weight], i) => {
    const attached = attach(stem, template);
    const word = attached && attached.base + attached.ending;
    if (word && !forms.has(word)) forms.set(word, { word, of: stem.word, ...attached, weight: stem.onlySeen ? 0 : weight, seen: Number(stem.seen[i] ?? 0) });
  });
  return [...forms.values()];
}

/** Pronouns and the like: few, frequent and irregular, so written out. */
export const IRREGULAR = new Map(`
ben: beni bana benim benimle bende benden bence
sen: seni sana senin seninle sende senden sence sensin
o: onu ona onun onunla onda ondan onlar onları onlara onların onlarla onlarda onlardan
biz: bizi bize bizim bizimle bizde bizden bizce bizler bizlere bizleri bizlerin
siz: sizi size sizin sizinle sizde sizden sizce sizler sizlere sizleri sizlerin sizlerle
bu: bunu buna bunun bununla bunda bundan bunlar bunları bunlara bunların bunlarla bunlarda bunlardan
şu: şunu şuna şunun şununla şunda şundan şunlar şunları şunlara şunların
kim: kimi kime kimin kiminle kimde kimden kimler kimlere kimlerin kimlerle kimlerden kimse kimsin
ne: neyi neye neyin neyle nesi neyim neler neden
kendi: kendim kendin kendisi kendini kendine kendinde kendinden kendinin kendimi kendime kendimiz kendimizi kendimize kendiniz kendisini kendisine kendisinden kendisinin kendisiyle kendileri kendilerini kendilerine kendilerinin
birisi: birisini birisine birisinin birisinden birisiyle
birileri: birilerini birilerine birilerinin birilerinden birileriyle
hiçbiri: hiçbirini hiçbirine hiçbirinin hiçbirinden hiçbiriyle hiçbirinde
bazı: bazısı bazısını bazısına bazısının bazıları bazılarını bazılarına bazılarının bazılarında bazılarından
birbiri: birbirini birbirine birbirinden birbirinin birbiriyle birbirimizi birbirimize birbirleri birbirlerini birbirlerine
hepsi: hepsini hepsine hepsinin hepsinden hepsiyle hepsinde
biri: birini birine birinin birinden biriyle birinde birisi
çoğu: çoğunu çoğuna çoğunun çoğunda çoğundan çoğunluk
diğer: diğeri diğerini diğerine diğerinin diğerinden diğerinde diğerleri diğerlerini diğerlerine diğerlerinin diğerlerinden
herkes: herkesi herkese herkesin herkesle herkesten
su: suyu suya suyun suyla suda sudan suyum suyumuz suyumu suyuma suyumda suyunu suyuna suyunda suyundan suyunun sular suları sulara suların sularda sulardan sularla sulu susuz
var: vardı vardır varsa varmış varım varız varsın
yok: yoktu yoktur yoksa yokmuş yokum yoksun
değil: değildi değilse değilmiş değilim değiliz değilsin değilsiniz değiller
`.trim().split("\n").map((line): [string, string[]] => { const [word, forms] = line.split(": "); return [word, forms.split(" ")]; }));

/** A word and its forms, by what comes before the ending: { renk: [li, ler …], reng: [i, in …] }. */
interface Entry {
  stem: Stem;
  parts: { text: string; endings: Ending[] }[];
}
/** `at`: which digit of the stem's `seen` is its. */
type Ending = { text: string; weight: number; at: number };

export interface Lexicon {
  /**
   * Every form that can be written with the letters in `pool`, of words at least `minKnown` well known.
   * `minSeen` 0 also gives those never seen in print, as far as they are likely; `skip` leaves out the forms of a word;
   * `including`: only those that have this in them.
   */
  fitting(pool: Map<string, number>, mapping: Map<string, string>, options: { minKnown: number; minSeen: number; skip?: (word: string) => boolean; including?: string }): Suggested[];
  /** Is it a form of a word in here ("kitabım")? */
  has(word: string): boolean;
  /** How well known a word is, 0 … 9; undefined when it takes no endings. */
  known(word: string): number | undefined;
  /** Other forms of the word `word` is a form of, that word itself, and what the list derives from it ("kitaplık"); its likeliest reading first. */
  siblings(word: string): Suggested[];
}
export type Suggested = Inflected & { known: number };

/** The list writes "kâğıt", most people "kağıt". */
const withoutHats = (w: string) => w.replaceAll("â", "a").replaceAll("î", "i").replaceAll("û", "u");

/**
 * `text` is the lexicon file; `inList` tells whether the word list has a word.
 * Words that differ in letters but not in sound take the same endings, so these
 * are worked out once for each kind ("masa", "tarla") and shared.
 */
export function buildLexicon(text: string, inList: (word: string) => boolean): Lexicon {
  const kinds = new Map<string, ["base" | "soft" | "cut", Ending[]][]>();
  const entries: Entry[] = [];
  const byWord = new Map<string, Entry[]>();
  const byStart = new Map<string, Entry[]>(); // what stands before the ending, or the word itself, without hats → words

  for (const line of text.split("\n")) {
    if (!line) continue;
    const stem = parseStem(line);
    const fixed = !stem.noun && !stem.adjective && !stem.verb;
    if (!fixed && !inList(stem.word)) continue;
    const { base, softBase } = stem;
    const cut = base.slice(0, -1); // başl|ıyor, d|iyecek
    const kind = [line.split("\t")[1], vowelsOf(base).slice(-2).join(""), VOICELESS.includes(base.at(-1)!), isVowel(base.at(-1)), base === softBase || base.at(-1),
      base.length === 2 ? base : "", ABLE.test(base), QUALITY.test(base)].join();
    if (!kinds.has(kind)) {
      const found: Record<"base" | "soft" | "cut", Ending[]> = { base: [], soft: [], cut: [] };
      const words = new Set<string>();
      endingsOf(stem).forEach(([template, usual], at) => {
        const attached = attach(stem, template);
        const word = attached && attached.base + attached.ending;
        if (!word || words.has(word)) return;
        words.add(word);
        const part = attached.base === base ? "base" : attached.base === softBase ? "soft" : "cut";
        found[part].push({ text: part === "cut" ? word.slice(cut.length) : attached.ending, weight: stem.onlySeen ? 0 : usual, at });
      });
      kinds.set(kind, (["base", "soft", "cut"] as const).filter((k) => found[k].length > 0).map((k) => [k, found[k]]));
    }
    const texts = { base, soft: softBase, cut };
    entries.push({ stem, parts: kinds.get(kind)!.map(([k, endings]) => ({ text: texts[k], endings })) });
  }
  for (const [word, forms] of IRREGULAR) {
    if (!inList(word)) continue;
    const stem = { ...parseStem(`${word}\tn\t7`), seen: "7".repeat(forms.length) };
    const ending = (text: string, form: string): Ending => ({ text, weight: 2, at: forms.indexOf(form) });
    entries.push({ stem, parts: [
      { text: word, endings: forms.filter((f) => f.startsWith(word)).map((f) => ending(f.slice(word.length), f)) },
      ...forms.filter((f) => !f.startsWith(word)).map((f) => ({ text: f, endings: [ending("", f)] })),
    ] });
  }
  const index = (map: Map<string, Entry[]>, key: string, entry: Entry) => { if (!map.get(key)?.includes(entry)) map.set(key, [...(map.get(key) ?? []), entry]); };
  for (const entry of entries) {
    index(byWord, entry.stem.word, entry);
    for (const { text } of [{ text: entry.stem.word }, ...entry.parts]) index(byStart, withoutHats(text), entry);
  }

  const seenOf = ({ stem }: Entry, { at }: Ending) => Number(stem.seen[at] ?? 0);
  /** The words `word` is a form of: those it is itself first, then the best known; "kuralı" is rather "kural" than "kurmak", though. */
  const readings = (word: string, spelled: (w: string) => string): Entry[] => {
    const found = new Map<Entry, number>(); // → how usual the ending is
    for (let i = word.length; i > 0; i--) {
      const [start, rest] = [word.slice(0, i), word.slice(i)];
      for (const entry of byStart.get(withoutHats(start)) ?? []) {
        const endings = entry.parts.filter((p) => spelled(p.text) === start).flatMap((p) => p.endings.filter((e) => e.text === rest));
        if (endings.length > 0 || (rest === "" && spelled(entry.stem.word) === word)) found.set(entry, Math.max(found.get(entry) ?? 0, ...endings.map((e) => e.weight)));
      }
    }
    const own = (e: Entry) => Number(spelled(e.stem.word) === word);
    return [...found].sort(([a, usualA], [b, usualB]) => own(b) - own(a) || b.stem.known + usualB - a.stem.known - usualA).map(([entry]) => entry);
  };
  const asIs = (w: string) => w;
  /** "kağıt" isn't in the list, but is spelled like "kâğıt" by those who write no hats. */
  const spellingOf = (word: string) => (readings(word, asIs).length > 0 ? asIs : withoutHats);
  const entriesOf = (word: string, spelling = spellingOf(word)) => readings(spelling(word), spelling);

  /** Reads as another word: "adam" and "adamı" aren't what "ada" calls to mind, nor "ekim" what "ek" does. */
  const misread = ({ word, of, ending }: Inflected): boolean =>
    /m[ae]k$/.test(of) ? ending === "" && word !== of && inList(word)
    : !IRREGULAR.has(of) && !/^l[ae]r$/.test(ending) && ((inList(word) && word !== of && !/^(l[ıiuü]k?|s[ıiuü]z|[cç][ıiuüae])$/.test(ending))
      || entriesOf(word).some(({ stem }) => stem.word.length > of.length && !stem.word.startsWith(of + ending)));

  return {
    fitting(pool, mapping, { minKnown, minSeen, skip, including = "" }) {
      const letters = [...pool.keys()];
      const left = Int16Array.from([0, ...pool.values()]); // [0] stands for any letter that isn't there
      const slot = new Uint8Array(512).map((_, code) => letters.indexOf(mapping.get(String.fromCharCode(code)) ?? String.fromCharCode(code)) + 1);
      const give = (w: string, until = w.length) => { for (let i = 0; i < until; i++) left[slot[w.charCodeAt(i)]]++; };
      const take = (w: string) => {
        for (let i = 0; i < w.length; i++) if (--left[slot[w.charCodeAt(i)]] < 0) { give(w, i + 1); return false; }
        return true;
      };
      const best = new Map<string, Suggested>();
      for (const entry of entries) {
        const { word: of, known } = entry.stem;
        if (known < minKnown || skip?.(of)) continue;
        for (const { text: base, endings } of entry.parts) {
          if (!take(base)) continue;
          for (const ending of endings) {
            const seen = seenOf(entry, ending);
            if (seen < minSeen || (seen === 0 && ending.weight === 0) || !take(ending.text)) continue;
            give(ending.text);
            const word = base + ending.text;
            if (!word.includes(including)) continue;
            const other = best.get(word);
            if (!other || other.seen < seen || (other.seen === seen && other.known < known)) best.set(word, { word, of, base, ending: ending.text, weight: ending.weight, seen, known });
          }
          give(base);
        }
      }
      return [...best.values()];
    },
    has: (word) => entriesOf(word).some(({ parts }) => parts.length > 0),
    known: (word) => byWord.get(word)?.reduce((most, { stem }) => Math.max(most, stem.known), 0),
    siblings(word) {
      const forms = new Map<string, Suggested>();
      const spelling = spellingOf(word); // "kağıt" → "kağıdı", not "kâğıdı"
      const add = (f: Suggested) => {
        const form = spelling(f.word);
        if (form !== word && !forms.has(form)) forms.set(form, { ...f, word: form, base: spelling(f.base), ending: spelling(f.ending) });
      };
      const found = entriesOf(word, spelling);
      const itself = found.filter(({ stem }) => spelling(stem.word) === word).map(({ stem }) => stem);
      if (itself.some((s) => s.alone)) return [];
      const own = itself.length > 0 ? itself[0].known : undefined;
      // "verdi" is a yield of sorts, but who picks it means "vermek".
      const meant = ({ stem }: Entry) => Number(own !== undefined && own <= 2 && !itself.some((s) => s.adjective) && stem.known >= own + 6);
      found.sort((a, b) => meant(b) - meant(a));
      // "gelir" is an income, and a form of "gelmek" as well; "rejim" has nothing to do with "reji", nor "ama" with "am".
      const best = Math.max(0, ...found.map(({ stem }) => stem.known));
      const plausible = ({ stem: { word: of, base, known } }: Entry) =>
        of === word || (own !== undefined ? known >= Math.max(1, own) : known >= Math.min(3, best) && (known > 0 || base.length > 3));
      // "kalem" is a pen, hardly "my castle", and so is "kalemi"; but "renkli" belongs to "renk", "kuşlar" to "kuş", and "testi" may be a test.
      const belongs = ({ stem: { word: of, known } }: Entry) => {
        const ending = word.slice(of.length);
        return !NOT_DERIVED.has(word) && (/^(l[ıiuü]k?|s[ıiuü]z|l[ae]r|[dt][ae]n|[ıiuü]n(d?[ae]))$/.test(ending) || (isVowel(ending) && own! <= 3 && known >= own! + 3));
      };
      const covered = (entry: Entry, i: number, all: Entry[]) => !entry.stem.verb && all.slice(0, i).some(({ stem }) =>
        (stem.noun || stem.adjective) && stem.word.length > entry.stem.word.length && stem.word.startsWith(entry.stem.word)
        && !(spelling(stem.word) === word && belongs(entry)));
      for (const entry of found.filter(plausible).filter((e, i, all) => !covered(e, i, all))) {
        const { word: of, known } = entry.stem;
        add({ word: of, of, base: of, ending: "", weight: 3, seen: 5, known });
        for (const { text: base, endings } of entry.parts) for (const ending of endings) {
          const seen = seenOf(entry, ending);
          if (seen + ending.weight > 0) add({ word: base + ending.text, of, base, ending: ending.text, weight: ending.weight, seen, known });
        }
        if (IRREGULAR.has(of) || entry.parts.length === 0) continue;
        for (const [template, allowed] of DERIVED) {
          const attached = allowed(entry.stem) ? attach(entry.stem, template) : null;
          const derived = attached && attached.base + attached.ending;
          if (derived && inList(derived) && !NOT_DERIVED.has(derived)) add({ word: derived, of, ...attached, weight: 2, seen: 2, known });
        }
      }
      const reading = new Map(found.map(({ stem }, i) => [stem.word, i]).reverse() as [string, number][]);
      const score = (f: Suggested) => (f.seen > 0 ? 4 + f.seen : 2 * f.weight) + f.weight / 10 - (misread(f) ? 50 : 0) - 100 * reading.get(f.of)!;
      return [...forms.values()].map((f) => ({ f, score: score(f) })).sort((a, b) => b.score - a.score).map(({ f }) => f);
    },
  };
}

/** The most usual first, but not all forms of one word in a row. */
export function mixed<T extends Suggested>(forms: T[]): T[] {
  const nth = new Map<string, number>();
  return forms
    .sort((a, b) => b.seen - a.seen || b.known - a.known || (a.word < b.word ? -1 : 1)) // thousands: too many for localeCompare
    .map((form) => {
      const before = nth.get(form.of) ?? 0;
      nth.set(form.of, before + 1);
      return { form, score: form.seen + form.known / 4 - before };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ form }) => form);
}
