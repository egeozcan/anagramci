import type { Attempt } from "../store/attempts";
import type { MappingData } from "../store/mappings";
import type { DAWGResult } from "../dawg";
import type { FillResult, FillSolution } from "../fill";
import { highlights } from "../fill";
import type { EndingChoice } from "../inflections";
import { buildMappingNormalizer, charOverflowMasks, computeCharMapping, computeRemainingPool, LETTER_RE, overflowingWords } from "../anagram";
import { buildPuzzle, isPuzzle } from "../reveal-puzzle";
/** attemptId + exact words → slug of an existing reveal of them, or null. */
export type RevealSlugLookup = (attemptId: string, words: string[]) => string | null;
import { revealBadge, revealCta, revealMark } from "./reveal";

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---------------------------------------------------------------------------
// Home page
// ---------------------------------------------------------------------------

interface WordListMeta {
  id: string;
  name: string;
  wordCount: number;
}

const HERO_WORDS = ["EREN", "MÜZİK"];
const HERO_FROM = [1, 6, 7, 8, 4, 5, 0, 3, 2]; // positions in ZEKİ MÜREN
/** Never use a gallery seed here or in the hero: it would give a puzzle away (tested). */
const EXAMPLES = ["yaz tatili", "safranbolu", "sabahattin ali"];

/** Word lists are named after their files; show a readable name instead. */
export function wordListLabel(name: string): string {
  const text = name.replace(/_/g, " ").replace(/^turkce\b/i, "türkçe");
  return text.charAt(0).toLocaleUpperCase("tr-TR") + text.slice(1);
}

