import { MessageSquare, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { formatDateShort, formatINR } from '../lib/format';
import type { FinancialGroup, StudioMember, StudioStateResponse } from '../types/studio';

interface BudgetsViewProps {
  budgets: StudioStateResponse['budgetsWithActuals'];
  activeMember: StudioMember;
  onCreateBudget: (payload: {
    name: string;
    group: FinancialGroup;
    allocated: number;
    owner: string;
    description: string;
  }) => Promise<void>;
  onUpdateBudget: (
    budgetId: string,
    payload: { allocated?: number; addDirectExpense?: number }
  ) => Promise<void>;
  onAddComment: (
    budgetId: string,
    payload: { author: string; role: string; text: string }
  ) => Promise<void>;
}

export function BudgetsView({
  budgets,
  activeMember,
  onCreateBudget,
  onUpdateBudget,
  onAddComment,
}: BudgetsViewProps) {
  const [groupFilter, setGroupFilter] = useState<'all' | FinancialGroup>('all');
  const [expandedId, setExpandedId] = useState<string | null>(budgets[0]?.id ?? null);
  const [commentText, setCommentText] = useState<Record<string, string>>({});
  const [expenseAmount, setExpenseAmount] = useState<Record<string, string>>({});
  const [editingLimitId, setEditingLimitId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState('');

  // Add Budget Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState<FinancialGroup>('cogs');
  const [newAllocated, setNewAllocated] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = budgets.filter((b) => groupFilter === 'all' || b.group === groupFilter);

  const totalAllocated = filtered.reduce((s, b) => s + b.allocated, 0);
  const totalBankSpent = filtered.reduce((s, b) => s + b.bankReconciledSpent, 0);
  const totalCashSpent = filtered.reduce((s, b) => s + b.directSpent, 0);
  const totalSpent = totalBankSpent + totalCashSpent;
  const remaining = totalAllocated - totalSpent;

  const handleSaveLimit = async (budgetId: string) => {
    const val = Number(limitDraft);
    if (!Number.isFinite(val) || val < 0) return;
    await onUpdateBudget(budgetId, { allocated: val });
    setEditingLimitId(null);
  };

  const handleLogCashExpense = async (budgetId: string) => {
    const amt = Number(expenseAmount[budgetId]);
    if (!Number.isFinite(amt) || amt <= 0) return;
    await onUpdateBudget(budgetId, { addDirectExpense: amt });
    setExpenseAmount((prev) => ({ ...prev, [budgetId]: '' }));
  };

  const handlePostComment = async (budgetId: string) => {
    const text = (commentText[budgetId] ?? '').trim();
    if (!text) return;
    await onAddComment(budgetId, {
      author: activeMember.name,
      role: activeMember.role,
      text,
    });
    setCommentText((prev) => ({ ...prev, [budgetId]: '' }));
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const allocated = Number(newAllocated);
    if (!newName.trim() || !Number.isFinite(allocated) || allocated < 0) return;
    setSaving(true);
    try {
      await onCreateBudget({
        name: newName.trim(),
        group: newGroup,
        allocated,
        owner: activeMember.name,
        description: newDesc.trim(),
      });
      setNewName('');
      setNewAllocated('');
      setNewDesc('');
      setShowAddModal(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
            Collaborative Studio Budgeting
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Shared monthly spending limits, direct till payouts, and team approval notes
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New Budget Envelope
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 dark:divide-stone-800">
        <div className="p-4">
          <p className="text-xs text-stone-500 dark:text-stone-400">Total Allocated</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-stone-900 dark:text-stone-100">
            {formatINR(totalAllocated)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500 dark:text-stone-400">Bank Reconciled</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-stone-900 dark:text-stone-100">
            {formatINR(totalBankSpent)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500 dark:text-stone-400">Studio Till Cash</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-stone-900 dark:text-stone-100">
            {formatINR(totalCashSpent)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-stone-500 dark:text-stone-400">Remaining Headroom</p>
          <p
            className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
              remaining < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatINR(remaining)}
          </p>
        </div>
      </div>

      {/* Filter Segmented Control */}
      <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg w-fit">
        {([
          { id: 'all', label: 'All Envelopes' },
          { id: 'cogs', label: 'Direct Garment Costs (COGS)' },
          { id: 'opex', label: 'Studio Operating (OpEx)' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setGroupFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              groupFilter === tab.id
                ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Budget Envelopes List */}
      <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 divide-y divide-stone-200 dark:divide-stone-800">
        {filtered.map((b) => {
          const isOver = b.utilizationPct > 100;
          const isNear = b.utilizationPct >= 80 && !isOver;
          const isExpanded = expandedId === b.id;

          return (
            <div key={b.id} className="p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                      {b.name}
                    </h2>
                    <span className="text-xs text-stone-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      {b.group === 'cogs' ? 'Direct Cost' : 'Operating Expense'}
                    </span>
                    <span className="text-xs text-stone-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      Owner: {b.owner}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{b.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  <div className="text-left lg:text-right">
                    <p className="text-sm font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                      {formatINR(b.totalSpent)}{' '}
                      <span className="text-xs font-normal text-stone-500 dark:text-stone-400">
                        of {formatINR(b.allocated)}
                      </span>
                    </p>
                    <p
                      className={`text-xs font-mono tabular-nums ${
                        isOver
                          ? 'text-red-600 dark:text-red-400'
                          : isNear
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {isOver ? 'Over Budget' : isNear ? 'Near Limit' : 'On Track'} · {b.utilizationPct}%
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : b.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Collaborate ({b.comments.length})
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="mt-4 h-2 w-full bg-stone-100 dark:bg-stone-800 rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isOver
                      ? 'bg-red-600 dark:bg-red-500'
                      : isNear
                        ? 'bg-amber-600 dark:bg-amber-500'
                        : 'bg-emerald-600 dark:bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, b.utilizationPct))}%` }}
                />
              </div>

              {/* Expanded Collaborative Controls & Notes */}
              {isExpanded && (
                <div className="mt-5 pt-5 border-t border-stone-100 dark:border-stone-800 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Adjust Limit & Log Cash Payout */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-500 dark:text-stone-400">
                        Bank Reconciled: <strong className="font-mono text-stone-900 dark:text-stone-100">{formatINR(b.bankReconciledSpent)}</strong>
                      </span>
                      <span className="text-stone-500 dark:text-stone-400">
                        Till Cash: <strong className="font-mono text-stone-900 dark:text-stone-100">{formatINR(b.directSpent)}</strong>
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                        Monthly Allocation Limit
                      </label>
                      {editingLimitId === b.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={limitDraft}
                            onChange={(e) => setLimitDraft(e.target.value)}
                            className="flex-1 px-3 py-1.5 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveLimit(b.id)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-lg cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLimitId(null)}
                            className="px-2.5 py-1.5 text-xs text-stone-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLimitId(b.id);
                            setLimitDraft(String(b.allocated));
                          }}
                          className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                        >
                          Adjust limit from {formatINR(b.allocated)}
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                        Log Studio Till Cash Payout (₹)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          placeholder="Amount (₹)"
                          value={expenseAmount[b.id] ?? ''}
                          onChange={(e) =>
                            setExpenseAmount((prev) => ({ ...prev, [b.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-1.5 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleLogCashExpense(b.id)}
                          disabled={!expenseAmount[b.id]}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          Record Cash Expense
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right: Collaborative Notes */}
                  <div className="lg:col-span-7 space-y-3">
                    <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Team Budget Notes & Approvals
                    </p>

                    <div className="space-y-2.5 max-h-44 overflow-y-auto">
                      {b.comments.length === 0 ? (
                        <p className="text-xs text-stone-400 dark:text-stone-500">
                          No notes yet. Add an approval or procurement update for {b.name}.
                        </p>
                      ) : (
                        b.comments.map((c) => (
                          <div
                            key={c.id}
                            className="py-2 border-b border-stone-100 dark:border-stone-800 last:border-0 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2 text-stone-500 dark:text-stone-400">
                              <span className="font-medium text-stone-800 dark:text-stone-200">
                                {c.author} · {c.role}
                              </span>
                              <span className="font-mono">{formatDateShort(c.createdAt)}</span>
                            </div>
                            <p className="mt-1 text-stone-700 dark:text-stone-300">{c.text}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder={`Add note as ${activeMember.name}...`}
                        value={commentText[b.id] ?? ''}
                        onChange={(e) =>
                          setCommentText((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handlePostComment(b.id);
                          }
                        }}
                        className="flex-1 px-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                      />
                      <button
                        type="button"
                        onClick={() => handlePostComment(b.id)}
                        disabled={!(commentText[b.id] ?? '').trim()}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Post Note
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* New Budget Envelope Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                New Budget Envelope
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <form onSubmit={handleCreateBudget} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Category Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Bridal Alterations & Steaming"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    P&L Classification
                  </label>
                  <select
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value as FinancialGroup)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer"
                  >
                    <option value="cogs">Direct Cost (COGS)</option>
                    <option value="opex">Operating Expense</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Monthly Limit (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newAllocated}
                    onChange={(e) => setNewAllocated(e.target.value)}
                    placeholder="15000"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Scope & Notes
                </label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional description for studio team"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg"
                />
              </div>
              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer"
                >
                  Create Envelope
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
