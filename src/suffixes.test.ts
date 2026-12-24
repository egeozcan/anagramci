import { describe, expect, test } from "bun:test";
import { buildLexicon, endingsOf, formsOf, IRREGULAR, mixed, parseStem } from "./suffixes";
import { buildMappingNormalizer, textToPool } from "./anagram";

const text = await Bun.file("lexicon/turkce_kelime_listesi.txt").text();
const list = new Set((await Bun.file("word-lists/turkce_kelime_listesi.txt").text()).split("\n").map((w) => w.trim().toLocaleLowerCase("tr-TR")));
const lexicon = buildLexicon(text, (w) => list.has(w));
const lines = text.split("\n").filter(Boolean);
const none = new Map<string, string>();

const formsFor = (word: string) => new Set(lexicon.siblings(word).map((f) => f.word));

describe("Turkish endings: right forms", () => {
  const right: Record<string, string> = {
    // what was asked for
    renk: "renkli renksiz renkler rengi renge rengim renginde renkte",
    patates: "patatesim patatesli patatesler patatesi patatesten patatesle",
    // softening, and words that don't
    kitap: "kitabı kitabım kitaba kitapta kitaplar kitapla kitaplık kitapçı",
    ağaç: "ağacı ağaçta ağaçlar ağacın",
    çocuk: "çocuğu çocuğum çocuklar çocuktan",
    sepet: "sepeti sepette sepetim",
    top: "topu topa toplar",
    diyalog: "diyaloğu diyaloglar",
    hukuk: "hukuku hukukun",
    // a vowel drops out
    burun: "burnu burnum burunlar burunda",
    ağız: "ağzı ağzım ağızda",
    şehir: "şehri şehre şehirde şehirler",
    akıl: "aklı aklım akılda",
    // the last letter doubles
    hak: "hakkı hakkım hakta haklar",
    his: "hissi hisler",
    // front endings after a back vowel
    saat: "saati saatler saatte saatim saate",
    kontrol: "kontrolü kontroller kontrolde",
    hayal: "hayali hayaller",
    kalp: "kalbi kalbim kalpler kalpte",
    // after a vowel
    araba: "arabam arabası arabayı arabaya arabalar arabanın arabayla",
    köprü: "köprüyü köprüsü köprüde",
    // d and t
    ağaçlık: "ağaçlıkta",
    deniz: "denizde denizden denizim denizler",
    // a possessive already
    zeytinyağı: "zeytinyağını zeytinyağına zeytinyağında",
    // circumflex
    kâğıt: "kâğıdı kâğıtlar",
    // adjectives
    güzel: "güzeldi güzelsin güzelim güzeller güzeldir güzellik",
    mutlu: "mutluyum mutlusun mutluydu mutluluk",
    // verbs
    gitmek: "gidiyor gider gitti giden gidecek gidip gitmez gidiyorum gitme gitsin gidelim",
    gelmek: "gelir geliyor geldi gelen gelecek gelmiş gelince geldikçe",
    yapmak: "yapar yapıyor yaptı yapan yapsın",
    başlamak: "başlar başlıyor başladı başlayan başlamıyor",
    söylemek: "söylüyor söyler söyledi söylemez",
    demek: "diyor diyen diyecek dedi deyip der deyince demez",
    yemek: "yiyor yiyen yiyecek yedi yer yiyip yemeği",
    okumak: "okuyor okur okudu okuyan",
    almak: "alır alıyor aldı alan",
    etmek: "eder ediyor etti eden",
    yürümek: "yürüyor yürür yürüdü",
    beklemek: "bekliyor bekler bekledi",
    unutmak: "unutur unutuyor unuttu unutamam",
    görmek: "göremez göremedim görmekten görmeyen",
    gözaltı: "gözaltına gözaltında gözaltından",
    yeryüzü: "yeryüzüne yeryüzünde yeryüzünü",
    denizaltı: "denizaltıyı denizaltılar",
    mümkün: "mümkündür mümkünse mümkündü",
    // few and irregular
    oyuncu: "oyuncular oyuncunun oyuncum",
    madenci: "madenciler madenciyi",
    sütçü: "sütçüm sütçüler",
    kendi: "kendisine kendisini kendim",
    birbiri: "birbirine birbirinden",
    hepsi: "hepsini hepsinin",
    hasta: "hastanın hastalar",
    yaralı: "yaralının yaralılar",
    olmak: "olduktan olduğuna olmuştur olamaz",
    su: "suyu suya suyum sular sudan susuz",
    ben: "beni bana benim bende",
    bu: "bunu buna bunlar bundan",
    ne: "neyi neden neler",
    diğer: "diğeri diğerleri diğerine",
  };
  for (const [word, forms] of Object.entries(right)) {
    test(word, () => {
      const got = formsFor(word);
      expect(forms.split(" ").filter((f) => !got.has(f))).toEqual([]);
    });
  }
});

