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
});