export function homePageContent(
  attempts: Attempt[],
  wordLists: WordListMeta[],
  mappingsByList: Map<string, MappingData>,
  revealSlugOf: RevealSlugLookup = () => null,
): string {
  const showListName = wordLists.length > 1;
  const attemptCards = attempts.length > 0
    ? attempts.map((a) => {
        const wl = wordLists.find((w) => w.id === a.wordListId);
        const wordListName = escapeHtml(wl ? wordListLabel(wl.name) : "Bilinmeyen liste");
        const date = new Date(a.updatedAt).toLocaleDateString("tr-TR", {
          day: "numeric",
          month: "long",
          hour: "2-digit",
          minute: "2-digit",
        });
        const mapping = mappingsByList.get(a.wordListId);
        const mappingPairs = mapping ? mapping.pairs : [];
        const normalizer = buildMappingNormalizer(mappingPairs);
        // Reveal badges go next to (not inside) the card link: no nested <a>.
        const revealSlugs = a.combinations
          .map((words) => revealSlugOf(a.id, words))
          .filter((s): s is string => s !== null);

        const chosenPreview = a.combinations.some(c => c.length > 0)
          ? a.combinations.filter((words) => words.length > 0).map((words) => {
              const masks = charOverflowMasks(a.sourceText, words, normalizer);
              const wordsHtml = words.map((w, i) => {
                const mask = masks[i];
                if (!mask || !mask.some(Boolean)) return escapeHtml(w);
                const chars = [...w];
                let html = "";
                let inOverflow = false;
                for (let c = 0; c < chars.length; c++) {
                  const over = mask[c];
                  if (over && !inOverflow) { html += `<span class="chosen-phrase-overflow">`; inOverflow = true; }
                  if (!over && inOverflow) { html += `</span>`; inOverflow = false; }
                  html += escapeHtml(chars[c]);
                }
                if (inOverflow) html += `</span>`;
                return html;
              }).join(" ");
              const hasOverflow = masks.some(m => m.some(Boolean));
              const remaining = computeRemainingPool(a.sourceText, words, normalizer);
              const hasUnused = remaining.size > 0;
              if (!hasOverflow && !hasUnused) {
                const letters = (t: string) => [...t.toLocaleLowerCase("tr-TR")].filter((ch) => LETTER_RE.test(ch)).join("");
                // Same letters in the same order: only re-spaced.
                if (letters(words.join("")) === letters(a.sourceText)) return `<span class="attempt-combo">${wordsHtml}</span>`;
                return `<span class="attempt-combo attempt-combo--perfect">${wordsHtml}</span>`;
              }
              if (hasUnused) {
                const count = [...remaining.values()].reduce((x, y) => x + y, 0);
                const letters = [...remaining.entries()]
                  .sort((a, b) => a[0].localeCompare(b[0], "tr-TR"))
                  .flatMap(([ch, count]) => Array(count).fill(ch))
                  .join(" ");
                return `<span class="attempt-combo">${wordsHtml}<span class="attempt-combo-remaining"> (${count > 12 ? `${count} harf kaldı` : `kalan: ${escapeHtml(letters)}`})</span></span>`;
              }
              return `<span class="attempt-combo">${wordsHtml}</span>`;
            }).join("")
          : "Henüz kelime seçilmedi";

        return `<div class="attempt-card">
  <a href="/attempts/${encodeURIComponent(a.id)}" class="attempt-card-link">
    <div class="attempt-source">${escapeHtml(a.sourceText)}</div>
    <div class="attempt-preview">${chosenPreview}</div>
    <div class="attempt-meta">${date}${showListName ? `, ${wordListName}` : ""}</div>
  </a>
  ${revealSlugs.map((slug) => revealBadge(slug)).join("")}
  <button class="btn btn-quiet btn-sm"
    hx-delete="/attempts/${encodeURIComponent(a.id)}"
    hx-target="closest .attempt-card"
    hx-swap="outerHTML"
    aria-label="Sil: ${escapeHtml(a.sourceText)}"
    hx-confirm="“${escapeHtml(a.sourceText)}” denemesi ve bütün kombinasyonları silinsin mi?">Sil</button>
</div>`;
      }).join("\n")
    : "";

  const wordListOptions = wordLists
    .map((wl) => `<option value="${escapeHtml(wl.id)}">${escapeHtml(wordListLabel(wl.name))} (${wl.wordCount.toLocaleString("tr-TR")} kelime)</option>`)
    .join("\n");

  // With a single list there is nothing to choose.
  const only = wordLists.length === 1 ? wordLists[0] : null;
  const listField = only
    ? `<input type="hidden" name="wordListId" value="${escapeHtml(only.id)}">`
    : `<div class="form-group">
      <label for="wordListId">Kelime listesi</label>
      <select id="wordListId" name="wordListId" required>
        ${wordListOptions}
      </select>
    </div>`;

  // Hero demo: these tiles start out spelling HERO_SOURCE and fly into
  // HERO_WORDS (app.js); data-from is each tile's index in the source.
  let hi = 0;
  const heroTiles = HERO_WORDS.map((w) => `<span class="tile-word">${[...w]
    .map((ch) => `<span class="stone" data-from="${HERO_FROM[hi++]}">${ch}</span>`)
    .join("")}</span>`).join("");

  return `<section class="new-attempt board${attempts.length > 0 ? " new-attempt--returning" : ""}">
  <h1>Harfler aynı, söz bambaşka.</h1>
  <div class="tile-row hero-tiles" id="hero-tiles" aria-hidden="true">${heroTiles}</div>
  <p class="hero-caption" id="hero-caption">“zeki müren” yazınca “eren müzik” de çıkar.</p>
  <form method="post" action="/attempts" hx-post="/attempts" hx-target=".attempts-list" hx-swap="innerHTML" hx-disabled-elt="find button[type=submit]" class="new-attempt-form">
    <div class="form-group">
      <label for="sourceText">Anagramını aradığın metin</label>
      <div class="new-attempt-row">
        <input type="text" id="sourceText" name="sourceText" required aria-describedby="source-error"
          placeholder="Bir isim, bir dize, bir atasözü" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button type="submit" class="btn">Harfleri diz</button>
      </div>
      <p class="field-error" id="source-error" role="alert"></p>
    </div>
    ${listField}
    <div class="examples"><span>Örnek dene:</span>
      ${EXAMPLES.map((t) => `<button type="button" class="example" data-example="${t}">${t}</button>`).join("\n      ")}
    </div>
  </form>
</section>

<section class="attempts-list" aria-labelledby="attempts-title">
  <div class="section-head"><h2 id="attempts-title">Denemeler</h2>${attempts.length > 0 ? `<span class="section-note">${attempts.length} deneme</span>` : ""}${
    attempts.length >= 8 ? `<input type="search" id="attempt-filter" placeholder="Denemelerde ara" aria-label="Denemelerde ara" autocomplete="off">` : ""
  }</div>
  ${attempts.length > 0 ? `<div class="attempt-items">${attemptCards}</div>\n  <p class="empty-state attempts-none" role="status" hidden></p>` : `<p class="empty-state">Henüz deneme yok. Yukarıya bir metin yaz, denemen burada saklansın.</p>`}
</section>`;
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export function workspaceContent(
  attempt: Attempt,
  remainingPools: Map<string, number>[],
  wordListName: string,
  mappingStale: boolean,
  suggestionsPerCombination: SuggestionsData[] = [],
  revealSlugs: (string | null)[] = [],
): string {
  const staleWarning = mappingStale
    ? `<div class="mapping-stale-warning">
  <span>Harf eşleşmeleri ayarlarda değişti. Bu deneme eskilerini kullanıyor.</span>
  <button class="btn btn-warning btn-sm"
    hx-post="/attempts/${encodeURIComponent(attempt.id)}/refresh-mapping"
    hx-target=".workspace"
    hx-swap="innerHTML">Yeni eşleşmeleri kullan</button>
</div>`
    : "";

  const combinationBlocks = attempt.combinations.map((chosenWords, ci) =>
    combinationBlock(ci, chosenWords, remainingPools[ci], attempt.id, suggestionsPerCombination[ci], attempt.mappingSnapshot, attempt.sourceText, ci === 0, revealSlugs[ci] ?? null),
  ).join("\n");

  const letterCount = [...attempt.sourceText].filter((ch) => LETTER_RE.test(ch)).length;
  return `<header class="workspace-header">
  <a class="back-link" href="/">Bütün denemeler</a>
  <h1 class="workspace-source${letterCount > 45 ? " workspace-source--long" : ""}">${escapeHtml(attempt.sourceText)}</h1>
  <p class="workspace-meta">${letterCount} harf, ${escapeHtml(wordListLabel(wordListName))} ile</p>
  ${staleWarning}
</header>
<div class="combinations-container">
  ${combinationBlocks}
</div>
<button class="btn btn-secondary btn-add-combination"
  hx-post="/attempts/${encodeURIComponent(attempt.id)}/combinations"
  hx-target=".combinations-container"
  hx-swap="beforeend">Yeni kombinasyon ekle</button>`;
}

// ---------------------------------------------------------------------------
// Combination block
// ---------------------------------------------------------------------------

/** Inflected words by length: the first few, and how many there are. */
export type InflectedGroups = Map<number, { words: string[]; total: number }>;

export interface SuggestionsData {
  results: Map<number, DAWGResult[]>;
  totalByGroup: Map<number, number>;
  hiddenWords?: string[];
  /** Words banned for this combination only. */
  bannedWords?: string[];
  /** Chosen words missing from the word list. */
  unknownWords?: string[];
  /** Good first words when the source is long. */
  starters?: string[];
  inflected?: InflectedGroups;
  /** Other forms of the chosen words. */
  endings?: EndingChoice[];
  /** Tamamla solutions; undefined renders a lazy-loading placeholder. */
  fill?: FillResult;
  /** A reveal with the chosen words in another order. */
  reorderedSlug?: string | null;
}

/** The state of a combination in words: complete, or how many letters are off. */
function combinationStatus(perfect: boolean, moved: boolean, over: number, remaining: number): string {
  if (perfect && !moved) return `<span class="combination-status">Sıra aynı</span>`;
  if (perfect) return `<span class="combination-status combination-status--perfect">Tam anagram</span>`;
  if (over > 0) return `<span class="combination-status combination-status--over">${over} harf fazla${remaining > 0 ? `, ${remaining} harf kaldı` : ""}</span>`;
  return `<span class="combination-status">${remaining} harf kaldı</span>`;
}

export function combinationBlock(
  ci: number,
  chosenWords: string[],
  remainingPool: Map<string, number>,
  attemptId: string,
  suggestions: SuggestionsData = { results: new Map(), totalByGroup: new Map() },
  mappingPairs: [string, string][] = [],
  sourceText: string = "",
  open: boolean = false,
  revealSlug: string | null = null,
): string {
  let remainingLetterCount = 0;
  for (const count of remainingPool.values()) remainingLetterCount += count;

  // Always rendered; CSS hides it while the block is the only one.
  const deleteBtn = `<button class="btn btn-quiet btn-sm btn-delete-combination"
    hx-delete="/attempts/${encodeURIComponent(attemptId)}/combinations/${ci}"
    hx-target=".combinations-container"
    hx-swap="innerHTML"${chosenWords.length > 0 ? `
    hx-confirm="“${escapeHtml(chosenWords.join(" "))}” kombinasyonu silinsin mi?"` : ""}
    aria-label="${ci + 1}. kombinasyonu sil">Sil</button>`;

  const mappingJson = escapeHtml(JSON.stringify(mappingPairs));
  const normalizer = buildMappingNormalizer(mappingPairs);

  let summaryPreview = `<span class="combination-preview combination-preview--empty">Henüz kelime seçilmedi</span>`;
  let mark = "";
  let done = "";
  let cta = "";
  let reordered = "";
  if (chosenWords.length > 0) {
    const { charMap, overflowIdxs, sourceOnlyIdxs } = computeCharMapping(sourceText, chosenWords, normalizer);
    const hasOverflow = overflowIdxs.size > 0;
    const isPerfect = !hasOverflow && remainingPool.size === 0;
    // Displacement: sum of |chosen_index - source_index| for mapped chars.
    let displacement = 0;
    for (const [c, s] of charMap) displacement += Math.abs(c - s);
    if (isPerfect && (displacement > 0 || revealSlug) && isPuzzle(buildPuzzle({ sourceText, words: chosenWords, mappingPairs }))) {
      // Showcasing uses the reveal builder's (stricter) perfect check.
      mark = revealMark(attemptId, ci, revealSlug);
      cta = revealCta(attemptId, ci, revealSlug);
      if (!revealSlug && suggestions.reorderedSlug) {
        reordered = `<p class="done-reordered">Bu kelimeler başka sırayla <a href="/r/${encodeURIComponent(suggestions.reorderedSlug)}">vitrinde</a>.</p>`;
      }
    }
    if (isPerfect) done = completedPanel(chosenWords, sourceText, displacement, ci, reordered, cta + fillSection(suggestions.fill, remainingPool, chosenWords, attemptId, ci), attemptId);
    const perfectClass = isPerfect ? " combination-preview--perfect" : "";

    // Serialize mapping data
    const mapStr = [...charMap.entries()].map(([c, s]) => `${c}:${s}`).join(",");
    const overflowStr = [...overflowIdxs].join(",");
    const sourceOnlyStr = [...sourceOnlyIdxs].join(",");

    // Build chosen layer: each letter as an individual span
    let globalIdx = 0;
    const chosenHtml = chosenWords.map((w) => {
      const chars = [...w];
      const spans = chars.map((ch) => {
        if (ch === " ") {
          return '<span class="phrase-gap"> </span>';
        }
        const idx = globalIdx++;
        const isOverflow = overflowIdxs.has(idx);
        const isPunct = !LETTER_RE.test(ch);
        const cls = isOverflow
          ? (isPunct ? "phrase-char phrase-char--punct-overflow" : "phrase-char phrase-char--overflow")
          : "phrase-char";
        return `<span class="${cls}" data-ci="${idx}">${escapeHtml(ch)}</span>`;
      });
      return `<span class="phrase-word">${spans.join("")}</span>`;
    }).join('<span class="phrase-gap"> </span>');

    // Build source layer for position measurement
    const srcChars = [...sourceText.toLocaleLowerCase("tr-TR")];
    let srcIdx = 0;
    const srcParts: string[] = ['<span class="phrase-word">'];
    for (const ch of srcChars) {
      if (ch === " ") {
        srcParts.push('</span><span class="phrase-gap"> </span><span class="phrase-word">');
      } else {
        const isSourceOnly = sourceOnlyIdxs.has(srcIdx);
        const cls = isSourceOnly ? "phrase-char phrase-char--source-only" : "phrase-char";
        srcParts.push(`<span class="${cls}" data-si="${srcIdx}">${escapeHtml(ch)}</span>`);
        srcIdx++;
      }
    }
    const sourceHtml = srcParts.join("") + "</span>";

    let remainingHint = "";
    if (remainingPool.size > 0) {
      const letters = [...remainingPool.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], "tr-TR"))
        .flatMap(([ch, count]) => Array(count).fill(ch))
        .join(" ");
      if (remainingLetterCount <= 12) remainingHint = `<span class="combination-preview-remaining"> kalan: ${escapeHtml(letters)}</span>`;
    }

    summaryPreview = `<span class="combination-preview${perfectClass}" data-char-map="${escapeHtml(mapStr)}" data-overflow="${escapeHtml(overflowStr)}" data-source-only="${escapeHtml(sourceOnlyStr)}">
  <span class="visually-hidden">${escapeHtml(chosenWords.join(" "))}</span><span class="phrase-layer phrase-layer--chosen" aria-hidden="true">${chosenHtml}</span>${remainingHint}
  <span class="phrase-layer phrase-layer--source" aria-hidden="true">${sourceHtml}</span>
</span>${combinationStatus(isPerfect, displacement > 0, overflowIdxs.size, remainingLetterCount)}`;
  }

  const over = overflowingWords(sourceText, chosenWords, normalizer);
  const masks = over.length > 0 ? charOverflowMasks(sourceText, chosenWords, normalizer) : [];
  const overLetters = masks.flatMap((mask, w) => [...chosenWords[w]].filter((_, c) => mask[c]));
  const openAttr = open ? " open" : "";
  const { endings = [], inflected } = suggestions;
  return `<details class="combination-block" id="combination-${ci}" data-mapping="${mappingJson}" data-source-text="${escapeHtml(sourceText)}"${openAttr}>
  <summary class="combination-header">
    <span class="combination-label"><span>(${ci + 1})</span></span>
    ${summaryPreview}
    <span class="combination-fill-preview" aria-hidden="true"></span>
    ${mark}
    ${deleteBtn}
  </summary>
  <div class="combination-panels">
    <h2 class="visually-hidden">${ci + 1}. kombinasyon</h2>
    <div id="reveal-slot-${ci}" class="reveal-slot"></div>
    <div class="combination-side">
    ${chosenWordsPanel(chosenWords, attemptId, ci, suggestions.unknownWords, masks)}
    ${remainingLettersDisplay(remainingPool, ci, chosenWords, overLetters)}
    </div>
    ${done || suggestionsPanel(suggestions.results, "", 1, attemptId, suggestions.totalByGroup, ci, remainingLetterCount, fillSection(suggestions.fill, remainingPool, chosenWords, attemptId, ci, { over, banned: suggestions.bannedWords, endings }), suggestions.hiddenWords ?? [], suggestions.bannedWords ?? [], suggestions.starters, inflected, endingsRow(endings, chosenWords, attemptId, ci))}
  </div>
</details>`;
}

