import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  FolderPlus,
  HardDrive,
  History,
  ImageDown,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ActiveMode } from '../types/scenario';
import type { LocalProjectSummary, StorageDiagnostics } from '../utils/storageManager';
import { formatBackupByteSize } from '../utils/workspaceBackup';

interface LocalProjectsModalProps {
  isOpen: boolean;
  activeMode: ActiveMode;
  activeProjectId: string;
  projects: LocalProjectSummary[];
  diagnostics: StorageDiagnostics | null;
  isIOSSafariTab: boolean;
  initialTab?: 'projects' | 'storage';
  onClose: () => void;
  onSwitchProject: (projectId: string) => Promise<void>;
  onCreateBlankProject: (title: string) => Promise<void>;
  onCreateSampleProject: () => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onRenameProject: (projectId: string, newTitle: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRequestPersist: () => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onRunMediaGc: () => Promise<number>;
  onOpenBackup: (tab: 'export' | 'import') => void;
  onOpenHistory: () => void;
  onOpenTagManager: () => void;
  onOpenImageExport: () => void;
}

function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const LocalProjectsModal: React.FC<LocalProjectsModalProps> = ({
  isOpen,
  activeMode,
  activeProjectId,
  projects,
  diagnostics,
  isIOSSafariTab,
  initialTab = 'projects',
  onClose,
  onSwitchProject,
  onCreateBlankProject,
  onCreateSampleProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onRequestPersist,
  onRefreshDiagnostics,
  onRunMediaGc,
  onOpenBackup,
  onOpenHistory,
  onOpenTagManager,
  onOpenImageExport,
}) => {
  const [activeTab, setActiveTab] = useState<'projects' | 'storage'>(initialTab);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const isAdult = activeMode === 'adult';

  useEffect(() => {
    if (!isOpen) {
      setShowNewForm(false);
      setNewProjectTitle('');
      setEditingId(null);
      setConfirmDeleteId(null);
      setBusyKey(null);
      setFeedback(null);
      return;
    }
    setActiveTab(initialTab);
    void onRefreshDiagnostics();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyKey) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, initialTab, busyKey, onClose, onRefreshDiagnostics]);

  if (!isOpen) return null;

