import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileJson,
  FolderArchive,
  HardDrive,
  Loader2,
  Share2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { ActiveMode, ScenarioWorkspace, StorageMode } from '../types/scenario';
import {
  buildBackupFilename,
  canShareBackupFiles,
  countWorkspaceAssets,
  createWorkspaceJsonBackupBlob,
  createWorkspaceZipBlob,
  formatBackupByteSize,
  formatBackupFormatLabel,
  parseWorkspaceBackupFile,
  shareBackupBlob,
  triggerBlobDownload,
  type ParsedBackupPackage,
} from '../utils/workspaceBackup';

export interface BackupImportOptions {
  createSafetySnapshot: boolean;
  disconnectFolderBeforeApply: boolean;
}

interface BackupTransferModalProps {
  isOpen: boolean;
  workspace: ScenarioWorkspace;
  activeMode: ActiveMode;
  storageMode: StorageMode;
  directoryName?: string;
  initialTab?: 'export' | 'import';
  onClose: () => void;
  onBeforeExport?: () => Promise<void>;
  onImportWorkspace: (
    pkg: ParsedBackupPackage,
    options: BackupImportOptions
  ) => Promise<{ ok: boolean; error?: string }>;
}

function formatDateTime(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BackupTransferModal: React.FC<BackupTransferModalProps> = ({
  isOpen,
  workspace,
  activeMode,
  storageMode,
  directoryName,
  initialTab = 'export',
  onClose,
  onBeforeExport,
  onImportWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'import'>(initialTab);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<ParsedBackupPackage | null>(null);
  const [createSafetySnapshot, setCreateSafetySnapshot] = useState(true);
  const [disconnectFolderBeforeApply, setDisconnectFolderBeforeApply] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdult = activeMode === 'adult';
  const isFilesystem = storageMode === 'filesystem';
  const shareSupported = useMemo(() => canShareBackupFiles(), []);
  const currentCounts = useMemo(() => countWorkspaceAssets(workspace), [workspace]);

  useEffect(() => {
    if (!isOpen) {
      setBusyAction(null);
      setFeedback(null);
      setIsDragOver(false);
      setParsedPreview(null);
      setCreateSafetySnapshot(true);
      setDisconnectFolderBeforeApply(false);
      return;
    }
    setActiveTab(initialTab);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, initialTab, busyAction, onClose]);

  if (!isOpen) return null;

  const handleExport = async (format: 'zip' | 'json', viaShare = false) => {
    if (busyAction) return;
    setBusyAction(format);
    setFeedback(null);
    try {
      if (onBeforeExport) {
        await onBeforeExport();
      }
      const now = new Date();
      const filename = buildBackupFilename(
        workspace.project.title,
        format === 'zip' ? 'zip' : 'foliocraft.json',
        now
      );
      const blob =
        format === 'zip'
          ? createWorkspaceZipBlob(workspace, now)
          : createWorkspaceJsonBackupBlob(workspace, now);

      if (viaShare) {
        const shareResult = await shareBackupBlob(
          filename,
          blob,
          `${workspace.project.title} バックアップ`
        );
        if (shareResult === 'shared') {
          setFeedback({
            kind: 'success',
            text: `「${filename}」（${formatBackupByteSize(blob.size)}）を共有しました。`,
          });
          return;
        }
        if (shareResult === 'cancelled') {
          setFeedback({ kind: 'info', text: '共有をキャンセルしました。' });
          return;
        }
      }

      triggerBlobDownload(filename, blob);
      setFeedback({
        kind: 'success',
        text: `「${filename}」（${formatBackupByteSize(blob.size)}）を書き出しました。`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'バックアップの書き出しに失敗しました。';
      setFeedback({ kind: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectBackupFile = async (file: File | null | undefined) => {
    if (!file || busyAction) return;
    setBusyAction('parse');
    setFeedback(null);
    setParsedPreview(null);
    try {
      const parsed = await parseWorkspaceBackupFile(file);
      setParsedPreview(parsed);
      setActiveTab('import');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'バックアップファイルの解析に失敗しました。';
      setFeedback({ kind: 'error', text: msg });
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedPreview || busyAction) return;
    setBusyAction('import');
    setFeedback(null);
    try {
      const result = await onImportWorkspace(parsedPreview, {
        createSafetySnapshot,
        disconnectFolderBeforeApply: isFilesystem && disconnectFolderBeforeApply,
      });
      if (!result.ok) {
        setFeedback({
          kind: 'error',
          text: result.error ?? 'プロジェクトの読み込みに失敗しました。',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-transfer-modal-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Archive
              className={`h-4 w-4 shrink-0 ${isAdult ? 'text-rose-700' : 'text-slate-700'}`}
            />
            <div className="min-w-0">
              <h2
                id="backup-transfer-modal-title"
                className="truncate text-sm font-semibold text-slate-900"
              >
                共通バックアップ書き出し・読み込み（.zip / .json）
              </h2>
              <p className="text-[11px] text-slate-500">
                PC・タブレット・スマホ間のローカル移行と丸ごとバックアップ（完全オフライン処理）
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onClose}
            aria-label="閉じる"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex border-b border-slate-200 bg-slate-50/70 px-5">
          <button
            type="button"
            disabled={!!busyAction}
            onClick={() => {
              setActiveTab('export');
              setFeedback(null);
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'export'
                ? isAdult
                  ? 'border-rose-700 text-rose-800'
                  : 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>書き出し（バックアップ作成）</span>
          </button>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={() => {
              setActiveTab('import');
              setFeedback(null);
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'import'
                ? isAdult
                  ? 'border-rose-700 text-rose-800'
                  : 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>読み込み（復元・他端末から移行）</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {feedback && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                feedback.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : feedback.kind === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {feedback.kind === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    feedback.kind === 'error' ? 'text-rose-600' : 'text-slate-500'
                  }`}
                />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {activeTab === 'export' ? (
            <div className="space-y-4">
              {/* Current Workspace Summary */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500">書き出し対象</div>
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {workspace.project.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <HardDrive className="h-3.5 w-3.5 text-slate-500" />
                    <span>
                      {isFilesystem
                        ? `フォルダ連携中: ${directoryName ?? ''}`
                        : 'ブラウザ内保存（IndexedDB）'}
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600 sm:grid-cols-4">
                  <div>
                    シーン <span className="font-code font-semibold text-slate-900">{currentCounts.scenes}</span>
                  </div>
                  <div>
                    キャラ <span className="font-code font-semibold text-slate-900">{currentCounts.characters}</span>
                  </div>
                  <div>
                    世界観 <span className="font-code font-semibold text-slate-900">{currentCounts.worldSettings}</span>
                  </div>
                  <div>
                    プロット <span className="font-code font-semibold text-slate-900">{currentCounts.plots}</span>
                  </div>
                  <div>
                    アイディア <span className="font-code font-semibold text-slate-900">{currentCounts.ideas}</span>
                  </div>
                  <div>
                    イラスト <span className="font-code font-semibold text-slate-900">{currentCounts.illustrations}</span>
                  </div>
                  <div>
                    添付画像 <span className="font-code font-semibold text-slate-900">{currentCounts.images}</span>
                  </div>
                  <div>
                    ネーム頁 <span className="font-code font-semibold text-slate-900">{currentCounts.mangaNamePages}</span>
                  </div>
                </div>
              </div>

              {/* ZIP Export Card (Recommended) */}
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FolderArchive
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        isAdult ? 'text-rose-700' : 'text-slate-700'
                      }`}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-semibold text-slate-900">
                          ZIP パッケージで書き出し（.zip）
                        </h3>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            isAdult
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-800 text-white'
                          }`}
                        >
                          推奨・PCフォルダ互換
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-600">
                        PC 版の連携フォルダ構成（<span className="font-code">project.json</span> /{' '}
                        <span className="font-code">scenes/</span> /{' '}
                        <span className="font-code">characters/</span> 等）をそのまま圧縮して書き出します。PC で解凍すればそのまま「フォルダ連携」で開けるほか、モバイル版への移行にも最適です。
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 pl-7">
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => void handleExport('zip', false)}
                    className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-50 ${
                      isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                    }`}
                  >
                    {busyAction === 'zip' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>.zip をダウンロード</span>
                  </button>
                  {shareSupported && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => void handleExport('zip', true)}
                      className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>共有（AirDrop / ファイル保存）</span>
                    </button>
                  )}
                </div>
              </div>

              {/* JSON Export Card */}
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex items-start gap-2.5">
                  <FileJson className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      単一バックアップ JSON で書き出し（.foliocraft.json）
                    </h3>
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      全設定・本文・画像・ネームを 1 つの JSON ファイルにまとめて保存します。既存の履歴スナップショット（<span className="font-code">snapshot_*.json</span>）と同じデータ構造で、モバイル版や別ブラウザへの手軽な受け渡しに使えます。
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 pl-7">
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => void handleExport('json', false)}
                    className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busyAction === 'json' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>.foliocraft.json をダウンロード</span>
                  </button>
                  {shareSupported && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => void handleExport('json', true)}
                      className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>共有</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Drop Zone / File Picker */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.json,application/zip,application/json"
                onChange={(e) => void handleSelectBackupFile(e.target.files?.[0])}
                className="hidden"
              />

              {!parsedPreview ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    void handleSelectBackupFile(file);
                  }}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    isDragOver
                      ? isAdult
                        ? 'border-rose-400 bg-rose-50/60'
                        : 'border-slate-500 bg-slate-100/80'
                      : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
                  }`}
                >
                  {busyAction === 'parse' ? (
                    <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
                  ) : (
                    <Upload className="h-8 w-8 text-slate-400" />
                  )}
                  <p className="mt-3 text-xs font-semibold text-slate-800">
                    バックアップファイルをドラッグ＆ドロップ、または選択
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    対応形式: <span className="font-code">.zip</span>（FolioCraft ZIP / PCプロジェクトフォルダ圧縮ZIP）、
                    <span className="font-code">.foliocraft.json</span>、
                    <span className="font-code">snapshot_*.json</span>
                  </p>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => fileInputRef.current?.click()}
                    className={`mt-4 rounded-md px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 ${
                      isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                    }`}
                  >
                    ファイルを選択...
                  </button>
                </div>
              ) : (
                /* Parsed Preview & Safety Confirm */
                <div className="space-y-3.5">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                            {formatBackupFormatLabel(parsedPreview.format)}
                          </span>
                          <span className="font-code text-[11px] text-slate-500">
                            {formatBackupByteSize(parsedPreview.fileSizeBytes)}
                          </span>
                          {formatDateTime(parsedPreview.exportedAt) && (
                            <span className="text-[11px] text-slate-500">
                              · {formatDateTime(parsedPreview.exportedAt)}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 truncate text-sm font-semibold text-slate-900">
                          {parsedPreview.projectTitle}
                        </h3>
                        <div className="font-code text-[11px] text-slate-400 truncate">
                          {parsedPreview.filename}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!!busyAction}
                        onClick={() => {
                          setParsedPreview(null);
                          setFeedback(null);
                        }}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        別ファイルを選ぶ
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600 sm:grid-cols-4">
                      <div>
                        シーン{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.scenes}
                        </span>
                      </div>
                      <div>
                        キャラ{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.characters}
                        </span>
                      </div>
                      <div>
                        世界観{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.worldSettings}
                        </span>
                      </div>
                      <div>
                        プロット{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.plots}
                        </span>
                      </div>
                      <div>
                        アイディア{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.ideas}
                        </span>
                      </div>
                      <div>
                        イラスト{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.illustrations}
                        </span>
                      </div>
                      <div>
                        添付画像{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.images}
                        </span>
                      </div>
                      <div>
                        ネーム頁{' '}
                        <span className="font-code font-semibold text-slate-900">
                          {parsedPreview.counts.mangaNamePages}
                        </span>
                      </div>
                    </div>

                    {parsedPreview.warnings.length > 0 && (
                      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 space-y-1">
                        <div className="font-semibold">
                          一部の補助ファイルをスキップしました（{parsedPreview.warnings.length}件）
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[10px]">
                          {parsedPreview.warnings.slice(0, 5).map((w, idx) => (
                            <li key={idx} className="truncate">
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Safety Options */}
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={createSafetySnapshot}
                        onChange={(e) => setCreateSafetySnapshot(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span className="text-slate-700 leading-relaxed">
                        <span className="font-semibold text-slate-900">
                          上書き前に現在の作業データを履歴へ自動退避する
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          取り違えた場合でも「履歴」モーダルから直前の状態へ即座に戻せます。
                        </span>
                      </span>
                    </label>

                    {isFilesystem && (
                      <div className="mt-2 border-t border-slate-100 pt-2.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          <span>
                            現在ローカルフォルダ「{directoryName}」と連携中です
                          </span>
                        </div>
                        <label className="flex cursor-pointer items-start gap-2 pl-1">
                          <input
                            type="radio"
                            name="backup-folder-target"
                            checked={!disconnectFolderBeforeApply}
                            onChange={() => setDisconnectFolderBeforeApply(false)}
                            className="mt-0.5"
                          />
                          <span className="text-[11px] text-slate-700">
                            連携中のフォルダ「{directoryName}」にもこの内容で上書き反映する（他端末で編集した続きを反映する場合）
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-2 pl-1">
                          <input
                            type="radio"
                            name="backup-folder-target"
                            checked={disconnectFolderBeforeApply}
                            onChange={() => setDisconnectFolderBeforeApply(true)}
                            className="mt-0.5"
                          />
                          <span className="text-[11px] text-slate-700">
                            フォルダ連携を解除してブラウザ内だけで開く（元のPCフォルダは変更しない）
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => setParsedPreview(null)}
                      className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => void handleConfirmImport()}
                      className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-50 ${
                        isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                      }`}
                    >
                      {busyAction === 'import' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      <span>この内容でプロジェクトを読み込む</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-5 py-2.5 text-[11px] text-slate-500">
          <span>※ すべての書き出し・読み込みは端末内ローカルのみで完結します</span>
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onClose}
            className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
