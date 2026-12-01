import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Info,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import {
  STANDARD_CHARACTER_CATEGORIES,
  type ActiveMode,
  type BulkFieldAddResult,
  type BulkFieldAddScope,
  type CharacterCommon,
  type CharacterData,
  type CustomCommonFieldTemplate,
  type DualProfileFieldDef,
  type HistorySnapshot,
  type IdeaKind,
  type IdeaNoteData,
  type IllustrationAssetData,
  type IllustrationAssetStatus,
  type PlotCard,
  type PlotData,
  type ReferenceImage,
  type SaveStatus,
  type ScenarioWorkspace,
  type SceneData,
  type SelectedItem,
  type VisibilityType,
  type WorldSettingData,
} from './types/scenario';
import { INITIAL_WORKSPACE, createWorkspaceFromTemplate } from './data/initialProject';
import {
  MAX_ILLUSTRATION_IMAGES,
  MAX_REFERENCE_IMAGES,
  MAX_SCENE_IMAGES,
  filterReferenceImagesForMode,
} from './utils/imageUtils';
import { exportScenarioBundle } from './utils/scenarioEngine';
import {
  createEmptyMangaPage,
  parseMangaMarkdown,
  serializeMangaMarkdown,
} from './utils/mangaEngine';
import {
  MANGA_NAME_CANVAS_HEIGHT,
  MANGA_NAME_CANVAS_WIDTH,
  upsertMangaNameForPage,
} from './utils/mangaNameUtils';
import {
  importFilesIntoWorkspace,
  type ImportEntityType,
  type ImportNotification,
} from './utils/fileImporter';
import {
  analyzeCharacterDeleteImpact,
  deleteCharacterFromWorkspace,
  restoreDeletedCharacterToWorkspace,
  type CharacterDeleteUndoSnapshot,
} from './utils/characterDeletion';
import {
  buildTagCloudItems,
  toggleTagInSelection,
  type TagMatchMode,
} from './utils/tagCloudUtils';
import {
  captureTagMutationSnapshot,
  deleteTagsInWorkspace,
  replaceTagsInWorkspace,
  restoreTagMutationSnapshot,
  type TagMutationSnapshot,
  type TagSectionKey,
  type TagUsageEntry,
} from './utils/tagManagerUtils';
import {
  AUTO_SNAPSHOT_INTERVAL_MS,
  HISTORY_DIR_NAME,
  formatStorageErrorMessage,
  getCharacterFilename,
  getIdeaFilename,
  getIllustrationFilename,
  getPlotFilename,
  getSceneFilename,
  getWorldFilename,
  normalizeWorkspace,
  sanitizeCharacterFolderName,
  sanitizeIdeaFolderName,
  sanitizeIllustrationFolderName,
  sanitizeSceneFolderName,
  sanitizeWorldFolderName,
  saveWorkspaceToBrowser,
  storageManager,
  triggerDownload,
  type DirectoryConnectResult,
  type FSDirectoryHandle,
  type LocalProjectSummary,
  type StorageDiagnostics,
} from './utils/storageManager';
import { HeaderBar } from './components/HeaderBar';
import { HistoryModal } from './components/HistoryModal';
import {
  BackupTransferModal,
  type BackupImportOptions,
} from './components/BackupTransferModal';
import { LocalProjectsModal } from './components/LocalProjectsModal';
import { MobileBottomNav, type MobileActiveTab } from './components/MobileBottomNav';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useVirtualKeyboardOpen } from './hooks/useVirtualKeyboardOpen';
import { TagManagerModal } from './components/TagManagerModal';
import type { ParsedBackupPackage } from './utils/workspaceBackup';
import { LeftTreePane } from './components/LeftTreePane';
import {
  SceneEditorPane,
  type SceneEditorHandle,
} from './components/SceneEditorPane';
import type { MangaNameRegisterPagePayload } from './components/MangaNameStudio';
import { CharacterEditorPane } from './components/CharacterEditorPane';
import { DeleteCharacterModal } from './components/DeleteCharacterModal';
import { WorldEditorPane } from './components/WorldEditorPane';
import {
  IdeaEditorPane,
  type IdeaPromotePayload,
  type IdeaPromoteTarget,
} from './components/IdeaEditorPane';
import type { SendIdeaImageTarget } from './components/IdeaIllustrationPanel';
import { IllustrationGalleryBoard } from './components/IllustrationGalleryBoard';
import { IllustrationEditorPane } from './components/IllustrationEditorPane';
import { PlotBoard, type MoveCardPosition } from './components/PlotBoard';
import { NewPlotModal, type CreatePlotPayload } from './components/NewPlotModal';
import {
  EmptyFolderModal,
  NewProjectModal,
  ResetBrowserProjectModal,
  type EmptyFolderChoice,
  type ProjectCreationSpec,
} from './components/ProjectSwitchModal';
import { MangaExportModal } from './components/MangaExportModal';
import {
  ImageAssetExportModal,
  type ImageExportModalPreset,
} from './components/ImageAssetExportModal';
import { collectExportableImages } from './utils/imageExportEngine';
import { RightInspectorPane } from './components/RightInspectorPane';
import { OfflineIndicator } from './components/OfflineIndicator';

const DEBOUNCE_SAVE_MS = 2500;

type ViewportTier = 'wide' | 'medium' | 'narrow';

function getViewportTier(): ViewportTier {
  if (typeof window === 'undefined') return 'wide';
  if (window.innerWidth >= 1280) return 'wide';
  if (window.innerWidth >= 1024) return 'medium';
  return 'narrow';
}

function getCharacterCommonValueByKey(char: CharacterData, key: string): string {
  if (key === 'shortName') return char.shortName ?? '';
  if (key === 'costume') return char.common.costume ?? char.common.costumeId ?? '';
  const custom = (char.customCommonFields ?? []).find((f) => f.key === key);
  if (custom) return custom.value;
  return (char.common[key as keyof CharacterCommon] as string | undefined) ?? '';
}

