import { getMappings, saveMappings } from "../store/mappings";
import { letterUsage } from "../store/wordlists";
import { mappingEditor, usageNote } from "../templates/components";

function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

export async function handleSettingsRoute(req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  // GET /settings/mappings/:wordListId — Load mapping editor fragment
  const getMappingMatch = path.match(/^\/settings\/mappings\/([^/]+)$/);
  if (method === "GET" && getMappingMatch) {
    const wordListId = decodeURIComponent(getMappingMatch[1]);
    const mapping = getMappings(wordListId);
    return html(mappingEditor(mapping.pairs, wordListId, mapping.version, (l) => letterUsage(wordListId, l)));
  }

  // GET /settings/mappings/:wordListId/usage?letter= — What a mapping being typed would reach
  const usageMatch = path.match(/^\/settings\/mappings\/([^/]+)\/usage$/);
  if (method === "GET" && usageMatch) {
    const letter = (url.searchParams.get("letter") ?? "").trim().toLocaleLowerCase("tr-TR");
    return html([...letter].length === 1 ? usageNote(letterUsage(decodeURIComponent(usageMatch[1]), letter)) : "");
  }

  // PUT /settings/mappings/:wordListId — Save mapping pairs
  if (method === "PUT" && getMappingMatch) {
    const wordListId = decodeURIComponent(getMappingMatch[1]);
    const formData = await req.formData();

    // Collect pairs from form: from_0, to_0, from_1, to_1, ...
    // The form uses name="from" and name="to" for each pair row
    const fromValues = formData.getAll("from");
    const toValues = formData.getAll("to");

    const pairs: [string, string][] = [];
    const count = Math.min(fromValues.length, toValues.length);
    for (let i = 0; i < count; i++) {
      const from = (fromValues[i] as string).trim();
      const to = (toValues[i] as string).trim();
      // The first mapping of a letter wins (the form refuses a second one).
      if (from && to && from !== to && !pairs.some(([f]) => f === from)) {
        pairs.push([from, to]);
      }
    }

    // An unchanged save must not bump the version: it would flag every old attempt as stale.
    const changed = JSON.stringify(pairs) !== JSON.stringify(getMappings(wordListId).pairs);
    if (changed) saveMappings(wordListId, pairs);

    const updated = getMappings(wordListId);
    return html(mappingEditor(updated.pairs, wordListId, updated.version, (l) => letterUsage(wordListId, l), changed ? "Kaydedildi" : "Değişiklik yok"));
  }

  return null;
}