// ---------------------------------------------------------------------------
// Chosen words panel
// ---------------------------------------------------------------------------

export const icon = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON_DOWN = icon("M12 5v14M6 13l6 6 6-6");
const ICON_UP = icon("M12 19V5M6 11l6-6 6 6");
const ICON_HIDE = icon("M4 4l16 16M10 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4 9.5 6a15 15 0 0 1-2.6 3.4M6.5 7.7A14 14 0 0 0 2.5 12c1 2 4.5 6 9.5 6a9.6 9.6 0 0 0 4-.9M10 10.2a2.6 2.6 0 0 0 3.7 3.7");
const ICON_EDIT = icon("M4 20h4L19 9l-4-4L4 16v4z");
const ICON_X = icon("M6 6l12 12M18 6L6 18");

/** Replaces the suggestions once every letter is used: the result, laid out in tiles. */
function completedPanel(words: string[], sourceText: string, displacement: number, ci: number, noteHtml: string, footHtml: string, attemptId: string): string {
  const tiles = words
    .map((w) => `<span class="tile-word">${[...w.toLocaleUpperCase("tr-TR")].map((ch) => `<span class="stone">${escapeHtml(ch)}</span>`).join("")}</span>`)
    .join("");
  const long = words.join("").length > 35;
  // Only re-spaced ("safran bolu"): correct, but nothing to celebrate or puzzle over.
  const moved = displacement > 0;
  return `<div id="suggestions-${ci}" class="panel panel-suggestions panel-done board${moved ? "" : " panel-done--same"}${long ? " panel-done--long" : ""}">
  <h3>${moved ? "Bütün harfler yerinde" : "Harfler hiç yer değiştirmedi"}</h3>
  <div class="tile-row" aria-hidden="true">${tiles}</div>
  ${!moved
    ? "<p>Metin yalnızca farklı bölündü. Gerçek bir anagram için bir kelimeyi çıkarıp başkasını dene.</p>"
    : long ? "" : `<p>“${escapeHtml(sourceText)}” metninden çıktı.</p>`}
  ${noteHtml}
  <div class="done-actions">${footHtml}
    <button type="button" class="btn btn-done-copy btn-copy" data-copy="${escapeHtml(words.join(" "))}">Kopyala</button>
    <button type="button" class="btn btn-done-copy btn-add-combination"
      hx-post="/attempts/${encodeURIComponent(attemptId)}/combinations"
      hx-target=".combinations-container"
      hx-swap="beforeend" title="Bunu saklar, yeni bir kombinasyon açar">Başka çözüm ara</button>
  </div>
</div>`;
}

/** A word with the letters that no longer fit marked, as in the phrase above it. */
function markedWord(word: string, mask: boolean[] = []): string {
  return [...word].map((c, i) => (mask[i] ? `<span class="chosen-phrase-overflow">${escapeHtml(c)}</span>` : escapeHtml(c))).join("");
}