describe("Turkish endings: never", () => {
  const wrong: Record<string, string> = {
    renk: "renki renkım renklı rengler renkcı",
    patates: "patatesım patateslı patatesda",
    kitap: "kitapı kitapım kitabda kitablar kitapda",
    sepet: "sepedi",
    hukuk: "hukuğu",
    burun: "burunu burunum burnlar burnda",
    hak: "hakı hakim hakklar hağı",
    saat: "saatı saatlar saatta saadi",
    kontrol: "kontrolu kontrollar",
    kalp: "kalpı kalpi kalplar",
    araba: "arabaı arabaım arabasın arabayım",
    zeytinyağı: "zeytinyağılar zeytinyağıyı zeytinyağım",
    evrak: "evrağı",
    mürettebat: "mürettebatlar",
    güzel: "güzelli güzelsiz",
    işsizlik: "işsizliksiz işsizlikli",
    in: "inci",
    kek: "keklik",
    blok: "bloğu bloku",
    akarsu: "akarsusu akarsum",
    gitmek: "gitiyor giter gidti gidmez gitirim",
    gelmek: "geler",
    yapmak: "yapır",
    başlamak: "başlayor başlaıyor başlaar",
    söylemek: "söyliyor",
    demek: "deyor deyecek diyip",
    yemek: "yeyen yeyor",
    belirtilmek: "belirtildim belirtiliyorum belirtilin",
    gerekmek: "gerekirim gerektik",
    gelebilmek: "gelebilme gelebilmez",
    su: "susu suyı sunun",
    ben: "beniyi bene benin benimiz benli",
    // a possessive the dictionary doesn't mention
    gözaltı: "gözaltıya gözaltıda gözaltıdan gözaltısı gözaltılar",
    yeryüzü: "yeryüzüyü yeryüzüde yeryüzüler",
    dereotu: "dereotuyu dereotular",
    // no ordinary nouns
    kadar: "kadarlı kadarsız kadarımız",
    kere: "kereli keremiz",
    sonra: "sonralı sonram",
    biz: "bizin bizli bizimiz",
    bugün: "bugünlü bugünsüz",
    içindekiler: "içindekilerler",
    // nor ordinary adjectives
    mümkün: "mümkünüm mümkünsün mümkünler",
    diğer: "diğersin diğeriz diğerlisi",
    mali: "malisin maliyim malisi",
    // done to things
    uygulanmak: "uygulanırım uygulandım uygulanıyoruz uygulan",
    düzenlenmek: "düzenlendim düzenleniriz",
    konuşulmak: "konuşuldum konuşulursun",
    // right, but nobody's word
    savcılık: "savcılıklı savcılıksız",
    başkanlık: "başkanlıklı başkanlıksız",
    operatör: "operatörlü operatörsüz",
    uçmak: "uçmağı uçmaklar uçmaklı",
  };
  for (const [word, forms] of Object.entries(wrong)) {
    test(word, () => {
      const got = formsFor(word);
      expect(forms.split(" ").filter((f) => got.has(f))).toEqual([]);
    });
  }

  test("a word that isn't in the lexicon gets none", () => {
    for (const word of ["xyz", "kitaplaştırmacalık", "safranbolu", "akarsu", ""]) expect(lexicon.siblings(word)).toEqual([]);
  });
  test("nor does one that isn't in the word list, whatever the lexicon says", () => {
    const english = buildLexicon(text, (w) => ["in", "an", "at", "the"].includes(w) && w === "the");
    expect(english.siblings("in")).toEqual([]);
    expect(english.fitting(textToPool("anagram inside"), none, { minKnown: 0, minSeen: 0 })).toEqual([]);
  });
});

