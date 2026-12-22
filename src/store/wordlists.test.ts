import { describe, expect, test } from "bun:test";
import { loadWordLists, getWordList, listWordLists, wordSignals } from "./wordlists";

describe("Word List Store", () => {
  test("loads word lists from directory", async () => {
    await loadWordLists("word-lists");
    const lists = listWordLists();
    expect(lists.length).toBeGreaterThan(0);
    expect(lists[0].id).toBe("turkce_kelime_listesi");
    expect(lists[0].name).toBe("turkce_kelime_listesi");
    expect(lists[0].wordCount).toBeGreaterThan(70000);
  });

  test("getWordList returns a loaded word list with DAWG", async () => {
    await loadWordLists("word-lists");
    const wl = getWordList("turkce_kelime_listesi");
    expect(wl).not.toBeNull();
    expect(wl!.dawg).toBeDefined();
    expect(wl!.dawg.contains("araba")).toBe(true);
  });

  test("getWordList returns null for unknown list", async () => {
    const wl = getWordList("nonexistent");
    expect(wl).toBeNull();
  });
});

test("wordSignals: words others are built on are familiar; rarer letters make better starters", () => {
  const { familiarity, starter } = wordSignals(["deniz", "denizci", "deniz feneri", "kala", "kalay", "kalas", "jant", "jantlı", "jantsız", "açabilmek"]);
  expect(familiarity("açabilmek")).toBe(0);
  expect(familiarity("deniz")).toBeGreaterThan(familiarity("fener"));
  expect(familiarity("deniz kala")).toBe(Math.min(familiarity("deniz"), familiarity("kala")));
  expect(starter("jant")).toBeGreaterThan(starter("kala"));
});
