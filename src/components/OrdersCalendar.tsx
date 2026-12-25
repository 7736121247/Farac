import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  daysUntil,
  formatDateShort,
  formatHijriCellArabic,
  formatHijriFullArabic,
  formatHijriMonthSpanArabic,
  formatINR,
  getTodayIso,
} from '../lib/format';
import type { CustomOrder, OrderStage } from '../types/studio';

export type CalendarStatusFilter = 'all' | 'pending' | 'completed';

interface OrdersCalendarProps {
  orders: CustomOrder[];
  defaultStatusFilter?: CalendarStatusFilter;
  onSelectOrder: (orderId: string) => void;
  onUpdateStage: (orderId: string, stage: OrderStage) => Promise<void>;
  sideExtraPanels?: ReactNode;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STAGES: OrderStage[] = [
  'Measurement',
  'Cutting',
  'Embroidery',
  'Stitching',
  'Trial Ready',
  'Delivered',
];

function formatMonthLabel(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function statusMeta(order: CustomOrder): { text: string; className: string } {
  if (order.stage === 'Delivered') {
    return { text: 'Completed', className: 'text-emerald-700 dark:text-emerald-400' };
  }
  const diff = daysUntil(order.deliveryDate);
  if (diff < 0) {
    return {
      text: `Overdue ${Math.abs(diff)}d`,
      className: 'text-red-600 dark:text-red-400',
    };
  }
  if (diff === 0) {
    return { text: 'Due Today', className: 'text-amber-700 dark:text-amber-400' };
  }
  if (diff <= 3) {
    return { text: `Due in ${diff}d`, className: 'text-amber-700 dark:text-amber-400' };
  }
  return { text: `Pending · ${diff}d`, className: 'text-stone-500 dark:text-stone-400' };
}

export function OrdersCalendar({
  orders,
  defaultStatusFilter = 'all',
  onSelectOrder,
  onUpdateStage,
  sideExtraPanels,
}: OrdersCalendarProps) {
  const todayIso = getTodayIso();
  const [statusFilter, setStatusFilter] = useState<CalendarStatusFilter>(defaultStatusFilter);

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'pending') {
      return orders.filter((o) => o.stage !== 'Delivered');
    }
    if (statusFilter === 'completed') {
      return orders.filter((o) => o.stage === 'Delivered');
    }
    return orders;
  }, [orders, statusFilter]);

  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const ordersByDate = useMemo(() => {
    const map = new Map<string, CustomOrder[]>();
    for (const order of visibleOrders) {
      const list = map.get(order.deliveryDate) ?? [];
      list.push(order);
      map.set(order.deliveryDate, list);
    }
    return map;
  }, [visibleOrders]);

  useEffect(() => {
    if (!selectedDate.startsWith(monthKey)) {
      const datesInMonth = Array.from(ordersByDate.keys())
        .filter((d) => d.startsWith(monthKey))
        .sort();
      if (datesInMonth.length > 0) {
        setSelectedDate(datesInMonth[0]);
      } else if (todayIso.startsWith(monthKey)) {
        setSelectedDate(todayIso);
      } else {
        setSelectedDate(`${monthKey}-01`);
      }
    }
  }, [monthKey, ordersByDate, selectedDate, todayIso]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const prevDate = new Date(viewYear, viewMonth - 1, d);
      cells.push({
        iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        day: d,
        inCurrentMonth: true,
      });
    }

    const remaining = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const nextDate = new Date(viewYear, viewMonth + 1, d);
      cells.push({
        iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToDate = (isoDate: string) => {
    const [y, m] = isoDate.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
      setSelectedDate(isoDate);
    }
  };

  const selectedDayOrders = ordersByDate.get(selectedDate) ?? [];

  const filteredQueue = useMemo(() => {
    return [...visibleOrders].sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
  }, [visibleOrders]);

  const monthPendingCount = useMemo(() => {
    return orders.filter((o) => o.deliveryDate.startsWith(monthKey) && o.stage !== 'Delivered').length;
  }, [orders, monthKey]);

  const monthCompletedCount = useMemo(() => {
    return orders.filter((o) => o.deliveryDate.startsWith(monthKey) && o.stage === 'Delivered').length;
  }, [orders, monthKey]);

  return (
    <div className="space-y-3">
      {/* Compact Calendar Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="p-1 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="p-1 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              {formatMonthLabel(viewYear, viewMonth)}
            </h2>
            <span
              dir="rtl"
              lang="ar"
              className="font-arabic text-sm font-semibold text-amber-800 dark:text-amber-300 leading-none"
            >
              {formatHijriMonthSpanArabic(viewYear, viewMonth)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => jumpToDate(todayIso)}
            className="px-2 py-1 text-xs font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
            <span className="text-amber-700 dark:text-amber-400 font-medium">
              {monthPendingCount} pending
            </span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              {monthCompletedCount} completed
            </span>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-stone-100 dark:bg-stone-800 rounded-lg">
            {([
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'completed', label: 'Completed' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-stone-900 text-stone-950 dark:text-stone-50 shadow-sm'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Calendar + Compact Side Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 8 cols: Compact Monthly Grid */}
        <div className="lg:col-span-8 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-1.5 px-2 text-center text-[11px] font-medium text-stone-500 dark:text-stone-400"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-stone-200 dark:divide-stone-800">
            {calendarCells.map((cell) => {
              const dayOrders = ordersByDate.get(cell.iso) ?? [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              const visibleItems = dayOrders.slice(0, 2);
              const extraCount = dayOrders.length - visibleItems.length;
              const hijriDay = formatHijriCellArabic(cell.iso);

              return (
                <div
                  key={cell.iso}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDate(cell.iso)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDate(cell.iso);
                    }
                  }}
                  className={`min-h-[76px] xl:min-h-[82px] p-1.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${
                    isSelected
                      ? 'bg-amber-50/60 dark:bg-amber-950/25'
                      : cell.inCurrentMonth
                        ? 'bg-white dark:bg-stone-900 hover:bg-stone-50/80 dark:hover:bg-stone-800/30'
                        : 'bg-stone-50/60 dark:bg-stone-950/40 text-stone-400 dark:text-stone-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="flex items-center gap-1">
                      <span
                        className={`text-[11px] font-mono tabular-nums font-medium px-1 py-0.5 rounded leading-none ${
                          isToday
                            ? 'bg-stone-900 dark:bg-amber-600 text-white'
                            : isSelected
                              ? 'text-amber-800 dark:text-amber-300 font-semibold'
                              : cell.inCurrentMonth
                                ? 'text-stone-700 dark:text-stone-300'
                                : 'text-stone-400 dark:text-stone-600'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayOrders.length > 0 && (
                        <span className="text-[10px] font-mono tabular-nums text-stone-400 dark:text-stone-500">
                          {dayOrders.length}
                        </span>
                      )}
                    </div>
                    {hijriDay.label && (
                      <span
                        dir="rtl"
                        lang="ar"
                        className={`font-arabic text-[11px] leading-none truncate ${
                          hijriDay.isMonthStart
                            ? 'text-amber-800 dark:text-amber-300 font-bold'
                            : cell.inCurrentMonth
                              ? 'text-stone-500 dark:text-stone-400'
                              : 'text-stone-400/70 dark:text-stone-600'
                        }`}
                      >
                        {hijriDay.label}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {visibleItems.map((order) => {
                      const isDelivered = order.stage === 'Delivered';
                      const isOverdue = !isDelivered && daysUntil(order.deliveryDate) < 0;
                      return (
                        <button
                          key={order.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(cell.iso);
                            onSelectOrder(order.id);
                          }}
                          className={`w-full text-left px-1.5 py-0.5 rounded border text-[10px] leading-tight transition-colors cursor-pointer ${
                            isOverdue
                              ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/70 text-red-900 dark:text-red-200 hover:bg-red-100/70 dark:hover:bg-red-950/60'
                              : isDelivered
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/60'
                                : 'bg-stone-50 dark:bg-stone-800/80 border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800'
                          }`}
                        >
                          <div className="font-medium truncate">{order.clientName}</div>
                          <div className="text-[9px] text-stone-500 dark:text-stone-400 truncate">
                            {isDelivered ? 'Completed' : order.stage} · {order.category}
                          </div>
                        </button>
                      );
                    })}

                    {extraCount > 0 && (
                      <div className="text-[10px] font-medium text-amber-700 dark:text-amber-400 px-1">
                        +{extraCount} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 4 cols: Selected Day & Extra Panels */}
        <div className="lg:col-span-4 space-y-3">
          {/* Selected Day Schedule */}
          <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-3.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200 dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <CalendarIcon className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                  {formatDateShort(selectedDate)}
                </h3>
                <span
                  dir="rtl"
                  lang="ar"
                  className="font-arabic text-xs font-semibold text-amber-800 dark:text-amber-300 leading-none"
                >
                  {formatHijriFullArabic(selectedDate)}
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                {selectedDayOrders.length} {selectedDayOrders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>

            {selectedDayOrders.length === 0 ? (
              <p className="py-3 text-xs text-stone-500 dark:text-stone-400">
                No {statusFilter === 'all' ? '' : statusFilter} orders due on{' '}
                {formatDateShort(selectedDate)}.
              </p>
            ) : (
              <div className="mt-1.5 divide-y divide-stone-100 dark:divide-stone-800/80 max-h-[170px] overflow-y-auto">
                {selectedDayOrders.map((order) => {
                  const balance = Math.max(0, order.totalAmount - order.paidAmount);
                  const status = statusMeta(order);
                  return (
                    <div key={order.id} className="py-2 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="text-xs font-semibold text-stone-900 dark:text-stone-100 hover:text-amber-700 dark:hover:text-amber-400 text-left truncate block cursor-pointer"
                          >
                            {order.clientName}
                          </button>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                            {order.orderCode} · {order.category} · {order.garmentType}
                          </p>
                        </div>
                        <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${status.className}`}>
                          {status.text}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <select
                          value={order.stage}
                          aria-label={`Update stage for ${order.orderCode}`}
                          onChange={(e) => onUpdateStage(order.id, e.target.value as OrderStage)}
                          className="bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded px-1.5 py-0.5 text-[11px] text-stone-700 dark:text-stone-200 cursor-pointer"
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-2.5">
                          <span className="font-mono tabular-nums text-stone-600 dark:text-stone-300">
                            {balance > 0 ? `Due ${formatINR(balance)}` : 'Paid'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {sideExtraPanels ? (
            sideExtraPanels
          ) : (
            /* Default Scheduled Orders List when used standalone inside OrdersView */
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 p-3.5">
              <div className="pb-2 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  {statusFilter === 'pending'
                    ? 'Pending Orders Schedule'
                    : statusFilter === 'completed'
                      ? 'Completed Orders Schedule'
                      : 'Pending & Completed Schedule'}
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                  {filteredQueue.length}
                </span>
              </div>

              {filteredQueue.length === 0 ? (
                <p className="py-4 text-xs text-stone-500 dark:text-stone-400">
                  No matching orders in schedule.
                </p>
              ) : (
                <div className="mt-1 divide-y divide-stone-100 dark:divide-stone-800/80 max-h-[260px] overflow-y-auto">
                  {filteredQueue.map((order) => {
                    const status = statusMeta(order);
                    const isCurrentSelected = order.deliveryDate === selectedDate;
                    return (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => jumpToDate(order.deliveryDate)}
                        className={`w-full py-2 px-1.5 -mx-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isCurrentSelected
                            ? 'bg-amber-50/70 dark:bg-amber-950/30'
                            : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                        }`}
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
                          <p className="text-[11px] font-mono tabular-nums text-stone-800 dark:text-stone-200">
                            {formatDateShort(order.deliveryDate)}
                          </p>
                          <p className={`text-[10px] font-medium ${status.className}`}>{status.text}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
