import { listAttempts, getAttempt } from "../store/attempts";
import { listWordLists, getWordList, letterUsage } from "../store/wordlists";
import { listMappings, getMappings } from "../store/mappings";
import { computeWorkspaceData, computeSuggestionsData } from "./attempts";
import { layout, notFoundContent } from "../templates/layout";
import {
  escapeHtml,
  homePageContent,
  workspaceContent,
  settingsPageContent,
} from "../templates/components";
import type { SuggestionsData } from "../templates/components";
import type { MappingData } from "../store/mappings";
import { lookupRevealSlug } from "../store/reveals";

function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export function handlePageRoute(req: Request): Response | null {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  // GET / — Home page
  if (method === "GET" && path === "/") {
    const attempts = listAttempts();
    const wordLists = listWordLists();
    const allMappings = listMappings();

    const mappingsByList = new Map<string, MappingData>();
    for (const m of allMappings) {
      mappingsByList.set(m.wordListId, { pairs: m.pairs, version: m.version });
    }

    const body = layout("Denemeler", homePageContent(attempts, wordLists, mappingsByList, lookupRevealSlug), { active: "home" });
    return html(body);
  }

  // GET /attempts/:id — Workspace page
  const attemptMatch = path.match(/^\/attempts\/([^/]+)$/);
  if (method === "GET" && attemptMatch) {
    const id = decodeURIComponent(attemptMatch[1]);
    const attempt = getAttempt(id);
    if (!attempt) {
      return html(layout("Bulunamadı", notFoundContent("Bu deneme bulunamadı")), 404);
    }

    const wordList = getWordList(attempt.wordListId);
    const wordListName = wordList ? wordList.name : "Bilinmeyen liste";

    const remainingPools: Map<string, number>[] = [];
    const suggestionsPerCombination: SuggestionsData[] = [];
    for (let ci = 0; ci < attempt.combinations.length; ci++) {
      // Tamamla is lazy-loaded per block on page load (see fillSection placeholder).
      const data = computeWorkspaceData(attempt, ci);
      remainingPools.push(data.remainingPool);
      suggestionsPerCombination.push(computeSuggestionsData(data));
    }

    // Compare the pairs, not versions: a change that was undone changes nothing here.
    const currentMapping = getMappings(attempt.wordListId);
    const mappingStale = JSON.stringify(currentMapping.pairs) !== JSON.stringify(attempt.mappingSnapshot);

    const revealSlugs = attempt.combinations.map((words) => lookupRevealSlug(attempt.id, words));

    const body = layout(
      escapeHtml(attempt.sourceText),
      `<div class="workspace">${workspaceContent(attempt, remainingPools, wordListName, mappingStale, suggestionsPerCombination, revealSlugs)}</div>`,
      { active: "home" },
    );
    return html(body);
  }

  // GET /settings — Settings page
  if (method === "GET" && path === "/settings") {
    const wordLists = listWordLists();
    const requestedListId = url.searchParams.get("list");
    const currentListId = requestedListId ?? (wordLists.length > 0 ? wordLists[0].id : null);

    let currentMapping: MappingData | null = null;
    if (currentListId) {
      currentMapping = getMappings(currentListId);
    }

    const body = layout(
      "Ayarlar",
      settingsPageContent(wordLists, currentListId, currentMapping, (l) => letterUsage(currentListId ?? "", l)),
      { active: "settings" },
    );
    return html(body);
  }

  // GET /static/* — Serve static files
  if (method === "GET" && path.startsWith("/static/")) {
    const filePath = path.slice(1); // Remove leading slash: "static/..."
    const file = Bun.file(filePath);

    // Determine content type from extension
    const ext = path.substring(path.lastIndexOf("."));
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";

    return new Response(file, {
      headers: { "Content-Type": contentType },
    });
  }

  return null;
}
