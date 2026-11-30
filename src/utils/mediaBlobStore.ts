import type {
  MangaNamePageAsset,
  ReferenceImage,
  ScenarioWorkspace,
} from '../types/scenario';

export const MEDIA_BLOB_REF_PREFIX = 'fcblob://';

export interface StoredMediaBlobRecord {
  id: string;
  blob: Blob;
  mime: string;
  byteSize: number;
  updatedAt: string;
}

export function isMediaBlobRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(MEDIA_BLOB_REF_PREFIX);
}

export function isImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

/**
 * Dual 32-bit FNV-1a + length content key for deduplicating image data URLs
 * synchronously without WebCrypto async overhead per layer.
 */
export function computeDataUrlBlobId(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  const len = dataUrl.length;

  for (let i = 0; i < len; i++) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${MEDIA_BLOB_REF_PREFIX}${len.toString(36)}_${p1}${p2}`;
}

export function dataUrlToBlobRecord(
  id: string,
  dataUrl: string,
  nowIso: string
): StoredMediaBlobRecord | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /^data:([^;]+)/i.exec(header);
  const mime = mimeMatch?.[1] || 'image/png';
  const isBase64 = /;base64$/i.test(header);

  try {
    let bytes: Uint8Array<ArrayBuffer>;
    if (isBase64) {
      const bin = atob(body);
      const buffer = new ArrayBuffer(bin.length);
      bytes = new Uint8Array(buffer);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
    } else {
      const decoded = decodeURIComponent(body);
      const encoded = new TextEncoder().encode(decoded);
      const buffer = new ArrayBuffer(encoded.byteLength);
      bytes = new Uint8Array(buffer);
      bytes.set(encoded);
    }
    const blob = new Blob([bytes], { type: mime });
    return {
      id,
      blob,
      mime,
      byteSize: blob.size,
      updatedAt: nowIso,
    };
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob, fallbackMime = 'image/png'): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to decode media blob'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    const normalizedBlob = blob.type ? blob : new Blob([blob], { type: fallbackMime });
    reader.readAsDataURL(normalizedBlob);
  });
}

function dehydrateRefImages(
  images: ReferenceImage[] | undefined,
  blobs: Map<string, StoredMediaBlobRecord>,
  nowIso: string
): ReferenceImage[] | undefined {
  if (!Array.isArray(images) || images.length === 0) return images;
  let changed = false;

  const next = images.map((img) => {
    let nextDataUrl = img.dataUrl;
    let itemChanged = false;

    if (isImageDataUrl(img.dataUrl)) {
      const id = computeDataUrlBlobId(img.dataUrl);
      if (!blobs.has(id)) {
        const rec = dataUrlToBlobRecord(id, img.dataUrl, nowIso);
        if (rec) blobs.set(id, rec);
      }
      if (blobs.has(id)) {
        nextDataUrl = id;
        itemChanged = true;
      }
    }

    let nextSketchLayers = img.sketchLayers;
    if (Array.isArray(img.sketchLayers) && img.sketchLayers.length > 0) {
      let layerChanged = false;
      const mappedLayers = img.sketchLayers.map((layer) => {
        if (!isImageDataUrl(layer.dataUrl)) return layer;
        const id = computeDataUrlBlobId(layer.dataUrl);
        if (!blobs.has(id)) {
          const rec = dataUrlToBlobRecord(id, layer.dataUrl, nowIso);
          if (rec) blobs.set(id, rec);
        }
        if (blobs.has(id)) {
          layerChanged = true;
          return { ...layer, dataUrl: id };
        }
        return layer;
      });
      if (layerChanged) {
        nextSketchLayers = mappedLayers;
        itemChanged = true;
      }
    }

    if (itemChanged) {
      changed = true;
      return {
        ...img,
        dataUrl: nextDataUrl,
        ...(nextSketchLayers ? { sketchLayers: nextSketchLayers } : {}),
      };
    }
    return img;
  });

  return changed ? next : images;
}

function dehydrateMangaNamePages(
  pages: MangaNamePageAsset[] | undefined,
  blobs: Map<string, StoredMediaBlobRecord>,
  nowIso: string
): MangaNamePageAsset[] | undefined {
  if (!Array.isArray(pages) || pages.length === 0) return pages;
  let changed = false;

  const next = pages.map((page) => {
    let nextDataUrl = page.dataUrl;
    let pageChanged = false;

    if (isImageDataUrl(page.dataUrl)) {
      const id = computeDataUrlBlobId(page.dataUrl);
      if (!blobs.has(id)) {
        const rec = dataUrlToBlobRecord(id, page.dataUrl, nowIso);
        if (rec) blobs.set(id, rec);
      }
      if (blobs.has(id)) {
        nextDataUrl = id;
        pageChanged = true;
      }
    }

    let nextLayers = page.layers;
    if (Array.isArray(page.layers) && page.layers.length > 0) {
      let layerChanged = false;
      const mappedLayers = page.layers.map((layer) => {
        if (!isImageDataUrl(layer.dataUrl)) return layer;
        const id = computeDataUrlBlobId(layer.dataUrl);
        if (!blobs.has(id)) {
          const rec = dataUrlToBlobRecord(id, layer.dataUrl, nowIso);
          if (rec) blobs.set(id, rec);
        }
        if (blobs.has(id)) {
          layerChanged = true;
          return { ...layer, dataUrl: id };
        }
        return layer;
      });
      if (layerChanged) {
        nextLayers = mappedLayers;
        pageChanged = true;
      }
    }

    if (pageChanged) {
      changed = true;
      return {
        ...page,
        dataUrl: nextDataUrl,
        ...(nextLayers ? { layers: nextLayers } : {}),
      };
    }
    return page;
  });

  return changed ? next : pages;
}

/**
 * Replaces embedded `data:image/...` strings with deterministic `fcblob://` references
 * and extracts binary Blob records for deduplicated IndexedDB storage.
 * Does NOT mutate the input workspace object.
 */
export function dehydrateWorkspaceMedia(workspace: ScenarioWorkspace): {
  dehydrated: ScenarioWorkspace;
  blobs: Map<string, StoredMediaBlobRecord>;
} {
  const blobs = new Map<string, StoredMediaBlobRecord>();
  const nowIso = new Date().toISOString();

  const dehydrated: ScenarioWorkspace = {
    ...workspace,
    ideas: workspace.ideas?.map((idea) => {
      const images = dehydrateRefImages(idea.images, blobs, nowIso);
      return images === idea.images ? idea : { ...idea, images };
    }),
    characters: workspace.characters.map((ch) => {
      const images = dehydrateRefImages(ch.images, blobs, nowIso);
      return images === ch.images ? ch : { ...ch, images };
    }),
    worldSettings: workspace.worldSettings?.map((w) => {
      const images = dehydrateRefImages(w.images, blobs, nowIso);
      return images === w.images ? w : { ...w, images };
    }),
    illustrations: workspace.illustrations?.map((ill) => {
      const images = dehydrateRefImages(ill.images, blobs, nowIso);
      return images === ill.images ? ill : { ...ill, images };
    }),
    scenes: workspace.scenes.map((scene) => {
      const images = dehydrateRefImages(scene.images, blobs, nowIso);
      const mangaNamePages = dehydrateMangaNamePages(scene.mangaNamePages, blobs, nowIso);
      if (images === scene.images && mangaNamePages === scene.mangaNamePages) return scene;
      return {
        ...scene,
        ...(images !== undefined ? { images } : {}),
        ...(mangaNamePages !== undefined ? { mangaNamePages } : {}),
      };
    }),
  };

  return { dehydrated, blobs };
}

function collectRefsFromImages(images: ReferenceImage[] | undefined, refs: Set<string>): void {
  if (!Array.isArray(images)) return;
  for (const img of images) {
    if (isMediaBlobRef(img.dataUrl)) refs.add(img.dataUrl);
    if (Array.isArray(img.sketchLayers)) {
      for (const layer of img.sketchLayers) {
        if (isMediaBlobRef(layer.dataUrl)) refs.add(layer.dataUrl);
      }
    }
  }
}

export function collectMediaRefsFromWorkspace(
  workspace: ScenarioWorkspace,
  target = new Set<string>()
): Set<string> {
  for (const idea of workspace.ideas ?? []) {
    collectRefsFromImages(idea.images, target);
  }
  for (const ch of workspace.characters ?? []) {
    collectRefsFromImages(ch.images, target);
  }
  for (const w of workspace.worldSettings ?? []) {
    collectRefsFromImages(w.images, target);
  }
  for (const ill of workspace.illustrations ?? []) {
    collectRefsFromImages(ill.images, target);
  }
  for (const scene of workspace.scenes ?? []) {
    collectRefsFromImages(scene.images, target);
    for (const page of scene.mangaNamePages ?? []) {
      if (isMediaBlobRef(page.dataUrl)) target.add(page.dataUrl);
      for (const layer of page.layers ?? []) {
        if (isMediaBlobRef(layer.dataUrl)) target.add(layer.dataUrl);
      }
    }
  }
  return target;
}

function hydrateRefImages(
  images: ReferenceImage[] | undefined,
  dataUrlById: Map<string, string>
): ReferenceImage[] | undefined {
  if (!Array.isArray(images) || images.length === 0) return images;
  let changed = false;

  const next = images.map((img) => {
    let nextDataUrl = img.dataUrl;
    let itemChanged = false;

    if (isMediaBlobRef(img.dataUrl)) {
      const resolved = dataUrlById.get(img.dataUrl);
      if (resolved) {
        nextDataUrl = resolved;
        itemChanged = true;
      }
    }

    let nextSketchLayers = img.sketchLayers;
    if (Array.isArray(img.sketchLayers) && img.sketchLayers.length > 0) {
      let layerChanged = false;
      const mappedLayers = img.sketchLayers.map((layer) => {
        if (!isMediaBlobRef(layer.dataUrl)) return layer;
        const resolved = dataUrlById.get(layer.dataUrl);
        if (resolved) {
          layerChanged = true;
          return { ...layer, dataUrl: resolved };
        }
        return layer;
      });
      if (layerChanged) {
        nextSketchLayers = mappedLayers;
        itemChanged = true;
      }
    }

    if (itemChanged) {
      changed = true;
      return {
        ...img,
        dataUrl: nextDataUrl,
        ...(nextSketchLayers ? { sketchLayers: nextSketchLayers } : {}),
      };
    }
    return img;
  });

  return changed ? next : images;
}

function hydrateMangaNamePages(
  pages: MangaNamePageAsset[] | undefined,
  dataUrlById: Map<string, string>
): MangaNamePageAsset[] | undefined {
  if (!Array.isArray(pages) || pages.length === 0) return pages;
  let changed = false;

  const next = pages.map((page) => {
    let nextDataUrl = page.dataUrl;
    let pageChanged = false;

    if (isMediaBlobRef(page.dataUrl)) {
      const resolved = dataUrlById.get(page.dataUrl);
      if (resolved) {
        nextDataUrl = resolved;
        pageChanged = true;
      }
    }

    let nextLayers = page.layers;
    if (Array.isArray(page.layers) && page.layers.length > 0) {
      let layerChanged = false;
      const mappedLayers = page.layers.map((layer) => {
        if (!isMediaBlobRef(layer.dataUrl)) return layer;
        const resolved = dataUrlById.get(layer.dataUrl);
        if (resolved) {
          layerChanged = true;
          return { ...layer, dataUrl: resolved };
        }
        return layer;
      });
      if (layerChanged) {
        nextLayers = mappedLayers;
        pageChanged = true;
      }
    }

    if (pageChanged) {
      changed = true;
      return {
        ...page,
        dataUrl: nextDataUrl,
        ...(nextLayers ? { layers: nextLayers } : {}),
      };
    }
    return page;
  });

  return changed ? next : pages;
}

/**
 * Restores all `fcblob://` references back into exact `data:image/...` strings,
 * yielding a 100% PC-compatible ScenarioWorkspace object.
 */
export function hydrateWorkspaceMedia(
  workspace: ScenarioWorkspace,
  dataUrlById: Map<string, string>
): ScenarioWorkspace {
  if (dataUrlById.size === 0) return workspace;

  return {
    ...workspace,
    ideas: workspace.ideas?.map((idea) => {
      const images = hydrateRefImages(idea.images, dataUrlById);
      return images === idea.images ? idea : { ...idea, images };
    }),
    characters: workspace.characters.map((ch) => {
      const images = hydrateRefImages(ch.images, dataUrlById);
      return images === ch.images ? ch : { ...ch, images };
    }),
    worldSettings: workspace.worldSettings?.map((w) => {
      const images = hydrateRefImages(w.images, dataUrlById);
      return images === w.images ? w : { ...w, images };
    }),
    illustrations: workspace.illustrations?.map((ill) => {
      const images = hydrateRefImages(ill.images, dataUrlById);
      return images === ill.images ? ill : { ...ill, images };
    }),
    scenes: workspace.scenes.map((scene) => {
      const images = hydrateRefImages(scene.images, dataUrlById);
      const mangaNamePages = hydrateMangaNamePages(scene.mangaNamePages, dataUrlById);
      if (images === scene.images && mangaNamePages === scene.mangaNamePages) return scene;
      return {
        ...scene,
        ...(images !== undefined ? { images } : {}),
        ...(mangaNamePages !== undefined ? { mangaNamePages } : {}),
      };
    }),
  };
}

export function countWorkspaceMedia(workspace: ScenarioWorkspace): {
  imageCount: number;
  mangaNamePageCount: number;
} {
  let imageCount = 0;
  let mangaNamePageCount = 0;

  for (const idea of workspace.ideas ?? []) {
    imageCount += idea.images?.length ?? 0;
  }
  for (const ch of workspace.characters ?? []) {
    imageCount += ch.images?.length ?? 0;
  }
  for (const w of workspace.worldSettings ?? []) {
    imageCount += w.images?.length ?? 0;
  }
  for (const ill of workspace.illustrations ?? []) {
    imageCount += ill.images?.length ?? 0;
  }
  for (const scene of workspace.scenes ?? []) {
    imageCount += scene.images?.length ?? 0;
    mangaNamePageCount += scene.mangaNamePages?.length ?? 0;
  }

  return { imageCount, mangaNamePageCount };
}
