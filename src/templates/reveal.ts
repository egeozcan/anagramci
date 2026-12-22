import { readFileSync } from "fs";
import type { Reveal } from "../store/reveals";
import { NOTE_MAX, TITLE_MAX } from "../store/reveals";
import { buildPuzzle, encodePuzzle, isPuzzle, tileGlyphs } from "../reveal-puzzle";
import type { RevealPuzzle } from "../reveal-puzzle";
import { LETTER_RE } from "../anagram";
import { escapeHtml, icon } from "./components";
import { notFoundContent, siteNav } from "./layout";

// ---------------------------------------------------------------------------
// Vitrin templates: reveal page, standalone export, gallery, workspace hooks.
//
// Spoiler rule: on the reveal page the source exists ONLY inside the base64
// `data-puzzle` payload — never in visible text, <title>, tiles or other
// attributes. Fixed (punctuation) glyphs are filled in by reveal.js. The
// gallery's hidden `.card-source` is the one place plaintext source is served.
// ---------------------------------------------------------------------------

export const DEFAULT_TITLE = "Bir anagram";
/** Untitled reveals go by their words (already public on the tiles), so cards stay tell-apart-able. */
export function displayTitle(r: Pick<Reveal, "title" | "words">): string {
  if (r.title) return r.title;
  const phrase = r.words.join(" ");
  return phrase ? phrase[0].toLocaleUpperCase("tr-TR") + phrase.slice(1) : DEFAULT_TITLE;
}

/** Over the board itself the phrase would only repeat the tiles right below it. */
function stageTitle(r: Pick<Reveal, "title" | "words">): string {
  const letters = [...r.words.join("")].filter((ch) => LETTER_RE.test(ch)).length;
  return r.title || (letters > 0 ? `${letters} harflik bulmaca` : DEFAULT_TITLE);
}

export const SEND_MESSAGE =
  "Sana bir anagram bulmacası gönderdim 🧩 Ekteki dosyayı aç, kaynağı bul. 3 ipucu hakkın var — sonucunu bana geri yapıştır!";
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bitter:wght@400;500;600;700&family=Source+Sans+3:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">`;

const fileCache = new Map<string, string>();
function staticText(path: string): string {
  let text = fileCache.get(path);
  if (text === undefined) {
    text = readFileSync(path, "utf-8");
    fileCache.set(path, text);
  }
  return text;
}

/** Inline-safe: a literal `</script` / `</style` would end the element early. */
function inlineSafe(text: string, tag: "script" | "style"): string {
  return text.replace(new RegExp(`</(${tag})`, "gi"), "<\\/$1");
}

