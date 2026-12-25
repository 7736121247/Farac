import { Plus } from 'lucide-react';
import { daysUntil, formatDateShort, formatINR } from '../lib/format';
import type { OrderStage, StudioStateResponse } from '../types/studio';
import { OrdersCalendar } from './OrdersCalendar';

interface OverviewViewProps {
  studio: StudioStateResponse;
  onOpenOrder: (orderId: string) => void;
  onNewOrder: () => void;
  onUpdateOrderStage: (orderId: string, stage: OrderStage) => Promise<void>;
}

export function OverviewView({
  studio,
  onOpenOrder,
  onNewOrder,
  onUpdateOrderStage,
}: OverviewViewProps) {
  const { orders, bankFeed, budgets, balanceSheet } = studio;

  // 1. Overdue Orders & New Orders
  const overdueOrders = orders
    .filter((o) => o.stage !== 'Delivered' && daysUntil(o.deliveryDate) < 0)
    .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
  const overdueBalance = overdueOrders.reduce(
    (sum, o) => sum + Math.max(0, o.totalAmount - o.paidAmount),
    0
  );

  // New Orders: Measurement stage or ordered within the last 15 days
  const newOrders = orders
    .filter((o) => o.stage === 'Measurement' || daysUntil(o.orderDate) >= -15)
    .sort((a, b) => b.orderDate.localeCompare(a.orderDate));
  const newOrdersValue = newOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  // 2. Total Receipts & Total Payments (Bank + Studio Till Cash without double counting)
  const bankCredits = bankFeed
    .filter((t) => t.status !== 'excluded' && t.direction === 'credit')
    .reduce((sum, t) => sum + t.amount, 0);
  const tillCashReceipts = orders
    .flatMap((o) => o.payments)
    .filter((p) => !p.bankTransactionId)
    .reduce((sum, p) => sum + p.amount, 0);
  const totalReceipts = bankCredits + tillCashReceipts;

  const bankDebits = bankFeed
    .filter((t) => t.status !== 'excluded' && t.direction === 'debit')
    .reduce((sum, t) => sum + t.amount, 0);
  const tillCashPayments = budgets.reduce((sum, b) => sum + b.directSpent, 0);
  const totalPayments = bankDebits + tillCashPayments;

  // 3. Total Receivable & Total Payable
  const deliveredReceivable =
    balanceSheet.assets.find((a) => a.id === 'ar-orders')?.amount ?? 0;
  const activeOrderReceivable = orders
    .filter((o) => o.stage !== 'Delivered')
    .reduce((sum, o) => sum + Math.max(0, o.totalAmount - o.paidAmount), 0);
  const totalReceivable = deliveredReceivable + activeOrderReceivable;

  const vendorPayables =
    balanceSheet.liabilities.find((l) => l.id === 'acc-payables')?.amount ?? 0;
  const gstPayable =
    balanceSheet.liabilities.find((l) => l.id === 'acc-gst')?.amount ?? 0;
  const totalPayable = vendorPayables + gstPayable;

  const sideOrderLists = (
    <>
      {/* Overdue Orders */}
      <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-3.5">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
          <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            Overdue Orders
          </h3>
          <span
            className={`text-[11px] font-mono tabular-nums font-medium ${
              overdueOrders.length > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {overdueOrders.length} overdue
          </span>
        </div>

        {overdueOrders.length === 0 ? (
          <p className="py-3 text-xs text-stone-500 dark:text-stone-400">
            No overdue orders.
          </p>
        ) : (
          <div className="mt-1 divide-y divide-stone-100 dark:divide-stone-800/80 max-h-[125px] overflow-y-auto">
            {overdueOrders.map((order) => {
              const daysLate = Math.abs(daysUntil(order.deliveryDate));
              const balance = Math.max(0, order.totalAmount - order.paidAmount);
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => onOpenOrder(order.id)}
                  className="w-full py-1.5 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                      {order.clientName}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {order.category} · {order.stage}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] font-mono tabular-nums font-medium text-red-600 dark:text-red-400">
                      {daysLate}d late
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      Due {formatINR(balance)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* New Orders */}
      <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-3.5">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
          <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
            New Orders ({newOrders.length})
          </h3>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Order
          </button>
        </div>

        {newOrders.length === 0 ? (
          <p className="py-3 text-xs text-stone-500 dark:text-stone-400">
            No recent orders yet.
          </p>
        ) : (
          <div className="mt-1 divide-y divide-stone-100 dark:divide-stone-800/80 max-h-[125px] overflow-y-auto">
            {newOrders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => onOpenOrder(order.id)}
                className="w-full py-1.5 px-1.5 -mx-1.5 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                    {order.clientName}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                    {order.category} · {order.stage}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] font-mono tabular-nums font-medium text-stone-900 dark:text-stone-100">
                    {formatINR(order.totalAmount)}
                  </p>
                  <p className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                    {formatDateShort(order.orderDate)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      {/* Compact Two-Row Summary Grid (3 columns x 2 rows) */}
      <section aria-label="Studio Summary Metrics">
        <div className="grid grid-cols-3 gap-px bg-stone-200 dark:bg-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
          {/* Row 1: New Orders, Total Receipts, Total Receivable */}
          <div className="bg-sky-50/80 dark:bg-sky-950/25 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-sky-900/75 dark:text-sky-200/80 truncate">
              New Orders
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight text-sky-950 dark:text-sky-100">
              {newOrders.length}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-sky-900/65 dark:text-sky-300/70 truncate">
              Value {formatINR(newOrdersValue)}
            </p>
          </div>

          <div className="bg-emerald-50/80 dark:bg-emerald-950/25 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-emerald-900/75 dark:text-emerald-200/80 truncate">
              Total Receipts
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight text-emerald-800 dark:text-emerald-300 truncate">
              {formatINR(totalReceipts)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-emerald-900/65 dark:text-emerald-300/70 truncate">
              Bank {formatINR(bankCredits)} · Cash {formatINR(tillCashReceipts)}
            </p>
          </div>

          <div className="bg-amber-50/80 dark:bg-amber-950/25 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-amber-900/75 dark:text-amber-200/80 truncate">
              Total Receivable
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight text-amber-800 dark:text-amber-300 truncate">
              {formatINR(totalReceivable)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-amber-900/65 dark:text-amber-300/70 truncate">
              AR {formatINR(deliveredReceivable)} · Active {formatINR(activeOrderReceivable)}
            </p>
          </div>

          {/* Row 2: Overdue Orders, Total Payments, Total Payable */}
          <div className="bg-rose-50/80 dark:bg-rose-950/25 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-rose-900/75 dark:text-rose-200/80 truncate">
              Overdue Orders
            </p>
            <p
              className={`mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight ${
                overdueOrders.length > 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {overdueOrders.length}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-rose-900/65 dark:text-rose-300/70 truncate">
              Due {formatINR(overdueBalance)}
            </p>
          </div>

          <div className="bg-slate-50/90 dark:bg-slate-900/60 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
              Total Payments
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight text-slate-900 dark:text-slate-100 truncate">
              {formatINR(totalPayments)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
              Bank {formatINR(bankDebits)} · Cash {formatINR(tillCashPayments)}
            </p>
          </div>

          <div className="bg-orange-50/80 dark:bg-orange-950/25 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-orange-900/75 dark:text-orange-200/80 truncate">
              Total Payable
            </p>
            <p className="mt-0.5 text-lg sm:text-xl font-semibold font-mono tabular-nums leading-tight text-orange-900 dark:text-orange-300 truncate">
              {formatINR(totalPayable)}
            </p>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-orange-900/65 dark:text-orange-300/70 truncate">
              Vendor {formatINR(vendorPayables)} · GST {formatINR(gstPayable)}
            </p>
          </div>
        </div>
      </section>

      {/* Single-Window Monthly Calendar + Right-Side Day, Overdue & New Order Panels */}
      <section aria-label="Monthly Order Calendar">
        <OrdersCalendar
          orders={orders}
          defaultStatusFilter="all"
          onSelectOrder={onOpenOrder}
          onUpdateStage={onUpdateOrderStage}
          sideExtraPanels={sideOrderLists}
        />
      </section>
    </div>
  );
}
