import { Calendar, List, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateShort, formatINR } from '../lib/format';
import type {
  CustomOrder,
  OrderCategory,
  OrderStage,
  PaymentMethod,
  StudioMember,
} from '../types/studio';
import { OrdersCalendar } from './OrdersCalendar';

interface OrdersViewProps {
  orders: CustomOrder[];
  activeMember: StudioMember;
  selectedOrderId: string | null;
  viewMode: 'table' | 'calendar';
  onChangeViewMode: (mode: 'table' | 'calendar') => void;
  onSelectOrder: (orderId: string | null) => void;
  onOpenNewOrder: () => void;
  onUpdateOrder: (
    orderId: string,
    payload: {
      stage?: OrderStage;
      measurements?: string;
      fabricNotes?: string;
      deliveryDate?: string;
      assignedArtisan?: string;
      payment?: {
        amount: number;
        method: PaymentMethod;
        reference?: string;
        recordedBy?: string;
      };
    }
  ) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
}

const STAGES: OrderStage[] = [
  'Measurement',
  'Cutting',
  'Embroidery',
  'Stitching',
  'Trial Ready',
  'Delivered',
];

function stageTextClass(stage: OrderStage): string {
  switch (stage) {
    case 'Delivered':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Trial Ready':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-stone-700 dark:text-stone-300';
  }
}

