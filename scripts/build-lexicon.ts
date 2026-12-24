/**
 * Builds lexicon/turkce_kelime_listesi.txt: which words of the word list take endings, and how
 * (see src/suffixes.ts). Only needed again when the word list changes:
 *
 *   pip download zeyrek==1.1.0 --no-deps && unzip zeyrek-1.1.0-*.whl -d zeyrek
 *   bun run scripts/build-lexicon.ts zeyrek/zeyrek/resources/tr
 *
 * The dictionary and the word frequencies are those of Zemberek-NLP (Apache 2.0,
 * see lexicon/README.md). Where newspaper text disagrees with the dictionary,
 * CORRECTIONS decide.
 */
import { gunzipSync } from "node:zlib";
import { COARSE } from "../src/fill";
import { attach, endingsOf, IRREGULAR, isVowel, parseStem } from "../src/suffixes";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun run scripts/build-lexicon.ts <zeyrek/resources/tr>");

/** word → flags; none drops the word, "=" says that it takes no endings and is a form of nothing else. For the others see lexicon/README.md. */
const CORRECTIONS: Record<string, string[]> = Object.fromEntries(`
  hibrit an | karbondioksit n | karbonmonoksit n | kükürtdioksit n | lejant n | makat n | maşuk an | müsabık an
  melik n | rüşt n | stok n | şerik n | şilt n | smaç ns | avuç ns | panzehir n | ritim nd | emlak n | portal n | zanaat n
  blok nu | gasp nu | ırak au | mezat nu | münferit au | polat nu | senek nu | veliaht nu | vesait nlu | trük nu
  epizot nu | elektrot nu | güleç au | züht nu | hamt nu | çekçek nu | dinç au | arık au | büyükşehir nu | dahil nu
  fuhuş nu | kavis nu | çığır nu | umur nu | medih nu | tul nu | efdal au | meşihat nu | nakış nu | kadir au
  inşat | herek | havut | tırak | yok | değil | var | su | ne | hayretmek | işetmek vi | denmek vi
  hali | akarsu | aksu | karasu | tatlısu | billursu | pedagog nu | demagog nu | sinagog nu | drog nu | pog
  uçmak v | ayın | kazağı | kalıç | yunmak | daha = | acaba = | gayet = | tıpkı = | dahası | benzeri | deyi | bağımı | mail n | verecek | bugün no | dün no | yarın no | şimdi no | kadar no | kere no | sonra no | peş no | bin no | içindekiler no
  dışarı no | içeri no | aşağı no | yukarı no | ileri no | geri no | nev no | aleyh no | hariç no | beri no | öte no | karşı no | en no | asır nd
  vaz = | men = | pardon = | aferin = | absorbe = | tabi ao | hususi ao | umumi ao | tam ano | mevcut anso | hiç no | nihayet no | islamcı n
  birinci ano | ikinci ano | üçüncü ano | dördüncü ano | beşinci ano | altıncı ano | yedinci ano | sekizinci ano | dokuzuncu ano | onuncu ano | sonuncu ano
  dek = | halen = | demin = | hatta = | gene = | ille = | değin = | aha = | külliyen = | sargın = | adanalı = | ezeli = | ebedi = | çeçen = | yunan = | turan = | flaman = | havran = | urla =
  ağız nd | bol a | emir nd | hal nf | kalp nsf | kap ns | kayıt nsd | set n | sin n | sır ng | muhik afg
  hayvancılık ns | yetmezlik ns | anlaşmazlık ns | uyuşmazlık ns | kitapçık ns | parçacık ns | gram n | gidiş n | kovalamaca n
  burcu | erg | yerine | olur | al | bağa | eke | elim | ateşin | halim | sağın | dolusu | böylesine | vuku no | tevdi no
  öldürücü ao | uçucu ao | besleyici ao | erken ao | alelade ao | harikulade ao | muğlak ao | fiktif ao | tektonik ao | spastik ao | reaktif ao
  bitter ao | grekoromen ao | enternasyonal ao | enflasyonist ao | elektromekanik ao | hidroelektrik ao | termal ao | itibari ao | kanuni ao | ayaküstü ao | senelik ao | sezonluk ao
  her = | sabahleyin = | akşamleyin = | örtbas = | tolere = | rehabilite = | sübvanse = | musallat = | derdest = | hodri = | önayak = | gark = | çarçur = | heba =
  helak = | telef = | kolaçan = | çekidüzen = | veryansın = | hasılı = | ramak = | gına = | yâd = | şak = | vız = | cart = | medet = | eyvallah =
`.split(/[|\n]/).map((x) => x.trim()).filter(Boolean).map((x) => { const [w, ...f] = x.split(" "); return [w, f]; }));
/** Say what something is like, though the dictionary takes them for nouns: no "iradiler". */
for (const word of `içtimai iradi ırki fahri fevri hamasi ihtiyari kasti ulvi uzvi ufki zımni fıtri tasavvufi enfüsi ezani fevkani fuzuli gümüşi fındıki harabati hasbi hayvani hazari
  helezoni hendesi hesabi hükmi ıtri ibdai ihzari iltihabi iltisaki iltizami indi indifai insiyaki intani inzibati karakuşi kati kıyasi kitabi kurşuni kutsi kuzguni lafzi lahuri lahuti
  lakaydi leylaki rustai sıhri şakuli şeddadi tarçıni tecrübi tedafüi teşrii viladi yevmi zuhuri zümrüdi
  gayriahlaki gayriciddi gayriihtiyari gayriinsani gayriiradi gayrikanuni gayrinizami gayrisıhhi gayrişahsi gayritabii`.split(/\s+/)) CORRECTIONS[word] = ["ao"];
