import { describe, expect, test } from "bun:test";
import { buildMappingNormalizer } from "./anagram";
import { otherForms } from "./inflections";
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
});
