import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  CornerDownLeft,
  ExternalLink,
  FileWarning,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  Lightbulb,
  Lock,
  Maximize2,
  Palette,
  User,
  X,
} from 'lucide-react';
import {
  STANDARD_CHARACTER_CATEGORIES,
  type ActiveMode,
  type CharacterData,
  type IdeaKind,
  type IdeaNoteData,
  type IdeaStatus,
  type IllustrationAssetData,
  type IllustrationAssetStatus,
  type ProofreadIssue,
  type SceneData,
  type SelectedItem,
  type WorldSettingData,
} from '../types/scenario';
import {
  IDEA_STATUS_META,
  ILLUSTRATION_ASPECT_META,
  ILLUSTRATION_PURPOSE_META,
} from '../utils/ideaUtils';
import {
  ILLUSTRATION_ASSET_STATUS_META,
  ILLUSTRATION_ASSET_STATUS_ORDER,
  getVisibleIllustrationImages,
  getVisibilityLabel,
  isIllustrationVisibleInMode,
} from '../utils/illustrationUtils';
import {
  filterReferenceImagesForMode,
  formatSceneImageTag,
} from '../utils/imageUtils';
import {
  detectSpeakerOnLine,
  proofreadScene,
  resolveCharacterProfile,
} from '../utils/scenarioEngine';
import { ImageLightboxModal } from './CharacterImageGallery';
import { UsageGuideTab } from './UsageGuideTab';
import {
  buildTagCloudItems,
  matchesSelectedTags,
  toggleTagInSelection,
  type TagMatchMode,
} from '../utils/tagCloudUtils';
import { TagCloud } from './TagCloud';
import {
  loadRightPaneViewState,
  saveRightPaneViewState,
  type InspectorTabKey,
  type ReferenceModeKey,
} from '../utils/paneViewState';

type InspectorTab = InspectorTabKey;

interface RightInspectorPaneProps {
  activeMode: ActiveMode;
  selectedItemType: SelectedItem['type'];
  scene: SceneData | null;
  ideas: IdeaNoteData[];
  ideaFolders: string[];
  illustrations: IllustrationAssetData[];
  illustrationFolders: string[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  worldFolders: string[];
  cursorIndex: number;
  onJumpToLine: (line: number) => void;
  onInsertSnippet: (snippet: string, placeCaretBefore?: string) => void;
  onOpenIdea?: (ideaId: string) => void;
  onOpenIllustration?: (illustrationId: string) => void;
  onOpenIllustrationBoard?: () => void;
  onFilterByTag?: (tag: string) => void;
  isOverlay?: boolean;
  isVisible?: boolean;
  projectKey?: string;
  onClose?: () => void;
}

export const RightInspectorPane: React.FC<RightInspectorPaneProps> = ({
  activeMode,
  selectedItemType,
  scene,
  ideas,
  ideaFolders,
  illustrations,
  illustrationFolders,
  characters,
  worldSettings,
  worldFolders,
  cursorIndex,
  onJumpToLine,
  onInsertSnippet,
  onOpenIdea,
  onOpenIllustration,
  onOpenIllustrationBoard,
  onFilterByTag,
  isOverlay = false,
  isVisible = true,
  projectKey,
  onClose,
}) => {
  const initialViewStateRef = useRef(loadRightPaneViewState(projectKey));
  const [activeTab, setActiveTab] = useState<InspectorTab>(
    () => initialViewStateRef.current.activeTab
  );
  const [referenceMode, setReferenceMode] = useState<ReferenceModeKey>(
    () => initialViewStateRef.current.referenceMode
  );
  const [manualCharId, setManualCharId] = useState<string>(
    () => initialViewStateRef.current.manualCharId
  );
  const [selectedWorldFolderFilter, setSelectedWorldFolderFilter] = useState<string>('__all__');
  const [worldSearchQuery, setWorldSearchQuery] = useState<string>('');
  const [selectedWorldTags, setSelectedWorldTags] = useState<string[]>([]);
  const [worldTagMatchMode, setWorldTagMatchMode] = useState<TagMatchMode>('and');
  const [selectedWorldId, setSelectedWorldId] = useState<string>(
    () => initialViewStateRef.current.selectedWorldId
  );
  const [selectedIdeaFolderFilter, setSelectedIdeaFolderFilter] = useState<string>('__all__');
  const [selectedIdeaStatusFilter, setSelectedIdeaStatusFilter] = useState<'all' | IdeaStatus>('all');
  const [selectedIdeaKindFilter, setSelectedIdeaKindFilter] = useState<'all' | IdeaKind>('all');
  const [ideaSearchQuery, setIdeaSearchQuery] = useState<string>('');
  const [selectedIdeaTags, setSelectedIdeaTags] = useState<string[]>([]);
  const [ideaTagMatchMode, setIdeaTagMatchMode] = useState<TagMatchMode>('and');
  const [selectedIdeaId, setSelectedIdeaId] = useState<string>(
    () => initialViewStateRef.current.selectedIdeaId
  );
  const [ideaLightboxIndex, setIdeaLightboxIndex] = useState<number | null>(null);
  const [selectedIllustFolderFilter, setSelectedIllustFolderFilter] = useState<string>('__all__');
  const [selectedIllustStatusFilter, setSelectedIllustStatusFilter] = useState<
    'all' | IllustrationAssetStatus
  >('all');
  const [illustSearchQuery, setIllustSearchQuery] = useState<string>('');
  const [selectedIllustTags, setSelectedIllustTags] = useState<string[]>([]);
  const [illustTagMatchMode, setIllustTagMatchMode] = useState<TagMatchMode>('and');
  const [selectedIllustId, setSelectedIllustId] = useState<string>(
    () => initialViewStateRef.current.selectedIllustId
  );
  const [selectedIllustImageIdx, setSelectedIllustImageIdx] = useState<number>(0);
  const [illustLightboxIndex, setIllustLightboxIndex] = useState<number | null>(null);
  const [insertedIdeaKey, setInsertedIdeaKey] = useState<string | null>(null);
  const [copiedVarKey, setCopiedVarKey] = useState<string | null>(null);
  const [insertedImgKey, setInsertedImgKey] = useState<string | null>(null);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectedWorldImageIdx, setSelectedWorldImageIdx] = useState(0);
  const [worldLightboxIndex, setWorldLightboxIndex] = useState<number | null>(null);

  const currentScrollKey =
    activeTab === 'reference' ? `reference:${referenceMode}` : activeTab;
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const scrollByKeyRef = useRef<Record<string, number>>({
    ...initialViewStateRef.current.scrollByKey,
  });
  const currentScrollKeyRef = useRef<string>(currentScrollKey);
  currentScrollKeyRef.current = currentScrollKey;
  const isVisibleRef = useRef<boolean>(isVisible);
  isVisibleRef.current = isVisible;
  const isRestoringScrollRef = useRef<boolean>(false);
  const lastLoadedProjectKeyRef = useRef<string | undefined>(projectKey);
  const persistTimerRef = useRef<number | null>(null);
  const latestRightStateRef = useRef({
    activeTab,
    referenceMode,
    manualCharId,
    selectedWorldId,
    selectedIdeaId,
    selectedIllustId,
  });
  latestRightStateRef.current = {
    activeTab,
    referenceMode,
    manualCharId,
    selectedWorldId,
    selectedIdeaId,
    selectedIllustId,
  };

  const skipNextPersistRef = useRef<boolean>(!projectKey);

