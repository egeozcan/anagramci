/**
 * Inflected words ("renkli", "kitabım") where words are suggested. Offered
 * unasked, a form must be seen in print; to a search or for a word already
 * chosen, a likely ending will do (see src/suffixes.ts).
 */
import { computeRemainingPool, lackingLetters, overflowingWords, plainLetters } from "./anagram";
import type { DAWGResult } from "./dawg";
import { findFullAnagrams, onlyRespaced, withoutSource } from "./fill";
import type { FillSolution } from "./fill";
import { mixed } from "./suffixes";
import type { Lexicon, Suggested } from "./suffixes";

const LISTED = { minKnown: 3, minSeen: 2 };
const SEARCHED = { minKnown: 1, minSeen: 0 };
const SOLVING = { minKnown: 4, minSeen: 3 };

const ENDING_COUNT = 40;
const SOLUTION_COUNT = 24;

/** What was hidden (its forms go with it), and what else isn't to be suggested. */
export interface Unwanted {
  hidden: Set<string>;
  /** Contains `hidden`. */
  excluded: Set<string>;
}

const size = (pool: Map<string, number>) => [...pool.values()].reduce((a, b) => a + b, 0);

/** Inflected words that fit and aren't in the word list itself, usual ones first; for a `query`, less usual ones too. */
export function inflectedWords(
  lexicon: Lexicon,
  pool: Map<string, number>,
  mapping: Map<string, string>,
  { hidden, excluded }: Unwanted,
  inList: (word: string) => boolean,
  query = "",
): Suggested[] {
  // A single letter is no search for something rare, and would find hundreds of thousands in a long text.
  const forms = mixed(lexicon.fitting(pool, mapping, { ...(query.length > 1 ? SEARCHED : LISTED), skip: (w) => hidden.has(w), including: query })
    .filter(({ word }) => !excluded.has(word) && !inList(word)));
  if (!query) return forms;
  const rank = ({ word }: Suggested) => (word === query ? 0 : word.startsWith(query) ? 1 : 2);
  return forms.sort((a, b) => rank(a) - rank(b));
}

/** Another form to put in place of a chosen word. */
export interface OtherForm {
  word: string;
  /** How `word` splits: "reng" + "i". */
  base: string;
  ending: string;
  /** Uses every letter that is left. */
  completes: boolean;
}
export interface EndingChoice extends OtherForm {
  /** The chosen word, and its position. */
  from: string;
  i: number;
}

/** The same words in another order, or in letters that count as the same, are the same text. */
const inOrder = (words: string[], mapping: Map<string, string>) => words.map((w) => plainLetters(w, mapping)).sort().join(" ");

/** Forms that fit in place of `from`, next to the `others`, those that finish the anagram first; not one that would only spell the source again. */
export function otherForms(
  lexicon: Lexicon,
  sourceText: string,
  from: string,
  others: string[],
  mapping: Map<string, string>,
  { hidden, excluded }: Unwanted,
): OtherForm[] {
  const source = inOrder(sourceText.toLocaleLowerCase("tr-TR").split(/[^\p{L}]+/u).filter(Boolean), mapping);
  const pool = computeRemainingPool(sourceText, others, mapping);
  const letters = size(pool);
  return lexicon.siblings(from.toLocaleLowerCase("tr-TR"))
    .filter(({ word, of }) => !excluded.has(word) && !hidden.has(of) && !others.includes(word)
      && lackingLetters(pool, word, mapping).length === 0 && inOrder([...others, word], mapping) !== source)
    .map(({ word, base, ending }) => ({ word, base, ending, completes: word.length === letters }))
    .sort((a, b) => Number(b.completes) - Number(a.completes));
}

/**
 * Other forms of the chosen words, as far as the letters allow: what finishes
 * the anagram first, then a few of each word in turn.
 */
export function endingsFor(
  lexicon: Lexicon,
  sourceText: string,
  chosen: string[],
  mapping: Map<string, string>,
  unwanted: Unwanted,
): EndingChoice[] {
  const choices = chosen.map((from, i): EndingChoice[] => {
    const others = chosen.toSpliced(i, 1);
    if (chosen.indexOf(from) < i || overflowingWords(sourceText, others, mapping).length > 0) return [];
    return otherForms(lexicon, sourceText, from, others, mapping, unwanted).map((form) => ({ ...form, from, i }));
  });
  const rounds = Math.max(0, ...choices.map((c) => c.length));
  const dealt = Array.from({ length: rounds }, (_, n) => choices.flatMap((c) => c[n] ?? [])).flat();
  return [...dealt.filter((c) => c.completes), ...dealt.filter((c) => !c.completes)].slice(0, ENDING_COUNT);
}

/**
 * Full solutions with at least one inflected word, all of them of common words:
 * these are many, so only the best are worth showing.
 */
export function inflectedSolutions(
  lexicon: Lexicon,
  available: DAWGResult[],
  forms: Suggested[],
  pool: Map<string, number>,
  mapping: Map<string, string>,
  { familiarity, sourceWords, chosen }: { familiarity: (word: string) => number; sourceWords: string[]; chosen: string[] },
): FillSolution[] {
  const letters = size(pool);
  const minLen = letters <= 3 ? 2 : 3;
  // How usual a word is, on one scale for both kinds.
  const usual = new Map<string, number>();
  for (const { word } of available) {
    // Nothing is known of "tuh" or "lük" but that longer words begin with them.
    const known = lexicon.known(word) ?? (word.length > 4 || lexicon.has(word) ? Math.min(5, 1.6 * familiarity(word)) : 0);
    if (known >= SOLVING.minKnown && !word.includes(" ")) usual.set(word, known);
  }
  const inflected = forms.filter((f) => f.known >= SOLVING.minKnown && f.seen >= SOLVING.minSeen);
  for (const { word, seen } of inflected) usual.set(word, seen + 1);
  if (inflected.length === 0) return [];

  const candidates = [...usual.keys()].map((word) => ({ word, letterCount: word.length }));
  const avoid = new Set([...sourceWords, ...inflected.filter((f) => sourceWords.includes(f.of)).map((f) => f.word)]);
  const { solutions } = findFullAnagrams(candidates, pool, mapping, { limit: 400, minLen, maxWords: 4, maxPerLead: 3, familiarity: (w) => usual.get(w) ?? 0, avoid });
  const isInflected = new Set(inflected.map((f) => f.word));
  const plain = (w: string) => plainLetters(w, mapping);
  const left = sourceWords.map(plain);
  for (const w of chosen.map(plain)) if (left.includes(w)) left.splice(left.indexOf(w), 1);
  const plainly = (s: FillSolution) => ({ ...s, slots: s.slots.map(({ words }) => ({ words: words.map(plain) })) });
  return withoutSource(solutions, left)
    .filter((s) => s.slots.some(({ words }) => isInflected.has(words[0]))
      && inOrder(s.slots.map(({ words }) => words[0]), mapping) !== inOrder(left, mapping)
      && !(chosen.length === 0 && onlyRespaced(plainly(s), sourceWords.map(plain).join(""))))
    .sort((a, b) => b.known - a.known + 0.8 * (a.slots.length - b.slots.length))
    .slice(0, SOLUTION_COUNT);
}
