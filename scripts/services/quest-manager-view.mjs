/** Pure presentation helpers. Never mutate Quest documents or Actor progress. */
import {STATUS_LABELS} from "../constants.mjs";

export const QUEST_CATEGORIES = Object.freeze(["all","gm","available","accepted","finished"]);

/** Folders reflect global status; this view optionally divides Available Quests by pending Characters. */
export function questCategory(status, pendingCharacters = 0) {
  if (status === "inactive") return "finished";
  if (status !== "available") return "gm";
  return Number(pendingCharacters) > 0 ? "accepted" : "available";
}

/** Label for the GM windows: an Available Quest somebody is still playing reads Accepted. */
export function questStateLabel(data = {}) {
  const status = data.status ?? "unavailable";
  const pending = (data.assignees ?? []).some(id => !["completed","failed"].includes(data.progress?.[id]?.status));
  return questCategory(status, pending ? 1 : 0) === "accepted" ? "Accepted" : STATUS_LABELS[status] ?? "Draft";
}

export function normalizeQuestSearch(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
}

export function questMatches(entry, query = "") {
  const needle = normalizeQuestSearch(query);
  return !needle || normalizeQuestSearch(`${entry.name ?? ""} ${entry.faction ?? ""}`).includes(needle);
}

/** A Quest without a suggested level fits every level. */
export function levelMatches(entry, level) {
  const wanted = Number(level);
  if (!wanted) return true;
  const min = Number(entry.levelMin) || 0, max = Number(entry.levelMax) || Infinity;
  return wanted >= min && wanted <= max;
}

/** The single next step the Manager offers as the main button. */
export function mainAction({status, active = 0, assigned = 0, pending = false}) {
  if (pending) return "turnin";
  if (status === "unavailable") return "available";
  if (status === "inactive") return "results";
  if (active > 0) return "turnin";
  return assigned > 0 ? "inactive" : "give";
}

export function questCategoryCounts(entries, query = "") {
  const counts = Object.fromEntries(QUEST_CATEGORIES.map(category => [category,0]));
  for (const entry of entries) {
    if (!questMatches(entry,query)) continue;
    counts.all++;
    if (Object.hasOwn(counts,entry.category)) counts[entry.category]++;
  }
  return counts;
}