describe("Lexicon", () => {
  test("the file: known flags, one kind of word per line, all of them in the word list", () => {
    const bad = lines.filter((line) => !/^\p{Ll}+\t([-=]|(an?|n|v)[sgdfplixuo]*)\t\d(\t\d*[1-9])?$/u.test(line) || !(list.has(line.split("\t")[0]) || /^[-=]$/.test(line.split("\t")[1])));
    expect(bad).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  test("the file: compounds that end in a possessive are marked as such", () => {
    const heads = /..(altı|üstü|başı|evi|yağı|suyu|otu|taşı|ağacı|çiçeği|yüzü|oyu|dağı|burnu|balığı|böceği)$/;
    const others = "denizaltı binbaşı onbaşı yüzbaşı ustabaşı kahvaltı karaltı bunaltı penaltı bedevi mesnevi müstevi çaltı sevi".split(" "); // go on like any noun
    const unmarked = lines.map(parseStem).filter((s) => s.noun && !s.possessed && heads.test(s.word) && !others.includes(s.word)).map((s) => s.word);
    expect(unmarked).toEqual([]);
  });

  test("the file: a digit for each ending at most", () => {
    expect(lines.filter((line) => parseStem(line).seen.length > endingsOf(parseStem(line)).length)).toEqual([]);
  });

  test("endings shared between words of a kind are those each word would get by itself", () => {
    const everything = new Map([..."abcçdefgğhıijklmnoöprsştuüvyzâîûqwx"].map((ch) => [ch, 99] as [string, number]));
    const some = lines.filter((_, i) => i % 8 === 0); // all of them take 5 s
    const got = new Set(buildLexicon(some.join("\n"), (w) => list.has(w)).fitting(everything, none, { minKnown: 0, minSeen: 0 }).map((f) => f.word));
    const want = new Set(some.flatMap((line) => formsOf(parseStem(line)).filter((f) => f.seen + f.weight > 0).map((f) => f.word)));
    expect([...want].filter((w) => !got.has(w))).toEqual([]);
    const irregular = new Set([...IRREGULAR.values()].flat());
    expect([...got].filter((w) => !want.has(w) && !irregular.has(w))).toEqual([]);
  });

  test("fitting: only what the letters allow, each letter as often as it is there", () => {
    const pool = textToPool("renkli");
    const words = lexicon.fitting(pool, none, { minKnown: 3, minSeen: 0 }).map((f) => f.word);
    expect(words).toContain("inler");
    expect(words).not.toContain("renkler"); // two e, two r
    for (const word of words) for (const ch of word) expect([...word].filter((c) => c === ch).length).toBeLessThanOrEqual(pool.get(ch) ?? 0);
  });

  test("the particle da/de written as an ending is a mistake, not a form", () => {
    for (const [word, wrong] of Object.entries({ sonra: "sonrada", nasıl: "nasılda", böyle: "böylede", öyle: "öylede", başka: "başkada", çok: "çokta", tamam: "tamamda",
      fazla: "fazlada", şimdi: "şimdide", bugün: "bugünde", tam: "tamda", iyi: "iyide", bir: "birde" })) {
      if (word !== "iyi") expect(formsFor(word)).not.toContain(wrong);
      expect(lexicon.fitting(textToPool(wrong), none, { minKnown: 0, minSeen: 1 }).map((f) => f.word)).not.toContain(wrong);
    }
    for (const [word, right] of Object.entries({ aşağı: "aşağıda", dışarı: "dışarıda", geri: "geride", üç: "üçte", orta: "ortada", art: "ardından" })) expect(formsFor(word)).toContain(right);
  });

  test("fitting: nothing coarse unasked", () => {
    const words = (minKnown: number) => lexicon.fitting(textToPool("memede amma"), none, { minKnown, minSeen: 0 }).map((f) => f.word);
    expect(words(1).filter((w) => ["memede", "meme", "amma", "ammem"].includes(w))).toEqual([]);
    expect(words(0)).toContain("memede");
  });

  test("fitting: letters count as the mapping says", () => {
    const mapping = buildMappingNormalizer([["ç", "c"], ["ğ", "g"]]);
    expect(lexicon.fitting(textToPool("cocugum"), none, { minKnown: 3, minSeen: 0 }).map((f) => f.word)).not.toContain("çocuğum");
    expect(lexicon.fitting(textToPool("cocugum", mapping), mapping, { minKnown: 3, minSeen: 0 }).map((f) => f.word)).toContain("çocuğum");
  });

  test("fitting: only words at least this well known", () => {
    const pool = textToPool("kitabım");
    expect(lexicon.fitting(pool, none, { minKnown: 3, minSeen: 0 }).every((f) => f.known >= 3)).toBe(true);
    expect(lexicon.fitting(pool, none, { minKnown: 0, minSeen: 0 }).length).toBeGreaterThan(lexicon.fitting(pool, none, { minKnown: 3, minSeen: 0 }).length);
  });

  test("a form leads to the others, and back to the plain word", () => {
    expect(formsFor("kitabım")).toContain("kitap");
    expect(formsFor("kitabım")).toContain("kitaplar");
    expect(formsFor("renkli")).toContain("renk");
    expect(formsFor("gidiyor")).toContain("gitmek");
    expect(formsFor("diyor")).toContain("demek");
    expect(formsFor("bana")).toContain("ben");
    expect(formsFor("kitabım")).not.toContain("kitabım");
  });

  test("a word that is itself in the list: its own forms first, chance readings not at all", () => {
    const income = lexicon.siblings("gelir").map((f) => f.of);
    expect(income[0]).toBe("gelir");
    expect(income.lastIndexOf("gelir")).toBeLessThan(income.indexOf("gelmek"));
    expect(lexicon.siblings("rejim").some((f) => f.of === "reji")).toBe(false);
  });

  test("words that take no endings: nor those of a word they happen to be a form of", () => {
    for (const word of "ama ile bile daha acaba gibi eğer oysa ise ayrıca vaz men pardon de be lan yunan çeçen ebedi adanalı ezeli flaman hatta gene demin halen dek her sabahleyin örtbas telef".split(" ")) expect(lexicon.siblings(word)).toEqual([]);
    expect(lexicon.siblings("kalıcı").every((f) => f.of === "kalıcı")).toBe(true);
    for (const word of ["hukuki", "felsefi", "vicdani", "zirai"]) expect(formsFor(word)).not.toContain(word + "m");
    expect(formsFor("itici")).not.toContain("iticim");
    expect(formsFor("sürücü")).toContain("sürücüler");
    for (const word of ["sabote", "tekabül", "absorbe"]) expect(formsFor(word).size).toBeLessThan(3);
    expect(formsFor("kez")).not.toContain("kezim");
    for (const word of ["içtimai", "iradi", "ırki"]) expect([...formsFor(word)].filter((f) => /(ler|lar|im|ım)$/.test(f))).toEqual([]);
  });

  test("a pen is no castle of mine", () => {
    const of = (word: string) => new Set(lexicon.siblings(word).map((f) => f.of));
    for (const [word, other] of Object.entries({ kalem: "kale", kalemi: "kale", kaleme: "kale", adam: "ada", adamın: "ada", imam: "ima", selam: "sela", birim: "bir", doğumdan: "doğu", elli: "el", belli: "bel" })) {
      expect(of(word).size).toBeGreaterThan(0);
      expect(of(word)).not.toContain(other);
    }
    for (const [word, root] of Object.entries({ renkli: "renk", tuzlu: "tuz", kuşlar: "kuş", testi: "test", gelir: "gelmek", yazar: "yazmak", yerinde: "yer", içinde: "iç", elim: "el" })) expect(of(word)).toContain(root);
  });

  test("what reads as another word comes after what doesn't", () => {
    const first = (word: string) => lexicon.siblings(word).slice(0, 12).map((f) => f.word);
    for (const [word, others] of Object.entries({ ada: "adam adamı adayı", doğu: "doğum", ek: "ekim ekimde", kale: "kalem", iz: "izin", dam: "damla", kap: "kaptan" })) {
      expect(first(word).filter((f) => others.split(" ").includes(f))).toEqual([]);
      expect(formsFor(word)).toContain(others.split(" ")[0]);
    }
    expect(first("gün")).toContain("günler"); // günlemek: a verb few know
    expect(first("renk")[0]).toBe("renkli");
    expect(first("patates")).toContain("patatesim");
    expect(first("kalın")).toContain("kalınlık");
    for (const [form, word] of Object.entries({ verdi: "vermek", elli: "elli", kuralı: "kural", burcu: "burç", doğumdan: "doğum", kalemde: "kalem", yerine: "yer", al: "almak", olur: "olmak", içinde: "iç", üzerinde: "üzeri" })) expect(lexicon.siblings(form)[0].of).toBe(word);
  });

  test("hats: people write kağıt, the list kâğıt", () => {
    expect(lexicon.has("kağıdı")).toBe(true);
    expect(formsFor("kağıt")).toContain("kağıdı"); // as it was typed
    expect(formsFor("kâğıt")).toContain("kâğıdı");
    expect([...formsFor("kağıt")].filter((f) => /[âîû]/.test(f))).toEqual([]);
    expect(formsFor("kar")).not.toContain("kârı"); // snow, not profit
  });

  test("fitting: seen in print, unless asked for more", () => {
    const pool = textToPool("patatesim savcılıklı");
    const words = (minSeen: number) => lexicon.fitting(pool, none, { minKnown: 3, minSeen }).map((f) => f.word);
    expect(words(1)).not.toContain("patatesim");
    expect(words(0)).toContain("patatesim");
    expect(words(0)).not.toContain("savcılıklı");
  });

  test("fitting: a form goes with its word only while no other word has it", () => {
    const pool = textToPool("kalemde");
    const of = (skip?: (w: string) => boolean) => lexicon.fitting(pool, none, { minKnown: 0, minSeen: 0, skip }).find((f) => f.word === "kalemde")?.of;
    const first = of()!;
    const second = of((w) => w === first)!;
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(of((w) => w === first || w === second)).toBeUndefined();
  });

  test("has: forms, not just anything that starts like a word", () => {
    for (const w of ["kitabım", "rengi", "gidiyor", "diyecek", "suyu", "başlıyor", "saatler"]) expect(lexicon.has(w)).toBe(true);
    for (const w of ["kitapım", "renki", "gitiyor", "saatlar", "xyz", ""]) expect(lexicon.has(w)).toBe(false);
  });

  test("mixed: usual ones first, no word taking over", () => {
    const form = (word: string, of: string, known: number, seen: number) => ({ word, of, base: of, ending: "", known, seen, weight: 1 });
    const got = mixed([form("a1", "a", 6, 3), form("a2", "a", 6, 3), form("a3", "a", 6, 3), form("b1", "b", 5, 2), form("c1", "c", 1, 0)]);
    expect(got.map((f) => f.word)).toEqual(["a1", "a2", "b1", "a3", "c1"]);
  });
});