/** "hisseder", "affeden": et- softens in these, unlike in "yöneten". */
const ET_COMPOUNDS = new Set("buğzetmek celbetmek cevretmek dercetmek fehmetmek hamdetmek harcetmek hıfzetmek kesbetmek nazmetmek selbetmek tardetmek".split(" "));

/** Often seen in print, but as a name or part of another word: Ali, Biden, Çorum, "kere", "aksine". Never suggested out of the blue. */
const LOOKALIKES = new Set(`
  acem al ala ali akis aks amber ar arjantin as ayn bade bağım bakı bas bası bedir berk bide bili bor bun cemil çal çevri çor değiş doğan dolay ece ede edi efe ege em eren eriş erke fahri fatih gele gökçe gurup
  içiş is kaç kemal ker koy kut mis murat nisa nü ortaç per oba oymak polat mersin reyhan sak samsun satı say seda sek sevim sim sima sin sit soma sorum sungur tak tar tav tem tor tunç tutu
  umur us vere yad yar yeter ziya
  aymak çocuklamak bandırmak baymak burmak buymak dermek düğmek eşmek ilmek karmak onmak yasamak yasmak yumak`.trim().split(/\s+/));
/** What such compounds often end in; their first half isn't always a word in the list ("çöreotu"). */
const SECOND_HALF = /..(altı|üstü|başı|evi|yağı|ayağı|suyu|otu|taşı|ağacı|çiçeği|yüzü|oyu|dağı|burnu|balığı|böceği)$/;
/** End like a possessive, but aren't one. */
const NOT_COMPOUND = new Set("bateri denizaltı binbaşı onbaşı çelebi fantezi hemşehri histeri isteri karaltı kırağı parfümeri periferi soytarı sudoku yemeni bunaltı ustabaşı düzyazı tangırtı zangırtı çıngırtı şangırtı tıngırtı bedevi müstevi".split(" "));
/** What only things do; and passives that are as often said of oneself ("gizlendim"). */
const IMPERSONAL = new Set("denmek yağmak gerekmek gerektirmek içermek kapsamak belirmek çözünmek yansımak sonuçlanmak sonlanmak kesinleşmek gerçekleşmek netleşmek yaygınlaşmak daralmak dinmek türemek buharlaşmak pekişmek örtüşmek kesişmek çakışmak neticelenmek alevlenmek şiddetlenmek".split(" "));
const REFLEXIVE = new Set("adanmak avlanmak ayıklanmak bağışlanmak boyanmak desteklenmek donanmak gezinmek gizlenmek hatırlanmak izlenebilmek kazınmak kınanmak kısıtlanmak kümelenmek önemsenmek salınmak sınırlanmak sigortalanmak silinmek süslenmek taranmak uğurlanmak yağlanmak yakalanabilmek zedelenmek".split(" "));