export function chosenWordsPanel(chosenWords: string[], attemptId: string, ci: number = 0, unknownWords: string[] = [], masks: boolean[][] = []): string {
  let wordItems: string;
  // Keeps each arrow in its own column, so repeated presses never land on the other one.
  const moveGap = (arrow: string) => chosenWords.length > 1 ? `<span class="move-gap" aria-hidden="true">${arrow}</span>` : "";
  if (chosenWords.length === 0) {
    wordItems = `<p class="empty-state">Önerilerden bir kelimeye bas.</p>`;
  } else {
    wordItems = `<ol class="chosen-words-list">
${chosenWords
  .map(
    (w, i) => `  <li class="chosen-word-item" draggable="true" data-index="${i}">
    <span class="drag-handle" title="Sürükleyip sırala" aria-hidden="true">⠿</span>
    <span class="chosen-word-text">${markedWord(w, masks[i])}</span>${unknownWords.includes(w) ? `<span class="word-note" title="Bu kelime, kelime listesinde yok">listede yok</span>` : ""}
    ${i > 0 ? `<button type="button" class="btn-icon btn-move-up" title="Yukarı taşı" aria-label="Yukarı taşı: ${escapeHtml(w)}">${ICON_UP}</button>` : moveGap(ICON_UP)}
    ${i < chosenWords.length - 1 ? `<button type="button" class="btn-icon btn-move-down" title="Aşağı taşı" aria-label="Aşağı taşı: ${escapeHtml(w)}">${ICON_DOWN}</button>` : moveGap(ICON_DOWN)}
    <button type="button" class="btn-icon btn-edit-word" title="Düzenle" aria-label="Düzenle: ${escapeHtml(w)}">${ICON_EDIT}</button>
    <button type="button" class="btn-icon btn-remove"
      hx-delete="/attempts/${encodeURIComponent(attemptId)}/chosen/${i}?ci=${ci}"
      hx-target="#combination-${ci}"
      hx-swap="outerHTML"
      title="Çıkar" aria-label="Çıkar: ${escapeHtml(w)}">${ICON_X}</button>
  </li>`,
  )
  .join("\n")}
</ol>`;
  }

  return `<div id="chosen-words-${ci}" class="panel panel-chosen${chosenWords.length > 0 ? " panel-chosen--folded" : ""}${chosenWords.length > 6 ? " panel-chosen--many" : ""}" data-attempt-id="${escapeHtml(attemptId)}" data-ci="${ci}">
  <h3>Seçilen Kelimeler</h3>
  ${chosenWords.length > 0 ? `<button type="button" class="btn-fold-words" aria-expanded="false"><span>Kelimeleri düzenle</span> <span class="fold-count">(${chosenWords.length})</span></button>` : ""}
  ${wordItems}
</div>`;
}

// ---------------------------------------------------------------------------
// Remaining letters display
// ---------------------------------------------------------------------------

/** "e ×2, k" */
function countedLetters(letters: string[]): string {
  const n = (l: string) => letters.filter((x) => x === l).length;
  if (new Set(letters).size > 6) return `${letters.length} harf`; // the marks in the words say which
  return [...new Set(letters)].map((l) => escapeHtml(l) + (n(l) > 1 ? ` ×${n(l)}` : "")).join(", ");
}

export function remainingLettersDisplay(pool: Map<string, number>, ci: number = 0, chosenWords: string[] = [], overLetters: string[] = []): string {
  const overNote = overLetters.length > 0 ? `<p class="over-note">Fazla: ${countedLetters(overLetters)}</p>` : "";
  // Shown on small screens only, where this panel stays pinned above the suggestions.
  const phrase = chosenWords.length > 0 ? `<p class="remaining-phrase">${escapeHtml(chosenWords.join(" "))}</p>` : "";
  if (pool.size === 0) {
    return `<div id="remaining-letters-${ci}" class="panel panel-remaining">
  <h3>Kalan Harfler <span class="remaining-total">(0)</span></h3>
  ${overNote || `<p class="done-note">Bütün harfler kullanıldı.</p>`}
</div>`;
  }

  const sorted = [...pool.entries()].sort((a, b) => a[0].localeCompare(b[0], "tr-TR"));
  let total = 0;
  for (const [, count] of sorted) total += count;

  const chips = sorted
    .map(
      ([letter, count]) =>
        `<span class="letter-chip" data-letter="${escapeHtml(letter)}">${escapeHtml(letter)}<sup${count === 1 ? ' class="visually-hidden"' : ""}>${count}</sup></span>`,
    )
    .join("");

  return `<div id="remaining-letters-${ci}" class="panel panel-remaining">
  <h3>Kalan Harfler <span class="remaining-total">(${total})</span></h3>
  ${phrase}
  ${overNote}
  <div class="letter-chips${sorted.length > 16 ? " letter-chips--many" : ""}">${chips}</div>
</div>`;
}

// ---------------------------------------------------------------------------
// Suggestions panel
// ---------------------------------------------------------------------------

/** "(281)" on the words tab, "(5 / 281)" while searching (which also looks further than the tab does). */
export function wordCount(ci: number, total: number, found: number | null = null, oob = false): string {
  const n = (x: number) => x.toLocaleString("tr-TR");
  return `<span id="word-count-${ci}" class="suggestion-count"${oob ? ' hx-swap-oob="true"' : ""}>(${found === null ? n(total) : found > total ? n(found) : `${n(found)} / ${n(total)}`})</span>`;
}

export function suggestionsPanel(
  results: Map<number, DAWGResult[]>,
  query: string,
  page: number,
  attemptId: string,
  totalByGroup: Map<number, number>,
  ci: number = 0,
  remainingLetterCount: number = 0,
  fillHtml: string = "",
  hiddenWords: string[] = [],
  bannedWords: string[] = [],
  starters: string[] = [],
  inflected: InflectedGroups = new Map(),
  endingsHtml: string = "",
): string {
  const escapedQuery = escapeHtml(query);
  const wordTotal = [...totalByGroup.values(), ...[...inflected.values()].map((g) => g.total)].reduce((a, b) => a + b, 0);

  // Nothing left to search for once every letter is used.
  const searchBox = remainingLetterCount === 0 ? "" : `<div class="suggestions-toolbar">
  <form class="suggestions-search"
    hx-post="/attempts/${encodeURIComponent(attemptId)}/choose"
    hx-target="#combination-${ci}"
    hx-swap="outerHTML">
    <input type="hidden" name="ci" value="${ci}">
    <input type="search" name="q" value="${escapedQuery}" required
      placeholder="Kelime ara ya da kendin yaz" aria-label="Kelime ara ya da kendin yaz, Enter ekler"
      autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
      hx-get="/attempts/${encodeURIComponent(attemptId)}/suggestions?ci=${ci}"
      hx-trigger="input changed delay:250ms"
      hx-target="#suggestions-results-${ci}"
      hx-swap="innerHTML"
      hx-include="this"
      hx-indicator="#suggestions-loading-${ci}">
    <span class="suggestions-loading htmx-indicator" id="suggestions-loading-${ci}">Aranıyor…</span>
  </form>
<div class="prune-scope" role="radiogroup" aria-label="Bastığın kelime nerede gizlensin?">
  <span aria-hidden="true"><i>Bastığın kelimeyi </i>gizle:</span>
  <label><input type="radio" name="prune-scope-${ci}" value="ban" checked> Bu kombinasyonda</label>
  <label><input type="radio" name="prune-scope-${ci}" value="hide"> Her yerde</label>
</div>
<div class="view-switch" role="group" aria-label="Öneri türü">
  <button type="button" data-view="fill" aria-pressed="true">Hazır çözümler <span class="suggestion-count fill-total"></span></button>
  <button type="button" data-view="words" aria-pressed="false">Kelimeler ${wordCount(ci, wordTotal)}</button>
</div>
<button type="button" class="btn btn-quiet btn-prune" aria-pressed="false" title="İstemediğin kelimeleri listeden çıkar">${ICON_HIDE}<span class="prune-off">Kelime gizle</span><span class="prune-off prune-off--short">Gizle</span><span class="prune-on">Bitti</span></button>
</div>`;

  const groupsHtml = suggestionsResults(results, query, page, attemptId, totalByGroup, ci, remainingLetterCount, starters, [], inflected);
  // Solutions first when there are (or may yet be) any.
  const view = /fill-group|fill-section--lazy/.test(fillHtml) ? "fill" : "words";

  return `<div id="suggestions-${ci}" class="panel panel-suggestions" data-view="${view}">
  <h3>Öneriler</h3>
  ${endingsHtml}
  ${searchBox}
  ${fillHtml}
  <div id="suggestions-results-${ci}" class="suggestion-groups">
    ${groupsHtml}
  </div>
  ${bannedWordsBar(bannedWords, attemptId, ci)}
  ${hiddenWordsBar(hiddenWords, attemptId)}
</div>`;
}

