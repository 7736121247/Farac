import type {
  AccountSection,
  BalanceSheetLine,
  BalanceSheetReport,
  BankMatchTargetType,
  BankTransaction,
  BudgetCategory,
  CustomOrder,
  FinancialGroup,
  OpeningAccount,
  OrderCategory,
  OrderStage,
  PaymentMethod,
  ProfitAndLossLine,
  ProfitAndLossReport,
  StudioDatabase,
  StudioMember,
  StudioStateResponse,
} from '../types/studio.ts';

export const STRUCTURAL_ACCOUNT_IDS = new Set([
  'acc-cash',
  'acc-bank',
  'acc-capital',
  'acc-retained',
]);

export const VALID_SECTIONS: AccountSection[] = [
  'asset',
  'liability',
  'equity',
  'revenue',
  'expense',
];

export function isDebitNormalSection(section: string): boolean {
  return section === 'asset' || section === 'expense';
}

export function extractPureStudioDatabase(studio: StudioDatabase): StudioDatabase {
  return {
    studioName: studio.studioName,
    location: studio.location,
    period: studio.period,
    members: studio.members,
    orders: studio.orders,
    budgets: studio.budgets,
    bankFeed: studio.bankFeed,
    openingAccounts: studio.openingAccounts,
    journalEntries: studio.journalEntries,
  };
}

export function studioDatabaseFingerprint(db: StudioDatabase): string {
  return JSON.stringify(extractPureStudioDatabase(db));
}

export function createMinimalEmptyDatabase(current?: Partial<StudioDatabase>): StudioDatabase {
  return {
    studioName: current?.studioName || 'Farac Change',
    location:
      current?.location?.replace(/^Mavoor Road,\s*/i, '').trim() || 'Kozhikode, Kerala',
    period: current?.period || 'November 2026',
    members:
      current?.members && current.members.length > 0
        ? current.members
        : [{ id: 'mem-1', name: 'Aysha Fareedha', role: 'Founder & Lead Designer' }],
    orders: [],
    budgets:
      current?.budgets && current.budgets.length > 0
        ? current.budgets.map((b) => ({
            ...b,
            directSpent: 0,
            comments: [],
          }))
        : [
            {
              id: 'bdg-fabrics',
              name: 'Fabrics & Silks',
              group: 'cogs',
              allocated: 65000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Kuthampully handloom, Banarasi georgette, organza, and organic kids mulmul.',
              comments: [],
            },
            {
              id: 'bdg-embroidery',
              name: 'Embroidery, Zari & Trims',
              group: 'cogs',
              allocated: 28000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Aari work, zardozi threads, pearls, laces, and boutique buttons.',
              comments: [],
            },
            {
              id: 'bdg-tailoring',
              name: 'Tailoring & Artisan Wages',
              group: 'cogs',
              allocated: 45000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Master cutter, karigars, embroidery piece-rate wages, and finishing.',
              comments: [],
            },
            {
              id: 'bdg-rent',
              name: 'Studio Rent & Utilities',
              group: 'opex',
              allocated: 24000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Mavoor Road boutique showroom rent, KSEB electricity, and fiber internet.',
              comments: [],
            },
            {
              id: 'bdg-packaging',
              name: 'Packaging & Boutique Display',
              group: 'opex',
              allocated: 12000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Custom muslin garment bags, woven Farac Change labels, and gift boxes.',
              comments: [],
            },
            {
              id: 'bdg-marketing',
              name: 'Bridal Lookbook & Local Ads',
              group: 'opex',
              allocated: 15000,
              directSpent: 0,
              owner: 'Aysha Fareedha',
              description: 'Kozhikode bridal showcase reel, studio photography, and Instagram boosts.',
              comments: [],
            },
          ],
    bankFeed: [],
    openingAccounts:
      current?.openingAccounts && current.openingAccounts.length > 0
        ? current.openingAccounts.map((acc) => ({
            ...acc,
            openingBalance: 0,
          }))
        : [
            {
              id: 'acc-cash',
              code: '1010',
              name: 'Cash in Hand (Studio Till)',
              section: 'asset',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-bank',
              code: '1020',
              name: 'Federal Bank Kozhikode Current A/C',
              section: 'asset',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-inventory',
              code: '1200',
              name: 'Fabric, Silk & Zari Inventory',
              section: 'asset',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-equipment',
              code: '1500',
              name: 'Sewing Machines & Studio Fixtures',
              section: 'asset',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-payables',
              code: '2010',
              name: 'Artisan & Vendor Payables',
              section: 'liability',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-gst',
              code: '2100',
              name: 'GST Payable (Net)',
              section: 'liability',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-capital',
              code: '3010',
              name: "Owner's Capital (Aysha Fareedha)",
              section: 'equity',
              openingBalance: 0,
              editable: true,
            },
            {
              id: 'acc-retained',
              code: '3020',
              name: 'Retained Earnings (Prior Periods)',
              section: 'equity',
              openingBalance: 0,
              editable: true,
            },
          ],
    journalEntries: [],
  };
}