export default function App() {
  const [workspace, setWorkspace] = useState<ScenarioWorkspace>(INITIAL_WORKSPACE);
  const [hydrated, setHydrated] = useState(false);

  const [selectedItem, setSelectedItem] = useState<SelectedItem>({
    type: 'scene',
    id: INITIAL_WORKSPACE.scenes[0].sceneId,
  });

  const [splitView, setSplitView] = useState(false);
  const [splitPlotId, setSplitPlotId] = useState<string | null>(null);
  const [isNewPlotModalOpen, setIsNewPlotModalOpen] = useState(false);
  const [verticalWriting, setVerticalWriting] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  const [viewportTier, setViewportTier] = useState<ViewportTier>(getViewportTier);
  const [leftPaneOpen, setLeftPaneOpen] = useState<boolean>(() => getViewportTier() !== 'narrow');
  const [rightPaneOpen, setRightPaneOpen] = useState<boolean>(() => getViewportTier() === 'wide');

  const [cursorIndex, setCursorIndex] = useState(0);
  const [sidebarSelectedTags, setSidebarSelectedTags] = useState<string[]>([]);
  const [sidebarTagMatchMode, setSidebarTagMatchMode] = useState<TagMatchMode>('and');

  const [saveStatus, setSaveStatus] = useState<SaveStatus>({
    state: 'saved',
    storageMode: 'indexeddb',
    hasPendingChanges: false,
  });
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [importNotification, setImportNotification] = useState<ImportNotification | null>(null);
  const importNotificationTimerRef = useRef<number | null>(null);
  const [pendingDeleteCharId, setPendingDeleteCharId] = useState<string | null>(null);
  const [deletedCharacterUndo, setDeletedCharacterUndo] =
    useState<CharacterDeleteUndoSnapshot | null>(null);
  const deleteUndoTimerRef = useRef<number | null>(null);
  const [pendingReconnectDir, setPendingReconnectDir] = useState<string | null>(null);
  const [pendingEmptyDir, setPendingEmptyDir] = useState<FSDirectoryHandle | null>(null);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [isResetBrowserModalOpen, setIsResetBrowserModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [backupTransferModal, setBackupTransferModal] = useState<{
    isOpen: boolean;
    initialTab: 'export' | 'import';
  }>({ isOpen: false, initialTab: 'export' });
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [tagUndoSnapshot, setTagUndoSnapshot] = useState<TagMutationSnapshot | null>(null);
  const tagUndoTimerRef = useRef<number | null>(null);
  const [mangaExportModal, setMangaExportModal] = useState<{
    isOpen: boolean;
    tab: 'csp' | 'script';
    scope: 'current' | 'all';
  }>({ isOpen: false, tab: 'csp', scope: 'current' });
  const [imageExportModal, setImageExportModal] = useState<{
    isOpen: boolean;
    preset?: ImageExportModalPreset;
  }>({ isOpen: false });
  const [pendingNamePageJump, setPendingNamePageJump] = useState<{
    sceneId: string;
    pageIndex: number;
    nonce: number;
  } | null>(null);
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [storageDiagnostics, setStorageDiagnostics] = useState<StorageDiagnostics | null>(null);
  const [localProjectsModal, setLocalProjectsModal] = useState<{
    isOpen: boolean;
    initialTab: 'projects' | 'storage';
  }>({ isOpen: false, initialTab: 'projects' });
  const [iosBannerDismissed, setIosBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('fc_mobile_ios_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const { isIOSSafariTab } = usePWAInstall();
  const virtualKeyboardOpen = useVirtualKeyboardOpen();
  const [showToolsWhileKeyboardOpen, setShowToolsWhileKeyboardOpen] = useState(false);
  const [headerHasFocus, setHeaderHasFocus] = useState(false);

  useEffect(() => {
    if (!virtualKeyboardOpen) {
      setShowToolsWhileKeyboardOpen(false);
    }
  }, [virtualKeyboardOpen]);

  // Flag legacy iOS/iPadOS standalone web-app mode so CSS can enforce minimum top status-bar clearance
  useEffect(() => {
    const isIosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    document.documentElement.classList.toggle('is-ios-standalone', isIosStandalone);
    return () => {
      document.documentElement.classList.remove('is-ios-standalone');
    };
  }, []);

  const [historySnapshots, setHistorySnapshots] = useState<HistorySnapshot[]>([]);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);

  const sceneEditorRef = useRef<SceneEditorHandle>(null);
  const latestWorkspaceRef = useRef<ScenarioWorkspace>(workspace);
  latestWorkspaceRef.current = workspace;
  const historySnapshotsRef = useRef<HistorySnapshot[]>(historySnapshots);
  historySnapshotsRef.current = historySnapshots;
  const saveStatusRef = useRef<SaveStatus>(saveStatus);
  saveStatusRef.current = saveStatus;
  const skipNextSaveEffectRef = useRef(true);
  const debounceTimerRef = useRef<number | null>(null);
  const autoSnapshotInFlightRef = useRef(false);
  const sessionStartedAtRef = useRef<number>(Date.now());
  const baselineFingerprintRef = useRef<string>('');

  const refreshStorageDiagnostics = useCallback(async () => {
    try {
      const diag = await storageManager.getStorageDiagnostics();
      setStorageDiagnostics(diag);
    } catch {
      // Ignore diagnostics failure
    }
  }, []);

  const performSave = useCallback(async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    setSaveStatus((prev) => ({ ...prev, state: 'saving', errorMessage: undefined }));
    try {
      const target = latestWorkspaceRef.current;
      const { storageMode, directoryName, projectSummary } = await storageManager.save(target);
      const savedAt = new Date().toISOString();

      if (projectSummary) {
        setActiveProjectId(projectSummary.id);
        setLocalProjects((prev) => {
          const filtered = prev.filter((p) => p.id !== projectSummary.id);
          return [projectSummary, ...filtered];
        });
      }

      setSaveStatus({
        state: 'saved',
        storageMode,
        directoryName,
        lastSavedAt: savedAt,
        hasPendingChanges: false,
        nextAutoSaveAt: undefined,
        errorMessage: undefined,
      });
    } catch (err: unknown) {
      const errorMessage = formatStorageErrorMessage(err);
      setSaveStatus((prev) => ({
        ...prev,
        state: 'error',
        nextAutoSaveAt: undefined,
        errorMessage,
      }));
    }
  }, []);

  const flushPendingSave = useCallback(async () => {
    if (debounceTimerRef.current !== null || saveStatusRef.current.hasPendingChanges) {
      await performSave();
    }
  }, [performSave]);

  const applyLoadedWorkspace = useCallback((loaded: ScenarioWorkspace) => {
    skipNextSaveEffectRef.current = true;
    setWorkspace(loaded);
    setSplitPlotId(null);
    setCursorIndex(0);
    setPendingDeleteCharId(null);
    setDeletedCharacterUndo(null);
    if (deleteUndoTimerRef.current !== null) {
      window.clearTimeout(deleteUndoTimerRef.current);
      deleteUndoTimerRef.current = null;
    }
    if (loaded.scenes.length > 0) {
      setSelectedItem({ type: 'scene', id: loaded.scenes[0].sceneId });
    } else if (loaded.plots.length > 0) {
      setSelectedItem({ type: 'plot', id: loaded.plots[0].plotId });
    } else if (loaded.characters.length > 0) {
      setSelectedItem({ type: 'character', id: loaded.characters[0].id });
    } else if ((loaded.ideas ?? []).length > 0) {
      setSelectedItem({ type: 'idea', id: loaded.ideas![0].id });
    } else {
      setSelectedItem({ type: 'scene', id: '' });
    }
  }, []);

  const refreshHistory = useCallback(async (resetSessionBaseline = false) => {
    try {
      const list = await storageManager.listHistory();
      setHistorySnapshots(list);
      if (resetSessionBaseline) {
        sessionStartedAtRef.current = Date.now();
      }
    } catch {
      // Ignore history read errors so editing is never blocked
    }
  }, []);

  // Initial load from IndexedDB multi-project store + request persistent storage
  useEffect(() => {
    let active = true;
    storageManager
      .load()
      .then(
        ({
          workspace: loaded,
          storageMode,
          activeProjectId: loadedId,
          projects: loadedProjects,
        }) => {
          if (!active) return;
          applyLoadedWorkspace(loaded);
          baselineFingerprintRef.current = JSON.stringify(loaded);
          sessionStartedAtRef.current = Date.now();
          setActiveProjectId(loadedId);
          setLocalProjects(loadedProjects);
          setSaveStatus({
            state: 'saved',
            storageMode,
            lastSavedAt: new Date().toISOString(),
            hasPendingChanges: false,
          });
          setHydrated(true);
          void refreshHistory(true);
          void storageManager
            .requestPersistentStorage()
            .then(() => refreshStorageDiagnostics());
        }
      );
    return () => {
      active = false;
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
    };
  }, [applyLoadedWorkspace, refreshHistory, refreshStorageDiagnostics]);

  // Periodic automatic snapshot to history/ every 1 hour (only when workspace changed; max 5 rotation)
  useEffect(() => {
    if (!hydrated) return;

    const checkAndSaveAutoSnapshot = async () => {
      if (autoSnapshotInFlightRef.current) return;

      const latestSnap = historySnapshotsRef.current[0];
      const lastTimestamp = latestSnap
        ? Date.parse(latestSnap.createdAt)
        : sessionStartedAtRef.current;
      if (Number.isNaN(lastTimestamp)) return;
      if (Date.now() - lastTimestamp < AUTO_SNAPSHOT_INTERVAL_MS) return;

      const currentWorkspace = latestWorkspaceRef.current;
      const currentFingerprint = JSON.stringify(currentWorkspace);
      const referenceFingerprint = latestSnap
        ? JSON.stringify(latestSnap.workspace)
        : baselineFingerprintRef.current;

      // Skip saving duplicate snapshots if nothing has changed since last snapshot / load
      if (currentFingerprint === referenceFingerprint) return;

      autoSnapshotInFlightRef.current = true;
      try {
        const { snapshots } = await storageManager.saveHistorySnapshot(
          currentWorkspace,
          'auto'
        );
        setHistorySnapshots(snapshots);
        baselineFingerprintRef.current = currentFingerprint;
      } catch {
        // Never interrupt editing on background snapshot failure
      } finally {
        autoSnapshotInFlightRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void checkAndSaveAutoSnapshot();
    }, 60_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkAndSaveAutoSnapshot();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hydrated]);

  const handleCreateManualSnapshot = useCallback(async () => {
    if (isSavingSnapshot) return;
    setIsSavingSnapshot(true);
    try {
      await flushPendingSave();
      const target = latestWorkspaceRef.current;
      const { snapshot, snapshots, savedToDirectory } = await storageManager.saveHistorySnapshot(
        target,
        'manual'
      );
      setHistorySnapshots(snapshots);
      baselineFingerprintRef.current = JSON.stringify(target);
      setNoticeBanner(
        savedToDirectory
          ? `スナップショット ${HISTORY_DIR_NAME}/${snapshot.filename} をローカルフォルダとブラウザへ保存しました。`
          : `スナップショット ${HISTORY_DIR_NAME}/${snapshot.filename} をブラウザへ保存しました。`
      );
    } catch {
      setNoticeBanner('スナップショットの保存に失敗しました。');
    } finally {
      setIsSavingSnapshot(false);
    }
  }, [flushPendingSave, isSavingSnapshot]);

  const handleRestoreSnapshot = useCallback(
    async (snapshot: HistorySnapshot) => {
      try {
        await flushPendingSave();
        const restored = normalizeWorkspace(
          JSON.parse(JSON.stringify(snapshot.workspace)) as ScenarioWorkspace
        );
        applyLoadedWorkspace(restored);
        const { storageMode, directoryName } = await storageManager.save(restored);
        baselineFingerprintRef.current = JSON.stringify(restored);
        setSaveStatus({
          state: 'saved',
          storageMode,
          directoryName,
          lastSavedAt: new Date().toISOString(),
          hasPendingChanges: false,
        });
        setIsHistoryModalOpen(false);
        setNoticeBanner(
          `${HISTORY_DIR_NAME}/${snapshot.filename} からワークスペースを復元しました。`
        );
      } catch {
        setNoticeBanner('スナップショットの復元に失敗しました。');
      }
    },
    [applyLoadedWorkspace, flushPendingSave]
  );

  const handleDeleteSnapshot = useCallback(async (snapshotId: string) => {
    try {
      const next = await storageManager.deleteHistorySnapshot(snapshotId);
      setHistorySnapshots(next);
    } catch {
      setNoticeBanner('スナップショットの削除に失敗しました。');
    }
  }, []);

  const handleImportBackupWorkspace = useCallback(
    async (
      pkg: ParsedBackupPackage,
      options: BackupImportOptions
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        await flushPendingSave();

        const imported = normalizeWorkspace(pkg.workspace);

        if (options.importMode === 'new_project') {
          const { projectId, workspace: savedWs, projects } =
            await storageManager.importAsNewProject(imported);
          applyLoadedWorkspace(savedWs);
          setActiveProjectId(projectId);
          setLocalProjects(projects);
          baselineFingerprintRef.current = JSON.stringify(savedWs);
          setSaveStatus({
            state: 'saved',
            storageMode: 'indexeddb',
            lastSavedAt: new Date().toISOString(),
            hasPendingChanges: false,
          });
          setBackupTransferModal((prev) => ({ ...prev, isOpen: false }));
          await refreshHistory(true);
          void refreshStorageDiagnostics();
          setNoticeBanner(
            `「${pkg.filename}」を新しいローカルプロジェクト「${savedWs.project.title}」として追加しました。`
          );
          return { ok: true };
        }

        if (options.createSafetySnapshot) {
          try {
            const { snapshots } = await storageManager.saveHistorySnapshot(
              latestWorkspaceRef.current,
              'manual'
            );
            setHistorySnapshots(snapshots);
          } catch {
            // Continue import even if optional safety snapshot fails
          }
        }

        applyLoadedWorkspace(imported);
        const { storageMode, projectSummary } = await storageManager.save(imported);
        if (projectSummary) {
          setActiveProjectId(projectSummary.id);
          setLocalProjects((prev) => [
            projectSummary,
            ...prev.filter((p) => p.id !== projectSummary.id),
          ]);
        }
        baselineFingerprintRef.current = JSON.stringify(imported);
        setSaveStatus({
          state: 'saved',
          storageMode,
          lastSavedAt: new Date().toISOString(),
          hasPendingChanges: false,
        });
        setBackupTransferModal((prev) => ({ ...prev, isOpen: false }));
        await refreshHistory(true);
        void refreshStorageDiagnostics();
        setNoticeBanner(
          `「${pkg.filename}」からプロジェクト「${imported.project.title}」を読み込みました（直前の状態は履歴へ退避済み）。`
        );
        return { ok: true };
      } catch (err: unknown) {
        const message = formatStorageErrorMessage(err);
        return { ok: false, error: message };
      }
    },
    [applyLoadedWorkspace, flushPendingSave, refreshHistory, refreshStorageDiagnostics]
  );

  // Local multi-project handlers (IndexedDB)
  const handleSwitchLocalProject = useCallback(
    async (projectId: string) => {
      await flushPendingSave();
      const { workspace: nextWs, activeProjectId: nextId, projects } =
        await storageManager.switchProject(projectId);
      applyLoadedWorkspace(nextWs);
      setActiveProjectId(nextId);
      setLocalProjects(projects);
      baselineFingerprintRef.current = JSON.stringify(nextWs);
      setSaveStatus({
        state: 'saved',
        storageMode: 'indexeddb',
        lastSavedAt: new Date().toISOString(),
        hasPendingChanges: false,
      });
      await refreshHistory(true);
      void refreshStorageDiagnostics();
    },
    [applyLoadedWorkspace, flushPendingSave, refreshHistory, refreshStorageDiagnostics]
  );

  const handleCreateLocalBlankProject = useCallback(
    async (title: string) => {
      await flushPendingSave();
      const nextWs = createWorkspaceFromTemplate({
        title,
        template: 'minimal',
        activeMode: latestWorkspaceRef.current.project.activeMode,
      });
      const { projectId, workspace: savedWs, projects } =
        await storageManager.createLocalProject(nextWs);
      applyLoadedWorkspace(savedWs);
      setActiveProjectId(projectId);
      setLocalProjects(projects);
      baselineFingerprintRef.current = JSON.stringify(savedWs);
      setSaveStatus({
        state: 'saved',
        storageMode: 'indexeddb',
        lastSavedAt: new Date().toISOString(),
        hasPendingChanges: false,
      });
      await refreshHistory(true);
      void refreshStorageDiagnostics();
      setNoticeBanner(`新規プロジェクト「${savedWs.project.title}」を端末内に作成しました。`);
    },
    [applyLoadedWorkspace, flushPendingSave, refreshHistory, refreshStorageDiagnostics]
  );

  const handleCreateLocalSampleProject = useCallback(async () => {
    await flushPendingSave();
    const nextWs = createWorkspaceFromTemplate({
      title: 'サンプル作品',
      template: 'sample',
      activeMode: latestWorkspaceRef.current.project.activeMode,
    });
    const { projectId, workspace: savedWs, projects } =
      await storageManager.createLocalProject(nextWs);
    applyLoadedWorkspace(savedWs);
    setActiveProjectId(projectId);
    setLocalProjects(projects);
    baselineFingerprintRef.current = JSON.stringify(savedWs);
    setSaveStatus({
      state: 'saved',
      storageMode: 'indexeddb',
      lastSavedAt: new Date().toISOString(),
      hasPendingChanges: false,
    });
    await refreshHistory(true);
    void refreshStorageDiagnostics();
  }, [applyLoadedWorkspace, flushPendingSave, refreshHistory, refreshStorageDiagnostics]);

  const handleDuplicateLocalProject = useCallback(
    async (projectId: string) => {
      await flushPendingSave();
      const { projectId: newId, workspace: savedWs, projects } =
        await storageManager.duplicateProject(projectId);
      applyLoadedWorkspace(savedWs);
      setActiveProjectId(newId);
      setLocalProjects(projects);
      baselineFingerprintRef.current = JSON.stringify(savedWs);
      await refreshHistory(true);
      void refreshStorageDiagnostics();
    },
    [applyLoadedWorkspace, flushPendingSave, refreshHistory, refreshStorageDiagnostics]
  );

  const handleRenameLocalProject = useCallback(
    async (projectId: string, newTitle: string) => {
      const projects = await storageManager.renameProject(projectId, newTitle);
      setLocalProjects(projects);
      if (projectId === activeProjectId) {
        skipNextSaveEffectRef.current = true;
        setWorkspace((prev) => ({
          ...prev,
          project: { ...prev.project, title: newTitle },
        }));
      }
    },
    [activeProjectId]
  );

  const handleDeleteLocalProject = useCallback(
    async (projectId: string) => {
      const { activeProjectId: nextId, workspace: nextWs, projects } =
        await storageManager.deleteLocalProject(projectId);
      setLocalProjects(projects);
      if (nextId !== activeProjectId || projectId === activeProjectId) {
        applyLoadedWorkspace(nextWs);
        setActiveProjectId(nextId);
        baselineFingerprintRef.current = JSON.stringify(nextWs);
        await refreshHistory(true);
      }
      void refreshStorageDiagnostics();
    },
    [activeProjectId, applyLoadedWorkspace, refreshHistory, refreshStorageDiagnostics]
  );

  const handleRequestPersistentStorage = useCallback(async () => {
    const res = await storageManager.requestPersistentStorage();
    await refreshStorageDiagnostics();
    setNoticeBanner(
      res.persisted
        ? 'ストレージの永続化（削除保護）が有効になりました。'
        : 'ブラウザのポリシーにより自動永続化は保留されました。ホーム画面へ追加（PWA）すると保護されやすくなります。'
    );
  }, [refreshStorageDiagnostics]);

  // Flush pending debounced edits immediately when switching apps / hiding tab / leaving page
  useEffect(() => {
    if (!hydrated) return;
    const handleBackgroundFlush = () => {
      if (debounceTimerRef.current !== null || saveStatusRef.current.hasPendingChanges) {
        void flushPendingSave();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleBackgroundFlush();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleBackgroundFlush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleBackgroundFlush);
    };
  }, [hydrated, flushPendingSave]);

  // Debounced auto-save countdown on workspace changes
  useEffect(() => {
    if (!hydrated) return;
    if (skipNextSaveEffectRef.current) {
      skipNextSaveEffectRef.current = false;
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    const targetTime = Date.now() + DEBOUNCE_SAVE_MS;
    setSaveStatus((prev) => ({
      ...prev,
      state: 'saved',
      hasPendingChanges: true,
      nextAutoSaveAt: targetTime,
    }));

    debounceTimerRef.current = window.setTimeout(() => {
      void performSave();
    }, DEBOUNCE_SAVE_MS);
  }, [workspace, hydrated, performSave]);

  const activeMode = workspace.project.activeMode;

  // Sync theme-color meta tag with active mode's light header surface for crisp OS status bar readability
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', activeMode === 'adult' ? '#fff1f2' : '#ffffff');
    }
  }, [activeMode]);

  const handleToggleMode = useCallback((nextMode: ActiveMode) => {
    setWorkspace((prev) => {
      if (prev.project.activeMode === nextMode) return prev;
      return {
        ...prev,
        project: {
          ...prev.project,
          activeMode: nextMode,
        },
      };
    });
  }, []);

  // Adaptive 3-stage viewport tier sync (wide >= 1280, medium 1024-1279, narrow < 1024)
  useEffect(() => {
    const handleResize = () => {
      const next = getViewportTier();
      setViewportTier((prev) => {
        if (prev === next) return prev;
        if (next === 'wide') {
          setLeftPaneOpen(true);
          setRightPaneOpen(true);
        } else if (next === 'medium') {
          setLeftPaneOpen(true);
          setRightPaneOpen(false);
        } else {
          setLeftPaneOpen(false);
          setRightPaneOpen(false);
        }
        return next;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isLeftOverlay = viewportTier === 'narrow';
  const isRightOverlay = viewportTier !== 'wide';
  const showLeftPane = !focusMode && leftPaneOpen;
  const showRightPane = !focusMode && rightPaneOpen;

  const handleToggleLeftPane = useCallback(() => {
    if (focusMode) {
      setFocusMode(false);
      setLeftPaneOpen(true);
      if (isLeftOverlay) {
        setRightPaneOpen(false);
      }
      return;
    }
    setLeftPaneOpen((prev) => {
      const next = !prev;
      if (next && isLeftOverlay) {
        setRightPaneOpen(false);
      }
      return next;
    });
  }, [focusMode, isLeftOverlay]);

  const handleToggleRightPane = useCallback(() => {
    if (focusMode) {
      setFocusMode(false);
      setRightPaneOpen(true);
      if (isLeftOverlay) {
        setLeftPaneOpen(false);
      }
      return;
    }
    setRightPaneOpen((prev) => {
      const next = !prev;
      if (next && isLeftOverlay) {
        setLeftPaneOpen(false);
      }
      return next;
    });
  }, [focusMode, isLeftOverlay]);

  // Global keyboard shortcuts: Ctrl/Cmd + Shift + M for mode switch, Esc to close overlays or exit Focus Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleMode(activeMode === 'general' ? 'adult' : 'general');
      } else if (e.key === 'Escape') {
        if (isLeftOverlay && showLeftPane) {
          setLeftPaneOpen(false);
        } else if (isRightOverlay && showRightPane) {
          setRightPaneOpen(false);
        } else if (focusMode) {
          setFocusMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeMode,
    focusMode,
    handleToggleMode,
    isLeftOverlay,
    isRightOverlay,
    showLeftPane,
    showRightPane,
  ]);

  const activeScene = useMemo(() => {
    if (selectedItem.type !== 'scene') return null;
    return workspace.scenes.find((s) => s.sceneId === selectedItem.id) ?? null;
  }, [workspace.scenes, selectedItem]);

  const activeCharacter = useMemo(() => {
    if (selectedItem.type !== 'character') return null;
    return workspace.characters.find((c) => c.id === selectedItem.id) ?? null;
  }, [workspace.characters, selectedItem]);

  const activeWorldSetting = useMemo(() => {
    if (selectedItem.type !== 'world') return null;
    return (workspace.worldSettings ?? []).find((w) => w.id === selectedItem.id) ?? null;
  }, [workspace.worldSettings, selectedItem]);

  const activeIdea = useMemo(() => {
    if (selectedItem.type !== 'idea') return null;
    return (workspace.ideas ?? []).find((item) => item.id === selectedItem.id) ?? null;
  }, [workspace.ideas, selectedItem]);

  const activeIllustration = useMemo(() => {
    if (selectedItem.type !== 'illustration') return null;
    return (workspace.illustrations ?? []).find((item) => item.id === selectedItem.id) ?? null;
  }, [workspace.illustrations, selectedItem]);

  const activePlot = useMemo(() => {
    if (selectedItem.type === 'plot') {
      return workspace.plots.find((p) => p.plotId === selectedItem.id) ?? workspace.plots[0];
    }
    if (splitPlotId) {
      const manual = workspace.plots.find((p) => p.plotId === splitPlotId);
      if (manual) return manual;
    }
    if (activeScene) {
      const linked = workspace.plots.find((p) =>
        p.cards.some((c) => c.linkedSceneId === activeScene.sceneId)
      );
      if (linked) return linked;
    }
    return workspace.plots[0];
  }, [workspace.plots, selectedItem, splitPlotId, activeScene]);

  const pendingDeleteCharImpact = useMemo(() => {
    if (!pendingDeleteCharId) return null;
    return analyzeCharacterDeleteImpact(workspace, pendingDeleteCharId);
  }, [workspace, pendingDeleteCharId]);

  useEffect(() => {
    return () => {
      if (deleteUndoTimerRef.current !== null) {
        window.clearTimeout(deleteUndoTimerRef.current);
      }
    };
  }, []);

  const handleDirectoryConnectResult = (result: DirectoryConnectResult) => {
    if (result.status === 'connected' && result.handle) {
      if (result.loadedWorkspace) {
        applyLoadedWorkspace(result.loadedWorkspace);
        baselineFingerprintRef.current = JSON.stringify(result.loadedWorkspace);
      }
      setPendingReconnectDir(null);
      setSaveStatus({
        state: 'saved',
        storageMode: 'filesystem',
        directoryName: result.handle.name,
        lastSavedAt: new Date().toISOString(),
        hasPendingChanges: false,
      });
      setNoticeBanner(result.message);
      void refreshHistory(true);
      return;
    }

    if (result.status === 'needs-init-choice' && result.handle) {
      setPendingEmptyDir(result.handle);
      return;
    }

    if (result.status !== 'cancelled') {
      setNoticeBanner(result.message);
    }
  };

  const handleConnectFolder = async () => {
    await flushPendingSave();
    const result = await storageManager.connectDirectory(latestWorkspaceRef.current);
    handleDirectoryConnectResult(result);
  };

  const handleReconnectFolder = async () => {
    await flushPendingSave();
    const result = await storageManager.reconnectStoredDirectory();
    handleDirectoryConnectResult(result);
  };

  const handleDisconnectFolder = async () => {
    await flushPendingSave();
    await storageManager.disconnectDirectory();
    const { storageMode } = await saveWorkspaceToBrowser(latestWorkspaceRef.current);
    setPendingReconnectDir(null);
    setSaveStatus({
      state: 'saved',
      storageMode,
      lastSavedAt: new Date().toISOString(),
      hasPendingChanges: false,
    });
    setNoticeBanner('フォルダ連携を解除し、ブラウザ内保存へ切り替えました。');
    void refreshHistory(true);
  };

  const handleCreateProjectInFolder = async (
    spec: ProjectCreationSpec & { folderName: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    const pick = await storageManager.pickParentDirectoryForNewProject();
    if (pick.status === 'cancelled') {
      return { ok: false };
    }
    if (pick.status !== 'picked' || !pick.handle) {
      return { ok: false, error: pick.message };
    }

    const exists = await storageManager.checkSubdirectoryExists(pick.handle, spec.folderName);
    if (exists) {
      return {
        ok: false,
        error: `保存先「${pick.handle.name}」内にフォルダ「${spec.folderName}」が既に存在します。別のフォルダ名に変更するか、「フォルダ変更」から既存フォルダを開いてください。`,
      };
    }

    await flushPendingSave();

    const nextWorkspace = createWorkspaceFromTemplate({
      title: spec.title,
      template: spec.template,
      activeMode: spec.activeMode,
    });

    try {
      const subDir = await storageManager.createProjectInNewSubdirectory(
        pick.handle,
        spec.folderName,
        nextWorkspace
      );
      applyLoadedWorkspace(nextWorkspace);
      baselineFingerprintRef.current = JSON.stringify(nextWorkspace);
      setPendingReconnectDir(null);
      setSaveStatus({
        state: 'saved',
        storageMode: 'filesystem',
        directoryName: subDir.name,
        lastSavedAt: new Date().toISOString(),
        hasPendingChanges: false,
      });
      setIsNewProjectModalOpen(false);
      setNoticeBanner(
        `保存先「${pick.handle.name}/${subDir.name}」に新規プロジェクト「${nextWorkspace.project.title}」を作成し、同期を開始しました。`
      );
      void refreshHistory(true);
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'フォルダの作成・書き出しに失敗しました。書き込み権限をご確認ください。',
      };
    }
  };

  const handleConfirmEmptyFolderChoice = async (
    choice: EmptyFolderChoice,
    spec: ProjectCreationSpec
  ) => {
    if (!pendingEmptyDir) return;
    const handle = pendingEmptyDir;
    const targetWorkspace =
      choice === 'export-current'
        ? latestWorkspaceRef.current
        : createWorkspaceFromTemplate({
            title: spec.title,
            template: spec.template,
            activeMode: spec.activeMode,
          });

    try {
      await storageManager.initializeDirectory(handle, targetWorkspace);
      if (choice === 'new-blank') {
        applyLoadedWorkspace(targetWorkspace);
      } else {
        skipNextSaveEffectRef.current = true;
      }
      baselineFingerprintRef.current = JSON.stringify(targetWorkspace);
      setPendingReconnectDir(null);
      setSaveStatus({
        state: 'saved',
        storageMode: 'filesystem',
        directoryName: handle.name,
        lastSavedAt: new Date().toISOString(),
        hasPendingChanges: false,
      });
      setNoticeBanner(
        choice === 'new-blank'
          ? `フォルダ「${handle.name}」で新規プロジェクト「${targetWorkspace.project.title}」を開始しました。`
          : `フォルダ「${handle.name}」へ現在の作業内容を書き出し、同期を開始しました。`
      );
      void refreshHistory(true);
    } catch {
      setNoticeBanner(`フォルダ「${handle.name}」への書き込みに失敗しました。`);
    } finally {
      setPendingEmptyDir(null);
    }
  };

  const handleConfirmResetBrowserProject = async (spec: ProjectCreationSpec) => {
    await flushPendingSave();
    const nextWorkspace = createWorkspaceFromTemplate({
      title: spec.title,
      template: spec.template,
      activeMode: spec.activeMode,
    });
    const mode = await storageManager.resetToBrowserWorkspace(nextWorkspace);
    applyLoadedWorkspace(nextWorkspace);
    baselineFingerprintRef.current = JSON.stringify(nextWorkspace);
    setPendingReconnectDir(null);
    void refreshHistory(true);
    setSaveStatus({
      state: 'saved',
      storageMode: mode,
      lastSavedAt: new Date().toISOString(),
      hasPendingChanges: false,
    });
    setIsResetBrowserModalOpen(false);
    setNoticeBanner(
      `新規プロジェクト「${nextWorkspace.project.title}」を作成しました（ブラウザ内保存）。`
    );
  };

  const handleUpdateScene = (updated: SceneData) => {
    setWorkspace((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.sceneId === updated.sceneId ? updated : s)),
    }));
  };

  const handleUpdateCharacter = (updated: CharacterData) => {
    setWorkspace((prev) => ({
      ...prev,
      characters: prev.characters.map((c) => (c.id === updated.id ? updated : c)),
    }));
  };

  const handleBulkAddCommonField = useCallback(
    ({
      sourceCharacterId,
      field,
      scope,
      saveAsDefault,
    }: {
      sourceCharacterId: string;
      field: CustomCommonFieldTemplate;
      scope: BulkFieldAddScope;
      saveAsDefault: boolean;
    }): BulkFieldAddResult => {
      const sourceChar = workspace.characters.find((c) => c.id === sourceCharacterId);
      const sourceFolder = sourceChar?.folder;
      const isTarget = (c: CharacterData) => {
        if (scope === 'all') return true;
        if (scope === 'same_folder' && sourceFolder) {
          return c.folder === sourceFolder;
        }
        return c.id === sourceCharacterId;
      };

      let addedCount = 0;
      let skippedCount = 0;
      for (const c of workspace.characters) {
        if (!isTarget(c)) continue;
        if ((c.customCommonFields ?? []).some((f) => f.key === field.key)) {
          skippedCount++;
        } else {
          addedCount++;
        }
      }

      const alreadyInTemplate = (workspace.project.defaultCustomCommonFields ?? []).some(
        (t) => t.key === field.key
      );
      const registeredTemplate = saveAsDefault && !alreadyInTemplate;

      setWorkspace((prev) => {
        const prevSource = prev.characters.find((c) => c.id === sourceCharacterId);
        const prevFolder = prevSource?.folder;
        const matches = (c: CharacterData) => {
          if (scope === 'all') return true;
          if (scope === 'same_folder' && prevFolder) {
            return c.folder === prevFolder;
          }
          return c.id === sourceCharacterId;
        };

        const cleanCategory =
          typeof field.category === 'string' && field.category.trim()
            ? field.category.trim()
            : undefined;
        const standardCatSet = new Set<string>(STANDARD_CHARACTER_CATEGORIES);

        const nextCharacters = prev.characters.map((c) => {
          if (!matches(c)) return c;
          const existing = c.customCommonFields ?? [];
          if (existing.some((f) => f.key === field.key)) return c;
          return {
            ...c,
            customCommonFields: [
              ...existing,
              {
                key: field.key,
                label: field.label,
                value: '',
                multiline: Boolean(field.multiline),
                category: cleanCategory,
              },
            ],
          };
        });

        const prevDefaults = prev.project.defaultCustomCommonFields ?? [];
        const nextDefaults =
          saveAsDefault && !prevDefaults.some((t) => t.key === field.key)
            ? [
                ...prevDefaults,
                {
                  key: field.key,
                  label: field.label,
                  multiline: Boolean(field.multiline),
                  category: cleanCategory,
                },
              ]
            : prevDefaults;

        const prevCustomCategories = prev.project.customCharacterCategories ?? [];
        const nextCustomCategories =
          cleanCategory &&
          !standardCatSet.has(cleanCategory) &&
          !prevCustomCategories.includes(cleanCategory)
            ? [...prevCustomCategories, cleanCategory]
            : prevCustomCategories;

        return {
          ...prev,
          characters: nextCharacters,
          project: {
            ...prev.project,
            defaultCustomCommonFields: nextDefaults,
            customCharacterCategories: nextCustomCategories,
          },
        };
      });

      return { addedCount, skippedCount, registeredTemplate };
    },
    [workspace.characters, workspace.project.defaultCustomCommonFields]
  );

  const handleBulkAddDualField = useCallback(
    ({
      sourceCharacterId,
      field,
      scope,
      saveAsDefault,
    }: {
      sourceCharacterId: string;
      field: DualProfileFieldDef;
      scope: BulkFieldAddScope;
      saveAsDefault: boolean;
    }): BulkFieldAddResult => {
      const sourceChar = workspace.characters.find((c) => c.id === sourceCharacterId);
      const sourceFolder = sourceChar?.folder;
      const isTarget = (c: CharacterData) => {
        if (scope === 'all') return true;
        if (scope === 'same_folder' && sourceFolder) {
          return c.folder === sourceFolder;
        }
        return c.id === sourceCharacterId;
      };

      let addedCount = 0;
      let skippedCount = 0;
      for (const c of workspace.characters) {
        if (!isTarget(c)) continue;
        if ((c.dualFields ?? []).some((f) => f.key === field.key)) {
          skippedCount++;
        } else {
          addedCount++;
        }
      }

      const alreadyInTemplate = (workspace.project.defaultDualFields ?? []).some(
        (t) => t.key === field.key
      );
      const registeredTemplate = saveAsDefault && !alreadyInTemplate;

      setWorkspace((prev) => {
        const prevSource = prev.characters.find((c) => c.id === sourceCharacterId);
        const prevFolder = prevSource?.folder;
        const matches = (c: CharacterData) => {
          if (scope === 'all') return true;
          if (scope === 'same_folder' && prevFolder) {
            return c.folder === prevFolder;
          }
          return c.id === sourceCharacterId;
        };

        const nextCharacters = prev.characters.map((c) => {
          if (!matches(c)) return c;
          const existingDual = c.dualFields ?? [];
          if (existingDual.some((f) => f.key === field.key)) return c;

          const baseVal = getCharacterCommonValueByKey(c, field.key);
          const prevGeneral = c.profiles?.general?.[field.key];
          const prevAdult = c.profiles?.adult?.[field.key];

          return {
            ...c,
            dualFields: [
              ...existingDual,
              {
                key: field.key,
                label: field.label,
                multiline: Boolean(field.multiline),
              },
            ],
            profiles: {
              general: {
                ...(c.profiles?.general ?? {}),
                [field.key]: prevGeneral ?? baseVal,
              },
              adult: {
                ...(c.profiles?.adult ?? {}),
                [field.key]: prevAdult ?? baseVal,
              },
            },
          };
        });

        const prevDefaults = prev.project.defaultDualFields ?? [];
        const nextDefaults =
          saveAsDefault && !prevDefaults.some((t) => t.key === field.key)
            ? [
                ...prevDefaults,
                {
                  key: field.key,
                  label: field.label,
                  multiline: Boolean(field.multiline),
                },
              ]
            : prevDefaults;

        return {
          ...prev,
          characters: nextCharacters,
          project: {
            ...prev.project,
            defaultDualFields: nextDefaults,
          },
        };
      });

      return { addedCount, skippedCount, registeredTemplate };
    },
    [workspace.characters, workspace.project.defaultDualFields]
  );

  const handleRemoveDefaultCommonField = useCallback((key: string) => {
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        defaultCustomCommonFields: (prev.project.defaultCustomCommonFields ?? []).filter(
          (f) => f.key !== key
        ),
      },
    }));
  }, []);

  const handleRemoveDefaultDualField = useCallback((key: string) => {
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        defaultDualFields: (prev.project.defaultDualFields ?? []).filter(
          (f) => f.key !== key
        ),
      },
    }));
  }, []);

  const handleUpdatePlot = (updated: PlotData) => {
    setWorkspace((prev) => ({
      ...prev,
      plots: prev.plots.map((p) => (p.plotId === updated.plotId ? updated : p)),
      project: {
        ...prev.project,
        chapters: prev.project.chapters.map((ch) =>
          ch.plotId === updated.plotId ? { ...ch, title: updated.title } : ch
        ),
      },
    }));
  };

  const handleAssignSceneToCard = useCallback(
    (targetPlotId: string, targetCardId: string, sceneId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        plots: prev.plots.map((p) => ({
          ...p,
          cards: p.cards.map((c) => {
            if (p.plotId === targetPlotId && c.cardId === targetCardId) {
              return { ...c, linkedSceneId: sceneId };
            }
            if (sceneId && c.linkedSceneId === sceneId) {
              return { ...c, linkedSceneId: '' };
            }
            return c;
          }),
        })),
      }));
    },
    []
  );

  const moveScenesToFolderInList = (
    scenes: SceneData[],
    sceneIds: string[],
    targetFolder?: string
  ): { scenes: SceneData[]; movedCount: number; renamedCount: number } => {
    const cleanFolder = sanitizeSceneFolderName(targetFolder) || undefined;
    const idSet = new Set(sceneIds);
    if (idSet.size === 0) return { scenes, movedCount: 0, renamedCount: 0 };

    const siblingsInDest = new Set(
      scenes
        .filter(
          (s) =>
            (s.folder ?? undefined) === cleanFolder &&
            (!idSet.has(s.sceneId) || (s.folder ?? undefined) === cleanFolder)
        )
        .map((s) => getSceneFilename(s).toLowerCase())
    );

    let movedCount = 0;
    let renamedCount = 0;

    const nextScenes = scenes.map((s) => {
      if (!idSet.has(s.sceneId)) return s;
      if ((s.folder ?? undefined) === cleanFolder) return s;

      const origFilename = getSceneFilename(s);
      let nextFilename = origFilename;
      if (siblingsInDest.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.md$/i, '');
        let n = 2;
        while (siblingsInDest.has(`${base}_${n}.md`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.md`;
        renamedCount += 1;
      }
      siblingsInDest.add(nextFilename.toLowerCase());
      movedCount += 1;
      return { ...s, folder: cleanFolder, filename: nextFilename };
    });

    return { scenes: nextScenes, movedCount, renamedCount };
  };

  const handleMoveCardToPlot = useCallback(
    (
      sourcePlotId: string,
      targetPlotId: string,
      cardId: string,
      options: {
        position: MoveCardPosition;
        openTargetPlot: boolean;
        moveLinkedSceneToTargetFolder?: boolean;
      }
    ) => {
      if (sourcePlotId === targetPlotId) return;

      const currentWorkspace = latestWorkspaceRef.current;
      const sourcePlot = currentWorkspace.plots.find((p) => p.plotId === sourcePlotId);
      const targetPlot = currentWorkspace.plots.find((p) => p.plotId === targetPlotId);
      const movingCard = sourcePlot?.cards.find((c) => c.cardId === cardId);
      if (!sourcePlot || !targetPlot || !movingCard) return;

      const linkedSceneId = movingCard.linkedSceneId;
      const linkedSceneObj = linkedSceneId
        ? currentWorkspace.scenes.find((s) => s.sceneId === linkedSceneId)
        : undefined;
      const willMoveSceneFolder = Boolean(
        options.moveLinkedSceneToTargetFolder &&
          linkedSceneObj &&
          targetPlot.linkedSceneFolder &&
          (linkedSceneObj.folder ?? undefined) !== targetPlot.linkedSceneFolder
      );

      setWorkspace((prev) => {
        const prevSource = prev.plots.find((p) => p.plotId === sourcePlotId);
        const prevTarget = prev.plots.find((p) => p.plotId === targetPlotId);
        if (!prevSource || !prevTarget) return prev;

        const cardToMove = prevSource.cards.find((c) => c.cardId === cardId);
        if (!cardToMove) return prev;

        const targetExistingIds = new Set(prevTarget.cards.map((c) => c.cardId));
        let nextCardId = cardToMove.cardId;
        if (targetExistingIds.has(nextCardId)) {
          do {
            nextCardId = `card_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
          } while (targetExistingIds.has(nextCardId));
        }

        const normalizedCard: PlotCard = {
          ...cardToMove,
          cardId: nextCardId,
          connections: undefined,
          chartPos: undefined,
          inStaging: undefined,
        };

        const nextSourceCards = [...prevSource.cards]
          .sort((a, b) => a.order - b.order)
          .filter((c) => c.cardId !== cardId)
          .map((c, idx) => {
            const nextConnections = c.connections?.filter(
              (conn) => conn.targetCardId !== cardId
            );
            return {
              ...c,
              order: idx + 1,
              connections:
                nextConnections && nextConnections.length > 0 ? nextConnections : undefined,
            };
          });

        const targetSorted = [...prevTarget.cards].sort((a, b) => a.order - b.order);
        const combinedTarget =
          options.position === 'start'
            ? [normalizedCard, ...targetSorted]
            : [...targetSorted, normalizedCard];
        const nextTargetCards = combinedTarget.map((c, idx) => ({ ...c, order: idx + 1 }));

        let nextChapters = prev.project.chapters;
        if (cardToMove.linkedSceneId) {
          const sid = cardToMove.linkedSceneId;
          const hasTargetChapter = prev.project.chapters.some(
            (ch) => ch.plotId === targetPlotId
          );
          const hasSourceChapter = prev.project.chapters.some(
            (ch) => ch.plotId === sourcePlotId
          );

          if (hasTargetChapter) {
            nextChapters = prev.project.chapters.map((ch) => {
              const filtered = ch.sceneIds.filter((id) => id !== sid);
              if (ch.plotId === targetPlotId) {
                return {
                  ...ch,
                  sceneIds:
                    options.position === 'start'
                      ? [sid, ...filtered]
                      : [...filtered, sid],
                };
              }
              return filtered.length !== ch.sceneIds.length
                ? { ...ch, sceneIds: filtered }
                : ch;
            });
          } else if (hasSourceChapter) {
            nextChapters = prev.project.chapters.map((ch) =>
              ch.plotId === sourcePlotId
                ? { ...ch, sceneIds: ch.sceneIds.filter((id) => id !== sid) }
                : ch
            );
          }
        }

        let nextScenes = prev.scenes;
        let nextSceneFolders = prev.project.sceneFolders ?? [];
        if (
          options.moveLinkedSceneToTargetFolder &&
          cardToMove.linkedSceneId &&
          prevTarget.linkedSceneFolder
        ) {
          const movedRes = moveScenesToFolderInList(
            prev.scenes,
            [cardToMove.linkedSceneId],
            prevTarget.linkedSceneFolder
          );
          nextScenes = movedRes.scenes;
          if (!nextSceneFolders.includes(prevTarget.linkedSceneFolder)) {
            nextSceneFolders = [...nextSceneFolders, prevTarget.linkedSceneFolder];
          }
        }

        return {
          ...prev,
          scenes: nextScenes,
          plots: prev.plots.map((p) => {
            if (p.plotId === sourcePlotId) return { ...p, cards: nextSourceCards };
            if (p.plotId === targetPlotId) return { ...p, cards: nextTargetCards };
            return p;
          }),
          project: {
            ...prev.project,
            sceneFolders: nextSceneFolders,
            chapters: nextChapters,
          },
        };
      });

      if (options.openTargetPlot) {
        setSplitPlotId(targetPlotId);
        if (selectedItem.type === 'plot') {
          setSelectedItem({ type: 'plot', id: targetPlotId });
        }
      }

      const cardLabel =
        movingCard.title?.trim() || `#${String(movingCard.order).padStart(2, '0')}`;
      const targetName = `${targetPlot.title || '無題プロット'} (${getPlotFilename(targetPlot)})`;
      if (willMoveSceneFolder && targetPlot.linkedSceneFolder) {
        setNoticeBanner(
          `カード「${cardLabel}」を「${targetName}」へ移動し、紐付けシーンも「${targetPlot.linkedSceneFolder}/」へ移動しました。`
        );
      } else {
        setNoticeBanner(
          linkedSceneId
            ? `カード「${cardLabel}」を「${targetName}」へ移動しました（章シーンリストも連動）。`
            : `カード「${cardLabel}」を「${targetName}」へ移動しました。`
        );
      }
    },
    [selectedItem.type]
  );

  const handleCreateSceneAndLink = useCallback((plotId: string, cardId: string) => {
    const current = latestWorkspaceRef.current;
    const targetPlot = current.plots.find((p) => p.plotId === plotId);
    const targetCard = targetPlot?.cards.find((c) => c.cardId === cardId);
    if (!targetPlot || !targetCard) return;

    const cleanFolder = sanitizeSceneFolderName(targetPlot.linkedSceneFolder) || undefined;
    const num = current.scenes.length + 1;
    const id = `scene_${String(num).padStart(2, '0')}_${Date.now().toString(36).slice(-4)}`;
    const sceneTitle = targetCard.title?.trim() || `新規シーン ${num}`;

    setWorkspace((prev) => {
      const prevPlot = prev.plots.find((p) => p.plotId === plotId);
      const prevCard = prevPlot?.cards.find((c) => c.cardId === cardId);
      if (!prevPlot || !prevCard) return prev;

      const folderName = sanitizeSceneFolderName(prevPlot.linkedSceneFolder) || undefined;
      const siblingsInDest = new Set(
        prev.scenes
          .filter((s) => (s.folder ?? undefined) === folderName)
          .map((s) => getSceneFilename(s).toLowerCase())
      );
      let filename = `${id}.md`;
      if (siblingsInDest.has(filename.toLowerCase())) {
        let n = 2;
        while (siblingsInDest.has(`${id}_${n}.md`.toLowerCase())) n++;
        filename = `${id}_${n}.md`;
      }

      const isMangaDefault = prev.project.defaultSceneFormat === 'manga';
      const newScene: SceneData = {
        sceneId: id,
        filename,
        folder: folderName,
        title: sceneTitle,
        visibility: prevCard.visibility,
        characters:
          prevCard.characters && prevCard.characters.length > 0
            ? [...prevCard.characters]
            : prev.characters.map((c) => c.id),
        ...(isMangaDefault
          ? {
              format: 'manga' as const,
              mangaBinding: 'rtl' as const,
              mangaStartPage: 1,
              body: serializeMangaMarkdown([createEmptyMangaPage(3)]),
            }
          : {
              body: '',
            }),
      };

      const prevFolders = prev.project.sceneFolders ?? [];
      const nextFolders =
        folderName && !prevFolders.includes(folderName)
          ? [...prevFolders, folderName]
          : prevFolders;

      const nextChapters = prev.project.chapters.map((ch) =>
        ch.plotId === plotId && !ch.sceneIds.includes(id)
          ? { ...ch, sceneIds: [...ch.sceneIds, id] }
          : ch
      );

      const nextScenes = [...prev.scenes, newScene];
      return {
        ...prev,
        scenes: nextScenes,
        plots: prev.plots.map((p) =>
          p.plotId === plotId
            ? {
                ...p,
                cards: p.cards.map((c) =>
                  c.cardId === cardId ? { ...c, linkedSceneId: id } : c
                ),
              }
            : p
        ),
        project: {
          ...prev.project,
          sceneFolders: nextFolders,
          sceneOrder: nextScenes.map((s) => s.sceneId),
          chapters: nextChapters,
        },
      };
    });

    setNoticeBanner(
      cleanFolder
        ? `シーン「${sceneTitle}」を「${cleanFolder}/」に作成して紐付けました。`
        : `シーン「${sceneTitle}」を作成して紐付けました。`
    );
  }, []);

  const handleMoveScenesToFolder = useCallback((sceneIds: string[], targetFolder: string) => {
    const cleanFolder = sanitizeSceneFolderName(targetFolder) || undefined;
    if (!cleanFolder || sceneIds.length === 0) return;

    const current = latestWorkspaceRef.current;
    const preview = moveScenesToFolderInList(current.scenes, sceneIds, cleanFolder);
    if (preview.movedCount === 0) return;

    setWorkspace((prev) => {
      const moved = moveScenesToFolderInList(prev.scenes, sceneIds, cleanFolder);
      const prevFolders = prev.project.sceneFolders ?? [];
      const nextFolders = prevFolders.includes(cleanFolder)
        ? prevFolders
        : [...prevFolders, cleanFolder];
      return {
        ...prev,
        project: {
          ...prev.project,
          sceneFolders: nextFolders,
        },
        scenes: moved.scenes,
      };
    });

    setNoticeBanner(
      preview.renamedCount > 0
        ? `${preview.movedCount}件のシーンを「${cleanFolder}/」へ移動しました（重複ファイル名 ${preview.renamedCount}件に連番付与）。`
        : `${preview.movedCount}件のシーンを「${cleanFolder}/」へ移動しました。`
    );
  }, []);

  const handleAddScene = (folder?: string) => {
    const cleanFolder = sanitizeSceneFolderName(folder) || undefined;
    const num = workspace.scenes.length + 1;
    const id = `scene_${String(num).padStart(2, '0')}_${Date.now().toString(36).slice(-4)}`;
    const isMangaDefault = workspace.project.defaultSceneFormat === 'manga';
    const newScene: SceneData = {
      sceneId: id,
      filename: `${id}.md`,
      folder: cleanFolder,
      title: isMangaDefault ? `新規マンガ脚本 ${num}` : `新規シーン ${num}`,
      visibility: activeMode === 'adult' ? 'adult_only' : 'common',
      characters: workspace.characters.map((c) => c.id),
      ...(isMangaDefault
        ? {
            format: 'manga' as const,
            mangaBinding: 'rtl' as const,
            mangaStartPage: 1,
            body: serializeMangaMarkdown([createEmptyMangaPage(3)]),
          }
        : {
            body: '',
          }),
    };
    setWorkspace((prev) => {
      const nextScenes = [...prev.scenes, newScene];
      return {
        ...prev,
        scenes: nextScenes,
        project: {
          ...prev.project,
          sceneOrder: nextScenes.map((s) => s.sceneId),
          chapters: prev.project.chapters.map((ch, idx) =>
            idx === 0 ? { ...ch, sceneIds: [...ch.sceneIds, id] } : ch
          ),
        },
      };
    });
    setSelectedItem({ type: 'scene', id });
  };

  const handleDeleteScene = (sceneId: string) => {
    setWorkspace((prev) => {
      const remaining = prev.scenes.filter((s) => s.sceneId !== sceneId);
      if (selectedItem.type === 'scene' && selectedItem.id === sceneId && remaining[0]) {
        setSelectedItem({ type: 'scene', id: remaining[0].sceneId });
      }
      return {
        ...prev,
        scenes: remaining,
        plots: prev.plots.map((p) => ({
          ...p,
          cards: p.cards.map((c) =>
            c.linkedSceneId === sceneId ? { ...c, linkedSceneId: '' } : c
          ),
        })),
        project: {
          ...prev.project,
          sceneOrder: remaining.map((s) => s.sceneId),
          chapters: prev.project.chapters.map((ch) => ({
            ...ch,
            sceneIds: ch.sceneIds.filter((id) => id !== sceneId),
          })),
        },
      };
    });
  };

  const handleCreateSceneFolder = (
    rawName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeSceneFolderName(rawName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    const existing = workspace.project.sceneFolders ?? [];
    if (existing.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        sceneFolders: [...(prev.project.sceneFolders ?? []), clean],
      },
    }));
    return { ok: true };
  };

  const handleRenameSceneFolder = (
    oldName: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeSceneFolderName(rawNewName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    if (clean === oldName) return { ok: true };
    const existing = workspace.project.sceneFolders ?? [];
    if (
      existing.some(
        (f) => f !== oldName && f.toLowerCase() === clean.toLowerCase()
      )
    ) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        sceneFolders: (prev.project.sceneFolders ?? []).map((f) =>
          f === oldName ? clean : f
        ),
      },
      scenes: prev.scenes.map((s) =>
        s.folder === oldName ? { ...s, folder: clean } : s
      ),
      plots: prev.plots.map((p) =>
        p.linkedSceneFolder === oldName ? { ...p, linkedSceneFolder: clean } : p
      ),
    }));
    return { ok: true };
  };

  const handleDeleteSceneFolder = (folderName: string) => {
    setWorkspace((prev) => {
      const targetRootFiles = new Set(
        prev.scenes
          .filter((s) => !s.folder)
          .map((s) => getSceneFilename(s).toLowerCase())
      );

      const updatedScenes = prev.scenes.map((s) => {
        if (s.folder !== folderName) return s;
        let nextFilename = getSceneFilename(s);
        if (targetRootFiles.has(nextFilename.toLowerCase())) {
          const base = nextFilename.replace(/\.md$/i, '');
          let n = 2;
          while (targetRootFiles.has(`${base}_${n}.md`.toLowerCase())) n++;
          nextFilename = `${base}_${n}.md`;
        }
        targetRootFiles.add(nextFilename.toLowerCase());
        return { ...s, folder: undefined, filename: nextFilename };
      });

      return {
        ...prev,
        project: {
          ...prev.project,
          sceneFolders: (prev.project.sceneFolders ?? []).filter(
            (f) => f !== folderName
          ),
        },
        scenes: updatedScenes,
        plots: prev.plots.map((p) =>
          p.linkedSceneFolder === folderName ? { ...p, linkedSceneFolder: undefined } : p
        ),
      };
    });
  };

  const handleMoveSceneToFolder = (sceneId: string, folder?: string) => {
    const cleanFolder = sanitizeSceneFolderName(folder) || undefined;
    setWorkspace((prev) => {
      const targetScene = prev.scenes.find((s) => s.sceneId === sceneId);
      if (!targetScene) return prev;
      if ((targetScene.folder ?? undefined) === cleanFolder) return prev;

      const siblingsInDest = new Set(
        prev.scenes
          .filter(
            (s) =>
              s.sceneId !== sceneId &&
              (s.folder ?? undefined) === cleanFolder
          )
          .map((s) => getSceneFilename(s).toLowerCase())
      );

      let nextFilename = getSceneFilename(targetScene);
      if (siblingsInDest.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.md$/i, '');
        let n = 2;
        while (siblingsInDest.has(`${base}_${n}.md`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.md`;
      }

      const prevFolders = prev.project.sceneFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;

      return {
        ...prev,
        project: {
          ...prev.project,
          sceneFolders: nextFolders,
        },
        scenes: prev.scenes.map((s) =>
          s.sceneId === sceneId
            ? { ...s, folder: cleanFolder, filename: nextFilename }
            : s
        ),
      };
    });
  };

  const handleReorderScene = useCallback(
    (sourceSceneId: string, targetSceneId: string, side: 'before' | 'after') => {
      if (sourceSceneId === targetSceneId) return;
      setWorkspace((prev) => {
        const fromIndex = prev.scenes.findIndex((s) => s.sceneId === sourceSceneId);
        const hoverIndex = prev.scenes.findIndex((s) => s.sceneId === targetSceneId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const sourceScene = prev.scenes[fromIndex];
        const targetScene = prev.scenes[hoverIndex];
        const sourceFolder = sourceScene.folder ?? undefined;
        const targetFolder = targetScene.folder ?? undefined;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(prev.scenes.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex && sourceFolder === targetFolder) return prev;

        let nextFilename = getSceneFilename(sourceScene);
        if (sourceFolder !== targetFolder) {
          const siblingsInDest = new Set(
            prev.scenes
              .filter(
                (s) =>
                  s.sceneId !== sourceSceneId && (s.folder ?? undefined) === targetFolder
              )
              .map((s) => getSceneFilename(s).toLowerCase())
          );
          if (siblingsInDest.has(nextFilename.toLowerCase())) {
            const base = nextFilename.replace(/\.md$/i, '');
            let n = 2;
            while (siblingsInDest.has(`${base}_${n}.md`.toLowerCase())) n++;
            nextFilename = `${base}_${n}.md`;
          }
        }

        const movedScene: SceneData =
          sourceFolder === targetFolder
            ? sourceScene
            : { ...sourceScene, folder: targetFolder, filename: nextFilename };

        const nextScenes = [...prev.scenes];
        nextScenes.splice(fromIndex, 1);
        nextScenes.splice(insertAt, 0, movedScene);

        const prevFolders = prev.project.sceneFolders ?? [];
        const nextFolders =
          targetFolder && !prevFolders.includes(targetFolder)
            ? [...prevFolders, targetFolder]
            : prevFolders;

        return {
          ...prev,
          scenes: nextScenes,
          project: {
            ...prev.project,
            sceneFolders: nextFolders,
            sceneOrder: nextScenes.map((s) => s.sceneId),
          },
        };
      });
    },
    []
  );

  const handleReorderSceneFolder = useCallback(
    (sourceFolder: string, targetFolder: string, side: 'before' | 'after') => {
      if (sourceFolder === targetFolder) return;
      setWorkspace((prev) => {
        const current = prev.project.sceneFolders ?? [];
        const fromIndex = current.indexOf(sourceFolder);
        const hoverIndex = current.indexOf(targetFolder);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(current.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextFolders = [...current];
        const [moved] = nextFolders.splice(fromIndex, 1);
        nextFolders.splice(insertAt, 0, moved);

        return {
          ...prev,
          project: {
            ...prev.project,
            sceneFolders: nextFolders,
          },
        };
      });
    },
    []
  );

  const handleAddCharacter = (folder?: string) => {
    const cleanFolder = sanitizeCharacterFolderName(folder) || undefined;
    const num = workspace.characters.length + 1;
    const id = `char_${num}_${Date.now().toString(36).slice(-3)}`;

    setWorkspace((prev) => {
      const defaultCommonTemplates = prev.project.defaultCustomCommonFields ?? [];
      const defaultDualTemplates = prev.project.defaultDualFields ?? [];

      const baseChar: CharacterData = {
        id,
        filename: `${id}.json`,
        folder: cleanFolder,
        shortName: `キャラ${num}`,
        common: {
          name: `新規キャラクター ${num}`,
          ruby: 'しんきキャラクター',
          firstPerson: '私',
          ageDisplay: '17歳',
          gender: '',
          occupation: '',
          affiliation: '',
          roleTitle: '',
          relationship: '',
          callPartner: '',
          secondPerson: 'あなた',
          speechStyle: '丁寧語',
          costume: '制服',
          personality: '',
          height: '',
          weight: '',
          bodyType: '',
          hairstyle: '',
          facialFeatures: '',
          posture: '',
          hobbies: '',
          skills: '',
          specialAbilities: '',
          weaknesses: '',
        },
        customCommonFields: defaultCommonTemplates.map((tpl) => ({
          key: tpl.key,
          label: tpl.label,
          value: '',
          multiline: Boolean(tpl.multiline),
          category: tpl.category,
        })),
        dualFields: defaultDualTemplates.map((tpl) => ({
          key: tpl.key,
          label: tpl.label,
          multiline: Boolean(tpl.multiline),
        })),
        profiles: {
          general: {},
          adult: {},
        },
        lockedFields: [],
      };

      for (const tpl of defaultDualTemplates) {
        const baseVal = getCharacterCommonValueByKey(baseChar, tpl.key);
        baseChar.profiles.general[tpl.key] = baseVal;
        baseChar.profiles.adult[tpl.key] = baseVal;
      }

      const nextCharacters = [...prev.characters, baseChar];
      return {
        ...prev,
        characters: nextCharacters,
        project: {
          ...prev.project,
          characterOrder: nextCharacters.map((c) => c.id),
        },
      };
    });
    setSelectedItem({ type: 'character', id });
  };

  const handleDismissDeleteUndo = useCallback(() => {
    if (deleteUndoTimerRef.current !== null) {
      window.clearTimeout(deleteUndoTimerRef.current);
      deleteUndoTimerRef.current = null;
    }
    setDeletedCharacterUndo(null);
  }, []);

  const handleRequestDeleteCharacter = useCallback((characterId: string) => {
    setPendingDeleteCharId(characterId);
  }, []);

  const handleConfirmDeleteCharacter = (characterId: string) => {
    const result = deleteCharacterFromWorkspace(workspace, characterId, selectedItem);
    setPendingDeleteCharId(null);
    if (!result) return;

    setWorkspace(result.nextWorkspace);

    if (selectedItem.type === 'character' && selectedItem.id === characterId) {
      const remainingChars = result.nextWorkspace.characters;
      if (remainingChars.length > 0) {
        const nextIdx = Math.min(result.undoSnapshot.originalIndex, remainingChars.length - 1);
        setSelectedItem({ type: 'character', id: remainingChars[nextIdx].id });
      } else if (result.nextWorkspace.scenes.length > 0) {
        setSelectedItem({ type: 'scene', id: result.nextWorkspace.scenes[0].sceneId });
      } else if (result.nextWorkspace.plots.length > 0) {
        setSelectedItem({ type: 'plot', id: result.nextWorkspace.plots[0].plotId });
      } else if ((result.nextWorkspace.worldSettings ?? []).length > 0) {
        setSelectedItem({ type: 'world', id: result.nextWorkspace.worldSettings![0].id });
      }
    }

    if (deleteUndoTimerRef.current !== null) {
      window.clearTimeout(deleteUndoTimerRef.current);
    }
    setDeletedCharacterUndo(result.undoSnapshot);
    deleteUndoTimerRef.current = window.setTimeout(() => {
      setDeletedCharacterUndo(null);
      deleteUndoTimerRef.current = null;
    }, 12000);
  };

  const handleUndoDeleteCharacter = () => {
    if (!deletedCharacterUndo) return;
    const snapshot = deletedCharacterUndo;
    handleDismissDeleteUndo();

    setWorkspace((prev) => restoreDeletedCharacterToWorkspace(prev, snapshot));
    if (
      snapshot.previousSelectedItem.type === 'character' &&
      snapshot.previousSelectedItem.id === snapshot.deletedCharacter.id
    ) {
      setSelectedItem(snapshot.previousSelectedItem);
    }
  };

  const handleCreateCharacterFolder = (
    rawName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeCharacterFolderName(rawName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    const existing = workspace.project.characterFolders ?? [];
    if (existing.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        characterFolders: [...(prev.project.characterFolders ?? []), clean],
      },
    }));
    return { ok: true };
  };

  const handleRenameCharacterFolder = (
    oldName: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeCharacterFolderName(rawNewName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    if (clean === oldName) return { ok: true };
    const existing = workspace.project.characterFolders ?? [];
    if (
      existing.some(
        (f) => f !== oldName && f.toLowerCase() === clean.toLowerCase()
      )
    ) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        characterFolders: (prev.project.characterFolders ?? []).map((f) =>
          f === oldName ? clean : f
        ),
      },
      characters: prev.characters.map((c) =>
        c.folder === oldName ? { ...c, folder: clean } : c
      ),
    }));
    return { ok: true };
  };

  const handleDeleteCharacterFolder = (folderName: string) => {
    setWorkspace((prev) => {
      const targetRootFiles = new Set(
        prev.characters
          .filter((c) => !c.folder)
          .map((c) => getCharacterFilename(c).toLowerCase())
      );

      const updatedChars = prev.characters.map((c) => {
        if (c.folder !== folderName) return c;
        let nextFilename = getCharacterFilename(c);
        if (targetRootFiles.has(nextFilename.toLowerCase())) {
          const base = nextFilename.replace(/\.json$/i, '');
          let n = 2;
          while (targetRootFiles.has(`${base}_${n}.json`.toLowerCase())) n++;
          nextFilename = `${base}_${n}.json`;
        }
        targetRootFiles.add(nextFilename.toLowerCase());
        return { ...c, folder: undefined, filename: nextFilename };
      });

      return {
        ...prev,
        project: {
          ...prev.project,
          characterFolders: (prev.project.characterFolders ?? []).filter(
            (f) => f !== folderName
          ),
        },
        characters: updatedChars,
      };
    });
  };

  const handleMoveCharacterToFolder = (characterId: string, folder?: string) => {
    const cleanFolder = sanitizeCharacterFolderName(folder) || undefined;
    setWorkspace((prev) => {
      const targetChar = prev.characters.find((c) => c.id === characterId);
      if (!targetChar) return prev;
      if ((targetChar.folder ?? undefined) === cleanFolder) return prev;

      const siblingsInDest = new Set(
        prev.characters
          .filter(
            (c) =>
              c.id !== characterId &&
              (c.folder ?? undefined) === cleanFolder
          )
          .map((c) => getCharacterFilename(c).toLowerCase())
      );

      let nextFilename = getCharacterFilename(targetChar);
      if (siblingsInDest.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.json$/i, '');
        let n = 2;
        while (siblingsInDest.has(`${base}_${n}.json`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.json`;
      }

      const prevFolders = prev.project.characterFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;

      return {
        ...prev,
        project: {
          ...prev.project,
          characterFolders: nextFolders,
        },
        characters: prev.characters.map((c) =>
          c.id === characterId
            ? { ...c, folder: cleanFolder, filename: nextFilename }
            : c
        ),
      };
    });
  };

  const handleReorderCharacter = useCallback(
    (sourceCharId: string, targetCharId: string, side: 'before' | 'after') => {
      if (sourceCharId === targetCharId) return;
      setWorkspace((prev) => {
        const fromIndex = prev.characters.findIndex((c) => c.id === sourceCharId);
        const hoverIndex = prev.characters.findIndex((c) => c.id === targetCharId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const sourceChar = prev.characters[fromIndex];
        const targetChar = prev.characters[hoverIndex];
        const sourceFolder = sourceChar.folder ?? undefined;
        const targetFolder = targetChar.folder ?? undefined;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(prev.characters.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex && sourceFolder === targetFolder) return prev;

        let nextFilename = getCharacterFilename(sourceChar);
        if (sourceFolder !== targetFolder) {
          const siblingsInDest = new Set(
            prev.characters
              .filter(
                (c) => c.id !== sourceCharId && (c.folder ?? undefined) === targetFolder
              )
              .map((c) => getCharacterFilename(c).toLowerCase())
          );
          if (siblingsInDest.has(nextFilename.toLowerCase())) {
            const base = nextFilename.replace(/\.json$/i, '');
            let n = 2;
            while (siblingsInDest.has(`${base}_${n}.json`.toLowerCase())) n++;
            nextFilename = `${base}_${n}.json`;
          }
        }

        const movedChar: CharacterData =
          sourceFolder === targetFolder
            ? sourceChar
            : { ...sourceChar, folder: targetFolder, filename: nextFilename };

        const nextCharacters = [...prev.characters];
        nextCharacters.splice(fromIndex, 1);
        nextCharacters.splice(insertAt, 0, movedChar);

        const prevFolders = prev.project.characterFolders ?? [];
        const nextFolders =
          targetFolder && !prevFolders.includes(targetFolder)
            ? [...prevFolders, targetFolder]
            : prevFolders;

        return {
          ...prev,
          characters: nextCharacters,
          project: {
            ...prev.project,
            characterFolders: nextFolders,
            characterOrder: nextCharacters.map((c) => c.id),
          },
        };
      });
    },
    []
  );

  const handleReorderCharacterFolder = useCallback(
    (sourceFolder: string, targetFolder: string, side: 'before' | 'after') => {
      if (sourceFolder === targetFolder) return;
      setWorkspace((prev) => {
        const current = prev.project.characterFolders ?? [];
        const fromIndex = current.indexOf(sourceFolder);
        const hoverIndex = current.indexOf(targetFolder);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(current.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextFolders = [...current];
        const [moved] = nextFolders.splice(fromIndex, 1);
        nextFolders.splice(insertAt, 0, moved);

        return {
          ...prev,
          project: {
            ...prev.project,
            characterFolders: nextFolders,
          },
        };
      });
    },
    []
  );

  // World Settings CRUD, Folder & Drag-and-Drop Handlers
  const handleAddWorldSetting = (folder?: string) => {
    const cleanFolder = sanitizeWorldFolderName(folder) || undefined;
    const existing = workspace.worldSettings ?? [];
    let num = existing.length + 1;
    let id = `world_${num}`;
    const usedIds = new Set(existing.map((w) => w.id));
    while (usedIds.has(id)) {
      num++;
      id = `world_${num}`;
    }

    const defaultName =
      cleanFolder === '舞台設定'
        ? `新しい舞台 ${num}`
        : cleanFolder === 'アイテム設定'
          ? `新しいアイテム ${num}`
          : cleanFolder
            ? `新しい${cleanFolder} ${num}`
            : `新しい世界観設定 ${num}`;

    const newItem: WorldSettingData = {
      id,
      filename: `${id}.json`,
      folder: cleanFolder,
      name: defaultName,
      ruby: '',
      summary: '',
      details: '',
      customFields: [],
      enableAdultNote: false,
      adultNote: '',
      relatedCharacterIds: [],
    };

    setWorkspace((prev) => {
      const prevWorld = prev.worldSettings ?? [];
      const prevFolders = prev.project.worldFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;
      const nextWorld = [...prevWorld, newItem];
      return {
        ...prev,
        project: {
          ...prev.project,
          worldFolders: nextFolders,
          worldOrder: nextWorld.map((w) => w.id),
        },
        worldSettings: nextWorld,
      };
    });

    setSelectedItem({ type: 'world', id });
  };

  const handleUpdateWorldSetting = (updated: WorldSettingData) => {
    setWorkspace((prev) => ({
      ...prev,
      worldSettings: (prev.worldSettings ?? []).map((w) => (w.id === updated.id ? updated : w)),
    }));
  };

  const handleDeleteWorldSetting = (worldId: string) => {
    const remaining = (workspace.worldSettings ?? []).filter((w) => w.id !== worldId);
    setWorkspace((prev) => {
      const nextWorld = (prev.worldSettings ?? []).filter((w) => w.id !== worldId);
      return {
        ...prev,
        worldSettings: nextWorld,
        project: {
          ...prev.project,
          worldOrder: nextWorld.map((w) => w.id),
        },
      };
    });

    if (selectedItem.type === 'world' && selectedItem.id === worldId) {
      if (remaining.length > 0) {
        setSelectedItem({ type: 'world', id: remaining[0].id });
      } else if (workspace.scenes.length > 0) {
        setSelectedItem({ type: 'scene', id: workspace.scenes[0].sceneId });
      } else if (workspace.characters.length > 0) {
        setSelectedItem({ type: 'character', id: workspace.characters[0].id });
      }
    }
  };

  const handleCreateWorldFolder = (rawName: string): { ok: boolean; error?: string } => {
    const clean = sanitizeWorldFolderName(rawName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    const existing = workspace.project.worldFolders ?? [];
    if (existing.includes(clean)) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        worldFolders: [...(prev.project.worldFolders ?? []), clean],
      },
    }));
    return { ok: true };
  };

  const handleRenameWorldFolder = (
    oldName: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeWorldFolderName(rawNewName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    if (clean === oldName) return { ok: true };
    const existing = workspace.project.worldFolders ?? [];
    if (existing.includes(clean)) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        worldFolders: (prev.project.worldFolders ?? []).map((f) => (f === oldName ? clean : f)),
      },
      worldSettings: (prev.worldSettings ?? []).map((w) =>
        w.folder === oldName ? { ...w, folder: clean } : w
      ),
    }));
    return { ok: true };
  };

  const handleDeleteWorldFolder = (folderName: string) => {
    setWorkspace((prev) => {
      const prevWorld = prev.worldSettings ?? [];
      const targetRootFiles = new Set(
        prevWorld
          .filter((w) => !w.folder)
          .map((w) => getWorldFilename(w).toLowerCase())
      );

      const updatedWorld = prevWorld.map((w) => {
        if (w.folder !== folderName) return w;
        let nextFilename = getWorldFilename(w);
        if (targetRootFiles.has(nextFilename.toLowerCase())) {
          const base = nextFilename.replace(/\.json$/i, '');
          let n = 2;
          while (targetRootFiles.has(`${base}_${n}.json`.toLowerCase())) n++;
          nextFilename = `${base}_${n}.json`;
        }
        targetRootFiles.add(nextFilename.toLowerCase());
        return { ...w, folder: undefined, filename: nextFilename };
      });

      return {
        ...prev,
        project: {
          ...prev.project,
          worldFolders: (prev.project.worldFolders ?? []).filter((f) => f !== folderName),
        },
        worldSettings: updatedWorld,
      };
    });
  };

  const handleMoveWorldToFolder = (worldId: string, folder?: string) => {
    const cleanFolder = sanitizeWorldFolderName(folder) || undefined;
    setWorkspace((prev) => {
      const prevWorld = prev.worldSettings ?? [];
      const targetItem = prevWorld.find((w) => w.id === worldId);
      if (!targetItem) return prev;
      if ((targetItem.folder ?? undefined) === cleanFolder) return prev;

      const siblingsInDest = new Set(
        prevWorld
          .filter(
            (w) => w.id !== worldId && (w.folder ?? undefined) === cleanFolder
          )
          .map((w) => getWorldFilename(w).toLowerCase())
      );

      let nextFilename = getWorldFilename(targetItem);
      if (siblingsInDest.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.json$/i, '');
        let n = 2;
        while (siblingsInDest.has(`${base}_${n}.json`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.json`;
      }

      const prevFolders = prev.project.worldFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;

      return {
        ...prev,
        project: {
          ...prev.project,
          worldFolders: nextFolders,
        },
        worldSettings: prevWorld.map((w) =>
          w.id === worldId ? { ...w, folder: cleanFolder, filename: nextFilename } : w
        ),
      };
    });
  };

  const handleReorderWorld = useCallback(
    (sourceWorldId: string, targetWorldId: string, side: 'before' | 'after') => {
      if (sourceWorldId === targetWorldId) return;
      setWorkspace((prev) => {
        const prevWorld = prev.worldSettings ?? [];
        const fromIndex = prevWorld.findIndex((w) => w.id === sourceWorldId);
        const hoverIndex = prevWorld.findIndex((w) => w.id === targetWorldId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const sourceItem = prevWorld[fromIndex];
        const targetItem = prevWorld[hoverIndex];
        const sourceFolder = sourceItem.folder ?? undefined;
        const targetFolder = targetItem.folder ?? undefined;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(prevWorld.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex && sourceFolder === targetFolder) return prev;

        let nextFilename = getWorldFilename(sourceItem);
        if (sourceFolder !== targetFolder) {
          const siblingsInDest = new Set(
            prevWorld
              .filter((w) => w.id !== sourceWorldId && (w.folder ?? undefined) === targetFolder)
              .map((w) => getWorldFilename(w).toLowerCase())
          );
          if (siblingsInDest.has(nextFilename.toLowerCase())) {
            const base = nextFilename.replace(/\.json$/i, '');
            let n = 2;
            while (siblingsInDest.has(`${base}_${n}.json`.toLowerCase())) n++;
            nextFilename = `${base}_${n}.json`;
          }
        }

        const movedItem: WorldSettingData =
          sourceFolder === targetFolder
            ? sourceItem
            : { ...sourceItem, folder: targetFolder, filename: nextFilename };

        const nextWorld = [...prevWorld];
        nextWorld.splice(fromIndex, 1);
        nextWorld.splice(insertAt, 0, movedItem);

        const prevFolders = prev.project.worldFolders ?? [];
        const nextFolders =
          targetFolder && !prevFolders.includes(targetFolder)
            ? [...prevFolders, targetFolder]
            : prevFolders;

        return {
          ...prev,
          worldSettings: nextWorld,
          project: {
            ...prev.project,
            worldFolders: nextFolders,
            worldOrder: nextWorld.map((w) => w.id),
          },
        };
      });
    },
    []
  );

  const handleReorderWorldFolder = useCallback(
    (sourceFolder: string, targetFolder: string, side: 'before' | 'after') => {
      if (sourceFolder === targetFolder) return;
      setWorkspace((prev) => {
        const current = prev.project.worldFolders ?? [];
        const fromIndex = current.indexOf(sourceFolder);
        const hoverIndex = current.indexOf(targetFolder);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(current.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextFolders = [...current];
        const [moved] = nextFolders.splice(fromIndex, 1);
        nextFolders.splice(insertAt, 0, moved);

        return {
          ...prev,
          project: {
            ...prev.project,
            worldFolders: nextFolders,
          },
        };
      });
    },
    []
  );

  const handleAddPlot = (payload: CreatePlotPayload) => {
    const suffix = Date.now().toString(36).slice(-4);
    const num = workspace.plots.length + 1;
    const prefix =
      payload.scope === 'chapter'
        ? `plot_ch${String(num).padStart(2, '0')}`
        : `plot_${payload.scope}`;
    const plotId = `${prefix}_${suffix}`;
    const filename = `${plotId}.json`;
    const chapterId =
      payload.scope === 'chapter'
        ? `chapter_${String(workspace.project.chapters.length + 1).padStart(2, '0')}_${suffix}`
        : undefined;

    const baseChars = payload.targetCharacterId ? [payload.targetCharacterId] : [];
    const basePov = payload.targetCharacterId ?? '';
    const defaultVisibility: VisibilityType = activeMode === 'adult' ? 'adult_only' : 'common';

    const initialCards =
      payload.template === 'kishotenketsu'
        ? [
            {
              cardId: `card_${suffix}_1`,
              order: 1,
              visibility: defaultVisibility,
              status: 'todo' as const,
              title: '起：導入・日常の提示',
              memo: '舞台設定や登場人物の関係性、このエピソードの発端となる出来事を描く。',
              linkedSceneId: '',
              characters: baseChars,
              povCharacterId: basePov,
              mood: '日常',
              goal: '状況と初期の動機を明確にする',
            },
            {
              cardId: `card_${suffix}_2`,
              order: 2,
              visibility: defaultVisibility,
              status: 'todo' as const,
              title: '承：展開・距離の変化',
              memo: '出来事を受けて関係性や状況が動き出す中盤の展開。',
              linkedSceneId: '',
              characters: baseChars,
              povCharacterId: basePov,
              mood: '穏やか・少し甘い',
              goal: '山場に向けた葛藤や親密さを積み上げる',
            },
            {
              cardId: `card_${suffix}_3`,
              order: 3,
              visibility: defaultVisibility,
              status: 'todo' as const,
              title: '転：山場・転換点',
              memo: '感情の衝突、告白、秘密の発覚、あるいは決定的なターニングポイント。',
              linkedSceneId: '',
              characters: baseChars,
              povCharacterId: basePov,
              mood: '緊迫',
              goal: '物語や二人の関係に不可逆な変化を起こす',
            },
            {
              cardId: `card_${suffix}_4`,
              order: 4,
              visibility: defaultVisibility,
              status: 'todo' as const,
              title: '結：決着・余韻と次への引き',
              memo: '山場を経た二人の変化を描き、次の展開・章への余韻を残す。',
              linkedSceneId: '',
              characters: baseChars,
              povCharacterId: basePov,
              mood: '切ない',
              goal: 'このプロットの着地点を示し、次へ繋ぐ',
            },
          ]
        : [
            {
              cardId: `card_${suffix}_1`,
              order: 1,
              visibility: defaultVisibility,
              status: 'todo' as const,
              title: '新規プロットカード 1',
              memo: '',
              linkedSceneId: '',
              characters: baseChars,
              povCharacterId: basePov,
            },
          ];

    const requestedFolder = sanitizeSceneFolderName(payload.linkedSceneFolder);
    const existingFolders = workspace.project.sceneFolders ?? [];
    const matchedExistingFolder = requestedFolder
      ? existingFolders.find((f) => f.toLowerCase() === requestedFolder.toLowerCase())
      : undefined;
    const resolvedLinkedFolder =
      payload.sceneFolderMode === 'none'
        ? undefined
        : matchedExistingFolder ?? (requestedFolder || undefined);

    const newPlot: PlotData = {
      plotId,
      filename,
      chapterId,
      scope: payload.scope,
      linkedSceneFolder: resolvedLinkedFolder,
      title: payload.title,
      cards: initialCards,
    };

    setWorkspace((prev) => {
      const nextPlots = [...prev.plots, newPlot];
      const prevFolders = prev.project.sceneFolders ?? [];
      const nextSceneFolders =
        resolvedLinkedFolder &&
        !prevFolders.some((f) => f.toLowerCase() === resolvedLinkedFolder.toLowerCase())
          ? [...prevFolders, resolvedLinkedFolder]
          : prevFolders;

      return {
        ...prev,
        plots: nextPlots,
        project: {
          ...prev.project,
          plotOrder: nextPlots.map((p) => p.plotId),
          sceneFolders: nextSceneFolders,
          chapters: chapterId
            ? [
                ...prev.project.chapters,
                {
                  chapterId,
                  title: payload.title,
                  plotId,
                  sceneIds: [],
                },
              ]
            : prev.project.chapters,
        },
      };
    });

    setIsNewPlotModalOpen(false);
    setSplitPlotId(plotId);
    setSelectedItem({ type: 'plot', id: plotId });
  };

  const handleDismissImportNotification = useCallback(() => {
    if (importNotificationTimerRef.current !== null) {
      window.clearTimeout(importNotificationTimerRef.current);
      importNotificationTimerRef.current = null;
    }
    setImportNotification(null);
  }, []);

  const handleImportFiles = useCallback(
    async (type: ImportEntityType, files: FileList | File[], targetFolder?: string) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const result = await importFilesIntoWorkspace(
        type,
        fileArray,
        latestWorkspaceRef.current,
        targetFolder
      );

      if (result.importedCount > 0) {
        setWorkspace(result.nextWorkspace);
        if (result.firstSelectedItem) {
          setSelectedItem(result.firstSelectedItem);
          if (result.firstSelectedItem.type === 'plot') {
            setSplitPlotId(result.firstSelectedItem.id);
          }
        }
      }

      if (importNotificationTimerRef.current !== null) {
        window.clearTimeout(importNotificationTimerRef.current);
        importNotificationTimerRef.current = null;
      }
      setImportNotification(result.notification);
      const ttl = result.notification.kind === 'success' ? 6000 : 12000;
      importNotificationTimerRef.current = window.setTimeout(() => {
        setImportNotification((cur) => (cur?.id === result.notification.id ? null : cur));
        importNotificationTimerRef.current = null;
      }, ttl);
    },
    []
  );

  const handleDeletePlot = (plotId: string) => {
    setWorkspace((prev) => {
      if (prev.plots.length <= 1) return prev;
      const remainingPlots = prev.plots.filter((p) => p.plotId !== plotId);
      if (selectedItem.type === 'plot' && selectedItem.id === plotId && remainingPlots[0]) {
        setSelectedItem({ type: 'plot', id: remainingPlots[0].plotId });
      }
      if (splitPlotId === plotId) {
        setSplitPlotId(null);
      }
      return {
        ...prev,
        plots: remainingPlots,
        project: {
          ...prev.project,
          plotOrder: remainingPlots.map((p) => p.plotId),
          chapters: prev.project.chapters.filter(
            (ch) => ch.plotId !== plotId || ch.sceneIds.length > 0
          ),
        },
      };
    });
  };

  const handleReorderPlot = useCallback(
    (sourcePlotId: string, targetPlotId: string, side: 'before' | 'after') => {
      if (sourcePlotId === targetPlotId) return;

      setWorkspace((prev) => {
        const fromIndex = prev.plots.findIndex((p) => p.plotId === sourcePlotId);
        const hoverIndex = prev.plots.findIndex((p) => p.plotId === targetPlotId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(prev.plots.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextPlots = [...prev.plots];
        const [moved] = nextPlots.splice(fromIndex, 1);
        nextPlots.splice(insertAt, 0, moved);

        const nextPlotOrder = nextPlots.map((p) => p.plotId);
        const orderIndex = new Map(nextPlotOrder.map((id, idx) => [id, idx]));

        const nextChapters = [...prev.project.chapters].sort((a, b) => {
          const idxA = orderIndex.get(a.plotId);
          const idxB = orderIndex.get(b.plotId);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
          return 0;
        });

        return {
          ...prev,
          plots: nextPlots,
          project: {
            ...prev.project,
            plotOrder: nextPlotOrder,
            chapters: nextChapters,
          },
        };
      });
    },
    []
  );

  // Ideas CRUD, Folder, Drag-and-Drop & Promote-to-Main Handlers
  const handleAddIdea = (folder?: string, kind: IdeaKind = 'note') => {
    const cleanFolder = sanitizeIdeaFolderName(folder) || undefined;
    const existing = workspace.ideas ?? [];
    let num = existing.length + 1;
    let id = `idea_${String(num).padStart(2, '0')}`;
    const usedIds = new Set(existing.map((i) => i.id));
    while (usedIds.has(id)) {
      num += 1;
      id = `idea_${String(num).padStart(2, '0')}`;
    }

    const siblings = new Set(
      existing
        .filter((i) => (i.folder ?? undefined) === cleanFolder)
        .map((i) => getIdeaFilename(i).toLowerCase())
    );
    let filename = `${id}.md`;
    let fnSuffix = 2;
    while (siblings.has(filename.toLowerCase())) {
      filename = `${id}_${fnSuffix}.md`;
      fnSuffix += 1;
    }

    const newIdea: IdeaNoteData = {
      id,
      filename,
      folder: cleanFolder,
      title: kind === 'illustration' ? `新しいイラスト案 ${num}` : `新しいアイディア ${num}`,
      kind,
      status: 'spark',
      tags: [],
      body: '',
      illustration:
        kind === 'illustration'
          ? {
              purpose: 'illustration',
              aspectRatio: '16:9',
            }
          : undefined,
      updatedAt: new Date().toISOString(),
    };

    setWorkspace((prev) => {
      const prevIdeas = prev.ideas ?? [];
      const prevFolders = prev.project.ideaFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;
      const nextIdeas = [...prevIdeas, newIdea];
      return {
        ...prev,
        project: {
          ...prev.project,
          ideaFolders: nextFolders,
          ideaOrder: nextIdeas.map((item) => item.id),
        },
        ideas: nextIdeas,
      };
    });

    setSelectedItem({ type: 'idea', id });
  };

  const handleUpdateIdea = (updated: IdeaNoteData) => {
    setWorkspace((prev) => ({
      ...prev,
      ideas: (prev.ideas ?? []).map((item) => (item.id === updated.id ? updated : item)),
    }));
  };

  const handleSendIdeaImageToEntity = (
    image: ReferenceImage,
    target: SendIdeaImageTarget
  ): { ok: boolean; message: string } => {
    // Strip multi-layer editing payload when transferring flattened image to Scene/Character/World
    const { sketchLayers: _dropLayers, sketchActiveLayerId: _dropActiveId, ...flatImage } = image;
    const cloned: ReferenceImage = {
      ...flatImage,
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    if (target.type === 'scene') {
      const scene = workspace.scenes.find((s) => s.sceneId === target.id);
      if (!scene) return { ok: false, message: '対象のシーンが見つかりません' };
      const current = scene.images ?? [];
      if (current.length >= MAX_SCENE_IMAGES) {
        return {
          ok: false,
          message: `「${scene.title}」はすでに画像上限（${MAX_SCENE_IMAGES}枚）です`,
        };
      }
      setWorkspace((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.sceneId === target.id ? { ...s, images: [...(s.images ?? []), cloned] } : s
        ),
      }));
      return { ok: true, message: `シーン「${scene.title}」に登録しました` };
    }

    if (target.type === 'character') {
      const char = workspace.characters.find((c) => c.id === target.id);
      if (!char) return { ok: false, message: '対象のキャラクターが見つかりません' };
      const current = char.images ?? [];
      if (current.length >= MAX_REFERENCE_IMAGES) {
        return {
          ok: false,
          message: `「${char.common.name}」はすでに画像上限（${MAX_REFERENCE_IMAGES}枚）です`,
        };
      }
      setWorkspace((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.id === target.id ? { ...c, images: [...(c.images ?? []), cloned] } : c
        ),
      }));
      return { ok: true, message: `キャラ「${char.common.name}」に登録しました` };
    }

    const world = (workspace.worldSettings ?? []).find((w) => w.id === target.id);
    if (!world) return { ok: false, message: '対象の世界観設定が見つかりません' };
    const current = world.images ?? [];
    if (current.length >= MAX_REFERENCE_IMAGES) {
      return {
        ok: false,
        message: `「${world.name}」はすでに画像上限（${MAX_REFERENCE_IMAGES}枚）です`,
      };
    }
    setWorkspace((prev) => ({
      ...prev,
      worldSettings: (prev.worldSettings ?? []).map((w) =>
        w.id === target.id ? { ...w, images: [...(w.images ?? []), cloned] } : w
      ),
    }));
    return { ok: true, message: `世界観「${world.name}」に登録しました` };
  };

  const handleDeleteIdea = (ideaId: string) => {
    const remaining = (workspace.ideas ?? []).filter((item) => item.id !== ideaId);
    setWorkspace((prev) => {
      const nextIdeas = (prev.ideas ?? []).filter((item) => item.id !== ideaId);
      return {
        ...prev,
        ideas: nextIdeas,
        project: {
          ...prev.project,
          ideaOrder: nextIdeas.map((item) => item.id),
        },
      };
    });

    if (selectedItem.type === 'idea' && selectedItem.id === ideaId) {
      if (remaining.length > 0) {
        setSelectedItem({ type: 'idea', id: remaining[0].id });
      } else if (workspace.scenes.length > 0) {
        setSelectedItem({ type: 'scene', id: workspace.scenes[0].sceneId });
      } else if (workspace.characters.length > 0) {
        setSelectedItem({ type: 'character', id: workspace.characters[0].id });
      } else if (workspace.plots.length > 0) {
        setSelectedItem({ type: 'plot', id: workspace.plots[0].plotId });
      }
    }
  };

  const handleCreateIdeaFolder = (rawName: string): { ok: boolean; error?: string } => {
    const clean = sanitizeIdeaFolderName(rawName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    const existing = workspace.project.ideaFolders ?? [];
    if (existing.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        ideaFolders: [...(prev.project.ideaFolders ?? []), clean],
      },
    }));
    return { ok: true };
  };

  const handleRenameIdeaFolder = (
    oldName: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeIdeaFolderName(rawNewName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    if (clean === oldName) return { ok: true };
    const existing = workspace.project.ideaFolders ?? [];
    if (existing.some((f) => f !== oldName && f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        ideaFolders: (prev.project.ideaFolders ?? []).map((f) => (f === oldName ? clean : f)),
      },
      ideas: (prev.ideas ?? []).map((item) =>
        item.folder === oldName ? { ...item, folder: clean } : item
      ),
    }));
    return { ok: true };
  };

  const handleDeleteIdeaFolder = (folderName: string) => {
    setWorkspace((prev) => {
      const prevIdeas = prev.ideas ?? [];
      const rootFiles = new Set(
        prevIdeas.filter((i) => !i.folder).map((i) => getIdeaFilename(i).toLowerCase())
      );

      const updatedIdeas = prevIdeas.map((item) => {
        if (item.folder !== folderName) return item;
        let nextFilename = getIdeaFilename(item);
        if (rootFiles.has(nextFilename.toLowerCase())) {
          const base = nextFilename.replace(/\.md$/i, '');
          let n = 2;
          while (rootFiles.has(`${base}_${n}.md`.toLowerCase())) n++;
          nextFilename = `${base}_${n}.md`;
        }
        rootFiles.add(nextFilename.toLowerCase());
        return { ...item, folder: undefined, filename: nextFilename };
      });

      return {
        ...prev,
        project: {
          ...prev.project,
          ideaFolders: (prev.project.ideaFolders ?? []).filter((f) => f !== folderName),
        },
        ideas: updatedIdeas,
      };
    });
  };

  const handleMoveIdeaToFolder = (ideaId: string, folder?: string) => {
    const cleanFolder = sanitizeIdeaFolderName(folder) || undefined;
    setWorkspace((prev) => {
      const prevIdeas = prev.ideas ?? [];
      const target = prevIdeas.find((i) => i.id === ideaId);
      if (!target) return prev;
      if ((target.folder ?? undefined) === cleanFolder) return prev;

      const siblings = new Set(
        prevIdeas
          .filter((i) => i.id !== ideaId && (i.folder ?? undefined) === cleanFolder)
          .map((i) => getIdeaFilename(i).toLowerCase())
      );
      let nextFilename = getIdeaFilename(target);
      if (siblings.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.md$/i, '');
        let n = 2;
        while (siblings.has(`${base}_${n}.md`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.md`;
      }

      const prevFolders = prev.project.ideaFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;

      return {
        ...prev,
        project: {
          ...prev.project,
          ideaFolders: nextFolders,
        },
        ideas: prevIdeas.map((i) =>
          i.id === ideaId ? { ...i, folder: cleanFolder, filename: nextFilename } : i
        ),
      };
    });
  };

  const handleReorderIdea = useCallback(
    (sourceIdeaId: string, targetIdeaId: string, side: 'before' | 'after') => {
      if (sourceIdeaId === targetIdeaId) return;
      setWorkspace((prev) => {
        const list = prev.ideas ?? [];
        const fromIndex = list.findIndex((i) => i.id === sourceIdeaId);
        const hoverIndex = list.findIndex((i) => i.id === targetIdeaId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const sourceItem = list[fromIndex];
        const targetItem = list[hoverIndex];
        const sourceFolder = sourceItem.folder ?? undefined;
        const targetFolder = targetItem.folder ?? undefined;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(list.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex && sourceFolder === targetFolder) return prev;

        let nextFilename = getIdeaFilename(sourceItem);
        if (sourceFolder !== targetFolder) {
          const siblings = new Set(
            list
              .filter((i) => i.id !== sourceIdeaId && (i.folder ?? undefined) === targetFolder)
              .map((i) => getIdeaFilename(i).toLowerCase())
          );
          if (siblings.has(nextFilename.toLowerCase())) {
            const base = nextFilename.replace(/\.md$/i, '');
            let n = 2;
            while (siblings.has(`${base}_${n}.md`.toLowerCase())) n++;
            nextFilename = `${base}_${n}.md`;
          }
        }

        const nextList = [...list];
        const [moved] = nextList.splice(fromIndex, 1);
        nextList.splice(insertAt, 0, {
          ...moved,
          folder: targetFolder,
          filename: nextFilename,
        });

        return {
          ...prev,
          ideas: nextList,
          project: {
            ...prev.project,
            ideaOrder: nextList.map((i) => i.id),
          },
        };
      });
    },
    []
  );

  const handleReorderIdeaFolder = useCallback(
    (sourceFolder: string, targetFolder: string, side: 'before' | 'after') => {
      if (sourceFolder === targetFolder) return;
      setWorkspace((prev) => {
        const folders = prev.project.ideaFolders ?? [];
        const fromIndex = folders.indexOf(sourceFolder);
        const hoverIndex = folders.indexOf(targetFolder);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(folders.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextFolders = [...folders];
        const [moved] = nextFolders.splice(fromIndex, 1);
        nextFolders.splice(insertAt, 0, moved);

        return {
          ...prev,
          project: {
            ...prev.project,
            ideaFolders: nextFolders,
          },
        };
      });
    },
    []
  );

  // Illustrations CRUD, Folder & Drag-and-Drop Handlers (配置案A / 管理案③ / 保存案A)
  const handleAddIllustration = (folder?: string) => {
    const cleanFolder = sanitizeIllustrationFolderName(folder) || undefined;
    const existing = workspace.illustrations ?? [];
    let num = existing.length + 1;
    let id = `illust_${String(num).padStart(2, '0')}`;
    const usedIds = new Set(existing.map((i) => i.id));
    while (usedIds.has(id)) {
      num += 1;
      id = `illust_${String(num).padStart(2, '0')}`;
    }

    const siblings = new Set(
      existing
        .filter((i) => (i.folder ?? undefined) === cleanFolder)
        .map((i) => getIllustrationFilename(i).toLowerCase())
    );
    let filename = `${id}.json`;
    let suffix = 2;
    while (siblings.has(filename.toLowerCase())) {
      filename = `${id}_${suffix++}.json`;
    }

    const nowIso = new Date().toISOString();
    const newItem: IllustrationAssetData = {
      id,
      filename,
      folder: cleanFolder,
      title: `新しいイラスト ${num}`,
      status: 'todo',
      visibility: activeMode === 'adult' ? 'adult_only' : 'common',
      purpose: 'illustration',
      aspectRatio: '16:9',
      sizeMemo: '',
      assignee: '',
      dueDate: '',
      sourceFileMemo: '',
      tags: [],
      characterIds: [],
      worldIds: [],
      sceneIds: [],
      composition: '',
      lighting: '',
      mood: '',
      colorPalette: [],
      summary: '',
      progressMemo:
        '- [ ] 構図・アタリ確認\n- [ ] ラフ提出・調整\n- [ ] 線画・着彩\n- [ ] 仕上げ・書き出し',
      images: [],
      updatedAt: nowIso,
    };

    setWorkspace((prev) => {
      const nextList = [...(prev.illustrations ?? []), newItem];
      const prevFolders = prev.project.illustrationFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;
      return {
        ...prev,
        illustrations: nextList,
        project: {
          ...prev.project,
          illustrationFolders: nextFolders,
          illustrationOrder: nextList.map((i) => i.id),
        },
      };
    });
    setSelectedItem({ type: 'illustration', id });
  };

  const handleUpdateIllustration = (updated: IllustrationAssetData) => {
    setWorkspace((prev) => ({
      ...prev,
      illustrations: (prev.illustrations ?? []).map((item) =>
        item.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : item
      ),
    }));
  };

  const handleQuickIllustrationStatusChange = (id: string, status: IllustrationAssetStatus) => {
    setWorkspace((prev) => ({
      ...prev,
      illustrations: (prev.illustrations ?? []).map((item) =>
        item.id === id ? { ...item, status, updatedAt: new Date().toISOString() } : item
      ),
    }));
  };

  const handleDeleteIllustration = (illustrationId: string) => {
    setWorkspace((prev) => {
      const remaining = (prev.illustrations ?? []).filter((item) => item.id !== illustrationId);
      if (selectedItem.type === 'illustration' && selectedItem.id === illustrationId) {
        if (remaining.length > 0) {
          setSelectedItem({ type: 'illustration-board' });
        } else if (prev.scenes[0]) {
          setSelectedItem({ type: 'scene', id: prev.scenes[0].sceneId });
        } else {
          setSelectedItem({ type: 'illustration-board' });
        }
      }
      return {
        ...prev,
        illustrations: remaining,
        project: {
          ...prev.project,
          illustrationOrder: remaining.map((item) => item.id),
        },
      };
    });
  };

  const handleCreateIllustrationFolder = (
    rawName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeIllustrationFolderName(rawName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    const existing = workspace.project.illustrationFolders ?? [];
    if (existing.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        illustrationFolders: [...(prev.project.illustrationFolders ?? []), clean],
      },
    }));
    return { ok: true };
  };

  const handleRenameIllustrationFolder = (
    oldName: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const clean = sanitizeIllustrationFolderName(rawNewName);
    if (!clean) {
      return { ok: false, error: '有効なフォルダ名を入力してください。' };
    }
    if (clean === oldName) return { ok: true };
    const existing = workspace.project.illustrationFolders ?? [];
    if (existing.some((f) => f !== oldName && f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: '同名のフォルダが既に存在します。' };
    }
    setWorkspace((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        illustrationFolders: (prev.project.illustrationFolders ?? []).map((f) =>
          f === oldName ? clean : f
        ),
      },
      illustrations: (prev.illustrations ?? []).map((item) =>
        item.folder === oldName ? { ...item, folder: clean } : item
      ),
    }));
    return { ok: true };
  };

  const handleDeleteIllustrationFolder = (folderName: string) => {
    setWorkspace((prev) => {
      const prevItems = prev.illustrations ?? [];
      const rootFiles = new Set(
        prevItems.filter((i) => !i.folder).map((i) => getIllustrationFilename(i).toLowerCase())
      );

      const updatedItems = prevItems.map((item) => {
        if (item.folder !== folderName) return item;
        let nextFilename = getIllustrationFilename(item);
        if (rootFiles.has(nextFilename.toLowerCase())) {
          const base = nextFilename.replace(/\.json$/i, '');
          let n = 2;
          while (rootFiles.has(`${base}_${n}.json`.toLowerCase())) n++;
          nextFilename = `${base}_${n}.json`;
        }
        rootFiles.add(nextFilename.toLowerCase());
        return { ...item, folder: undefined, filename: nextFilename };
      });

      return {
        ...prev,
        project: {
          ...prev.project,
          illustrationFolders: (prev.project.illustrationFolders ?? []).filter(
            (f) => f !== folderName
          ),
        },
        illustrations: updatedItems,
      };
    });
  };

  const handleMoveIllustrationToFolder = (illustrationId: string, folder?: string) => {
    const cleanFolder = sanitizeIllustrationFolderName(folder) || undefined;
    setWorkspace((prev) => {
      const prevItems = prev.illustrations ?? [];
      const target = prevItems.find((i) => i.id === illustrationId);
      if (!target) return prev;
      if ((target.folder ?? undefined) === cleanFolder) return prev;

      const siblings = new Set(
        prevItems
          .filter((i) => i.id !== illustrationId && (i.folder ?? undefined) === cleanFolder)
          .map((i) => getIllustrationFilename(i).toLowerCase())
      );
      let nextFilename = getIllustrationFilename(target);
      if (siblings.has(nextFilename.toLowerCase())) {
        const base = nextFilename.replace(/\.json$/i, '');
        let n = 2;
        while (siblings.has(`${base}_${n}.json`.toLowerCase())) n++;
        nextFilename = `${base}_${n}.json`;
      }

      const prevFolders = prev.project.illustrationFolders ?? [];
      const nextFolders =
        cleanFolder && !prevFolders.includes(cleanFolder)
          ? [...prevFolders, cleanFolder]
          : prevFolders;

      return {
        ...prev,
        project: {
          ...prev.project,
          illustrationFolders: nextFolders,
        },
        illustrations: prevItems.map((i) =>
          i.id === illustrationId ? { ...i, folder: cleanFolder, filename: nextFilename } : i
        ),
      };
    });
  };

  const handleReorderIllustration = useCallback(
    (sourceId: string, targetId: string, side: 'before' | 'after') => {
      if (sourceId === targetId) return;
      setWorkspace((prev) => {
        const list = prev.illustrations ?? [];
        const fromIndex = list.findIndex((i) => i.id === sourceId);
        const hoverIndex = list.findIndex((i) => i.id === targetId);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const sourceItem = list[fromIndex];
        const targetItem = list[hoverIndex];
        const sourceFolder = sourceItem.folder ?? undefined;
        const targetFolder = targetItem.folder ?? undefined;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(list.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex && sourceFolder === targetFolder) return prev;

        let nextFilename = getIllustrationFilename(sourceItem);
        if (sourceFolder !== targetFolder) {
          const siblings = new Set(
            list
              .filter((i) => i.id !== sourceId && (i.folder ?? undefined) === targetFolder)
              .map((i) => getIllustrationFilename(i).toLowerCase())
          );
          if (siblings.has(nextFilename.toLowerCase())) {
            const base = nextFilename.replace(/\.json$/i, '');
            let n = 2;
            while (siblings.has(`${base}_${n}.json`.toLowerCase())) n++;
            nextFilename = `${base}_${n}.json`;
          }
        }

        const nextList = [...list];
        const [moved] = nextList.splice(fromIndex, 1);
        nextList.splice(insertAt, 0, {
          ...moved,
          folder: targetFolder,
          filename: nextFilename,
        });

        return {
          ...prev,
          illustrations: nextList,
          project: {
            ...prev.project,
            illustrationOrder: nextList.map((i) => i.id),
          },
        };
      });
    },
    []
  );

  const handleReorderIllustrationFolder = useCallback(
    (sourceFolder: string, targetFolder: string, side: 'before' | 'after') => {
      if (sourceFolder === targetFolder) return;
      setWorkspace((prev) => {
        const folders = prev.project.illustrationFolders ?? [];
        const fromIndex = folders.indexOf(sourceFolder);
        const hoverIndex = folders.indexOf(targetFolder);
        if (fromIndex === -1 || hoverIndex === -1) return prev;

        const rawTarget = side === 'before' ? hoverIndex : hoverIndex + 1;
        const insertAt = Math.max(
          0,
          Math.min(folders.length - 1, fromIndex < rawTarget ? rawTarget - 1 : rawTarget)
        );
        if (insertAt === fromIndex) return prev;

        const nextFolders = [...folders];
        const [moved] = nextFolders.splice(fromIndex, 1);
        nextFolders.splice(insertAt, 0, moved);

        return {
          ...prev,
          project: {
            ...prev.project,
            illustrationFolders: nextFolders,
          },
        };
      });
    },
    []
  );

  // 保存案A: Register / update Manga Name pages as IllustrationAssetData in illustrations/
  const handleRegisterMangaNamesToIllustrations = useCallback(
    (
      scene: SceneData,
      payloads: MangaNameRegisterPagePayload[]
    ): { createdCount: number; updatedCount: number; firstIllustrationId?: string } => {
      if (payloads.length === 0) return { createdCount: 0, updatedCount: 0 };

      const currentWs = latestWorkspaceRef.current;
      const existingList = [...(currentWs.illustrations ?? [])];
      const usedIds = new Set(existingList.map((i) => i.id));
      const targetFolder =
        sanitizeIllustrationFolderName(`ネーム_${scene.title || scene.sceneId}`) || undefined;
      const folderFiles = new Set(
        existingList
          .filter((i) => (i.folder ?? undefined) === targetFolder)
          .map((i) => getIllustrationFilename(i).toLowerCase())
      );

      let nextNum = existingList.length + 1;
      let createdCount = 0;
      let updatedCount = 0;
      let firstIllustrationId: string | undefined;
      const nowIso = new Date().toISOString();
      const linkedByPageIndex = new Map<number, string>();

      for (const item of payloads) {
        const pLabel = `P${String(item.pageNumber).padStart(2, '0')}`;
        const existingIdx = item.existingIllustrationId
          ? existingList.findIndex((it) => it.id === item.existingIllustrationId)
          : -1;

        const imgId = `img_name_${Date.now().toString(36)}_${item.pageIndex}_${Math.random()
          .toString(36)
          .slice(2, 5)}`;
        const nameImage: ReferenceImage = {
          id: imgId,
          label: `${pLabel} ネーム`,
          visibility: scene.visibility === 'adult_only' ? 'adult_only' : 'common',
          dataUrl: item.dataUrl,
          width: MANGA_NAME_CANVAS_WIDTH,
          height: MANGA_NAME_CANVAS_HEIGHT,
          createdAt: nowIso,
        };

        if (existingIdx >= 0) {
          const prevItem = existingList[existingIdx];
          const prevImages = (prevItem.images ?? []).filter(
            (im) => im.label !== `${pLabel} ネーム`
          );
          const nextImages = [nameImage, ...prevImages].slice(0, MAX_ILLUSTRATION_IMAGES);
          const prevSceneIds = prevItem.sceneIds ?? [];
          const nextSceneIds = prevSceneIds.includes(scene.sceneId)
            ? prevSceneIds
            : [...prevSceneIds, scene.sceneId];
          existingList[existingIdx] = {
            ...prevItem,
            summary: item.summary,
            sceneIds: nextSceneIds,
            images: nextImages,
            mainImageId: nameImage.id,
            updatedAt: nowIso,
          };
          updatedCount += 1;
          linkedByPageIndex.set(item.pageIndex, prevItem.id);
          if (!firstIllustrationId) firstIllustrationId = prevItem.id;
        } else {
          let id = `illust_${String(nextNum).padStart(2, '0')}`;
          while (usedIds.has(id)) {
            nextNum += 1;
            id = `illust_${String(nextNum).padStart(2, '0')}`;
          }
          usedIds.add(id);
          nextNum += 1;

          let filename = `${id}.json`;
          let suffix = 2;
          while (folderFiles.has(filename.toLowerCase())) {
            filename = `${id}_${suffix++}.json`;
          }
          folderFiles.add(filename.toLowerCase());

          const created: IllustrationAssetData = {
            id,
            filename,
            folder: targetFolder,
            title: `${scene.title || 'マンガ'} ${pLabel}`,
            status: 'rough',
            visibility: scene.visibility === 'adult_only' ? 'adult_only' : 'common',
            purpose: 'manga_name',
            aspectRatio: 'b5_portrait',
            sizeMemo: 'B5原稿（ネーム登録）',
            assignee: '',
            dueDate: '',
            sourceFileMemo: '',
            tags: ['ネーム', pLabel],
            characterIds: [...scene.characters],
            worldIds: [],
            sceneIds: [scene.sceneId],
            composition: '',
            lighting: '',
            mood: '',
            colorPalette: [],
            summary: item.summary,
            progressMemo:
              '- [ ] ネーム確認・調整\n- [ ] 下描き・ペン入れ\n- [ ] トーン・背景仕上げ\n- [ ] 写植・最終確認',
            images: [nameImage],
            mainImageId: nameImage.id,
            updatedAt: nowIso,
          };
          existingList.push(created);
          createdCount += 1;
          linkedByPageIndex.set(item.pageIndex, id);
          if (!firstIllustrationId) firstIllustrationId = id;
        }
      }

      setWorkspace((prev) => {
        const prevFolders = prev.project.illustrationFolders ?? [];
        const nextFolders =
          targetFolder && !prevFolders.includes(targetFolder)
            ? [...prevFolders, targetFolder]
            : prevFolders;

        const nextScenes = prev.scenes.map((s) => {
          if (s.sceneId !== scene.sceneId) return s;
          let nextNamePages = s.mangaNamePages;
          linkedByPageIndex.forEach((illustId, pIdx) => {
            const existingAsset = (nextNamePages ?? []).find((p) => p.pageIndex === pIdx);
            nextNamePages = upsertMangaNameForPage(nextNamePages, {
              pageIndex: pIdx,
              dataUrl: existingAsset?.dataUrl ?? '',
              width: existingAsset?.width ?? MANGA_NAME_CANVAS_WIDTH,
              height: existingAsset?.height ?? MANGA_NAME_CANVAS_HEIGHT,
              guideTemplate: existingAsset?.guideTemplate,
              bubbles: existingAsset?.bubbles,
              linkedIllustrationId: illustId,
            });
          });
          return { ...s, mangaNamePages: nextNamePages };
        });

        return {
          ...prev,
          scenes: nextScenes,
          illustrations: existingList,
          project: {
            ...prev.project,
            illustrationFolders: nextFolders,
            illustrationOrder: existingList.map((i) => i.id),
          },
        };
      });

      return { createdCount, updatedCount, firstIllustrationId };
    },
    []
  );

  // Option 1: Promote Idea (selection or full note) to Illustration / Plot Card / Scene / World / Character / Manga Page
  const handlePromoteIdea = (
    target: IdeaPromoteTarget,
    payload: IdeaPromotePayload
  ) => {
    const cleanTitle = payload.title.trim() || 'アイディアから作成';
    const cleanContent = payload.content.trim();

    if (target === 'manga-page' && payload.mangaSceneId) {
      const targetScene = workspace.scenes.find((s) => s.sceneId === payload.mangaSceneId);
      if (!targetScene) return;

      const parsedPages = parseMangaMarkdown(targetScene.body);
      const isNewPage = (payload.mangaPageIndex ?? 0) < 0;
      const targetPageIndex = isNewPage
        ? parsedPages.length
        : Math.max(0, Math.min(payload.mangaPageIndex ?? 0, Math.max(0, parsedPages.length - 1)));

      const nextPages = isNewPage
        ? [...parsedPages, createEmptyMangaPage(3)]
        : parsedPages.map((p) => ({
            ...p,
            panels: p.panels.map((pn) => ({ ...pn })),
          }));

      const pageToUpdate = nextPages[targetPageIndex];
      if (pageToUpdate && cleanContent) {
        if (!pageToUpdate.note.trim()) {
          pageToUpdate.note = cleanTitle;
        }
        if (pageToUpdate.panels[0]) {
          const prevVisual = pageToUpdate.panels[0].visual.trim();
          pageToUpdate.panels[0] = {
            ...pageToUpdate.panels[0],
            visual: prevVisual ? `${prevVisual}\n${cleanContent}` : cleanContent,
          };
        }
      }

      const visibleIdeaImages = activeIdea
        ? filterReferenceImagesForMode(activeIdea.images, activeMode)
        : [];
      const firstIdeaImage = visibleIdeaImages[0];
      let nextNamePages = targetScene.mangaNamePages;
      if (firstIdeaImage) {
        const existingName = (nextNamePages ?? []).find((p) => p.pageIndex === targetPageIndex);
        nextNamePages = upsertMangaNameForPage(nextNamePages, {
          pageIndex: targetPageIndex,
          dataUrl: firstIdeaImage.dataUrl,
          width: firstIdeaImage.width ?? MANGA_NAME_CANVAS_WIDTH,
          height: firstIdeaImage.height ?? MANGA_NAME_CANVAS_HEIGHT,
          guideTemplate: existingName?.guideTemplate ?? 'grid_5',
          bubbles: existingName?.bubbles,
          linkedIllustrationId: existingName?.linkedIllustrationId,
        });
      }

      const updatedScene: SceneData = {
        ...targetScene,
        body: serializeMangaMarkdown(nextPages),
        mangaNamePages: nextNamePages,
      };

      setWorkspace((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) => (s.sceneId === targetScene.sceneId ? updatedScene : s)),
      }));
      setSelectedItem({ type: 'scene', id: targetScene.sceneId });
      setPendingNamePageJump({
        sceneId: targetScene.sceneId,
        pageIndex: targetPageIndex,
        nonce: Date.now(),
      });
      const targetPageNum = (targetScene.mangaStartPage ?? 1) + targetPageIndex;
      setNoticeBanner(
        `「${targetScene.title}」P${targetPageNum} のネームへアイディアを反映しました${
          firstIdeaImage ? '（ラフ画像も反映）' : ''
        }。`
      );
      return;
    }

    if (target === 'illustration') {
      const existing = workspace.illustrations ?? [];
      let num = existing.length + 1;
      let id = `illust_${String(num).padStart(2, '0')}`;
      const usedIds = new Set(existing.map((i) => i.id));
      while (usedIds.has(id)) {
        num += 1;
        id = `illust_${String(num).padStart(2, '0')}`;
      }
      const rootFiles = new Set(
        existing.filter((i) => !i.folder).map((i) => getIllustrationFilename(i).toLowerCase())
      );
      let filename = `${id}.json`;
      let suffix = 2;
      while (rootFiles.has(filename.toLowerCase())) {
        filename = `${id}_${suffix++}.json`;
      }

      const spec = activeIdea?.illustration;
      const clonedImages: ReferenceImage[] = (activeIdea?.images ?? [])
        .slice(0, MAX_ILLUSTRATION_IMAGES)
        .map((img, idx) => ({
          ...img,
          id: `img_${Date.now().toString(36)}_${idx}`,
        }));

      const nowIso = new Date().toISOString();
      const newIllustration: IllustrationAssetData = {
        id,
        filename,
        title: cleanTitle,
        status: clonedImages.length > 0 ? 'rough' : 'todo',
        visibility: activeMode === 'adult' ? 'adult_only' : 'common',
        purpose: spec?.purpose ?? 'illustration',
        aspectRatio: spec?.aspectRatio ?? '16:9',
        sizeMemo: spec?.sizeMemo ?? '',
        assignee: '',
        dueDate: '',
        sourceFileMemo: '',
        tags: [...(activeIdea?.tags ?? [])],
        characterIds: [...(spec?.characterIds ?? [])],
        worldIds: [...(spec?.worldIds ?? [])],
        sceneIds: [],
        composition: spec?.composition ?? '',
        lighting: spec?.lighting ?? '',
        mood: spec?.mood ?? '',
        colorPalette: (spec?.colorPalette ?? []).map((c) => ({ ...c })),
        summary: cleanContent,
        progressMemo:
          '- [ ] 構図・アタリ確認\n- [ ] ラフ提出・調整\n- [ ] 線画・着彩\n- [ ] 仕上げ・書き出し',
        images: clonedImages,
        mainImageId: clonedImages[0]?.id,
        sourceIdeaId: activeIdea?.id,
        updatedAt: nowIso,
      };

      setWorkspace((prev) => {
        const nextList = [...(prev.illustrations ?? []), newIllustration];
        return {
          ...prev,
          illustrations: nextList,
          project: {
            ...prev.project,
            illustrationOrder: nextList.map((i) => i.id),
          },
        };
      });
      setSelectedItem({ type: 'illustration', id });
      setNoticeBanner(`「${cleanTitle}」をイラスト管理へ登録しました。`);
      return;
    }

    if (target === 'plot-card') {
      const targetPlot = workspace.plots[0];
      if (targetPlot) {
        const usedCardIds = new Set(targetPlot.cards.map((c) => c.cardId));
        let cardId = `card_${Date.now().toString(36)}`;
        let n = 2;
        while (usedCardIds.has(cardId)) {
          cardId = `card_${Date.now().toString(36)}_${n++}`;
        }
        const newCard: PlotCard = {
          cardId,
          order: targetPlot.cards.length + 1,
          visibility: 'common',
          title: cleanTitle,
          memo: cleanContent,
          linkedSceneId: '',
          status: 'todo',
          characters: [],
        };
        setWorkspace((prev) => ({
          ...prev,
          plots: prev.plots.map((p) =>
            p.plotId === targetPlot.plotId ? { ...p, cards: [...p.cards, newCard] } : p
          ),
        }));
        setSelectedItem({ type: 'plot', id: targetPlot.plotId });
        return;
      }

      // If no plot exists yet, create one with the promoted card
      const plotId = 'plot_01';
      const newPlot: PlotData = {
        plotId,
        filename: `${plotId}.json`,
        scope: 'chapter',
        title: 'プロット 1',
        cards: [
          {
            cardId: 'card_01',
            order: 1,
            visibility: 'common',
            title: cleanTitle,
            memo: cleanContent,
            linkedSceneId: '',
            status: 'todo',
            characters: [],
          },
        ],
      };
      setWorkspace((prev) => ({
        ...prev,
        plots: [...prev.plots, newPlot],
        project: {
          ...prev.project,
          plotOrder: [...prev.plots.map((p) => p.plotId), plotId],
        },
      }));
      setSelectedItem({ type: 'plot', id: plotId });
      return;
    }

    if (target === 'scene') {
      let num = workspace.scenes.length + 1;
      let sceneId = `scene_${String(num).padStart(2, '0')}`;
      const usedIds = new Set(workspace.scenes.map((s) => s.sceneId));
      while (usedIds.has(sceneId)) {
        num += 1;
        sceneId = `scene_${String(num).padStart(2, '0')}`;
      }
      const isMangaDefault = workspace.project.defaultSceneFormat === 'manga';
      const newScene: SceneData = {
        sceneId,
        filename: `${sceneId}.md`,
        title: cleanTitle,
        visibility: 'common',
        format: isMangaDefault ? 'manga' : 'prose',
        characters: [],
        body: isMangaDefault
          ? cleanContent || serializeMangaMarkdown([createEmptyMangaPage(1)])
          : cleanContent,
      };
      setWorkspace((prev) => {
        const nextScenes = [...prev.scenes, newScene];
        return {
          ...prev,
          scenes: nextScenes,
          project: {
            ...prev.project,
            sceneOrder: nextScenes.map((s) => s.sceneId),
            chapters: prev.project.chapters.map((ch, idx) =>
              idx === 0 ? { ...ch, sceneIds: [...ch.sceneIds, sceneId] } : ch
            ),
          },
        };
      });
      setSelectedItem({ type: 'scene', id: sceneId });
      return;
    }

    if (target === 'world') {
      const existing = workspace.worldSettings ?? [];
      let num = existing.length + 1;
      let id = `world_${num}`;
      const usedIds = new Set(existing.map((w) => w.id));
      while (usedIds.has(id)) {
        num += 1;
        id = `world_${num}`;
      }
      const firstLine =
        cleanContent
          .split(/\r?\n/)
          .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim())
          .find(Boolean) ?? '';
      const newWorld: WorldSettingData = {
        id,
        filename: `${id}.json`,
        name: cleanTitle,
        ruby: '',
        summary: firstLine.slice(0, 120),
        details: cleanContent,
        customFields: [],
        enableAdultNote: false,
        adultNote: '',
        relatedCharacterIds: [],
      };
      setWorkspace((prev) => {
        const nextWorld = [...(prev.worldSettings ?? []), newWorld];
        return {
          ...prev,
          worldSettings: nextWorld,
          project: {
            ...prev.project,
            worldOrder: nextWorld.map((w) => w.id),
          },
        };
      });
      setSelectedItem({ type: 'world', id });
      return;
    }

    if (target === 'character') {
      let num = workspace.characters.length + 1;
      let id = `char_${num}`;
      const usedIds = new Set(workspace.characters.map((c) => c.id));
      while (usedIds.has(id)) {
        num += 1;
        id = `char_${num}`;
      }
      const defaultCommonFields = (workspace.project.defaultCustomCommonFields ?? []).map((tpl) => ({
        key: tpl.key,
        label: tpl.label,
        value: '',
        multiline: Boolean(tpl.multiline),
        category: tpl.category,
      }));
      const defaultDualFields = (workspace.project.defaultDualFields ?? []).map((tpl) => ({
        key: tpl.key,
        label: tpl.label,
        multiline: Boolean(tpl.multiline),
      }));
      const dualInit: Record<string, string> = {};
      for (const df of defaultDualFields) {
        dualInit[df.key] = '';
      }
      const newChar: CharacterData = {
        id,
        filename: `${id}.json`,
        shortName: cleanTitle.slice(0, 12),
        common: {
          name: cleanTitle,
          ruby: '',
          ageDisplay: '',
          relationship: '',
          callPartner: '',
          personality: cleanContent,
          firstPerson: '私',
          secondPerson: 'あなた',
          costume: '',
          speechStyle: '',
        },
        customCommonFields: defaultCommonFields,
        dualFields: defaultDualFields,
        profiles: {
          general: { ...dualInit },
          adult: { ...dualInit },
        },
        lockedFields: [],
        relations: [],
      };
      setWorkspace((prev) => {
        const nextChars = [...prev.characters, newChar];
        return {
          ...prev,
          characters: nextChars,
          project: {
            ...prev.project,
            characterOrder: nextChars.map((c) => c.id),
          },
        };
      });
      setSelectedItem({ type: 'character', id });
    }
  };

  const handleExportCurrentScene = () => {
    if (!activeScene) return;
    const { filename, content } = exportScenarioBundle(
      workspace.project,
      workspace.scenes,
      workspace.characters,
      workspace.plots,
      activeMode,
      activeScene,
      workspace.worldSettings ?? []
    );
    triggerDownload(filename, content);
  };

  const handleExportAllScenes = () => {
    const { filename, content } = exportScenarioBundle(
      workspace.project,
      workspace.scenes,
      workspace.characters,
      workspace.plots,
      activeMode,
      undefined,
      workspace.worldSettings ?? []
    );
    triggerDownload(filename, content);
  };

  const projectTagCloudItems = useMemo(
    () =>
      buildTagCloudItems([
        ...(workspace.ideas ?? []).map((item) => item.tags),
        ...(workspace.worldSettings ?? []).map((item) => item.tags),
        ...workspace.scenes.map((item) => item.tags),
        ...(workspace.illustrations ?? []).map((item) => item.tags),
      ]),
    [workspace.ideas, workspace.worldSettings, workspace.scenes, workspace.illustrations]
  );

  const handleToggleSidebarTag = useCallback((tag: string) => {
    setSidebarSelectedTags((prev) => toggleTagInSelection(prev, tag));
  }, []);

  const handleClearSidebarTags = useCallback(() => {
    setSidebarSelectedTags([]);
  }, []);

  const handleReverseFilterByTag = useCallback((tag: string) => {
    setSidebarSelectedTags([tag]);
    setFocusMode(false);
    setLeftPaneOpen(true);
  }, []);

  const clearTagUndoTimer = useCallback(() => {
    if (tagUndoTimerRef.current !== null) {
      window.clearTimeout(tagUndoTimerRef.current);
      tagUndoTimerRef.current = null;
    }
  }, []);

  const handleCloseTagManager = useCallback(() => {
    setIsTagManagerOpen(false);
    clearTagUndoTimer();
    if (tagUndoSnapshot) {
      tagUndoTimerRef.current = window.setTimeout(() => {
        setTagUndoSnapshot(null);
        tagUndoTimerRef.current = null;
      }, 12000);
    }
  }, [clearTagUndoTimer, tagUndoSnapshot]);

  const handleReplaceProjectTags = useCallback(
    (sourceTags: string[], targetTag: string, scopes: TagSectionKey[]) => {
      const result = replaceTagsInWorkspace(
        workspace,
        sourceTags,
        targetTag,
        scopes,
        sidebarSelectedTags
      );
      if (result.affectedItemCount === 0) return;

      clearTagUndoTimer();
      const description =
        sourceTags.length === 1
          ? `「#${sourceTags[0]}」を「#${targetTag}」に置換しました（${result.affectedItemCount}件を更新）`
          : `${sourceTags.length}個のタグを「#${targetTag}」に統合しました（${result.affectedItemCount}件を更新）`;

      const snapshot = captureTagMutationSnapshot(workspace, sidebarSelectedTags, description);
      setTagUndoSnapshot(snapshot);
      setWorkspace(result.workspace);
      setSidebarSelectedTags(result.nextSidebarSelectedTags);
    },
    [workspace, sidebarSelectedTags, clearTagUndoTimer]
  );

  const handleDeleteProjectTags = useCallback(
    (sourceTags: string[], scopes: TagSectionKey[]) => {
      const result = deleteTagsInWorkspace(
        workspace,
        sourceTags,
        scopes,
        sidebarSelectedTags
      );
      if (result.affectedItemCount === 0) return;

      clearTagUndoTimer();
      const description =
        sourceTags.length === 1
          ? `「#${sourceTags[0]}」を削除しました（${result.affectedItemCount}件から除去）`
          : `${sourceTags.length}個のタグを削除しました（${result.affectedItemCount}件から除去）`;

      const snapshot = captureTagMutationSnapshot(workspace, sidebarSelectedTags, description);
      setTagUndoSnapshot(snapshot);
      setWorkspace(result.workspace);
      setSidebarSelectedTags(result.nextSidebarSelectedTags);
    },
    [workspace, sidebarSelectedTags, clearTagUndoTimer]
  );

  const handleUndoTagMutation = useCallback(() => {
    if (!tagUndoSnapshot) return;
    clearTagUndoTimer();
    const restored = restoreTagMutationSnapshot(workspace, tagUndoSnapshot);
    setWorkspace(restored.workspace);
    setSidebarSelectedTags(restored.sidebarSelectedTags);
    setTagUndoSnapshot(null);
  }, [workspace, tagUndoSnapshot, clearTagUndoTimer]);

  const handleDismissTagUndo = useCallback(() => {
    clearTagUndoTimer();
    setTagUndoSnapshot(null);
  }, [clearTagUndoTimer]);

  const handleJumpToTagUsage = useCallback(
    (usage: TagUsageEntry) => {
      setSelectedItem({ type: usage.section, id: usage.id });
      if (isLeftOverlay) setLeftPaneOpen(false);
      if (isRightOverlay) setRightPaneOpen(false);
    },
    [isLeftOverlay, isRightOverlay]
  );

  const leftTreeElement = (
    <LeftTreePane
      activeMode={activeMode}
      ideas={workspace.ideas ?? []}
      ideaFolders={workspace.project.ideaFolders ?? []}
      characters={workspace.characters}
      characterFolders={workspace.project.characterFolders ?? []}
      worldSettings={workspace.worldSettings ?? []}
      worldFolders={workspace.project.worldFolders ?? []}
      plots={workspace.plots}
      scenes={workspace.scenes}
      sceneFolders={workspace.project.sceneFolders ?? []}
      illustrations={workspace.illustrations ?? []}
      illustrationFolders={workspace.project.illustrationFolders ?? []}
      selectedItem={selectedItem}
      onSelect={(item) => {
        setSelectedItem(item);
        if (isLeftOverlay) {
          setLeftPaneOpen(false);
        }
      }}
      onAddIdea={handleAddIdea}
      onDeleteIdea={handleDeleteIdea}
      onCreateIdeaFolder={handleCreateIdeaFolder}
      onRenameIdeaFolder={handleRenameIdeaFolder}
      onDeleteIdeaFolder={handleDeleteIdeaFolder}
      onMoveIdeaToFolder={handleMoveIdeaToFolder}
      onReorderIdea={handleReorderIdea}
      onReorderIdeaFolder={handleReorderIdeaFolder}
      onAddScene={handleAddScene}
      onDeleteScene={handleDeleteScene}
      onCreateSceneFolder={handleCreateSceneFolder}
      onRenameSceneFolder={handleRenameSceneFolder}
      onDeleteSceneFolder={handleDeleteSceneFolder}
      onMoveSceneToFolder={handleMoveSceneToFolder}
      onReorderScene={handleReorderScene}
      onReorderSceneFolder={handleReorderSceneFolder}
      onAddCharacter={handleAddCharacter}
      onRequestDeleteCharacter={handleRequestDeleteCharacter}
      onCreateCharacterFolder={handleCreateCharacterFolder}
      onRenameCharacterFolder={handleRenameCharacterFolder}
      onDeleteCharacterFolder={handleDeleteCharacterFolder}
      onMoveCharacterToFolder={handleMoveCharacterToFolder}
      onReorderCharacter={handleReorderCharacter}
      onReorderCharacterFolder={handleReorderCharacterFolder}
      onAddWorldSetting={handleAddWorldSetting}
      onDeleteWorldSetting={handleDeleteWorldSetting}
      onCreateWorldFolder={handleCreateWorldFolder}
      onRenameWorldFolder={handleRenameWorldFolder}
      onDeleteWorldFolder={handleDeleteWorldFolder}
      onMoveWorldToFolder={handleMoveWorldToFolder}
      onReorderWorld={handleReorderWorld}
      onReorderWorldFolder={handleReorderWorldFolder}
      onAddPlot={() => setIsNewPlotModalOpen(true)}
      onDeletePlot={handleDeletePlot}
      onReorderPlot={handleReorderPlot}
      onAddIllustration={handleAddIllustration}
      onDeleteIllustration={handleDeleteIllustration}
      onCreateIllustrationFolder={handleCreateIllustrationFolder}
      onRenameIllustrationFolder={handleRenameIllustrationFolder}
      onDeleteIllustrationFolder={handleDeleteIllustrationFolder}
      onMoveIllustrationToFolder={handleMoveIllustrationToFolder}
      onReorderIllustration={handleReorderIllustration}
      onReorderIllustrationFolder={handleReorderIllustrationFolder}
      onImportFiles={(type, files, targetFolder) => void handleImportFiles(type, files, targetFolder)}
      importNotification={importNotification}
      onDismissImportNotification={handleDismissImportNotification}
      tagCloudItems={projectTagCloudItems}
      selectedTags={sidebarSelectedTags}
      tagMatchMode={sidebarTagMatchMode}
      onToggleTag={handleToggleSidebarTag}
      onChangeTagMatchMode={setSidebarTagMatchMode}
      onClearTags={handleClearSidebarTags}
      onOpenTagManager={() => {
        clearTagUndoTimer();
        setIsTagManagerOpen(true);
      }}
      isOverlay={isLeftOverlay}
      isVisible={showLeftPane}
      projectKey={hydrated ? activeProjectId || workspace.project.title : undefined}
      onClose={isLeftOverlay ? () => setLeftPaneOpen(false) : undefined}
    />
  );

  const rightInspectorElement = (
    <RightInspectorPane
      activeMode={activeMode}
      selectedItemType={selectedItem.type}
      scene={activeScene}
      ideas={workspace.ideas ?? []}
      ideaFolders={workspace.project.ideaFolders ?? []}
      illustrations={workspace.illustrations ?? []}
      illustrationFolders={workspace.project.illustrationFolders ?? []}
      characters={workspace.characters}
      worldSettings={workspace.worldSettings ?? []}
      worldFolders={workspace.project.worldFolders ?? []}
      cursorIndex={cursorIndex}
      onJumpToLine={(line) => sceneEditorRef.current?.jumpToLine(line)}
      onInsertSnippet={(snippet, caretBefore) =>
        sceneEditorRef.current?.insertAtCursor(snippet, caretBefore)
      }
      onOpenIdea={(id) => {
        setSelectedItem({ type: 'idea', id });
        if (isRightOverlay) {
          setRightPaneOpen(false);
        }
      }}
      onOpenIllustration={(id) => {
        setSelectedItem({ type: 'illustration', id });
        if (isRightOverlay) {
          setRightPaneOpen(false);
        }
      }}
      onOpenIllustrationBoard={() => {
        setSelectedItem({ type: 'illustration-board' });
        if (isRightOverlay) {
          setRightPaneOpen(false);
        }
      }}
      onFilterByTag={(tag) => {
        if (isRightOverlay) {
          setRightPaneOpen(false);
        }
        handleReverseFilterByTag(tag);
      }}
      isOverlay={isRightOverlay}
      isVisible={showRightPane}
      projectKey={hydrated ? activeProjectId || workspace.project.title : undefined}
      onClose={isRightOverlay ? () => setRightPaneOpen(false) : undefined}
    />
  );

  const hasMangaScenes = useMemo(
    () => workspace.scenes.some((s) => s.format === 'manga'),
    [workspace.scenes]
  );

  const exportableImageCount = useMemo(
    () =>
      collectExportableImages({
        ideas: workspace.ideas ?? [],
        illustrations: workspace.illustrations ?? [],
        activeMode,
        visibilityScope: 'mode_default',
        includeIdeas: true,
        includeIllustrations: true,
      }).length,
    [workspace.ideas, workspace.illustrations, activeMode]
  );

  const mobileActiveTab: MobileActiveTab =
    showLeftPane && isLeftOverlay
      ? 'tree'
      : showRightPane && isRightOverlay
        ? 'inspector'
        : 'editor';

  const handleSelectMobileTab = (tab: MobileActiveTab) => {
    if (tab === 'tree') {
      if (focusMode) setFocusMode(false);
      setLeftPaneOpen(true);
      setRightPaneOpen(false);
    } else if (tab === 'inspector') {
      if (focusMode) setFocusMode(false);
      setRightPaneOpen(true);
      setLeftPaneOpen(false);
    } else {
      setLeftPaneOpen(false);
      setRightPaneOpen(false);
    }
  };

  const dismissIosBanner = () => {
    setIosBannerDismissed(true);
    try {
      sessionStorage.setItem('fc_mobile_ios_banner_dismissed', '1');
    } catch {
      // Ignore storage restriction
    }
  };

  const keyboardCompact = virtualKeyboardOpen && !showToolsWhileKeyboardOpen && !headerHasFocus;
  const keyboardContextTitle =
    selectedItem.type === 'scene' && activeScene
      ? activeScene.title || '無題のシーン'
      : selectedItem.type === 'idea' && activeIdea
        ? activeIdea.title || '無題のアイディア'
        : selectedItem.type === 'character' && activeCharacter
          ? activeCharacter.common.name || activeCharacter.id
          : selectedItem.type === 'world' && activeWorldSetting
            ? activeWorldSetting.name || activeWorldSetting.id
            : selectedItem.type === 'illustration' && activeIllustration
              ? activeIllustration.title || activeIllustration.id
              : selectedItem.type === 'plot' && activePlot
                ? activePlot.title || 'プロット'
                : workspace.project.title;

  const dismissVirtualKeyboard = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  };

  return (
    <div className="app-viewport-shell flex w-full flex-col overflow-hidden bg-slate-50 text-slate-900">
      {/* Slim Keyboard Focus Bar (replaces HeaderBar while touch keyboard is open to maximize text visibility) */}
      {keyboardCompact && (
        <div
          className={`shrink-0 border-b pt-safe px-safe ${
            activeMode === 'adult'
              ? 'border-rose-200 bg-rose-50 text-slate-900'
              : 'border-slate-200 bg-white text-slate-900'
          }`}
        >
          <div className="flex h-9 items-center justify-between gap-2 px-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  saveStatus.state === 'error'
                    ? 'bg-rose-500'
                    : saveStatus.hasPendingChanges || saveStatus.state === 'saving'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
                title={
                  saveStatus.state === 'error'
                    ? '保存エラー'
                    : saveStatus.hasPendingChanges || saveStatus.state === 'saving'
                      ? '保存待ち'
                      : '保存済み'
                }
              />
              <span className="truncate text-xs font-semibold text-slate-800">
                {keyboardContextTitle}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => setShowToolsWhileKeyboardOpen(true)}
                className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 active:bg-slate-200 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3 w-3 text-slate-500" />
                <span>ツール表示</span>
              </button>
              <button
                type="button"
                onClick={dismissVirtualKeyboard}
                className={`inline-flex h-7 items-center gap-1 rounded px-2.5 text-[11px] font-semibold text-white whitespace-nowrap ${
                  activeMode === 'adult'
                    ? 'bg-rose-700 active:bg-rose-800'
                    : 'bg-slate-800 active:bg-slate-900'
                }`}
              >
                <Check className="h-3 w-3" />
                <span>完了</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        onFocusCapture={() => setHeaderHasFocus(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHeaderHasFocus(false);
          }
        }}
        className={keyboardCompact ? 'hidden' : 'contents'}
      >
        <HeaderBar
          projectTitle={workspace.project.title}
          projectCount={Math.max(1, localProjects.length)}
          onChangeProjectTitle={(title) =>
            setWorkspace((prev) => ({
              ...prev,
              project: { ...prev.project, title },
            }))
          }
          activeMode={activeMode}
          onToggleMode={handleToggleMode}
          saveStatus={saveStatus}
          onSaveNow={() => void performSave()}
          onOpenLocalProjects={(tab = 'projects') => {
            setLocalProjectsModal({ isOpen: true, initialTab: tab });
          }}
          onExportCurrentScene={handleExportCurrentScene}
          onExportAllScenes={handleExportAllScenes}
          hasActiveScene={!!activeScene}
          hasMangaScenes={hasMangaScenes}
          isActiveMangaScene={activeScene?.format === 'manga'}
          onOpenMangaExport={(tab, scope) =>
            setMangaExportModal({ isOpen: true, tab, scope })
          }
          exportableImageCount={exportableImageCount}
          onOpenImageExport={() =>
            setImageExportModal({ isOpen: true, preset: { scope: 'all' } })
          }
          historyCount={historySnapshots.length}
          onOpenHistory={() => {
            setIsHistoryModalOpen(true);
            void refreshHistory();
          }}
          onOpenBackupTransfer={(tab) => {
            setBackupTransferModal({ isOpen: true, initialTab: tab });
          }}
          tagCount={projectTagCloudItems.length}
          onOpenTagManager={() => {
            clearTagUndoTimer();
            setIsTagManagerOpen(true);
          }}
          leftPaneOpen={showLeftPane}
          rightPaneOpen={showRightPane}
          onToggleLeftPane={handleToggleLeftPane}
          onToggleRightPane={handleToggleRightPane}
        />
      </div>

      {/* Quick Return Bar when user temporarily expanded tools while touch keyboard is open */}
      {virtualKeyboardOpen && showToolsWhileKeyboardOpen && !headerHasFocus && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-teal-200 bg-teal-50/90 px-2.5 text-[11px] text-teal-900">
          <span className="truncate font-medium">ツールを表示中</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setShowToolsWhileKeyboardOpen(false)}
              className="rounded border border-teal-300 bg-white px-2 py-0.5 font-semibold text-teal-900 active:bg-teal-100 whitespace-nowrap"
            >
              入力欄を広くする
            </button>
            <button
              type="button"
              onClick={dismissVirtualKeyboard}
              className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-white active:bg-slate-900 whitespace-nowrap"
            >
              完了
            </button>
          </div>
        </div>
      )}

      {/* Explicit Storage Error Banner (Never fails silently on quota/write error) */}
      {saveStatus.state === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-300 bg-rose-50 px-3 sm:px-4 py-2 text-xs text-rose-950"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span className="leading-relaxed">
              {saveStatus.errorMessage ||
                '端末への保存に失敗しました。空き容量を確認するか、バックアップを書き出してください。'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void performSave()}
              className="min-h-[32px] rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
            >
              再試行
            </button>
            <button
              type="button"
              onClick={() => setBackupTransferModal({ isOpen: true, initialTab: 'export' })}
              className="flex min-h-[32px] items-center gap-1 rounded bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
            >
              <Archive className="h-3 w-3" />
              <span>バックアップ書出</span>
            </button>
          </div>
        </div>
      )}

      {/* Calm, Dismissible iOS / iPadOS Normal Safari Tab Guidance */}
      {isIOSSafariTab && !iosBannerDismissed && saveStatus.state !== 'error' && !keyboardCompact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-3 sm:px-4 py-1.5 text-[11px] text-amber-950">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span className="truncate sm:whitespace-normal">
              Safari通常タブは7日間未アクセスで削除リスクがあります。ホーム画面追加（PWA）時は保存領域が別になるため、先にバックアップ書出→PWA側へ読込してください。
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setBackupTransferModal({ isOpen: true, initialTab: 'export' })}
              className="min-h-[30px] rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              バックアップ
            </button>
            <button
              type="button"
              onClick={() => setLocalProjectsModal({ isOpen: true, initialTab: 'storage' })}
              className="min-h-[30px] rounded border border-amber-200 bg-amber-100/60 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
            >
              詳細
            </button>
            <button
              type="button"
              onClick={dismissIosBanner}
              aria-label="案内を閉じる"
              className="flex h-7 w-7 items-center justify-center rounded text-amber-700 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {noticeBanner && !keyboardCompact && (
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 sm:px-4 py-1.5 text-xs text-slate-700">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span className="truncate">{noticeBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeBanner(null)}
            aria-label="通知を閉じる"
            className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-200 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Pane Workspace */}
      <div
        className={`relative flex min-h-0 flex-1 overflow-hidden ${
          !virtualKeyboardOpen ? 'pb-14 md:pb-0' : ''
        }`}
      >
        {/* Left Pane: Always-mounted single container (switches CSS between Docked / Overlay / Hidden to preserve tree state & scroll) */}
        <div
          aria-hidden={!showLeftPane}
          className={
            !showLeftPane
              ? 'hidden'
              : isLeftOverlay
                ? 'fixed inset-0 z-40 flex'
                : 'flex h-full shrink-0'
          }
        >
          {showLeftPane && isLeftOverlay && (
            <div
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
              onClick={() => setLeftPaneOpen(false)}
              aria-hidden="true"
            />
          )}
          <div className={isLeftOverlay ? 'relative z-10 flex h-full' : 'flex h-full'}>
            {leftTreeElement}
          </div>
        </div>

        {/* Center Pane: Scene Editor / Character Editor / Plot Board (@container for pane-aware responsiveness) */}
        <main className="@container flex min-w-0 flex-1 flex-col overflow-hidden">
          {selectedItem.type === 'scene' && activeScene && (
            <SceneEditorPane
              ref={sceneEditorRef}
              project={workspace.project}
              scene={activeScene}
              allScenes={workspace.scenes}
              sceneFolders={workspace.project.sceneFolders ?? []}
              characters={workspace.characters}
              worldSettings={workspace.worldSettings ?? []}
              ideas={workspace.ideas ?? []}
              illustrations={workspace.illustrations ?? []}
              activePlot={activePlot}
              allPlots={workspace.plots}
              activeMode={activeMode}
              pendingNamePageJump={pendingNamePageJump}
              splitView={splitView}
              onToggleSplitView={() => setSplitView((v) => !v)}
              verticalWriting={verticalWriting}
              onToggleVerticalWriting={() => setVerticalWriting((v) => !v)}
              focusMode={focusMode}
              onToggleFocusMode={() => setFocusMode((v) => !v)}
              onUpdateScene={handleUpdateScene}
              onMoveSceneToFolder={handleMoveSceneToFolder}
              onUpdatePlot={handleUpdatePlot}
              onAssignSceneToCard={handleAssignSceneToCard}
              onCreateSceneAndLink={handleCreateSceneAndLink}
              onMoveScenesToFolder={handleMoveScenesToFolder}
              onMoveCardToPlot={handleMoveCardToPlot}
              onSelectSplitPlot={(pid) => setSplitPlotId(pid)}
              onOpenScene={(id) => setSelectedItem({ type: 'scene', id })}
              onCursorChange={(idx) => setCursorIndex(idx)}
              onOpenMangaExport={(tab = 'csp') =>
                setMangaExportModal({ isOpen: true, tab, scope: 'current' })
              }
              onRegisterNameToIllustrations={handleRegisterMangaNamesToIllustrations}
              onOpenIllustration={(id) => setSelectedItem({ type: 'illustration', id })}
              tagSuggestions={projectTagCloudItems}
              onFilterByTag={handleReverseFilterByTag}
              keyboardCompact={keyboardCompact}
            />
          )}

          {selectedItem.type === 'character' && activeCharacter && (
            <CharacterEditorPane
              character={activeCharacter}
              allCharacters={workspace.characters}
              characterFolders={workspace.project.characterFolders ?? []}
              defaultCustomCommonFields={workspace.project.defaultCustomCommonFields ?? []}
              defaultDualFields={workspace.project.defaultDualFields ?? []}
              characterFieldMultiline={workspace.project.characterFieldMultiline ?? {}}
              customCharacterCategories={workspace.project.customCharacterCategories ?? []}
              activeMode={activeMode}
              onUpdateCharacter={handleUpdateCharacter}
              onRegisterCharacterCategory={(rawCategory) => {
                const clean = rawCategory.trim();
                if (!clean) return;
                if ((STANDARD_CHARACTER_CATEGORIES as readonly string[]).includes(clean)) return;
                setWorkspace((prev) => {
                  const prevCats = prev.project.customCharacterCategories ?? [];
                  if (prevCats.includes(clean)) return prev;
                  return {
                    ...prev,
                    project: {
                      ...prev.project,
                      customCharacterCategories: [...prevCats, clean],
                    },
                  };
                });
              }}
              onChangeCharacterFieldMultiline={(key, multiline, defaultMultiline) => {
                setWorkspace((prev) => {
                  const nextMap = { ...(prev.project.characterFieldMultiline ?? {}) };
                  if (multiline === defaultMultiline) {
                    delete nextMap[key];
                  } else {
                    nextMap[key] = multiline;
                  }
                  return {
                    ...prev,
                    project: {
                      ...prev.project,
                      characterFieldMultiline: nextMap,
                    },
                  };
                });
              }}
              onResetCharacterFieldMultiline={() => {
                setWorkspace((prev) => ({
                  ...prev,
                  project: {
                    ...prev.project,
                    characterFieldMultiline: {},
                  },
                }));
              }}
              onBulkAddCommonField={handleBulkAddCommonField}
              onBulkAddDualField={handleBulkAddDualField}
              onRemoveDefaultCommonField={handleRemoveDefaultCommonField}
              onRemoveDefaultDualField={handleRemoveDefaultDualField}
              onMoveCharacterToFolder={handleMoveCharacterToFolder}
              onRequestDeleteCharacter={handleRequestDeleteCharacter}
            />
          )}

          {selectedItem.type === 'world' && activeWorldSetting && (
            <WorldEditorPane
              worldItem={activeWorldSetting}
              allWorldSettings={workspace.worldSettings ?? []}
              worldFolders={workspace.project.worldFolders ?? []}
              characters={workspace.characters}
              activeMode={activeMode}
              onUpdateWorldSetting={handleUpdateWorldSetting}
              onDeleteWorldSetting={handleDeleteWorldSetting}
              onMoveWorldToFolder={handleMoveWorldToFolder}
              onOpenCharacter={(charId) => setSelectedItem({ type: 'character', id: charId })}
              tagSuggestions={projectTagCloudItems}
              onFilterByTag={handleReverseFilterByTag}
            />
          )}

          {selectedItem.type === 'plot' && activePlot && (
            <PlotBoard
              plot={activePlot}
              allPlots={workspace.plots}
              scenes={workspace.scenes}
              sceneFolders={workspace.project.sceneFolders ?? []}
              characters={workspace.characters}
              activeMode={activeMode}
              onUpdatePlot={handleUpdatePlot}
              onAssignSceneToCard={handleAssignSceneToCard}
              onCreateSceneAndLink={handleCreateSceneAndLink}
              onMoveScenesToFolder={handleMoveScenesToFolder}
              onMoveCardToPlot={handleMoveCardToPlot}
              onOpenScene={(id) => setSelectedItem({ type: 'scene', id })}
            />
          )}

          {selectedItem.type === 'idea' && activeIdea && (
            <IdeaEditorPane
              idea={activeIdea}
              ideaFolders={workspace.project.ideaFolders ?? []}
              activeMode={activeMode}
              characters={workspace.characters}
              worldSettings={workspace.worldSettings ?? []}
              scenes={workspace.scenes}
              onChange={handleUpdateIdea}
              onDelete={handleDeleteIdea}
              onPromote={handlePromoteIdea}
              onSendImageToEntity={handleSendIdeaImageToEntity}
              onOpenImageExport={(preset) =>
                setImageExportModal({ isOpen: true, preset })
              }
              tagSuggestions={projectTagCloudItems}
              onFilterByTag={handleReverseFilterByTag}
              keyboardCompact={keyboardCompact}
            />
          )}

          {selectedItem.type === 'illustration-board' && (
            <IllustrationGalleryBoard
              illustrations={workspace.illustrations ?? []}
              illustrationFolders={workspace.project.illustrationFolders ?? []}
              characters={workspace.characters}
              scenes={workspace.scenes}
              activeMode={activeMode}
              projectTitle={workspace.project.title}
              onSelectIllustration={(id) => setSelectedItem({ type: 'illustration', id })}
              onAddIllustration={handleAddIllustration}
              onQuickStatusChange={handleQuickIllustrationStatusChange}
              onImportFiles={(files, targetFolder) =>
                void handleImportFiles('illustration', files, targetFolder)
              }
              onOpenImageExport={(preset) =>
                setImageExportModal({ isOpen: true, preset })
              }
            />
          )}

          {selectedItem.type === 'illustration' && activeIllustration && (
            <IllustrationEditorPane
              illustration={activeIllustration}
              illustrationFolders={workspace.project.illustrationFolders ?? []}
              activeMode={activeMode}
              characters={workspace.characters}
              worldSettings={workspace.worldSettings ?? []}
              scenes={workspace.scenes}
              ideas={workspace.ideas ?? []}
              onChange={handleUpdateIllustration}
              onDelete={handleDeleteIllustration}
              onOpenBoard={() => setSelectedItem({ type: 'illustration-board' })}
              onOpenCharacter={(id) => setSelectedItem({ type: 'character', id })}
              onOpenWorld={(id) => setSelectedItem({ type: 'world', id })}
              onOpenScene={(sceneId) => setSelectedItem({ type: 'scene', id: sceneId })}
              onOpenIdea={(ideaId) => setSelectedItem({ type: 'idea', id: ideaId })}
              onOpenImageExport={(preset) =>
                setImageExportModal({ isOpen: true, preset })
              }
              tagSuggestions={projectTagCloudItems}
              onFilterByTag={handleReverseFilterByTag}
            />
          )}

          {!(
            (selectedItem.type === 'idea' && activeIdea) ||
            (selectedItem.type === 'scene' && activeScene) ||
            (selectedItem.type === 'character' && activeCharacter) ||
            (selectedItem.type === 'world' && activeWorldSetting) ||
            (selectedItem.type === 'plot' && activePlot) ||
            selectedItem.type === 'illustration-board' ||
            (selectedItem.type === 'illustration' && activeIllustration)
          ) && (
            <div className="flex h-full flex-col items-center justify-center bg-white p-8 text-center">
              <p className="text-sm font-semibold text-slate-800">
                選択中の項目がありません
              </p>
              <p className="mt-1 text-xs text-slate-500">
                左側のプロジェクトツリーから項目を選ぶか、新しいアイディア・シーン・キャラクターを追加してください。
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddIdea(undefined, 'note')}
                  className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  アイディアを追加
                </button>
                <button
                  type="button"
                  onClick={() => handleAddIdea(undefined, 'illustration')}
                  className="rounded-md border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 hover:bg-violet-100"
                >
                  イラスト案を追加
                </button>
                <button
                  type="button"
                  onClick={() => handleAddScene()}
                  className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
                >
                  シーンを追加
                </button>
                <button
                  type="button"
                  onClick={() => handleAddCharacter()}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  キャラクターを追加
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Right Pane: Always-mounted single container (switches CSS between Docked / Overlay / Hidden to preserve tabs & scroll) */}
        <div
          aria-hidden={!showRightPane}
          className={
            !showRightPane
              ? 'hidden'
              : isRightOverlay
                ? 'fixed inset-0 z-40 flex justify-end'
                : 'flex h-full shrink-0'
          }
        >
          {showRightPane && isRightOverlay && (
            <div
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
              onClick={() => setRightPaneOpen(false)}
              aria-hidden="true"
            />
          )}
          <div className={isRightOverlay ? 'relative z-10 flex h-full' : 'flex h-full'}>
            {rightInspectorElement}
          </div>
        </div>
      </div>

      <MobileBottomNav
        activeTab={mobileActiveTab}
        activeMode={activeMode}
        hidden={virtualKeyboardOpen}
        hasStorageWarning={saveStatus.state === 'error' || isIOSSafariTab}
        onSelectTab={handleSelectMobileTab}
        onOpenBackup={() => setBackupTransferModal({ isOpen: true, initialTab: 'export' })}
        onOpenProjects={() => setLocalProjectsModal({ isOpen: true, initialTab: 'projects' })}
      />

      <OfflineIndicator />

      {deletedCharacterUndo && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/95 px-4 py-2.5 text-xs text-white shadow-lg"
        >
          <span className="truncate">
            「{deletedCharacterUndo.deletedCharacter.common.name || deletedCharacterUndo.deletedCharacter.id}」を削除しました
            {deletedCharacterUndo.cleanedStructuredRefCount > 0 && (
              <span className="ml-1.5 text-slate-300">
                （関連参照 {deletedCharacterUndo.cleanedStructuredRefCount}件を整理）
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={handleUndoDeleteCharacter}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>元に戻す</span>
          </button>
          <button
            type="button"
            onClick={handleDismissDeleteUndo}
            aria-label="通知を閉じる"
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!isTagManagerOpen && tagUndoSnapshot && !deletedCharacterUndo && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/95 px-4 py-2.5 text-xs text-white shadow-lg"
        >
          <span className="truncate">{tagUndoSnapshot.description}</span>
          <button
            type="button"
            onClick={handleUndoTagMutation}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>元に戻す</span>
          </button>
          <button
            type="button"
            onClick={handleDismissTagUndo}
            aria-label="通知を閉じる"
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <DeleteCharacterModal
        impact={pendingDeleteCharImpact}
        activeMode={activeMode}
        onCancel={() => setPendingDeleteCharId(null)}
        onConfirm={handleConfirmDeleteCharacter}
      />

      <NewPlotModal
        isOpen={isNewPlotModalOpen}
        activeMode={activeMode}
        existingPlotCount={workspace.plots.length}
        chapterCount={workspace.project.chapters.length}
        characters={workspace.characters}
        sceneFolders={workspace.project.sceneFolders ?? []}
        onClose={() => setIsNewPlotModalOpen(false)}
        onCreate={handleAddPlot}
        onImportPlotFiles={(files) => void handleImportFiles('plot', files)}
      />

      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        activeMode={activeMode}
        onClose={() => setIsNewProjectModalOpen(false)}
        onCreateInFolder={handleCreateProjectInFolder}
        onSwitchToBrowserFallback={() => setIsResetBrowserModalOpen(true)}
      />

      <EmptyFolderModal
        isOpen={!!pendingEmptyDir}
        folderName={pendingEmptyDir?.name ?? ''}
        currentProjectTitle={workspace.project.title}
        activeMode={activeMode}
        onClose={() => setPendingEmptyDir(null)}
        onConfirm={(choice, spec) => void handleConfirmEmptyFolderChoice(choice, spec)}
      />

      <ResetBrowserProjectModal
        isOpen={isResetBrowserModalOpen}
        currentProjectTitle={workspace.project.title}
        isFilesystemConnected={saveStatus.storageMode === 'filesystem'}
        activeMode={activeMode}
        onClose={() => setIsResetBrowserModalOpen(false)}
        onConfirm={(spec) => void handleConfirmResetBrowserProject(spec)}
      />

      <HistoryModal
        isOpen={isHistoryModalOpen}
        activeMode={activeMode}
        storageMode={saveStatus.storageMode}
        directoryName={saveStatus.directoryName}
        snapshots={historySnapshots}
        isSavingSnapshot={isSavingSnapshot}
        onClose={() => setIsHistoryModalOpen(false)}
        onCreateSnapshot={() => void handleCreateManualSnapshot()}
        onRestoreSnapshot={(snap) => void handleRestoreSnapshot(snap)}
        onDeleteSnapshot={(id) => void handleDeleteSnapshot(id)}
        onOpenBackupImport={() => {
          setIsHistoryModalOpen(false);
          setBackupTransferModal({ isOpen: true, initialTab: 'import' });
        }}
      />

      <LocalProjectsModal
        isOpen={localProjectsModal.isOpen}
        activeMode={activeMode}
        activeProjectId={activeProjectId}
        projects={localProjects}
        diagnostics={storageDiagnostics}
        isIOSSafariTab={isIOSSafariTab}
        initialTab={localProjectsModal.initialTab}
        onClose={() => setLocalProjectsModal((prev) => ({ ...prev, isOpen: false }))}
        onSwitchProject={handleSwitchLocalProject}
        onCreateBlankProject={handleCreateLocalBlankProject}
        onCreateSampleProject={handleCreateLocalSampleProject}
        onDuplicateProject={handleDuplicateLocalProject}
        onRenameProject={handleRenameLocalProject}
        onDeleteProject={handleDeleteLocalProject}
        onRequestPersist={handleRequestPersistentStorage}
        onRefreshDiagnostics={refreshStorageDiagnostics}
        onRunMediaGc={() => storageManager.gcOrphanedMediaBlobs()}
        onOpenBackup={(tab) => setBackupTransferModal({ isOpen: true, initialTab: tab })}
        onOpenHistory={() => {
          setIsHistoryModalOpen(true);
          void refreshHistory();
        }}
        onOpenTagManager={() => {
          clearTagUndoTimer();
          setIsTagManagerOpen(true);
        }}
        onOpenImageExport={() =>
          setImageExportModal({ isOpen: true, preset: { scope: 'all' } })
        }
      />

      <BackupTransferModal
        isOpen={backupTransferModal.isOpen}
        workspace={workspace}
        activeMode={activeMode}
        storageMode={saveStatus.storageMode}
        directoryName={saveStatus.directoryName}
        initialTab={backupTransferModal.initialTab}
        onClose={() => setBackupTransferModal((prev) => ({ ...prev, isOpen: false }))}
        onBeforeExport={flushPendingSave}
        onImportWorkspace={handleImportBackupWorkspace}
      />

      <TagManagerModal
        isOpen={isTagManagerOpen}
        workspace={workspace}
        activeMode={activeMode}
        undoSnapshot={tagUndoSnapshot}
        onClose={handleCloseTagManager}
        onReplaceTags={handleReplaceProjectTags}
        onDeleteTags={handleDeleteProjectTags}
        onUndo={handleUndoTagMutation}
        onDismissUndo={handleDismissTagUndo}
        onJumpToUsage={handleJumpToTagUsage}
        onFilterByTagInSidebar={handleReverseFilterByTag}
      />

      <MangaExportModal
        isOpen={mangaExportModal.isOpen}
        onClose={() => setMangaExportModal((prev) => ({ ...prev, isOpen: false }))}
        project={workspace.project}
        scenes={workspace.scenes}
        activeScene={activeScene ?? undefined}
        characters={workspace.characters}
        worldSettings={workspace.worldSettings ?? []}
        activeMode={activeMode}
        initialTab={mangaExportModal.tab}
        initialScope={mangaExportModal.scope}
      />

      <ImageAssetExportModal
        isOpen={imageExportModal.isOpen}
        preset={imageExportModal.preset}
        projectTitle={workspace.project.title}
        ideas={workspace.ideas ?? []}
        illustrations={workspace.illustrations ?? []}
        ideaFolders={workspace.project.ideaFolders ?? []}
        illustrationFolders={workspace.project.illustrationFolders ?? []}
        characters={workspace.characters}
        worldSettings={workspace.worldSettings ?? []}
        scenes={workspace.scenes}
        activeMode={activeMode}
        onClose={() => setImageExportModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
