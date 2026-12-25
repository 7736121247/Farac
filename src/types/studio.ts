export type OrderCategory = 'Women' | 'Kids';

export type OrderStage =
  | 'Measurement'
  | 'Cutting'
  | 'Embroidery'
  | 'Stitching'
  | 'Trial Ready'
  | 'Delivered';

export type PaymentMethod = 'UPI' | 'Bank Transfer' | 'Cash' | 'Card';

export interface OrderPayment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  recordedBy: string;
  bankTransactionId?: string;
}

export interface CustomOrder {
  id: string;
  orderCode: string;
  clientName: string;
  clientPhone: string;
  category: OrderCategory;
  garmentType: string;
  fabricNotes: string;
  measurements: string;
  stage: OrderStage;
  orderDate: string;
  deliveryDate: string;
  totalAmount: number;
  paidAmount: number;
  assignedArtisan: string;
  payments: OrderPayment[];
}

export type FinancialGroup = 'cogs' | 'opex';

export interface BudgetComment {
  id: string;
  author: string;
  role: string;
  text: string;
  createdAt: string;
}

export interface BudgetCategory {
  id: string;
  name: string;
  group: FinancialGroup;
  allocated: number;
  directSpent: number;
  owner: string;
  description: string;
  comments: BudgetComment[];
}

export type BankDirection = 'credit' | 'debit';
export type BankMatchStatus = 'unmatched' | 'matched' | 'excluded';
export type BankMatchTargetType = 'order' | 'budget' | 'account';

export interface BankTransaction {
  id: string;
  date: string;
  accountName: string;
  reference: string;
  narration: string;
  direction: BankDirection;
  amount: number;
  status: BankMatchStatus;
  matchedTargetType?: BankMatchTargetType;
  matchedTargetId?: string;
  matchedLabel?: string;
  reconciledBy?: string;
  reconciledAt?: string;
}

export type AccountSection = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface OpeningAccount {
  id: string;
  code: string;
  name: string;
  section: AccountSection;
  openingBalance: number;
  editable: boolean;
}

export interface JournalEntry {
  id: string;
  date: string;
  memo: string;
  debitAccountId: string;
  creditAccountId: string;
  amount: number;
  createdBy: string;
}

export interface StudioMember {
  id: string;
  name: string;
  role: string;
}

export interface ProfitAndLossLine {
  id: string;
  label: string;
  amount: number;
}

export interface ProfitAndLossReport {
  period: string;
  revenueLines: ProfitAndLossLine[];
  totalRevenue: number;
  cogsLines: ProfitAndLossLine[];
  totalCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  opexLines: ProfitAndLossLine[];
  totalOpex: number;
  netProfit: number;
  netMarginPct: number;
}

export interface BalanceSheetLine {
  id: string;
  code: string;
  label: string;
  amount: number;
  editable?: boolean;
}

export interface BalanceSheetReport {
  asOfDate: string;
  assets: BalanceSheetLine[];
  totalAssets: number;
  liabilities: BalanceSheetLine[];
  totalLiabilities: number;
  equity: BalanceSheetLine[];
  totalEquity: number;
  isBalanced: boolean;
}

export interface StudioDatabase {
  studioName: string;
  location: string;
  period: string;
  members: StudioMember[];
  orders: CustomOrder[];
  budgets: BudgetCategory[];
  bankFeed: BankTransaction[];
  openingAccounts: OpeningAccount[];
  journalEntries: JournalEntry[];
}

export interface StudioStateResponse extends StudioDatabase {
  budgetsWithActuals: Array<
    BudgetCategory & {
      bankReconciledSpent: number;
      totalSpent: number;
      remaining: number;
      utilizationPct: number;
    }
  >;
  pnl: ProfitAndLossReport;
  balanceSheet: BalanceSheetReport;
}

export interface ActiveCollaborator {
  sessionId: string;
  memberId: string;
  memberName: string;
  memberRole: string;
  activeTab: string;
  connectedAt: string;
}