  const handleCreateBlank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey('create-blank');
    setFeedback(null);
    try {
      await onCreateBlankProject(newProjectTitle.trim() || '新しい作品');
      setNewProjectTitle('');
      setShowNewForm(false);
      onClose();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '新規プロジェクトの作成に失敗しました。',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSwitch = async (id: string) => {
    if (busyKey) return;
    if (id === activeProjectId) {
      onClose();
      return;
    }
    setBusyKey(`switch-${id}`);
    setFeedback(null);
    try {
      await onSwitchProject(id);
      onClose();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'プロジェクトの切替に失敗しました。',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`dup-${id}`);
    setFeedback(null);
    try {
      await onDuplicateProject(id);
      setFeedback({ kind: 'info', text: 'プロジェクトを複製して開きました。' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '複製に失敗しました。',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveRename = async (id: string) => {
    if (busyKey || !editingTitle.trim()) {
      setEditingId(null);
      return;
    }
    setBusyKey(`rename-${id}`);
    try {
      await onRenameProject(id, editingTitle.trim());
      setEditingId(null);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`del-${id}`);
    setFeedback(null);
    try {
      await onDeleteProject(id);
      setConfirmDeleteId(null);
      setFeedback({ kind: 'info', text: 'プロジェクトを削除しました。' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '削除に失敗しました。',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleGc = async () => {
    if (busyKey) return;
    setBusyKey('gc');
    setFeedback(null);
    try {
      const removed = await onRunMediaGc();
      await onRefreshDiagnostics();
      setFeedback({
        kind: 'info',
        text:
          removed > 0
            ? `未使用の画像データ ${removed} 件を整理しました。`
            : '未使用の画像データはありませんでした（最適化済み）。',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const usagePercent =
    diagnostics?.usageRatio !== null && diagnostics?.usageRatio !== undefined
      ? Math.min(100, Math.round(diagnostics.usageRatio * 1000) / 10)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busyKey) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-projects-modal-title"
        className="flex max-h-[92dvh] sm:max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 sm:px-5 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Database className={`h-4 w-4 shrink-0 ${isAdult ? 'text-rose-700' : 'text-slate-700'}`} />
            <div className="min-w-0">
              <h2
                id="local-projects-modal-title"
                className="truncate text-sm font-semibold text-slate-900"
              >
                ローカルプロジェクト・端末管理
              </h2>
              <p className="text-[11px] text-slate-500">
                完全オフライン · 端末内 IndexedDB（{projects.length}件）
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!!busyKey}
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
              activeTab === 'projects'
                ? isAdult
                  ? 'border-rose-700 text-rose-800'
                  : 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <HardDrive className="h-4 w-4" />
            <span>プロジェクト一覧（{projects.length}）</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('storage')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
              activeTab === 'storage'
                ? isAdult
                  ? 'border-rose-700 text-rose-800'
                  : 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>容量・ツール・PWA保護</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.kind === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {activeTab === 'projects' ? (
            <div className="space-y-3.5">
              {/* Top Action Row */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewForm((prev) => !prev)}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-colors ${
                    isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                  }`}
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>新規プロジェクト作成</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBackup('import');
                  }}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="h-4 w-4 text-slate-500" />
                  <span>PCバックアップから追加</span>
                </button>
              </div>

              {/* Inline Create New Project Form */}
              {showNewForm && (
                <form
                  onSubmit={(e) => void handleCreateBlank(e)}
                  className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-3"
                >
                  <div className="text-xs font-semibold text-slate-800">
                    端末内に新しいプロジェクトを追加
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newProjectTitle}
                      onChange={(e) => setNewProjectTitle(e.target.value)}
                      placeholder="作品タイトル（例: 蒼穹のクロニクル）"
                      className="min-h-[42px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={!!busyKey}
                      className={`min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                        isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                      }`}
                    >
                      白紙で作成
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span>現在のプロジェクトはそのまま保存されます。</span>
                    <button
                      type="button"
                      disabled={!!busyKey}
                      onClick={async () => {
                        setBusyKey('create-sample');
                        try {
                          await onCreateSampleProject();
                          setShowNewForm(false);
                          onClose();
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="underline hover:text-slate-800"
                    >
                      サンプル構成で追加
                    </button>
                  </div>
                </form>
              )}

              {/* Project List */}
              <div className="space-y-2.5">
                {projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const isEditing = editingId === proj.id;
                  const isConfirmDelete = confirmDeleteId === proj.id;

                  return (
                    <div
                      key={proj.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isActive
                          ? isAdult
                            ? 'border-rose-300 bg-rose-50/40'
                            : 'border-slate-400 bg-slate-50/80'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void handleSaveRename(proj.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                className="min-h-[38px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm font-medium text-slate-900 focus:outline-none"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveRename(proj.id)}
                                className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-800 text-white"
                                aria-label="タイトルを確定"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSwitch(proj.id)}
                                className="text-left text-sm font-semibold text-slate-900 truncate hover:underline"
                              >
                                {proj.title}
                              </button>
                              {isActive && (
                                <span
                                  className={`shrink-0 text-[11px] font-semibold ${
                                    isAdult ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  ● 開いています
                                </span>
                              )}
                            </div>
                          )}

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="tabular-nums">シーン {proj.sceneCount}</span>
                            <span className="tabular-nums">キャラ {proj.characterCount}</span>
                            <span className="tabular-nums">プロット {proj.plotCount}</span>
                            {(proj.imageCount > 0 || proj.mangaNamePageCount > 0) && (
                              <span className="tabular-nums">
                                画像 {proj.imageCount} · ネーム {proj.mangaNamePageCount}P
                              </span>
                            )}
                            <span>· 更新 {formatDateShort(proj.updatedAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              disabled={!!busyKey}
                              onClick={() => void handleSwitch(proj.id)}
                              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                                isAdult
                                  ? 'bg-rose-700 hover:bg-rose-800'
                                  : 'bg-slate-800 hover:bg-slate-900'
                              }`}
                            >
                              {busyKey === `switch-${proj.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                '開く'
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!!busyKey}
                            onClick={() => {
                              setEditingId(proj.id);
                              setEditingTitle(proj.title);
                            }}
                            title="タイトル変更"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!!busyKey}
                            onClick={() => void handleDuplicate(proj.id)}
                            title="複製"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          {projects.length > 1 && (
                            <button
                              type="button"
                              disabled={!!busyKey}
                              onClick={() =>
                                setConfirmDeleteId(isConfirmDelete ? null : proj.id)
                              }
                              title="削除"
                              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isConfirmDelete && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                          <span>「{proj.title}」と履歴を端末から完全削除しますか？</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600"
                            >
                              キャンセル
                            </button>
                            <button
                              type="button"
                              disabled={!!busyKey}
                              onClick={() => void handleDelete(proj.id)}
                              className="min-h-[34px] rounded bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800"
                            >
                              削除する
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Storage Usage & Persistence Diagnostics */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-slate-700" />
                    <span className="text-xs font-semibold text-slate-900">
                      端末内ストレージ使用状況（IndexedDB）
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefreshDiagnostics()}
                    className="flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>更新</span>
                  </button>
                </div>

                {diagnostics ? (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-slate-600">使用量 / 利用可能目安</span>
                        <span className="font-code font-semibold text-slate-900 tabular-nums">
                          {diagnostics.usageBytes !== null
                            ? formatBackupByteSize(diagnostics.usageBytes)
                            : '計測不可'}
                          {' / '}
                          {diagnostics.quotaBytes !== null
                            ? formatBackupByteSize(diagnostics.quotaBytes)
                            : '--'}
                          {usagePercent !== null ? ` (${usagePercent}%)` : ''}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            usagePercent !== null && usagePercent > 80
                              ? 'bg-rose-600'
                              : isAdult
                                ? 'bg-rose-600'
                                : 'bg-slate-800'
                          }`}
                          style={{ width: `${Math.max(2, usagePercent ?? 4)}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1 text-[11px]">
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <div className="text-slate-500">ストレージ永続化</div>
                        <div className="mt-1 flex items-center gap-1.5 font-semibold">
                          {diagnostics.persisted === true ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-800">保護済み（Persisted）</span>
                            </>
                          ) : diagnostics.persisted === false ? (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                              <span className="text-amber-800">標準（自動整理対象）</span>
                            </>
                          ) : (
                            <span className="text-slate-600">確認不可</span>
                          )}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <div className="text-slate-500">重複排除済み画像</div>
                        <div className="mt-1 font-code font-semibold text-slate-900 tabular-nums">
                          {diagnostics.mediaBlobCount}件 ·{' '}
                          {formatBackupByteSize(diagnostics.mediaTotalBytes)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {diagnostics.persistSupported && diagnostics.persisted !== true && (
                        <button
                          type="button"
                          onClick={() => void onRequestPersist()}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-slate-600" />
                          <span>永続化を要求</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!!busyKey}
                        onClick={() => void handleGc()}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {busyKey === 'gc' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Database className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span>未使用画像を整理</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500">容量情報を読み込み中...</div>
                )}
              </div>

              {/* iOS Safari Normal Tab Guidance */}
              {isIOSSafariTab && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-2.5 text-xs text-amber-950">
                  <div className="flex items-start gap-2 font-semibold">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>iOS / iPadOS Safari 通常タブでご利用中の注意点</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-900">
                    1. Safari 通常タブの保存データは、7日間アクセスがない場合に OS 側で削除されるリスクがあります。定期的なバックアップ書き出し、または「ホーム画面に追加（PWA）」での運用をおすすめします。
                    <br />
                    2. ホーム画面へ追加すると通常タブとは<strong>別の保存領域</strong>になるため、必ず<strong>先にバックアップ（.zip / .json）を書き出してから</strong>ホーム画面アプリ側で読み込んでください。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBackup('export');
                    }}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>今すぐバックアップを書き出す</span>
                  </button>
                </div>
              )}

              {/* Utility Tools Quick Access */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">プロジェクト補助ツール</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBackup('export');
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Archive className="h-4 w-4 text-slate-600 shrink-0" />
                    <span>バックアップ移行</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHistory();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <History className="h-4 w-4 text-slate-600 shrink-0" />
                    <span>履歴スナップショット</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTagManager();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Tags className="h-4 w-4 text-slate-600 shrink-0" />
                    <span>タグ一括管理</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenImageExport();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <ImageDown className="h-4 w-4 text-slate-600 shrink-0" />
                    <span>画像アセット書出</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-4 sm:px-5 py-3 pb-safe text-[11px] text-slate-500">
          <span>FolioCraft Mobile · 完全ローカル完結</span>
          <button
            type="button"
            disabled={!!busyKey}
            onClick={onClose}
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
