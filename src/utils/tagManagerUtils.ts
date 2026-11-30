/**
 * Pure utilities for the Project Tag Manager:
 * - Cross-section tag catalog & usage index (ideas, world, scenes, illustrations)
 * - Typo & orthographical variant auto-detection (Option 1)
 * - Scoped batch rename / merge / delete across selected sections (Option 2)
 * - Lightweight Undo snapshot capture & restore (Option 3)
 */

import type { ScenarioWorkspace } from '../types/scenario';
import { normalizeTagList, normalizeTagString } from './tagCloudUtils';

export type TagSectionKey = 'idea' | 'world' | 'scene' | 'illustration';

export const ALL_TAG_SECTIONS: readonly TagSectionKey[] = [
  'idea',
  'world',
  'scene',
  'illustration',
];

export const TAG_SECTION_LABELS: Record<TagSectionKey, string> = {
  idea: 'アイディア',
  world: '世界観',
  scene: 'シーン',
  illustration: 'イラスト',
};

export interface TagUsageEntry {
  section: TagSectionKey;
  id: string;
  title: string;
  folder?: string;
}

export interface TagCatalogEntry {
  tag: string;
  totalCount: number;
  sectionCounts: Record<TagSectionKey, number>;
  usages: TagUsageEntry[];
}

export interface TagVariantSuggestion {
  id: string;
  primaryTag: string;
  variantTag: string;
  primaryCount: number;
  variantCount: number;
  reason: 'normalized' | 'similar';
  reasonLabel: string;
}

export interface TagMutationSnapshot {
  description: string;
  ideas: Record<string, string[] | undefined>;
  worldSettings: Record<string, string[] | undefined>;
  scenes: Record<string, string[] | undefined>;
  illustrations: Record<string, string[] | undefined>;
  sidebarSelectedTags: string[];
}

export interface TagMutationResult {
  workspace: ScenarioWorkspace;
  nextSidebarSelectedTags: string[];
  affectedItemCount: number;
  changedSections: TagSectionKey[];
}

function emptySectionCounts(): Record<TagSectionKey, number> {
  return {
    idea: 0,
    world: 0,
    scene: 0,
    illustration: 0,
  };
}

/**
 * Builds a complete project-wide tag catalog with per-section counts and exact usage locations.
 */
export function buildTagCatalog(workspace: ScenarioWorkspace): TagCatalogEntry[] {
  const map = new Map<string, TagCatalogEntry>();

  const registerItem = (
    section: TagSectionKey,
    id: string,
    title: string,
    folder: string | undefined,
    rawTags: string[] | undefined
  ) => {
    const cleanTags = normalizeTagList(rawTags);
    if (cleanTags.length === 0) return;

    for (const tag of cleanTags) {
      let entry = map.get(tag);
      if (!entry) {
        entry = {
          tag,
          totalCount: 0,
          sectionCounts: emptySectionCounts(),
          usages: [],
        };
        map.set(tag, entry);
      }
      entry.totalCount += 1;
      entry.sectionCounts[section] += 1;
      entry.usages.push({ section, id, title, folder });
    }
  };

  for (const idea of workspace.ideas ?? []) {
    registerItem('idea', idea.id, idea.title || '無題のアイディア', idea.folder, idea.tags);
  }
  for (const world of workspace.worldSettings ?? []) {
    registerItem('world', world.id, world.name || world.id, world.folder, world.tags);
  }
  for (const scene of workspace.scenes) {
    registerItem('scene', scene.sceneId, scene.title || scene.sceneId, scene.folder, scene.tags);
  }
  for (const illust of workspace.illustrations ?? []) {
    registerItem('illustration', illust.id, illust.title || illust.id, illust.folder, illust.tags);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.tag.localeCompare(b.tag, 'ja');
  });
}

/**
 * Converts Katakana characters (ァ-ヶ) to Hiragana (ぁ-ゖ) for variant comparison.
 */
function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

/**
 * Normalizes a tag for orthographical variant comparison:
 * - NFKC (fullwidth alnum/symbols -> halfwidth)
 * - lowercase
 * - Katakana -> Hiragana
 * - removes spaces, hyphens, underscores, middle dots, slashes
 */
export function normalizeForVariantComparison(tag: string): string {
  const nfkc = normalizeTagString(tag).normalize('NFKC').toLowerCase();
  const hira = katakanaToHiragana(nfkc);
  return hira.replace(/[\s\-_‐‑‒–—―・･/／]+/g, '');
}