function revealPath(slug: string): string {
  return `/r/${encodeURIComponent(slug)}`;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/**
 * Minimal shell for reveal pages (no HTMX). Unlike `layout()`, it escapes the
 * title. `standalone` inlines style.css, reveal.css and reveal.js so the page
 * works from file:// with no server references.
 */
export function revealLayout(opts: { title: string; body: string; standalone?: boolean }): string {
  const title = escapeHtml(opts.title || DEFAULT_TITLE);
  const head = opts.standalone
    ? `<style>\n${inlineSafe(staticText("static/style.css"), "style")}\n${inlineSafe(staticText("static/reveal.css"), "style")}\n</style>`
    : `<link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/static/favicon-32.png">
  <link rel="stylesheet" href="/static/style.css">
  <link rel="stylesheet" href="/static/reveal.css">`;
  const script = opts.standalone
    ? `<script>\n${inlineSafe(staticText("static/reveal.js"), "script")}\n</script>`
    : `<script src="/static/reveal.js" defer></script>`;
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, interactive-widget=resizes-content">
  <title>${title} - Anagramcı</title>
  ${FONTS}
  ${head}
</head>
<body class="reveal-page">
  ${siteNav(opts.standalone ? undefined : "vitrin", opts.standalone)}
  <main id="main" class="reveal-main">${opts.body}</main>
  ${script}
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Reveal stage
// ---------------------------------------------------------------------------

/** "Bulmacayı gönder" panel: download the standalone file, copy the message. */
export function sendPanel(slug: string): string {
  return `<details class="send-panel">
  <summary class="btn btn-secondary">Bulmacayı dosya olarak gönder</summary>
  <div class="send-panel-body">
    <a class="btn btn-primary" href="${revealPath(slug)}/bulmaca.html" download="anagram-${escapeHtml(slug)}.html">Dosyayı indir</a>
    <button type="button" class="btn btn-secondary btn-copy" data-copy="${escapeHtml(SEND_MESSAGE)}">Mesajı kopyala</button>
    <p class="send-note">Dosya internetsiz de açılır; skorun o tarayıcıda saklanır.</p>
  </div>
</details>`;
}

/** Longest group length, so CSS can shrink tiles/slots to fit long words. */
/** Above this many letters everything shrinks, so the whole puzzle still fits. */
const LONG_PUZZLE = 35;
/** Gallery cards show the first words up to about this many tiles. */
const CARD_TILES = 22;

function maxLen(groups: unknown[][]): number {
  return Math.max(1, ...groups.map((g) => g.length));
}

export function revealStage(
  reveal: Reveal,
  puzzle: RevealPuzzle,
  opts: { mode?: "tek" | "oyun"; standalone?: boolean; nextSlug?: string } = {},
): string {
  const title = stageTitle(reveal);
  const standalone = !!opts.standalone;
  const mode = !standalone && opts.mode === "oyun" ? "oyun" : "tek";

  let ti = 0;
  const glyphGroups = tileGlyphs(reveal.words);
  const tiles = glyphGroups
    .map((glyphs) => `<span class="reveal-word">${glyphs
      .map((g) => `<button type="button" class="tile" data-ti="${ti++}" aria-label="${escapeHtml(g)}">${escapeHtml(g)}</button>`)
      .join("")}</span>`)
    .join("");

  // Group cells by source token; letter-less tokens are fixed groups.
  const tokens: number[][] = [];
  puzzle.cells.forEach((c, i) => (tokens[c.w] ??= []).push(i));
  const shape: number[] = [];
  const slots = tokens
    .map((cellIdxs) => {
      const fixedGroup = cellIdxs.every((i) => puzzle.cells[i].f);
      if (!fixedGroup) shape.push(cellIdxs.filter((i) => !puzzle.cells[i].f).length);
      const spans = cellIdxs
        .map((i) => `<span class="slot${puzzle.cells[i].f ? " slot--fixed" : ""}" data-cell="${i}"></span>`)
        .join("");
      return `<span class="slot-word${fixedGroup ? " slot-word--fixed" : ""}">${spans}</span>`;
    })
    .join("");

  const long = puzzle.letterCells.length > LONG_PUZZLE ? " reveal-stage--long" : "";
  const note = reveal.note ? `<p class="reveal-note">${escapeHtml(reveal.note)}</p>` : "";
  const footer = standalone
    ? ""
    : `<footer class="reveal-footer">
    <details class="send-panel share-menu">
      <summary class="btn btn-secondary btn-text" aria-label="Bulmacayı paylaş" title="Bulmacayı paylaş">${icon("M12 15V3M8 7l4-4 4 4M5 12v8h14v-8")}<span>Paylaş</span></summary>
      <div class="send-panel-body">
        <button type="button" class="btn btn-primary btn-sm btn-copy" data-copy-path="${revealPath(reveal.slug)}">Bağlantıyı kopyala</button>
        <a class="btn btn-secondary btn-sm" href="${revealPath(reveal.slug)}/bulmaca.html" download="anagram-${escapeHtml(reveal.slug)}.html">Bulmaca dosyasını indir</a>
        <p class="send-note">Dosya internetsiz de açılır.</p>
      </div>
    </details>
  </footer>`;

  return `<section class="reveal-stage${long} board" data-slug="${escapeHtml(reveal.slug)}"${kindAttr(reveal)} data-mode="${mode}" data-title="${escapeHtml(title)}"${standalone ? " data-standalone" : ""} data-puzzle="${escapeHtml(encodePuzzle(puzzle))}" style="--tile-n:${maxLen(glyphGroups)};--slot-n:${maxLen(tokens)}">
  <p class="play-bar" hidden></p>
  <header class="reveal-head">
    <h1 class="reveal-title">${escapeHtml(title)}</h1>
    ${note}
    <p class="reveal-howto">Taşlar gizli bir metnin harfleri. <span>O metni kelime kelime bul.</span></p>
  </header>
  <div class="reveal-tiles" role="group" aria-label="Karışık harfler — dokunarak yaz">${tiles}</div>
  <div class="reveal-slots" aria-label="Gizli kaynak: ${shape.join(" · ")} harf">${slots}</div>
  <div class="reveal-dock">
  <p class="reveal-status"><span class="worth" title="Şimdi bilirsen kazanacağın yıldızlar"></span><span><b class="miss-count">0</b> ıska</span><span class="reveal-feedback" aria-live="polite"></span></p>
  <form class="guess-form" autocomplete="off">
    <label class="visually-hidden" for="guess-input">Tahmin</label>
    <input id="guess-input" class="guess-input" name="guess" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Gizli bir kelime">
    <button type="submit" class="btn btn-primary btn-dene">Dene</button>
  </form>
  <div class="reveal-controls">
    <button type="button" class="btn btn-secondary btn-tap-back" aria-label="Son harfi sil">⌫ Sil</button>
    <button type="button" class="btn btn-secondary btn-hint" title="Kısayol: Esc, sonra H">İpucu (3 kaldı)</button>
    <button type="button" class="btn btn-secondary btn-solve btn-text" title="Kısayol: Esc, sonra R">Cevabı göster</button>
  </div>
  </div>
  <div class="reveal-result" hidden>
    <p class="result-line"></p>
    <p class="result-score"></p>
    <div class="result-actions">
      <button type="button" class="btn btn-primary btn-next" hidden>Sıradaki bulmaca</button>
      ${mode === "tek" && opts.nextSlug ? `<a class="btn btn-primary btn-next-puzzle" href="${revealPath(opts.nextSlug)}">Sıradaki bulmaca</a>` : ""}
      <button type="button" class="btn btn-secondary btn-replay">Tekrar oynat</button>
      ${standalone ? COPY_RESULT.replace(" btn-sm", "") : shareMenu(reveal.slug, COPY_RESULT)}
    </div>
    <div class="round-summary" hidden></div>
  </div>
  ${footer}
</section>`;
}

export function revealNotFound(): string {
  return notFoundContent("Anagram bulunamadı", { href: "/vitrin", label: "Vitrine dön" }, " reveal-missing", "Vitrinden kaldırılmış olabilir ya da bağlantı eksik kopyalanmış.");
}

// ---------------------------------------------------------------------------
// Gallery
// ---------------------------------------------------------------------------

/** More letters and more movement make the source harder to spot. */
const LEVELS = ["Kolay", "Orta", "Zor"];

/** Curated puzzles say how well known their answer is; for the rest, length and shuffle decide. */
function difficulty(r: Reveal, puzzle: RevealPuzzle): number {
  if (r.level) return r.level;
  const effort = puzzle.letterCells.length * (0.5 + puzzle.score / 100);
  return effort < 10 ? 1 : effort < 15 ? 2 : 3;
}

function difficultyMark(level: number): string {
  const label = LEVELS[level - 1];
  return `<span class="card-level" data-level="${level}">${label}</span>`;
}

/** Board colour by subject, on the card and on the puzzle itself. The note is public, so this gives nothing away. */
const KINDS: Record<string, string> = {
  tabela: "yer", şehir: "yer", gezi: "yer",
  atasözü: "söz", deyim: "söz",
  roman: "eser", türkü: "eser",
};
function kindAttr(r: Reveal): string {
  const kind = KINDS[(r.note ?? "").toLocaleLowerCase("tr-TR")];
  return kind ? ` data-kind="${kind}"` : "";
}

/** A new ready puzzle leads the gallery every day (Turkish time). */
function puzzleOfTheDay(seeds: Reveal[]): Reveal | null {
  if (seeds.length < 4) return null;
  return seeds[Math.floor((Date.now() + 3 * 3600_000) / 86_400_000) % seeds.length];
}

export function galleryCard(r: Reveal): string {
  const p = buildPuzzle(r);
  const puzzle = isPuzzle(p) ? p : null;
  const glyphGroups = tileGlyphs(r.words);
  let used = 0;
  const shown = glyphGroups.filter((g, i) => (used += g.length) <= CARD_TILES || i === 0);
  const more = glyphGroups.length - shown.length;
  const mosaic = shown
    .map((glyphs) => `<span class="mini-word">${glyphs.map((g) => `<span class="mini-tile">${escapeHtml(g)}</span>`).join("")}</span>`)
    .join("") + (more > 0 ? `<span class="mini-more">ve ${more} kelime daha</span>` : "");
  const meta: string[] = [];
  if (r.seed) {
    if (r.note) meta.push(`<span class="card-kind">${escapeHtml(r.note)}</span>`);
  } else {
    meta.push(`<span>${new Date(r.createdAt).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}</span>`);
  }
  if (puzzle) {
    meta.push(`<span>${puzzle.letterCells.length} harf</span>`);
  }
  // Untitled ones share names; their words tell which one goes.
  const name = escapeHtml(r.title || r.words.join(" "));
  const remove = r.seed
    ? ""
    : `<button type="button" class="btn btn-quiet btn-sm card-remove"
    hx-delete="${revealPath(r.slug)}"
    hx-confirm="“${name}” vitrinden kaldırılsın mı? Paylaştığın bağlantı da çalışmaz olur."
    data-confirm-label="Kaldır"
    hx-target="closest .gallery-card"
    hx-swap="outerHTML" aria-label="Kaldır: ${name}">Kaldır</button>`;
  return `<article class="gallery-card" data-slug="${escapeHtml(r.slug)}"${kindAttr(r)}${puzzle ? ` data-level="${difficulty(r, puzzle)}"` : ""}>
  <div class="card-mosaic" aria-hidden="true" style="--mini-n:${maxLen(shown)}">${mosaic}</div>
  <div class="card-body">
  <h3 class="card-title"><a class="card-link" href="${revealPath(r.slug)}">${escapeHtml(displayTitle(r))}</a></h3>
  ${puzzle ? difficultyMark(difficulty(r, puzzle)) : ""}
  <span class="card-source">${escapeHtml(r.sourceText)}</span>
  <p class="card-meta">${meta.join(", ")}</p>
  <div class="card-foot">
    <span class="card-play btn btn-primary" aria-hidden="true">Çöz</span>
    <span class="card-stars" data-slug="${escapeHtml(r.slug)}" title="En iyi skorun"></span>
    ${remove}
  </div>
  </div>
</article>`;
}

function galleryCount(total: number, oob = false): string {
  return `<span class="gallery-count" id="gallery-count"${oob ? ' hx-swap-oob="true"' : ""}>· ${total} anagram</span>`;
}

function userRevealsSection(userReveals: Reveal[], oob = false): string {
  const inner = userReveals.length > 0
    ? `<div class="gallery-grid">${userReveals.map(galleryCard).join("\n")}
${userReveals.length > 2 ? "" : `<a class="gallery-add" href="/"><strong>Yeni bir anagram bul</strong><span>Bütün harfleri kullanınca “Vitrinde sergile” ile buraya ekle.</span></a>`}</div>`
    : `<p class="empty-state">Henüz sergilenen bir anagram yok. Bir denemede bütün harfleri kullanınca çıkan “Vitrinde sergile” düğmesiyle buraya ekleyebilirsin.</p>`;
  return `<div id="user-reveals"${oob ? ' hx-swap-oob="true"' : ""}>${inner}</div>`;
}

/** OOB updates sent with DELETE /r/:slug: header count, and the empty state once no user reveal is left. */
export function galleryAfterDelete(userReveals: Reveal[], seeds: Reveal[]): string {
  const count = galleryCount(userReveals.length + seeds.length, true);
  return userReveals.length > 0 ? count : count + userRevealsSection(userReveals, true);
}

export function galleryContent(userReveals: Reveal[], seeds: Reveal[]): string {
  const total = userReveals.length + seeds.length;
  const userGrid = userRevealsSection(userReveals);
  const today = puzzleOfTheDay(seeds);
  const seedGrid = seeds.length > 0 ? `<div class="gallery-grid">${seeds.filter((s) => s !== today).map(galleryCard).join("\n")}</div>` : "";
  return `<section class="gallery">
  <header class="gallery-head">
    <div class="gallery-intro">
      <h1>Vitrin ${galleryCount(total)}</h1>
      <p>Her kart bir bulmaca: karışık harflerin geldiği gizli metni bul.</p>
    </div>
    <button type="button" class="btn btn-primary btn-kendini-sina" title="Hazır bulmacaları art arda sorar">Kendini sına</button>
    <div class="gallery-filters">
      <fieldset class="level-filter"><legend class="visually-hidden">Zorluk</legend>${["Hepsi", ...LEVELS]
        .map((label, i) => `<label><input type="radio" name="level" id="level-${i}"${i === 0 ? " checked" : ""}>${label}</label>`)
        .join("")}</fieldset>
      <label class="gallery-toggle"><input type="checkbox" id="show-sources"> Cevapları göster</label>
      <label class="gallery-toggle" id="unsolved-filter" hidden><input type="checkbox" id="only-unsolved"> Yalnızca çözmediklerim</label>
    </div>
  </header>
  ${today ? `<div class="gallery-feature"><div class="gallery-section-head"><h2>Günün bulmacası</h2><span class="section-note">${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}</span></div>\n  ${galleryCard(today)}</div>` : ""}
  <div class="gallery-section-head head-mine"><h2>Senin anagramların</h2>${userReveals.length > 3 ? `<button type="button" class="btn btn-quiet btn-sm btn-all-mine">Hepsini göster (${userReveals.length})</button>` : ""}${userReveals.length > 2 ? `<a href="/">Yeni bir anagram bul</a>` : ""}</div>
  ${userGrid}
  ${seeds.length > 0 ? `<div class="gallery-section-head"><h2>Hazır bulmacalar</h2></div>\n  ${seedGrid}` : ""}
</section>`;
}

// ---------------------------------------------------------------------------
// Workspace hooks (Sergile flow)
// ---------------------------------------------------------------------------

export function sergileButton(attemptId: string, ci: number): string {
  return `<button type="button" class="btn btn-sm btn-sergile"
    hx-get="/attempts/${encodeURIComponent(attemptId)}/reveal-form?ci=${ci}"
    hx-target="#reveal-slot-${ci}"
    hx-swap="innerHTML"
    title="Bu anagramı vitrine koy">Sergile</button>`;
}

export function revealBadge(slug: string): string {
  return `<a class="reveal-badge" href="${revealPath(slug)}" title="Vitrindeki sayfasını aç">Vitrinde</a>`;
}

/** The summary marker span: badge when a reveal exists, Sergile otherwise. */
export function revealMark(attemptId: string, ci: number, slug: string | null, oob = false): string {
  return `<span id="reveal-mark-${ci}" class="reveal-mark"${oob ? ' hx-swap-oob="true"' : ""}>${slug ? revealBadge(slug) : sergileButton(attemptId, ci)}</span>`;
}

/** The same action on the finished-anagram board, where the eye is. */
export function revealCta(attemptId: string, ci: number, slug: string | null, oob = false): string {
  return `<div id="reveal-cta-${ci}" class="reveal-cta"${oob ? ' hx-swap-oob="true"' : ""}>${
    slug
      ? `<a class="btn btn-cta" href="${revealPath(slug)}">Vitrindeki sayfasını aç</a>`
      : `<button type="button" class="btn btn-cta btn-sergile-cta"
    hx-get="/attempts/${encodeURIComponent(attemptId)}/reveal-form?ci=${ci}"
    hx-target="#reveal-slot-${ci}"
    hx-swap="innerHTML">Vitrinde sergile</button>`
  }</div>`;
}

export function revealForm(attemptId: string, ci: number): string {
  return `<form class="reveal-form"
  hx-post="/attempts/${encodeURIComponent(attemptId)}/reveals"
  hx-target="#reveal-slot-${ci}"
  hx-swap="innerHTML">
  <input type="hidden" name="ci" value="${ci}">
  <div class="form-group">
    <label for="reveal-title-${ci}">Başlık <span class="form-optional">(isteğe bağlı)</span></label>
    <input type="text" id="reveal-title-${ci}" name="title" maxlength="${TITLE_MAX}" placeholder="Örneğin: Şairin çilesi" autocomplete="off">
  </div>
  <div class="form-group">
    <label for="reveal-note-${ci}">Not <span class="form-optional">(isteğe bağlı)</span></label>
    <input type="text" id="reveal-note-${ci}" name="note" maxlength="${NOTE_MAX}" placeholder="Ör. bir ipucu ya da ithaf" autocomplete="off">
  </div>
  <div class="reveal-form-actions">
    <button type="submit" class="btn btn-primary">Vitrinde sergile</button>
    <button type="button" class="btn btn-secondary btn-reveal-cancel">Vazgeç</button>
  </div>
</form>`;
}

export function revealError(message: string): string {
  return `<div class="reveal-error" role="alert">${escapeHtml(message)} <button type="button" class="btn btn-secondary btn-sm btn-reveal-cancel">Kapat</button></div>`;
}

export function revealCreated(reveal: Reveal, reused = false): string {
  const path = revealPath(reveal.slug);
  const heading = reused
    ? `Bu anagram zaten sergilenmiş: ${escapeHtml(displayTitle(reveal))}`
    : `Vitrinde sergilendi: ${escapeHtml(displayTitle(reveal))}`;
  return `<div class="reveal-created">
  <p class="reveal-created-title">${heading}</p>
  <div class="reveal-created-actions">
    <a class="btn btn-primary btn-sm" href="${path}" target="_blank" rel="noopener">Bulmacayı aç</a>
    <button type="button" class="btn btn-secondary btn-sm btn-copy" data-copy-path="${path}">Bağlantıyı kopyala</button>
    ${sendPanel(reveal.slug)}
  </div>
</div>`;
}

// ---------------------------------------------------------------------------
// Share card (SVG; PNG is rasterized client-side from it)
// ---------------------------------------------------------------------------

export const CARD_W = 1200;
export const CARD_H = 630;
const CARD_CONTENT_W = 1040;
const CARD_MAX_LINES = 3;

export type CardLayout =
  | { mode: "tiles"; size: number; lines: number[][] }
  | { mode: "text" };

const tileGap = (size: number) => Math.round(size * 0.1);
const wordGap = (size: number) => Math.round(size * 0.5);
const wordWidth = (len: number, size: number) => len * size + (len - 1) * tileGap(size);

/**
 * Fit the anagram's words as tile rows into the card's content box: tiles
 * start at 64px and shrink by 4px down to 28px, at most 3 lines, words never
 * break. Returns `{ mode: "text" }` when nothing fits.
 */
export function layoutCardTiles(wordLengths: number[]): CardLayout {
  for (let size = 64; size >= 28; size -= 4) {
    if (wordLengths.some((len) => wordWidth(len, size) > CARD_CONTENT_W)) continue;
    const lines: number[][] = [];
    let width = 0;
    wordLengths.forEach((len, i) => {
      const w = wordWidth(len, size);
      const cur = lines[lines.length - 1];
      if (cur && width + wordGap(size) + w <= CARD_CONTENT_W) {
        cur.push(i);
        width += wordGap(size) + w;
      } else {
        lines.push([i]);
        width = w;
      }
    });
    if (lines.length <= CARD_MAX_LINES) return { mode: "tiles", size, lines };
  }
  return { mode: "text" };
}

/** Wrap words into at most `maxLines` lines of ~`perLine` chars, "…" when cut. */
function wrapText(words: string[], perLine: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && [...last].length + 1 + [...w].length <= perLine) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]} …`;
    return kept;
  }
  return lines;
}

const CARD_COLORS = {
  // Mirrors --color-board / --color-tile in style.css.
  board: "#1f4a40",
  tile: "#f7f0df",
  edge: "#cbbb98",
  ink: "#2a2720",
  text: "#f5f1e6",
  muted: "#b9d0c6",
};

/**
 * 1200×630 share card: title, the anagram as mosaic tiles (or wrapped text
 * when it doesn't fit), and the source in italic — or "?" groups with
 * `hideSource` (a teaser that doesn't spoil). All text is escaped.
 */
export function revealCardSvg(r: Reveal, opts: { hideSource?: boolean } = {}): string {
  const c = CARD_COLORS;
  const glyphs = tileGlyphs(r.words);
  const layout = layoutCardTiles(glyphs.map((g) => g.length));
  const parts: string[] = [];
  const midY = 300;

  if (layout.mode === "tiles") {
    const { size, lines } = layout;
    const lineH = size + Math.round(size * 0.3);
    const top = midY - (lines.length * lineH - (lineH - size)) / 2;
    lines.forEach((wordIdxs, li) => {
      const widths = wordIdxs.map((i) => wordWidth(glyphs[i].length, size));
      const total = widths.reduce((s, w) => s + w, 0) + wordGap(size) * (wordIdxs.length - 1);
      let x = (CARD_W - total) / 2;
      const y = top + li * lineH;
      wordIdxs.forEach((wi, k) => {
        glyphs[wi].forEach((g, gi) => {
          const tx = x + gi * (size + tileGap(size));
          parts.push(`<rect x="${tx.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${size}" rx="${Math.round(size * 0.1)}" fill="${c.edge}"/>`);
          parts.push(`<rect x="${tx.toFixed(1)}" y="${y.toFixed(1)}" width="${size}" height="${Math.round(size * 0.93)}" rx="${Math.round(size * 0.1)}" fill="${c.tile}"/>`);
          parts.push(`<text x="${(tx + size / 2).toFixed(1)}" y="${(y + size * 0.68).toFixed(1)}" font-size="${Math.round(size * 0.52)}" text-anchor="middle" font-family="Bitter, Georgia, serif" font-weight="600" fill="${c.ink}">${escapeHtml(g)}</text>`);
        });
        x += widths[k] + wordGap(size);
      });
    });
  } else {
    const lines = wrapText(glyphs.map((g) => g.join("")), 36, CARD_MAX_LINES);
    const lineH = 62;
    const top = midY - ((lines.length - 1) * lineH) / 2 + 18;
    parts.push(`<text text-anchor="middle" font-family="Bitter, Georgia, serif" font-weight="600" font-size="48" letter-spacing="4" fill="${c.text}">${lines
      .map((l, i) => `<tspan x="${CARD_W / 2}" y="${top + i * lineH}">${escapeHtml(l)}</tspan>`)
      .join("")}</text>`);
  }

  const sourceText = opts.hideSource
    ? r.sourceText.split(/\s+/).filter(Boolean).map((w) => "?".repeat([...w].length)).join(" · ")
    : r.sourceText.toLocaleUpperCase("tr-TR");
  const source = wrapText(sourceText.split(/(?<=\S)\s+/), 48, 1)[0] ?? "";
  const title = displayTitle(r);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
<rect width="${CARD_W}" height="${CARD_H}" fill="${c.board}"/>
<text x="${CARD_W / 2}" y="118" text-anchor="middle" font-family="Bitter, Georgia, serif" font-weight="600" font-size="40" letter-spacing="2" fill="${c.text}">${escapeHtml(title)}</text>
${parts.join("\n")}
<text x="${CARD_W / 2}" y="510" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="30" letter-spacing="${opts.hideSource ? 4 : 1}" fill="${opts.hideSource ? c.muted : c.text}">${opts.hideSource ? "" : "= "}${escapeHtml(source)}</text>
<text x="${CARD_W - 72}" y="${CARD_H - 62}" text-anchor="end" font-family="Bitter, Georgia, serif" font-weight="700" font-size="24" fill="${c.muted}">Anagramcı</text>
</svg>`;
}

