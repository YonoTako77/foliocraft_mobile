import React, { useState } from 'react';
import { AlertTriangle, Archive, Download, MonitorSmartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  isAdult?: boolean;
  onOpenBackupExport?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  isAdult = false,
  onOpenBackupExport,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="ホーム画面 / アプリ（PWA）としてインストール"
        className={`flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
          isAdult
            ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>アプリ化</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex min-h-[36px] items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 transition-colors"
        >
          <MonitorSmartphone className="h-3.5 w-3.5 text-amber-700" />
          <span>ホーム画面に追加</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 sm:p-4 backdrop-blur-xs"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="w-full max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white p-5 pb-safe shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  ホーム画面に追加（iOS / iPadOS 重要案内）
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="閉じる"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-xs leading-relaxed text-amber-950 space-y-2">
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>通常タブとホーム画面アプリ（PWA）は保存領域が別になります</span>
                </div>
                <p className="text-[11px] text-amber-900">
                  ・Safari 通常タブのデータは、7日間未アクセスが続くと OS により自動削除される場合があります。
                  <br />
                  ・ホーム画面へ追加した PWA 側には通常タブのデータが自動引き継ぎされません。
                </p>
              </div>

              <ol className="mt-3.5 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-5">
                <li>
                  すでに執筆データがある場合は、先に下のボタンから <span className="font-semibold text-slate-900">.zip または .foliocraft.json</span> をファイルアプリへ書き出します。
                </li>
                <li>
                  Safari のツールバーにある「共有」ボタンをタップし、<span className="font-semibold text-slate-900">「ホーム画面に追加」</span>を選択します。
                </li>
                <li>
                  ホーム画面の <span className="font-semibold text-slate-900">FolioCraft Mobile</span> アイコンから起動し、「移行 → 読み込み」で先ほどのファイルを取り込みます。
                </li>
              </ol>

              <div className="mt-4 flex flex-col gap-2">
                {onOpenBackupExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowIOSGuide(false);
                      onOpenBackupExport();
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                      isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
                    }`}
                  >
                    <Archive className="h-4 w-4" />
                    <span>先にバックアップを書き出す</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  閉じる
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
