import { Edit3, Plus, Search, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateShort, formatINR } from '../lib/format';
import type {
  AccountSection,
  BankMatchStatus,
  BankMatchTargetType,
  BankTransaction,
  BudgetCategory,
  CustomOrder,
  OpeningAccount,
  StudioMember,
} from '../types/studio';
import { LedgerEditorModal } from './LedgerEditorModal';

interface BankFeedViewProps {
  bankFeed: BankTransaction[];
  orders: CustomOrder[];
  budgets: BudgetCategory[];
  openingAccounts: OpeningAccount[];
  liveBankBalance: number;
  activeMember: StudioMember;
  initialTxId: string | null;
  onClearInitialTx: () => void;
  onImportRows: (
    rows: Array<{
      date: string;
      accountName?: string;
      reference?: string;
      narration: string;
      direction: 'credit' | 'debit';
      amount: number;
    }>
  ) => Promise<void>;
  onReconcile: (
    txId: string,
    payload: {
      action: 'match' | 'unmatch' | 'exclude';
      targetType?: BankMatchTargetType;
      targetId?: string;
      reconciledBy?: string;
    }
  ) => Promise<void>;
  onCreateLedger: (payload: {
    code: string;
    name: string;
    section: AccountSection;
    openingBalance: number;
  }) => Promise<string | undefined>;
  onUpdateLedger: (
    accountId: string,
    payload: {
      code?: string;
      name?: string;
      section?: AccountSection;
      openingBalance?: number;
    }
  ) => Promise<void>;
  onDeleteLedger: (accountId: string) => Promise<void>;
}

const SAMPLE_CSV = `2026-11-27,UPI CR ANANYA KURIAN BAL PAYMENT,UPI/6331552091,credit,14500
2026-11-27,UPI DR KOZHIKODE TAILOR GUILD WAGES,UPI/6331884012,debit,9500`;