  const schedulePersistRightState = useCallback(
    (delayMs = 200) => {
      if (!projectKey) return;
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        saveRightPaneViewState(projectKey, {
          ...latestRightStateRef.current,
          scrollByKey: scrollByKeyRef.current,
        });
      }, delayMs);
    },
    [projectKey]
  );

  // Reload saved tab, selection, and per-tab scroll positions when switching projects
  useLayoutEffect(() => {
    if (lastLoadedProjectKeyRef.current === projectKey) return;
    lastLoadedProjectKeyRef.current = projectKey;
    if (!projectKey) return;
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const loaded = loadRightPaneViewState(projectKey);
    skipNextPersistRef.current = true;
    setActiveTab(loaded.activeTab);
    setReferenceMode(loaded.referenceMode);
    setManualCharId(loaded.manualCharId);
    setSelectedWorldId(loaded.selectedWorldId);
    setSelectedIdeaId(loaded.selectedIdeaId);
    setSelectedIllustId(loaded.selectedIllustId);
    scrollByKeyRef.current = { ...loaded.scrollByKey };
  }, [projectKey]);

  // Persist tab / sub-tab / selection changes
  useEffect(() => {
    if (!projectKey) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    schedulePersistRightState(120);
  }, [
    projectKey,
    activeTab,
    referenceMode,
    manualCharId,
    selectedWorldId,
    selectedIdeaId,
    selectedIllustId,
    schedulePersistRightState,
  ]);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, []);

  // Restore scrollTop for the active tab/sub-tab whenever pane becomes visible or tab changes
  useLayoutEffect(() => {
    if (!isVisible) return;
    const el = bodyScrollRef.current;
    if (!el) return;
    const targetTop = scrollByKeyRef.current[currentScrollKey] ?? 0;
    isRestoringScrollRef.current = true;
    el.scrollTop = targetTop;
    const rafId = window.requestAnimationFrame(() => {
      if (bodyScrollRef.current && isVisibleRef.current) {
        bodyScrollRef.current.scrollTop =
          scrollByKeyRef.current[currentScrollKeyRef.current] ?? 0;
      }
      isRestoringScrollRef.current = false;
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      isRestoringScrollRef.current = false;
    };
  }, [isVisible, currentScrollKey, projectKey]);

  const handleBodyScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!isVisibleRef.current || isRestoringScrollRef.current) return;
      const el = e.currentTarget;
      if (el.clientHeight === 0) return;
      scrollByKeyRef.current[currentScrollKeyRef.current] = el.scrollTop;
      schedulePersistRightState(250);
    },
    [schedulePersistRightState]
  );

  const handleInsertReferenceImage = (key: string, ref: string, caption: string) => {
    const tag = formatSceneImageTag(ref, caption);
    onInsertSnippet(tag);
    setInsertedImgKey(key);
    window.setTimeout(() => {
      setInsertedImgKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const isAdult = activeMode === 'adult';

  // Detect speaker on cursor line or fallback
  const detectedSpeaker = useMemo(() => {
    if (!scene) return characters[0] ?? null;
    return detectSpeakerOnLine(scene.body, cursorIndex, characters);
  }, [scene, cursorIndex, characters]);

  const activeCharacter = useMemo(() => {
    if (detectedSpeaker) return detectedSpeaker;
    if (manualCharId) {
      return characters.find((c) => c.id === manualCharId) ?? characters[0] ?? null;
    }
    return characters[0] ?? null;
  }, [detectedSpeaker, manualCharId, characters]);

  const resolvedChar = useMemo(() => {
    if (!activeCharacter) return null;
    return resolveCharacterProfile(activeCharacter, activeMode);
  }, [activeCharacter, activeMode]);

  const visibleCharImages = useMemo(
    () => filterReferenceImagesForMode(activeCharacter?.images, activeMode),
    [activeCharacter, activeMode]
  );

  useEffect(() => {
    setSelectedImageIdx(0);
    setLightboxIndex(null);
  }, [activeCharacter?.id, activeMode]);

  useEffect(() => {
    if (visibleCharImages.length === 0) {
      setSelectedImageIdx(0);
      setLightboxIndex(null);
    } else if (selectedImageIdx >= visibleCharImages.length) {
      setSelectedImageIdx(0);
    }
  }, [visibleCharImages.length, selectedImageIdx]);

  const worldTagItems = useMemo(
    () => buildTagCloudItems(worldSettings.map((w) => w.tags)),
    [worldSettings]
  );

  const filteredWorldSettings = useMemo(() => {
    const q = worldSearchQuery.trim().toLowerCase();
    return worldSettings.filter((w) => {
      if (selectedWorldFolderFilter === '__root__' && w.folder) return false;
      if (
        selectedWorldFolderFilter !== '__all__' &&
        selectedWorldFolderFilter !== '__root__' &&
        w.folder !== selectedWorldFolderFilter
      ) {
        return false;
      }
      if (!matchesSelectedTags(w.tags, selectedWorldTags, worldTagMatchMode)) {
        return false;
      }
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        (w.ruby ?? '').toLowerCase().includes(q) ||
        w.summary.toLowerCase().includes(q) ||
        w.details.toLowerCase().includes(q) ||
        (w.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        w.id.toLowerCase().includes(q)
      );
    });
  }, [
    worldSettings,
    selectedWorldFolderFilter,
    worldSearchQuery,
    selectedWorldTags,
    worldTagMatchMode,
  ]);

  const activeWorldItem = useMemo(() => {
    if (filteredWorldSettings.length === 0) return null;
    if (selectedWorldId) {
      const found = filteredWorldSettings.find((w) => w.id === selectedWorldId);
      if (found) return found;
    }
    return filteredWorldSettings[0];
  }, [filteredWorldSettings, selectedWorldId]);

  const visibleWorldImages = useMemo(
    () => filterReferenceImagesForMode(activeWorldItem?.images, activeMode),
    [activeWorldItem, activeMode]
  );

  useEffect(() => {
    setSelectedWorldImageIdx(0);
    setWorldLightboxIndex(null);
  }, [activeWorldItem?.id, activeMode]);

  useEffect(() => {
    if (visibleWorldImages.length === 0) {
      setSelectedWorldImageIdx(0);
      setWorldLightboxIndex(null);
    } else if (selectedWorldImageIdx >= visibleWorldImages.length) {
      setSelectedWorldImageIdx(0);
    }
  }, [visibleWorldImages.length, selectedWorldImageIdx]);

  const worldVariableItems = useMemo(() => {
    if (!activeWorldItem) return [];
    const items: Array<{ key: string; label: string; notation: string; value: string }> = [
      {
        key: `world.${activeWorldItem.id}.name`,
        label: '名称',
        notation: `{{world.${activeWorldItem.id}.name}}`,
        value: activeWorldItem.name,
      },
    ];
    if (activeWorldItem.ruby) {
      items.push({
        key: `world.${activeWorldItem.id}.ruby`,
        label: '読み / 別名',
        notation: `{{world.${activeWorldItem.id}.ruby}}`,
        value: activeWorldItem.ruby,
      });
    }
    if (activeWorldItem.summary) {
      items.push({
        key: `world.${activeWorldItem.id}.summary`,
        label: '概要',
        notation: `{{world.${activeWorldItem.id}.summary}}`,
        value: activeWorldItem.summary,
      });
    }
    for (const cf of activeWorldItem.customFields ?? []) {
      items.push({
        key: `world.${activeWorldItem.id}.${cf.key}`,
        label: cf.label,
        notation: `{{world.${activeWorldItem.id}.${cf.key}}}`,
        value: cf.value,
      });
    }
    if (isAdult && activeWorldItem.enableAdultNote && activeWorldItem.adultNote) {
      items.push({
        key: `world.${activeWorldItem.id}.adultNote`,
        label: 'R18補足',
        notation: `{{world.${activeWorldItem.id}.adultNote}}`,
        value: activeWorldItem.adultNote,
      });
    }
    return items;
  }, [activeWorldItem, isAdult]);

  const ideaTagItems = useMemo(
    () => buildTagCloudItems(ideas.map((item) => item.tags)),
    [ideas]
  );

  const filteredIdeas = useMemo(() => {
    const q = ideaSearchQuery.trim().toLowerCase();
    return ideas.filter((item) => {
      if (selectedIdeaFolderFilter === '__root__' && item.folder) return false;
      if (
        selectedIdeaFolderFilter !== '__all__' &&
        selectedIdeaFolderFilter !== '__root__' &&
        item.folder !== selectedIdeaFolderFilter
      ) {
        return false;
      }
      if (selectedIdeaStatusFilter !== 'all' && item.status !== selectedIdeaStatusFilter) {
        return false;
      }
      const itemKind: IdeaKind = item.kind === 'illustration' ? 'illustration' : 'note';
      if (selectedIdeaKindFilter !== 'all' && itemKind !== selectedIdeaKindFilter) {
        return false;
      }
      if (!matchesSelectedTags(item.tags, selectedIdeaTags, ideaTagMatchMode)) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        (item.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [
    ideas,
    selectedIdeaFolderFilter,
    selectedIdeaStatusFilter,
    selectedIdeaKindFilter,
    ideaSearchQuery,
    selectedIdeaTags,
    ideaTagMatchMode,
  ]);

  const activeIdeaItem = useMemo(() => {
    if (filteredIdeas.length === 0) return null;
    if (selectedIdeaId) {
      const found = filteredIdeas.find((i) => i.id === selectedIdeaId);
      if (found) return found;
    }
    return filteredIdeas[0];
  }, [filteredIdeas, selectedIdeaId]);

  const visibleIllustrationsInMode = useMemo(
    () => illustrations.filter((item) => isIllustrationVisibleInMode(item, activeMode)),
    [illustrations, activeMode]
  );

  const illustTagItems = useMemo(
    () => buildTagCloudItems(visibleIllustrationsInMode.map((item) => item.tags)),
    [visibleIllustrationsInMode]
  );

  const filteredIllustrations = useMemo(() => {
    const q = illustSearchQuery.trim().toLowerCase();
    return visibleIllustrationsInMode.filter((item) => {
      if (selectedIllustFolderFilter === '__root__' && item.folder) return false;
      if (
        selectedIllustFolderFilter !== '__all__' &&
        selectedIllustFolderFilter !== '__root__' &&
        item.folder !== selectedIllustFolderFilter
      ) {
        return false;
      }
      if (selectedIllustStatusFilter !== 'all' && item.status !== selectedIllustStatusFilter) {
        return false;
      }
      if (!matchesSelectedTags(item.tags, selectedIllustTags, illustTagMatchMode)) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.summary ?? '').toLowerCase().includes(q) ||
        (item.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
        (item.assignee ?? '').toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [
    visibleIllustrationsInMode,
    selectedIllustFolderFilter,
    selectedIllustStatusFilter,
    illustSearchQuery,
    selectedIllustTags,
    illustTagMatchMode,
  ]);

  const activeIllustItem = useMemo(() => {
    if (filteredIllustrations.length === 0) return null;
    if (selectedIllustId) {
      const found = filteredIllustrations.find((i) => i.id === selectedIllustId);
      if (found) return found;
    }
    return filteredIllustrations[0];
  }, [filteredIllustrations, selectedIllustId]);

  const visibleIllustImages = useMemo(() => {
    if (!activeIllustItem) return [];
    return getVisibleIllustrationImages(activeIllustItem, activeMode);
  }, [activeIllustItem, activeMode]);

  useEffect(() => {
    if (!activeIllustItem) {
      setSelectedIllustImageIdx(0);
      setIllustLightboxIndex(null);
      return;
    }
    const mainIdx = activeIllustItem.mainImageId
      ? visibleIllustImages.findIndex((img) => img.id === activeIllustItem.mainImageId)
      : 0;
    setSelectedIllustImageIdx(mainIdx >= 0 ? mainIdx : 0);
    setIllustLightboxIndex(null);
  }, [activeIllustItem?.id, activeMode, visibleIllustImages]);

  useEffect(() => {
    if (visibleIllustImages.length === 0) {
      setSelectedIllustImageIdx(0);
      setIllustLightboxIndex(null);
    } else if (selectedIllustImageIdx >= visibleIllustImages.length) {
      setSelectedIllustImageIdx(0);
    }
  }, [visibleIllustImages.length, selectedIllustImageIdx]);

  const handleInsertIdeaText = (ideaId: string, text: string) => {
    if (!scene || !text.trim()) return;
    onInsertSnippet(text);
    setInsertedIdeaKey(ideaId);
    window.setTimeout(() => {
      setInsertedIdeaKey((prev) => (prev === ideaId ? null : prev));
    }, 1500);
  };

  // Real-time zero-AI proofreading
  const issues: ProofreadIssue[] = useMemo(() => {
    if (!scene) return [];
    return proofreadScene(scene.body, characters, activeMode, worldSettings, scene);
  }, [scene, characters, activeMode, worldSettings]);

  const quickTemplates = useMemo(() => {
    const cName = resolvedChar?.shortName ?? '栞';
    if (isAdult) {
      return [
        {
          label: '[R18_BLOCK_START: 導入〜接触]',
          snippet: '[R18_BLOCK_START: 導入〜接触]\n\n[R18_BLOCK_END]\n',
          caretBefore: '[R18_BLOCK_END]',
        },
        {
          label: '[R18_BLOCK_START: 絶頂〜余韻]',
          snippet: '[R18_BLOCK_START: 絶頂〜余韻]\n\n[R18_BLOCK_END]\n',
          caretBefore: '[R18_BLOCK_END]',
        },
        {
          label: '[IF_MODE: adult] 分岐ブロック',
          snippet: '[IF_MODE: adult]\n\n[/IF_MODE]\n',
          caretBefore: '[/IF_MODE]',
        },
        {
          label: `${cName} 吐息セリフ「……っ、」`,
          snippet: `${cName}「……っ、」`,
          caretBefore: '」',
        },
        {
          label: '情景ト書き「――」',
          snippet: '――',
        },
      ];
    }
    return [
      {
        label: '[IF_MODE: general] 分岐ブロック',
        snippet: '[IF_MODE: general]\n\n[/IF_MODE]\n',
        caretBefore: '[/IF_MODE]',
      },
      {
        label: '[IF_MODE: adult] 分岐ブロック',
        snippet: '[IF_MODE: adult]\n\n[/IF_MODE]\n',
        caretBefore: '[/IF_MODE]',
      },
      {
        label: '情景ト書き「――」',
        snippet: '――',
      },
    ];
  }, [isAdult, resolvedChar]);

  const characterVariableItems = useMemo(() => {
    if (!resolvedChar) return [];
    const lockedSet = new Set(resolvedChar.lockedFields);
    const items: Array<{
      key: string;
      label: string;
      notation: string;
      value: string;
      locked: boolean;
    }> = [
      {
        key: 'firstPerson',
        label: '一人称',
        notation: `{{${resolvedChar.id}.firstPerson}}`,
        value: resolvedChar.firstPerson,
        locked: lockedSet.has('firstPerson'),
      },
      {
        key: 'secondPerson',
        label: '二人称',
        notation: `{{${resolvedChar.id}.secondPerson}}`,
        value: resolvedChar.secondPerson,
        locked: lockedSet.has('secondPerson'),
      },
      {
        key: 'costume',
        label: '衣装',
        notation: `{{${resolvedChar.id}.costume}}`,
        value: resolvedChar.costume,
        locked: lockedSet.has('costume'),
      },
      {
        key: 'name',
        label: '名前',
        notation: `{{${resolvedChar.id}.name}}`,
        value: resolvedChar.name,
        locked: lockedSet.has('name'),
      },
      {
        key: 'shortName',
        label: '話者名',
        notation: `{{${resolvedChar.id}.shortName}}`,
        value: resolvedChar.shortName,
        locked: lockedSet.has('shortName'),
      },
    ];

    const optionalStandard: Array<{ key: keyof typeof resolvedChar; label: string }> = [
      { key: 'ruby', label: 'ルビ' },
      { key: 'ageDisplay', label: '年齢表記' },
      { key: 'gender', label: '性別' },
      { key: 'occupation', label: '職業' },
      { key: 'affiliation', label: '所属' },
      { key: 'roleTitle', label: '肩書き・役職' },
      { key: 'height', label: '身長' },
      { key: 'weight', label: '体重' },
      { key: 'bodyType', label: '体型 / 3サイズ' },
      { key: 'hairstyle', label: '髪型・髪色' },
      { key: 'facialFeatures', label: '顔立ち・瞳' },
      { key: 'posture', label: 'ポーズ / 姿勢・所作' },
      { key: 'skills', label: '特技' },
      { key: 'specialAbilities', label: '特殊能力' },
      { key: 'weaknesses', label: '弱点・苦手' },
    ];
    for (const opt of optionalStandard) {
      const val = String(resolvedChar[opt.key] ?? '');
      if (val || lockedSet.has(opt.key)) {
        items.push({
          key: String(opt.key),
          label: opt.label,
          notation: `{{${resolvedChar.id}.${String(opt.key)}}}`,
          value: val,
          locked: lockedSet.has(String(opt.key)),
        });
      }
    }

    for (const rel of resolvedChar.relations) {
      const target = characters.find((c) => c.id === rel.targetCharacterId);
      const targetLabel = target?.shortName || target?.common.name || rel.targetCharacterId;
      items.push({
        key: `callPartner.${rel.targetCharacterId}`,
        label: `相手の呼び方（→${targetLabel}）`,
        notation: `{{${resolvedChar.id}.callPartner.${rel.targetCharacterId}}}`,
        value: rel.callPartner,
        locked: false,
      });
      if (rel.relationship) {
        items.push({
          key: `relationship.${rel.targetCharacterId}`,
          label: `関係性（→${targetLabel}）`,
          notation: `{{${resolvedChar.id}.relationship.${rel.targetCharacterId}}}`,
          value: rel.relationship,
          locked: false,
        });
      }
    }

    for (const ef of resolvedChar.extraCommonFields) {
      items.push({
        key: ef.key,
        label: ef.label,
        notation: `{{${resolvedChar.id}.${ef.key}}}`,
        value: ef.value,
        locked: lockedSet.has(ef.key),
      });
    }

    for (const cf of resolvedChar.customFields) {
      items.push({
        key: cf.key,
        label: cf.label,
        notation: `{{${resolvedChar.id}.${cf.key}}}`,
        value: cf.value,
        locked: cf.locked,
      });
    }

    return items;
  }, [resolvedChar, characters]);

  const copyVariableNotation = async (key: string, notation: string) => {
    try {
      await navigator.clipboard.writeText(notation);
      setCopiedVarKey(key);
      setTimeout(() => setCopiedVarKey(null), 1500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-l border-slate-200 ${
        isOverlay
          ? 'w-[min(90vw,21rem)] bg-white pt-safe pb-safe pr-safe shadow-xl'
          : 'w-76 xl:w-80 bg-slate-50/70'
      }`}
    >
      {/* 3-Tab Header */}
      <div className="flex items-center border-b border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setActiveTab('reference')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            activeTab === 'reference'
              ? isAdult
                ? 'border-rose-700 text-rose-800'
                : 'border-slate-800 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookMarked className="h-3.5 w-3.5 shrink-0" />
          <span>設定参照</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('proofread')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            activeTab === 'proofread'
              ? isAdult
                ? 'border-rose-700 text-rose-800'
                : 'border-slate-800 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileWarning className="h-3.5 w-3.5 shrink-0" />
          <span>高速校正</span>
          {issues.length > 0 && (
            <span className="font-code text-[10px] font-semibold text-amber-700 tabular-nums">
              ({issues.length})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('guide')}
          className={`flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            activeTab === 'guide'
              ? isAdult
                ? 'border-rose-700 text-rose-800'
                : 'border-slate-800 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
          <span>使い方</span>
        </button>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="右パネルを閉じる"
            aria-label="右パネルを閉じる"
            className="mr-1.5 rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div
        ref={bodyScrollRef}
        onScroll={handleBodyScroll}
        className="flex-1 overflow-y-auto p-3.5 pb-14"
      >
        {/* TAB 1: Reference */}
        {activeTab === 'reference' && (
          <div className="space-y-4">
            {/* Reference Sub-switcher: キャラ / 世界観 / イラスト / アイディア */}
            <div
              role="tablist"
              aria-label="参照対象を切り替え"
              className="grid grid-cols-4 rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[10px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={referenceMode === 'character'}
                onClick={() => setReferenceMode('character')}
                className={`flex items-center justify-center gap-0.5 rounded px-1 py-1 font-medium transition-colors ${
                  referenceMode === 'character'
                    ? isAdult
                      ? 'bg-white text-rose-800 shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <User className="h-3 w-3 shrink-0" />
                <span className="truncate">キャラ</span>
                <span className="font-code text-[9px] text-slate-400 tabular-nums">
                  {characters.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={referenceMode === 'world'}
                onClick={() => setReferenceMode('world')}
                className={`flex items-center justify-center gap-0.5 rounded px-1 py-1 font-medium transition-colors ${
                  referenceMode === 'world'
                    ? isAdult
                      ? 'bg-white text-rose-800 shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <BookOpen className="h-3 w-3 shrink-0" />
                <span className="truncate">世界観</span>
                <span className="font-code text-[9px] text-slate-400 tabular-nums">
                  {worldSettings.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={referenceMode === 'illustration'}
                onClick={() => setReferenceMode('illustration')}
                className={`flex items-center justify-center gap-0.5 rounded px-1 py-1 font-medium transition-colors ${
                  referenceMode === 'illustration'
                    ? isAdult
                      ? 'bg-white text-rose-800 shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <ImageIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">イラスト</span>
                <span className="font-code text-[9px] text-slate-400 tabular-nums">
                  {visibleIllustrationsInMode.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={referenceMode === 'idea'}
                onClick={() => setReferenceMode('idea')}
                className={`flex items-center justify-center gap-0.5 rounded px-1 py-1 font-medium transition-colors ${
                  referenceMode === 'idea'
                    ? isAdult
                      ? 'bg-white text-rose-800 shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Lightbulb className="h-3 w-3 shrink-0" />
                <span className="truncate">案</span>
                <span className="font-code text-[9px] text-slate-400 tabular-nums">
                  {ideas.length}
                </span>
              </button>
            </div>

            {referenceMode === 'illustration' ? (
              <div className="space-y-3">
                {/* Filter & Search */}
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedIllustFolderFilter}
                      onChange={(e) => setSelectedIllustFolderFilter(e.target.value)}
                      aria-label="イラストフォルダで絞り込み"
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-700 focus:outline-none"
                    >
                      <option value="__all__">
                        全フォルダ ({visibleIllustrationsInMode.length})
                      </option>
                      {illustrationFolders.map((f) => (
                        <option key={f} value={f}>
                          {f} ({visibleIllustrationsInMode.filter((i) => i.folder === f).length})
                        </option>
                      ))}
                      {visibleIllustrationsInMode.some((i) => !i.folder) && (
                        <option value="__root__">
                          直下 ({visibleIllustrationsInMode.filter((i) => !i.folder).length})
                        </option>
                      )}
                    </select>
                    <select
                      value={selectedIllustStatusFilter}
                      onChange={(e) =>
                        setSelectedIllustStatusFilter(
                          e.target.value as 'all' | IllustrationAssetStatus
                        )
                      }
                      aria-label="イラスト工程で絞り込み"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-700 focus:outline-none"
                    >
                      <option value="all">全工程</option>
                      {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => (
                        <option key={st} value={st}>
                          {ILLUSTRATION_ASSET_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={illustSearchQuery}
                      onChange={(e) => setIllustSearchQuery(e.target.value)}
                      placeholder="タイトル・タグ・メモで検索..."
                      aria-label="イラストをキーワード検索"
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                    />
                    {onOpenIllustrationBoard && (
                      <button
                        type="button"
                        onClick={onOpenIllustrationBoard}
                        title="イラスト一覧・進行ボードを開く"
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      >
                        <LayoutGrid className="h-3 w-3" />
                        <span>一覧</span>
                      </button>
                    )}
                  </div>
                  {(illustTagItems.length > 0 || selectedIllustTags.length > 0) && (
                    <div className="border-t border-slate-100 pt-1.5">
                      <TagCloud
                        items={illustTagItems}
                        selectedTags={selectedIllustTags}
                        matchMode={illustTagMatchMode}
                        onToggleTag={(tag) =>
                          setSelectedIllustTags((prev) => toggleTagInSelection(prev, tag))
                        }
                        onChangeMatchMode={setIllustTagMatchMode}
                        onClear={() => setSelectedIllustTags([])}
                        activeMode={activeMode}
                        compact
                        maxVisible={8}
                        collapsible
                        defaultOpen={false}
                        totalMatchedCount={filteredIllustrations.length}
                      />
                    </div>
                  )}
                  {filteredIllustrations.length > 0 && (
                    <select
                      value={activeIllustItem?.id ?? ''}
                      onChange={(e) => {
                        setSelectedIllustId(e.target.value);
                        setIllustLightboxIndex(null);
                      }}
                      aria-label="参照するイラストを選択"
                      className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      {filteredIllustrations.map((item) => (
                        <option key={item.id} value={item.id}>
                          [{ILLUSTRATION_ASSET_STATUS_META[item.status].label}] {item.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {activeIllustItem ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              ILLUSTRATION_ASSET_STATUS_META[activeIllustItem.status].badgeClass
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                ILLUSTRATION_ASSET_STATUS_META[activeIllustItem.status].dotClass
                              }`}
                            />
                            {ILLUSTRATION_ASSET_STATUS_META[activeIllustItem.status].label}
                          </span>
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {ILLUSTRATION_PURPOSE_META[activeIllustItem.purpose].label}
                          </span>
                          {activeIllustItem.visibility !== 'common' && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                activeIllustItem.visibility === 'adult_only'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border-slate-200 bg-slate-50 text-slate-600'
                              }`}
                            >
                              {getVisibilityLabel(activeIllustItem.visibility)}
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 truncate text-xs font-semibold text-slate-900">
                          {activeIllustItem.title}
                        </h4>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                          {activeIllustItem.aspectRatio && (
                            <span>
                              {ILLUSTRATION_ASPECT_META[activeIllustItem.aspectRatio].label}
                            </span>
                          )}
                          {activeIllustItem.sizeMemo && (
                            <span className="font-code">{activeIllustItem.sizeMemo}</span>
                          )}
                          {activeIllustItem.folder && (
                            <span className="rounded bg-slate-100 px-1 py-0 text-slate-500">
                              {activeIllustItem.folder}
                            </span>
                          )}
                        </div>
                      </div>
                      {onOpenIllustration && (
                        <button
                          type="button"
                          onClick={() => onOpenIllustration(activeIllustItem.id)}
                          title="このイラストを編集画面で開く"
                          className="inline-flex shrink-0 items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>開く</span>
                        </button>
                      )}
                    </div>

                    {/* Preview image + diff thumbnails + scene insert */}
                    {visibleIllustImages.length > 0 ? (
                      (() => {
                        const activeImg =
                          visibleIllustImages[selectedIllustImageIdx] ?? visibleIllustImages[0];
                        const imgRef = `illust:${activeIllustItem.id}:${activeImg.id}`;
                        const imgKey = `illust-ref:${activeIllustItem.id}:${activeImg.id}`;
                        const caption = activeImg.label || activeIllustItem.title;
                        return (
                          <div className="space-y-2">
                            <div className="group relative overflow-hidden rounded-md border border-slate-200 bg-slate-50">
                              <img
                                src={activeImg.dataUrl}
                                alt={caption}
                                onClick={() => setIllustLightboxIndex(selectedIllustImageIdx)}
                                className="mx-auto max-h-56 w-full cursor-zoom-in object-contain"
                              />
                              <button
                                type="button"
                                onClick={() => setIllustLightboxIndex(selectedIllustImageIdx)}
                                title="拡大表示"
                                aria-label="イラストを拡大表示"
                                className="absolute right-1.5 top-1.5 rounded bg-slate-900/70 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                              >
                                <Maximize2 className="h-3 w-3" />
                              </button>
                              <div className="flex items-center justify-between border-t border-slate-100 bg-white/95 px-2 py-1 text-[10px] text-slate-600">
                                <span className="truncate font-medium">
                                  {activeImg.label || '画像'}
                                </span>
                                <span className="font-code text-slate-400 tabular-nums shrink-0">
                                  {selectedIllustImageIdx + 1}/{visibleIllustImages.length}
                                </span>
                              </div>
                            </div>

                            {visibleIllustImages.length > 1 && (
                              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                                {visibleIllustImages.map((img, idx) => (
                                  <button
                                    key={img.id}
                                    type="button"
                                    onClick={() => setSelectedIllustImageIdx(idx)}
                                    title={img.label || `差分 ${idx + 1}`}
                                    className={`h-11 w-11 shrink-0 overflow-hidden rounded border transition-all ${
                                      idx === selectedIllustImageIdx
                                        ? isAdult
                                          ? 'border-rose-500 ring-1 ring-rose-300'
                                          : 'border-slate-800 ring-1 ring-slate-300'
                                        : 'border-slate-200 opacity-75 hover:opacity-100'
                                    }`}
                                  >
                                    <img
                                      src={img.dataUrl}
                                      alt={img.label || ''}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={!scene}
                              onClick={() => handleInsertReferenceImage(imgKey, imgRef, caption)}
                              title={
                                scene
                                  ? 'この画像をカーソル位置へ [IMG] タグで挿入'
                                  : 'シーン編集中に本文へ挿入できます'
                              }
                              className={`flex w-full items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                insertedImgKey === imgKey
                                  ? 'border-emerald-300 bg-emerald-600 text-white'
                                  : isAdult
                                    ? 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-700 hover:text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              {insertedImgKey === imgKey ? (
                                <>
                                  <Check className="h-3 w-3 shrink-0" />
                                  <span>本文へ挿入しました</span>
                                </>
                              ) : (
                                <>
                                  <CornerDownLeft className="h-3 w-3 shrink-0" />
                                  <span>この画像を本文へ挿入</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="rounded-md border border-dashed border-slate-200 bg-slate-50/70 px-3 py-5 text-center text-[11px] text-slate-400">
                        現在のモードで表示できる画像がありません
                      </div>
                    )}

                    {/* Summary / Composition notes */}
                    {(activeIllustItem.summary?.trim() ||
                      activeIllustItem.composition?.trim() ||
                      activeIllustItem.lighting?.trim() ||
                      activeIllustItem.mood?.trim()) && (
                      <div className="space-y-1.5 rounded-md border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-700">
                        {activeIllustItem.summary?.trim() && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {activeIllustItem.summary}
                          </p>
                        )}
                        {(activeIllustItem.composition ||
                          activeIllustItem.lighting ||
                          activeIllustItem.mood) && (
                          <div className="flex flex-wrap gap-1 border-t border-slate-200/70 pt-1.5 text-[10px] text-slate-500">
                            {activeIllustItem.composition && (
                              <span>構図: {activeIllustItem.composition}</span>
                            )}
                            {activeIllustItem.lighting && (
                              <span>・光: {activeIllustItem.lighting}</span>
                            )}
                            {activeIllustItem.mood && <span>・雰囲気: {activeIllustItem.mood}</span>}
                          </div>
                        )}
                      </div>
                    )}

                    {(activeIllustItem.tags ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(activeIllustItem.tags ?? []).map((tag) =>
                          onFilterByTag ? (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => onFilterByTag(tag)}
                              title={`「#${tag}」で左ツリーを横断絞り込み`}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                            >
                              #{tag}
                            </button>
                          ) : (
                            <span
                              key={tag}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              #{tag}
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
                    {visibleIllustrationsInMode.length === 0
                      ? '現在のモードで参照できるイラストがまだ登録されていません'
                      : '条件に一致するイラストがありません'}
                  </div>
                )}
              </div>
            ) : referenceMode === 'idea' ? (
              <div className="space-y-3">
                {/* Filter & Search */}
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedIdeaFolderFilter}
                      onChange={(e) => setSelectedIdeaFolderFilter(e.target.value)}
                      aria-label="アイディアフォルダで絞り込み"
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-700 focus:outline-none"
                    >
                      <option value="__all__">全フォルダ ({ideas.length})</option>
                      {ideaFolders.map((f) => (
                        <option key={f} value={f}>
                          {f} ({ideas.filter((i) => i.folder === f).length})
                        </option>
                      ))}
                      {ideas.some((i) => !i.folder) && (
                        <option value="__root__">
                          直下 ({ideas.filter((i) => !i.folder).length})
                        </option>
                      )}
                    </select>
                    <select
                      value={selectedIdeaStatusFilter}
                      onChange={(e) =>
                        setSelectedIdeaStatusFilter(e.target.value as 'all' | IdeaStatus)
                      }
                      aria-label="ステータスで絞り込み"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-700 focus:outline-none"
                    >
                      <option value="all">全状態</option>
                      <option value="spark">着想中</option>
                      <option value="drafting">整理中</option>
                      <option value="adopted">採用済み</option>
                    </select>
                    <select
                      value={selectedIdeaKindFilter}
                      onChange={(e) =>
                        setSelectedIdeaKindFilter(e.target.value as 'all' | IdeaKind)
                      }
                      aria-label="種別で絞り込み"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] text-slate-700 focus:outline-none"
                    >
                      <option value="all">全種別</option>
                      <option value="note">テキスト</option>
                      <option value="illustration">イラスト案</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={ideaSearchQuery}
                    onChange={(e) => setIdeaSearchQuery(e.target.value)}
                    placeholder="タイトル・本文・タグで検索..."
                    aria-label="アイディアをキーワード検索"
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                  />
                  {(ideaTagItems.length > 0 || selectedIdeaTags.length > 0) && (
                    <div className="border-t border-slate-100 pt-1.5">
                      <TagCloud
                        items={ideaTagItems}
                        selectedTags={selectedIdeaTags}
                        matchMode={ideaTagMatchMode}
                        onToggleTag={(tag) =>
                          setSelectedIdeaTags((prev) => toggleTagInSelection(prev, tag))
                        }
                        onChangeMatchMode={setIdeaTagMatchMode}
                        onClear={() => setSelectedIdeaTags([])}
                        activeMode={activeMode}
                        compact
                        maxVisible={8}
                        collapsible
                        defaultOpen={false}
                        totalMatchedCount={filteredIdeas.length}
                      />
                    </div>
                  )}
                  {filteredIdeas.length > 0 && (
                    <select
                      value={activeIdeaItem?.id ?? ''}
                      onChange={(e) => {
                        setSelectedIdeaId(e.target.value);
                        setIdeaLightboxIndex(null);
                      }}
                      aria-label="参照するアイディアを選択"
                      className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      {filteredIdeas.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.kind === 'illustration' ? '[イラスト] ' : ''}[
                          {IDEA_STATUS_META[item.status ?? 'spark'].label}] {item.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {activeIdeaItem ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeIdeaItem.kind === 'illustration' && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                              <Palette className="h-2.5 w-2.5" />
                              イラスト案
                            </span>
                          )}
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              IDEA_STATUS_META[activeIdeaItem.status ?? 'spark'].badgeClass
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                IDEA_STATUS_META[activeIdeaItem.status ?? 'spark'].dotClass
                              }`}
                            />
                            {IDEA_STATUS_META[activeIdeaItem.status ?? 'spark'].label}
                          </span>
                          {activeIdeaItem.folder && (
                            <span className="truncate font-code text-[10px] text-slate-400">
                              {activeIdeaItem.folder}/
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 text-xs font-semibold text-slate-900 break-words">
                          {activeIdeaItem.title}
                        </h4>
                      </div>
                      {onOpenIdea && (
                        <button
                          type="button"
                          onClick={() => onOpenIdea(activeIdeaItem.id)}
                          title="アイディア編集画面で開く"
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>開く</span>
                        </button>
                      )}
                    </div>

                    {/* Illustration metadata summary & moodboard preview */}
                    {activeIdeaItem.kind === 'illustration' && (() => {
                      const spec = activeIdeaItem.illustration;
                      const visibleImgs = filterReferenceImagesForMode(
                        activeIdeaItem.images,
                        activeMode
                      );
                      return (
                        <div className="space-y-2 rounded-md border border-violet-100 bg-violet-50/40 p-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-violet-900">
                            {spec?.purpose && (
                              <span className="rounded bg-white px-1.5 py-0.5 font-medium border border-violet-200/80">
                                {ILLUSTRATION_PURPOSE_META[spec.purpose].label}
                              </span>
                            )}
                            {spec?.aspectRatio && (
                              <span className="rounded bg-white px-1.5 py-0.5 font-code border border-violet-200/80">
                                {ILLUSTRATION_ASPECT_META[spec.aspectRatio].label}
                              </span>
                            )}
                            {spec?.sizeMemo && (
                              <span className="text-slate-600">{spec.sizeMemo}</span>
                            )}
                          </div>
                          {(spec?.composition || spec?.lighting || spec?.mood) && (
                            <div className="space-y-0.5 text-[10px] text-slate-700">
                              {spec.composition && <p>構図: {spec.composition}</p>}
                              {spec.lighting && <p>光・時間帯: {spec.lighting}</p>}
                              {spec.mood && <p>雰囲気: {spec.mood}</p>}
                            </div>
                          )}
                          {(spec?.colorPalette ?? []).length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {(spec?.colorPalette ?? []).map((sw, swIdx) => (
                                <span
                                  key={`${sw.hex}_${swIdx}`}
                                  title={`${sw.label || sw.hex} (${sw.hex})`}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] text-slate-600"
                                >
                                  <span
                                    className="h-2.5 w-2.5 rounded-xs border border-slate-300"
                                    style={{ backgroundColor: sw.hex }}
                                  />
                                  <span>{sw.label || sw.hex}</span>
                                </span>
                              ))}
                            </div>
                          )}
                          {visibleImgs.length > 0 && (
                            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                              {visibleImgs.map((img, idx) => (
                                <button
                                  key={img.id}
                                  type="button"
                                  onClick={() => setIdeaLightboxIndex(idx)}
                                  title={img.label || 'クリックで拡大'}
                                  className="group relative aspect-square overflow-hidden rounded border border-slate-200 bg-white"
                                >
                                  <img
                                    src={img.dataUrl}
                                    alt={img.label || '参考画像'}
                                    className="h-full w-full object-cover"
                                  />
                                  <span className="absolute right-0.5 bottom-0.5 rounded bg-slate-900/65 p-0.5 text-white opacity-0 group-hover:opacity-100">
                                    <Maximize2 className="h-2.5 w-2.5" />
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(activeIdeaItem.tags ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(activeIdeaItem.tags ?? []).map((tag) =>
                          onFilterByTag ? (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => onFilterByTag(tag)}
                              title={`「#${tag}」で左ツリーを横断絞り込み`}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                            >
                              #{tag}
                            </button>
                          ) : (
                            <span
                              key={tag}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              #{tag}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    <div className="max-h-72 overflow-y-auto rounded-md border border-slate-100 bg-slate-50/70 p-2.5 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
                      {activeIdeaItem.body.trim() || '（本文はまだ空です）'}
                    </div>

                    {/* Quick actions: Insert into scene / Copy */}
                    <div className="flex items-stretch gap-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={!scene || !activeIdeaItem.body.trim()}
                        onClick={() =>
                          handleInsertIdeaText(activeIdeaItem.id, activeIdeaItem.body)
                        }
                        title={
                          scene
                            ? 'このメモの本文をカーソル位置に挿入'
                            : 'シーン編集中に本文へ挿入できます'
                        }
                        className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                          insertedIdeaKey === activeIdeaItem.id
                            ? 'border-emerald-300 bg-emerald-600 text-white'
                            : isAdult
                              ? 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-700 hover:text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {insertedIdeaKey === activeIdeaItem.id ? (
                          <>
                            <Check className="h-3 w-3 shrink-0" />
                            <span>本文へ挿入しました</span>
                          </>
                        ) : (
                          <>
                            <CornerDownLeft className="h-3 w-3 shrink-0" />
                            <span>本文へ挿入</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!activeIdeaItem.body.trim()}
                        onClick={() =>
                          copyVariableNotation(
                            `idea:${activeIdeaItem.id}`,
                            activeIdeaItem.body
                          )
                        }
                        title="メモ本文をコピー"
                        className="inline-flex shrink-0 items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                      >
                        {copiedVarKey === `idea:${activeIdeaItem.id}` ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span className="text-emerald-700">済</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>コピー</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
                    {ideas.length === 0
                      ? 'アイディアがまだ登録されていません'
                      : '条件に一致するアイディアがありません'}
                  </div>
                )}
              </div>
            ) : referenceMode === 'world' ? (
              <div className="space-y-3">
                {/* Filter & Search */}
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedWorldFolderFilter}
                      onChange={(e) => setSelectedWorldFolderFilter(e.target.value)}
                      aria-label="世界観フォルダで絞り込み"
                      className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 focus:border-slate-400 focus:outline-none"
                    >
                      <option value="__all__">すべてのフォルダ</option>
                      {worldFolders.map((folder) => (
                        <option key={folder} value={folder}>
                          {folder}
                        </option>
                      ))}
                      <option value="__root__">ルート（未分類）</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={worldSearchQuery}
                    onChange={(e) => setWorldSearchQuery(e.target.value)}
                    placeholder="名称・概要・本文・タグで絞り込み..."
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                  {(worldTagItems.length > 0 || selectedWorldTags.length > 0) && (
                    <div className="border-t border-slate-100 pt-1.5">
                      <TagCloud
                        items={worldTagItems}
                        selectedTags={selectedWorldTags}
                        matchMode={worldTagMatchMode}
                        onToggleTag={(tag) =>
                          setSelectedWorldTags((prev) => toggleTagInSelection(prev, tag))
                        }
                        onChangeMatchMode={setWorldTagMatchMode}
                        onClear={() => setSelectedWorldTags([])}
                        activeMode={activeMode}
                        compact
                        maxVisible={8}
                        collapsible
                        defaultOpen={false}
                        totalMatchedCount={filteredWorldSettings.length}
                      />
                    </div>
                  )}

                  {filteredWorldSettings.length > 0 && (
                    <div className="max-h-36 overflow-y-auto space-y-0.5 border-t border-slate-100 pt-1.5">
                      {filteredWorldSettings.map((item) => {
                        const isSelected = activeWorldItem?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedWorldId(item.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] transition-colors ${
                              isSelected
                                ? isAdult
                                  ? 'bg-rose-100/80 font-semibold text-rose-900'
                                  : 'bg-slate-200/80 font-semibold text-slate-900'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span className="truncate">{item.name || item.id}</span>
                            {item.folder && (
                              <span className="shrink-0 text-[10px] font-normal text-slate-400">
                                {item.folder}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selected World Item Details */}
                {activeWorldItem ? (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                      <div className="border-b border-slate-100 pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900">
                            {activeWorldItem.name}
                          </div>
                          {activeWorldItem.folder && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 shrink-0">
                              {activeWorldItem.folder}
                            </span>
                          )}
                        </div>
                        {activeWorldItem.ruby && (
                          <div className="text-[11px] text-slate-400">{activeWorldItem.ruby}</div>
                        )}
                        {(activeWorldItem.tags ?? []).length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {(activeWorldItem.tags ?? []).map((tag) =>
                              onFilterByTag ? (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => onFilterByTag(tag)}
                                  title={`「#${tag}」で左ツリーを横断絞り込み`}
                                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  #{tag}
                                </button>
                              ) : (
                                <span
                                  key={tag}
                                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600"
                                >
                                  #{tag}
                                </span>
                              )
                            )}
                          </div>
                        )}
                      </div>

                      {visibleWorldImages.length > 0 && (() => {
                        const safeIdx = Math.min(selectedWorldImageIdx, visibleWorldImages.length - 1);
                        const activeImg = visibleWorldImages[safeIdx];
                        if (!activeImg) return null;
                        return (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setWorldLightboxIndex(safeIdx)}
                              className="group relative flex h-40 w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:14px_14px] focus:outline-none focus:ring-2 focus:ring-slate-400"
                              title="クリックして設定画像を拡大表示"
                            >
                              <img
                                src={activeImg.dataUrl}
                                alt={activeImg.label || activeWorldItem.name}
                                className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                              />
                              <span className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                                <Maximize2 className="h-2.5 w-2.5" />
                                拡大
                              </span>
                              {(activeImg.label || activeImg.visibility === 'adult_only') && (
                                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent px-2 pb-1 pt-4 text-left">
                                  <span className="truncate text-[10px] font-medium text-white">
                                    {activeImg.label || '設定画像'}
                                  </span>
                                  {activeImg.visibility === 'adult_only' && (
                                    <span className="shrink-0 rounded bg-rose-600/90 px-1 py-0.2 text-[9px] font-semibold text-white">
                                      R18
                                    </span>
                                  )}
                                </div>
                              )}
                            </button>

                            {visibleWorldImages.length > 1 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                                {visibleWorldImages.map((img, idx) => {
                                  const isSelected = idx === safeIdx;
                                  return (
                                    <button
                                      key={img.id}
                                      type="button"
                                      onClick={() => setSelectedWorldImageIdx(idx)}
                                      className={`relative h-10 w-10 shrink-0 overflow-hidden rounded border transition ${
                                        isSelected
                                          ? 'border-slate-900 ring-1 ring-slate-900/40'
                                          : 'border-slate-200 opacity-75 hover:opacity-100'
                                      } bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:10px_10px]`}
                                      title={img.label || `設定画像 ${idx + 1}`}
                                    >
                                      <img
                                        src={img.dataUrl}
                                        alt={img.label || `設定画像 ${idx + 1}`}
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Direct quote-insert into scene cursor (案②) */}
                            {(() => {
                              const imgRef = `world:${activeWorldItem.id}:${activeImg.id}`;
                              const caption = activeImg.label
                                ? `${activeWorldItem.name}（${activeImg.label}）`
                                : activeWorldItem.name;
                              const tagText = formatSceneImageTag(imgRef, caption);
                              const isInserted = insertedImgKey === imgRef;
                              const isCopied = copiedVarKey === `img:${imgRef}`;
                              return (
                                <div className="flex items-stretch gap-1">
                                  <button
                                    type="button"
                                    disabled={!scene}
                                    onClick={() =>
                                      handleInsertReferenceImage(imgRef, imgRef, caption)
                                    }
                                    title={
                                      scene
                                        ? 'この画像を本文のカーソル行へ引用挿入（容量増加なし）'
                                        : 'シーン編集中に本文のカーソル行へ引用挿入できます'
                                    }
                                    className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                      isInserted
                                        ? 'border-emerald-300 bg-emerald-600 text-white'
                                        : isAdult
                                          ? 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-700 hover:text-white'
                                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-800 hover:text-white'
                                    }`}
                                  >
                                    {isInserted ? (
                                      <>
                                        <Check className="h-3 w-3 shrink-0" />
                                        <span>カーソル行へ挿入しました</span>
                                      </>
                                    ) : (
                                      <>
                                        <CornerDownLeft className="h-3 w-3 shrink-0" />
                                        <span className="truncate">この画像を本文へ挿入</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyVariableNotation(`img:${imgRef}`, tagText)}
                                    title={`${tagText} をコピー`}
                                    className="flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                                  >
                                    {isCopied ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })()}

                      {activeWorldItem.summary && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">概要</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                            {activeWorldItem.summary}
                          </p>
                        </div>
                      )}

                      {activeWorldItem.details && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">詳細設定</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {activeWorldItem.details}
                          </p>
                        </div>
                      )}

                      {(activeWorldItem.customFields ?? []).length > 0 && (
                        <dl className="space-y-1.5 border-t border-slate-100 pt-2">
                          {(activeWorldItem.customFields ?? []).map((cf) => {
                            const hasNewline = cf.value.includes('\n');
                            return (
                              <div
                                key={cf.key}
                                className={`rounded bg-slate-50 px-2 py-1 ${
                                  hasNewline
                                    ? 'space-y-0.5'
                                    : 'flex items-center justify-between gap-2'
                                }`}
                              >
                                <dt className="text-slate-500 shrink-0">{cf.label}</dt>
                                <dd
                                  className={`font-medium text-slate-900 ${
                                    hasNewline
                                      ? 'whitespace-pre-wrap break-words leading-snug'
                                      : 'truncate'
                                  }`}
                                >
                                  {cf.value || '—'}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      )}

                      {(activeWorldItem.relatedCharacterIds ?? []).length > 0 && (
                        <div className="border-t border-slate-100 pt-2">
                          <div className="text-[11px] font-medium text-slate-500">
                            関連キャラクター
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(activeWorldItem.relatedCharacterIds ?? []).map((cid) => {
                              const char = characters.find((c) => c.id === cid);
                              return (
                                <span
                                  key={cid}
                                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700"
                                >
                                  {char?.common.name ?? cid}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {isAdult && activeWorldItem.enableAdultNote && activeWorldItem.adultNote && (
                        <div className="rounded-md border border-rose-200/80 bg-rose-50/50 p-2 space-y-0.5">
                          <div className="text-[11px] font-medium text-rose-800">
                            R18モード補足・裏設定
                          </div>
                          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-rose-950">
                            {activeWorldItem.adultNote}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* World Variables Quick Insert */}
                    {worldVariableItems.length > 0 && (
                      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="font-medium text-slate-600">
                            世界観変数記法（{activeWorldItem.name}）
                          </span>
                          <span>挿入 / コピー</span>
                        </div>
                        <div className="space-y-1.5">
                          {worldVariableItems.map((item) => (
                            <div key={item.key} className="flex items-stretch gap-1">
                              <button
                                type="button"
                                disabled={!scene}
                                onClick={() => onInsertSnippet(item.notation)}
                                title={
                                  scene
                                    ? `${item.notation} を本文に挿入`
                                    : 'シーン編集中にクリックで挿入できます'
                                }
                                className={`min-w-0 flex-1 rounded border px-2.5 py-1.5 text-left transition-colors disabled:opacity-55 ${
                                  isAdult
                                    ? 'border-rose-100 bg-rose-50/40 hover:bg-rose-100/60'
                                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-medium text-slate-600 truncate">
                                    {item.label}
                                  </span>
                                  <span
                                    className={`max-w-[55%] truncate text-[11px] font-semibold ${
                                      isAdult ? 'text-rose-700' : 'text-slate-900'
                                    }`}
                                  >
                                    → {item.value || '（未設定）'}
                                  </span>
                                </div>
                                <div className="mt-0.5 truncate font-code text-[10px] text-slate-500">
                                  {item.notation}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => copyVariableNotation(item.key, item.notation)}
                                title={`${item.notation} をコピー`}
                                className="flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                              >
                                {copiedVarKey === item.key ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
                    {worldSettings.length === 0
                      ? '世界観設定がまだ登録されていません'
                      : '条件に一致する世界観設定がありません'}
                  </div>
                )}
              </div>
            ) : (
              <>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-[11px] font-medium text-slate-500">
                  {detectedSpeaker ? 'カーソル行の発言者（自動検出）' : 'キャラクター参照'}
                </span>
                <select
                  value={resolvedChar?.id ?? ''}
                  onChange={(e) => setManualCharId(e.target.value)}
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 focus:outline-none"
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.common.name}
                    </option>
                  ))}
                </select>
              </div>

              {resolvedChar ? (
                <div className="mt-2.5 space-y-2 text-xs">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {resolvedChar.name}
                      <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                        {resolvedChar.ruby}
                      </span>
                    </div>
                    {(resolvedChar.gender ||
                      resolvedChar.ageDisplay ||
                      resolvedChar.occupation) && (
                      <div className="text-[11px] text-slate-500">
                        {[
                          resolvedChar.gender,
                          resolvedChar.ageDisplay,
                          resolvedChar.occupation,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </div>

                  {visibleCharImages.length > 0 && (() => {
                    const safeIdx = Math.min(selectedImageIdx, visibleCharImages.length - 1);
                    const activeImg = visibleCharImages[safeIdx];
                    if (!activeImg) return null;
                    return (
                      <div className="space-y-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(safeIdx)}
                          className="group relative flex h-40 w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:14px_14px] focus:outline-none focus:ring-2 focus:ring-slate-400"
                          title="クリックして設定画像を拡大表示"
                        >
                          <img
                            src={activeImg.dataUrl}
                            alt={activeImg.label || resolvedChar.name}
                            className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                          />
                          <span className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                            <Maximize2 className="h-2.5 w-2.5" />
                            拡大
                          </span>
                          {(activeImg.label || activeImg.visibility === 'adult_only') && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent px-2 pb-1 pt-4 text-left">
                              <span className="truncate text-[10px] font-medium text-white">
                                {activeImg.label || '設定画像'}
                              </span>
                              {activeImg.visibility === 'adult_only' && (
                                <span className="shrink-0 rounded bg-rose-600/90 px-1 py-0.2 text-[9px] font-semibold text-white">
                                  R18
                                </span>
                              )}
                            </div>
                          )}
                        </button>

                        {visibleCharImages.length > 1 && (
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                            {visibleCharImages.map((img, idx) => {
                              const isSelected = idx === safeIdx;
                              return (
                                <button
                                  key={img.id}
                                  type="button"
                                  onClick={() => setSelectedImageIdx(idx)}
                                  className={`relative h-10 w-10 shrink-0 overflow-hidden rounded border transition ${
                                    isSelected
                                      ? 'border-slate-900 ring-1 ring-slate-900/40'
                                      : 'border-slate-200 opacity-75 hover:opacity-100'
                                  } bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:10px_10px]`}
                                  title={img.label || `設定画像 ${idx + 1}`}
                                >
                                  <img
                                    src={img.dataUrl}
                                    alt={img.label || `設定画像 ${idx + 1}`}
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Direct quote-insert into scene cursor (案②) */}
                        {(() => {
                          const imgRef = `char:${resolvedChar.id}:${activeImg.id}`;
                          const caption = activeImg.label
                            ? `${resolvedChar.name}（${activeImg.label}）`
                            : resolvedChar.name;
                          const tagText = formatSceneImageTag(imgRef, caption);
                          const isInserted = insertedImgKey === imgRef;
                          const isCopied = copiedVarKey === `img:${imgRef}`;
                          return (
                            <div className="flex items-stretch gap-1">
                              <button
                                type="button"
                                disabled={!scene}
                                onClick={() =>
                                  handleInsertReferenceImage(imgRef, imgRef, caption)
                                }
                                title={
                                  scene
                                    ? 'この画像を本文のカーソル行へ引用挿入（容量増加なし）'
                                    : 'シーン編集中に本文のカーソル行へ引用挿入できます'
                                }
                                className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                  isInserted
                                    ? 'border-emerald-300 bg-emerald-600 text-white'
                                    : isAdult
                                      ? 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-700 hover:text-white'
                                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-800 hover:text-white'
                                }`}
                              >
                                {isInserted ? (
                                  <>
                                    <Check className="h-3 w-3 shrink-0" />
                                    <span>カーソル行へ挿入しました</span>
                                  </>
                                ) : (
                                  <>
                                    <CornerDownLeft className="h-3 w-3 shrink-0" />
                                    <span className="truncate">この画像を本文へ挿入</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyVariableNotation(`img:${imgRef}`, tagText)}
                                title={`${tagText} をコピー`}
                                className="flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                              >
                                {isCopied ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  <dl className="space-y-1.5 pt-1 text-xs">
                    {(
                      [
                        ['一人称', resolvedChar.firstPerson, 'firstPerson'],
                        ['二人称', resolvedChar.secondPerson, 'secondPerson'],
                        ['衣装', resolvedChar.costume, 'costume'],
                        ...(resolvedChar.affiliation
                          ? ([['所属', resolvedChar.affiliation, 'affiliation']] as const)
                          : []),
                        ...(resolvedChar.roleTitle
                          ? ([['肩書き・役職', resolvedChar.roleTitle, 'roleTitle']] as const)
                          : []),
                      ] as ReadonlyArray<readonly [string, string, string]>
                    ).map(([label, val, fieldKey]) => {
                      const locked = resolvedChar.lockedFields.includes(fieldKey);
                      const hasNewline = val.includes('\n');
                      return (
                        <div
                          key={fieldKey}
                          className={`rounded bg-slate-50 px-2 py-1 ${
                            hasNewline
                              ? 'space-y-0.5'
                              : 'flex items-center justify-between gap-2'
                          }`}
                        >
                          <dt className="flex items-center gap-1 text-slate-500">
                            <span>{label}</span>
                            {locked && (
                              <span title="一般モード値で固定中">
                                <Lock className="h-3 w-3 text-amber-600" />
                              </span>
                            )}
                          </dt>
                          <dd
                            className={`font-medium text-slate-900 ${
                              hasNewline ? 'whitespace-pre-wrap break-words leading-snug' : 'truncate'
                            }`}
                          >
                            {val || '—'}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>

                  {resolvedChar.relations.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-2">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                        <span>他キャラへの呼び方・関係性</span>
                        <span className="text-[10px] font-normal text-slate-400">挿入 / コピー</span>
                      </div>
                      <div className="space-y-1.5">
                        {resolvedChar.relations.map((rel) => {
                          const target = characters.find((c) => c.id === rel.targetCharacterId);
                          const targetLabel =
                            target?.common.name ?? `未登録 (${rel.targetCharacterId})`;
                          const callNotation = `{{${resolvedChar.id}.callPartner.${rel.targetCharacterId}}}`;
                          const relNotation = `{{${resolvedChar.id}.relationship.${rel.targetCharacterId}}}`;
                          const callCopyKey = `rel-card-call:${resolvedChar.id}:${rel.targetCharacterId}`;
                          const relCopyKey = `rel-card-rel:${resolvedChar.id}:${rel.targetCharacterId}`;

                          return (
                            <div
                              key={rel.targetCharacterId}
                              className="rounded border border-slate-200/70 bg-slate-50 px-2 py-1.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="flex min-w-0 items-center gap-1 text-slate-500 truncate">
                                  <span className="truncate">→ {targetLabel}</span>
                                  {rel.isAdultOverridden && (
                                    <span className="shrink-0 rounded bg-rose-100 px-1 py-0.2 text-[9px] font-semibold text-rose-700">
                                      R18
                                    </span>
                                  )}
                                </span>
                                <span className="font-medium text-slate-900 truncate">
                                  {rel.callPartner || '—'}
                                </span>
                              </div>
                              {rel.relationship && (
                                <p className="text-[11px] leading-snug text-slate-500">
                                  {rel.relationship}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <div className="flex flex-1 min-w-0 items-stretch gap-0.5">
                                  <button
                                    type="button"
                                    disabled={!scene}
                                    onClick={() => onInsertSnippet(callNotation)}
                                    title={
                                      scene
                                        ? `${callNotation} を本文へ挿入`
                                        : 'シーン編集中に本文へ挿入できます'
                                    }
                                    className={`inline-flex flex-1 min-w-0 items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-45 ${
                                      isAdult
                                        ? 'border-rose-200 bg-white text-rose-800 hover:bg-rose-50'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    <CornerDownLeft className="h-2.5 w-2.5 shrink-0" />
                                    <span className="truncate">呼び方を挿入</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyVariableNotation(callCopyKey, callNotation)}
                                    title={`${callNotation} をコピー`}
                                    className="inline-flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                                  >
                                    {copiedVarKey === callCopyKey ? (
                                      <Check className="h-3 w-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>

                                {rel.relationship && (
                                  <div className="flex flex-1 min-w-0 items-stretch gap-0.5">
                                    <button
                                      type="button"
                                      disabled={!scene}
                                      onClick={() => onInsertSnippet(relNotation)}
                                      title={
                                        scene
                                          ? `${relNotation} を本文へ挿入`
                                          : 'シーン編集中に本文へ挿入できます'
                                      }
                                      className={`inline-flex flex-1 min-w-0 items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-45 ${
                                        isAdult
                                          ? 'border-rose-200 bg-white text-rose-800 hover:bg-rose-50'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <CornerDownLeft className="h-2.5 w-2.5 shrink-0" />
                                      <span className="truncate">関係性を挿入</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => copyVariableNotation(relCopyKey, relNotation)}
                                      title={`${relNotation} をコピー`}
                                      className="inline-flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                                    >
                                      {copiedVarKey === relCopyKey ? (
                                        <Check className="h-3 w-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-1">
                    <div className="text-[11px] font-medium text-slate-500">口調</div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                      {resolvedChar.speechStyle}
                    </p>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-slate-500">性格</div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                      {resolvedChar.personality}
                    </p>
                  </div>

                  {(resolvedChar.hairstyle ||
                    resolvedChar.facialFeatures ||
                    resolvedChar.height ||
                    resolvedChar.weight ||
                    resolvedChar.bodyType ||
                    resolvedChar.posture ||
                    resolvedChar.hobbies) && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-2">
                      {(resolvedChar.height || resolvedChar.weight || resolvedChar.bodyType) && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            体格（身長 / 体重 / 体型・3サイズ）
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-700 tabular-nums">
                            {[resolvedChar.height, resolvedChar.weight, resolvedChar.bodyType]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      )}
                      {resolvedChar.hairstyle && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">髪型・髪色</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.hairstyle}
                          </p>
                        </div>
                      )}
                      {resolvedChar.facialFeatures && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">顔立ち・瞳</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.facialFeatures}
                          </p>
                        </div>
                      )}
                      {resolvedChar.posture && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            ポーズ / 姿勢・所作
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.posture}
                          </p>
                        </div>
                      )}
                      {resolvedChar.hobbies && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">
                            趣味・趣向
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.hobbies}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {(resolvedChar.skills ||
                    resolvedChar.specialAbilities ||
                    resolvedChar.weaknesses) && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-2">
                      <div className="text-[10px] font-semibold tracking-wide text-slate-400">
                        能力・スキル
                      </div>
                      {resolvedChar.skills && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">特技</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.skills}
                          </p>
                        </div>
                      )}
                      {resolvedChar.specialAbilities && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">特殊能力</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.specialAbilities}
                          </p>
                        </div>
                      )}
                      {resolvedChar.weaknesses && (
                        <div>
                          <div className="text-[11px] font-medium text-slate-500">弱点・苦手</div>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">
                            {resolvedChar.weaknesses}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {resolvedChar.extraCommonFields.length > 0 &&
                    (() => {
                      const hasAnyCategory = resolvedChar.extraCommonFields.some(
                        (ef) => Boolean(ef.category)
                      );
                      if (!hasAnyCategory) {
                        return (
                          <dl className="space-y-1.5 border-t border-slate-100 pt-2 text-xs">
                            {resolvedChar.extraCommonFields.map((ef) => {
                              const hasNewline = ef.value.includes('\n');
                              return (
                                <div
                                  key={ef.key}
                                  className={`rounded bg-slate-50 px-2 py-1 ${
                                    hasNewline
                                      ? 'space-y-0.5'
                                      : 'flex items-center justify-between gap-2'
                                  }`}
                                >
                                  <dt className="text-slate-500 truncate">{ef.label}</dt>
                                  <dd
                                    className={`font-medium text-slate-900 ${
                                      hasNewline
                                        ? 'whitespace-pre-wrap break-words leading-snug'
                                        : 'truncate'
                                    }`}
                                  >
                                    {ef.value || '—'}
                                  </dd>
                                </div>
                              );
                            })}
                          </dl>
                        );
                      }

                      const grouped = new Map<
                        string,
                        typeof resolvedChar.extraCommonFields
                      >();
                      for (const ef of resolvedChar.extraCommonFields) {
                        const cat = ef.category?.trim() || '追加した共通項目';
                        const list = grouped.get(cat) ?? [];
                        list.push(ef);
                        grouped.set(cat, list);
                      }

                      const orderedCategories: string[] = [];
                      for (const std of STANDARD_CHARACTER_CATEGORIES) {
                        if (grouped.has(std)) orderedCategories.push(std);
                      }
                      for (const cat of grouped.keys()) {
                        if (
                          cat !== '追加した共通項目' &&
                          !orderedCategories.includes(cat)
                        ) {
                          orderedCategories.push(cat);
                        }
                      }
                      if (grouped.has('追加した共通項目')) {
                        orderedCategories.push('追加した共通項目');
                      }

                      return (
                        <div className="space-y-2.5 border-t border-slate-100 pt-2">
                          {orderedCategories.map((cat) => {
                            const list = grouped.get(cat) ?? [];
                            return (
                              <div key={cat} className="space-y-1">
                                <div className="text-[10px] font-semibold tracking-wide text-slate-400">
                                  {cat}
                                </div>
                                <dl className="space-y-1.5 text-xs">
                                  {list.map((ef) => {
                                    const hasNewline = ef.value.includes('\n');
                                    return (
                                      <div
                                        key={ef.key}
                                        className={`rounded bg-slate-50 px-2 py-1 ${
                                          hasNewline
                                            ? 'space-y-0.5'
                                            : 'flex items-center justify-between gap-2'
                                        }`}
                                      >
                                        <dt className="text-slate-500 truncate">{ef.label}</dt>
                                        <dd
                                          className={`font-medium text-slate-900 ${
                                            hasNewline
                                              ? 'whitespace-pre-wrap break-words leading-snug'
                                              : 'truncate'
                                          }`}
                                        >
                                          {ef.value || '—'}
                                        </dd>
                                      </div>
                                    );
                                  })}
                                </dl>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}

                  {resolvedChar.customFields.length > 0 && (
                    <dl className="space-y-1.5 border-t border-slate-100 pt-2 text-xs">
                      {resolvedChar.customFields.map((cf) => {
                        const hasNewline = cf.value.includes('\n');
                        return (
                          <div
                            key={cf.key}
                            className={`rounded bg-slate-50 px-2 py-1 ${
                              hasNewline
                                ? 'space-y-0.5'
                                : 'flex items-center justify-between gap-2'
                            }`}
                          >
                            <dt className="flex items-center gap-1 text-slate-500 truncate">
                              <span className="truncate">{cf.label}</span>
                              {cf.locked && (
                                <span title="一般モード値で固定中">
                                  <Lock className="h-3 w-3 text-amber-600" />
                                </span>
                              )}
                            </dt>
                            <dd
                              className={`font-medium text-slate-900 ${
                                hasNewline
                                  ? 'whitespace-pre-wrap break-words leading-snug'
                                  : 'truncate'
                              }`}
                            >
                              {cf.value || '—'}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  )}
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-slate-400">
                  キャラクターが登録されていません
                </p>
              )}
            </div>

            {/* Mode-specific Quick Snippets & Character Variables */}
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  {isAdult ? 'R18 クイック定型文・構成枠' : '一般用 クイック定型文'}
                </span>
                <span className="text-[10px] text-slate-400">クリックで挿入</span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] font-medium text-slate-400">
                  定型文・分岐ブロック
                </div>
                {quickTemplates.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={!scene}
                    onClick={() => onInsertSnippet(item.snippet, item.caretBefore)}
                    className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition-colors disabled:opacity-40 ${
                      isAdult
                        ? 'border-rose-100 bg-rose-50/50 text-rose-900 hover:bg-rose-100/70'
                        : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate font-code text-[11px]">{item.label}</span>
                  </button>
                ))}
              </div>

              {resolvedChar && characterVariableItems.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-medium">
                      キャラ変数記法（{resolvedChar.name}）
                    </span>
                    <span>挿入 / コピー</span>
                  </div>

                  <div className="space-y-1.5">
                    {characterVariableItems.map((item) => (
                      <div key={item.key} className="flex items-stretch gap-1">
                        <button
                          type="button"
                          disabled={!scene}
                          onClick={() => onInsertSnippet(item.notation)}
                          title={
                            scene
                              ? `${item.notation} を本文に挿入`
                              : 'シーン編集中にクリックで挿入できます'
                          }
                          className={`min-w-0 flex-1 rounded border px-2.5 py-1.5 text-left transition-colors disabled:opacity-55 ${
                            isAdult
                              ? 'border-rose-100 bg-rose-50/40 hover:bg-rose-100/60'
                              : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1 text-[11px] font-medium text-slate-600 truncate">
                              <span className="truncate">{item.label}</span>
                              {item.locked && (
                                <Lock className="h-2.5 w-2.5 shrink-0 text-amber-600" />
                              )}
                            </span>
                            <span
                              className={`max-w-[52%] truncate text-[11px] font-semibold ${
                                isAdult ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              → {item.value || '（未設定）'}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-code text-[10px] text-slate-500">
                            {item.notation}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => copyVariableNotation(item.key, item.notation)}
                          title={`${item.notation} をコピー`}
                          className="flex shrink-0 items-center justify-center rounded border border-slate-200 bg-white px-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                        >
                          {copiedVarKey === item.key ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: Fast Proofread (Zero-AI) */}
        {activeTab === 'proofread' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>ルールベース即時校正（AI不使用）</span>
              <span className="font-code tabular-nums text-slate-500">
                {issues.length} 件
              </span>
            </div>

            {!scene ? (
              <div className="rounded-lg border border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
                シーンを選択するとリアルタイム校正を実行します。
              </div>
            ) : issues.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 text-center">
                <CheckCircle2 className="mx-auto h-5 w-5 text-emerald-600" />
                <p className="mt-1.5 text-xs font-semibold text-emerald-900">
                  検出された問題はありません
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  {scene.format === 'manga'
                    ? '一人称・括弧の整合性と、コマ数・セリフ文字数のバランスが取れています。'
                    : '一人称の一貫性とカギ括弧「」の整合性が取れています。'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {issues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => onJumpToLine(issue.line)}
                    className="w-full rounded-lg border border-amber-200 bg-white p-2.5 text-left hover:bg-amber-50/50 transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1 font-medium text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        <span>
                          {issue.category === 'firstPerson'
                            ? '一人称の不整合'
                            : issue.category === 'brackets'
                              ? '括弧の閉じ忘れ'
                              : issue.category === 'manga'
                                ? 'コマ・字数バランス'
                                : '記法エラー'}
                        </span>
                      </span>
                      <span className="font-code text-slate-500 tabular-nums">
                        L{issue.line}:{issue.column}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-slate-800">
                      {issue.message}
                    </p>
                    {issue.snippet && (
                      <p className="mt-1 truncate rounded bg-slate-50 px-1.5 py-0.5 font-code text-[11px] text-slate-500">
                        {issue.snippet}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: App Usage Guide (kept mounted via hidden so search & open sections persist) */}
        <div className={activeTab === 'guide' ? '' : 'hidden'}>
          <UsageGuideTab activeMode={activeMode} selectedItemType={selectedItemType} />
        </div>
      </div>

      <ImageLightboxModal
        images={visibleCharImages}
        activeIndex={lightboxIndex}
        onChangeIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
        altFallback={resolvedChar ? `${resolvedChar.name}の設定画像` : 'キャラクター設定画像'}
      />

      <ImageLightboxModal
        images={visibleWorldImages}
        activeIndex={worldLightboxIndex}
        onChangeIndex={setWorldLightboxIndex}
        onClose={() => setWorldLightboxIndex(null)}
        altFallback={activeWorldItem ? `${activeWorldItem.name}の設定画像` : '世界観設定画像'}
      />

      <ImageLightboxModal
        images={filterReferenceImagesForMode(activeIdeaItem?.images, activeMode)}
        activeIndex={ideaLightboxIndex}
        onChangeIndex={setIdeaLightboxIndex}
        onClose={() => setIdeaLightboxIndex(null)}
        altFallback={activeIdeaItem ? `${activeIdeaItem.title}の参考画像` : 'イラスト案の参考画像'}
      />

      <ImageLightboxModal
        images={visibleIllustImages}
        activeIndex={illustLightboxIndex}
        onChangeIndex={setIllustLightboxIndex}
        onClose={() => setIllustLightboxIndex(null)}
        altFallback={activeIllustItem ? `${activeIllustItem.title}のイラスト` : 'イラスト'}
      />
    </aside>
  );
};
