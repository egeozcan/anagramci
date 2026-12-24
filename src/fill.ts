import { LETTER_RE } from "./anagram";
import type { DAWGResult } from "./dawg";

/** One position in a solution; `words` are anagrams of each other (same letters). */
export interface FillSlot {
  words: string[];
}

export interface FillSolution {
  /** Ordered longest first. */
  slots: FillSlot[];
  lengths: number[];
  /** Familiarity of its least familiar word (0 without `familiarity`). */
  known: number;
}

export interface FillResult {
  solutions: FillSolution[];
  /** True when the time budget or raw cap cut the search short. */
  truncated: boolean;
  /** More solutions, each with at least one inflected word. */
  inflected?: FillSolution[];
  /** Raw distinct solutions seen (before diversity cap / limit). */
  totalFound: number;
}

export interface FillOptions {
  minLen?: number;
  limit?: number;
  budgetMs?: number;
  maxWords?: number;
  /** Max results sharing the same longest word (by letter signature). */
  maxPerLead?: number;
  /** How familiar a word is; more familiar solutions come first. */
  familiarity?: (word: string) => number;
  /** Words of the source: solutions that reuse them come last. */
  avoid?: Set<string>;
}

interface Group {
  sig: string;
  words: string[];
  len: number;
  vec: Int16Array;
}

const RAW_CAP_PER_K = 20000;

/**
 * Find multi-word solutions that use up exactly the letters in `pool`.
 *
 * Ranking: fewer words first; within a word count, the one whose least familiar
 * word is most familiar (when `familiarity` is given), then the most balanced
 * (largest shortest word, then smallest longest word); at most `maxPerLead`
 * results share the same longest word.
 */
export function findFullAnagrams(
  candidates: DAWGResult[],
  pool: Map<string, number>,
  mapping: Map<string, string> | undefined,
  opts: FillOptions = {},
): FillResult {
  const minLen = opts.minLen ?? 3;
  const limit = opts.limit ?? 30;
  const budgetMs = opts.budgetMs ?? 80;
  const maxWords = opts.maxWords ?? 6;
  const maxPerLead = opts.maxPerLead ?? 2;
  const avoid = opts.avoid ?? new Set<string>();
  const known = opts.familiarity ?? (() => 0);
  const familiarity = (w: string) => (avoid.has(w) ? -1 : known(w));
  const t0 = performance.now();

  const letters = [...pool.keys()].sort();
  const L = letters.length;
  const letterIdx = new Map(letters.map((l, i) => [l, i]));
  const total = [...pool.values()].reduce((a, b) => a + b, 0);
  const empty: FillResult = { solutions: [], truncated: false, totalFound: 0 };
  if (total < minLen) return empty;

  const sigOf = (v: Int16Array): string => {
    let s = "";
    for (let i = 0; i < L; i++) if (v[i] > 0) s += letters[i].repeat(v[i]);
    return s;
  };

  // Group candidates by letter signature.
  const bySig = new Map<string, Group>();
  for (const c of candidates) {
    // Count letters only (DAWG letterCount includes punctuation like "-").
    const vec = new Int16Array(L);
    let len = 0;
    let ok = true;
    for (const ch of c.word) {
      if (!LETTER_RE.test(ch)) continue;
      const i = letterIdx.get(mapping?.get(ch) ?? ch);
      if (i === undefined) { ok = false; break; }
      vec[i]++;
      len++;
    }
    if (!ok || len < minLen) continue;
    const sig = sigOf(vec);
    const g = bySig.get(sig);
    if (g) {
      if (!g.words.includes(c.word)) g.words.push(c.word);
    } else {
      bySig.set(sig, { sig, words: [c.word], len, vec });
    }
  }
  for (const g of bySig.values()) g.words.sort((a, b) => familiarity(b) - familiarity(a) || a.localeCompare(b, "tr-TR"));

  // Longest first; index order dedupes permutations.
  const groups = [...bySig.values()].sort((a, b) => b.len - a.len || (a.sig < b.sig ? -1 : 1));
  const order = new Map(groups.map((g, i) => [g, i]));
  const lens = groups.map((g) => g.len);
  // first index whose len <= x (lens is non-increasing)
  const firstAtMost = (x: number): number => {
    let lo = 0, hi = lens.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (lens[m] <= x) hi = m; else lo = m + 1; }
    return lo;
  };
  // last index whose len >= x, i.e. firstAtMost(x - 1) - 1
  const lastAtLeast = (x: number): number => firstAtMost(x - 1) - 1;

  const rem = new Int16Array(L);
  letters.forEach((l, i) => (rem[i] = pool.get(l)!));
  const fits = (v: Int16Array) => {
    for (let i = 0; i < L; i++) if (v[i] > rem[i]) return false;
    return true;
  };

  let truncated = false;
  let nodes = 0;
  let totalFound = 0;
  const final: FillSolution[] = [];
  const leadCount = new Map<string, number>();

  for (let k = 1; k <= maxWords && final.length < limit && !truncated; k++) {
    if (total < minLen * k) break;
    const raw: Group[][] = [];
    const stack: Group[] = [];

    const rec = (start: number, left: number, slots: number): void => {
      if (truncated || raw.length >= RAW_CAP_PER_K) return;
      if (slots === 1) {
        const g = bySig.get(sigOf(rem));
        if (g && order.get(g)! >= start) raw.push([...stack, g]);
        return;
      }
      if (++nodes % 512 === 0 && performance.now() - t0 > budgetMs) { truncated = true; return; }
      // This word is the longest of the rest: len >= ceil(left/slots),
      // and leaves room for (slots-1) words of minLen.
      const maxL = left - minLen * (slots - 1);
      const minL = Math.ceil(left / slots);
      const lo = Math.max(start, firstAtMost(maxL));
      const hi = lastAtLeast(minL);
      // Shortest valid first → most balanced solutions are found before budget runs out.
      for (let i = hi; i >= lo; i--) {
        const g = groups[i];
        if (!fits(g.vec)) continue;
        for (let j = 0; j < L; j++) rem[j] -= g.vec[j];
        stack.push(g);
        rec(i, left - g.len, slots - 1);
        stack.pop();
        for (let j = 0; j < L; j++) rem[j] += g.vec[j];
        if (truncated || raw.length >= RAW_CAP_PER_K) return;
      }
    };
    rec(0, total, k);
    if (raw.length >= RAW_CAP_PER_K) truncated = true;
    totalFound += raw.length;

    const keyed = raw.map((gs) => ({
      gs,
      reused: gs.filter((g) => avoid.has(g.words[0])).length,
      weakest: Math.min(...gs.map((g) => familiarity(g.words[0]))),
      min: gs[gs.length - 1].len,
      max: gs[0].len,
      text: gs.map((g) => g.words[0]).join(" "),
    }));
    keyed.sort((a, b) => a.reused - b.reused || b.weakest - a.weakest || b.min - a.min || a.max - b.max || a.text.localeCompare(b.text, "tr-TR"));

    for (const s of keyed) {
      if (final.length >= limit) break;
      const lead = s.gs[0].sig;
      const n = leadCount.get(lead) ?? 0;
      if (n >= maxPerLead) continue;
      leadCount.set(lead, n + 1);
      final.push({
        slots: s.gs.map((g) => ({ words: g.words })),
        lengths: s.gs.map((g) => g.len),
        known: s.weakest,
      });
    }
  }

  return { solutions: final, truncated, totalFound };
}