export function normalizeStudioDatabase(raw: unknown): StudioDatabase | null {
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw as Partial<StudioDatabase>;
  const defaults = createMinimalEmptyDatabase();
  const safeMembers = Array.isArray(payload.members) && payload.members.length > 0
    ? payload.members
    : defaults.members;
  const safeOrders = Array.isArray(payload.orders) ? payload.orders : [];
  const safeBudgets = Array.isArray(payload.budgets) && payload.budgets.length > 0
    ? payload.budgets.map((b) => ({
        ...b,
        allocated: Number(b.allocated) || 0,
        directSpent: Number(b.directSpent) || 0,
        comments: Array.isArray(b.comments) ? b.comments : [],
      }))
    : defaults.budgets;
  const safeBankFeed = Array.isArray(payload.bankFeed)
    ? payload.bankFeed.map((tx) => ({
        ...tx,
        amount: Number(tx.amount) || 0,
      }))
    : [];
  const safeAccounts = Array.isArray(payload.openingAccounts) && payload.openingAccounts.length > 0
    ? payload.openingAccounts.map((acc) => ({
        ...acc,
        openingBalance: Number(acc.openingBalance) || 0,
        editable: acc.editable !== false,
      }))
    : defaults.openingAccounts;
  const safeJournals = Array.isArray(payload.journalEntries)
    ? payload.journalEntries.map((j) => ({
        ...j,
        amount: Number(j.amount) || 0,
      }))
    : [];

  return {
    studioName:
      typeof payload.studioName === 'string' && payload.studioName.trim()
        ? payload.studioName
        : defaults.studioName,
    location:
      typeof payload.location === 'string' && payload.location.trim()
        ? payload.location.replace(/^Mavoor Road,\s*/i, '').trim() || defaults.location
        : defaults.location,
    period:
      typeof payload.period === 'string' && payload.period.trim()
        ? payload.period
        : defaults.period,
    members: safeMembers,
    orders: safeOrders.map((o) => ({
      ...o,
      totalAmount: Number(o.totalAmount) || 0,
      paidAmount: Number(o.paidAmount) || 0,
      payments: Array.isArray(o.payments)
        ? o.payments.map((p) => ({ ...p, amount: Number(p.amount) || 0 }))
        : [],
    })),
    budgets: safeBudgets,
    bankFeed: safeBankFeed,
    openingAccounts: safeAccounts,
    journalEntries: safeJournals,
  };
}

