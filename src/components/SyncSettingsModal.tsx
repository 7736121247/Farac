import {
  Check,
  CloudOff,
  Copy,
  Download,
  Lock,
  LockOpen,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { APPS_SCRIPT_CODE_GS } from '../lib/appsScriptTemplate';
import {
  formatLastSynced,
  getEnvSheetApiUrl,
  getOverrideSheetApiUrl,
  type PendingSyncItem,
} from '../lib/sheetSync';

interface SyncSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: 'sync' | 'pin' | 'script';
  activeSheetUrl: string | null;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  pendingQueue: PendingSyncItem[];
  onSyncNow: () => Promise<void>;
  onPushFullSnapshot: () => Promise<void>;
  onSaveSheetUrl: (rawUrl: string) => { ok: boolean; error?: string };
  onRemovePendingItem: (opId: string) => void;
  onClearPendingQueue: () => void;
  pinRequired: boolean;
  pinUnlocked: boolean;
  pinConfiguredByEnv: boolean;
  onOpenPinPrompt: () => void;
  onLockDevice: () => void;
  onSetupServerPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateServerPin: (
    currentPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

type ModalTab = 'sync' | 'pin' | 'script';

export function SyncSettingsModal({
  isOpen,
  onClose,
  initialSection = 'sync',
  activeSheetUrl,
  isOnline,
  isSyncing,
  lastSyncedAt,
  syncError,
  pendingQueue,
  onSyncNow,
  onPushFullSnapshot,
  onSaveSheetUrl,
  onRemovePendingItem,
  onClearPendingQueue,
  pinRequired,
  pinUnlocked,
  pinConfiguredByEnv,
  onOpenPinPrompt,
  onLockDevice,
  onSetupServerPin,
  onUpdateServerPin,
}: SyncSettingsModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialSection);
  const [urlInput, setUrlInput] = useState('');
  const [urlMessage, setUrlMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Local server PIN form state (when Apps Script URL is not active)
  const [newPin, setNewPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(initialSection);
      setUrlInput(getOverrideSheetApiUrl() ?? '');
      setUrlMessage(null);
      setPinMsg(null);
    }
  }, [isOpen, initialSection]);

  if (!isOpen) return null;

  const envUrl = getEnvSheetApiUrl();

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const result = onSaveSheetUrl(urlInput);
    if (result.ok) {
      setUrlMessage({
        type: 'ok',
        text: urlInput.trim()
          ? 'Google Apps Script URL saved on this device.'
          : 'Device override cleared.',
      });
    } else {
      setUrlMessage({
        type: 'err',
        text: result.error || 'Invalid Apps Script Web App URL.',
      });
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE_GS);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadCode = () => {
    const blob = new Blob([APPS_SCRIPT_CODE_GS], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleServerPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinBusy(true);
    setPinMsg(null);
    try {
      const res = pinRequired
        ? await onUpdateServerPin(currentPin, newPin)
        : await onSetupServerPin(newPin);
      if (res.ok) {
        setPinMsg({
          type: 'ok',
          text: pinRequired
            ? newPin.trim()
              ? 'Edit PIN updated.'
              : 'Edit PIN removed. Editing is now open.'
            : 'Edit PIN enabled for this studio server.',
        });
        setCurrentPin('');
        setNewPin('');
      } else {
        setPinMsg({ type: 'err', text: res.error || 'Unable to update PIN.' });
      }
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-settings-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="sync-settings-title"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              Shared Sync &amp; Security
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {activeSheetUrl
                ? 'Connected to Google Sheets via Apps Script Web App'
                : 'Using live studio server sync (connect Apps Script URL anytime)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync settings"
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-5 border-b border-stone-200 dark:border-stone-800 flex items-center gap-6 shrink-0 bg-stone-50/70 dark:bg-stone-950/40">
          {[
            { id: 'sync' as const, label: pendingQueue.length > 0 ? `Sync & Queue (${pendingQueue.length})` : 'Sync & Queue' },
            { id: 'pin' as const, label: 'PIN Lock' },
            { id: 'script' as const, label: 'Apps Script Setup' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative py-2.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'text-stone-950 dark:text-stone-50'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-700 dark:bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {tab === 'sync' && (
            <>
              {/* Live status card */}
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center gap-2 font-medium text-stone-900 dark:text-stone-100">
                    {!isOnline ? (
                      <>
                        <CloudOff className="w-3.5 h-3.5 text-amber-600" />
                        <span>Offline — edits are queued locally</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-emerald-600 ${isSyncing ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {isSyncing
                            ? 'Syncing changes...'
                            : activeSheetUrl
                              ? 'Google Sheets sync ready'
                              : 'Local studio server sync ready'}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-stone-500 dark:text-stone-400 font-mono">
                    Last synced: {formatLastSynced(lastSyncedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeSheetUrl && (
                    <button
                      type="button"
                      disabled={isSyncing || !isOnline}
                      onClick={() => void onPushFullSnapshot()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-300 dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Push All
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onSyncNow()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    Sync Now
                  </button>
                </div>
              </div>

              {syncError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {syncError}
                </div>
              )}

              {/* Pending Sync Queue */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                    Pending Sync Queue ({pendingQueue.length})
                  </h3>
                  {pendingQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearPendingQueue}
                      className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Clear queue
                    </button>
                  )}
                </div>

                {pendingQueue.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-stone-200 dark:border-stone-800 px-3.5 py-4 text-center text-xs text-stone-500 dark:text-stone-400">
                    All changes are synced. Offline edits appear here automatically and retry when back online.
                  </p>
                ) : (
                  <ul className="divide-y divide-stone-200 dark:divide-stone-800 rounded-lg border border-stone-200 dark:border-stone-800 overflow-hidden">
                    {pendingQueue.map((item) => (
                      <li
                        key={item.op.opId}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-white dark:bg-stone-900 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                            {item.op.summary}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                            {item.op.actor} · {new Date(item.op.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                            {item.attempts > 0 ? ` · ${item.attempts} retry` : ''}
                          </p>
                          {item.lastError && (
                            <p className="mt-0.5 text-[11px] text-red-600 dark:text-red-400">
                              {item.lastError}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemovePendingItem(item.op.opId)}
                          title="Discard queued item"
                          className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Web App URL configuration */}
              <form onSubmit={handleSaveUrl} className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                <label
                  htmlFor="sheet-api-url-input"
                  className="block text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400"
                >
                  Google Apps Script Web App URL
                </label>
                {envUrl && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono break-all">
                    Configured via VITE_SHEET_API_URL: {envUrl}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="sheet-api-url-input"
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 px-3 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-600"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Save URL
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Leave blank to use <code className="font-mono">VITE_SHEET_API_URL</code> (or the built-in studio server if unset).
                </p>
                {urlMessage && (
                  <p
                    className={`text-xs ${
                      urlMessage.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {urlMessage.text}
                  </p>
                )}
              </form>
            </>
          )}

          {tab === 'pin' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  {pinRequired ? (
                    pinUnlocked ? (
                      <LockOpen className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    )
                  ) : (
                    <LockOpen className="w-4 h-4 text-stone-400 shrink-0" />
                  )}
                  <div>
                    <p className="font-medium text-stone-900 dark:text-stone-100">
                      {pinRequired
                        ? pinUnlocked
                          ? 'Unlocked for editing on this device'
                          : 'Read-only mode — PIN required to edit'
                        : 'Edit PIN gate is currently off'}
                    </p>
                    <p className="text-stone-500 dark:text-stone-400">
                      The PIN is kept only in memory while unlocked and never saved to device storage.
                    </p>
                  </div>
                </div>

                {pinRequired && (
                  <button
                    type="button"
                    onClick={() => {
                      if (pinUnlocked) {
                        onLockDevice();
                      } else {
                        onOpenPinPrompt();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-lg cursor-pointer"
                  >
                    {pinUnlocked ? <Lock className="w-3.5 h-3.5" /> : <LockOpen className="w-3.5 h-3.5" />}
                    {pinUnlocked ? 'Lock Device' : 'Unlock to Edit'}
                  </button>
                )}
              </div>

              {activeSheetUrl ? (
                <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-4 space-y-2 text-xs text-stone-600 dark:text-stone-300">
                  <h3 className="font-semibold text-stone-900 dark:text-stone-100">
                    Managing the Edit PIN in Google Apps Script
                  </h3>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>Open your Google Sheet → <strong>Extensions → Apps Script</strong>.</li>
                    <li>Go to <strong>Project Settings → Script Properties</strong>.</li>
                    <li>
                      Add property <code className="font-mono text-stone-900 dark:text-stone-100">FARAC_EDIT_PIN</code> with your chosen 4–8 digit PIN.
                    </li>
                    <li>Click <strong>Sync Now</strong> in the app. Both phones will stay readable and ask for the PIN before saving edits.</li>
                  </ol>
                </div>
              ) : pinConfiguredByEnv ? (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  The edit PIN is managed securely by the server environment variable <code className="font-mono">STUDIO_EDIT_PIN</code>.
                </p>
              ) : (
                <form
                  onSubmit={handleServerPinSubmit}
                  className="rounded-lg border border-stone-200 dark:border-stone-800 p-4 space-y-3"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                    {pinRequired ? 'Update or Remove Server Edit PIN' : 'Enable Optional Edit PIN'}
                  </h3>
                  {pinRequired && (
                    <input
                      type="password"
                      inputMode="numeric"
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value)}
                      placeholder="Current PIN"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-600"
                    />
                  )}
                  <input
                    type="password"
                    inputMode="numeric"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder={
                      pinRequired
                        ? 'New PIN (leave blank to disable PIN gate)'
                        : 'Choose a 4–16 character PIN'
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-600"
                  />
                  {pinMsg && (
                    <p
                      className={`text-xs ${
                        pinMsg.type === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {pinMsg.text}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={pinBusy}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {pinBusy
                      ? 'Saving...'
                      : pinRequired
                        ? newPin.trim()
                          ? 'Update PIN'
                          : 'Disable PIN Lock'
                        : 'Enable PIN Lock'}
                  </button>
                </form>
              )}
            </div>
          )}

          {tab === 'script' && (
            <div className="space-y-3">
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-stone-600 dark:text-stone-300">
                <li>Create a new Google Sheet named <strong>Farac Change Studio</strong>.</li>
                <li>Open <strong>Extensions → Apps Script</strong> and replace <code className="font-mono">Code.gs</code> with the script below.</li>
                <li>Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>, Access: <strong>Anyone</strong>).</li>
                <li>Paste the <code className="font-mono">/exec</code> URL into <code className="font-mono">VITE_SHEET_API_URL</code> (or in the <strong>Sync &amp; Queue</strong> tab on each phone).</li>
              </ol>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                  google-apps-script/Code.gs (Orders · Accounts · Logs)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadCode}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-md cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Code.gs'}
                  </button>
                </div>
              </div>

              <pre className="max-h-72 overflow-auto rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-950 text-stone-100 p-3 text-[11px] font-mono leading-relaxed">
                {APPS_SCRIPT_CODE_GS}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