/**
 * How well a solution reads: known words, not too many, not too short. (Short
 * words begin many others, so they look better known than they are.)
 */
function appeal(s: FillSolution): number {
  const shortest = Math.min(...s.slots.map((slot) => slot.words[0].length));
  return s.known + 1.2 * (shortest - 3) - (s.slots.length - 2);
}

/** In the list like any other word, but not what to greet someone with. */
export const COARSE = new Set("am bok çiş göt kaka kakalı kıç kaltak meme osuruk orospu penis pezevenk piç popo puşt seks sidik sik taşak yarak".split(" "));

/**
 * The few solutions worth reading first, whatever their word count. None when there is little to choose from anyway.
 */
export function highlights(solutions: FillSolution[]): FillSolution[] {
  if (solutions.length < 8) return [];
  const pick = (atLeast: number, count: number) => {
    const leads = new Set<string>();
    return solutions
      .filter((s) => s.known >= 1.5 && appeal(s) >= atLeast && !s.slots.some((slot) => COARSE.has(slot.words[0])))
      .sort((a, b) => appeal(b) - appeal(a))
      .filter((s) => !leads.has(s.slots[0].words[0]) && leads.add(s.slots[0].words[0]))
      .slice(0, count);
  };
  // Nothing great: still better to start with known words than with odd ones.
  const best = [pick(4, 4), pick(1, 3)].find((found) => found.length > 1) ?? [];
  return best;
}

/** Is the solution just the source cut up differently ("safranbolu" → "safran bolu")? */
export function onlyRespaced(solution: Pick<FillSolution, "slots">, sourceLetters: string): boolean {
  const failed = new Set<string>(); // which slots were left: without it, ten times "ha" would be tried in every order
  const fits = (rest: string, slots: FillSolution["slots"]): boolean => {
    if (slots.length === 0) return rest === "";
    const left = slots.map(({ words }) => words.join("/")).sort().join(" ");
    if (failed.has(left)) return false;
    const found = slots.some((slot, i) => slot.words.some((w) => {
      const letters = w.replaceAll(" ", "");
      return rest.startsWith(letters) && fits(rest.slice(letters.length), slots.toSpliced(i, 1));
    }));
    if (!found) failed.add(left);
    return found;
  };
  return fits(sourceLetters, solution.slots);
}

/** Drop what would only spell the source again; `sourceWords` are those not chosen yet, spelled as `plain` spells them. */
export function withoutSource(solutions: FillSolution[], sourceWords: string[], plain = (word: string) => word): FillSolution[] {
  return solutions.flatMap((sol) => {
    const left = [...sourceWords];
    const spellsSource = sol.slots.length === left.length && sol.slots.every((slot) => {
      const at = left.findIndex((w) => slot.words.some((word) => plain(word) === w));
      if (at >= 0) left.splice(at, 1);
      return at >= 0;
    });
    if (!spellsSource) return [sol];
    // An alternative in one slot ("balık / balkı") still makes a real anagram.
    const i = sol.slots.findIndex((slot) => slot.words.length > 1);
    if (i < 0) return [];
    const words = sol.slots[i].words.filter((w) => !sourceWords.includes(plain(w)));
    return words.length === 0 ? [] : [{ ...sol, slots: sol.slots.map((slot, j) => (j === i ? { ...slot, words } : slot)) }];
  });
}
