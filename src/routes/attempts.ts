import {
  createAttempt,
  getAttempt,
  updateAttempt,
  deleteAttempt,
  listAttempts,
  getBans,
  withBans,
} from "../store/attempts";
import type { Attempt } from "../store/attempts";
import { getWordList } from "../store/wordlists";
import { getMappings } from "../store/mappings";
import { buildMappingNormalizer, computeRemainingPool, lackingLetters, LETTER_RE, overflowingWords, plainLetters } from "../anagram";
import type { DAWGResult } from "../dawg";
import {
  combinationBlock,
  fillSection,
  moreInflected,
  wordChipForm,
  suggestionsResults,
  swapWords,
  wordCount,
  workspaceContent,
} from "../templates/components";
import type { InflectedGroups, SuggestionsData } from "../templates/components";
import { findFullAnagrams, onlyRespaced, withoutSource } from "../fill";
import type { FillResult } from "../fill";
import { endingsFor, inflectedSolutions, inflectedWords, otherForms } from "../inflections";
import type { EndingChoice, OtherForm } from "../inflections";
import type { Suggested } from "../suffixes";
import { getHiddenWords, hideWord, unhideWord } from "../store/hidden";
import { lookupReorderedSlug, lookupRevealSlug } from "../store/reveals";

function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

const PAGE_SIZE = 50;
const INFLECTED_COUNT = 12;
const FILL_LIMIT = 60;
const LONG_SOURCE = 25;
const STARTER_COUNT = 30;
const SWAP_COUNT = 40;
const SWAP_FORM_COUNT = 8;

/**
 * Group DAWG results by letterCount.
 */
function groupByLetterCount(results: DAWGResult[]): Map<number, DAWGResult[]> {
  const groups = new Map<number, DAWGResult[]>();
  for (const r of results) {
    let arr = groups.get(r.letterCount);
    if (!arr) {
      arr = [];
      groups.set(r.letterCount, arr);
    }
    arr.push(r);
  }
  return groups;
}

/**
 * Filter results by a substring query (case-insensitive, Turkish locale).
 */
function filterByQuery(results: DAWGResult[], query: string): DAWGResult[] {
  if (!query) return results;
  const q = query.toLocaleLowerCase("tr-TR");
  return results.filter((r) => r.word.toLocaleLowerCase("tr-TR").includes(q));
}

export interface WorkspaceData {
  remainingPool: Map<string, number>;
  allResults: DAWGResult[];
  hiddenWords: string[];
  bannedWords: string[];
  /** Chosen words the list doesn't know (typed by hand). */
  unknownWords: string[];
  /** Good first words, for sources too long to browse by length. */
  starters: string[];
  familiarity: (word: string) => number;
  /** Inflected words that fit, usual ones first; none for a long source, unless searched for. */
  inflected: (query?: string) => Suggested[];
  /** Other forms of the chosen words. */
  endings: () => EndingChoice[];
  /** Other forms of `word`, a word not chosen here, that fit. */
  formsBeside: (word: string) => OtherForm[];
  reorderedSlug: string | null;
  fill: FillResult | undefined;
}

/**
 * Compute the remaining pool, available words (minus words hidden for the
 * word list and words banned for this combination) and, when requested, the
 * full-anagram "Tamamla" solutions for combination `ci`.
 */
/** Letter names ("be" is fine, "b" is not) and abbreviations ("sb") are in the list, but nobody wants them suggested. */
const isSuggestable = (word: string) => word === "o" || (word.length > 1 && /[aeıioöuüâîû]/.test(word));

