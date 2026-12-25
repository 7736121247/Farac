import { CheckCircle2, Download, Edit3, Plus } from 'lucide-react';
import { useState } from 'react';
import { downloadCsv, formatDateShort, formatINR } from '../lib/format';
import type {
  AccountSection,
  JournalEntry,
  OpeningAccount,
  StudioMember,
  StudioStateResponse,
} from '../types/studio';
import { LedgerEditorModal } from './LedgerEditorModal';

interface StatementsViewProps {
  studio: StudioStateResponse;
  activeMember: StudioMember;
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
  onPostJournal: (payload: {
    date: string;
    memo: string;
    debitAccountId: string;
    creditAccountId: string;
    amount: number;
    createdBy: string;
  }) => Promise<void>;
}

type StatementTab = 'pnl' | 'balance-sheet' | 'journal';

const SECTION_GROUPS: Array<{ section: AccountSection; label: string }> = [
  { section: 'asset', label: 'Assets' },
  { section: 'liability', label: 'Liabilities' },
  { section: 'equity', label: 'Equity' },
  { section: 'revenue', label: 'Revenue (P&L)' },
  { section: 'expense', label: 'Expenses (P&L)' },
];

export function StatementsView({
  studio,
  activeMember,
  onCreateLedger,
  onUpdateLedger,
  onDeleteLedger,
  onPostJournal,
}: StatementsViewProps) {
  const [subTab, setSubTab] = useState<StatementTab>('pnl');
  const [ledgerModal, setLedgerModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    targetSlot?: 'debit' | 'credit';
    account: OpeningAccount | null;
    defaultSection: AccountSection;
  }>({
    isOpen: false,
    mode: 'create',
    account: null,
    defaultSection: 'expense',
  });

  // Journal form state
  const [jDate, setJDate] = useState('2026-11-27');
  const [jMemo, setJMemo] = useState('');
  const [jDebit, setJDebit] = useState('acc-inventory');
  const [jCredit, setJCredit] = useState('acc-cash');
  const [jAmount, setJAmount] = useState('');
  const [jError, setJError] = useState('');
  const [saving, setSaving] = useState(false);

  const { pnl, balanceSheet, openingAccounts, journalEntries } = studio;

  const exportPnlCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Section', 'Line Item', 'Amount (INR)'],
      ...pnl.revenueLines.map((r) => ['Revenue', r.label, r.amount]),
      ['Revenue', 'Total Revenue', pnl.totalRevenue],
      ...pnl.cogsLines.map((c) => ['COGS', c.label, c.amount]),
      ['COGS', 'Total Cost of Goods Sold', pnl.totalCogs],
      ['Summary', `Gross Profit (${pnl.grossMarginPct}%)`, pnl.grossProfit],
      ...pnl.opexLines.map((o) => ['Operating Expenses', o.label, o.amount]),
      ['Operating Expenses', 'Total Operating Expenses', pnl.totalOpex],
      ['Summary', `Net Profit (${pnl.netMarginPct}%)`, pnl.netProfit],
    ];
    downloadCsv('farac-change-pnl-nov-2026.csv', rows[0] as string[], rows.slice(1));
  };

  const exportBsCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Section', 'Code', 'Account', 'Amount (INR)'],
      ...balanceSheet.assets.map((a) => ['Assets', a.code, a.label, a.amount]),
      ['Assets', '', 'Total Assets', balanceSheet.totalAssets],
      ...balanceSheet.liabilities.map((l) => ['Liabilities', l.code, l.label, l.amount]),
      ['Liabilities', '', 'Total Liabilities', balanceSheet.totalLiabilities],
      ...balanceSheet.equity.map((e) => ['Equity', e.code, e.label, e.amount]),
      ['Equity', '', 'Total Equity', balanceSheet.totalEquity],
      ['Check', '', 'Total Liabilities & Equity', balanceSheet.totalLiabilities + balanceSheet.totalEquity],
    ];
    downloadCsv('farac-change-balance-sheet-nov-2026.csv', rows[0] as string[], rows.slice(1));
  };

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setJError('');
    const amt = Number(jAmount);
    if (!jMemo.trim() || jDebit === jCredit || !Number.isFinite(amt) || amt <= 0) {
      setJError('Select distinct debit and credit accounts, enter a memo, and enter a positive amount.');
      return;
    }
    setSaving(true);
    try {
      await onPostJournal({
        date: jDate,
        memo: jMemo.trim(),
        debitAccountId: jDebit,
        creditAccountId: jCredit,
        amount: amt,
        createdBy: activeMember.name,
      });
      setJMemo('');
      setJAmount('');
    } catch (err) {
      setJError(err instanceof Error ? err.message : 'Unable to post journal entry.');
    } finally {
      setSaving(false);
    }
  };

  const accountName = (id: string) => openingAccounts.find((a) => a.id === id)?.name ?? id;

  const getLiveBalance = (acc: OpeningAccount): number | null => {
    const bsLine =
      balanceSheet.assets.find((l) => l.id === acc.id) ??
      balanceSheet.liabilities.find((l) => l.id === acc.id) ??
      balanceSheet.equity.find((l) => l.id === acc.id);
    if (bsLine) return bsLine.amount;
    const pnlLine =
      pnl.revenueLines.find((l) => l.id === acc.id) ??
      pnl.opexLines.find((l) => l.id === acc.id);
    if (pnlLine) return pnlLine.amount;
    return acc.openingBalance;
  };

  const selectedDebitAcc = openingAccounts.find((a) => a.id === jDebit) ?? null;
  const selectedCreditAcc = openingAccounts.find((a) => a.id === jCredit) ?? null;

  const openCreateLedger = (targetSlot?: 'debit' | 'credit', defaultSection: AccountSection = 'expense') => {
    setLedgerModal({
      isOpen: true,
      mode: 'create',
      targetSlot,
      account: null,
      defaultSection,
    });
  };

  const openEditLedger = (acc: OpeningAccount) => {
    setLedgerModal({
      isOpen: true,
      mode: 'edit',
      account: acc,
      defaultSection: acc.section,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
            Financial Statements & Ledger
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Live double-entry Profit & Loss and Balance Sheet for Farac Change (Kozhikode)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'pnl' && (
            <button
              type="button"
              onClick={exportPnlCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export P&L CSV
            </button>
          )}
          {subTab === 'balance-sheet' && (
            <button
              type="button"
              onClick={exportBsCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Balance Sheet CSV
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg w-fit">
        {([
          { id: 'pnl', label: 'Profit & Loss (P&L)' },
          { id: 'balance-sheet', label: 'Balance Sheet' },
          { id: 'journal', label: `Journal & Opening Balances (${journalEntries.length})` },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* PROFIT & LOSS STATEMENT */}
      {subTab === 'pnl' && (
        <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Statement of Profit & Loss
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Period: {pnl.period} · Accrual basis (Revenue recognized on Garment Delivery)
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <p className="text-xs text-stone-500 dark:text-stone-400">Net Margin</p>
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                {pnl.netMarginPct}%
              </p>
            </div>
          </div>

          <div className="p-6 space-y-6 text-sm">
            {/* Revenue */}
            <div>
              <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 pb-2 border-b border-stone-200 dark:border-stone-800">
                Income / Revenue
              </h3>
              <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
                {pnl.revenueLines.map((line) => (
                  <div key={line.id} className="py-2.5 flex items-center justify-between">
                    <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatINR(line.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between font-semibold">
                <span className="text-stone-900 dark:text-stone-100">Total Revenue</span>
                <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                  {formatINR(pnl.totalRevenue)}
                </span>
              </div>
            </div>

            {/* COGS */}
            <div>
              <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 pb-2 border-b border-stone-200 dark:border-stone-800">
                Cost of Goods Sold (Fabrics, Zari & Tailoring)
              </h3>
              <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
                {pnl.cogsLines.map((line) => (
                  <div key={line.id} className="py-2.5 flex items-center justify-between">
                    <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatINR(line.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between font-semibold">
                <span className="text-stone-900 dark:text-stone-100">Total Cost of Goods Sold</span>
                <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                  {formatINR(pnl.totalCogs)}
                </span>
              </div>
            </div>

            {/* Gross Profit */}
            <div className="py-3 px-4 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg flex items-center justify-between font-semibold">
              <span className="text-stone-900 dark:text-stone-100">
                Gross Profit ({pnl.grossMarginPct}% Margin)
              </span>
              <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                {formatINR(pnl.grossProfit)}
              </span>
            </div>

            {/* Operating Expenses */}
            <div>
              <h3 className="text-xs font-semibold text-stone-500 dark:text-stone-400 pb-2 border-b border-stone-200 dark:border-stone-800">
                Studio Operating Expenses
              </h3>
              <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
                {pnl.opexLines.map((line) => (
                  <div key={line.id} className="py-2.5 flex items-center justify-between">
                    <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatINR(line.amount)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between font-semibold">
                <span className="text-stone-900 dark:text-stone-100">Total Operating Expenses</span>
                <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                  {formatINR(pnl.totalOpex)}
                </span>
              </div>
            </div>

            {/* Net Profit */}
            <div className="pt-4 border-t-2 border-stone-900 dark:border-stone-200 flex items-center justify-between text-base font-semibold">
              <span className="text-stone-950 dark:text-stone-50">
                Net Operating Profit ({pnl.period})
              </span>
              <span
                className={`font-mono tabular-nums ${
                  pnl.netProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatINR(pnl.netProfit)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* BALANCE SHEET */}
      {subTab === 'balance-sheet' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-4 py-3 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  balanceSheet.isBalanced
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              />
              <span className="font-medium text-stone-900 dark:text-stone-100">
                {balanceSheet.isBalanced
                  ? 'Accounting Equation Balanced: Assets = Liabilities + Equity'
                  : 'Out of Balance'}
              </span>
            </div>
            <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
              As of {formatDateShort(balanceSheet.asOfDate)}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Assets */}
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-6 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100 pb-3 border-b border-stone-200 dark:border-stone-800">
                  Assets
                </h2>
                <div className="divide-y divide-stone-100 dark:divide-stone-800/70 text-sm mt-2">
                  {balanceSheet.assets.map((line) => (
                    <div key={line.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <span className="font-mono text-xs text-stone-400 mr-2">{line.code}</span>
                        <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-stone-900 dark:text-stone-100">
                        {formatINR(line.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-6 pt-3 border-t-2 border-stone-900 dark:border-stone-200 flex items-center justify-between text-sm font-semibold">
                <span className="text-stone-950 dark:text-stone-50">Total Assets</span>
                <span className="font-mono tabular-nums text-stone-950 dark:text-stone-50">
                  {formatINR(balanceSheet.totalAssets)}
                </span>
              </div>
            </div>

            {/* Liabilities & Equity */}
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-6 flex flex-col justify-between">
              <div className="space-y-6">
                <div>
                  <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100 pb-3 border-b border-stone-200 dark:border-stone-800">
                    Liabilities
                  </h2>
                  <div className="divide-y divide-stone-100 dark:divide-stone-800/70 text-sm mt-2">
                    {balanceSheet.liabilities.map((line) => (
                      <div key={line.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-mono text-xs text-stone-400 mr-2">{line.code}</span>
                          <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            line.id === 'bank-suspense'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {formatINR(line.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-sm font-semibold">
                    <span className="text-stone-900 dark:text-stone-100">Total Liabilities</span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatINR(balanceSheet.totalLiabilities)}
                    </span>
                  </div>
                </div>

                <div>
                  <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100 pb-3 border-b border-stone-200 dark:border-stone-800">
                    Owner&apos;s Equity
                  </h2>
                  <div className="divide-y divide-stone-100 dark:divide-stone-800/70 text-sm mt-2">
                    {balanceSheet.equity.map((line) => (
                      <div key={line.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-mono text-xs text-stone-400 mr-2">{line.code}</span>
                          <span className="text-stone-800 dark:text-stone-200">{line.label}</span>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-stone-900 dark:text-stone-100">
                          {formatINR(line.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-sm font-semibold">
                    <span className="text-stone-900 dark:text-stone-100">Total Equity</span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatINR(balanceSheet.totalEquity)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-3 border-t-2 border-stone-900 dark:border-stone-200 flex items-center justify-between text-sm font-semibold">
                <span className="text-stone-950 dark:text-stone-50">Total Liabilities & Equity</span>
                <span className="font-mono tabular-nums text-stone-950 dark:text-stone-50">
                  {formatINR(balanceSheet.totalLiabilities + balanceSheet.totalEquity)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* JOURNAL & OPENING BALANCES */}
      {subTab === 'journal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Post Double-Entry Journal */}
          <div className="lg:col-span-5 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-6">
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
              Post Double-Entry Journal
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 mb-4">
              Record till-to-bank deposits, inventory purchases, or vendor settlements
            </p>

            {jError && (
              <div className="mb-4 p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                {jError}
              </div>
            )}

            <form onSubmit={handlePostJournal} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={jDate}
                    onChange={(e) => setJDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="5000"
                    value={jAmount}
                    onChange={(e) => setJAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Debit Account (Assets/Expenses ↑ · Liab/Eq/Rev ↓)
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedDebitAcc && (
                      <button
                        type="button"
                        onClick={() => openEditLedger(selectedDebitAcc)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Alter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCreateLedger('debit', 'expense')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Ledger
                    </button>
                  </div>
                </div>
                <select
                  value={jDebit}
                  onChange={(e) => setJDebit(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer"
                >
                  {SECTION_GROUPS.map((grp) => {
                    const items = openingAccounts.filter((a) => a.section === grp.section);
                    if (items.length === 0) return null;
                    return (
                      <optgroup key={grp.section} label={grp.label}>
                        {items.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
                {selectedDebitAcc && (
                  <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                    {selectedDebitAcc.code} · {selectedDebitAcc.section} · Live{' '}
                    {formatINR(getLiveBalance(selectedDebitAcc) ?? 0)}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Credit Account (Liab/Eq/Rev ↑ · Assets/Expenses ↓)
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedCreditAcc && (
                      <button
                        type="button"
                        onClick={() => openEditLedger(selectedCreditAcc)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Alter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCreateLedger('credit', 'liability')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Ledger
                    </button>
                  </div>
                </div>
                <select
                  value={jCredit}
                  onChange={(e) => setJCredit(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer"
                >
                  {SECTION_GROUPS.map((grp) => {
                    const items = openingAccounts.filter((a) => a.section === grp.section);
                    if (items.length === 0) return null;
                    return (
                      <optgroup key={grp.section} label={grp.label}>
                        {items.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
                {selectedCreditAcc && (
                  <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                    {selectedCreditAcc.code} · {selectedCreditAcc.section} · Live{' '}
                    {formatINR(getLiveBalance(selectedCreditAcc) ?? 0)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Journal Memo
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Cash deposit from studio till to Federal Bank"
                  value={jMemo}
                  onChange={(e) => setJMemo(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Posting Entry...' : 'Post Balanced Journal'}
              </button>
            </form>
          </div>

          {/* Right: Chart of Accounts & Opening Balances + Journal History */}
          <div className="lg:col-span-7 space-y-6">
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    Chart of Ledgers &amp; Opening Balances
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Add new ledgers or alter codes, names, sections, and opening balances
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateLedger(undefined, 'expense')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Ledger
                </button>
              </div>

              <div className="divide-y divide-stone-100 dark:divide-stone-800/80 text-xs">
                {openingAccounts.map((acc) => (
                  <div key={acc.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <span className="font-mono text-stone-400 mr-2">{acc.code}</span>
                      <span className="font-medium text-stone-900 dark:text-stone-100">
                        {acc.name}
                      </span>
                      <span className="ml-2 text-stone-500 dark:text-stone-400">
                        · {acc.section}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums font-medium text-stone-900 dark:text-stone-100">
                        {formatINR(acc.openingBalance)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditLedger(acc)}
                        aria-label={`Alter ledger ${acc.name}`}
                        title={`Alter ${acc.name}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Alter
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {journalEntries.length > 0 && (
              <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-6">
                <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mb-3">
                  Posted Journal Entries
                </h3>
                <div className="divide-y divide-stone-100 dark:divide-stone-800/80 text-xs">
                  {journalEntries.map((j: JournalEntry) => (
                    <div key={j.id} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-medium text-stone-900 dark:text-stone-100">{j.memo}</p>
                        <p className="text-stone-500 dark:text-stone-400 mt-0.5">
                          Dr {accountName(j.debitAccountId)} / Cr {accountName(j.creditAccountId)} ·{' '}
                          {formatDateShort(j.date)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                        {formatINR(j.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <LedgerEditorModal
        isOpen={ledgerModal.isOpen}
        mode={ledgerModal.mode}
        initialAccount={ledgerModal.account}
        defaultSection={ledgerModal.defaultSection}
        existingAccounts={openingAccounts}
        onClose={() => setLedgerModal((prev) => ({ ...prev, isOpen: false }))}
        onCreate={async (payload) => {
          const createdId = await onCreateLedger(payload);
          if (createdId) {
            if (ledgerModal.targetSlot === 'debit') setJDebit(createdId);
            if (ledgerModal.targetSlot === 'credit') setJCredit(createdId);
          }
          return createdId;
        }}
        onUpdate={onUpdateLedger}
        onDelete={async (accountId) => {
          await onDeleteLedger(accountId);
          if (jDebit === accountId) {
            const fallback = openingAccounts.find((a) => a.id !== accountId);
            if (fallback) setJDebit(fallback.id);
          }
          if (jCredit === accountId) {
            const fallback = openingAccounts.find((a) => a.id !== accountId && a.id !== jDebit);
            if (fallback) setJCredit(fallback.id);
          }
        }}
      />
    </div>
  );
}