/**
 * Computes Levenshtein edit distance between two strings (optimized for short tag labels).
 */
export function levenshteinDistance(a: string, b: string): number {
  const arrA = Array.from(a);
  const arrB = Array.from(b);
  const m = arrA.length;
  const n = arrB.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const chA = arrA[i - 1];
    for (let j = 1; j <= n; j += 1) {
      const cost = chA === arrB[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n];
}

/**
 * Detects potential orthographical variants and typo pairs among project tags (Option 1).
 * Returns pairs ordered with the higher-frequency tag as `primaryTag`.
 */
export function detectTagVariantSuggestions(
  catalog: readonly TagCatalogEntry[],
  maxSuggestions = 40
): TagVariantSuggestion[] {
  if (catalog.length < 2) return [];

  const prepared = catalog.map((entry) => ({
    entry,
    normKey: normalizeForVariantComparison(entry.tag),
    normLen: Array.from(normalizeForVariantComparison(entry.tag)).length,
  }));

  const suggestions: TagVariantSuggestion[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const a = prepared[i];
      const b = prepared[j];
      if (!a.normKey || !b.normKey) continue;

      let reason: 'normalized' | 'similar' | null = null;
      let reasonLabel = '';

      if (a.normKey === b.normKey) {
        reason = 'normalized';
        reasonLabel = '表記ゆれ（カナ・全半角・記号差）';
      } else {
        const minLen = Math.min(a.normLen, b.normLen);
        const maxLen = Math.max(a.normLen, b.normLen);
        const lenDiff = maxLen - minLen;
        if (minLen >= 3 && lenDiff <= 2) {
          const dist = levenshteinDistance(a.normKey, b.normKey);
          if (dist === 1 || (minLen >= 5 && dist === 2)) {
            reason = 'similar';
            reasonLabel = dist === 1 ? '類似スペル（1文字差）' : '類似スペル（2文字差）';
          }
        }
      }

      if (!reason) continue;

      // Higher count becomes primary; tie-break by Japanese locale
      let primary = a.entry;
      let variant = b.entry;
      if (
        b.entry.totalCount > a.entry.totalCount ||
        (b.entry.totalCount === a.entry.totalCount &&
          b.entry.tag.localeCompare(a.entry.tag, 'ja') < 0)
      ) {
        primary = b.entry;
        variant = a.entry;
      }

      const pairKey = `${primary.tag}\u0000${variant.tag}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      suggestions.push({
        id: pairKey,
        primaryTag: primary.tag,
        variantTag: variant.tag,
        primaryCount: primary.totalCount,
        variantCount: variant.totalCount,
        reason,
        reasonLabel,
      });
    }
  }

  // Sort normalized variants first, then by combined usage count descending
  suggestions.sort((a, b) => {
    if (a.reason !== b.reason) {
      return a.reason === 'normalized' ? -1 : 1;
    }
    const sumA = a.primaryCount + a.variantCount;
    const sumB = b.primaryCount + b.variantCount;
    if (sumB !== sumA) return sumB - sumA;
    return a.primaryTag.localeCompare(b.primaryTag, 'ja');
  });

  return suggestions.slice(0, maxSuggestions);
}

/**
 * Captures a lightweight tag-only Undo snapshot across all 4 sections (Option 3).
 */
export function captureTagMutationSnapshot(
  workspace: ScenarioWorkspace,
  sidebarSelectedTags: readonly string[],
  description: string
): TagMutationSnapshot {
  const ideas: Record<string, string[] | undefined> = {};
  for (const item of workspace.ideas ?? []) {
    ideas[item.id] = item.tags ? [...item.tags] : undefined;
  }
  const worldSettings: Record<string, string[] | undefined> = {};
  for (const item of workspace.worldSettings ?? []) {
    worldSettings[item.id] = item.tags ? [...item.tags] : undefined;
  }
  const scenes: Record<string, string[] | undefined> = {};
  for (const item of workspace.scenes) {
    scenes[item.sceneId] = item.tags ? [...item.tags] : undefined;
  }
  const illustrations: Record<string, string[] | undefined> = {};
  for (const item of workspace.illustrations ?? []) {
    illustrations[item.id] = item.tags ? [...item.tags] : undefined;
  }

  return {
    description,
    ideas,
    worldSettings,
    scenes,
    illustrations,
    sidebarSelectedTags: [...sidebarSelectedTags],
  };
}

/**
 * Restores a previously captured tag snapshot without overwriting unrelated content edits (Option 3).
 */
export function restoreTagMutationSnapshot(
  workspace: ScenarioWorkspace,
  snapshot: TagMutationSnapshot
): { workspace: ScenarioWorkspace; sidebarSelectedTags: string[] } {
  const now = new Date().toISOString();

  const nextIdeas = (workspace.ideas ?? []).map((item) => {
    if (!(item.id in snapshot.ideas)) return item;
    const restored = snapshot.ideas[item.id];
    return {
      ...item,
      tags: restored && restored.length > 0 ? [...restored] : undefined,
      updatedAt: now,
    };
  });

  const nextWorld = (workspace.worldSettings ?? []).map((item) => {
    if (!(item.id in snapshot.worldSettings)) return item;
    const restored = snapshot.worldSettings[item.id];
    return {
      ...item,
      tags: restored && restored.length > 0 ? [...restored] : undefined,
    };
  });

  const nextScenes = workspace.scenes.map((item) => {
    if (!(item.sceneId in snapshot.scenes)) return item;
    const restored = snapshot.scenes[item.sceneId];
    return {
      ...item,
      tags: restored && restored.length > 0 ? [...restored] : undefined,
    };
  });

  const nextIllustrations = (workspace.illustrations ?? []).map((item) => {
    if (!(item.id in snapshot.illustrations)) return item;
    const restored = snapshot.illustrations[item.id];
    return {
      ...item,
      tags: restored && restored.length > 0 ? [...restored] : undefined,
      updatedAt: now,
    };
  });

  return {
    workspace: {
      ...workspace,
      ideas: nextIdeas,
      worldSettings: nextWorld,
      scenes: nextScenes,
      illustrations: nextIllustrations,
    },
    sidebarSelectedTags: [...snapshot.sidebarSelectedTags],
  };
}

function arraysEqual(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

/**
 * Replaces or merges one or more source tags into `targetTag` across the specified sections (Option 2).
 * Deduplicates tags automatically so merging into an existing tag never produces duplicates.
 */
export function replaceTagsInWorkspace(
  workspace: ScenarioWorkspace,
  sourceTags: readonly string[],
  rawTargetTag: string,
  scopes: readonly TagSectionKey[],
  sidebarSelectedTags: readonly string[]
): TagMutationResult {
  const targetTag = normalizeTagString(rawTargetTag);
  const sourceSet = new Set(normalizeTagList(sourceTags));
  const scopeSet = new Set(scopes);

  if (!targetTag || sourceSet.size === 0 || scopeSet.size === 0) {
    return {
      workspace,
      nextSidebarSelectedTags: [...sidebarSelectedTags],
      affectedItemCount: 0,
      changedSections: [],
    };
  }

  // If the only source tag is already identical to targetTag, nothing changes.
  if (sourceSet.size === 1 && sourceSet.has(targetTag)) {
    return {
      workspace,
      nextSidebarSelectedTags: [...sidebarSelectedTags],
      affectedItemCount: 0,
      changedSections: [],
    };
  }

  const now = new Date().toISOString();
  let affectedItemCount = 0;
  const changedSectionsSet = new Set<TagSectionKey>();

  const transformTags = (rawTags: string[] | undefined): { changed: boolean; next: string[] | undefined } => {
    const clean = normalizeTagList(rawTags);
    if (clean.length === 0) return { changed: false, next: rawTags };
    let touched = false;
    const mapped = clean.map((t) => {
      if (sourceSet.has(t)) {
        touched = true;
        return targetTag;
      }
      return t;
    });
    if (!touched) return { changed: false, next: rawTags };
    const deduped = normalizeTagList(mapped);
    const next = deduped.length > 0 ? deduped : undefined;
    return { changed: !arraysEqual(rawTags, next), next };
  };

  const nextIdeas = scopeSet.has('idea')
    ? (workspace.ideas ?? []).map((item) => {
        const res = transformTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('idea');
        return { ...item, tags: res.next, updatedAt: now };
      })
    : workspace.ideas ?? [];

  const nextWorld = scopeSet.has('world')
    ? (workspace.worldSettings ?? []).map((item) => {
        const res = transformTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('world');
        return { ...item, tags: res.next };
      })
    : workspace.worldSettings ?? [];

  const nextScenes = scopeSet.has('scene')
    ? workspace.scenes.map((item) => {
        const res = transformTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('scene');
        return { ...item, tags: res.next };
      })
    : workspace.scenes;

  const nextIllustrations = scopeSet.has('illustration')
    ? (workspace.illustrations ?? []).map((item) => {
        const res = transformTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('illustration');
        return { ...item, tags: res.next, updatedAt: now };
      })
    : workspace.illustrations ?? [];

  const nextWorkspace: ScenarioWorkspace =
    affectedItemCount > 0
      ? {
          ...workspace,
          ideas: nextIdeas,
          worldSettings: nextWorld,
          scenes: nextScenes,
          illustrations: nextIllustrations,
        }
      : workspace;

  // Keep sidebar selected tags synchronized when replaced tags disappear completely
  const remainingCatalogTags = new Set(buildTagCatalog(nextWorkspace).map((c) => c.tag));
  const nextSidebarSelectedTags = normalizeTagList(
    sidebarSelectedTags.map((t) =>
      sourceSet.has(t) && !remainingCatalogTags.has(t) ? targetTag : t
    )
  );

  return {
    workspace: nextWorkspace,
    nextSidebarSelectedTags,
    affectedItemCount,
    changedSections: ALL_TAG_SECTIONS.filter((s) => changedSectionsSet.has(s)),
  };
}

/**
 * Deletes one or more tags across the specified sections (Option 2).
 */
export function deleteTagsInWorkspace(
  workspace: ScenarioWorkspace,
  sourceTags: readonly string[],
  scopes: readonly TagSectionKey[],
  sidebarSelectedTags: readonly string[]
): TagMutationResult {
  const sourceSet = new Set(normalizeTagList(sourceTags));
  const scopeSet = new Set(scopes);

  if (sourceSet.size === 0 || scopeSet.size === 0) {
    return {
      workspace,
      nextSidebarSelectedTags: [...sidebarSelectedTags],
      affectedItemCount: 0,
      changedSections: [],
    };
  }

  const now = new Date().toISOString();
  let affectedItemCount = 0;
  const changedSectionsSet = new Set<TagSectionKey>();

  const removeTags = (rawTags: string[] | undefined): { changed: boolean; next: string[] | undefined } => {
    const clean = normalizeTagList(rawTags);
    if (clean.length === 0) return { changed: false, next: rawTags };
    const filtered = clean.filter((t) => !sourceSet.has(t));
    if (filtered.length === clean.length) return { changed: false, next: rawTags };
    const next = filtered.length > 0 ? filtered : undefined;
    return { changed: true, next };
  };

  const nextIdeas = scopeSet.has('idea')
    ? (workspace.ideas ?? []).map((item) => {
        const res = removeTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('idea');
        return { ...item, tags: res.next, updatedAt: now };
      })
    : workspace.ideas ?? [];

  const nextWorld = scopeSet.has('world')
    ? (workspace.worldSettings ?? []).map((item) => {
        const res = removeTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('world');
        return { ...item, tags: res.next };
      })
    : workspace.worldSettings ?? [];

  const nextScenes = scopeSet.has('scene')
    ? workspace.scenes.map((item) => {
        const res = removeTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('scene');
        return { ...item, tags: res.next };
      })
    : workspace.scenes;

  const nextIllustrations = scopeSet.has('illustration')
    ? (workspace.illustrations ?? []).map((item) => {
        const res = removeTags(item.tags);
        if (!res.changed) return item;
        affectedItemCount += 1;
        changedSectionsSet.add('illustration');
        return { ...item, tags: res.next, updatedAt: now };
      })
    : workspace.illustrations ?? [];

  const nextWorkspace: ScenarioWorkspace =
    affectedItemCount > 0
      ? {
          ...workspace,
          ideas: nextIdeas,
          worldSettings: nextWorld,
          scenes: nextScenes,
          illustrations: nextIllustrations,
        }
      : workspace;

  const remainingCatalogTags = new Set(buildTagCatalog(nextWorkspace).map((c) => c.tag));
  const nextSidebarSelectedTags = sidebarSelectedTags.filter(
    (t) => !sourceSet.has(t) || remainingCatalogTags.has(t)
  );

  return {
    workspace: nextWorkspace,
    nextSidebarSelectedTags,
    affectedItemCount,
    changedSections: ALL_TAG_SECTIONS.filter((s) => changedSectionsSet.has(s)),
  };
}