export function computeWorkspaceData(attempt: Attempt, ci: number, withFill = false, withInflectedFill = withFill): WorkspaceData {
  const mapping = buildMappingNormalizer(attempt.mappingSnapshot);
  const chosenWords = attempt.combinations[ci] ?? [];
  const remainingPool = computeRemainingPool(attempt.sourceText, chosenWords, mapping);
  const hiddenWords = getHiddenWords(attempt.wordListId);
  const bannedWords = getBans(attempt, ci);
  // The source itself is trivially an anagram of itself; never suggest it.
  const source = attempt.sourceText.toLocaleLowerCase("tr-TR");
  const sourceLetters = source.replace(/[^\p{L}]+/gu, "");
  const hidden = new Set([...hiddenWords, ...bannedWords]);
  const excluded = new Set([...hidden, source, sourceLetters]);

  const wordList = getWordList(attempt.wordListId);
  let allResults: DAWGResult[] = [];
  if (wordList) {
    allResults = wordList.dawg.findAvailable(new Map(remainingPool), mapping);
    allResults = allResults.filter((r) => !excluded.has(r.word) && isSuggestable(r.word));
  }

  const sourceWords = source.split(/[^\p{L}]+/u).filter(Boolean);
  const solve = (minLen: number) =>
    findFullAnagrams(allResults, remainingPool, mapping, { limit: FILL_LIMIT, minLen, familiarity: wordList?.signals.familiarity, avoid: new Set(sourceWords) });
  let fill = withFill ? solve(3) : undefined;
  // Very short words are poor solutions, but better than calling it a dead end.
  if (fill && fill.solutions.length === 0 && !fill.truncated) fill = solve(remainingPool.size === 1 && [...remainingPool.values()][0] === 1 ? 1 : 2);
  if (fill) {
    for (const w of chosenWords) if (sourceWords.includes(w)) sourceWords.splice(sourceWords.indexOf(w), 1);
    fill.solutions = withoutSource(fill.solutions, sourceWords);
    if (chosenWords.length === 0) fill.solutions = fill.solutions.filter((s) => !onlyRespaced(s, sourceLetters));
  }
  const inList = (w: string) => !wordList || wordList.dawg.contains(w) || wordList.lexicon?.has(w);
  const known = (w: string) => inList(w) || w.split(" ").every(inList);
  let remaining = 0;
  for (const count of remainingPool.values()) remaining += count;
  const score = (r: DAWGResult) => wordList?.signals.starter(r.word) ?? 0;
  const familiarity = wordList?.signals.familiarity ?? (() => 0);
  for (const r of allResults) if (familiarity(r.word) <= 2) r.rare = true;
  const starters = remaining > LONG_SOURCE
    ? allResults.filter((r) => score(r) > 0).sort((a, b) => score(b) - score(a)).slice(0, STARTER_COUNT).map((r) => r.word)
    : [];
  const lexicon = wordList?.lexicon;
  const inflected = (query = "") =>
    (lexicon && (query || remaining <= LONG_SOURCE) ? inflectedWords(lexicon, remainingPool, mapping, { hidden, excluded }, wordList.has, query.toLocaleLowerCase("tr-TR")) : [])
      .filter(({ word }) => word.length !== sourceLetters.length || plainLetters(word, mapping) !== plainLetters(source, mapping));
  const endings = () => (lexicon ? endingsFor(lexicon, attempt.sourceText, chosenWords, mapping, { hidden, excluded }) : []);
  const formsBeside = (word: string) => (lexicon ? otherForms(lexicon, attempt.sourceText, word, chosenWords, mapping, { hidden, excluded }) : []);
  if (fill && lexicon && withInflectedFill) {
    fill.inflected = inflectedSolutions(lexicon, allResults, inflected(), remainingPool, mapping, { familiarity, sourceWords: source.split(/[^\p{L}]+/u).filter(Boolean), chosen: chosenWords });
  }
  const unknownWords = chosenWords.filter((w) => !known(w.toLocaleLowerCase("tr-TR")));
  const reorderedSlug = remaining === 0 ? lookupReorderedSlug(attempt.id, chosenWords) : null;
  return { remainingPool, allResults, hiddenWords, bannedWords, unknownWords, starters, familiarity, inflected, endings, formsBeside, fill, reorderedSlug };
}

/**
 * Familiar words first. A group longer than one page would go on with little but
 * "a" words, so it deals the rest out evenly from a to z.
 */