export function computeStudioState(db: StudioDatabase): StudioStateResponse {
  // 1. Compute bank reconciled amounts per budget
  const bankSpentByBudget = new Map<string, number>();
  let totalBankCredits = 0;
  let totalBankDebits = 0;
  let unmatchedNetSuspense = 0;
  let matchedOtherRevenue = 0;

  const accountAdjustments = new Map<string, number>();

  for (const tx of db.bankFeed) {
    if (tx.status === 'excluded') continue;

    if (tx.direction === 'credit') {
      totalBankCredits += tx.amount;
    } else {
      totalBankDebits += tx.amount;
    }

    if (tx.status === 'unmatched') {
      unmatchedNetSuspense += tx.direction === 'credit' ? tx.amount : -tx.amount;
      continue;
    }

    if (tx.status === 'matched') {
      if (tx.matchedTargetType === 'budget' && tx.matchedTargetId) {
        const current = bankSpentByBudget.get(tx.matchedTargetId) ?? 0;
        const delta = tx.direction === 'debit' ? tx.amount : -tx.amount;
        bankSpentByBudget.set(tx.matchedTargetId, current + delta);
      } else if (tx.matchedTargetType === 'account' && tx.matchedTargetId) {
        if (tx.matchedTargetId === 'rev-other') {
          matchedOtherRevenue += tx.direction === 'credit' ? tx.amount : -tx.amount;
        } else {
          const current = accountAdjustments.get(tx.matchedTargetId) ?? 0;
          const acc = db.openingAccounts.find((a) => a.id === tx.matchedTargetId);
          if (acc) {
            const delta = isDebitNormalSection(acc.section)
              ? tx.direction === 'debit'
                ? tx.amount
                : -tx.amount
              : tx.direction === 'credit'
                ? tx.amount
                : -tx.amount;
            accountAdjustments.set(tx.matchedTargetId, current + delta);
          }
        }
      }
    }
  }

  // 2. Budgets with actuals
  const budgetsWithActuals = db.budgets.map((b) => {
    const bankReconciledSpent = bankSpentByBudget.get(b.id) ?? 0;
    const totalSpent = b.directSpent + bankReconciledSpent;
    const remaining = b.allocated - totalSpent;
    const utilizationPct = b.allocated > 0 ? Math.round((totalSpent / b.allocated) * 100) : 0;
    return {
      ...b,
      bankReconciledSpent,
      totalSpent,
      remaining,
      utilizationPct,
    };
  });

  // 3. Orders -> Revenue, Accounts Receivable, Customer Advances, and Non-Bank Cash Paid
  let womenRevenue = 0;
  let kidsRevenue = 0;
  let accountsReceivable = 0;
  let customerAdvances = 0;
  let nonBankOrderCash = 0;

  for (const order of db.orders) {
    if (order.stage === 'Delivered') {
      if (order.category === 'Women') {
        womenRevenue += order.totalAmount;
      } else {
        kidsRevenue += order.totalAmount;
      }
      const due = Math.max(0, order.totalAmount - order.paidAmount);
      accountsReceivable += due;
    } else {
      customerAdvances += order.paidAmount;
    }

    for (const p of order.payments) {
      if (!p.bankTransactionId) {
        nonBankOrderCash += p.amount;
      }
    }
  }

  const totalDirectBudgetSpent = db.budgets.reduce((acc, b) => acc + b.directSpent, 0);

  // Manual Journal Entries adjustments
  for (const j of db.journalEntries) {
    const debitAcc = db.openingAccounts.find((a) => a.id === j.debitAccountId);
    const creditAcc = db.openingAccounts.find((a) => a.id === j.creditAccountId);
    if (debitAcc) {
      const curr = accountAdjustments.get(debitAcc.id) ?? 0;
      const delta = isDebitNormalSection(debitAcc.section) ? j.amount : -j.amount;
      accountAdjustments.set(debitAcc.id, curr + delta);
    }
    if (creditAcc) {
      const curr = accountAdjustments.get(creditAcc.id) ?? 0;
      const delta = isDebitNormalSection(creditAcc.section) ? -j.amount : j.amount;
      accountAdjustments.set(creditAcc.id, curr + delta);
    }
  }

  const getOpeningAdjusted = (id: string): number => {
    const acc = db.openingAccounts.find((a) => a.id === id);
    if (!acc) return 0;
    return acc.openingBalance + (accountAdjustments.get(id) ?? 0);
  };

  // 4. Profit & Loss Report
  const revenueLines: ProfitAndLossLine[] = [
    { id: 'rev-women', label: "Custom Women's Couture (Delivered)", amount: womenRevenue },
    { id: 'rev-kids', label: 'Kids Bespoke & Festive Wear (Delivered)', amount: kidsRevenue },
  ];
  if (matchedOtherRevenue !== 0) {
    revenueLines.push({
      id: 'rev-other',
      label: 'Alterations, Styling & Misc Revenue',
      amount: matchedOtherRevenue,
    });
  }
  for (const acc of db.openingAccounts) {
    if (acc.section === 'revenue') {
      revenueLines.push({
        id: acc.id,
        label: `${acc.code} · ${acc.name}`,
        amount: getOpeningAdjusted(acc.id),
      });
    }
  }
  const totalRevenue = revenueLines.reduce((sum, l) => sum + l.amount, 0);

  const cogsLines: ProfitAndLossLine[] = budgetsWithActuals
    .filter((b) => b.group === 'cogs')
    .map((b) => ({ id: b.id, label: b.name, amount: b.totalSpent }));
  const totalCogs = cogsLines.reduce((sum, l) => sum + l.amount, 0);
  const grossProfit = totalRevenue - totalCogs;
  const grossMarginPct = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 1000) / 10 : 0;

  const opexLines: ProfitAndLossLine[] = budgetsWithActuals
    .filter((b) => b.group === 'opex')
    .map((b) => ({ id: b.id, label: b.name, amount: b.totalSpent }));
  for (const acc of db.openingAccounts) {
    if (acc.section === 'expense') {
      opexLines.push({
        id: acc.id,
        label: `${acc.code} · ${acc.name}`,
        amount: getOpeningAdjusted(acc.id),
      });
    }
  }
  const totalOpex = opexLines.reduce((sum, l) => sum + l.amount, 0);
  const netProfit = grossProfit - totalOpex;
  const netMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0;

  const pnl: ProfitAndLossReport = {
    period: db.period,
    revenueLines,
    totalRevenue,
    cogsLines,
    totalCogs,
    grossProfit,
    grossMarginPct,
    opexLines,
    totalOpex,
    netProfit,
    netMarginPct,
  };

  // 5. Balance Sheet Report
  const cashAcc = db.openingAccounts.find((a) => a.id === 'acc-cash');
  const bankAcc = db.openingAccounts.find((a) => a.id === 'acc-bank');
  const capitalAcc = db.openingAccounts.find((a) => a.id === 'acc-capital');
  const retainedAcc = db.openingAccounts.find((a) => a.id === 'acc-retained');

  const cashBalance = getOpeningAdjusted('acc-cash') + nonBankOrderCash - totalDirectBudgetSpent;
  const bankBalance = getOpeningAdjusted('acc-bank') + totalBankCredits - totalBankDebits;

  const assets: BalanceSheetLine[] = [
    {
      id: 'acc-cash',
      code: cashAcc?.code ?? '1010',
      label: cashAcc?.name ?? 'Cash in Hand (Studio Till)',
      amount: cashBalance,
      editable: true,
    },
    {
      id: 'acc-bank',
      code: bankAcc?.code ?? '1020',
      label: bankAcc?.name ?? 'Federal Bank Kozhikode Current A/C',
      amount: bankBalance,
      editable: true,
    },
    {
      id: 'ar-orders',
      code: '1100',
      label: 'Accounts Receivable (Delivered Balances)',
      amount: accountsReceivable,
    },
  ];

  for (const acc of db.openingAccounts) {
    if (acc.section === 'asset' && acc.id !== 'acc-cash' && acc.id !== 'acc-bank') {
      assets.push({
        id: acc.id,
        code: acc.code,
        label: acc.name,
        amount: getOpeningAdjusted(acc.id),
        editable: acc.editable,
      });
    }
  }

  const liabilities: BalanceSheetLine[] = [
    {
      id: 'cust-advances',
      code: '2005',
      label: 'Customer Advances (Active Custom Orders)',
      amount: customerAdvances,
    },
  ];

  for (const acc of db.openingAccounts) {
    if (acc.section === 'liability') {
      liabilities.push({
        id: acc.id,
        code: acc.code,
        label: acc.name,
        amount: getOpeningAdjusted(acc.id),
        editable: acc.editable,
      });
    }
  }

  if (unmatchedNetSuspense !== 0) {
    liabilities.push({
      id: 'bank-suspense',
      code: '2990',
      label: 'Unreconciled Bank Feed Suspense (Net)',
      amount: unmatchedNetSuspense,
    });
  }

  const equity: BalanceSheetLine[] = [
    {
      id: 'acc-capital',
      code: capitalAcc?.code ?? '3010',
      label: capitalAcc?.name ?? "Owner's Capital (Aysha Fareedha)",
      amount: getOpeningAdjusted('acc-capital'),
      editable: true,
    },
    {
      id: 'acc-retained',
      code: retainedAcc?.code ?? '3020',
      label: retainedAcc?.name ?? 'Retained Earnings (Prior Periods)',
      amount: getOpeningAdjusted('acc-retained'),
      editable: true,
    },
  ];

  for (const acc of db.openingAccounts) {
    if (acc.section === 'equity' && acc.id !== 'acc-capital' && acc.id !== 'acc-retained') {
      equity.push({
        id: acc.id,
        code: acc.code,
        label: acc.name,
        amount: getOpeningAdjusted(acc.id),
        editable: acc.editable,
      });
    }
  }

  equity.push({
    id: 'curr-net-profit',
    code: '3090',
    label: `Current Period Net Profit (${db.period})`,
    amount: netProfit,
  });

  const totalAssets = assets.reduce((sum, a) => sum + a.amount, 0);
  const totalLiabilities = liabilities.reduce((sum, l) => sum + l.amount, 0);
  const totalEquity = equity.reduce((sum, e) => sum + e.amount, 0);

  const balanceSheet: BalanceSheetReport = {
    asOfDate: new Date().toISOString().slice(0, 10),
    assets,
    totalAssets,
    liabilities,
    totalLiabilities,
    equity,
    totalEquity,
    isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
  };

  return {
    ...db,
    budgetsWithActuals,
    pnl,
    balanceSheet,
  };
}

