export type InspectorTabKey = 'reference' | 'proofread' | 'guide';
export type ReferenceModeKey = 'character' | 'world' | 'illustration' | 'idea';

export interface LeftPaneOpenFolders {
  ideas: boolean;
  characters: boolean;
  world: boolean;
  plots: boolean;
  scenes: boolean;
  illustrations: boolean;
}

export interface LeftPaneViewState {
  openFolders: LeftPaneOpenFolders;
  closedIdeaSubfolders: Record<string, boolean>;
  closedCharSubfolders: Record<string, boolean>;
  closedWorldSubfolders: Record<string, boolean>;
  closedSceneSubfolders: Record<string, boolean>;
  closedIllustSubfolders: Record<string, boolean>;
  scrollTop: number;
}

export interface RightPaneViewState {
  activeTab: InspectorTabKey;
  referenceMode: ReferenceModeKey;
  manualCharId: string;
  selectedWorldId: string;
  selectedIdeaId: string;
  selectedIllustId: string;
  scrollByKey: Record<string, number>;
}

const LEFT_STORAGE_PREFIX = 'fc_mobile_left_pane_v1:';
const RIGHT_STORAGE_PREFIX = 'fc_mobile_right_pane_v1:';

export const DEFAULT_LEFT_PANE_VIEW_STATE: LeftPaneViewState = {
  openFolders: {
    ideas: true,
    characters: true,
    world: true,
    plots: true,
    scenes: true,
    illustrations: true,
  },
  closedIdeaSubfolders: {},
  closedCharSubfolders: {},
  closedWorldSubfolders: {},
  closedSceneSubfolders: {},
  closedIllustSubfolders: {},
  scrollTop: 0,
};

export const DEFAULT_RIGHT_PANE_VIEW_STATE: RightPaneViewState = {
  activeTab: 'reference',
  referenceMode: 'character',
  manualCharId: '',
  selectedWorldId: '',
  selectedIdeaId: '',
  selectedIllustId: '',
  scrollByKey: {},
};

function sanitizeBoolMap(input: unknown): Record<string, boolean> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === 'boolean' && v) {
      out[k] = true;
    }
  }
  return out;
}

function sanitizeNumberMap(input: unknown): Record<string, number> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.round(v);
    }
  }
  return out;
}

function normalizeProjectKey(projectKey?: string): string {
  const trimmed = (projectKey ?? '').trim();
  return trimmed || 'default';
}

export function loadLeftPaneViewState(projectKey?: string): LeftPaneViewState {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_LEFT_PANE_VIEW_STATE,
      openFolders: { ...DEFAULT_LEFT_PANE_VIEW_STATE.openFolders },
    };
  }
  try {
    const raw = window.localStorage.getItem(
      `${LEFT_STORAGE_PREFIX}${normalizeProjectKey(projectKey)}`
    );
    if (!raw) {
      return {
        ...DEFAULT_LEFT_PANE_VIEW_STATE,
        openFolders: { ...DEFAULT_LEFT_PANE_VIEW_STATE.openFolders },
      };
    }
    const parsed = JSON.parse(raw) as Partial<LeftPaneViewState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return {
        ...DEFAULT_LEFT_PANE_VIEW_STATE,
        openFolders: { ...DEFAULT_LEFT_PANE_VIEW_STATE.openFolders },
      };
    }
    const rawFolders = (parsed.openFolders ?? {}) as Partial<LeftPaneOpenFolders>;
    return {
      openFolders: {
        ideas: typeof rawFolders.ideas === 'boolean' ? rawFolders.ideas : true,
        characters: typeof rawFolders.characters === 'boolean' ? rawFolders.characters : true,
        world: typeof rawFolders.world === 'boolean' ? rawFolders.world : true,
        plots: typeof rawFolders.plots === 'boolean' ? rawFolders.plots : true,
        scenes: typeof rawFolders.scenes === 'boolean' ? rawFolders.scenes : true,
        illustrations:
          typeof rawFolders.illustrations === 'boolean' ? rawFolders.illustrations : true,
      },
      closedIdeaSubfolders: sanitizeBoolMap(parsed.closedIdeaSubfolders),
      closedCharSubfolders: sanitizeBoolMap(parsed.closedCharSubfolders),
      closedWorldSubfolders: sanitizeBoolMap(parsed.closedWorldSubfolders),
      closedSceneSubfolders: sanitizeBoolMap(parsed.closedSceneSubfolders),
      closedIllustSubfolders: sanitizeBoolMap(parsed.closedIllustSubfolders),
      scrollTop:
        typeof parsed.scrollTop === 'number' && Number.isFinite(parsed.scrollTop) && parsed.scrollTop >= 0
          ? Math.round(parsed.scrollTop)
          : 0,
    };
  } catch {
    return {
      ...DEFAULT_LEFT_PANE_VIEW_STATE,
      openFolders: { ...DEFAULT_LEFT_PANE_VIEW_STATE.openFolders },
    };
  }
}