const LONG_WORD = 13;
/** Fewer words than this are quicker to look through than to filter by length. */
const LONG_LIST = 100;

/** One button per word length; the many very long ones share a single "13+". */
function lengthButtons(lengths: number[], ci: number, starters: boolean): string {
  const long = lengths.filter((n) => n >= LONG_WORD);
  const button = (ns: number[], label: string, name: string) =>
    `<button type="button" class="length-jump" data-groups="${ns.map((n) => `suggestion-group-${ci}-${n}`).join(" ")}" aria-pressed="false" aria-label="${name}">${label}</button>`;
  // One choice at a time. The first is what the panel opens with.
  const first = starters
    ? `<button type="button" class="length-jump" data-groups="starters-group-${ci}" aria-pressed="true">Başlangıç</button>`
    : button(lengths, "Hepsi", "Bütün uzunluklar").replace('"false"', '"true"');
  return [
    first,
    ...(long.length > 1 ? [button(long, `${LONG_WORD}+`, `${LONG_WORD} harf ve daha uzun kelimeler`)] : []),
    ...lengths.filter((n) => long.length < 2 || n < LONG_WORD).map((n) => button([n], String(n), `${n} harfli kelimeler`)),
  ].join("");
}

/**
 * Render just the suggestion groups content (without the panel wrapper/search box).
 * Used by GET /suggestions to return only the swappable inner content.
 */

export function suggestionsResults(
  results: Map<number, DAWGResult[]>,
  query: string,
  page: number,
  attemptId: string,
  totalByGroup: Map<number, number>,
  ci: number = 0,
  remainingLetterCount: number = 0,
  starters: string[] = [],
  lacking: string[] = [],
  inflected: InflectedGroups = new Map(),
): string {
  // The search field also takes words of one's own; what was typed comes first.
  const typed = query.trim().toLocaleLowerCase("tr-TR");
  const known = [...results.values()].some((words) => words.some((r) => r.word === typed)) || [...inflected.values()].some((g) => g.words.includes(typed));
  const none = results.size === 0 && inflected.size === 0;
  const addTyped = LETTER_RE.test(typed)
    ? `<form class="add-typed" hx-post="/attempts/${encodeURIComponent(attemptId)}/choose" hx-target="#combination-${ci}" hx-swap="outerHTML">
  <input type="hidden" name="word" value="${escapeHtml(typed)}">
  <input type="hidden" name="ci" value="${ci}">
  <button type="submit" class="btn ${lacking.length > 0 || !none ? "btn-secondary" : "btn-primary"} btn-sm">“${escapeHtml(typed)}” ekle</button>
  <span>${known ? "Enter da ekler" : lacking.length > 0 ? `Kalan harflerde yok: ${lacking.map(escapeHtml).join(", ")}` : "Önerilerde yok, yine de ekleyebilirsin"}</span>
</form>`
    : "";

  if (none && addTyped) return addTyped;
  if (none) {
    const msg = remainingLetterCount === 0
      ? "Eklenecek harf kalmadı ama fazla harf var. Bir kelimeyi kısalt ya da çıkar."
      : query
        ? "Bu aramaya uyan kelime yok."
        : "Kalan harflerle yazılabilen kelime yok. Bir kelimeyi çıkarmayı dene.";
    return `${addTyped}<p class="empty-state${query ? "" : " empty-state--no-words"}">${msg}</p>`;
  }

  const sortedGroups = [...new Set([...results.keys(), ...inflected.keys()])].sort((a, b) => b - a).map((n) => [n, results.get(n) ?? []] as const);
  /** Words of `len` letters, inflected ones too. */
  const count = (len: number) => (totalByGroup.get(len) ?? 0) + (inflected.get(len)?.total ?? 0);

  const hasBar = sortedGroups.length >= 5;
  const jumps = hasBar && sortedGroups.reduce((n, [len]) => n + count(len), 0) >= LONG_LIST
    ? `<div class="length-jumps" role="group" aria-label="Gösterilecek kelime uzunluğu"><span>Harf<i> sayısı</i></span>${lengthButtons(sortedGroups.map(([n]) => n), ci, starters.length > 0)}</div>`
    : "";

  const starterHtml = starters.length > 0
    ? `<section class="suggestion-group" id="starters-group-${ci}" aria-labelledby="starters-${ci}">
  <h4 id="starters-${ci}">Başlamak için iyi kelimeler</h4>
  <p class="group-note"><span>Çok kelimeye kök olan, az bulunan harfleri de kullananlar.</span> <b>Harfler azaldıkça hazır çözümler de çıkar.</b></p>
  <div class="suggestion-words">${starters.map((w) => wordChipForm(w, attemptId, ci)).join("")}</div>
</section>`
    : "";

  // The many two and three letter words wait behind a button, unless there is little else.
  const longer = sortedGroups.reduce((n, [len]) => n + (len > 3 ? count(len) : 0), 0);
  const shortTotal = sortedGroups.reduce((n, [len]) => n + (len <= 3 ? count(len) : 0), 0);
  const foldShort = hasBar && !query && starters.length === 0 && longer >= 20 && shortTotal > 0;
  const shortButton = foldShort ? `<button type="button" class="btn btn-load-more btn-short-words">Kısa kelimeleri göster (${shortTotal})</button>` : "";
  const solverNote = `<p class="solver-note"><span aria-hidden="true"></span>Önce hazır çözümlerde geçenler</p>`;
  const rareNote = [...results.values()].some((words) => words.some((r) => r.rare)) ? `<p class="rare-note">Gri: az bilinen</p>` : "";
  return addTyped + `<div class="words-bar">${jumps}<div class="word-notes">${solverNote}${rareNote}</div></div>` + starterHtml + sortedGroups
    .map(([letterCount, words]) => {
      const total = totalByGroup.get(letterCount) ?? words.length;
      const hasMore = words.length < total;

      const isCompleteGroup = remainingLetterCount > 0 && letterCount === remainingLetterCount;
      const wordChips = words.map((r) => wordChipForm(r.word, attemptId, ci, isCompleteGroup, r.rare)).join("");

      const loadMore = hasMore
        ? `<button class="btn btn-load-more"
  hx-get="/attempts/${encodeURIComponent(attemptId)}/suggestions?q=${encodeURIComponent(query)}&page=${page + 1}&group=${letterCount}&ci=${ci}"
  hx-swap="outerHTML">Daha fazla göster (${total - words.length})</button>`
        : "";

      const id = `suggestion-group-${ci}-${letterCount}`;
      const head = `${letterCount} harf${total > 0 ? ` <span class="suggestion-count">(${total.toLocaleString("tr-TR")} kelime)</span>` : ""}`;
      const forms = inflected.get(letterCount);
      const body = (total > 0 ? `<div class="suggestion-words">
    ${wordChips}
    ${loadMore}
  </div>` : "") + (forms ? `<h5 class="inflected-title">Ekli <span class="suggestion-count">(${forms.total.toLocaleString("tr-TR")})</span></h5>
  <div class="inflected-words">
    ${forms.words.map((w) => wordChipForm(w, attemptId, ci, isCompleteGroup)).join("")}
    ${moreInflected(attemptId, ci, query, letterCount, 2, forms.total - forms.words.length)}
  </div>` : "");
      return `<section class="suggestion-group${foldShort && letterCount <= 3 ? " suggestion-group--short" : ""}" id="${id}" data-total="${total}" aria-labelledby="${id}-title"${(hasBar && starters.length > 0) || (foldShort && letterCount <= 3) ? " hidden" : ""}>
  <h4 id="${id}-title">${head}</h4>
  ${body}
</section>`;
    })
    .join("\n") + shortButton;
}