export function orderGroup(words: DAWGResult[], familiarity: (word: string) => number): DAWGResult[] {
  const step = Math.ceil(words.length / PAGE_SIZE);
  return Array.from({ length: step }, (_, start) => words.filter((_, i) => i % step === start))
    .flat()
    // Phrases ("bir ara") borrow familiarity from their parts: after the real words.
    .map((w) => ({ w, phrase: Number(w.word.includes(" ")), known: familiarity(w.word) }))
    .sort((a, b) => a.phrase - b.phrase || b.known - a.known)
    .map(({ w }) => w);
}

/** The first few inflected words of each length. */
function groupInflected(forms: Suggested[]): InflectedGroups {
  const groups: InflectedGroups = new Map();
  for (const { word } of forms) {
    const group = groups.get(word.length) ?? { words: [], total: 0 };
    if (++group.total <= INFLECTED_COUNT) group.words.push(word);
    groups.set(word.length, group);
  }
  return groups;
}

/**
 * Compute paginated suggestions data for a combination.
 */
export function computeSuggestionsData({ allResults, hiddenWords, bannedWords, unknownWords, starters, familiarity, inflected, endings, fill, reorderedSlug }: WorkspaceData): SuggestionsData {
  const grouped = groupByLetterCount(allResults);
  const totalByGroup = new Map<number, number>();
  for (const [lc, arr] of grouped) {
    totalByGroup.set(lc, arr.length);
  }
  const paginated = new Map<number, DAWGResult[]>();
  for (const [lc, arr] of grouped) {
    paginated.set(lc, orderGroup(arr, familiarity).slice(0, PAGE_SIZE));
  }
  return { results: paginated, totalByGroup, hiddenWords, bannedWords, unknownWords, starters, inflected: groupInflected(inflected()), endings: endings(), fill, reorderedSlug };
}

/**
 * Render a full combination block for a specific combination index.
 * Open blocks get Tamamla computed inline; closed ones get a lazy placeholder.
 */
function renderCombinationBlock(
  attempt: Attempt,
  ci: number,
  open = true,
): string {
  const data = computeWorkspaceData(attempt, ci, open);
  const suggestions = computeSuggestionsData(data);
  const words = attempt.combinations[ci];
  const revealSlug = lookupRevealSlug(attempt.id, words);
  return combinationBlock(ci, words, data.remainingPool, attempt.id, suggestions, attempt.mappingSnapshot, attempt.sourceText, open, revealSlug);
}

/** Render every combination block, opening those whose index is in `open`. */
function renderAllBlocks(attempt: Attempt, open: Set<number>): string {
  return attempt.combinations.map((_, i) => renderCombinationBlock(attempt, i, open.has(i))).join("\n");
}

function parseOpenParam(raw: string | null): Set<number> {
  return new Set((raw ?? "").split(",").filter(Boolean).map((x) => parseInt(x, 10)).filter((n) => !Number.isNaN(n)));
}

