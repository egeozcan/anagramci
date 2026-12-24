import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DAWG } from "../dawg";
import { buildLexicon } from "../suffixes";
import type { Lexicon } from "../suffixes";

interface WordListEntry {
  id: string;
  name: string;
  words: string[];
  dawg: DAWG;
  wordCount: number;
  /** Is it exactly a word of the list? To the DAWG "kanunu" is one too, because of "kan unu". */
  has(word: string): boolean;
  signals: WordSignals;
  /** Which words take which endings; a list without one gets no inflected suggestions. */
  lexicon?: Lexicon;
}

export interface WordSignals {
  /** How likely a reader knows the word; 0 when the list says nothing about it. */
  familiarity(word: string): number;
  /** How good a word is to start a long anagram with; 0 when it isn't. */
  starter(word: string): number;
}

/**
 * The list has no word frequencies, but a word that others are built on
 * ("deniz" → denizci, deniz feneri) is usually a common one. For a starting
 * word, that is weighed by how rare its letters are: those are the ones to
 * use up first.
 */
export function wordSignals(words: string[]): WordSignals {
  const all = new Set(words);
  const family = new Map<string, number>();
  const letters = new Map<string, number>();
  let letterTotal = 0;
  const add = (map: Map<string, number>, key: string, by: number) => map.set(key, (map.get(key) ?? 0) + by);
  for (const word of all) {
    const chars = [...word];
    let prefix = "";
    for (let i = 0; i < chars.length - 1; i++) {
      prefix += chars[i];
      if (i >= 2 && all.has(prefix)) add(family, prefix, 1);
    }
    if (word.includes(" ")) for (const part of word.split(" ")) add(family, part, 2);
    for (const ch of chars) add(letters, ch, 1);
    letterTotal += chars.length;
  }
  // A phrase is as familiar as its least familiar word.
  const familiarity = (word: string) =>
    Math.min(...word.split(" ").map((part) => Math.log2(1 + (family.get(part) ?? 0))));
  const starter = (word: string) => {
    const chars = [...word];
    if (chars.length < 4 || chars.length > 8 || word.includes(" ")) return 0;
    const rarity = chars.reduce((sum, ch) => sum - Math.log2((letters.get(ch) ?? 1) / letterTotal), 0) / chars.length;
    return familiarity(word) * rarity;
  };
  return { familiarity, starter };
}

const store = new Map<string, WordListEntry>();

/**
 * Load all `.txt` word list files from the given directory.
 * Each file becomes a word list entry keyed by filename (without extension).
 * Lines are trimmed; empty lines are skipped. Original casing is preserved
 * for display, but the DAWG receives lowercased words (Turkish locale).
 * `lexiconDir` may hold a file of the same name about the words' endings.
 */
export async function loadWordLists(dir: string, lexiconDir = "lexicon"): Promise<void> {
  const files = await readdir(dir);
  const txtFiles = files.filter((f) => f.endsWith(".txt")).sort();

  for (const file of txtFiles) {
    const id = file.replace(/\.txt$/, "");
    const filePath = join(dir, file);
    const content = await Bun.file(filePath).text();
    const lines = content.split("\n");
    const words: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length > 0) {
        words.push(trimmed);
      }
    }

    const lowercasedWords = words.map((w) => w.toLocaleLowerCase("tr-TR"));
    const dawg = new DAWG(lowercasedWords);
    const exact = new Set(lowercasedWords);
    const has = (word: string) => exact.has(word);

    const lexiconFile = Bun.file(join(lexiconDir, file));

    store.set(id, {
      id,
      name: id,
      words,
      dawg,
      wordCount: words.length,
      has,
      signals: wordSignals(lowercasedWords),
      lexicon: (await lexiconFile.exists()) ? buildLexicon(await lexiconFile.text(), has) : undefined,
    });
  }
}

/**
 * Return metadata for all loaded word lists.
 */
export function listWordLists(): { id: string; name: string; wordCount: number }[] {
  return [...store.values()].map(({ id, name, wordCount }) => ({
    id,
    name,
    wordCount,
  }));
}

/**
 * Get a loaded word list by ID, or null if not found.
 */
export function getWordList(id: string): WordListEntry | null {
  return store.get(id) ?? null;
}

export interface LetterUsage {
  count: number;
  examples: string[];
}

/** How many words of a list contain `letter`, with a few short ones to show. */
export function letterUsage(id: string, letter: string): LetterUsage {
  const l = letter.toLocaleLowerCase("tr-TR");
  const words = (store.get(id)?.words ?? []).filter((w) => w.toLocaleLowerCase("tr-TR").includes(l));
  const short = words.filter((w) => w.length >= 3 && w.length <= 5 && !w.includes(" "));
  const step = Math.max(1, Math.floor(short.length / 3));
  return { count: words.length, examples: [0, 1, 2].map((i) => short[i * step]).filter(Boolean) };
}