/** Loads the next page of inflected words of one length in its own place. */
export function moreInflected(attemptId: string, ci: number, query: string, letterCount: number, page: number, left: number): string {
  if (left <= 0) return "";
  return `<button class="btn btn-load-more"
  hx-get="/attempts/${encodeURIComponent(attemptId)}/suggestions?q=${encodeURIComponent(query)}&page=${page}&group=${letterCount}&ekli=1&ci=${ci}"
  hx-swap="outerHTML">Daha fazla göster (${left.toLocaleString("tr-TR")})</button>`;
}

// ---------------------------------------------------------------------------
// Endings for the chosen words
// ---------------------------------------------------------------------------

const ENDINGS_VISIBLE = 10;

/** Puts another form in place of a chosen word. */
function endingAttrs({ i, from, word }: EndingChoice, chosenWords: string[], attemptId: string, ci: number): string {
  const words = chosenWords.with(i, word).map((w, n) => [`word_${n}`, w]);
  return `hx-put="/attempts/${encodeURIComponent(attemptId)}/chosen"
    hx-vals="${hxVals({ ci: String(ci), ...Object.fromEntries(words) })}"
    hx-target="#combination-${ci}"
    hx-swap="outerHTML"
    data-i="${i}" data-from="${escapeHtml(from)}" data-to="${escapeHtml(word)}"`;
}

function endingsRow(endings: EndingChoice[], chosenWords: string[], attemptId: string, ci: number): string {
  if (endings.length === 0) return "";
  const chips = endings.map((e, n) => `<button type="button" class="ending-chip${e.completes ? " ending-chip--complete" : ""}${n >= ENDINGS_VISIBLE ? " ending-chip--extra" : ""}"
    ${endingAttrs(e, chosenWords, attemptId, ci)}
    aria-label="${escapeHtml(e.from)} yerine ${escapeHtml(e.word)}">${escapeHtml(e.base)}${e.ending ? `<b>${escapeHtml(e.ending)}</b>` : ""}</button>`).join("");
  const extra = endings.length - ENDINGS_VISIBLE;
  return `<section class="endings" aria-labelledby="endings-${ci}">
  <h4 id="endings-${ci}">Ek getir <span class="suggestion-count">Seçtiğin kelimenin yerine geçer</span></h4>
  <div class="ending-chips">${chips}${extra > 0 ? `<button type="button" class="btn btn-load-more endings-more">Daha fazla (${extra})</button>` : ""}</div>
</section>`;
}

// ---------------------------------------------------------------------------
// Word chips, hide buttons, hidden words bar
// ---------------------------------------------------------------------------

/** hx-vals attribute value (JSON, HTML-escaped). */
function hxVals(vals: Record<string, string>): string {
  return escapeHtml(JSON.stringify(vals));
}

/** × button that hides a word for the whole word list; re-renders all blocks. */
function hideButton(word: string, attemptId: string, extraClass = ""): string {
  return `<button type="button" class="btn-hide${extraClass ? " " + extraClass : ""}" tabindex="-1" data-all-blocks
  hx-post="/attempts/${encodeURIComponent(attemptId)}/hide"
  hx-vals="${hxVals({ word })}"
  hx-target=".combinations-container"
  hx-swap="innerHTML"
  aria-label="Her yerde gizle: ${escapeHtml(word)}">&times;</button>`;
}

/** ⊘ button that bans a word from combination `ci` only; re-renders that block. */
function banButton(word: string, attemptId: string, ci: number): string {
  return `<button type="button" class="btn-ban" tabindex="-1" data-keep-query
  hx-post="/attempts/${encodeURIComponent(attemptId)}/ban"
  hx-vals="${hxVals({ word, ci: String(ci) })}"
  hx-target="#combination-${ci}"
  hx-swap="outerHTML"
  aria-label="Bu kombinasyonda gizle: ${escapeHtml(word)}">&#8856;</button>`;
}

/**
 * A clickable suggestion chip that adds `word` to combination `ci`, with
 * hover-revealed ⊘ (ban from this combination) and × (hide everywhere).
 */
export function wordChipForm(word: string, attemptId: string, ci: number, complete = false, rare = false): string {
  const chipClass = `word-chip${complete ? " word-chip--complete" : ""}${rare ? " word-chip--rare" : ""}`;
  return `<form class="word-chip-form"
  hx-post="/attempts/${encodeURIComponent(attemptId)}/choose"
  hx-target="#combination-${ci}"
  hx-swap="outerHTML">
  <input type="hidden" name="word" value="${escapeHtml(word)}">
  <input type="hidden" name="ci" value="${ci}">
  <button type="submit" class="${chipClass}">${escapeHtml(word)}</button>${banButton(word, attemptId, ci)}${hideButton(word, attemptId)}
</form>`;
}

/** What fits in place of the word being edited; app.js puts a pressed one into the field and saves. */
export function swapWords(word: string, words: { word: string; solves: boolean }[], forms: { word: string; solves: boolean }[] = []): string {
  if (words.length === 0 && forms.length === 0) return `<p class="empty-state">“${escapeHtml(word)}” yerine sığan başka kelime yok.</p>`;
  const all = [...words, ...forms].every((w) => w.solves);
  const chips = (list: typeof words) => `<div class="suggestion-words">${list
    .map((w) => `<button type="button" tabindex="-1" class="word-chip swap-word${w.solves && !all ? " word-chip--solves" : ""}">${escapeHtml(w.word)}</button>`)
    .join("")}</div>`;
  const note = all ? `<p class="group-note">Hepsiyle, kalan harflerin tamamını kullanan bir çözüm var.</p>` : [...words, ...forms].some((w) => w.solves) ? `<p class="solver-note"><span aria-hidden="true"></span>Kalan bütün harfleri de kullanabilenler</p>` : "";
  return `<h4>“${escapeHtml(word)}” yerine sığanlar</h4>
${note}
${forms.length === 0 ? chips(words) : `<h5 class="inflected-title">Ekli hâlleri</h5>${chips(forms)}${words.length > 0 ? `<h5 class="inflected-title">Başka kelimeler</h5>${chips(words)}` : ""}`}`;
}

function hiddenWordsBar(hiddenWords: string[], attemptId: string): string {
  if (hiddenWords.length === 0) return "";
  const chips = hiddenWords
    .map((w) => `<button type="button" class="hidden-word-chip" data-all-blocks
  hx-delete="/attempts/${encodeURIComponent(attemptId)}/hide"
  hx-vals="${hxVals({ word: w })}"
  hx-target=".combinations-container"
  hx-swap="innerHTML"
  title="Tekrar göster"
  aria-label="Tekrar göster: ${escapeHtml(w)}">${escapeHtml(w)}</button>`)
    .join("");
  return `<details class="hidden-words">
  <summary>Her yerde gizlenenler (${hiddenWords.length})</summary>
  <p class="hidden-words-hint">Geri getirmek için kelimeye bas.</p>
  <div class="hidden-words-list">${chips}</div>
</details>`;
}