export function nextOrderCode(orders: CustomOrder[]): string {
  let maxNum = 100;
  for (const o of orders) {
    const match = o.orderCode.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `FC-2026-${maxNum + 1}`;
}

export type StudioMutationAction =
  | 'createOrder'
  | 'updateOrder'
  | 'deleteOrder'
  | 'createBudget'
  | 'updateBudget'
  | 'addBudgetComment'
  | 'importBankRows'
  | 'reconcileBankTx'
  | 'createAccount'
  | 'updateAccount'
  | 'deleteAccount'
  | 'postJournal'
  | 'addMember'
  | 'deleteMember'
  | 'clearEntries'
  | 'replaceAll';

export interface StudioMutationOp {
  opId: string;
  action: StudioMutationAction;
  actor: string;
  summary: string;
  timestamp: string;
  data: Record<string, unknown>;
}

function cloneDb(db: StudioDatabase): StudioDatabase {
  return JSON.parse(JSON.stringify(extractPureStudioDatabase(db))) as StudioDatabase;
}

export function applyStudioMutation(base: StudioDatabase, op: StudioMutationOp): StudioDatabase {
  const db = cloneDb(base);
  const data = op.data;

  switch (op.action) {
    case 'createOrder': {
      const order = data.order as CustomOrder;
      if (order && !db.orders.some((o) => o.id === order.id)) {
        db.orders.unshift(order);
      }
      break;
    }

    case 'updateOrder': {
      const orderId = String(data.orderId ?? '');
      const patch = (data.patch ?? {}) as {
        stage?: OrderStage;
        measurements?: string;
        fabricNotes?: string;
        deliveryDate?: string;
        assignedArtisan?: string;
        payment?: {
          id: string;
          date: string;
          amount: number;
          method: PaymentMethod;
          reference: string;
          recordedBy: string;
        };
      };
      const order = db.orders.find((o) => o.id === orderId);
      if (order) {
        if (patch.stage) order.stage = patch.stage;
        if (typeof patch.measurements === 'string') order.measurements = patch.measurements;
        if (typeof patch.fabricNotes === 'string') order.fabricNotes = patch.fabricNotes;
        if (typeof patch.deliveryDate === 'string') order.deliveryDate = patch.deliveryDate;
        if (typeof patch.assignedArtisan === 'string') order.assignedArtisan = patch.assignedArtisan;
        if (patch.payment && patch.payment.amount > 0) {
          if (!order.payments.some((p) => p.id === patch.payment!.id)) {
            order.payments.push(patch.payment);
            order.paidAmount += patch.payment.amount;
          }
        }
      }
      break;
    }

    case 'deleteOrder': {
      const orderId = String(data.orderId ?? '');
      db.orders = db.orders.filter((o) => o.id !== orderId);
      for (const tx of db.bankFeed) {
        if (tx.matchedTargetType === 'order' && tx.matchedTargetId === orderId) {
          tx.status = 'unmatched';
          delete tx.matchedTargetType;
          delete tx.matchedTargetId;
          delete tx.matchedLabel;
          delete tx.reconciledBy;
          delete tx.reconciledAt;
        }
      }
      break;
    }

    case 'createBudget': {
      const budget = data.budget as BudgetCategory;
      if (budget && !db.budgets.some((b) => b.id === budget.id)) {
        db.budgets.push(budget);
      }
      break;
    }

    case 'updateBudget': {
      const budgetId = String(data.budgetId ?? '');
      const patch = (data.patch ?? {}) as {
        allocated?: number;
        addDirectExpense?: number;
        owner?: string;
        description?: string;
      };
      const budget = db.budgets.find((b) => b.id === budgetId);
      if (budget) {
        if (typeof patch.allocated === 'number' && patch.allocated >= 0) {
          budget.allocated = patch.allocated;
        }
        if (typeof patch.addDirectExpense === 'number' && patch.addDirectExpense > 0) {
          budget.directSpent += patch.addDirectExpense;
        }
        if (typeof patch.owner === 'string' && patch.owner.trim()) {
          budget.owner = patch.owner.trim();
        }
        if (typeof patch.description === 'string') {
          budget.description = patch.description.trim();
        }
      }
      break;
    }

    case 'addBudgetComment': {
      const budgetId = String(data.budgetId ?? '');
      const comment = data.comment as BudgetCategory['comments'][number];
      const budget = db.budgets.find((b) => b.id === budgetId);
      if (budget && comment && !budget.comments.some((c) => c.id === comment.id)) {
        budget.comments.push(comment);
      }
      break;
    }

    case 'importBankRows': {
      const rows = Array.isArray(data.rows) ? (data.rows as BankTransaction[]) : [];
      const existingIds = new Set(db.bankFeed.map((t) => t.id));
      const fresh = rows.filter((r) => !existingIds.has(r.id));
      db.bankFeed = [...fresh, ...db.bankFeed];
      break;
    }

    case 'reconcileBankTx': {
      const txId = String(data.txId ?? '');
      const action = data.action as 'match' | 'unmatch' | 'exclude';
      const targetType = data.targetType as BankMatchTargetType | undefined;
      const targetId = data.targetId as string | undefined;
      const reconciledBy = String(data.reconciledBy ?? op.actor ?? 'Aysha Fareedha');
      const paymentId = data.paymentId as string | undefined;
      const tx = db.bankFeed.find((t) => t.id === txId);
      if (!tx) break;

      if (tx.status === 'matched' && tx.matchedTargetType === 'order' && tx.matchedTargetId) {
        const prevOrder = db.orders.find((o) => o.id === tx.matchedTargetId);
        if (prevOrder) {
          const payIdx = prevOrder.payments.findIndex((p) => p.bankTransactionId === tx.id);
          if (payIdx !== -1) {
            const [removedPay] = prevOrder.payments.splice(payIdx, 1);
            prevOrder.paidAmount = Math.max(0, prevOrder.paidAmount - removedPay.amount);
          }
        }
      }

      if (action === 'unmatch') {
        tx.status = 'unmatched';
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
        delete tx.matchedLabel;
        delete tx.reconciledBy;
        delete tx.reconciledAt;
      } else if (action === 'exclude') {
        tx.status = 'excluded';
        tx.matchedLabel = 'Excluded duplicate / memo';
        tx.reconciledBy = reconciledBy;
        tx.reconciledAt = op.timestamp;
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
      } else if (action === 'match' && targetType && targetId) {
        let matchedLabel = '';
        if (targetType === 'order') {
          const order = db.orders.find((o) => o.id === targetId);
          if (order && tx.direction === 'credit') {
            order.payments.push({
              id: paymentId || `pay-${tx.id}`,
              date: tx.date,
              amount: tx.amount,
              method: tx.reference.startsWith('UPI') ? 'UPI' : 'Bank Transfer',
              reference: tx.reference,
              recordedBy: reconciledBy,
              bankTransactionId: tx.id,
            });
            order.paidAmount += tx.amount;
            matchedLabel = `${order.orderCode} · ${order.clientName}`;
          }
        } else if (targetType === 'budget') {
          const budget = db.budgets.find((b) => b.id === targetId);
          if (budget) matchedLabel = budget.name;
        } else if (targetType === 'account') {
          if (targetId === 'rev-other') {
            matchedLabel = 'Alterations, Styling & Misc Revenue';
          } else {
            const acc = db.openingAccounts.find((a) => a.id === targetId);
            if (acc) matchedLabel = acc.name;
          }
        }
        if (matchedLabel) {
          tx.status = 'matched';
          tx.matchedTargetType = targetType;
          tx.matchedTargetId = targetId;
          tx.matchedLabel = matchedLabel;
          tx.reconciledBy = reconciledBy;
          tx.reconciledAt = op.timestamp;
        }
      }
      break;
    }

    case 'createAccount': {
      const account = data.account as OpeningAccount;
      if (account && !db.openingAccounts.some((a) => a.id === account.id)) {
        db.openingAccounts.push(account);
        if (account.openingBalance !== 0) {
          const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
          if (capital) {
            capital.openingBalance += isDebitNormalSection(account.section)
              ? account.openingBalance
              : -account.openingBalance;
          }
        }
      }
      break;
    }

    case 'updateAccount': {
      const accountId = String(data.accountId ?? '');
      const patch = (data.patch ?? {}) as Partial<Pick<OpeningAccount, 'code' | 'name' | 'section' | 'openingBalance'>>;
      const acc = db.openingAccounts.find((a) => a.id === accountId);
      if (acc && acc.editable) {
        const prevSection = acc.section;
        const prevVal = acc.openingBalance;
        const nextCode = patch.code !== undefined ? patch.code.trim() : acc.code;
        const nextName = patch.name !== undefined ? patch.name.trim() : acc.name;
        const nextSection =
          patch.section !== undefined && !STRUCTURAL_ACCOUNT_IDS.has(acc.id)
            ? patch.section
            : acc.section;
        const nextVal = patch.openingBalance !== undefined ? patch.openingBalance : acc.openingBalance;

        acc.code = nextCode || acc.code;
        acc.name = nextName || acc.name;
        acc.section = nextSection;
        acc.openingBalance = nextVal;

        if (acc.id !== 'acc-capital') {
          const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
          if (capital) {
            const prevSigned = isDebitNormalSection(prevSection) ? prevVal : -prevVal;
            const nextSigned = isDebitNormalSection(nextSection) ? nextVal : -nextVal;
            capital.openingBalance += nextSigned - prevSigned;
          }
        } else {
          const retained = db.openingAccounts.find((a) => a.id === 'acc-retained');
          if (retained) {
            retained.openingBalance -= nextVal - prevVal;
          }
        }

        for (const tx of db.bankFeed) {
          if (tx.status === 'matched' && tx.matchedTargetType === 'account' && tx.matchedTargetId === acc.id) {
            tx.matchedLabel = acc.name;
          }
        }
      }
      break;
    }

    case 'deleteAccount': {
      const accountId = String(data.accountId ?? '');
      if (!STRUCTURAL_ACCOUNT_IDS.has(accountId)) {
        const idx = db.openingAccounts.findIndex((a) => a.id === accountId);
        if (idx !== -1) {
          const acc = db.openingAccounts[idx];
          if (acc.openingBalance !== 0) {
            const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
            if (capital) {
              capital.openingBalance -= isDebitNormalSection(acc.section)
                ? acc.openingBalance
                : -acc.openingBalance;
            }
          }
          db.openingAccounts.splice(idx, 1);
        }
      }
      break;
    }

    case 'postJournal': {
      const entry = data.entry as StudioDatabase['journalEntries'][number];
      if (entry && !db.journalEntries.some((j) => j.id === entry.id)) {
        db.journalEntries.unshift(entry);
      }
      break;
    }

    case 'addMember': {
      const member = data.member as StudioMember;
      if (member && !db.members.some((m) => m.id === member.id)) {
        db.members.push(member);
      }
      break;
    }

    case 'deleteMember': {
      const memberId = String(data.memberId ?? '');
      if (db.members.length > 1) {
        const idx = db.members.findIndex((m) => m.id === memberId);
        if (idx !== -1) {
          const [removed] = db.members.splice(idx, 1);
          const fallbackOwner = db.members[0]?.name ?? 'Aysha Fareedha';
          for (const budget of db.budgets) {
            if (budget.owner === removed.name) {
              budget.owner = fallbackOwner;
            }
          }
        }
      }
      break;
    }

    case 'clearEntries': {
      return createMinimalEmptyDatabase(db);
    }

    case 'replaceAll': {
      const normalized = normalizeStudioDatabase(data.database);
      if (normalized) return normalized;
      break;
    }
  }

  return db;
}

export function clientUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export type OrderCreateInput = {
  clientName: string;
  clientPhone: string;
  category: OrderCategory;
  garmentType: string;
  fabricNotes: string;
  measurements: string;
  deliveryDate: string;
  totalAmount: number;
  advanceAmount: number;
  advanceMethod: PaymentMethod;
  assignedArtisan: string;
  recordedBy: string;
};

export type BudgetCreateInput = {
  name: string;
  group: FinancialGroup;
  allocated: number;
  owner: string;
  description: string;
};
