import { Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatINR } from '../lib/format';
import type { AccountSection, OpeningAccount } from '../types/studio';

const STRUCTURAL_IDS = new Set(['acc-cash', 'acc-bank', 'acc-capital', 'acc-retained']);

const SECTION_LABELS: Record<AccountSection, string> = {
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
  revenue: 'Revenue (P&L)',
  expense: 'Expense (P&L)',
};

const SECTION_PREFIX: Record<AccountSection, number> = {
  asset: 1000,
  liability: 2000,
  equity: 3000,
  revenue: 4000,
  expense: 5000,
};

function suggestNextCode(section: AccountSection, existing: OpeningAccount[]): string {
  const base = SECTION_PREFIX[section];
  const used = new Set(existing.map((a) => a.code.trim()));
  let candidate = base + 100;
  for (const acc of existing) {
    if (acc.section === section) {
      const n = Number(acc.code);
      if (Number.isFinite(n) && n >= base && n < base + 1000 && n + 10 > candidate) {
        candidate = n + 10;
      }
    }
  }
  while (used.has(String(candidate))) {
    candidate += 10;
  }
  return String(candidate);
}

export interface LedgerEditorModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialAccount: OpeningAccount | null;
  defaultSection?: AccountSection;
  existingAccounts: OpeningAccount[];
  onClose: () => void;
  onCreate: (payload: {
    code: string;
    name: string;
    section: AccountSection;
    openingBalance: number;
  }) => Promise<string | undefined>;
  onUpdate: (
    accountId: string,
    payload: {
      code: string;
      name: string;
      section: AccountSection;
      openingBalance: number;
    }
  ) => Promise<void>;
  onDelete?: (accountId: string) => Promise<void>;
}

export function LedgerEditorModal({
  isOpen,
  mode,
  initialAccount,
  defaultSection = 'expense',
  existingAccounts,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: LedgerEditorModalProps) {
  const [section, setSection] = useState<AccountSection>(defaultSection);
  const [code, setCode] = useState('');
  const [codeEditedManually, setCodeEditedManually] = useState(false);
  const [name, setName] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSaving(false);
    if (mode === 'edit' && initialAccount) {
      setSection(initialAccount.section);
      setCode(initialAccount.code);
      setCodeEditedManually(true);
      setName(initialAccount.name);
      setOpeningBalance(String(initialAccount.openingBalance));
    } else {
      setSection(defaultSection);
      setCode(suggestNextCode(defaultSection, existingAccounts));
      setCodeEditedManually(false);
      setName('');
      setOpeningBalance('0');
    }
  }, [isOpen, mode, initialAccount, defaultSection, existingAccounts]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isStructural = mode === 'edit' && initialAccount ? STRUCTURAL_IDS.has(initialAccount.id) : false;

  const handleSectionChange = (nextSection: AccountSection) => {
    setSection(nextSection);
    if (mode === 'create' && !codeEditedManually) {
      setCode(suggestNextCode(nextSection, existingAccounts));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const bal = openingBalance.trim() === '' ? 0 : Number(openingBalance);
    if (!code.trim() || !name.trim()) {
      setError('Ledger code and name are required.');
      return;
    }
    if (!Number.isFinite(bal)) {
      setError('Opening balance must be a valid number.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'create') {
        await onCreate({
          code: code.trim(),
          name: name.trim(),
          section,
          openingBalance: bal,
        });
      } else if (initialAccount) {
        await onUpdate(initialAccount.id, {
          code: code.trim(),
          name: name.trim(),
          section,
          openingBalance: bal,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save ledger.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialAccount || !onDelete) return;
    setError('');
    setSaving(true);
    try {
      await onDelete(initialAccount.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete ledger.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              {mode === 'create' ? 'Add New Ledger Account' : 'Alter Ledger Account'}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {mode === 'create'
                ? 'Immediately available in journal entries, bank matching, and statements'
                : `Editing ${initialAccount?.code} · ${initialAccount?.name}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger dialog"
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-2.5 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-1">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Code
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeEditedManually(true);
                }}
                placeholder="5100"
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Ledger Section
              </label>
              <select
                value={section}
                disabled={isStructural}
                onChange={(e) => handleSectionChange(e.target.value as AccountSection)}
                className="w-full px-2.5 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {(Object.keys(SECTION_LABELS) as AccountSection[]).map((sec) => (
                  <option key={sec} value={sec}>
                    {SECTION_LABELS[sec]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isStructural && (
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Core studio Cash, Bank, Capital, and Retained Earnings keep their accounting section; code, name, and opening balance can be altered freely.
            </p>
          )}

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Ledger Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Zari Embroidery Contractor Payable, Bridal Alterations Fee"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                Opening Balance (₹)
              </label>
              {mode === 'edit' && initialAccount && (
                <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                  Previous: {formatINR(initialAccount.openingBalance)}
                </span>
              )}
            </div>
            <input
              type="number"
              step="1"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
              Non-zero opening balances automatically offset against Owner&apos;s Capital to preserve double-entry balance.
            </p>
          </div>

          <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
            {mode === 'edit' && !isStructural && onDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : mode === 'create' ? 'Add Ledger' : 'Save Alterations'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