function bannedWordsBar(bannedWords: string[], attemptId: string, ci: number): string {
  if (bannedWords.length === 0) return "";
  const chips = bannedWords
    .map((w) => `<button type="button" class="hidden-word-chip banned-word-chip" data-keep-query
  hx-delete="/attempts/${encodeURIComponent(attemptId)}/ban"
  hx-vals="${hxVals({ word: w, ci: String(ci) })}"
  hx-target="#combination-${ci}"
  hx-swap="outerHTML"
  title="Yasağı kaldır"
  aria-label="Geri getir: ${escapeHtml(w)}">${escapeHtml(w)}</button>`)
    .join("");
  return `<details class="hidden-words banned-words">
  <summary>Bu kombinasyonda gizlenenler (${bannedWords.length})</summary>
  <p class="hidden-words-hint">Geri getirmek için kelimeye bas.</p>
  <div class="hidden-words-list">${chips}</div>
</details>`;
}

// ---------------------------------------------------------------------------
// Tamamla (fill the rest)
// ---------------------------------------------------------------------------

const FILL_VISIBLE_ROWS = 4;

function fillRow(sol: FillSolution, chosenWords: string[], attemptId: string, ci: number): string {
  const primary = sol.slots.map((s) => s.words[0]);
  const solText = primary.join(" ");
  const phrase = [...chosenWords, ...primary].join(" ");
  const allWords = sol.slots.flatMap((s) => s.words).join(" ");
  const chooseAttrs = (word: string) => `hx-post="/attempts/${encodeURIComponent(attemptId)}/choose"
    hx-vals="${hxVals({ word, ci: String(ci) })}"
    hx-target="#combination-${ci}"
    hx-swap="outerHTML"`;

  const slots = sol.slots
    .map((slot) => {
      const tokens = slot.words
        .map((w) => `<span class="fill-token"><button type="button" class="fill-word" ${chooseAttrs(w)} title="Sadece bu kelimeyi ekle">${escapeHtml(w)}</button>${banButton(w, attemptId, ci)}${hideButton(w, attemptId, "btn-hide--fill")}</span>`)
        .join('<span class="fill-alt-sep">/</span>');
      const others = slot.words.length - 1;
      const toggle = others > 0 ? `<button type="button" class="fill-alts" aria-expanded="false" aria-label="${escapeHtml(slot.words[0])} yerine ${others} seçenek">${icon("M6 9l6 6 6-6")}</button>` : "";
      return `<span class="fill-slot">${tokens}${toggle}</span>`;
    })
    .join("");

  return `<div class="fill-row" role="group" aria-label="${escapeHtml(solText)}" data-phrase="${escapeHtml(phrase)}" data-words="${escapeHtml(allWords)}">
  <button type="button" class="fill-all" ${chooseAttrs(solText)} title="Bütün kelimeleri ekle" aria-label="Tümünü ekle: ${escapeHtml(solText)}">Ekle</button>
  <div class="fill-words">${slots}</div>
</div>`;
}

/** One press takes out a word that doesn't fit; the later ones of a repeated word are the ones too many. */
function overButtons(over: string[], chosenWords: string[], attemptId: string, ci: number): string {
  return [...new Set(over)].slice(0, 4)
    .map((w) => `<button type="button" class="btn btn-secondary btn-sm btn-step-back"
    hx-delete="/attempts/${encodeURIComponent(attemptId)}/chosen/${chosenWords.lastIndexOf(w)}?ci=${ci}"
    hx-target="#combination-${ci}"
    hx-swap="outerHTML">“${escapeHtml(w)}” kelimesini çıkar</button>`)
    .join("\n");
}

/**
 * Tamamla section: complete multi-word solutions for the remaining letters,
 * grouped by word count. `fill === undefined` renders a lazy placeholder that
 * loads when it scrolls into view (e.g. when a closed block is opened).
 */
export function fillSection(
  fill: FillResult | undefined,
  remainingPool: Map<string, number>,
  chosenWords: string[],
  attemptId: string,
  ci: number,
  { over = [], banned = [], endings = [] }: { over?: string[]; banned?: string[]; endings?: EndingChoice[] } = {},
): string {
  let remaining = 0;
  for (const c of remainingPool.values()) remaining += c;
  const id = `fill-${ci}`;
  if (remaining === 0 && over.length === 0) return `<div id="${id}" class="fill-section fill-section--empty"></div>`;

  if (!fill) {
    return `<div id="${id}" class="fill-section fill-section--lazy"
  hx-get="/attempts/${encodeURIComponent(attemptId)}/fill?ci=${ci}"
  hx-trigger="intersect once"
  hx-swap="outerHTML">
  <h4 class="fill-title">Hazır çözümler</h4>
  <p class="empty-state fill-loading">Hesaplanıyor…</p>
</div>`;
  }

  const title = `<h4 class="fill-title"><span class="fill-name">Hazır çözümler</span> <span class="suggestion-count">Kalan harflerin hepsini kullanan kelime grupları</span></h4>`;

  // Using up the rest can't help while other words need letters that aren't there.
  if (over.length > 0) {
    return `<div id="${id}" class="fill-section" data-wait="fazla harf var"><p class="empty-state">Seçtiğin kelimeler bu metne sığmıyor. Birini çıkar ya da kısalt:</p>
  <div class="over-actions">${overButtons(over, chosenWords, attemptId, ci)}</div></div>`;
  }
  // Shown above the word list too: more words can't rescue this choice, going back one can.
  const last = endings.find((e) => e.completes);
  const deadEnd = (msg: string) => last ? `<div id="${id}" class="fill-section fill-section--dead-end">${title}<p class="empty-state">Kalan harfler bir ekle bitiyor:</p>
  <button type="button" class="btn btn-secondary btn-sm ending-finish"
    ${endingAttrs(last, chosenWords, attemptId, ci)}>“${escapeHtml(last.from)}” yerine “${escapeHtml(last.word)}” yaz</button></div>` : `<div id="${id}" class="fill-section fill-section--dead-end">${title}<p class="empty-state">${msg}</p>
  <button type="button" class="btn btn-secondary btn-sm btn-step-back"
    hx-delete="/attempts/${encodeURIComponent(attemptId)}/chosen/${chosenWords.length - 1}?ci=${ci}"
    hx-target="#combination-${ci}"
    hx-swap="outerHTML">“${escapeHtml(chosenWords[chosenWords.length - 1])}” kelimesini çıkar</button></div>`;
  const inflected = fill.inflected ?? [];
  if (fill.solutions.length === 0 && inflected.length === 0) {
    if (remaining < 3 && chosenWords.length > 0) return deadEnd("Kalan harfler bir kelimeye yetmiyor.");
    const msg = fill.truncated || (chosenWords.length === 0 && remaining > 25)
      ? "Bu kadar çok harfle hemen çözüm çıkmadı. Kelimeler sekmesinden birkaç kelime seç; harfler azaldıkça çözümler burada belirir."
      : banned.length > 0
        ? "Gizlediğin kelimeler olmadan çözüm yok. Aşağıdaki listeden birini geri getir ya da seçtiğin bir kelimeyi değiştir."
        : chosenWords.length === 0
          ? "Listedeki kelimelerle bu harflerin hepsini kullanan bir çözüm yok. Kendi kelimelerini de yazabilirsin."
          : "Bu seçimle bütün harfleri kullanan bir çözüm yok.";
    const unsure = fill.truncated || remaining > 25 ? ` data-wait="${chosenWords.length === 0 ? "önce kelime seç" : "kelime ekle"}"` : "";
    if (!unsure && chosenWords.length > 0) return deadEnd(msg);
    return `<div id="${id}" class="fill-section"${unsure}>${title}<p class="empty-state">${msg}</p></div>`;
  }

  const best = highlights(fill.solutions);
  const bestHtml = best.length === 0 ? "" : `<details class="suggestion-group fill-group" open>
  <summary>Öne çıkanlar <span class="suggestion-count">(<span class="fill-count">${best.length}</span>)</span></summary>
  <div class="fill-rows">
    ${best.map((sol) => fillRow(sol, chosenWords, attemptId, ci)).join("\n")}
  </div>
</details>
`;
  const rows = (sols: FillSolution[]) => sols
    .map((sol, i) => {
      const row = fillRow(sol, chosenWords, attemptId, ci);
      return i < FILL_VISIBLE_ROWS ? row : row.replace('class="fill-row"', 'class="fill-row fill-row--extra"');
    })
    .join("\n");
  const more = (sols: FillSolution[]) => sols.length > FILL_VISIBLE_ROWS ? `<button type="button" class="btn btn-load-more fill-more">Daha fazla (${sols.length - FILL_VISIBLE_ROWS})</button>` : "";
  const inflectedHtml = inflected.length === 0 ? "" : `<details class="suggestion-group fill-group" open>
  <summary>Ekli kelimelerle <span class="suggestion-count">(<span class="fill-count">${inflected.length}</span>)</span></summary>
  <div class="fill-rows">
    ${rows(inflected)}
    ${more(inflected)}
  </div>
</details>
`;
  const byK = new Map<number, FillSolution[]>();
  for (const sol of fill.solutions) {
    if (best.includes(sol)) continue;
    const k = sol.slots.reduce((n, slot) => n + slot.words[0].split(" ").length, 0); // "ana hat" is two
    if (!byK.has(k)) byK.set(k, []);
    byK.get(k)!.push(sol);
  }
  const ks = [...byK.keys()].sort((a, b) => a - b);
  const lastK = ks[ks.length - 1];
  // With few or no highlights, open groups from the smallest until there is something to
  // choose from; single words are also shown as complete suggestions, so don't count.
  let rowsOpen = 0;
  const openUpTo = best.length >= 4 ? 0 : ks.find((k) => k >= 2 && (rowsOpen += byK.get(k)!.length) >= FILL_VISIBLE_ROWS) ?? lastK;

  const groups = (bestHtml + inflectedHtml + ks
    .map((k) => {
      const sols = byK.get(k)!;
      const plus = fill.truncated && k === lastK ? "+" : "";
      return `<details class="suggestion-group fill-group" data-k="${k}"${k <= openUpTo ? " open" : ""}>
  <summary>${k} kelime <span class="suggestion-count">(<span class="fill-count">${sols.length}</span>${plus})</span></summary>
  <div class="fill-rows">
    ${rows(sols)}
    ${more(sols)}
  </div>
</details>`;
    })
    .join("\n"))
;

  return `<div id="${id}" class="fill-section"${fill.totalFound > fill.solutions.length || fill.truncated ? " data-more" : ""}>
  ${title}
  ${groups}
</div>`;
}