export function saveLeftPaneViewState(projectKey: string | undefined, state: LeftPaneViewState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${LEFT_STORAGE_PREFIX}${normalizeProjectKey(projectKey)}`,
      JSON.stringify({
        openFolders: state.openFolders,
        closedIdeaSubfolders: sanitizeBoolMap(state.closedIdeaSubfolders),
        closedCharSubfolders: sanitizeBoolMap(state.closedCharSubfolders),
        closedWorldSubfolders: sanitizeBoolMap(state.closedWorldSubfolders),
        closedSceneSubfolders: sanitizeBoolMap(state.closedSceneSubfolders),
        closedIllustSubfolders: sanitizeBoolMap(state.closedIllustSubfolders),
        scrollTop: Math.max(0, Math.round(state.scrollTop || 0)),
      })
    );
  } catch {
    // Ignore private-mode / quota errors for non-critical UI view state
  }
}

export function loadRightPaneViewState(projectKey?: string): RightPaneViewState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_RIGHT_PANE_VIEW_STATE, scrollByKey: {} };
  }
  try {
    const raw = window.localStorage.getItem(
      `${RIGHT_STORAGE_PREFIX}${normalizeProjectKey(projectKey)}`
    );
    if (!raw) {
      return { ...DEFAULT_RIGHT_PANE_VIEW_STATE, scrollByKey: {} };
    }
    const parsed = JSON.parse(raw) as Partial<RightPaneViewState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_RIGHT_PANE_VIEW_STATE, scrollByKey: {} };
    }
    const activeTab: InspectorTabKey =
      parsed.activeTab === 'reference' ||
      parsed.activeTab === 'proofread' ||
      parsed.activeTab === 'guide'
        ? parsed.activeTab
        : 'reference';
    const referenceMode: ReferenceModeKey =
      parsed.referenceMode === 'character' ||
      parsed.referenceMode === 'world' ||
      parsed.referenceMode === 'illustration' ||
      parsed.referenceMode === 'idea'
        ? parsed.referenceMode
        : 'character';

    return {
      activeTab,
      referenceMode,
      manualCharId: typeof parsed.manualCharId === 'string' ? parsed.manualCharId : '',
      selectedWorldId: typeof parsed.selectedWorldId === 'string' ? parsed.selectedWorldId : '',
      selectedIdeaId: typeof parsed.selectedIdeaId === 'string' ? parsed.selectedIdeaId : '',
      selectedIllustId: typeof parsed.selectedIllustId === 'string' ? parsed.selectedIllustId : '',
      scrollByKey: sanitizeNumberMap(parsed.scrollByKey),
    };
  } catch {
    return { ...DEFAULT_RIGHT_PANE_VIEW_STATE, scrollByKey: {} };
  }
}

export function saveRightPaneViewState(
  projectKey: string | undefined,
  state: RightPaneViewState
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${RIGHT_STORAGE_PREFIX}${normalizeProjectKey(projectKey)}`,
      JSON.stringify({
        activeTab: state.activeTab,
        referenceMode: state.referenceMode,
        manualCharId: state.manualCharId,
        selectedWorldId: state.selectedWorldId,
        selectedIdeaId: state.selectedIdeaId,
        selectedIllustId: state.selectedIllustId,
        scrollByKey: sanitizeNumberMap(state.scrollByKey),
      })
    );
  } catch {
    // Ignore private-mode / quota errors for non-critical UI view state
  }
}
