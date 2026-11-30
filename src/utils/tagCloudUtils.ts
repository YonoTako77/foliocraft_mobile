/**
 * Pure utilities for tag normalization, cross-section tag cloud aggregation,
 * AND/OR multi-tag filtering, frequency weighting, and tag auto-suggestions.
 */

export type TagMatchMode = 'and' | 'or';

export type TagWeightTier = 1 | 2 | 3;

export interface TagCloudItem {
  tag: string;
  count: number;
  weight: TagWeightTier;
}

/**
 * Normalizes a single user-entered tag string:
 * trims whitespace, removes leading `#` / `＃`, collapses internal spaces.
 */
export function normalizeTagString(raw: string): string {
  return raw
    .trim()
    .replace(/^[#＃]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes and deduplicates an unknown tag array into clean strings.
 */
export function normalizeTagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const cleaned = normalizeTagString(entry);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

/**
 * Aggregates tag frequencies across any collection of tag lists.
 * - Each item's own tags are deduplicated so a single item counts at most once per tag.
 * - Sorted by frequency descending, then Japanese locale ascending.
 * - Assigns a subtle 3-tier visual weight (1 = normal, 2 = medium, 3 = prominent).
 */
export function buildTagCloudItems(
  tagLists: ReadonlyArray<readonly string[] | undefined>
): TagCloudItem[] {
  const counts = new Map<string, number>();

  for (const list of tagLists) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const seenInItem = new Set<string>();
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      const cleaned = normalizeTagString(raw);
      if (!cleaned || seenInItem.has(cleaned)) continue;
      seenInItem.add(cleaned);
      counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
    }
  }

  if (counts.size === 0) return [];

  const sorted = Array.from(counts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0], 'ja');
  });

  const maxCount = sorted[0][1];
  const minCount = sorted[sorted.length - 1][1];

  return sorted.map(([tag, count]) => {
    let weight: TagWeightTier = 1;
    if (maxCount === minCount) {
      weight = count >= 3 ? 2 : 1;
    } else {
      const ratio = (count - minCount) / (maxCount - minCount);
      if (ratio >= 0.65 && count >= 2) {
        weight = 3;
      } else if (ratio >= 0.25 && count >= 2) {
        weight = 2;
      } else {
        weight = 1;
      }
    }
    return { tag, count, weight };
  });
}

/**
 * Checks whether an item's tags match the currently selected filter tags
 * according to the active match mode ('and' or 'or').
 */
export function matchesSelectedTags(
  itemTags: readonly string[] | undefined,
  selectedTags: readonly string[],
  matchMode: TagMatchMode
): boolean {
  if (selectedTags.length === 0) return true;
  if (!Array.isArray(itemTags) || itemTags.length === 0) return false;

  const normalizedSet = new Set<string>();
  for (const t of itemTags) {
    if (typeof t === 'string') {
      const cleaned = normalizeTagString(t);
      if (cleaned) normalizedSet.add(cleaned);
    }
  }

  if (matchMode === 'or') {
    return selectedTags.some((tag) => normalizedSet.has(tag));
  }
  return selectedTags.every((tag) => normalizedSet.has(tag));
}

/**
 * Toggles a tag in the active selection list while preserving selection order.
 */
export function toggleTagInSelection(selectedTags: readonly string[], tag: string): string[] {
  const cleaned = normalizeTagString(tag);
  if (!cleaned) return [...selectedTags];
  if (selectedTags.includes(cleaned)) {
    return selectedTags.filter((t) => t !== cleaned);
  }
  return [...selectedTags, cleaned];
}

/**
 * Returns existing project tags suitable as auto-suggestions for a tag input,
 * excluding tags already attached to the item and matching the current draft query.
 */
export function getTagSuggestions(
  allTagItems: readonly TagCloudItem[],
  currentTags: readonly string[] | undefined,
  query: string,
  limit = 10
): TagCloudItem[] {
  const existing = new Set(normalizeTagList(currentTags));
  const q = normalizeTagString(query).toLowerCase();

  const matches: TagCloudItem[] = [];
  for (const item of allTagItems) {
    if (existing.has(item.tag)) continue;
    if (q && !item.tag.toLowerCase().includes(q)) continue;
    matches.push(item);
    if (matches.length >= limit) break;
  }
  return matches;
}

/**
 * Parses a YAML inline tag array like `[伏線, "関係性", '第1章']` used in frontmatter.
 */
export function parseInlineYamlTags(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const inner = trimmed.startsWith('[') && trimmed.endsWith(']')
    ? trimmed.slice(1, -1).trim()
    : trimmed;
  if (!inner) return [];

  const parts: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (quote && ch === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ',') {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    parts.push(current);
  }

  return normalizeTagList(parts);
}

/**
 * Formats tags into a safe single-line YAML array scalar list.
 */
export function formatInlineYamlTags(tags: readonly string[] | undefined): string {
  const normalized = normalizeTagList(tags);
  if (normalized.length === 0) return '[]';
  const encoded = normalized.map((tag) => {
    if (/[,[\]{}:#"'\\]|^\s|\s$/.test(tag)) {
      return `"${tag.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }
    return tag;
  });
  return `[${encoded.join(', ')}]`;
}