// ---------------------------------------------------------------------------
// Settings page
// ---------------------------------------------------------------------------

export function settingsPageContent(
  wordLists: WordListMeta[],
  currentListId: string | null,
  currentMapping: MappingData | null,
  usageOf?: UsageLookup,
): string {
  const listTabs = wordLists
    .map((wl) => {
      const active = wl.id === currentListId;
      return `<a class="tab${active ? " active" : ""}"${active ? ' aria-current="true"' : ""} href="/settings?list=${encodeURIComponent(wl.id)}">${escapeHtml(wordListLabel(wl.name))}</a>`;
    })
    .join("\n");

  const editorContent =
    currentListId && currentMapping
      ? mappingEditor(currentMapping.pairs, currentListId, currentMapping.version, usageOf)
      : `<div id="mapping-editor"><p class="empty-state">Kelime listesi bulunamadı. word-lists klasörüne bir liste ekle.</p></div>`;

  return `<section class="settings">
  <h1>Harf eşleşmeleri</h1>
  <div class="settings-description"><p>Eşleşen iki harf aynı sayılır: “â → a” varsa “kâr” kelimesi düz bir a ile de yazılabilir.</p>
  <div class="mapping-demo board" aria-hidden="true">${["KÂR", "KAR"].map((w) => `<span class="tile-word">${[...w].map((ch) => `<span class="stone">${ch}</span>`).join("")}</span>`).join("<span>=</span>")}</div></div>

  <div class="settings-layout">
    ${wordLists.length > 1 ? `<nav class="tab-bar" aria-label="Kelime listeleri">${listTabs}</nav>` : ""}
    ${editorContent}
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Mapping editor
// ---------------------------------------------------------------------------

export type UsageLookup = (letter: string) => { count: number; examples: string[] };

/** What the pair does, in words from the list. */
export function usageNote(usage?: ReturnType<UsageLookup>): string {
  if (!usage) return "";
  if (usage.count === 0) return "Bu harf listedeki hiçbir kelimede geçmiyor.";
  const rest = usage.count - usage.examples.length;
  return `${usage.examples.map((w) => `<b>${escapeHtml(w)}</b>`).join(", ")}${rest > 0 ? ` ve ${rest.toLocaleString("tr-TR")} kelime daha` : ""}`;
}

function mappingPair(from = "", to = "", usage?: ReturnType<UsageLookup>): string {
  return `<div class="mapping-pair">
  <input type="text" name="from" value="${escapeHtml(from)}" class="mapping-input" aria-label="Bu harf" maxlength="1" autocomplete="off" autocapitalize="off">
  <span class="mapping-arrow" aria-hidden="true">&rarr;</span>
  <input type="text" name="to" value="${escapeHtml(to)}" class="mapping-input" aria-label="Şu harf sayılsın" maxlength="1" autocomplete="off" autocapitalize="off">
  <span class="mapping-usage">${usageNote(usage)}</span>
  <button type="button" class="btn-icon btn-remove mapping-remove" title="Kaldır" aria-label="Eşleşmeyi kaldır${from ? `: ${escapeHtml(from)}` : ""}">${ICON_X}</button>
</div>`;
}

export function mappingEditor(
  pairs: [string, string][],
  wordListId: string,
  version: number,
  usageOf?: UsageLookup,
  status = "",
): string {
  const pairRows = pairs.length > 0
    ? pairs.map(([from, to]) => mappingPair(from, to, usageOf?.(from))).join("\n")
    : `<p class="empty-state">Henüz eşleşme yok. Her harf yalnızca kendisi sayılıyor.</p>`;

  return `<div id="mapping-editor">
  <form hx-put="/settings/mappings/${encodeURIComponent(wordListId)}"
    hx-target="#mapping-editor"
    hx-swap="outerHTML"
    class="mapping-form" data-saved="${escapeHtml(JSON.stringify(pairs))}">
    <input type="hidden" name="version" value="${version}">
    <div class="mapping-pairs" id="mapping-pairs">
      ${pairRows}
    </div>
    <template id="mapping-pair-template">${mappingPair()}</template>
    <button type="button" class="btn btn-secondary btn-sm" id="add-pair-btn">Eşleşme ekle</button>
    <div class="mapping-actions">
      <button type="submit" class="btn btn-primary">Kaydet</button>
      <span class="mapping-status" role="status">${status}</span>
    </div>
    <p class="mapping-scope">Yeni denemelerde geçerli olur. Eski bir denemeyi kendi sayfasından güncelleyebilirsin.</p>
  </form>
</div>`;
}
