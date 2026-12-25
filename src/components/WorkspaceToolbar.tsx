import { Moon, RotateCcw, Settings2, Sun, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import type { ActiveCollaborator, StudioMember } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';
import type { ActiveTab } from './TopBar';

interface WorkspaceToolbarProps {
  activeTab: ActiveTab;
  location: string;
  period: string;
  members: StudioMember[];
  activeMember: StudioMember;
  activeUsers: ActiveCollaborator[];
  onChangeMember: (member: StudioMember) => void;
  onAddMember: (name: string, role: string) => Promise<void>;
  onDeleteMember: (memberId: string) => Promise<void>;
  onOpenSyncSettings: (section?: 'sync' | 'pin' | 'script') => void;
  pendingCount: number;
  sheetConnected: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onResetDemo: () => void;
  isResetting: boolean;
  onClearEntries: () => Promise<void>;
  isClearing: boolean;
}

const SECTION_TITLES: Record<ActiveTab, string> = {
  overview: 'Studio Financial Overview',
  orders: 'Kids & Women Custom Garment Orders',
  bank: 'Bank Feed Reconciliation',
  budgets: 'Collaborative Studio Budgeting',
  statements: 'Profit & Loss and Balance Sheet',
};

export function WorkspaceToolbar({
  activeTab,
  location,
  period,
  members,
  activeMember,
  activeUsers,
  onChangeMember,
  onAddMember,
  onDeleteMember,
  onOpenSyncSettings,
  pendingCount,
  sheetConnected,
  isDark,
  onToggleTheme,
  onResetDemo,
  isResetting,
  onClearEntries,
  isClearing,
}: WorkspaceToolbarProps) {
  const [addingUser, setAddingUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [savingUser, setSavingUser] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const uniqueNames = Array.from(new Set(activeUsers.map((u) => u.memberName.split(' ')[0])));
  const presenceTitle = activeUsers
    .map((u) => `${u.memberName} (${u.activeTab})`)
    .join('\n');

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newUserName.trim();
    if (!trimmed) return;
    setSavingUser(true);
    try {
      await onAddMember(trimmed, 'Studio Collaborator');
      setNewUserName('');
      setAddingUser(false);
    } finally {
      setSavingUser(false);
    }
  };

  return (
    <div className="border-b border-stone-200 dark:border-stone-800 bg-white/60 dark:bg-stone-900/40">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
          <span className="font-medium text-stone-700 dark:text-stone-300">{location}</span>
          <span aria-hidden="true">/</span>
          <span className="text-stone-900 dark:text-stone-100 font-medium">{SECTION_TITLES[activeTab]}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{period}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Active Collaborators & Simultaneous Presence */}
          <div className="flex items-center gap-1.5 text-xs">
            <Users className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
            {addingUser ? (
              <form onSubmit={handleAddSubmit} className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Staff name"
                  className="w-28 px-2 py-0.5 text-xs bg-white dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded focus:outline-none focus:ring-1 focus:ring-amber-600"
                />
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-2 py-0.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setAddingUser(false)}
                  className="px-1.5 py-0.5 text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <label htmlFor="active-collaborator" className="sr-only">
                  Active studio collaborator
                </label>
                <select
                  id="active-collaborator"
                  value={activeMember.id}
                  onChange={(e) => {
                    const found = members.find((m) => m.id === e.target.value);
                    if (found) onChangeMember(found);
                  }}
                  className="bg-transparent border border-stone-200 dark:border-stone-700 rounded-md px-2 py-1 text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-amber-600 cursor-pointer"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id} className="bg-white dark:bg-stone-900">
                      {m.name} ({m.role.split('&')[0].trim()})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setAddingUser(true)}
                  title="Add another team user"
                  aria-label="Add team user"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  + User
                </button>
                {members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteMember(activeMember.id);
                    }}
                    title={`Remove ${activeMember.name}`}
                    aria-label={`Remove worker ${activeMember.name}`}
                    className="p-1 text-red-600 dark:text-red-400 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            {activeUsers.length > 0 && (
              <span
                title={presenceTitle}
                className="hidden sm:inline text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 pl-1"
              >
                {activeUsers.length} active · {uniqueNames.slice(0, 3).join(', ')}
                {uniqueNames.length > 3 ? ` +${uniqueNames.length - 3}` : ''}
              </span>
            )}
          </div>

          {/* Sync, Pending Queue, Apps Script Setup & PIN Settings */}
          <button
            type="button"
            onClick={() => onOpenSyncSettings('sync')}
            title="Manage shared sync, pending queue, Apps Script setup, and PIN lock"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              pendingCount > 0
                ? 'text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70'
                : sheetConnected
                  ? 'text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                  : 'text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            {pendingCount > 0
              ? `Sync (${pendingCount})`
              : sheetConnected
                ? 'Sheets Sync'
                : 'Sync & PIN'}
          </button>

          {confirmClear ? (
            <div className="inline-flex items-center gap-1 border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 rounded-md px-2 py-0.5">
              <span className="text-[11px] font-medium text-red-700 dark:text-red-300">
                Delete all?
              </span>
              <button
                type="button"
                disabled={isClearing}
                onClick={async () => {
                  await onClearEntries();
                  setConfirmClear(false);
                }}
                className="px-1.5 py-0.5 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50"
              >
                {isClearing ? 'Deleting...' : 'Confirm'}
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setConfirmClear(false)}
                className="px-1.5 py-0.5 text-[11px] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={isClearing}
              title="Delete all studio entries"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/70 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete All
            </button>
          )}

          <button
            type="button"
            onClick={onResetDemo}
            disabled={isResetting}
            title="Reset studio sample records"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Data
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-1 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