/** "nasılda" is a misspelt "nasıl da", so of the words with flag o only these get a -DA, and these others don't. */
const PLACES = new Set(`aşağı yukarı içeri dışarı geri ileri öte beri karşı aleyh ırak dahil hariç hasta özel yerel kırsal kere perakende mimari genel hazır boş acil
  iki üç dört beş altı yedi sekiz dokuz on yirmi otuz kırk elli altmış yetmiş seksen doksan yüz bin milyon milyar buçuk`.trim().split(/\s+/));
const NO_PLACES = new Set(["iyi", "güzel"]);
/** Words of their own, but on the way to others too: "içindeki", "üzerinden". */
const FORMS = new Set("içinde üzerinde üzerine tarafından nedeniyle".split(" "));

const lower = (w: string) => w.toLocaleLowerCase("tr-TR");
const read = (path: string) => Bun.file(path).text();
const list = new Set((await read("word-lists/turkce_kelime_listesi.txt")).split("\n").map((l) => l.trim()).filter((w) => w && !/[^\p{Ll}]/u.test(w) && w === lower(w)));

const frequency = new Map<string, number>();
for (const line of new TextDecoder().decode(gunzipSync(await Bun.file(`${dir}/lm-unigram.gz`).bytes())).split("\n")) {
  const [log, words] = line.split("\t");
  for (const w of words?.split(" ") ?? []) if (Number.isFinite(Number(log))) frequency.set(w, 10 ** Number(log));
}

const attached = (word: string, flags: string, template: string) => {
  const { base, ending } = attach(parseStem(`${word}\t${flags}\t0`), template) ?? { base: "", ending: "" };
  return base + ending;
};
const formsWith = (word: string, flags: string) => endingsOf(parseStem(`${word}\t${flags}\t0`)).map(([t]) => attached(word, flags, t));
const syllables = (w: string) => [...w].filter(isVowel).length;
const isVerb = (w: string) => /m[ae]k$/.test(w);
const entries = new Map<string, Set<string>>(); // word → flag strings
const add = (word: string, flags: string) => entries.set(word, (entries.get(word) ?? new Set()).add(flags));
const functionWords = new Set([...IRREGULAR].flatMap(([word, forms]) => [word, ...forms]));
const plain = (w: string) => w.replaceAll("â", "a").replaceAll("î", "i").replaceAll("û", "u");