export async function handleAttemptRoute(req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  // POST /attempts — Create new attempt
  if (method === "POST" && path === "/attempts") {
    const formData = await req.formData();
    const sourceText = ((formData.get("sourceText") as string) ?? "").trim();
    const wordListId = (formData.get("wordListId") as string) ?? "";

    if (!sourceText || !wordListId) {
      return html("<p>Kaynak metin ve kelime listesi gereklidir.</p>", 400);
    }
    if ([...sourceText].filter((ch) => LETTER_RE.test(ch)).length < 2) {
      return html("<p>Metinde en az iki harf olmalı.</p>", 400);
    }
    if (!getWordList(wordListId)) {
      return html("<p>Bilinmeyen kelime listesi.</p>", 400);
    }

    // Load current mapping for snapshot
    const currentMapping = getMappings(wordListId);

    // The same text again: go on with the one that is still untouched.
    const untouched = listAttempts().find((a) =>
      a.sourceText === sourceText && a.wordListId === wordListId
      && a.combinations.every((words, ci) => words.length === 0 && getBans(a, ci).length === 0)
      && JSON.stringify(a.mappingSnapshot) === JSON.stringify(currentMapping.pairs));

    const attempt = untouched ?? createAttempt({
      sourceText,
      wordListId,
      mappingSnapshot: currentMapping.pairs,
      mappingVersion: currentMapping.version,
    });

    const location = `/attempts/${encodeURIComponent(attempt.id)}${untouched ? "?devam=1" : ""}`;
    // A plain form post, when the script hasn't loaded (yet).
    if (!req.headers.has("HX-Request") && req.headers.get("Accept")?.includes("text/html")) {
      return new Response(null, { status: 303, headers: { Location: location } });
    }
    return new Response("", {
      status: 204,
      headers: { "HX-Redirect": location },
    });
  }

  // POST /attempts/:id/choose — Add a word to a combination
  const chooseMatch = path.match(/^\/attempts\/([^/]+)\/choose$/);
  if (method === "POST" && chooseMatch) {
    const id = decodeURIComponent(chooseMatch[1]);
    const formData = await req.formData();
    const raw = ((formData.get("word") ?? formData.get("q") ?? "") as string).trim().toLocaleLowerCase("tr-TR"); // q: Enter in the search field
    const ci = parseInt((formData.get("ci") as string) ?? "0", 10);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const words = raw.split(/\s+/).filter(Boolean);
    // fits: pressed before the last change was on the page; its letters may be gone by now.
    const mapping = buildMappingNormalizer(attempt.mappingSnapshot);
    const tooLate = formData.has("fits")
      && overflowingWords(attempt.sourceText, [...(attempt.combinations[ci] ?? []), ...words], mapping).length > 0;
    if (words.length === 0 || tooLate) {
      return html(renderCombinationBlock(attempt, ci));
    }

    const combinations = attempt.combinations.map((c) => [...c]);
    if (ci >= 0 && ci < combinations.length) {
      combinations[ci].push(...words);
    }
    const updated = updateAttempt(id, { combinations });

    return html(renderCombinationBlock(updated, ci));
  }

  // DELETE /attempts/:id/chosen/:index?ci= — Remove word at index from a combination
  const removeChosenMatch = path.match(/^\/attempts\/([^/]+)\/chosen\/(\d+)$/);
  if (method === "DELETE" && removeChosenMatch) {
    const id = decodeURIComponent(removeChosenMatch[1]);
    const index = parseInt(removeChosenMatch[2], 10);
    const ci = parseInt(url.searchParams.get("ci") ?? "0", 10);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const combinations = attempt.combinations.map((c) => [...c]);
    if (ci >= 0 && ci < combinations.length) {
      if (index >= 0 && index < combinations[ci].length) {
        combinations[ci].splice(index, 1);
      }
    }
    const updated = updateAttempt(id, { combinations });

    return html(renderCombinationBlock(updated, ci));
  }

  // PUT /attempts/:id/chosen — Reorder chosen words in a combination
  const reorderMatch = path.match(/^\/attempts\/([^/]+)\/chosen$/);
  if (method === "PUT" && reorderMatch) {
    const id = decodeURIComponent(reorderMatch[1]);
    const formData = await req.formData();
    const ci = parseInt((formData.get("ci") as string) ?? "0", 10);

    // Collect the reordered words from form
    const words: string[] = [];
    let i = 0;
    while (formData.has(`word_${i}`)) {
      words.push(formData.get(`word_${i}`) as string);
      i++;
    }
    // Fallback: try "word[]"
    if (words.length === 0) {
      const allWords = formData.getAll("word");
      for (const w of allWords) {
        words.push(w as string);
      }
    }

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const combinations = attempt.combinations.map((c) => [...c]);
    if (ci >= 0 && ci < combinations.length) {
      combinations[ci] = words;
    }
    const updated = updateAttempt(id, { combinations });

    return html(renderCombinationBlock(updated, ci));
  }

  // GET /attempts/:id/suggestions?q=&page=&group=&ci= — Suggestions fragment
  const suggestionsMatch = path.match(/^\/attempts\/([^/]+)\/suggestions$/);
  if (method === "GET" && suggestionsMatch) {
    const id = decodeURIComponent(suggestionsMatch[1]);
    const query = url.searchParams.get("q") ?? "";
    const page = parseInt(url.searchParams.get("page") ?? "1", 10);
    const ci = parseInt(url.searchParams.get("ci") ?? "0", 10);
    const groupFilter = url.searchParams.get("group")
      ? parseInt(url.searchParams.get("group")!, 10)
      : null;

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const { remainingPool, allResults, starters, familiarity, inflected } = computeWorkspaceData(attempt, ci);
    let remainingLetterCount = 0;
    for (const count of remainingPool.values()) remainingLetterCount += count;

    // Filter by query
    const filtered = filterByQuery(allResults, query);

    // Group
    const grouped = groupByLetterCount(filtered);

    // Compute totals before pagination
    const totalByGroup = new Map<number, number>();
    for (const [lc, arr] of grouped) {
      totalByGroup.set(lc, arr.length);
    }

    if (groupFilter !== null && url.searchParams.has("ekli")) {
      const group = inflected(query.trim()).filter((f) => f.word.length === groupFilter);
      const start = INFLECTED_COUNT + (page - 2) * PAGE_SIZE;
      const chips = group.slice(start, start + PAGE_SIZE).map((f) => wordChipForm(f.word, attempt.id, ci, groupFilter === remainingLetterCount));
      return html(chips.join("") + moreInflected(attempt.id, ci, query, groupFilter, page + 1, group.length - start - PAGE_SIZE));
    }

    // If requesting a specific group for "load more", return just those extra items
    if (groupFilter !== null) {
      const group = grouped.get(groupFilter) ?? [];
      const groupResults = query ? group : orderGroup(group, familiarity);
      const start = (page - 1) * PAGE_SIZE;
      const pageResults = groupResults.slice(start, start + PAGE_SIZE);
      const isCompleteGroup = remainingLetterCount > 0 && groupFilter === remainingLetterCount;
      // Return just the word chips for appending
      const wordChips = pageResults.map((r) => wordChipForm(r.word, attempt.id, ci, isCompleteGroup, r.rare)).join("");

      const hasMore = start + PAGE_SIZE < groupResults.length;
      const loadMore = hasMore
        ? `<button class="btn btn-load-more"
  hx-get="/attempts/${encodeURIComponent(attempt.id)}/suggestions?q=${encodeURIComponent(query)}&page=${page + 1}&group=${groupFilter}&ci=${ci}"
  hx-swap="outerHTML">Daha fazla göster (${groupResults.length - start - PAGE_SIZE})</button>`
        : "";

      return html(wordChips + loadMore);
    }

    const forms = inflected(query.trim());
    // Paginate each group
    const paginated = new Map<number, DAWGResult[]>();
    for (const [lc, arr] of grouped) {
      paginated.set(lc, (query ? arr : orderGroup(arr, familiarity)).slice(0, PAGE_SIZE));
    }

    return html(suggestionsResults(paginated, query, page, attempt.id, totalByGroup, ci, remainingLetterCount, query ? [] : starters, lackingLetters(remainingPool, query, buildMappingNormalizer(attempt.mappingSnapshot)), groupInflected(forms))
      + wordCount(ci, allResults.length + (query ? inflected() : forms).length, query ? filtered.length + forms.length : null, true));
  }

  // GET /attempts/:id/swaps?ci=&i= — words that fit where chosen word `i` is
  const swapsMatch = path.match(/^\/attempts\/([^/]+)\/swaps$/);
  if (method === "GET" && swapsMatch) {
    const attempt = getAttempt(decodeURIComponent(swapsMatch[1]));
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }
    const ci = parseInt(url.searchParams.get("ci") ?? "0", 10);
    const i = parseInt(url.searchParams.get("i") ?? "", 10);
    const word = attempt.combinations[ci]?.[i];
    if (word === undefined) return html("<p>Geçersiz kelime.</p>", 400);
    const without = { ...attempt, combinations: attempt.combinations.map((c, n) => (n === ci ? c.toSpliced(i, 1) : c)) };
    const { allResults, fill, familiarity, formsBeside } = computeWorkspaceData(without, ci, true, false);
    const forms = formsBeside(word).slice(0, SWAP_FORM_COUNT);
    // Another word that doesn't fit rules out every full solution.
    const stuck = overflowingWords(attempt.sourceText, without.combinations[ci], buildMappingNormalizer(attempt.mappingSnapshot)).length > 0;
    const solving = new Set(stuck ? [] : fill?.solutions.flatMap((s) => s.slots.flatMap((slot) => slot.words)));
    // Short words are the best known ones, but rarely what a longer one is swapped for.
    const appeal = (r: DAWGResult) => familiarity(r.word) + r.letterCount - (r.word.includes(" ") ? 5 : 0);
    const fitting = allResults
      .filter((r) => r.word !== word && r.word.length > 1 && !forms.some((f) => f.word === r.word))
      .sort((a, b) => Number(solving.has(b.word)) - Number(solving.has(a.word)) || appeal(b) - appeal(a));
    return html(swapWords(word, fitting.slice(0, SWAP_COUNT).map((r) => ({ word: r.word, solves: solving.has(r.word) })), forms.map((f) => ({ word: f.word, solves: solving.has(f.word) || (f.completes && !stuck) }))));
  }

  // GET /attempts/:id/fill?ci= — Tamamla (full-anagram) section fragment
  const fillMatch = path.match(/^\/attempts\/([^/]+)\/fill$/);
  if (method === "GET" && fillMatch) {
    const id = decodeURIComponent(fillMatch[1]);
    const ci = parseInt(url.searchParams.get("ci") ?? "0", 10);
    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }
    if (!Number.isInteger(ci) || ci < 0 || ci >= attempt.combinations.length) {
      return html("<p>Geçersiz kombinasyon.</p>", 400);
    }
    const { remainingPool, fill, bannedWords, endings } = computeWorkspaceData(attempt, ci, true);
    const over = overflowingWords(attempt.sourceText, attempt.combinations[ci], buildMappingNormalizer(attempt.mappingSnapshot));
    return html(fillSection(fill, remainingPool, attempt.combinations[ci], attempt.id, ci, { over, banned: bannedWords, endings: endings() }));
  }

  // POST /attempts/:id/ban (word, ci) — ban a word from one combination
  // DELETE /attempts/:id/ban?word=&ci= — unban it
  // Bans are per combination, so only that block is re-rendered.
  const banMatch = path.match(/^\/attempts\/([^/]+)\/ban$/);
  if ((method === "POST" || method === "DELETE") && banMatch) {
    const id = decodeURIComponent(banMatch[1]);
    const params = method === "POST" ? await req.formData() : url.searchParams;
    const word = ((params.get("word") as string | null) ?? "").trim().toLocaleLowerCase("tr-TR");
    const ci = parseInt((params.get("ci") as string | null) ?? "0", 10);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }
    if (!Number.isInteger(ci) || ci < 0 || ci >= attempt.combinations.length) {
      return html("<p>Geçersiz kombinasyon.</p>", 400);
    }
    if (!word) return html(renderCombinationBlock(attempt, ci));

    const bans = withBans(attempt, ci, (current) =>
      method === "POST" ? [...current, word] : current.filter((w) => w !== word),
    );
    const updated = updateAttempt(id, { bans });
    return html(renderCombinationBlock(updated, ci));
  }

  // POST /attempts/:id/hide (word, open) — hide a word for this word list
  // DELETE /attempts/:id/hide?word=&open= — unhide it
  // Both re-render all blocks, since hidden words affect every combination.
  const hideMatch = path.match(/^\/attempts\/([^/]+)\/hide$/);
  if ((method === "POST" || method === "DELETE") && hideMatch) {
    const id = decodeURIComponent(hideMatch[1]);
    let word: string;
    let open: Set<number>;
    if (method === "POST") {
      const formData = await req.formData();
      word = (formData.get("word") as string) ?? "";
      open = parseOpenParam(formData.get("open") as string | null);
    } else {
      word = url.searchParams.get("word") ?? "";
      open = parseOpenParam(url.searchParams.get("open"));
    }

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }
    if (method === "POST") hideWord(attempt.wordListId, word);
    else unhideWord(attempt.wordListId, word);

    return html(renderAllBlocks(attempt, open));
  }

  // POST /attempts/:id/combinations — Add a new empty combination
  const addCombinationMatch = path.match(/^\/attempts\/([^/]+)\/combinations$/);
  if (method === "POST" && addCombinationMatch) {
    const id = decodeURIComponent(addCombinationMatch[1]);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const combinations = [...attempt.combinations, []];
    const updated = updateAttempt(id, { combinations });

    const newCi = updated.combinations.length - 1;
    return html(renderCombinationBlock(updated, newCi));
  }

  // DELETE /attempts/:id/combinations/:ci — Remove a combination
  const deleteCombinationMatch = path.match(/^\/attempts\/([^/]+)\/combinations\/(\d+)$/);
  if (method === "DELETE" && deleteCombinationMatch) {
    const id = decodeURIComponent(deleteCombinationMatch[1]);
    const ci = parseInt(deleteCombinationMatch[2], 10);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    // Must keep at least 1 combination
    if (attempt.combinations.length <= 1) {
      return html("<p>En az bir kombinasyon olmalıdır.</p>", 400);
    }

    const combinations = [...attempt.combinations];
    const bans = attempt.combinations.map((_, i) => getBans(attempt, i));
    if (ci >= 0 && ci < combinations.length) {
      combinations.splice(ci, 1);
      bans.splice(ci, 1);
    }
    const updated = updateAttempt(id, { combinations, bans });

    // Return ALL remaining combination blocks (handles index shifting)
    const blocks = updated.combinations.map((_, i) => renderCombinationBlock(updated, i, true)).join("\n");
    return html(blocks);
  }

  // POST /attempts/:id/refresh-mapping — Refresh mapping snapshot
  const refreshMatch = path.match(/^\/attempts\/([^/]+)\/refresh-mapping$/);
  if (method === "POST" && refreshMatch) {
    const id = decodeURIComponent(refreshMatch[1]);

    const attempt = getAttempt(id);
    if (!attempt) {
      return html("<p>Deneme bulunamadı.</p>", 404);
    }

    const currentMapping = getMappings(attempt.wordListId);
    const updated = updateAttempt(id, {
      mappingSnapshot: currentMapping.pairs,
      mappingVersion: currentMapping.version,
    });

    const remainingPools: Map<string, number>[] = [];
    const suggestionsPerCombination: SuggestionsData[] = [];
    for (let i = 0; i < updated.combinations.length; i++) {
      const data = computeWorkspaceData(updated, i);
      remainingPools.push(data.remainingPool);
      suggestionsPerCombination.push(computeSuggestionsData(data));
    }

    const wordList = getWordList(updated.wordListId);
    const wordListName = wordList ? wordList.name : "Bilinmeyen liste";

    const revealSlugs = updated.combinations.map((words) => lookupRevealSlug(updated.id, words));
    return html(workspaceContent(updated, remainingPools, wordListName, false, suggestionsPerCombination, revealSlugs));
  }

  // DELETE /attempts/:id — Delete an attempt
  const deleteMatch = path.match(/^\/attempts\/([^/]+)$/);
  if (method === "DELETE" && deleteMatch) {
    const id = decodeURIComponent(deleteMatch[1]);
    deleteAttempt(id);

    return new Response("", {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "HX-Redirect": "/",
      },
    });
  }

  return null;
}
