import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  GripVertical,
  Image as ImageIcon,
  LayoutGrid,
  Lightbulb,
  Link2,
  Palette,
  Pencil,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaKind,
  IdeaNoteData,
  IllustrationAssetData,
  PlotData,
  PlotScope,
  SceneData,
  SelectedItem,
  VisibilityType,
  WorldSettingData,
} from '../types/scenario';
import type { ImportEntityType, ImportNotification } from '../utils/fileImporter';
import { IDEA_STATUS_META } from '../utils/ideaUtils';
import { ILLUSTRATION_ASSET_STATUS_META } from '../utils/illustrationUtils';
import {
  getCharacterFilename,
  getIdeaFilename,
  getIllustrationFilename,
  getPlotFilename,
  getSceneFilename,
  getWorldFilename,
} from '../utils/storageManager';
import {
  matchesSelectedTags,
  type TagCloudItem,
  type TagMatchMode,
} from '../utils/tagCloudUtils';
import { TagCloud } from './TagCloud';
import {
  loadLeftPaneViewState,
  saveLeftPaneViewState,
  type LeftPaneOpenFolders,
} from '../utils/paneViewState';

interface LeftTreePaneProps {
  activeMode: ActiveMode;
  ideas: IdeaNoteData[];
  ideaFolders: string[];
  characters: CharacterData[];
  characterFolders: string[];
  worldSettings: WorldSettingData[];
  worldFolders: string[];
  plots: PlotData[];
  scenes: SceneData[];
  sceneFolders: string[];
  illustrations: IllustrationAssetData[];
  illustrationFolders: string[];
  selectedItem: SelectedItem;
  onSelect: (item: SelectedItem) => void;
  onAddIdea: (folder?: string, kind?: IdeaKind) => void;
  onDeleteIdea: (ideaId: string) => void;
  onCreateIdeaFolder: (name: string) => { ok: boolean; error?: string };
  onRenameIdeaFolder: (oldName: string, newName: string) => { ok: boolean; error?: string };
  onDeleteIdeaFolder: (name: string) => void;
  onMoveIdeaToFolder: (ideaId: string, folder?: string) => void;
  onReorderIdea: (
    sourceIdeaId: string,
    targetIdeaId: string,
    side: 'before' | 'after'
  ) => void;
  onReorderIdeaFolder: (
    sourceFolder: string,
    targetFolder: string,
    side: 'before' | 'after'
  ) => void;
  onAddScene: (folder?: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onCreateSceneFolder: (name: string) => { ok: boolean; error?: string };
  onRenameSceneFolder: (oldName: string, newName: string) => { ok: boolean; error?: string };
  onDeleteSceneFolder: (name: string) => void;
  onMoveSceneToFolder: (sceneId: string, folder?: string) => void;
  onReorderScene: (
    sourceSceneId: string,
    targetSceneId: string,
    side: 'before' | 'after'
  ) => void;
  onReorderSceneFolder: (
    sourceFolder: string,
    targetFolder: string,
    side: 'before' | 'after'
  ) => void;
  onAddCharacter: (folder?: string) => void;
  onRequestDeleteCharacter: (characterId: string) => void;
  onCreateCharacterFolder: (name: string) => { ok: boolean; error?: string };
  onRenameCharacterFolder: (oldName: string, newName: string) => { ok: boolean; error?: string };
  onDeleteCharacterFolder: (name: string) => void;
  onMoveCharacterToFolder: (characterId: string, folder?: string) => void;
  onReorderCharacter: (
    sourceCharId: string,
    targetCharId: string,
    side: 'before' | 'after'
  ) => void;
  onReorderCharacterFolder: (
    sourceFolder: string,
    targetFolder: string,
    side: 'before' | 'after'
  ) => void;
  onAddWorldSetting: (folder?: string) => void;
  onDeleteWorldSetting: (worldId: string) => void;
  onCreateWorldFolder: (name: string) => { ok: boolean; error?: string };
  onRenameWorldFolder: (oldName: string, newName: string) => { ok: boolean; error?: string };
  onDeleteWorldFolder: (name: string) => void;
  onMoveWorldToFolder: (worldId: string, folder?: string) => void;
  onReorderWorld: (
    sourceWorldId: string,
    targetWorldId: string,
    side: 'before' | 'after'
  ) => void;
  onReorderWorldFolder: (
    sourceFolder: string,
    targetFolder: string,
    side: 'before' | 'after'
  ) => void;
  onAddPlot: () => void;
  onDeletePlot: (plotId: string) => void;
  onReorderPlot: (sourcePlotId: string, targetPlotId: string, side: 'before' | 'after') => void;
  onAddIllustration: (folder?: string) => void;
  onDeleteIllustration: (illustrationId: string) => void;
  onCreateIllustrationFolder: (name: string) => { ok: boolean; error?: string };
  onRenameIllustrationFolder: (oldName: string, newName: string) => { ok: boolean; error?: string };
  onDeleteIllustrationFolder: (name: string) => void;
  onMoveIllustrationToFolder: (illustrationId: string, folder?: string) => void;
  onReorderIllustration: (
    sourceId: string,
    targetId: string,
    side: 'before' | 'after'
  ) => void;
  onReorderIllustrationFolder: (
    sourceFolder: string,
    targetFolder: string,
    side: 'before' | 'after'
  ) => void;
  onImportFiles: (type: ImportEntityType, files: FileList | File[], targetFolder?: string) => void;
  importNotification: ImportNotification | null;
  onDismissImportNotification: () => void;
  tagCloudItems: TagCloudItem[];
  selectedTags: string[];
  tagMatchMode: TagMatchMode;
  onToggleTag: (tag: string) => void;
  onChangeTagMatchMode: (mode: TagMatchMode) => void;
  onClearTags: () => void;
  onOpenTagManager?: () => void;
  isOverlay?: boolean;
  isVisible?: boolean;
  projectKey?: string;
  onClose?: () => void;
}

function getVisibilityTag(visibility: VisibilityType): string {
  if (visibility === 'adult_only') return 'R18専用';
  if (visibility === 'general_alt') return '一般差替';
  return '共通';
}

function getPlotScopeTag(scope?: PlotScope): string {
  if (scope === 'route') return 'ルート';
  if (scope === 'character') return 'キャラ別';
  if (scope === 'subplot') return '自由';
  return '章';
}

export const LeftTreePane: React.FC<LeftTreePaneProps> = ({
  activeMode,
  ideas,
  ideaFolders,
  characters,
  characterFolders,
  worldSettings,
  worldFolders,
  plots,
  scenes,
  sceneFolders,
  illustrations,
  illustrationFolders,
  selectedItem,
  onSelect,
  onAddIdea,
  onDeleteIdea,
  onCreateIdeaFolder,
  onRenameIdeaFolder,
  onDeleteIdeaFolder,
  onMoveIdeaToFolder,
  onReorderIdea,
  onReorderIdeaFolder,
  onAddScene,
  onDeleteScene,
  onCreateSceneFolder,
  onRenameSceneFolder,
  onDeleteSceneFolder,
  onMoveSceneToFolder,
  onReorderScene,
  onReorderSceneFolder,
  onAddCharacter,
  onRequestDeleteCharacter,
  onCreateCharacterFolder,
  onRenameCharacterFolder,
  onDeleteCharacterFolder,
  onMoveCharacterToFolder,
  onReorderCharacter,
  onReorderCharacterFolder,
  onAddWorldSetting,
  onDeleteWorldSetting,
  onCreateWorldFolder,
  onRenameWorldFolder,
  onDeleteWorldFolder,
  onMoveWorldToFolder,
  onReorderWorld,
  onReorderWorldFolder,
  onAddPlot,
  onDeletePlot,
  onReorderPlot,
  onAddIllustration,
  onDeleteIllustration,
  onCreateIllustrationFolder,
  onRenameIllustrationFolder,
  onDeleteIllustrationFolder,
  onMoveIllustrationToFolder,
  onReorderIllustration,
  onReorderIllustrationFolder,
  onImportFiles,
  importNotification,
  onDismissImportNotification,
  tagCloudItems,
  selectedTags,
  tagMatchMode,
  onToggleTag,
  onChangeTagMatchMode,
  onClearTags,
  onOpenTagManager,
  isOverlay = false,
  isVisible = true,
  projectKey,
  onClose,
}) => {
  const isTagFiltering = selectedTags.length > 0;
  const filteredIdeas = useMemo(
    () =>
      isTagFiltering
        ? ideas.filter((item) => matchesSelectedTags(item.tags, selectedTags, tagMatchMode))
        : ideas,
    [ideas, isTagFiltering, selectedTags, tagMatchMode]
  );
  const filteredWorldSettings = useMemo(
    () =>
      isTagFiltering
        ? worldSettings.filter((w) => matchesSelectedTags(w.tags, selectedTags, tagMatchMode))
        : worldSettings,
    [worldSettings, isTagFiltering, selectedTags, tagMatchMode]
  );
  const filteredScenes = useMemo(
    () =>
      isTagFiltering
        ? scenes.filter((s) => matchesSelectedTags(s.tags, selectedTags, tagMatchMode))
        : scenes,
    [scenes, isTagFiltering, selectedTags, tagMatchMode]
  );
  const filteredIllustrations = useMemo(
    () =>
      isTagFiltering
        ? illustrations.filter((item) => matchesSelectedTags(item.tags, selectedTags, tagMatchMode))
        : illustrations,
    [illustrations, isTagFiltering, selectedTags, tagMatchMode]
  );
  const totalTagMatchedCount =
    filteredIdeas.length +
    filteredWorldSettings.length +
    filteredScenes.length +
    filteredIllustrations.length;

  const initialViewStateRef = useRef(loadLeftPaneViewState(projectKey));
  const [openFolders, setOpenFolders] = useState<LeftPaneOpenFolders>(
    () => initialViewStateRef.current.openFolders
  );
  const [closedIdeaSubfolders, setClosedIdeaSubfolders] = useState<Record<string, boolean>>(
    () => initialViewStateRef.current.closedIdeaSubfolders
  );
  const [closedCharSubfolders, setClosedCharSubfolders] = useState<Record<string, boolean>>(
    () => initialViewStateRef.current.closedCharSubfolders
  );
  const [closedWorldSubfolders, setClosedWorldSubfolders] = useState<Record<string, boolean>>(
    () => initialViewStateRef.current.closedWorldSubfolders
  );
  const [closedSceneSubfolders, setClosedSceneSubfolders] = useState<Record<string, boolean>>(
    () => initialViewStateRef.current.closedSceneSubfolders
  );
  const [closedIllustSubfolders, setClosedIllustSubfolders] = useState<Record<string, boolean>>(
    () => initialViewStateRef.current.closedIllustSubfolders
  );

  const treeScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef<number>(initialViewStateRef.current.scrollTop);
  const isVisibleRef = useRef<boolean>(isVisible);
  isVisibleRef.current = isVisible;
  const isRestoringScrollRef = useRef<boolean>(false);
  const lastLoadedProjectKeyRef = useRef<string | undefined>(projectKey);
  const persistTimerRef = useRef<number | null>(null);
  const latestFolderStateRef = useRef({
    openFolders,
    closedIdeaSubfolders,
    closedCharSubfolders,
    closedWorldSubfolders,
    closedSceneSubfolders,
    closedIllustSubfolders,
  });
  latestFolderStateRef.current = {
    openFolders,
    closedIdeaSubfolders,
    closedCharSubfolders,
    closedWorldSubfolders,
    closedSceneSubfolders,
    closedIllustSubfolders,
  };

  const skipNextPersistRef = useRef<boolean>(!projectKey);

  const schedulePersistLeftState = useCallback(
    (delayMs = 200) => {
      if (!projectKey) return;
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        saveLeftPaneViewState(projectKey, {
          ...latestFolderStateRef.current,
          scrollTop: savedScrollTopRef.current,
        });
      }, delayMs);
    },
    [projectKey]
  );

  // Reload saved folder state & scroll position when switching projects (runs before scroll restore)
  useLayoutEffect(() => {
    if (lastLoadedProjectKeyRef.current === projectKey) return;
    lastLoadedProjectKeyRef.current = projectKey;
    if (!projectKey) return;
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const loaded = loadLeftPaneViewState(projectKey);
    skipNextPersistRef.current = true;
    setOpenFolders(loaded.openFolders);
    setClosedIdeaSubfolders(loaded.closedIdeaSubfolders);
    setClosedCharSubfolders(loaded.closedCharSubfolders);
    setClosedWorldSubfolders(loaded.closedWorldSubfolders);
    setClosedSceneSubfolders(loaded.closedSceneSubfolders);
    setClosedIllustSubfolders(loaded.closedIllustSubfolders);
    savedScrollTopRef.current = loaded.scrollTop;
  }, [projectKey]);

  // Persist folder open/close changes
  useEffect(() => {
    if (!projectKey) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    schedulePersistLeftState(120);
  }, [
    projectKey,
    openFolders,
    closedIdeaSubfolders,
    closedCharSubfolders,
    closedWorldSubfolders,
    closedSceneSubfolders,
    closedIllustSubfolders,
    schedulePersistLeftState,
  ]);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, []);

  // Restore scrollTop whenever the left pane becomes visible or switches project
  useLayoutEffect(() => {
    if (!isVisible) return;
    const el = treeScrollRef.current;
    if (!el) return;
    const targetTop = savedScrollTopRef.current;
    isRestoringScrollRef.current = true;
    el.scrollTop = targetTop;
    const rafId = window.requestAnimationFrame(() => {
      if (treeScrollRef.current && isVisibleRef.current) {
        treeScrollRef.current.scrollTop = savedScrollTopRef.current;
      }
      isRestoringScrollRef.current = false;
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      isRestoringScrollRef.current = false;
    };
  }, [isVisible, projectKey]);

  const handleTreeScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!isVisibleRef.current || isRestoringScrollRef.current) return;
      const el = e.currentTarget;
      if (el.clientHeight === 0) return;
      savedScrollTopRef.current = el.scrollTop;
      schedulePersistLeftState(250);
    },
    [schedulePersistLeftState]
  );

  // Create idea folder inline state
  const [isAddingIdeaFolder, setIsAddingIdeaFolder] = useState(false);
  const [newIdeaFolderName, setNewIdeaFolderName] = useState('');
  const [ideaFolderError, setIdeaFolderError] = useState<string | null>(null);

  // Rename idea folder inline state
  const [renamingIdeaFolder, setRenamingIdeaFolder] = useState<string | null>(null);
  const [ideaRenameDraft, setIdeaRenameDraft] = useState('');
  const [ideaRenameError, setIdeaRenameError] = useState<string | null>(null);

  // Drag & Drop idea across folders and within folder/root order
  const [draggingIdeaId, setDraggingIdeaId] = useState<string | null>(null);
  const [dropTargetIdeaFolder, setDropTargetIdeaFolder] = useState<string | null>(null);
  const [ideaDropTarget, setIdeaDropTarget] = useState<{
    ideaId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop idea folder display order
  const [draggingIdeaFolder, setDraggingIdeaFolder] = useState<string | null>(null);
  const [ideaFolderDropTarget, setIdeaFolderDropTarget] = useState<{
    folder: string;
    side: 'before' | 'after';
  } | null>(null);

  // Create character folder inline state
  const [isAddingCharFolder, setIsAddingCharFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderError, setFolderError] = useState<string | null>(null);

  // Rename character folder inline state
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  // Drag & Drop character across folders and within folder/root order (grip handle only)
  const [draggingCharId, setDraggingCharId] = useState<string | null>(null);
  const [dropTargetFolder, setDropTargetFolder] = useState<string | null>(null);
  const [charDropTarget, setCharDropTarget] = useState<{
    charId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop character folder display order (grip handle only)
  const [draggingCharFolder, setDraggingCharFolder] = useState<string | null>(null);
  const [charFolderDropTarget, setCharFolderDropTarget] = useState<{
    folder: string;
    side: 'before' | 'after';
  } | null>(null);

  // Create scene folder inline state
  const [isAddingSceneFolder, setIsAddingSceneFolder] = useState(false);
  const [newSceneFolderName, setNewSceneFolderName] = useState('');
  const [sceneFolderError, setSceneFolderError] = useState<string | null>(null);

  // Rename scene folder inline state
  const [renamingSceneFolder, setRenamingSceneFolder] = useState<string | null>(null);
  const [sceneRenameDraft, setSceneRenameDraft] = useState('');
  const [sceneRenameError, setSceneRenameError] = useState<string | null>(null);

  // Drag & Drop scene across folders and within folder/root order (grip handle only)
  const [draggingSceneId, setDraggingSceneId] = useState<string | null>(null);
  const [dropTargetSceneFolder, setDropTargetSceneFolder] = useState<string | null>(null);
  const [sceneDropTarget, setSceneDropTarget] = useState<{
    sceneId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop scene folder display order (grip handle only)
  const [draggingSceneFolder, setDraggingSceneFolder] = useState<string | null>(null);
  const [sceneFolderDropTarget, setSceneFolderDropTarget] = useState<{
    folder: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop plot display order (grip handle only)
  const [draggingPlotId, setDraggingPlotId] = useState<string | null>(null);
  const [plotDropTarget, setPlotDropTarget] = useState<{
    plotId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Create world folder inline state
  const [isAddingWorldFolder, setIsAddingWorldFolder] = useState(false);
  const [newWorldFolderName, setNewWorldFolderName] = useState('');
  const [worldFolderError, setWorldFolderError] = useState<string | null>(null);

  // Rename world folder inline state
  const [renamingWorldFolder, setRenamingWorldFolder] = useState<string | null>(null);
  const [worldRenameDraft, setWorldRenameDraft] = useState('');
  const [worldRenameError, setWorldRenameError] = useState<string | null>(null);

  // Drag & Drop world item across folders and within folder/root order (grip handle only)
  const [draggingWorldId, setDraggingWorldId] = useState<string | null>(null);
  const [dropTargetWorldFolder, setDropTargetWorldFolder] = useState<string | null>(null);
  const [worldDropTarget, setWorldDropTarget] = useState<{
    worldId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop world folder display order (grip handle only)
  const [draggingWorldFolder, setDraggingWorldFolder] = useState<string | null>(null);
  const [worldFolderDropTarget, setWorldFolderDropTarget] = useState<{
    folder: string;
    side: 'before' | 'after';
  } | null>(null);

  // Create illustration folder inline state
  const [isAddingIllustFolder, setIsAddingIllustFolder] = useState(false);
  const [newIllustFolderName, setNewIllustFolderName] = useState('');
  const [illustFolderError, setIllustFolderError] = useState<string | null>(null);

  // Rename illustration folder inline state
  const [renamingIllustFolder, setRenamingIllustFolder] = useState<string | null>(null);
  const [illustRenameDraft, setIllustRenameDraft] = useState('');
  const [illustRenameError, setIllustRenameError] = useState<string | null>(null);

  // Drag & Drop illustration across folders and within folder/root order
  const [draggingIllustId, setDraggingIllustId] = useState<string | null>(null);
  const [dropTargetIllustFolder, setDropTargetIllustFolder] = useState<string | null>(null);
  const [illustDropTarget, setIllustDropTarget] = useState<{
    illustId: string;
    side: 'before' | 'after';
  } | null>(null);

  // Drag & Drop illustration folder display order
  const [draggingIllustFolder, setDraggingIllustFolder] = useState<string | null>(null);
  const [illustFolderDropTarget, setIllustFolderDropTarget] = useState<{
    folder: string;
    side: 'before' | 'after';
  } | null>(null);

  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const sceneFileInputRef = useRef<HTMLInputElement>(null);
  const ideaFileInputRef = useRef<HTMLInputElement>(null);
  const illustFileInputRef = useRef<HTMLInputElement>(null);
  const pendingImportTargetRef = useRef<{ type: ImportEntityType; folder?: string }>({
    type: 'character',
  });
  const [externalFileDropTarget, setExternalFileDropTarget] = useState<{
    type: ImportEntityType;
    folder?: string;
  } | null>(null);

  const isAdult = activeMode === 'adult';

  const openImportPicker = (type: ImportEntityType, folder?: string) => {
    pendingImportTargetRef.current = { type, folder };
    if (type === 'scene') {
      sceneFileInputRef.current?.click();
    } else if (type === 'idea') {
      ideaFileInputRef.current?.click();
    } else if (type === 'illustration') {
      illustFileInputRef.current?.click();
    } else {
      jsonFileInputRef.current?.click();
    }
  };

  const isExternalFileDrag = (e: React.DragEvent): boolean => {
    if (
      draggingIdeaId ||
      draggingIdeaFolder ||
      draggingCharId ||
      draggingCharFolder ||
      draggingWorldId ||
      draggingWorldFolder ||
      draggingPlotId ||
      draggingSceneId ||
      draggingSceneFolder ||
      draggingIllustId ||
      draggingIllustFolder
    ) {
      return false;
    }
    return Array.from(e.dataTransfer.types ?? []).includes('Files');
  };

  const isExternalDropActive = (type: ImportEntityType, folder?: string): boolean => {
    if (!externalFileDropTarget) return false;
    return externalFileDropTarget.type === type && externalFileDropTarget.folder === folder;
  };

  const handleExternalDragOver = (
    e: React.DragEvent,
    type: ImportEntityType,
    folder?: string
  ): boolean => {
    if (!isExternalFileDrag(e)) return false;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (
      externalFileDropTarget?.type !== type ||
      externalFileDropTarget?.folder !== folder
    ) {
      setExternalFileDropTarget({ type, folder });
    }
    return true;
  };

  const handleExternalDragLeave = (
    e: React.DragEvent,
    type: ImportEntityType,
    folder?: string
  ) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setExternalFileDropTarget((cur) =>
        cur && cur.type === type && cur.folder === folder ? null : cur
      );
    }
  };

  const handleExternalDrop = (
    e: React.DragEvent,
    type: ImportEntityType,
    folder?: string
  ): boolean => {
    if (!isExternalFileDrag(e)) return false;
    e.preventDefault();
    e.stopPropagation();
    setExternalFileDropTarget(null);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      onImportFiles(type, dropped, folder);
    }
    return true;
  };

  const toggleFolder = (key: keyof typeof openFolders) => {
    setOpenFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleIdeaSubfolder = (folder: string) => {
    setClosedIdeaSubfolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const handleCreateIdeaFolderSubmit = () => {
    const res = onCreateIdeaFolder(newIdeaFolderName);
    if (!res.ok) {
      setIdeaFolderError(res.error ?? 'フォルダを作成できませんでした。');
      return;
    }
    setNewIdeaFolderName('');
    setIdeaFolderError(null);
    setIsAddingIdeaFolder(false);
    setOpenFolders((prev) => ({ ...prev, ideas: true }));
  };

  const handleRenameIdeaFolderSubmit = (oldName: string) => {
    const res = onRenameIdeaFolder(oldName, ideaRenameDraft);
    if (!res.ok) {
      setIdeaRenameError(res.error ?? 'フォルダ名を変更できませんでした。');
      return;
    }
    setRenamingIdeaFolder(null);
    setIdeaRenameDraft('');
    setIdeaRenameError(null);
  };

  const toggleCharSubfolder = (folder: string) => {
    setClosedCharSubfolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const toggleWorldSubfolder = (folder: string) => {
    setClosedWorldSubfolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const toggleSceneSubfolder = (folder: string) => {
    setClosedSceneSubfolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const toggleIllustSubfolder = (folder: string) => {
    setClosedIllustSubfolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const handleCreateIllustFolderSubmit = () => {
    const res = onCreateIllustrationFolder(newIllustFolderName);
    if (!res.ok) {
      setIllustFolderError(res.error ?? 'フォルダを作成できませんでした。');
      return;
    }
    setNewIllustFolderName('');
    setIllustFolderError(null);
    setIsAddingIllustFolder(false);
    setOpenFolders((prev) => ({ ...prev, illustrations: true }));
  };

  const handleRenameIllustFolderSubmit = (oldName: string) => {
    const res = onRenameIllustrationFolder(oldName, illustRenameDraft);
    if (!res.ok) {
      setIllustRenameError(res.error ?? 'フォルダ名を変更できませんでした。');
      return;
    }
    setRenamingIllustFolder(null);
    setIllustRenameDraft('');
    setIllustRenameError(null);
  };

  const handleCreateWorldFolderSubmit = () => {
    const res = onCreateWorldFolder(newWorldFolderName);
    if (!res.ok) {
      setWorldFolderError(res.error ?? 'フォルダを作成できませんでした。');
      return;
    }
    setNewWorldFolderName('');
    setWorldFolderError(null);
    setIsAddingWorldFolder(false);
    setOpenFolders((prev) => ({ ...prev, world: true }));
  };

  const handleRenameWorldFolderSubmit = (oldName: string) => {
    const res = onRenameWorldFolder(oldName, worldRenameDraft);
    if (!res.ok) {
      setWorldRenameError(res.error ?? 'フォルダ名を変更できませんでした。');
      return;
    }
    setRenamingWorldFolder(null);
    setWorldRenameDraft('');
    setWorldRenameError(null);
  };

  const isDimmedInMode = (visibility: VisibilityType) => {
    if (!isAdult && visibility === 'adult_only') return true;
    if (isAdult && visibility === 'general_alt') return true;
    return false;
  };

  const handleCreateFolderSubmit = () => {
    const res = onCreateCharacterFolder(newFolderName);
    if (!res.ok) {
      setFolderError(res.error ?? 'フォルダを作成できませんでした。');
      return;
    }
    setNewFolderName('');
    setFolderError(null);
    setIsAddingCharFolder(false);
    setOpenFolders((prev) => ({ ...prev, characters: true }));
  };

  const handleRenameFolderSubmit = (oldName: string) => {
    const res = onRenameCharacterFolder(oldName, renameDraft);
    if (!res.ok) {
      setRenameError(res.error ?? 'フォルダ名を変更できませんでした。');
      return;
    }
    setRenamingFolder(null);
    setRenameDraft('');
    setRenameError(null);
  };

  const handleCreateSceneFolderSubmit = () => {
    const res = onCreateSceneFolder(newSceneFolderName);
    if (!res.ok) {
      setSceneFolderError(res.error ?? 'フォルダを作成できませんでした。');
      return;
    }
    setNewSceneFolderName('');
    setSceneFolderError(null);
    setIsAddingSceneFolder(false);
    setOpenFolders((prev) => ({ ...prev, scenes: true }));
  };

  const handleRenameSceneFolderSubmit = (oldName: string) => {
    const res = onRenameSceneFolder(oldName, sceneRenameDraft);
    if (!res.ok) {
      setSceneRenameError(res.error ?? 'フォルダ名を変更できませんでした。');
      return;
    }
    setRenamingSceneFolder(null);
    setSceneRenameDraft('');
    setSceneRenameError(null);
  };

  const rootScenes = filteredScenes.filter((s) => !s.folder);
  const linkedPlotsBySceneFolder = useMemo(() => {
    const map = new Map<string, PlotData[]>();
    for (const p of plots) {
      if (!p.linkedSceneFolder) continue;
      const list = map.get(p.linkedSceneFolder) ?? [];
      list.push(p);
      map.set(p.linkedSceneFolder, list);
    }
    return map;
  }, [plots]);

  const canDragScene = !isTagFiltering && (scenes.length > 1 || sceneFolders.length > 0);

  const renderSceneRow = (scene: SceneData) => {
    const active = selectedItem.type === 'scene' && selectedItem.id === scene.sceneId;
    const dimmed = isDimmedInMode(scene.visibility);
    const isDragging = draggingSceneId === scene.sceneId;
    const isSceneDropHere = sceneDropTarget?.sceneId === scene.sceneId && !isDragging;
    const sceneDropSide = isSceneDropHere ? sceneDropTarget.side : null;

    return (
      <div
        key={scene.sceneId}
        data-scene-row={scene.sceneId}
        onDragOver={(e) => {
          const isSceneDrag =
            Boolean(draggingSceneId) || e.dataTransfer.types.includes('text/scene-id');
          if (!isSceneDrag) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetSceneFolder !== null) setDropTargetSceneFolder(null);

          if (draggingSceneId === scene.sceneId) {
            if (sceneDropTarget?.sceneId === scene.sceneId) {
              setSceneDropTarget(null);
            }
            return;
          }

          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

          if (
            sceneDropTarget?.sceneId !== scene.sceneId ||
            sceneDropTarget.side !== side
          ) {
            setSceneDropTarget({ sceneId: scene.sceneId, side });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (sceneDropTarget?.sceneId === scene.sceneId) {
              setSceneDropTarget(null);
            }
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingSceneId || e.dataTransfer.getData('text/scene-id');
          if (!sourceId) return;
          e.preventDefault();
          e.stopPropagation();

          if (sourceId !== scene.sceneId) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              sceneDropTarget?.sceneId === scene.sceneId
                ? sceneDropTarget.side
                : e.clientY < rect.top + rect.height / 2
                  ? 'before'
                  : 'after';
            onReorderScene(sourceId, scene.sceneId, side);
          }
          setDraggingSceneId(null);
          setSceneDropTarget(null);
          setDropTargetSceneFolder(null);
        }}
        className={`relative group flex items-center justify-between rounded transition-opacity duration-150 ${
          isDragging ? 'opacity-45' : dimmed ? 'opacity-45' : 'opacity-100'
        } ${
          active
            ? isAdult
              ? 'bg-rose-100/80 text-rose-900 font-medium'
              : 'bg-slate-200/80 text-slate-900 font-medium'
            : 'text-slate-700 hover:bg-slate-200/50'
        }`}
      >
        {isSceneDropHere && sceneDropSide && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
              isAdult ? 'bg-rose-600' : 'bg-slate-800'
            } ${sceneDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
          />
        )}

        {canDragScene && (
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              const row = e.currentTarget.closest('[data-scene-row]') as HTMLElement | null;
              if (row && e.dataTransfer.setDragImage) {
                e.dataTransfer.setDragImage(row, 16, 16);
              }
              setDraggingSceneId(scene.sceneId);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/scene-id', scene.sceneId);
            }}
            onDragEnd={() => {
              setDraggingSceneId(null);
              setSceneDropTarget(null);
              setDropTargetSceneFolder(null);
            }}
            title="ドラッグして並び替え・フォルダ移動"
            className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect({ type: 'scene', id: scene.sceneId })}
          className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left ${
            canDragScene ? 'pl-1' : 'pl-2'
          }`}
        >
          <FileText
            className={`h-3.5 w-3.5 shrink-0 ${
              scene.visibility === 'adult_only'
                ? 'text-rose-500'
                : scene.visibility === 'general_alt'
                  ? 'text-slate-500'
                  : 'text-slate-400'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate leading-snug">{scene.title}</div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              {scene.format === 'manga' && (
                <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0 text-[9px] font-semibold text-slate-700">
                  漫画
                </span>
              )}
              <span className="font-code truncate">{getSceneFilename(scene)}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`shrink-0 ${
                  scene.visibility === 'adult_only'
                    ? 'text-rose-600'
                    : scene.visibility === 'general_alt'
                      ? 'text-slate-500'
                      : ''
                }`}
              >
                {getVisibilityTag(scene.visibility)}
              </span>
            </div>
          </div>
        </button>

        {scenes.length > 1 && (
          <button
            type="button"
            onClick={() => onDeleteScene(scene.sceneId)}
            title="このシーンを削除"
            className="mr-1 hidden rounded p-1 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600 group-hover:block"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const rootCharacters = characters.filter((c) => !c.folder);
  const canDragCharacter = characters.length > 1 || characterFolders.length > 0;

  const renderCharacterRow = (char: CharacterData) => {
    const active = selectedItem.type === 'character' && selectedItem.id === char.id;
    const isDragging = draggingCharId === char.id;
    const isCharDropHere = charDropTarget?.charId === char.id && !isDragging;
    const charDropSide = isCharDropHere ? charDropTarget.side : null;

    return (
      <div
        key={char.id}
        data-character-row={char.id}
        onDragOver={(e) => {
          const isCharDrag =
            Boolean(draggingCharId) || e.dataTransfer.types.includes('text/character-id');
          if (!isCharDrag) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetFolder !== null) setDropTargetFolder(null);

          if (draggingCharId === char.id) {
            if (charDropTarget?.charId === char.id) {
              setCharDropTarget(null);
            }
            return;
          }

          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

          if (charDropTarget?.charId !== char.id || charDropTarget.side !== side) {
            setCharDropTarget({ charId: char.id, side });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (charDropTarget?.charId === char.id) {
              setCharDropTarget(null);
            }
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingCharId || e.dataTransfer.getData('text/character-id');
          if (!sourceId) return;
          e.preventDefault();
          e.stopPropagation();

          if (sourceId !== char.id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              charDropTarget?.charId === char.id
                ? charDropTarget.side
                : e.clientY < rect.top + rect.height / 2
                  ? 'before'
                  : 'after';
            onReorderCharacter(sourceId, char.id, side);
          }
          setDraggingCharId(null);
          setCharDropTarget(null);
          setDropTargetFolder(null);
        }}
        className={`relative group flex items-center justify-between rounded transition-colors ${
          isDragging ? 'opacity-45' : ''
        } ${
          active
            ? isAdult
              ? 'bg-rose-100/80 text-rose-900 font-medium'
              : 'bg-slate-200/80 text-slate-900 font-medium'
            : 'text-slate-700 hover:bg-slate-200/50'
        }`}
      >
        {isCharDropHere && charDropSide && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
              isAdult ? 'bg-rose-600' : 'bg-slate-800'
            } ${charDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
          />
        )}

        {canDragCharacter && (
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              const row = e.currentTarget.closest('[data-character-row]') as HTMLElement | null;
              if (row && e.dataTransfer.setDragImage) {
                e.dataTransfer.setDragImage(row, 16, 14);
              }
              setDraggingCharId(char.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/character-id', char.id);
            }}
            onDragEnd={() => {
              setDraggingCharId(null);
              setCharDropTarget(null);
              setDropTargetFolder(null);
            }}
            title="ドラッグして並び替え・フォルダ移動"
            className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect({ type: 'character', id: char.id })}
          className={`flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 pr-1.5 text-left ${
            canDragCharacter ? 'pl-1' : 'pl-2'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{char.common.name}</span>
          </span>
          <span className="font-code text-[10px] text-slate-400 shrink-0 truncate max-w-[74px] group-hover:hidden">
            {getCharacterFilename(char)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onRequestDeleteCharacter(char.id)}
          title="このキャラクターを削除"
          className="mr-1 hidden rounded p-1 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600 group-hover:block shrink-0"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  const rootWorldSettings = filteredWorldSettings.filter((w) => !w.folder);
  const canDragWorld = !isTagFiltering && (worldSettings.length > 1 || worldFolders.length > 0);

  const renderWorldRow = (item: WorldSettingData) => {
    const active = selectedItem.type === 'world' && selectedItem.id === item.id;
    const isDragging = draggingWorldId === item.id;
    const isWorldDropHere = worldDropTarget?.worldId === item.id && !isDragging;
    const worldDropSide = isWorldDropHere ? worldDropTarget.side : null;

    return (
      <div
        key={item.id}
        data-world-row={item.id}
        onDragOver={(e) => {
          const isWorldDrag =
            Boolean(draggingWorldId) || e.dataTransfer.types.includes('text/world-id');
          if (!isWorldDrag) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetWorldFolder !== null) setDropTargetWorldFolder(null);

          if (draggingWorldId === item.id) {
            if (worldDropTarget?.worldId === item.id) {
              setWorldDropTarget(null);
            }
            return;
          }

          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

          if (worldDropTarget?.worldId !== item.id || worldDropTarget.side !== side) {
            setWorldDropTarget({ worldId: item.id, side });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (worldDropTarget?.worldId === item.id) {
              setWorldDropTarget(null);
            }
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingWorldId || e.dataTransfer.getData('text/world-id');
          if (!sourceId) return;
          e.preventDefault();
          e.stopPropagation();

          if (sourceId !== item.id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              worldDropTarget?.worldId === item.id
                ? worldDropTarget.side
                : e.clientY < rect.top + rect.height / 2
                  ? 'before'
                  : 'after';
            onReorderWorld(sourceId, item.id, side);
          }
          setDraggingWorldId(null);
          setWorldDropTarget(null);
          setDropTargetWorldFolder(null);
        }}
        className={`relative group flex items-center justify-between rounded transition-colors ${
          isDragging ? 'opacity-45' : ''
        } ${
          active
            ? isAdult
              ? 'bg-rose-100/80 text-rose-900 font-medium'
              : 'bg-slate-200/80 text-slate-900 font-medium'
            : 'text-slate-700 hover:bg-slate-200/50'
        }`}
      >
        {isWorldDropHere && worldDropSide && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
              isAdult ? 'bg-rose-600' : 'bg-slate-800'
            } ${worldDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
          />
        )}

        {canDragWorld && (
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              const row = e.currentTarget.closest('[data-world-row]') as HTMLElement | null;
              if (row && e.dataTransfer.setDragImage) {
                e.dataTransfer.setDragImage(row, 16, 14);
              }
              setDraggingWorldId(item.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/world-id', item.id);
            }}
            onDragEnd={() => {
              setDraggingWorldId(null);
              setWorldDropTarget(null);
              setDropTargetWorldFolder(null);
            }}
            title="ドラッグして並び替え・フォルダ移動"
            className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect({ type: 'world', id: item.id })}
          className={`flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 pr-1.5 text-left ${
            canDragWorld ? 'pl-1' : 'pl-2'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{item.name || item.id}</span>
          </span>
          <span className="font-code text-[10px] text-slate-400 shrink-0 truncate max-w-[74px] group-hover:hidden">
            {getWorldFilename(item)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onDeleteWorldSetting(item.id)}
          title="この世界観設定を削除"
          className="mr-1 hidden rounded p-1 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600 group-hover:block shrink-0"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  const rootIdeas = filteredIdeas.filter((item) => !item.folder || !ideaFolders.includes(item.folder));
  const canDragIdea = !isTagFiltering && (ideas.length > 1 || ideaFolders.length > 0);

  const renderIdeaRow = (idea: IdeaNoteData) => {
    const active = selectedItem.type === 'idea' && selectedItem.id === idea.id;
    const isDragging = draggingIdeaId === idea.id;
    const isIdeaDropHere = ideaDropTarget?.ideaId === idea.id && !isDragging;
    const ideaDropSide = isIdeaDropHere ? ideaDropTarget.side : null;
    const statusMeta = IDEA_STATUS_META[idea.status ?? 'spark'];

    return (
      <div
        key={idea.id}
        data-idea-row
        onDragOver={(e) => {
          const isIdeaDrag =
            Boolean(draggingIdeaId) || e.dataTransfer.types.includes('text/idea-id');
          if (!isIdeaDrag) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetIdeaFolder !== null) setDropTargetIdeaFolder(null);
          if (draggingIdeaId === idea.id) {
            if (ideaDropTarget?.ideaId === idea.id) {
              setIdeaDropTarget(null);
            }
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
          if (ideaDropTarget?.ideaId !== idea.id || ideaDropTarget.side !== side) {
            setIdeaDropTarget({ ideaId: idea.id, side });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (ideaDropTarget?.ideaId === idea.id) {
              setIdeaDropTarget(null);
            }
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingIdeaId || e.dataTransfer.getData('text/idea-id');
          if (!sourceId) return;
          e.preventDefault();
          e.stopPropagation();
          if (sourceId !== idea.id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              ideaDropTarget?.ideaId === idea.id
                ? ideaDropTarget.side
                : e.clientY < rect.top + rect.height / 2
                  ? 'before'
                  : 'after';
            onReorderIdea(sourceId, idea.id, side);
          }
          setDraggingIdeaId(null);
          setIdeaDropTarget(null);
          setDropTargetIdeaFolder(null);
        }}
        className={`relative group flex items-center justify-between rounded transition-colors ${
          isDragging ? 'opacity-45' : ''
        } ${
          active
            ? isAdult
              ? 'bg-rose-100/80 text-rose-900 font-medium'
              : 'bg-amber-100/80 text-slate-900 font-medium'
            : 'text-slate-700 hover:bg-slate-200/50'
        }`}
      >
        {isIdeaDropHere && ideaDropSide && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
              isAdult ? 'bg-rose-600' : 'bg-amber-600'
            } ${ideaDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
          />
        )}

        {canDragIdea && (
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              const row = e.currentTarget.closest('[data-idea-row]') as HTMLElement | null;
              if (row && e.dataTransfer.setDragImage) {
                e.dataTransfer.setDragImage(row, 16, 14);
              }
              setDraggingIdeaId(idea.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/idea-id', idea.id);
            }}
            onDragEnd={() => {
              setDraggingIdeaId(null);
              setIdeaDropTarget(null);
              setDropTargetIdeaFolder(null);
            }}
            title="ドラッグして並び替え・フォルダ移動"
            className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect({ type: 'idea', id: idea.id })}
          className={`flex min-w-0 flex-1 items-center justify-between gap-1.5 py-1.5 pr-1.5 text-left ${
            canDragIdea ? 'pl-1' : 'pl-2'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <span
              title={statusMeta.label}
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
            />
            {idea.kind === 'illustration' && (
              <span title="イラスト案" className="inline-flex shrink-0">
                <Palette className="h-3 w-3 text-violet-500" />
              </span>
            )}
            <span className="truncate">{idea.title || '無題のアイディア'}</span>
          </span>
          <span className="font-code text-[10px] text-slate-400 shrink-0 truncate max-w-[68px] group-hover:hidden">
            {getIdeaFilename(idea)}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteIdea(idea.id);
          }}
          title="このアイディアメモを削除"
          aria-label={`「${idea.title}」を削除`}
          className="mr-1 hidden shrink-0 rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 group-hover:flex"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  const rootIllustrations = filteredIllustrations.filter((item) => !item.folder);
  const canDragIllustration =
    !isTagFiltering && (illustrations.length > 1 || illustrationFolders.length > 0);
  const doneIllustrationCount = useMemo(
    () => illustrations.filter((item) => item.status === 'done').length,
    [illustrations]
  );

  const renderIllustrationRow = (item: IllustrationAssetData) => {
    const active = selectedItem.type === 'illustration' && selectedItem.id === item.id;
    const dimmed = isDimmedInMode(item.visibility);
    const isDragging = draggingIllustId === item.id;
    const isIllustDropHere = illustDropTarget?.illustId === item.id && !isDragging;
    const illustDropSide = isIllustDropHere ? illustDropTarget.side : null;
    const statusMeta = ILLUSTRATION_ASSET_STATUS_META[item.status] ?? ILLUSTRATION_ASSET_STATUS_META.todo;
    const imageCount = (item.images ?? []).length;

    return (
      <div
        key={item.id}
        data-illust-row={item.id}
        onDragOver={(e) => {
          const isIllustDrag =
            Boolean(draggingIllustId) || e.dataTransfer.types.includes('text/illust-id');
          if (!isIllustDrag) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetIllustFolder !== null) setDropTargetIllustFolder(null);
          if (draggingIllustId === item.id) {
            if (illustDropTarget?.illustId === item.id) setIllustDropTarget(null);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          const side: 'before' | 'after' =
            e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
          if (illustDropTarget?.illustId !== item.id || illustDropTarget.side !== side) {
            setIllustDropTarget({ illustId: item.id, side });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            if (illustDropTarget?.illustId === item.id) {
              setIllustDropTarget(null);
            }
          }
        }}
        onDrop={(e) => {
          const sourceId = draggingIllustId || e.dataTransfer.getData('text/illust-id');
          if (!sourceId) return;
          e.preventDefault();
          e.stopPropagation();
          if (sourceId !== item.id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const side: 'before' | 'after' =
              illustDropTarget?.illustId === item.id
                ? illustDropTarget.side
                : e.clientY < rect.top + rect.height / 2
                  ? 'before'
                  : 'after';
            onReorderIllustration(sourceId, item.id, side);
          }
          setDraggingIllustId(null);
          setIllustDropTarget(null);
          setDropTargetIllustFolder(null);
        }}
        className={`relative group flex items-center justify-between rounded transition-opacity duration-150 ${
          isDragging ? 'opacity-45' : dimmed ? 'opacity-45' : 'opacity-100'
        } ${
          active
            ? isAdult
              ? 'bg-rose-100/80 text-rose-900 font-medium'
              : 'bg-slate-200/80 text-slate-900 font-medium'
            : 'text-slate-700 hover:bg-slate-200/50'
        }`}
      >
        {isIllustDropHere && illustDropSide && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
              isAdult ? 'bg-rose-600' : 'bg-slate-800'
            } ${illustDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
          />
        )}

        {canDragIllustration && (
          <span
            draggable
            onDragStart={(e) => {
              e.stopPropagation();
              const row = e.currentTarget.closest('[data-illust-row]') as HTMLElement | null;
              if (row && e.dataTransfer.setDragImage) {
                e.dataTransfer.setDragImage(row, 16, 14);
              }
              setDraggingIllustId(item.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/illust-id', item.id);
            }}
            onDragEnd={() => {
              setDraggingIllustId(null);
              setIllustDropTarget(null);
              setDropTargetIllustFolder(null);
            }}
            title="ドラッグして並び替え・フォルダ移動"
            className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}

        <button
          type="button"
          onClick={() => onSelect({ type: 'illustration', id: item.id })}
          className={`flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-1.5 text-left ${
            canDragIllustration ? 'pl-1' : 'pl-2'
          }`}
        >
          <span
            title={statusMeta.label}
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate leading-snug">{item.title || '無題のイラスト'}</div>
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <span className="truncate">{statusMeta.label}</span>
              {imageCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-code tabular-nums shrink-0">{imageCount}枚</span>
                </>
              )}
              {item.visibility !== 'common' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`shrink-0 ${
                      item.visibility === 'adult_only' ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  >
                    {getVisibilityTag(item.visibility)}
                  </span>
                </>
              )}
            </div>
          </div>
          <span className="font-code text-[10px] text-slate-400 shrink-0 truncate max-w-[56px] group-hover:hidden">
            {getIllustrationFilename(item).replace(/\.json$/i, '')}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteIllustration(item.id);
          }}
          title="このイラスト項目を削除"
          aria-label={`「${item.title}」を削除`}
          className="mr-1 hidden shrink-0 rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 group-hover:flex"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-r border-slate-200 select-none ${
        isOverlay
          ? 'w-[min(85vw,18rem)] bg-slate-50 pt-safe pb-safe pl-safe shadow-xl'
          : 'w-60 xl:w-64 bg-slate-50/70'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
        <span className="text-xs font-semibold text-slate-700">プロジェクト構成</span>
        <div className="flex items-center gap-1.5">
          <span className="font-code text-[11px] text-slate-400 tabular-nums">
            {ideas.length +
              characters.length +
              worldSettings.length +
              plots.length +
              scenes.length +
              illustrations.length}{' '}
            files
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="左パネルを閉じる"
              aria-label="左パネルを閉じる"
              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Cross-section Tag Cloud Filter (Placement Option C + Target Option ② + Options 1 & 2) */}
      {(tagCloudItems.length > 0 || isTagFiltering) && (
        <TagCloud
          items={tagCloudItems}
          selectedTags={selectedTags}
          matchMode={tagMatchMode}
          onToggleTag={onToggleTag}
          onChangeMatchMode={onChangeTagMatchMode}
          onClear={onClearTags}
          activeMode={activeMode}
          maxVisible={12}
          collapsible
          defaultOpen
          totalMatchedCount={totalTagMatchedCount}
          onOpenTagManager={onOpenTagManager}
        />
      )}

      {/* Hidden file inputs for existing-file imports */}
      <input
        ref={jsonFileInputRef}
        type="file"
        accept=".json,application/json"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            const { type, folder } = pendingImportTargetRef.current;
            onImportFiles(type, files, folder);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={sceneFileInputRef}
        type="file"
        accept=".md,.txt,.json,text/markdown,text/plain,application/json"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            const { folder } = pendingImportTargetRef.current;
            onImportFiles('scene', files, folder);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={ideaFileInputRef}
        type="file"
        accept=".md,.txt,.json,text/markdown,text/plain,application/json"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            const { folder } = pendingImportTargetRef.current;
            onImportFiles('idea', files, folder);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={illustFileInputRef}
        type="file"
        accept=".json,application/json,image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            const { folder } = pendingImportTargetRef.current;
            onImportFiles('illustration', files, folder);
          }
          e.target.value = '';
        }}
      />

      {/* Import Result Notification Banner (Option 3) */}
      {importNotification && (
        <div
          role="status"
          className={`mx-2 mt-2 rounded-md border px-2.5 py-2 text-[11px] leading-snug ${
            importNotification.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800'
              : importNotification.kind === 'partial'
                ? 'border-amber-200 bg-amber-50/90 text-amber-900'
                : 'border-rose-200 bg-rose-50/90 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-1.5">
            {importNotification.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  importNotification.kind === 'partial' ? 'text-amber-600' : 'text-rose-600'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{importNotification.message}</p>
              {importNotification.details && importNotification.details.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[10px] opacity-90">
                  {importNotification.details.slice(0, 3).map((d, idx) => (
                    <li key={idx} className="break-words">
                      ・{d}
                    </li>
                  ))}
                  {importNotification.details.length > 3 && (
                    <li>ほか {importNotification.details.length - 3} 件</li>
                  )}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={onDismissImportNotification}
              aria-label="通知を閉じる"
              className="rounded p-0.5 opacity-60 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={treeScrollRef}
        onScroll={handleTreeScroll}
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3 text-xs"
      >
        {isTagFiltering && totalTagMatchedCount === 0 && (
          <div className="rounded-md border border-slate-200 bg-white px-3 py-4 text-center">
            <p className="text-[11px] font-medium text-slate-700">
              一致する項目がありません
            </p>
            <p className="mt-1 text-[10px] text-slate-500">
              選択中のタグ条件（{tagMatchMode.toUpperCase()}）に該当するファイルはありません。
            </p>
            <button
              type="button"
              onClick={onClearTags}
              className="mt-2.5 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              絞り込みを解除
            </button>
          </div>
        )}

        {/* ideas/ (Placement Option A: Top of project tree) */}
        {(!isTagFiltering || filteredIdeas.length > 0) && (
        <div
          onDragOver={(e) => {
            handleExternalDragOver(e, 'idea', undefined);
          }}
          onDragLeave={(e) => handleExternalDragLeave(e, 'idea', undefined)}
          onDrop={(e) => {
            handleExternalDrop(e, 'idea', undefined);
          }}
          className={`rounded-md transition-colors ${
            isExternalDropActive('idea', undefined)
              ? isAdult
                ? 'bg-rose-50/80 ring-1 ring-dashed ring-rose-400'
                : 'bg-amber-50/80 ring-1 ring-dashed ring-amber-400'
              : ''
          }`}
        >
          <div
            onDragOver={(e) => {
              const isIdeaDrag =
                Boolean(draggingIdeaId) || e.dataTransfer.types.includes('text/idea-id');
              if (!isIdeaDrag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (ideaDropTarget !== null) setIdeaDropTarget(null);
              if (dropTargetIdeaFolder !== '__root__') setDropTargetIdeaFolder('__root__');
            }}
            onDragLeave={() => {
              if (dropTargetIdeaFolder === '__root__') setDropTargetIdeaFolder(null);
            }}
            onDrop={(e) => {
              const ideaId = draggingIdeaId || e.dataTransfer.getData('text/idea-id');
              if (!ideaId) return;
              e.preventDefault();
              onMoveIdeaToFolder(ideaId, undefined);
              setDraggingIdeaId(null);
              setIdeaDropTarget(null);
              setDropTargetIdeaFolder(null);
            }}
            className={`flex items-center justify-between rounded px-1.5 py-1 text-slate-600 transition-colors ${
              dropTargetIdeaFolder === '__root__'
                ? isAdult
                  ? 'bg-rose-100/70 ring-1 ring-rose-400'
                  : 'bg-amber-100/80 ring-1 ring-amber-400'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleFolder('ideas')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900"
            >
              {openFolders.ideas ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
              <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
              <span className="font-code text-[11px]">ideas/</span>
              <span className="text-[10px] font-normal text-slate-400">アイディア</span>
              {isTagFiltering && (
                <span className="rounded bg-slate-200/80 px-1 py-0.2 font-code text-[10px] font-semibold text-slate-700 tabular-nums">
                  {filteredIdeas.length}
                </span>
              )}
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, ideas: true }));
                  setIsAddingIdeaFolder((v) => !v);
                  setIdeaFolderError(null);
                  setNewIdeaFolderName('');
                }}
                title="アイディアフォルダを追加（例: キャラ案・展開メモ）"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, ideas: true }));
                  openImportPicker('idea', undefined);
                }}
                title="既存ファイル(.md / .txt / .images.json)からアイディアを読み込み"
                aria-label="既存ファイルからアイディアを読み込み"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, ideas: true }));
                  onAddIdea(undefined, 'illustration');
                }}
                title="新しいイラスト案を追加"
                aria-label="新しいイラスト案を追加"
                className="rounded p-1 text-violet-500 hover:bg-violet-100/70 hover:text-violet-700"
              >
                <Palette className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, ideas: true }));
                  onAddIdea(undefined, 'note');
                }}
                title="新しいアイディアメモを追加"
                aria-label="新しいアイディアメモを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isExternalDropActive('idea', undefined) && (
            <div className="mx-1.5 my-1 rounded border border-dashed border-amber-300 bg-white/90 px-2 py-1 text-center text-[10px] font-medium text-amber-800">
              ここに .md / .txt をドロップして読み込み
            </div>
          )}

          {(isTagFiltering || openFolders.ideas) && (
            <div className="mt-0.5 space-y-1 pl-3">
              {isAddingIdeaFolder && (
                <div className="mb-1.5 rounded border border-slate-200 bg-white p-1.5 space-y-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newIdeaFolderName}
                      onChange={(e) => {
                        setNewIdeaFolderName(e.target.value);
                        setIdeaFolderError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          handleCreateIdeaFolderSubmit();
                        }
                        if (e.key === 'Escape') {
                          setIsAddingIdeaFolder(false);
                          setIdeaFolderError(null);
                        }
                      }}
                      placeholder="フォルダ名（例: 展開案・セリフ断片）"
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateIdeaFolderSubmit}
                      title="作成"
                      className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900 shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingIdeaFolder(false);
                        setIdeaFolderError(null);
                      }}
                      title="キャンセル"
                      className="rounded border border-slate-200 p-1 text-slate-400 hover:bg-slate-100 shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {ideaFolderError && (
                    <p className="text-[10px] font-medium text-rose-600">{ideaFolderError}</p>
                  )}
                </div>
              )}

              {/* Idea Subfolders */}
              {ideaFolders.map((folder) => {
                const itemsInFolder = filteredIdeas.filter((item) => item.folder === folder);
                if (isTagFiltering && itemsInFolder.length === 0) return null;
                const isSubOpen = isTagFiltering || !closedIdeaSubfolders[folder];
                const isRenaming = renamingIdeaFolder === folder;
                const isDropHere = dropTargetIdeaFolder === folder;
                const isFolderDragging = draggingIdeaFolder === folder;
                const isFolderDropHere =
                  ideaFolderDropTarget?.folder === folder && !isFolderDragging;
                const folderDropSide = isFolderDropHere ? ideaFolderDropTarget.side : null;

                return (
                  <div
                    key={folder}
                    onDragOver={(e) => {
                      const isFolderDrag =
                        Boolean(draggingIdeaFolder) ||
                        e.dataTransfer.types.includes('text/idea-folder');
                      if (isFolderDrag) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (draggingIdeaFolder === folder) {
                          if (ideaFolderDropTarget?.folder === folder) {
                            setIdeaFolderDropTarget(null);
                          }
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        if (
                          ideaFolderDropTarget?.folder !== folder ||
                          ideaFolderDropTarget.side !== side
                        ) {
                          setIdeaFolderDropTarget({ folder, side });
                        }
                        return;
                      }

                      if (handleExternalDragOver(e, 'idea', folder)) {
                        return;
                      }

                      const isIdeaDrag =
                        Boolean(draggingIdeaId) || e.dataTransfer.types.includes('text/idea-id');
                      if (!isIdeaDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (ideaDropTarget !== null) setIdeaDropTarget(null);
                      if (dropTargetIdeaFolder !== folder) setDropTargetIdeaFolder(folder);
                    }}
                    onDragLeave={(e) => {
                      handleExternalDragLeave(e, 'idea', folder);
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dropTargetIdeaFolder === folder) setDropTargetIdeaFolder(null);
                        if (ideaFolderDropTarget?.folder === folder) {
                          setIdeaFolderDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      const sourceFolder =
                        draggingIdeaFolder || e.dataTransfer.getData('text/idea-folder');
                      if (sourceFolder) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sourceFolder !== folder) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const side: 'before' | 'after' =
                            ideaFolderDropTarget?.folder === folder
                              ? ideaFolderDropTarget.side
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          onReorderIdeaFolder(sourceFolder, folder, side);
                        }
                        setDraggingIdeaFolder(null);
                        setIdeaFolderDropTarget(null);
                        return;
                      }

                      if (handleExternalDrop(e, 'idea', folder)) {
                        return;
                      }

                      const ideaId = draggingIdeaId || e.dataTransfer.getData('text/idea-id');
                      if (!ideaId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveIdeaToFolder(ideaId, folder);
                      setDraggingIdeaId(null);
                      setIdeaDropTarget(null);
                      setDropTargetIdeaFolder(null);
                    }}
                    className={`relative rounded-md transition-colors ${
                      isFolderDragging ? 'opacity-45' : ''
                    } ${
                      isExternalDropActive('idea', folder)
                        ? isAdult
                          ? 'bg-rose-50/90 ring-1 ring-dashed ring-rose-400'
                          : 'bg-amber-50/90 ring-1 ring-dashed ring-amber-400'
                        : isDropHere
                          ? isAdult
                            ? 'bg-rose-100/70 ring-1 ring-rose-400'
                            : 'bg-amber-100/70 ring-1 ring-amber-400'
                          : ''
                    }`}
                  >
                    {isFolderDropHere && folderDropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-amber-600'
                        } ${folderDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {isRenaming ? (
                      <div className="rounded border border-slate-200 bg-white p-1 space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={ideaRenameDraft}
                            onChange={(e) => {
                              setIdeaRenameDraft(e.target.value);
                              setIdeaRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                handleRenameIdeaFolderSubmit(folder);
                              }
                              if (e.key === 'Escape') {
                                setRenamingIdeaFolder(null);
                                setIdeaRenameError(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-900 focus:border-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameIdeaFolderSubmit(folder)}
                            className="rounded bg-slate-800 p-0.5 text-white hover:bg-slate-900"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIdeaFolder(null);
                              setIdeaRenameError(null);
                            }}
                            className="rounded border border-slate-200 p-0.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {ideaRenameError && (
                          <p className="text-[10px] font-medium text-rose-600">
                            {ideaRenameError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        data-idea-folder-row
                        className="group flex items-center justify-between rounded px-1 py-1 text-slate-600 hover:bg-slate-200/50"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          {ideaFolders.length > 1 && (
                            <span
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                const row = e.currentTarget.closest(
                                  '[data-idea-folder-row]'
                                ) as HTMLElement | null;
                                if (row && e.dataTransfer.setDragImage) {
                                  e.dataTransfer.setDragImage(row, 16, 12);
                                }
                                setDraggingIdeaFolder(folder);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/idea-folder', folder);
                              }}
                              onDragEnd={() => {
                                setDraggingIdeaFolder(null);
                                setIdeaFolderDropTarget(null);
                              }}
                              title="ドラッグしてフォルダの順番を並び替え"
                              className="flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                            >
                              <GripVertical className="h-3 w-3" />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleIdeaSubfolder(folder)}
                            className="flex min-w-0 flex-1 items-center gap-1 text-left font-medium hover:text-slate-900"
                          >
                            {isSubOpen ? (
                              <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                            )}
                            <Folder className="h-3 w-3 shrink-0 text-amber-500/80" />
                            <span className="truncate text-[11px]">{folder}</span>
                            <span className="font-code text-[10px] text-slate-400 tabular-nums shrink-0">
                              ({itemsInFolder.length})
                            </span>
                          </button>
                        </div>
                        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => {
                              setClosedIdeaSubfolders((prev) => ({ ...prev, [folder]: false }));
                              openImportPicker('idea', folder);
                            }}
                            title={`「${folder}」に既存ファイル(.md / .txt / .images.json)を読み込み`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <FileUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClosedIdeaSubfolders((prev) => ({ ...prev, [folder]: false }));
                              onAddIdea(folder, 'illustration');
                            }}
                            title={`「${folder}」にイラスト案を追加`}
                            className="rounded p-0.5 text-violet-500 hover:bg-violet-100 hover:text-violet-700"
                          >
                            <Palette className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClosedIdeaSubfolders((prev) => ({ ...prev, [folder]: false }));
                              onAddIdea(folder, 'note');
                            }}
                            title={`「${folder}」にアイディアを追加`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIdeaFolder(folder);
                              setIdeaRenameDraft(folder);
                              setIdeaRenameError(null);
                            }}
                            title="フォルダ名を変更"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIdeaFolder(folder)}
                            title="フォルダを削除（中のアイディアは直下へ移動）"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isSubOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        {itemsInFolder.length > 0 ? (
                          itemsInFolder.map(renderIdeaRow)
                        ) : (
                          <div className="px-2 py-1 text-[10px] text-slate-400">
                            空のフォルダ（ドラッグして移動）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Root / Uncategorized Ideas */}
              <div
                onDragOver={(e) => {
                  const isIdeaDrag =
                    Boolean(draggingIdeaId) || e.dataTransfer.types.includes('text/idea-id');
                  if (!isIdeaDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetIdeaFolder !== '__root__') {
                    setDropTargetIdeaFolder('__root__');
                  }
                }}
                onDrop={(e) => {
                  const ideaId = draggingIdeaId || e.dataTransfer.getData('text/idea-id');
                  if (!ideaId) return;
                  e.preventDefault();
                  onMoveIdeaToFolder(ideaId, undefined);
                  setDraggingIdeaId(null);
                  setIdeaDropTarget(null);
                  setDropTargetIdeaFolder(null);
                }}
                className="space-y-0.5 pl-1"
              >
                {rootIdeas.length > 0 ? (
                  rootIdeas.map(renderIdeaRow)
                ) : ideaFolders.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onAddIdea(undefined)}
                    className="w-full rounded border border-dashed border-slate-200 px-2 py-1.5 text-left text-[10px] text-slate-400 hover:border-amber-300 hover:bg-amber-50/40 hover:text-amber-800"
                  >
                    + 最初のアイディアメモを作成
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>
        )}

        {/* characters/ */}
        {!isTagFiltering && (
        <div
          onDragOver={(e) => {
            handleExternalDragOver(e, 'character', undefined);
          }}
          onDragLeave={(e) => handleExternalDragLeave(e, 'character', undefined)}
          onDrop={(e) => {
            handleExternalDrop(e, 'character', undefined);
          }}
          className={`rounded-md transition-colors ${
            isExternalDropActive('character', undefined)
              ? isAdult
                ? 'bg-rose-50/80 ring-1 ring-dashed ring-rose-400'
                : 'bg-sky-50/80 ring-1 ring-dashed ring-sky-400'
              : ''
          }`}
        >
          <div
            onDragOver={(e) => {
              const isCharDrag =
                Boolean(draggingCharId) || e.dataTransfer.types.includes('text/character-id');
              if (!isCharDrag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (charDropTarget !== null) setCharDropTarget(null);
              if (dropTargetFolder !== '__root__') setDropTargetFolder('__root__');
            }}
            onDragLeave={() => {
              if (dropTargetFolder === '__root__') setDropTargetFolder(null);
            }}
            onDrop={(e) => {
              const charId = draggingCharId || e.dataTransfer.getData('text/character-id');
              if (!charId) return;
              e.preventDefault();
              onMoveCharacterToFolder(charId, undefined);
              setDraggingCharId(null);
              setCharDropTarget(null);
              setDropTargetFolder(null);
            }}
            className={`flex items-center justify-between rounded px-1.5 py-1 text-slate-600 transition-colors ${
              dropTargetFolder === '__root__'
                ? isAdult
                  ? 'bg-rose-100/70 ring-1 ring-rose-400'
                  : 'bg-slate-200/80 ring-1 ring-slate-400'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleFolder('characters')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900"
            >
              {openFolders.characters ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
              <Folder className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-code text-[11px]">characters/</span>
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, characters: true }));
                  setIsAddingCharFolder((v) => !v);
                  setFolderError(null);
                  setNewFolderName('');
                }}
                title="キャラクターフォルダを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, characters: true }));
                  openImportPicker('character', undefined);
                }}
                title="既存ファイル(.json)からキャラクターを読み込み"
                aria-label="既存ファイルからキャラクターを読み込み"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAddCharacter(undefined)}
                title="キャラクターを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isExternalDropActive('character', undefined) && (
            <div className="mx-1.5 my-1 rounded border border-dashed border-sky-300 bg-white/90 px-2 py-1 text-center text-[10px] font-medium text-sky-700">
              ここに .json をドロップして読み込み
            </div>
          )}

          {openFolders.characters && (
            <div className="mt-0.5 space-y-1 pl-3">
              {isAddingCharFolder && (
                <div className="mb-1.5 rounded border border-slate-200 bg-white p-1.5 space-y-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => {
                        setNewFolderName(e.target.value);
                        setFolderError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          handleCreateFolderSubmit();
                        }
                        if (e.key === 'Escape') {
                          setIsAddingCharFolder(false);
                          setFolderError(null);
                        }
                      }}
                      placeholder="フォルダ名（例: メイン）"
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateFolderSubmit}
                      title="作成"
                      className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900 shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingCharFolder(false);
                        setFolderError(null);
                      }}
                      title="キャンセル"
                      className="rounded border border-slate-200 p-1 text-slate-400 hover:bg-slate-100 shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {folderError && (
                    <p className="text-[10px] font-medium text-rose-600">{folderError}</p>
                  )}
                </div>
              )}

              {/* User-created Character Subfolders */}
              {characterFolders.map((folder) => {
                const charsInFolder = characters.filter((c) => c.folder === folder);
                const isSubOpen = !closedCharSubfolders[folder];
                const isRenaming = renamingFolder === folder;
                const isDropHere = dropTargetFolder === folder;
                const isFolderDragging = draggingCharFolder === folder;
                const isFolderDropHere =
                  charFolderDropTarget?.folder === folder && !isFolderDragging;
                const folderDropSide = isFolderDropHere ? charFolderDropTarget.side : null;

                return (
                  <div
                    key={folder}
                    onDragOver={(e) => {
                      const isFolderDrag =
                        Boolean(draggingCharFolder) ||
                        e.dataTransfer.types.includes('text/character-folder');
                      if (isFolderDrag) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (draggingCharFolder === folder) {
                          if (charFolderDropTarget?.folder === folder) {
                            setCharFolderDropTarget(null);
                          }
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        if (
                          charFolderDropTarget?.folder !== folder ||
                          charFolderDropTarget.side !== side
                        ) {
                          setCharFolderDropTarget({ folder, side });
                        }
                        return;
                      }

                      if (handleExternalDragOver(e, 'character', folder)) {
                        return;
                      }

                      const isCharDrag =
                        Boolean(draggingCharId) ||
                        e.dataTransfer.types.includes('text/character-id');
                      if (!isCharDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (charDropTarget !== null) setCharDropTarget(null);
                      if (dropTargetFolder !== folder) setDropTargetFolder(folder);
                    }}
                    onDragLeave={(e) => {
                      handleExternalDragLeave(e, 'character', folder);
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dropTargetFolder === folder) setDropTargetFolder(null);
                        if (charFolderDropTarget?.folder === folder) {
                          setCharFolderDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      if (handleExternalDrop(e, 'character', folder)) {
                        return;
                      }

                      const sourceFolder =
                        draggingCharFolder || e.dataTransfer.getData('text/character-folder');
                      if (sourceFolder) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sourceFolder !== folder) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const side: 'before' | 'after' =
                            charFolderDropTarget?.folder === folder
                              ? charFolderDropTarget.side
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          onReorderCharacterFolder(sourceFolder, folder, side);
                        }
                        setDraggingCharFolder(null);
                        setCharFolderDropTarget(null);
                        return;
                      }

                      const charId =
                        draggingCharId || e.dataTransfer.getData('text/character-id');
                      if (!charId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveCharacterToFolder(charId, folder);
                      setDraggingCharId(null);
                      setCharDropTarget(null);
                      setDropTargetFolder(null);
                    }}
                    className={`relative rounded transition-colors ${
                      isFolderDragging ? 'opacity-45' : ''
                    } ${
                      isDropHere || isExternalDropActive('character', folder)
                        ? isAdult
                          ? 'bg-rose-100/70 ring-1 ring-rose-400'
                          : 'bg-sky-100/70 ring-1 ring-sky-400'
                        : ''
                    }`}
                  >
                    {isFolderDropHere && folderDropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-slate-800'
                        } ${folderDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {isRenaming ? (
                      <div className="p-1 space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => {
                              setRenameDraft(e.target.value);
                              setRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                handleRenameFolderSubmit(folder);
                              }
                              if (e.key === 'Escape') {
                                setRenamingFolder(null);
                                setRenameError(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameFolderSubmit(folder)}
                            className="rounded bg-slate-800 p-0.5 text-white hover:bg-slate-900"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolder(null);
                              setRenameError(null);
                            }}
                            className="rounded border border-slate-200 bg-white p-0.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {renameError && (
                          <p className="text-[10px] font-medium text-rose-600">{renameError}</p>
                        )}
                      </div>
                    ) : (
                      <div
                        data-char-folder-header={folder}
                        className="group flex items-center justify-between rounded py-1 pr-1.5 pl-0.5 text-slate-600 hover:bg-slate-200/50"
                      >
                        {characterFolders.length > 1 && (
                          <span
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              const headerRow = e.currentTarget.closest(
                                '[data-char-folder-header]'
                              ) as HTMLElement | null;
                              if (headerRow && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(headerRow, 16, 12);
                              }
                              setDraggingCharFolder(folder);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/character-folder', folder);
                            }}
                            onDragEnd={() => {
                              setDraggingCharFolder(null);
                              setCharFolderDropTarget(null);
                            }}
                            title="ドラッグしてフォルダの表示順を並び替え"
                            className="mr-0.5 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleCharSubfolder(folder)}
                          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium hover:text-slate-900 ${
                            characterFolders.length > 1 ? '' : 'pl-1'
                          }`}
                        >
                          {isSubOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                          )}
                          <Folder className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate text-[11px] text-slate-700">{folder}</span>
                          <span className="font-code text-[10px] text-slate-400 tabular-nums shrink-0">
                            {charsInFolder.length}
                          </span>
                        </button>

                        <div className="hidden items-center gap-0.5 group-hover:flex shrink-0">
                          <button
                            type="button"
                            onClick={() => openImportPicker('character', folder)}
                            title={`${folder} へ既存ファイル(.json)から読み込み`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <FileUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddCharacter(folder)}
                            title={`${folder} にキャラクターを追加`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolder(folder);
                              setRenameDraft(folder);
                              setRenameError(null);
                            }}
                            title="フォルダ名を変更"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCharacterFolder(folder)}
                            title="フォルダを削除（中のキャラは直下へ移動）"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isSubOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        {charsInFolder.length > 0 ? (
                          charsInFolder.map(renderCharacterRow)
                        ) : (
                          <div className="px-2 py-1 text-[10px] text-slate-400">
                            空のフォルダ（ドラッグして移動）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Root / Uncategorized Characters */}
              <div
                onDragOver={(e) => {
                  const isCharDrag =
                    Boolean(draggingCharId) || e.dataTransfer.types.includes('text/character-id');
                  if (!isCharDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (charDropTarget !== null) setCharDropTarget(null);
                  if (dropTargetFolder !== '__root__') setDropTargetFolder('__root__');
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropTargetFolder === '__root__') setDropTargetFolder(null);
                  }
                }}
                onDrop={(e) => {
                  const charId = draggingCharId || e.dataTransfer.getData('text/character-id');
                  if (!charId) return;
                  e.preventDefault();
                  onMoveCharacterToFolder(charId, undefined);
                  setDraggingCharId(null);
                  setCharDropTarget(null);
                  setDropTargetFolder(null);
                }}
                className="space-y-0.5 pl-1"
              >
                {rootCharacters.map(renderCharacterRow)}
              </div>
            </div>
          )}
        </div>
        )}

        {/* world/ (世界観設定) */}
        {(!isTagFiltering || filteredWorldSettings.length > 0) && (
        <div
          onDragOver={(e) => {
            handleExternalDragOver(e, 'world', undefined);
          }}
          onDragLeave={(e) => handleExternalDragLeave(e, 'world', undefined)}
          onDrop={(e) => {
            handleExternalDrop(e, 'world', undefined);
          }}
          className={`rounded-md transition-colors ${
            isExternalDropActive('world', undefined)
              ? isAdult
                ? 'bg-rose-50/80 ring-1 ring-dashed ring-rose-400'
                : 'bg-sky-50/80 ring-1 ring-dashed ring-sky-400'
              : ''
          }`}
        >
          <div
            onDragOver={(e) => {
              const isWorldDrag =
                Boolean(draggingWorldId) || e.dataTransfer.types.includes('text/world-id');
              if (!isWorldDrag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (worldDropTarget !== null) setWorldDropTarget(null);
              if (dropTargetWorldFolder !== '__root__') setDropTargetWorldFolder('__root__');
            }}
            onDragLeave={() => {
              if (dropTargetWorldFolder === '__root__') setDropTargetWorldFolder(null);
            }}
            onDrop={(e) => {
              const worldId = draggingWorldId || e.dataTransfer.getData('text/world-id');
              if (!worldId) return;
              e.preventDefault();
              onMoveWorldToFolder(worldId, undefined);
              setDraggingWorldId(null);
              setWorldDropTarget(null);
              setDropTargetWorldFolder(null);
            }}
            className={`flex items-center justify-between rounded px-1.5 py-1 text-slate-600 transition-colors ${
              dropTargetWorldFolder === '__root__'
                ? isAdult
                  ? 'bg-rose-100/70 ring-1 ring-rose-400'
                  : 'bg-slate-200/80 ring-1 ring-slate-400'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleFolder('world')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900"
            >
              {openFolders.world ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
              <Folder className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-code text-[11px]">world/</span>
              <span className="text-[10px] font-normal text-slate-400">世界観</span>
              {isTagFiltering && (
                <span className="rounded bg-slate-200/80 px-1 py-0.2 font-code text-[10px] font-semibold text-slate-700 tabular-nums">
                  {filteredWorldSettings.length}
                </span>
              )}
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, world: true }));
                  setIsAddingWorldFolder((v) => !v);
                  setWorldFolderError(null);
                  setNewWorldFolderName('');
                }}
                title="世界観フォルダを追加（例: 組織・用語）"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, world: true }));
                  openImportPicker('world', undefined);
                }}
                title="既存ファイル(.json)から世界観設定を読み込み"
                aria-label="既存ファイルから世界観設定を読み込み"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAddWorldSetting(undefined)}
                title="世界観設定を追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isExternalDropActive('world', undefined) && (
            <div className="mx-1.5 my-1 rounded border border-dashed border-sky-300 bg-white/90 px-2 py-1 text-center text-[10px] font-medium text-sky-700">
              ここに .json をドロップして読み込み
            </div>
          )}

          {(isTagFiltering || openFolders.world) && (
            <div className="mt-0.5 space-y-1 pl-3">
              {isAddingWorldFolder && (
                <div className="mb-1.5 rounded border border-slate-200 bg-white p-1.5 space-y-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newWorldFolderName}
                      onChange={(e) => {
                        setNewWorldFolderName(e.target.value);
                        setWorldFolderError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          handleCreateWorldFolderSubmit();
                        }
                        if (e.key === 'Escape') {
                          setIsAddingWorldFolder(false);
                          setWorldFolderError(null);
                        }
                      }}
                      placeholder="フォルダ名（例: 組織・用語）"
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateWorldFolderSubmit}
                      title="作成"
                      className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900 shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingWorldFolder(false);
                        setWorldFolderError(null);
                      }}
                      title="キャンセル"
                      className="rounded border border-slate-200 p-1 text-slate-400 hover:bg-slate-100 shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {worldFolderError && (
                    <p className="text-[10px] font-medium text-rose-600">{worldFolderError}</p>
                  )}
                </div>
              )}

              {/* World Subfolders (舞台設定 / アイテム設定 / custom) */}
              {worldFolders.map((folder) => {
                const itemsInFolder = filteredWorldSettings.filter((w) => w.folder === folder);
                if (isTagFiltering && itemsInFolder.length === 0) return null;
                const isSubOpen = isTagFiltering || !closedWorldSubfolders[folder];
                const isRenaming = renamingWorldFolder === folder;
                const isDropHere = dropTargetWorldFolder === folder;
                const isFolderDragging = draggingWorldFolder === folder;
                const isFolderDropHere =
                  worldFolderDropTarget?.folder === folder && !isFolderDragging;
                const folderDropSide = isFolderDropHere ? worldFolderDropTarget.side : null;

                return (
                  <div
                    key={folder}
                    onDragOver={(e) => {
                      const isFolderDrag =
                        Boolean(draggingWorldFolder) ||
                        e.dataTransfer.types.includes('text/world-folder');
                      if (isFolderDrag) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (draggingWorldFolder === folder) {
                          if (worldFolderDropTarget?.folder === folder) {
                            setWorldFolderDropTarget(null);
                          }
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        if (
                          worldFolderDropTarget?.folder !== folder ||
                          worldFolderDropTarget.side !== side
                        ) {
                          setWorldFolderDropTarget({ folder, side });
                        }
                        return;
                      }

                      if (handleExternalDragOver(e, 'world', folder)) {
                        return;
                      }

                      const isWorldDrag =
                        Boolean(draggingWorldId) ||
                        e.dataTransfer.types.includes('text/world-id');
                      if (!isWorldDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (worldDropTarget !== null) setWorldDropTarget(null);
                      if (dropTargetWorldFolder !== folder) setDropTargetWorldFolder(folder);
                    }}
                    onDragLeave={(e) => {
                      handleExternalDragLeave(e, 'world', folder);
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dropTargetWorldFolder === folder) setDropTargetWorldFolder(null);
                        if (worldFolderDropTarget?.folder === folder) {
                          setWorldFolderDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      if (handleExternalDrop(e, 'world', folder)) {
                        return;
                      }

                      const sourceFolder =
                        draggingWorldFolder || e.dataTransfer.getData('text/world-folder');
                      if (sourceFolder) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sourceFolder !== folder) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const side: 'before' | 'after' =
                            worldFolderDropTarget?.folder === folder
                              ? worldFolderDropTarget.side
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          onReorderWorldFolder(sourceFolder, folder, side);
                        }
                        setDraggingWorldFolder(null);
                        setWorldFolderDropTarget(null);
                        return;
                      }

                      const worldId =
                        draggingWorldId || e.dataTransfer.getData('text/world-id');
                      if (!worldId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveWorldToFolder(worldId, folder);
                      setDraggingWorldId(null);
                      setWorldDropTarget(null);
                      setDropTargetWorldFolder(null);
                    }}
                    className={`relative rounded transition-colors ${
                      isFolderDragging ? 'opacity-45' : ''
                    } ${
                      isDropHere || isExternalDropActive('world', folder)
                        ? isAdult
                          ? 'bg-rose-100/70 ring-1 ring-rose-400'
                          : 'bg-sky-100/70 ring-1 ring-sky-400'
                        : ''
                    }`}
                  >
                    {isFolderDropHere && folderDropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-slate-800'
                        } ${folderDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {isRenaming ? (
                      <div className="p-1 space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={worldRenameDraft}
                            onChange={(e) => {
                              setWorldRenameDraft(e.target.value);
                              setWorldRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                handleRenameWorldFolderSubmit(folder);
                              }
                              if (e.key === 'Escape') {
                                setRenamingWorldFolder(null);
                                setWorldRenameError(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameWorldFolderSubmit(folder)}
                            className="rounded bg-slate-800 p-0.5 text-white hover:bg-slate-900"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingWorldFolder(null);
                              setWorldRenameError(null);
                            }}
                            className="rounded border border-slate-200 bg-white p-0.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {worldRenameError && (
                          <p className="text-[10px] font-medium text-rose-600">
                            {worldRenameError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        data-world-folder-header={folder}
                        className="group flex items-center justify-between rounded py-1 pr-1.5 pl-0.5 text-slate-600 hover:bg-slate-200/50"
                      >
                        {worldFolders.length > 1 && (
                          <span
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              const headerRow = e.currentTarget.closest(
                                '[data-world-folder-header]'
                              ) as HTMLElement | null;
                              if (headerRow && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(headerRow, 16, 12);
                              }
                              setDraggingWorldFolder(folder);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/world-folder', folder);
                            }}
                            onDragEnd={() => {
                              setDraggingWorldFolder(null);
                              setWorldFolderDropTarget(null);
                            }}
                            title="ドラッグしてフォルダの表示順を並び替え"
                            className="mr-0.5 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleWorldSubfolder(folder)}
                          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium hover:text-slate-900 ${
                            worldFolders.length > 1 ? '' : 'pl-1'
                          }`}
                        >
                          {isSubOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                          )}
                          <Folder className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate text-[11px] text-slate-700">{folder}</span>
                          <span className="font-code text-[10px] text-slate-400 tabular-nums shrink-0">
                            {itemsInFolder.length}
                          </span>
                        </button>

                        <div className="hidden items-center gap-0.5 group-hover:flex shrink-0">
                          <button
                            type="button"
                            onClick={() => openImportPicker('world', folder)}
                            title={`${folder} へ既存ファイル(.json)から読み込み`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <FileUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddWorldSetting(folder)}
                            title={`${folder} に設定を追加`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingWorldFolder(folder);
                              setWorldRenameDraft(folder);
                              setWorldRenameError(null);
                            }}
                            title="フォルダ名を変更"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteWorldFolder(folder)}
                            title="フォルダを削除（中の設定は直下へ移動）"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isSubOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        {itemsInFolder.length > 0 ? (
                          itemsInFolder.map(renderWorldRow)
                        ) : (
                          <div className="px-2 py-1 text-[10px] text-slate-400">
                            空のフォルダ（＋またはドラッグで追加）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Root / Uncategorized World Settings */}
              <div
                onDragOver={(e) => {
                  const isWorldDrag =
                    Boolean(draggingWorldId) || e.dataTransfer.types.includes('text/world-id');
                  if (!isWorldDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (worldDropTarget !== null) setWorldDropTarget(null);
                  if (dropTargetWorldFolder !== '__root__') setDropTargetWorldFolder('__root__');
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropTargetWorldFolder === '__root__') setDropTargetWorldFolder(null);
                  }
                }}
                onDrop={(e) => {
                  const worldId = draggingWorldId || e.dataTransfer.getData('text/world-id');
                  if (!worldId) return;
                  e.preventDefault();
                  onMoveWorldToFolder(worldId, undefined);
                  setDraggingWorldId(null);
                  setWorldDropTarget(null);
                  setDropTargetWorldFolder(null);
                }}
                className="space-y-0.5 pl-1"
              >
                {rootWorldSettings.map(renderWorldRow)}
              </div>
            </div>
          )}
        </div>
        )}

        {/* plots/ */}
        {!isTagFiltering && (
        <div
          onDragOver={(e) => {
            handleExternalDragOver(e, 'plot', undefined);
          }}
          onDragLeave={(e) => handleExternalDragLeave(e, 'plot', undefined)}
          onDrop={(e) => {
            handleExternalDrop(e, 'plot', undefined);
          }}
          className={`rounded-md transition-colors ${
            isExternalDropActive('plot', undefined)
              ? isAdult
                ? 'bg-rose-50/80 ring-1 ring-dashed ring-rose-400'
                : 'bg-sky-50/80 ring-1 ring-dashed ring-sky-400'
              : ''
          }`}
        >
          <div className="flex items-center justify-between px-1.5 py-1 text-slate-600">
            <button
              type="button"
              onClick={() => toggleFolder('plots')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900"
            >
              {openFolders.plots ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
              <Folder className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-code text-[11px]">plots/</span>
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, plots: true }));
                  openImportPicker('plot', undefined);
                }}
                title="既存ファイル(.json)からプロットを読み込み"
                aria-label="既存ファイルからプロットを読み込み"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onAddPlot}
                title="新規プロットを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isExternalDropActive('plot', undefined) && (
            <div className="mx-1.5 my-1 rounded border border-dashed border-sky-300 bg-white/90 px-2 py-1 text-center text-[10px] font-medium text-sky-700">
              ここに .json をドロップして読み込み
            </div>
          )}

          {openFolders.plots && (
            <div className="mt-0.5 space-y-1 pl-3">
              {plots.map((plot) => {
                const active = selectedItem.type === 'plot' && selectedItem.id === plot.plotId;
                const isDragging = draggingPlotId === plot.plotId;
                const isDropHere = plotDropTarget?.plotId === plot.plotId && !isDragging;
                const dropSide = isDropHere ? plotDropTarget.side : null;

                return (
                  <div
                    key={plot.plotId}
                    data-plot-row={plot.plotId}
                    onDragOver={(e) => {
                      const isPlotDrag =
                        Boolean(draggingPlotId) || e.dataTransfer.types.includes('text/plot-id');
                      if (!isPlotDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';

                      if (draggingPlotId === plot.plotId) {
                        if (plotDropTarget?.plotId === plot.plotId) {
                          setPlotDropTarget(null);
                        }
                        return;
                      }

                      const rect = e.currentTarget.getBoundingClientRect();
                      const side: 'before' | 'after' =
                        e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

                      if (
                        plotDropTarget?.plotId !== plot.plotId ||
                        plotDropTarget.side !== side
                      ) {
                        setPlotDropTarget({ plotId: plot.plotId, side });
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (plotDropTarget?.plotId === plot.plotId) {
                          setPlotDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      const sourceId =
                        draggingPlotId || e.dataTransfer.getData('text/plot-id');
                      if (!sourceId) return;
                      e.preventDefault();
                      e.stopPropagation();

                      if (sourceId !== plot.plotId) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          plotDropTarget?.plotId === plot.plotId
                            ? plotDropTarget.side
                            : e.clientY < rect.top + rect.height / 2
                              ? 'before'
                              : 'after';
                        onReorderPlot(sourceId, plot.plotId, side);
                      }
                      setDraggingPlotId(null);
                      setPlotDropTarget(null);
                    }}
                    className={`relative group flex items-center justify-between rounded transition-colors ${
                      isDragging ? 'opacity-45' : ''
                    } ${
                      active
                        ? isAdult
                          ? 'bg-rose-100/80 text-rose-900 font-medium'
                          : 'bg-slate-200/80 text-slate-900 font-medium'
                        : 'text-slate-700 hover:bg-slate-200/50'
                    }`}
                  >
                    {isDropHere && dropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-slate-800'
                        } ${dropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {plots.length > 1 && (
                      <span
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          const row = e.currentTarget.closest(
                            '[data-plot-row]'
                          ) as HTMLElement | null;
                          if (row && e.dataTransfer.setDragImage) {
                            e.dataTransfer.setDragImage(row, 16, 16);
                          }
                          setDraggingPlotId(plot.plotId);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plot-id', plot.plotId);
                        }}
                        onDragEnd={() => {
                          setDraggingPlotId(null);
                          setPlotDropTarget(null);
                        }}
                        title="ドラッグして表示順を並び替え"
                        className="ml-1 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelect({ type: 'plot', id: plot.plotId })}
                      className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left ${
                        plots.length > 1 ? 'pl-1' : 'pl-2'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate leading-snug">{plot.title}</div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="shrink-0">{getPlotScopeTag(plot.scope)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-code truncate">{getPlotFilename(plot)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-code tabular-nums shrink-0">
                            {plot.cards.length}枚
                          </span>
                        </div>
                        {plot.linkedSceneFolder && (
                          <div className="mt-0.5 flex items-center">
                            <span
                              title={`連携シーンフォルダ: scenes/${plot.linkedSceneFolder}/`}
                              className="inline-flex max-w-full items-center gap-1 rounded bg-slate-200/70 px-1.5 py-0 text-[9px] font-medium text-slate-600"
                            >
                              <Folder className="h-2.5 w-2.5 shrink-0 text-slate-500" />
                              <span className="truncate">{plot.linkedSceneFolder}/</span>
                            </span>
                          </div>
                        )}
                      </div>
                    </button>

                    {plots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeletePlot(plot.plotId)}
                        title="このプロットを削除"
                        className="mr-1 hidden rounded p-1 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600 group-hover:block"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* scenes/ */}
        {(!isTagFiltering || filteredScenes.length > 0) && (
        <div
          onDragOver={(e) => {
            handleExternalDragOver(e, 'scene', undefined);
          }}
          onDragLeave={(e) => handleExternalDragLeave(e, 'scene', undefined)}
          onDrop={(e) => {
            handleExternalDrop(e, 'scene', undefined);
          }}
          className={`rounded-md transition-colors ${
            isExternalDropActive('scene', undefined)
              ? isAdult
                ? 'bg-rose-50/80 ring-1 ring-dashed ring-rose-400'
                : 'bg-sky-50/80 ring-1 ring-dashed ring-sky-400'
              : ''
          }`}
        >
          <div
            onDragOver={(e) => {
              const isSceneDrag =
                Boolean(draggingSceneId) || e.dataTransfer.types.includes('text/scene-id');
              if (!isSceneDrag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (sceneDropTarget !== null) setSceneDropTarget(null);
              if (dropTargetSceneFolder !== '__root__') {
                setDropTargetSceneFolder('__root__');
              }
            }}
            onDragLeave={() => {
              if (dropTargetSceneFolder === '__root__') setDropTargetSceneFolder(null);
            }}
            onDrop={(e) => {
              const sceneId = draggingSceneId || e.dataTransfer.getData('text/scene-id');
              if (!sceneId) return;
              e.preventDefault();
              onMoveSceneToFolder(sceneId, undefined);
              setDraggingSceneId(null);
              setSceneDropTarget(null);
              setDropTargetSceneFolder(null);
            }}
            className={`flex items-center justify-between rounded px-1.5 py-1 text-slate-600 transition-colors ${
              dropTargetSceneFolder === '__root__'
                ? isAdult
                  ? 'bg-rose-100/70 ring-1 ring-rose-400'
                  : 'bg-slate-200/80 ring-1 ring-slate-400'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleFolder('scenes')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900"
            >
              {openFolders.scenes ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              )}
              <Folder className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-code text-[11px]">scenes/</span>
              {isTagFiltering && (
                <span className="rounded bg-slate-200/80 px-1 py-0.2 font-code text-[10px] font-semibold text-slate-700 tabular-nums">
                  {filteredScenes.length}
                </span>
              )}
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, scenes: true }));
                  setIsAddingSceneFolder((v) => !v);
                  setSceneFolderError(null);
                  setNewSceneFolderName('');
                }}
                title="シーンフォルダを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenFolders((prev) => ({ ...prev, scenes: true }));
                  openImportPicker('scene', undefined);
                }}
                title="既存ファイル(.md / .txt)からシーンを読み込み"
                aria-label="既存ファイルからシーンを読み込み"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAddScene(undefined)}
                title="新規シーンを作成"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isExternalDropActive('scene', undefined) && (
            <div className="mx-1.5 my-1 rounded border border-dashed border-sky-300 bg-white/90 px-2 py-1 text-center text-[10px] font-medium text-sky-700">
              ここに .md / .txt をドロップして読み込み
            </div>
          )}

          {(isTagFiltering || openFolders.scenes) && (
            <div className="mt-0.5 space-y-1 pl-3">
              {isAddingSceneFolder && (
                <div className="mb-1.5 rounded border border-slate-200 bg-white p-1.5 space-y-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newSceneFolderName}
                      onChange={(e) => {
                        setNewSceneFolderName(e.target.value);
                        setSceneFolderError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          handleCreateSceneFolderSubmit();
                        }
                        if (e.key === 'Escape') {
                          setIsAddingSceneFolder(false);
                          setSceneFolderError(null);
                        }
                      }}
                      placeholder="フォルダ名（例: 第1章）"
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateSceneFolderSubmit}
                      title="作成"
                      className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900 shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingSceneFolder(false);
                        setSceneFolderError(null);
                      }}
                      title="キャンセル"
                      className="rounded border border-slate-200 p-1 text-slate-400 hover:bg-slate-100 shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {sceneFolderError && (
                    <p className="text-[10px] font-medium text-rose-600">{sceneFolderError}</p>
                  )}
                </div>
              )}

              {/* User-created Scene Subfolders */}
              {sceneFolders.map((folder) => {
                const scenesInFolder = filteredScenes.filter((s) => s.folder === folder);
                if (isTagFiltering && scenesInFolder.length === 0) return null;
                const isSubOpen = isTagFiltering || !closedSceneSubfolders[folder];
                const isRenaming = renamingSceneFolder === folder;
                const isDropHere = dropTargetSceneFolder === folder;
                const isFolderDragging = draggingSceneFolder === folder;
                const isFolderDropHere =
                  sceneFolderDropTarget?.folder === folder && !isFolderDragging;
                const folderDropSide = isFolderDropHere ? sceneFolderDropTarget.side : null;

                return (
                  <div
                    key={folder}
                    onDragOver={(e) => {
                      const isFolderDrag =
                        Boolean(draggingSceneFolder) ||
                        e.dataTransfer.types.includes('text/scene-folder');
                      if (isFolderDrag) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (draggingSceneFolder === folder) {
                          if (sceneFolderDropTarget?.folder === folder) {
                            setSceneFolderDropTarget(null);
                          }
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        if (
                          sceneFolderDropTarget?.folder !== folder ||
                          sceneFolderDropTarget.side !== side
                        ) {
                          setSceneFolderDropTarget({ folder, side });
                        }
                        return;
                      }

                      if (handleExternalDragOver(e, 'scene', folder)) {
                        return;
                      }

                      const isSceneDrag =
                        Boolean(draggingSceneId) ||
                        e.dataTransfer.types.includes('text/scene-id');
                      if (!isSceneDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (sceneDropTarget !== null) setSceneDropTarget(null);
                      if (dropTargetSceneFolder !== folder) setDropTargetSceneFolder(folder);
                    }}
                    onDragLeave={(e) => {
                      handleExternalDragLeave(e, 'scene', folder);
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dropTargetSceneFolder === folder) setDropTargetSceneFolder(null);
                        if (sceneFolderDropTarget?.folder === folder) {
                          setSceneFolderDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      if (handleExternalDrop(e, 'scene', folder)) {
                        return;
                      }

                      const sourceFolder =
                        draggingSceneFolder || e.dataTransfer.getData('text/scene-folder');
                      if (sourceFolder) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sourceFolder !== folder) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const side: 'before' | 'after' =
                            sceneFolderDropTarget?.folder === folder
                              ? sceneFolderDropTarget.side
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          onReorderSceneFolder(sourceFolder, folder, side);
                        }
                        setDraggingSceneFolder(null);
                        setSceneFolderDropTarget(null);
                        return;
                      }

                      const sceneId =
                        draggingSceneId || e.dataTransfer.getData('text/scene-id');
                      if (!sceneId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveSceneToFolder(sceneId, folder);
                      setDraggingSceneId(null);
                      setSceneDropTarget(null);
                      setDropTargetSceneFolder(null);
                    }}
                    className={`relative rounded transition-colors ${
                      isFolderDragging ? 'opacity-45' : ''
                    } ${
                      isDropHere || isExternalDropActive('scene', folder)
                        ? isAdult
                          ? 'bg-rose-100/70 ring-1 ring-rose-400'
                          : 'bg-sky-100/70 ring-1 ring-sky-400'
                        : ''
                    }`}
                  >
                    {isFolderDropHere && folderDropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-slate-800'
                        } ${folderDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {isRenaming ? (
                      <div className="p-1 space-y-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={sceneRenameDraft}
                            onChange={(e) => {
                              setSceneRenameDraft(e.target.value);
                              setSceneRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                handleRenameSceneFolderSubmit(folder);
                              }
                              if (e.key === 'Escape') {
                                setRenamingSceneFolder(null);
                                setSceneRenameError(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameSceneFolderSubmit(folder)}
                            className="rounded bg-slate-800 p-0.5 text-white hover:bg-slate-900"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingSceneFolder(null);
                              setSceneRenameError(null);
                            }}
                            className="rounded border border-slate-200 bg-white p-0.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {sceneRenameError && (
                          <p className="text-[10px] font-medium text-rose-600">
                            {sceneRenameError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        data-scene-folder-header={folder}
                        className="group flex items-center justify-between rounded py-1 pr-1.5 pl-0.5 text-slate-600 hover:bg-slate-200/50"
                      >
                        {sceneFolders.length > 1 && (
                          <span
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              const headerRow = e.currentTarget.closest(
                                '[data-scene-folder-header]'
                              ) as HTMLElement | null;
                              if (headerRow && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(headerRow, 16, 12);
                              }
                              setDraggingSceneFolder(folder);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/scene-folder', folder);
                            }}
                            onDragEnd={() => {
                              setDraggingSceneFolder(null);
                              setSceneFolderDropTarget(null);
                            }}
                            title="ドラッグしてフォルダの表示順を並び替え"
                            className="mr-0.5 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                        )}

                        {(() => {
                          const linkedPlots = linkedPlotsBySceneFolder.get(folder) ?? [];
                          const linkSummary =
                            linkedPlots.length === 1
                              ? linkedPlots[0].title
                              : linkedPlots.length > 1
                                ? `${linkedPlots[0].title} 他${linkedPlots.length - 1}`
                                : '';
                          return (
                            <button
                              type="button"
                              onClick={() => toggleSceneSubfolder(folder)}
                              className={`flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium hover:text-slate-900 ${
                                sceneFolders.length > 1 ? '' : 'pl-1'
                              }`}
                            >
                              {isSubOpen ? (
                                <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                              )}
                              <Folder className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span className="truncate text-[11px] text-slate-700">{folder}</span>
                              <span className="font-code text-[10px] text-slate-400 tabular-nums shrink-0">
                                {scenesInFolder.length}
                              </span>
                              {linkedPlots.length > 0 && (
                                <span
                                  title={`連携プロット: ${linkedPlots.map((p) => p.title).join('、')}`}
                                  className="inline-flex max-w-[78px] shrink items-center gap-0.5 rounded bg-slate-200/70 px-1 py-0 text-[9px] font-medium text-slate-600"
                                >
                                  <Link2 className="h-2.5 w-2.5 shrink-0 text-slate-500" />
                                  <span className="truncate">{linkSummary}</span>
                                </span>
                              )}
                            </button>
                          );
                        })()}

                        <div className="hidden items-center gap-0.5 group-hover:flex shrink-0">
                          <button
                            type="button"
                            onClick={() => openImportPicker('scene', folder)}
                            title={`${folder} へ既存ファイル(.md / .txt)から読み込み`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <FileUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddScene(folder)}
                            title={`${folder} にシーンを追加`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingSceneFolder(folder);
                              setSceneRenameDraft(folder);
                              setSceneRenameError(null);
                            }}
                            title="フォルダ名を変更"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSceneFolder(folder)}
                            title="フォルダを削除（中のシーンは直下へ移動）"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isSubOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        {scenesInFolder.length > 0 ? (
                          scenesInFolder.map(renderSceneRow)
                        ) : (
                          <div className="px-2 py-1 text-[10px] text-slate-400">
                            空のフォルダ（ドラッグして移動）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Root / Uncategorized Scenes */}
              <div
                onDragOver={(e) => {
                  const isSceneDrag =
                    Boolean(draggingSceneId) || e.dataTransfer.types.includes('text/scene-id');
                  if (!isSceneDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetSceneFolder !== '__root__') {
                    setDropTargetSceneFolder('__root__');
                  }
                }}
                onDrop={(e) => {
                  const sceneId = draggingSceneId || e.dataTransfer.getData('text/scene-id');
                  if (!sceneId) return;
                  e.preventDefault();
                  onMoveSceneToFolder(sceneId, undefined);
                  setDraggingSceneId(null);
                  setSceneDropTarget(null);
                  setDropTargetSceneFolder(null);
                }}
                className="space-y-0.5 pl-1"
              >
                {rootScenes.map(renderSceneRow)}
              </div>
            </div>
          )}
        </div>
        )}

        {/* illustrations/ (配置案A: placed directly below scenes/) */}
        {(!isTagFiltering || filteredIllustrations.length > 0) && (
        <div
          onDragOver={(e) => {
            if (handleExternalDragOver(e, 'illustration')) return;
            const isIllustDrag =
              Boolean(draggingIllustId) || e.dataTransfer.types.includes('text/illust-id');
            if (!isIllustDrag) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetIllustFolder !== '__root__') {
              setDropTargetIllustFolder('__root__');
            }
          }}
          onDragLeave={(e) => {
            handleExternalDragLeave(e, 'illustration');
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              if (dropTargetIllustFolder === '__root__') setDropTargetIllustFolder(null);
            }
          }}
          onDrop={(e) => {
            if (handleExternalDrop(e, 'illustration')) return;
            const illustId = draggingIllustId || e.dataTransfer.getData('text/illust-id');
            if (!illustId) return;
            e.preventDefault();
            onMoveIllustrationToFolder(illustId, undefined);
            setDraggingIllustId(null);
            setIllustDropTarget(null);
            setDropTargetIllustFolder(null);
          }}
          className={`mt-2 rounded transition-colors ${
            isExternalDropActive('illustration')
              ? isAdult
                ? 'bg-rose-50 ring-1 ring-rose-400'
                : 'bg-sky-50 ring-1 ring-sky-400'
              : dropTargetIllustFolder === '__root__'
                ? 'bg-slate-200/50 ring-1 ring-slate-300'
                : ''
          }`}
        >
          <div className="flex items-center justify-between px-1 py-1 text-slate-600">
            <button
              type="button"
              onClick={() => toggleFolder('illustrations')}
              className="flex items-center gap-1.5 font-medium hover:text-slate-900 min-w-0"
            >
              {openFolders.illustrations ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              )}
              <ImageIcon className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="font-code text-xs">illustrations/</span>
              <span className="text-[11px] text-slate-400 truncate">イラスト管理</span>
              {isTagFiltering && (
                <span className="rounded bg-slate-200/80 px-1 py-0.2 font-code text-[10px] font-semibold text-slate-700 tabular-nums">
                  {filteredIllustrations.length}
                </span>
              )}
            </button>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsAddingIllustFolder((v) => !v);
                  setIllustFolderError(null);
                  setOpenFolders((prev) => ({ ...prev, illustrations: true }));
                }}
                title="イラスト管理フォルダを追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => openImportPicker('illustration')}
                title="画像(.png/.jpg/.webp)または .json からイラストを読み込む"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAddIllustration()}
                title="イラスト項目を追加"
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {(isTagFiltering || openFolders.illustrations) && (
            <div className="mt-0.5 space-y-0.5 pl-2">
              {/* Top-level Gallery & Progress Board shortcut (管理案③) */}
              <button
                type="button"
                onClick={() => onSelect({ type: 'illustration-board' })}
                className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition-colors ${
                  selectedItem.type === 'illustration-board'
                    ? isAdult
                      ? 'bg-rose-100/80 text-rose-900 font-medium'
                      : 'bg-slate-200/80 text-slate-900 font-medium'
                    : 'text-slate-700 hover:bg-slate-200/50'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span className="truncate text-[11px]">一覧・進行ボード</span>
                </span>
                <span className="font-code text-[10px] text-slate-500 tabular-nums shrink-0">
                  {doneIllustrationCount}/{illustrations.length}
                </span>
              </button>

              {/* Inline Add Illustration Folder Form */}
              {isAddingIllustFolder && (
                <div className="mb-1 rounded-md border border-slate-200 bg-white p-1.5 shadow-2xs">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newIllustFolderName}
                      onChange={(e) => {
                        setNewIllustFolderName(e.target.value);
                        setIllustFolderError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreateIllustFolderSubmit();
                        if (e.key === 'Escape') {
                          setIsAddingIllustFolder(false);
                          setNewIllustFolderName('');
                          setIllustFolderError(null);
                        }
                      }}
                      placeholder="例: 表紙 / 立ち絵 / イベントCG"
                      autoFocus
                      className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateIllustFolderSubmit}
                      className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                      title="作成"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingIllustFolder(false);
                        setNewIllustFolderName('');
                        setIllustFolderError(null);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="キャンセル"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {illustFolderError && (
                    <p className="mt-1 text-[10px] text-rose-600">{illustFolderError}</p>
                  )}
                </div>
              )}

              {/* Illustration Subfolders */}
              {illustrationFolders.map((folder) => {
                const itemsInFolder = filteredIllustrations.filter((item) => item.folder === folder);
                if (isTagFiltering && itemsInFolder.length === 0) return null;
                const isSubOpen = isTagFiltering || !closedIllustSubfolders[folder];
                const isDropTarget = dropTargetIllustFolder === folder;
                const isExternalFolderDrop = isExternalDropActive('illustration', folder);
                const isFolderDragging = draggingIllustFolder === folder;
                const isFolderDropHere =
                  illustFolderDropTarget?.folder === folder && !isFolderDragging;
                const folderDropSide = isFolderDropHere ? illustFolderDropTarget.side : null;

                return (
                  <div
                    key={folder}
                    data-illust-folder-block={folder}
                    onDragOver={(e) => {
                      if (handleExternalDragOver(e, 'illustration', folder)) return;
                      const isFolderDrag =
                        Boolean(draggingIllustFolder) ||
                        e.dataTransfer.types.includes('text/illust-folder');
                      if (isFolderDrag) {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = 'move';
                        if (draggingIllustFolder === folder) {
                          if (illustFolderDropTarget?.folder === folder) {
                            setIllustFolderDropTarget(null);
                          }
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const side: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        if (
                          illustFolderDropTarget?.folder !== folder ||
                          illustFolderDropTarget.side !== side
                        ) {
                          setIllustFolderDropTarget({ folder, side });
                        }
                        return;
                      }
                      const isIllustDrag =
                        Boolean(draggingIllustId) ||
                        e.dataTransfer.types.includes('text/illust-id');
                      if (!isIllustDrag) return;
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'move';
                      if (dropTargetIllustFolder !== folder) {
                        setDropTargetIllustFolder(folder);
                      }
                    }}
                    onDragLeave={(e) => {
                      handleExternalDragLeave(e, 'illustration', folder);
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        if (dropTargetIllustFolder === folder) setDropTargetIllustFolder(null);
                        if (illustFolderDropTarget?.folder === folder) {
                          setIllustFolderDropTarget(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      if (handleExternalDrop(e, 'illustration', folder)) return;
                      const sourceFolder =
                        draggingIllustFolder || e.dataTransfer.getData('text/illust-folder');
                      if (sourceFolder) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sourceFolder !== folder) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const side: 'before' | 'after' =
                            illustFolderDropTarget?.folder === folder
                              ? illustFolderDropTarget.side
                              : e.clientY < rect.top + rect.height / 2
                                ? 'before'
                                : 'after';
                          onReorderIllustrationFolder(sourceFolder, folder, side);
                        }
                        setDraggingIllustFolder(null);
                        setIllustFolderDropTarget(null);
                        return;
                      }
                      const illustId = draggingIllustId || e.dataTransfer.getData('text/illust-id');
                      if (!illustId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMoveIllustrationToFolder(illustId, folder);
                      setDraggingIllustId(null);
                      setIllustDropTarget(null);
                      setDropTargetIllustFolder(null);
                    }}
                    className={`relative rounded transition-colors ${
                      isFolderDragging ? 'opacity-45' : ''
                    } ${
                      isExternalFolderDrop
                        ? isAdult
                          ? 'bg-rose-50 ring-1 ring-rose-400'
                          : 'bg-sky-50 ring-1 ring-sky-400'
                        : isDropTarget
                          ? isAdult
                            ? 'bg-rose-100/70 ring-1 ring-rose-300'
                            : 'bg-slate-200/80 ring-1 ring-slate-400'
                          : ''
                    }`}
                  >
                    {isFolderDropHere && folderDropSide && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-1 right-1 z-10 h-0.5 rounded-full ${
                          isAdult ? 'bg-rose-600' : 'bg-slate-800'
                        } ${folderDropSide === 'before' ? '-top-0.5' : '-bottom-0.5'}`}
                      />
                    )}

                    {renamingIllustFolder === folder ? (
                      <div className="rounded border border-slate-200 bg-white p-1">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={illustRenameDraft}
                            onChange={(e) => {
                              setIllustRenameDraft(e.target.value);
                              setIllustRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRenameIllustFolderSubmit(folder);
                              if (e.key === 'Escape') {
                                setRenamingIllustFolder(null);
                                setIllustRenameDraft('');
                                setIllustRenameError(null);
                              }
                            }}
                            autoFocus
                            className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameIllustFolderSubmit(folder)}
                            className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                            title="確定"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIllustFolder(null);
                              setIllustRenameDraft('');
                              setIllustRenameError(null);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="キャンセル"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {illustRenameError && (
                          <p className="mt-1 text-[10px] text-rose-600">{illustRenameError}</p>
                        )}
                      </div>
                    ) : (
                      <div className="group flex items-center justify-between rounded py-1 pr-1 text-slate-600 hover:bg-slate-200/50">
                        {illustrationFolders.length > 1 && (
                          <span
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              const block = e.currentTarget.closest(
                                '[data-illust-folder-block]'
                              ) as HTMLElement | null;
                              if (block && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(block, 16, 12);
                              }
                              setDraggingIllustFolder(folder);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/illust-folder', folder);
                            }}
                            onDragEnd={() => {
                              setDraggingIllustFolder(null);
                              setIllustFolderDropTarget(null);
                            }}
                            title="ドラッグしてフォルダ順を変更"
                            className="ml-0.5 flex shrink-0 cursor-grab items-center justify-center rounded p-0.5 text-slate-300 hover:text-slate-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3 w-3" />
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleIllustSubfolder(folder)}
                          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium hover:text-slate-900 ${
                            illustrationFolders.length > 1 ? '' : 'pl-1'
                          }`}
                        >
                          {isSubOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-400 shrink-0" />
                          )}
                          <Folder className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate text-[11px] text-slate-700">{folder}</span>
                          <span className="font-code text-[10px] text-slate-400 tabular-nums shrink-0">
                            {itemsInFolder.length}
                          </span>
                        </button>

                        <div className="hidden items-center gap-0.5 group-hover:flex shrink-0">
                          <button
                            type="button"
                            onClick={() => openImportPicker('illustration', folder)}
                            title={`${folder} へ画像・JSONを読み込む`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <FileUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddIllustration(folder)}
                            title={`${folder} にイラスト項目を追加`}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIllustFolder(folder);
                              setIllustRenameDraft(folder);
                              setIllustRenameError(null);
                            }}
                            title="フォルダ名を変更"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIllustrationFolder(folder)}
                            title="フォルダを削除（中の項目は直下へ移動）"
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-300/60 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isSubOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        {itemsInFolder.length > 0 ? (
                          itemsInFolder.map(renderIllustrationRow)
                        ) : (
                          <div className="px-2 py-1 text-[10px] text-slate-400">
                            空のフォルダ（画像や項目をドロップ）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Root / Uncategorized Illustrations */}
              <div
                onDragOver={(e) => {
                  const isIllustDrag =
                    Boolean(draggingIllustId) || e.dataTransfer.types.includes('text/illust-id');
                  if (!isIllustDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetIllustFolder !== '__root__') {
                    setDropTargetIllustFolder('__root__');
                  }
                }}
                onDrop={(e) => {
                  const illustId = draggingIllustId || e.dataTransfer.getData('text/illust-id');
                  if (!illustId) return;
                  e.preventDefault();
                  onMoveIllustrationToFolder(illustId, undefined);
                  setDraggingIllustId(null);
                  setIllustDropTarget(null);
                  setDropTargetIllustFolder(null);
                }}
                className="space-y-0.5 pl-1"
              >
                {rootIllustrations.map(renderIllustrationRow)}
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Mode legend at bottom of left tree */}
      <div className="border-t border-slate-200 px-3 py-2 text-[11px] text-slate-500">
        {isAdult ? (
          <span>R18モード: 「一般差替」を半透明表示</span>
        ) : (
          <span>一般用モード: 「R18専用」を半透明表示</span>
        )}
      </div>
    </aside>
  );
};