const COPY_RESULT = `<button type="button" class="btn btn-secondary btn-sm btn-copy-result">Sonucu kopyala</button>`;

/** Share-menu entries for the result area (server pages only). */
export function shareMenu(slug: string, first = ""): string {
  const card = `${revealPath(slug)}/card.svg`;
  const s = escapeHtml(slug);
  return `<details class="send-panel share-menu">
  <summary class="btn btn-secondary">Paylaş</summary>
  <div class="send-panel-body">
    <button type="button" class="btn btn-primary btn-sm btn-copy" data-copy-path="${revealPath(slug)}">Bağlantıyı kopyala</button>
    ${first}
    <button type="button" class="btn btn-secondary btn-sm btn-card-png" data-src="${card}" data-name="anagram-${s}.png">Resim olarak indir</button>
    <details class="share-more">
      <summary>Diğer biçimler</summary>
      <a href="${revealPath(slug)}/bulmaca.html" download="anagram-${s}.html">Bulmaca dosyası (HTML)</a>
      <a href="${card}?indir=1" download="anagram-${s}.svg">Cevaplı kart (SVG)</a>
      <a href="${card}?gizli=1&amp;indir=1" download="anagram-${s}-bilmece.svg">Cevapsız kart (SVG)</a>
    </details>
  </div>
</details>`;
}
