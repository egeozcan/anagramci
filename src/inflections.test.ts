import { describe, expect, test } from "bun:test";
import { buildMappingNormalizer, textToPool } from "./anagram";
import { DAWG } from "./dawg";
import { inflectedSolutions, inflectedWords, otherForms } from "./inflections";
import { buildLexicon } from "./suffixes";

describe("otherForms", () => {
  const lexicon = buildLexicon("çiçek\tns\t5\n", () => true);
  const mapping = buildMappingNormalizer([["ç", "c"]]);
  const forms = (source: string, from: string, others: string[] = []) =>
    otherForms(lexicon, source, from, others, mapping, { hidden: new Set(), excluded: new Set() }).map((f) => f.word);

  test("not the source again, not even in letters that count as the same", () => {
    expect(forms("Cicekler", "çiçek")).not.toContain("çiçekler");
    expect(forms("Cicekler mor", "çiçek", ["mor"])).not.toContain("çiçekler");
    expect(forms("lerCicek", "çiçek")).toContain("çiçekler");
  });

  test("nor with a space in it: denizkızları, deniz kızları", () => {
    expect(forms("mor çiçekler", "çiçek", ["mor"])).not.toContain("çiçekler");
    expect(forms("morçiçekler", "çiçek", ["mor"])).not.toContain("çiçekler");
    expect(forms("çiçekmorler", "çiçek", ["mor"])).toContain("çiçekler");
  });

  test("a word typed with a capital has endings too", () => {
    expect(forms("lerCicek", "Çiçek")).toEqual(forms("lerCicek", "çiçek"));
  });

  test("what finishes the anagram comes first", () => {
    expect(forms("lerinin cicek", "çiçek")[0]).toBe("çiçeklerinin");
  });
});

describe("with a letter mapping", () => {
  const nothing = { hidden: new Set<string>(), excluded: new Set<string>() };
  const list = ["hikâye", "güzel", "ek"];
  const lexicon = buildLexicon("hikâye\tn\t7\t6666666666666666\ngüzel\ta\t7\n", (w) => list.includes(w));
  const mapping = buildMappingNormalizer([["â", "a"]]);
  const solutions = (source: string, chosen: string[] = []) => {
    const pool = textToPool(source.replace(chosen[0] ?? "", ""), mapping);
    const forms = inflectedWords(lexicon, pool, mapping, nothing, (w) => list.includes(w));
    expect(forms.length).toBeGreaterThan(0);
    return inflectedSolutions(lexicon, new DAWG(list).findAvailable(new Map(pool), mapping), forms, pool, mapping, { familiarity: () => 3, sourceWords: source.split(" "), chosen })
      .map((s) => s.slots.map(({ words }) => words[0]).sort().join(" "));
  };

  test("the source is no solution of itself: hikayeler, hikâyeler", () => {
    expect(solutions("hikayeler")).toEqual([]);
    expect(solutions("güzel hikayeler")).toEqual([]);
    expect(solutions("güzel hikayeler", ["güzel"])).toEqual([]);
    expect(solutions("lerhikaye")).toEqual(["hikâyeler"]);
  });

  test("nor is it one of a solution's alternatives", async () => {
    const words = ["almak", "atılmak", "kalem"];
    const lexicon = buildLexicon(await Bun.file("lexicon/turkce_kelime_listesi.txt").text(), (w) => words.includes(w));
    const mapping = buildMappingNormalizer([["ş", "s"]]);
    const pool = textToPool("almıştı", mapping);
    const forms = inflectedWords(lexicon, pool, mapping, nothing, (w) => words.includes(w));
    const found = inflectedSolutions(lexicon, [], forms, pool, mapping, { familiarity: () => 0, sourceWords: ["almıştı", "kalem"], chosen: ["kalem"] });
    expect(found.flatMap((s) => s.slots.flatMap((slot) => slot.words))).toEqual(["atılmış"]);
  });

  test("an ending isn't hidden by a better known word of the same letters", async () => {
    const words = ["birlikte", "bitki"];
    const lexicon = buildLexicon(await Bun.file("lexicon/turkce_kelime_listesi.txt").text(), (w) => words.includes(w));
    const none = new Map<string, string>();
    const pool = textToPool("etkilrib", none);
    const found = inflectedSolutions(lexicon, [{ word: "birlikte", letterCount: 8 }], inflectedWords(lexicon, pool, none, nothing, (w) => words.includes(w)), pool, none, { familiarity: () => 3, sourceWords: ["etkilrib"], chosen: [] });
    expect(found.map((s) => s.slots.map((slot) => slot.words))).toEqual([[["bitkiler", "birlikte"]]]);
  });
});
