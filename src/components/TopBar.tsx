import { CloudOff, Lock, LockOpen, Menu, Plus, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { formatLastSynced } from '../lib/sheetSync';

export type ActiveTab = 'overview' | 'orders' | 'bank' | 'budgets' | 'statements';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onNewOrder: () => void;
  isSyncing: boolean;
  isOnline: boolean;
  lastSyncedAt: string | null;
  pendingCount: number;
  onSyncNow: () => void;
  onOpenSyncModal: () => void;
  pinRequired: boolean;
  pinUnlocked: boolean;
  onTogglePinLock: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Custom Orders' },
  { id: 'bank', label: 'Bank Feed' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'statements', label: 'Statements' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onNewOrder,
  isSyncing,
  isOnline,
  lastSyncedAt,
  pendingCount,
  onSyncNow,
  onOpenSyncModal,
  pinRequired,
  pinUnlocked,
  onTogglePinLock,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#FBFBFA]/95 dark:bg-stone-950/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
        {/* Zone 1: Brand icon & wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
        >
          <img
            src="/pwa-192x192.png"
            alt="Farac Change icon"
            className="w-7 h-7 rounded-full object-cover shrink-0"
          />
          <span>Farac Change</span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 h-full" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative h-full flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-amber-700 dark:focus-visible:text-amber-400 ${
                  isActive
                    ? 'text-stone-950 dark:text-stone-50'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-700 dark:bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Sync status, optional PIN lock, and primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSyncModal}
            title="View sync status and pending queue"
            className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              pendingCount > 0
                ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800'
                : !isOnline
                  ? 'text-red-700 dark:text-red-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            {!isOnline && <CloudOff className="w-3.5 h-3.5 shrink-0" />}
            {pendingCount > 0
              ? `Pending ${pendingCount}`
              : isSyncing
                ? 'Syncing...'
                : !isOnline
                  ? 'Offline'
                  : `Synced ${formatLastSynced(lastSyncedAt)}`}
          </button>

          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            title={
              pendingCount > 0
                ? `Sync now (${pendingCount} pending)`
                : `Sync now · Last synced: ${formatLastSynced(lastSyncedAt)}`
            }
            aria-label="Sync now"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span className="hidden lg:inline">Sync Now</span>
            {pendingCount > 0 && (
              <span className="sm:hidden font-mono text-[11px] text-amber-700 dark:text-amber-300">
                {pendingCount}
              </span>
            )}
          </button>

          {pinRequired && (
            <button
              type="button"
              onClick={onTogglePinLock}
              title={pinUnlocked ? 'Lock this device (read-only)' : 'Unlock this device to edit'}
              aria-label={pinUnlocked ? 'Lock device' : 'Unlock device'}
              className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pinUnlocked
                  ? 'text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                  : 'text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70'
              }`}
            >
              {pinUnlocked ? <LockOpen className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{pinUnlocked ? 'Unlocked' : 'Unlock'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Order</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-1.5 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white rounded-lg cursor-pointer"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          className="md:hidden border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-4 py-2 flex flex-col gap-1"
          aria-label="Mobile Navigation"
        >
          <button
            type="button"
            onClick={() => {
              onOpenSyncModal();
              setMobileOpen(false);
            }}
            className="flex items-center justify-between px-3 py-2 text-xs font-mono text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-800/60 rounded-lg mb-1 cursor-pointer"
          >
            <span>{!isOnline ? 'Offline mode' : `Synced ${formatLastSynced(lastSyncedAt)}`}</span>
            {pendingCount > 0 && (
              <span className="text-amber-700 dark:text-amber-300 font-semibold">
                {pendingCount} pending
              </span>
            )}
          </button>
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileOpen(false);
                }}
                className={`text-left px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-stone-100 dark:bg-stone-800 text-stone-950 dark:text-stone-50'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800/50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