export function BankFeedView({
  bankFeed,
  orders,
  budgets,
  openingAccounts,
  liveBankBalance,
  activeMember,
  initialTxId,
  onClearInitialTx,
  onImportRows,
  onReconcile,
  onCreateLedger,
  onUpdateLedger,
  onDeleteLedger,
}: BankFeedViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | BankMatchStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(initialTxId);
  const [showImportModal, setShowImportModal] = useState(false);

  // Reconcile form state
  const [targetType, setTargetType] = useState<BankMatchTargetType>('order');
  const [targetId, setTargetId] = useState('');
  const [saving, setSaving] = useState(false);
  const [ledgerModal, setLedgerModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    account: OpeningAccount | null;
  }>({
    isOpen: false,
    mode: 'create',
    account: null,
  });

  // Import CSV / Manual state
  const [csvText, setCsvText] = useState('');
  const [manualDate, setManualDate] = useState('2026-11-27');
  const [manualNarration, setManualNarration] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [manualDirection, setManualDirection] = useState<'credit' | 'debit'>('credit');
  const [manualAmount, setManualAmount] = useState('');
  const [importError, setImportError] = useState('');

  useEffect(() => {
    if (initialTxId) {
      setSelectedTxId(initialTxId);
      onClearInitialTx();
    }
  }, [initialTxId, onClearInitialTx]);

  const selectedTx = bankFeed.find((t) => t.id === selectedTxId) ?? null;

  useEffect(() => {
    if (!selectedTx) return;
    if (selectedTx.direction === 'credit') {
      setTargetType('order');
      const openOrder = orders.find((o) => o.totalAmount - o.paidAmount > 0) ?? orders[0];
      setTargetId(openOrder?.id ?? 'rev-other');
    } else {
      setTargetType('budget');
      setTargetId(budgets[0]?.id ?? '');
    }
  }, [selectedTx?.id, selectedTx?.direction, orders, budgets]);

  const filtered = bankFeed.filter((tx) => {
    if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        tx.narration.toLowerCase().includes(q) ||
        tx.reference.toLowerCase().includes(q) ||
        (tx.matchedLabel?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const unmatchedCount = bankFeed.filter((t) => t.status === 'unmatched').length;
  const matchedCount = bankFeed.filter((t) => t.status === 'matched').length;

  const handleMatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTx || !targetId) return;
    setSaving(true);
    try {
      await onReconcile(selectedTx.id, {
        action: 'match',
        targetType,
        targetId,
        reconciledBy: activeMember.name,
      });
      setSelectedTxId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    const rows: Array<{
      date: string;
      reference?: string;
      narration: string;
      direction: 'credit' | 'debit';
      amount: number;
    }> = [];

    if (csvText.trim()) {
      const lines = csvText.trim().split(/\r?\n/);
      for (const line of lines) {
        const parts = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
        if (parts.length < 5) continue;
        if (parts[0].toLowerCase() === 'date') continue;
        const [date, narration, reference, dirRaw, amtRaw] = parts;
        const amount = Number(amtRaw);
        const direction = dirRaw.toLowerCase().startsWith('cr') ? 'credit' : 'debit';
        if (narration && Number.isFinite(amount) && amount > 0) {
          rows.push({ date, narration, reference, direction, amount });
        }
      }
    } else if (manualNarration.trim() && Number(manualAmount) > 0) {
      rows.push({
        date: manualDate,
        narration: manualNarration.trim(),
        reference: manualRef.trim(),
        direction: manualDirection,
        amount: Number(manualAmount),
      });
    }

    if (rows.length === 0) {
      setImportError('Enter a manual bank entry or paste valid CSV rows (date,narration,reference,credit/debit,amount).');
      return;
    }

    setSaving(true);
    try {
      await onImportRows(rows);
      setCsvText('');
      setManualNarration('');
      setManualRef('');
      setManualAmount('');
      setShowImportModal(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
            Bank Feed Reconciliation
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 font-mono tabular-nums">
            Federal Bank Kozhikode CA · Live Balance {formatINR(liveBankBalance)} · {unmatchedCount} unmatched /{' '}
            {matchedCount} reconciled
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowImportModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Upload className="w-3.5 h-3.5" />
          Import Bank Feed
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg">
          {([
            { id: 'all', label: 'All Feed' },
            { id: 'unmatched', label: `Unmatched (${unmatchedCount})` },
            { id: 'matched', label: 'Reconciled' },
            { id: 'excluded', label: 'Excluded' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search narration, UTR, or match..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
          />
        </div>
      </div>

      {/* Bank Feed Table */}
      <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-medium text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-950/50">
                <th className="py-3 px-4 whitespace-nowrap">Date</th>
                <th className="py-3 px-4">Bank Narration & Reference</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                <th className="py-3 px-4">Ledger Allocation</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-stone-500 dark:text-stone-400">
                    No bank transactions match the active filter.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-stone-50/90 dark:hover:bg-stone-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                      {formatDateShort(tx.date)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-stone-900 dark:text-stone-100">
                        {tx.narration}
                      </div>
                      <div className="text-xs font-mono text-stone-500 dark:text-stone-400 mt-0.5">
                        {tx.reference} · {tx.accountName}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${
                        tx.direction === 'credit'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-stone-900 dark:text-stone-100'
                      }`}
                    >
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs text-stone-700 dark:text-stone-300">
                      {tx.matchedLabel ? (
                        <div>
                          <span className="font-medium">{tx.matchedLabel}</span>
                          {tx.reconciledBy && (
                            <span className="block text-stone-500 dark:text-stone-400">
                              by {tx.reconciledBy}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-stone-400 dark:text-stone-500">Awaiting match</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                      {tx.status === 'matched' && (
                        <span className="text-emerald-700 dark:text-emerald-400">Reconciled</span>
                      )}
                      {tx.status === 'unmatched' && (
                        <span className="text-amber-700 dark:text-amber-400">Unmatched</span>
                      )}
                      {tx.status === 'excluded' && (
                        <span className="text-stone-500 dark:text-stone-400">Excluded</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {tx.status === 'unmatched' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedTxId(tx.id)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-md cursor-pointer"
                        >
                          Reconcile
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onReconcile(tx.id, { action: 'unmatch' })}
                          className="px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          Unmatch
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reconcile Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Reconcile Bank Transaction
                </h2>
                <p className="text-xs font-mono text-stone-500 dark:text-stone-400 mt-0.5">
                  {formatDateShort(selectedTx.date)} · {selectedTx.reference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTxId(null)}
                aria-label="Close reconciliation dialog"
                className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <form onSubmit={handleMatchSubmit} className="p-6 space-y-5">
              <div className="p-4 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                    {selectedTx.narration}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {selectedTx.direction === 'credit' ? 'Incoming Deposit (Credit)' : 'Outgoing Payment (Debit)'}
                  </p>
                </div>
                <span
                  className={`text-base font-mono tabular-nums font-semibold shrink-0 ${
                    selectedTx.direction === 'credit'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-stone-900 dark:text-stone-100'
                  }`}
                >
                  {selectedTx.direction === 'credit' ? '+' : '-'}
                  {formatINR(selectedTx.amount)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-2">
                  Match Category
                </label>
                <div className="flex p-1 bg-stone-100 dark:bg-stone-800 rounded-lg gap-1">
                  {selectedTx.direction === 'credit' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetType('order');
                          const firstOrder = orders.find((o) => o.totalAmount - o.paidAmount > 0) ?? orders[0];
                          setTargetId(firstOrder?.id ?? '');
                        }}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          targetType === 'order'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        Custom Order Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetType('account');
                          setTargetId('rev-other');
                        }}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          targetType === 'account'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        Other Income / Capital
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetType('budget');
                          setTargetId(budgets[0]?.id ?? '');
                        }}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          targetType === 'budget'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        Studio Budget & Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetType('account');
                          setTargetId('acc-inventory');
                        }}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          targetType === 'account'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        Asset / Liability Settlement
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Select Target Record
                  </label>
                  {targetType === 'account' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {openingAccounts.find((a) => a.id === targetId) && (
                        <button
                          type="button"
                          onClick={() => {
                            const acc = openingAccounts.find((a) => a.id === targetId) ?? null;
                            if (acc) {
                              setLedgerModal({ isOpen: true, mode: 'edit', account: acc });
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Alter
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLedgerModal({ isOpen: true, mode: 'create', account: null })}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Ledger
                      </button>
                    </div>
                  )}
                </div>
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer"
                >
                  {targetType === 'order' &&
                    orders.map((o) => {
                      const due = Math.max(0, o.totalAmount - o.paidAmount);
                      return (
                        <option key={o.id} value={o.id}>
                          {o.orderCode} · {o.clientName} ({o.stage} · Due {formatINR(due)})
                        </option>
                      );
                    })}
                  {targetType === 'budget' &&
                    budgets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.group === 'cogs' ? 'Direct COGS' : 'Operating Expense'})
                      </option>
                    ))}
                  {targetType === 'account' && (
                    <>
                      {selectedTx.direction === 'credit' && (
                        <option value="rev-other">Alterations, Styling & Misc Revenue (P&L)</option>
                      )}
                      {openingAccounts
                        .filter((a) => a.id !== 'acc-bank')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name} ({a.section})
                          </option>
                        ))}
                    </>
                  )}
                </select>
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    await onReconcile(selectedTx.id, {
                      action: 'exclude',
                      reconciledBy: activeMember.name,
                    });
                    setSelectedTxId(null);
                  }}
                  className="px-3 py-2 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                >
                  Exclude Row
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTxId(null)}
                    className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !targetId}
                    className="px-5 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Matching...' : 'Confirm Match'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Bank Feed Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Import Federal Bank Feed / Entry
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Upload a CSV statement, paste rows, or log a single bank transaction
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                aria-label="Close import modal"
                className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <form onSubmit={handleImportSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              {importError && (
                <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {importError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    CSV Feed Rows (date, narration, reference, credit/debit, amount)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCsvText(SAMPLE_CSV)}
                    className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    Fill Sample Rows
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="2026-11-27,UPI CR CLIENT PAYMENT,UPI/6331001,credit,12000"
                  className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400 cursor-pointer hover:text-stone-900 dark:hover:text-stone-200">
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
                  <Plus className="w-3.5 h-3.5" />
                  Load from .csv file
                </label>
              </div>

              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
                <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  Or Add Single Bank Transaction
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                  <select
                    value={manualDirection}
                    onChange={(e) => setManualDirection(e.target.value as 'credit' | 'debit')}
                    className="px-3 py-2 text-xs bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer"
                  >
                    <option value="credit">Credit (Deposit)</option>
                    <option value="debit">Debit (Withdrawal)</option>
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="Bank Narration (e.g. UPI CR ANANYA KURIAN)"
                  value={manualNarration}
                  onChange={(e) => setManualNarration(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="UTR / Reference"
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                  <input
                    type="number"
                    min="1"
                    placeholder="Amount (₹)"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Importing...' : 'Import to Feed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LedgerEditorModal
        isOpen={ledgerModal.isOpen}
        mode={ledgerModal.mode}
        initialAccount={ledgerModal.account}
        defaultSection={selectedTx?.direction === 'credit' ? 'revenue' : 'expense'}
        existingAccounts={openingAccounts}
        onClose={() => setLedgerModal((prev) => ({ ...prev, isOpen: false }))}
        onCreate={async (payload) => {
          const createdId = await onCreateLedger(payload);
          if (createdId) {
            setTargetType('account');
            setTargetId(createdId);
          }
          return createdId;
        }}
        onUpdate={onUpdateLedger}
        onDelete={async (accountId) => {
          await onDeleteLedger(accountId);
          if (targetId === accountId) {
            const fallback = openingAccounts.find((a) => a.id !== accountId && a.id !== 'acc-bank');
            setTargetId(fallback?.id ?? '');
          }
        }}
      />
    </div>
  );
}