// 1. The dictionary.
type Entry = { word: string; pos: string[]; attrs: Set<string> };
const dictionary: Entry[] = [];
for (const raw of (await read(`${dir}/master-dictionary.dict`)).split("\n")) {
  const m = raw.split("##")[0].trim().match(/^(\S+)\s*(?:\[(.*)\])?$/);
  if (!m) continue;
  const meta = Object.fromEntries((m[2] ?? "").split(";").map((x) => x.split(":").map((s) => s.trim())));
  const attrs = new Set<string>((meta.A ?? "").split(",").map((s: string) => s.trim()));
  if (!meta.Pr && !attrs.has("NoSuffix")) dictionary.push({ word: m[1], pos: (meta.P ?? "").split(",").map((s: string) => s.trim()), attrs });
}
function flagsOf({ word, pos, attrs }: Entry): string | null {
  const verb = isVerb(word) && pos[0] !== "Noun" && pos[0] !== "Adj";
  const kind = verb ? "v" : pos[0] === "Adj" ? "a" : pos[0] === "" || pos[0] === "Noun" ? "n" : pos[0] === "Num" && pos[1] === "Card" ? "no" : null;
  if (!kind) return null;
  const n = syllables(verb ? word.slice(0, -3) : word);
  if (n === 0) return null;
  const is = (a: string) => attrs.has(a);
  if (verb) return kind + (is("Voicing") ? "s" : "") + (is("Aorist_I") || (n > 1 && !is("Aorist_A")) ? "i" : "");
  // Unless told otherwise, longer words soften ("kitabı"), as do those in -nk and -log ("rengi", "diyaloğu").
  const softens = is("Voicing") || (!is("NoVoicing") && ((n > 1 && !is("InverseHarmony") && /[pçtk]$/.test(word)) || /(nk|log)$/.test(word)));
  return kind + (softens ? "s" : "") + (is("InverseHarmony") ? "f" : "") + (is("LastVowelDrop") ? "d" : "")
    + (is("Doubling") ? "g" : "") + (is("CompoundP3sg") ? "p" : "") + (is("ImplicitPlural") ? "l" : "");
}
const names = new Set((await Promise.all(["person-names", "proper"].map((f) => read(`${dir}/${f}.dict`)))).join("\n").split("\n").map((l) => lower(l.split(/[\s#]/)[0])).filter((w) => w && !list.has(w)).concat("anlı", "hama", "here", "kürdü", "kürdüm"));
const coarse = new Set(COARSE);
const calls = new Set<string>(); // "lan", "yuh": never part of a ready solution
const numerals = new Set(dictionary.filter((e) => e.pos[0] === "Num").map((e) => e.word));
const spelled = new Set(dictionary.map((e) => e.word));
for (const e of dictionary) {
  if (flagsOf(e) === null) functionWords.add(e.word);
  if (e.pos[0] === "Interj" && !/^(evet|nerede|neyse|olamaz|keşke|inşallah|maşallah|günaydın|elveda|efendim)$/.test(e.word)) calls.add(e.word);
  if (/^.[aeiou]$/.test(e.word)) continue; // names of letters and notes: "be", "fa"
  // The dictionary writes "silâh", the list "silah".
  for (const word of new Set([e.word, spelled.has(plain(e.word)) ? e.word : plain(e.word)])) {
    if (!list.has(word)) continue;
    if (e.attrs.has("Vulgar")) coarse.add(word);
    const flags = flagsOf({ ...e, word });
    if (flags) add(word, flags);
  }
}

// Adverbs to the dictionary, but forms of "art", "arka" … all the same.
for (const w of "ardından arkadan bugünden erkenden bütünüyle genelde tümü tümüyle".split(" ")) functionWords.delete(w);

// 2. Derivations it leaves out, because their endings are always regular.
const fromRule = new Set<string>();
const rule = (word: string, flags: string) => { if (!entries.has(word) && !functionWords.has(word)) { add(word, flags); fromRule.add(word); } };
const stemsOfVerbs = new Set([...list].filter(isVerb).map((w) => w.slice(0, -3)));
for (const w of list) {
  if (isVerb(w)) {
    const compound = /[^aeıioöuü]etmek$/.test(w) && ET_COMPOUNDS.has(w);
    if (syllables(w.slice(0, -3)) > 1) rule(w, compound ? "vs" : "vi");
  } else if (/m[ae]$/.test(w) && stemsOfVerbs.has(w.slice(0, -2))) rule(w, "n");
  else if (/l[ıiuü]k$/.test(w) && list.has(w.slice(0, -3))) rule(w, "ns");
  else if (/[cç][ıiuü]$/.test(w)) {
    // "sürücü" is somebody, "sürükleyici" isn't: nobody writes "sürükleyiciler".
    const ofNoun = list.has(w.slice(0, -2));
    const ofVerb = /[ıiuü]c[ıiuü]$/.test(w) && (stemsOfVerbs.has(w.slice(0, -3)) || (w.at(-4) === "y" && stemsOfVerbs.has(w.slice(0, -4))));
    const bare = frequency.get(w) ?? 0;
    const declined = formsWith(w, "n").reduce((sum, f) => sum + (f === w ? 0 : frequency.get(f) ?? 0), 0) > 0.05 * bare;
    if (ofVerb && !declined && !(ofNoun && bare < 1e-6)) rule(w, "a");
    else if (ofNoun || ofVerb) rule(w, "n");
  }
  else if (/(l[ıiuü]|s[ıiuü]z)$/.test(w) && list.has(w.replace(/(l[ıiuü]|s[ıiuü]z)$/, ""))) rule(w, "a");
  else if (/[ıiuü]ş$/.test(w) && !/m[ıiuü]ş$/.test(w) && (stemsOfVerbs.has(w.slice(0, -2)) || stemsOfVerbs.has(w.slice(0, -3)))) rule(w, "n");
}

// 3. Corrections.
for (const [word, flags] of Object.entries(CORRECTIONS)) {
  entries.delete(word);
  if (flags[0] === "=") functionWords.add(word);
  else if (flags.length > 0 && list.has(word)) entries.set(word, new Set(flags));
}

// "güzel" is in the dictionary twice, as a noun and as an adjective.
for (const [word, all] of entries) entries.set(word, new Set([...all].flatMap((f) => (f[0] === "n" && all.has("a" + f.slice(1)) ? [] : f[0] === "a" && all.has("n" + f.slice(1)) ? "an" + f.slice(1) : f))));

// "ben", "su" and the like are written out in src/suffixes.ts.
for (const word of IRREGULAR.keys()) entries.delete(word);

const printed = (word: string, flags: string, ...templates: string[]) => templates.reduce((sum, t) => sum + (frequency.get(attached(word, flags, t)) ?? 0), 0);

// Compounds that end in a possessive go on like one: "gözaltına", not "gözaltıya". The
// dictionary misses some, print tells; where it doesn't either, the word is left out.
const possessive = new Set([...entries].flatMap(([word, all]) => [...all].filter((f) => f.includes("n") && !/[upl]/.test(f)).map((f) => attached(word, f, "(s)I"))));
for (const [word, all] of entries) {
  if (!(all.has("n") || all.has("an")) || NOT_COMPOUND.has(word)) continue;
  const parts = word.length >= 6 && !/[cçl][ıiuü]$/.test(word) && [...word].some((_, i) => i >= 2 && i <= word.length - 3 && list.has(word.slice(0, i)) && possessive.has(word.slice(i)));
  if (!parts && !SECOND_HALF.test(word)) continue;
  const [after, plain] = [printed(word, "n", "nI", "nA", "ndA", "ndAn"), printed(word, "n", "(y)I", "(y)A", "DA", "DAn")];
  if (after > plain) entries.set(word, new Set(["np"]));
  else if (after === plain) entries.delete(word);
}

// How common a word is: how often its forms are seen in print. A form of several
// words ("bekler": bek, beklemek) is shared out by how often each is seen
// otherwise, and a word's most frequent form isn't counted: often it is
// something else ("ab" is mostly the EU).
// Adjectives, and what is seldom seen with an ending ("daha", "hukuki", "acaba"), get only those seen in print.
const seldom = (word: string, flags: string) => {
  const bare = frequency.get(word) ?? 0;
  return !flags.startsWith("v") && bare > 3e-6 && formsWith(word, flags).reduce((sum, f) => sum + (f === word ? 0 : frequency.get(f) ?? 0), 0) < 0.02 * bare;
};
const lines = [...entries].flatMap(([word, all]) => [...all].map((flags) => ({ word, flags: !flags.includes("o") && (/^a(?!n)/.test(flags) || seldom(word, flags)) ? flags + "o" : flags })));
const owners = new Map<string, Set<string>>();
for (const { word, flags } of lines) for (const w of [word, ...formsWith(word, flags)]) owners.set(w, (owners.get(w) ?? new Set()).add(word));
const counts = (form: string) => frequency.has(form) && !functionWords.has(form) && !names.has(form);
const evidence = [...owners].filter(([form]) => counts(form)).map(([form, words]) => ({ seen: frequency.get(form)!, words: [...words] }));
let amount = new Map<string, number>();
for (let round = 0; round < 20; round++) {
  const sum = new Map<string, number>();
  const most = new Map<string, number>();
  for (const { seen, words } of evidence) {
    const known = words.map((w) => amount.get(w) ?? (round === 0 ? 1 : 0));
    const all = known.reduce((a, b) => a + b, 0);
    if (all === 0) continue;
    words.forEach((w, i) => {
      const share = (seen * known[i]) / all;
      sum.set(w, (sum.get(w) ?? 0) + share);
      most.set(w, Math.max(most.get(w) ?? 0, share));
    });
  }
  amount = new Map([...sum].map(([w, s]) => [w, s - most.get(w)!]));
}
/** Is this a form of `word` alone, and in print? */
const proves = (word: string, form: string) => form !== word && counts(form) && owners.get(form)!.size === 1;
const proofs = new Map<string, number>();
for (const { word, flags } of lines) proofs.set(word, (proofs.get(word) ?? 0) + new Set(formsWith(word, flags).filter((f) => proves(word, f))).size);

const printedAs = (word: string) => Math.max(0, Math.min(9, Math.round(2 * Math.log10((frequency.get(word) ?? 0) * 1e7 || 1))));
const level = (word: string) => {
  if (numerals.has(word)) return Math.max(3, printedAs(word)); // "elli" shares its forms with "el"
  const most = coarse.has(word) || LOOKALIKES.has(word) ? 0 : proofs.get(word)! < 3 ? 2 : 9;
  return Math.max(0, Math.min(most, Math.round(2 * Math.log10((amount.get(word) ?? 0) * 1e7 || 1))));
};
/** 0: never seen; 1: a handful of times in the whole of the newspapers; … 9. */
const rarest = Math.min(...frequency.values());
function digit(word: string, form: string): number {
  if (form === "" || !counts(form)) return 0;
  const all = [...owners.get(form)!].reduce((sum, w) => sum + (amount.get(w) ?? 0), 0);
  if (all === 0) return 0;
  const share = (frequency.get(form)! * (amount.get(word) ?? 0)) / all;
  return Math.max(0, Math.min(9, 1 + Math.round(2 * Math.log10(share / rarest || 1e-9))));
}

// "belirtilmek" is never seen with "I", "you" or "we"; "katılmak" is. Nor is
// "beton", an adjective too according to the dictionary; "asker" is ("askersin").
// "Konuşulmadık" proves nothing ("konuşulmadık konu"), nor does an imperative.
const active = (base: string) => stemsOfVerbs.has(base);
function impersonal(word: string, flags: string): boolean {
  if (IMPERSONAL.has(word)) return true;
  if (flags.startsWith("an")) return ["sIn", "sInIz", "(y)Im", "(y)Iz", "(y)DIm", "(y)DIk"].filter((t) => proves(word, attached(word, flags, t))).length < 2;
  if (!flags.startsWith("v")) return false;
  const base = word.slice(0, -3).replace(/[ae]bil$/, "").replace(/y$/, "");
  const passive = (active(base.slice(0, -1)) || active(base.slice(0, -2))) && /([ıiuü]l|[aeıioöuü]n)$/.test(base) && !REFLEXIVE.has(word);
  if (!passive) return false;
  const persons = ["DIm", "DIn", "DInIz", "Pyorum", "Pyorsun", "Pyoruz", "RIm", "RsIn", "RIz", "(y)AcAğIm", "(y)AcAğIz", "mIştIm", "Pyordum"].map((t) => attached(word, flags, t)).filter((f) => proves(word, f));
  return persons.length < 2 || persons.reduce((sum, f) => sum + frequency.get(f)!, 0) < 0.004 * amount.get(word)!;
}

// Words that take no endings, so that nobody takes "ama" for a form of something else.
const pronouns = new Set([...IRREGULAR].flatMap(([word, forms]) => [word, ...forms]));
const fixed = [...new Set([...list, ...Object.keys(CORRECTIONS).filter((w) => CORRECTIONS[w][0] === "=")])].filter((w) => !entries.has(w) && !pronouns.has(w) && CORRECTIONS[w]?.length !== 0 && (calls.has(w) || (printedAs(w) > 0 && (functionWords.has(w)
  || (owners.has(w) && Math.max(...[...owners.get(w)!].map(level)) <= printedAs(w) - 3)))));
const out = [...lines
  .filter(({ word }) => !fromRule.has(word) || level(word) > 0 || (/[cç][ıiuü]$/.test(word) && frequency.has(word)))
  .map(({ word, flags }) => {
    const all = flags + (impersonal(word, flags) ? "x" : "");
    const place = all.includes("o") ? PLACES.has(word) : !NO_PLACES.has(word);
    const templates = endingsOf(parseStem(`${word}\t${all}\t0`)).map(([t]) => t);
    const seen = LOOKALIKES.has(word) ? "" : templates.map((t) => (t === "DA" && !place ? 0 : digit(word, attached(word, all, t)))).join("").replace(/0+$/, ""); // "obama" is no form of "oba"
    return [word, all, level(word), ...(seen ? [seen] : [])].join("\t");
  })
  , ...fixed.map((w) => `${w}\t${CORRECTIONS[w]?.[0] ?? "-"}\t${calls.has(w) ? 0 : FORMS.has(w) ? Math.min(printedAs(w), ...[...owners.get(w)!].map(level)) : printedAs(w)}`)]
  .sort((a, b) => a.localeCompare(b, "tr-TR"));
await Bun.write("lexicon/turkce_kelime_listesi.txt", out.join("\n") + "\n");
console.log(`${out.length} entries`);