export function OrdersView({
  orders,
  activeMember,
  selectedOrderId,
  viewMode,
  onChangeViewMode,
  onSelectOrder,
  onOpenNewOrder,
  onUpdateOrder,
  onDeleteOrder,
}: OrdersViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | OrderCategory>('All');
  const [stageFilter, setStageFilter] = useState<'All' | OrderStage>('All');
  const [search, setSearch] = useState('');

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? null;

  // Drawer local state
  const [editMeasurements, setEditMeasurements] = useState('');
  const [editFabricNotes, setEditFabricNotes] = useState('');
  const [editDeliveryDate, setEditDeliveryDate] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (selectedOrder) {
      setEditMeasurements(selectedOrder.measurements);
      setEditFabricNotes(selectedOrder.fabricNotes);
      setEditDeliveryDate(selectedOrder.deliveryDate);
      setPayAmount('');
      setPayRef('');
      setConfirmDelete(false);
    }
  }, [selectedOrder?.id, selectedOrder?.measurements, selectedOrder?.fabricNotes, selectedOrder?.deliveryDate]);

  const filtered = orders.filter((order) => {
    if (categoryFilter !== 'All' && order.category !== categoryFilter) return false;
    if (stageFilter !== 'All' && order.stage !== stageFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        order.orderCode.toLowerCase().includes(q) ||
        order.clientName.toLowerCase().includes(q) ||
        order.garmentType.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalOrderValue = filtered.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalBalanceDue = filtered.reduce((sum, o) => sum + Math.max(0, o.totalAmount - o.paidAmount), 0);

  const handleSaveDetails = async () => {
    if (!selectedOrder) return;
    setSaving(true);
    try {
      await onUpdateOrder(selectedOrder.id, {
        measurements: editMeasurements,
        fabricNotes: editFabricNotes,
        deliveryDate: editDeliveryDate,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      await onUpdateOrder(selectedOrder.id, {
        payment: {
          amount: amt,
          method: payMethod,
          reference: payRef.trim(),
          recordedBy: activeMember.name,
        },
      });
      setPayAmount('');
      setPayRef('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
            Custom Garment Orders
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 font-mono tabular-nums">
            {filtered.length} orders · Total {formatINR(totalOrderValue)} · Balance Due {formatINR(totalBalanceDue)}
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg">
            <button
              type="button"
              onClick={() => onChangeViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Pending Calendar
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Custom Order
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg">
            {(['All', 'Women', 'Kids'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-stone-800 text-stone-950 dark:text-stone-50 shadow-sm'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'All' | OrderStage)}
            aria-label="Filter by tailoring stage"
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg text-stone-700 dark:text-stone-300 focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer"
          >
            <option value="All">All Stages</option>
            {STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, code, or garment..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
          />
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <OrdersCalendar
          orders={filtered}
          defaultStatusFilter="pending"
          onSelectOrder={(orderId) => onSelectOrder(orderId)}
          onUpdateStage={async (orderId, stage) => {
            await onUpdateOrder(orderId, { stage });
          }}
        />
      ) : (
        /* Orders Table */
        <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 text-xs font-medium text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-stone-950/50">
                <th className="py-3 px-4 whitespace-nowrap">Order</th>
                <th className="py-3 px-4 whitespace-nowrap">Client & Line</th>
                <th className="py-3 px-4">Garment Specification</th>
                <th className="py-3 px-4 whitespace-nowrap">Stage</th>
                <th className="py-3 px-4 whitespace-nowrap">Delivery</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Balance</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-stone-500 dark:text-stone-400">
                    No matching custom garment orders found.
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const balance = Math.max(0, order.totalAmount - order.paidAmount);
                  return (
                    <tr
                      key={order.id}
                      onClick={() => onSelectOrder(order.id)}
                      className="hover:bg-stone-50/90 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                        {order.orderCode}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-stone-900 dark:text-stone-100">
                          {order.clientName}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          {order.category} · {order.assignedArtisan}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-stone-900 dark:text-stone-100 truncate">
                          {order.garmentType}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                          {order.fabricNotes}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-xs font-medium ${stageTextClass(order.stage)}`}>
                          {order.stage}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                        {formatDateShort(order.deliveryDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-stone-900 dark:text-stone-100 whitespace-nowrap">
                        {formatINR(order.totalAmount)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-medium whitespace-nowrap ${
                          balance > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {balance > 0 ? formatINR(balance) : 'Settled'}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={order.stage}
                          aria-label={`Update stage for ${order.orderCode}`}
                          onChange={(e) =>
                            onUpdateOrder(order.id, { stage: e.target.value as OrderStage })
                          }
                          className="text-xs bg-transparent border border-stone-200 dark:border-stone-700 rounded-md px-2 py-1 text-stone-700 dark:text-stone-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-amber-600"
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st} className="bg-white dark:bg-stone-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Order Detail & Payment Slide-Over Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]">
          <div className="w-full max-w-lg bg-white dark:bg-stone-900 border-l border-stone-200 dark:border-stone-800 h-full overflow-y-auto flex flex-col">
            <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between sticky top-0 bg-white dark:bg-stone-900 z-10">
              <div>
                <p className="text-xs font-mono text-stone-500 dark:text-stone-400">
                  {selectedOrder.orderCode} · {selectedOrder.category} Custom
                </p>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  {selectedOrder.clientName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectOrder(null)}
                aria-label="Close detail drawer"
                className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400">Garment</p>
                <p className="text-sm font-medium text-stone-900 dark:text-stone-100 mt-1">
                  {selectedOrder.garmentType}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Phone: {selectedOrder.clientPhone} · Artisan: {selectedOrder.assignedArtisan}
                </p>
              </div>

              {/* Stage Stepper */}
              <div>
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-2">
                  Production Stage
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {STAGES.map((st) => {
                    const active = selectedOrder.stage === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateOrder(selectedOrder.id, { stage: st })}
                        className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-700 dark:border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable Measurements & Delivery */}
              <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Measurements & Fit Chart
                  </label>
                  <textarea
                    rows={2}
                    value={editMeasurements}
                    onChange={(e) => setEditMeasurements(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Fabric & Zari Notes
                  </label>
                  <input
                    type="text"
                    value={editFabricNotes}
                    onChange={(e) => setEditFabricNotes(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                  />
                </div>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                      Target Delivery Date
                    </label>
                    <input
                      type="date"
                      value={editDeliveryDate}
                      onChange={(e) => setEditDeliveryDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveDetails}
                    className="px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    Save Fit Notes
                  </button>
                </div>
              </div>

              {/* Payment Summary & Record Payment */}
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-4">
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-stone-500 dark:text-stone-400">Total Price</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                      {formatINR(selectedOrder.totalAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-stone-500 dark:text-stone-400">Paid</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatINR(selectedOrder.paidAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-stone-500 dark:text-stone-400">Balance Due</p>
                    <p className="font-mono tabular-nums text-sm font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                      {formatINR(Math.max(0, selectedOrder.totalAmount - selectedOrder.paidAmount))}
                    </p>
                  </div>
                </div>

                {/* Payment History */}
                <div className="divide-y divide-stone-100 dark:divide-stone-800/80 border-t border-b border-stone-100 dark:border-stone-800">
                  {selectedOrder.payments.length === 0 ? (
                    <p className="py-3 text-xs text-stone-500 dark:text-stone-400">
                      No payments recorded yet.
                    </p>
                  ) : (
                    selectedOrder.payments.map((p) => (
                      <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-medium text-stone-800 dark:text-stone-200">
                            {p.method} · {p.reference}
                          </p>
                          <p className="text-stone-500 dark:text-stone-400 font-mono">
                            {formatDateShort(p.date)} · {p.recordedBy}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                {/* Record New Payment */}
                <form onSubmit={handleRecordPayment} className="space-y-3">
                  <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Record Studio Cash / Direct Payment
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      min="1"
                      placeholder="Amount (₹)"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="px-3 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                      className="px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg cursor-pointer"
                    >
                      <option value="Cash">Cash (Studio Till)</option>
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>
                  <div className="flex gap-2.5">
                    <input
                      type="text"
                      placeholder="Receipt / UTR reference (optional)"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                    <button
                      type="submit"
                      disabled={saving || !payAmount}
                      className="px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Add Payment
                    </button>
                  </div>
                </form>
              </div>

              {/* Delete Order */}
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Order
                  </button>
                ) : (
                  <div className="flex items-center gap-3 w-full justify-between">
                    <span className="text-xs text-red-600 dark:text-red-400">
                      Confirm removing {selectedOrder.orderCode}?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 text-xs text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteOrder(selectedOrder.id);
                          onSelectOrder(null);
                        }}
                        className="px-3 py-1.5 text-xs text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
