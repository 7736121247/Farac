export function formatINR(amount: number, showDecimals = false): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(abs);
  return amount < 0 ? `-${formatted}` : formatted;
}

export function formatDateShort(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntil(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = target.getTime() - today.getTime();
  return Math.round(diff / (1000 * 60 * 60 * 24));
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escape = (cell: string | number): string => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseIsoLocal(isoDate: string): Date | null {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12, 0, 0);
}

function getHijriParts(date: Date): { day: string; month: string; year: string } {
  const locales = ['ar-SA-u-ca-islamic-umalqura', 'ar-SA-u-ca-islamic'];
  for (const loc of locales) {
    try {
      const parts = new Intl.DateTimeFormat(loc, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).formatToParts(date);
      const day = parts.find((p) => p.type === 'day')?.value ?? '';
      const month = parts.find((p) => p.type === 'month')?.value ?? '';
      const year = parts.find((p) => p.type === 'year')?.value ?? '';
      if (day && month && year) {
        return { day, month, year };
      }
    } catch {
      // Fallback to next locale
    }
  }
  return { day: '', month: '', year: '' };
}

export function formatHijriCellArabic(isoDate: string): { label: string; isMonthStart: boolean } {
  const date = parseIsoLocal(isoDate);
  if (!date) return { label: '', isMonthStart: false };
  const { day, month } = getHijriParts(date);
  if (!day) return { label: '', isMonthStart: false };
  const isMonthStart = day === '١' || day === '1';
  return {
    label: isMonthStart ? `${day} ${month}` : day,
    isMonthStart,
  };
}

export function formatHijriFullArabic(isoDate: string): string {
  const date = parseIsoLocal(isoDate);
  if (!date) return '';
  const { day, month, year } = getHijriParts(date);
  if (!day || !month || !year) return '';
  return `${day} ${month} ${year} هـ`;
}

export function formatHijriMonthSpanArabic(year: number, monthIndex: number): string {
  const first = getHijriParts(new Date(year, monthIndex, 1, 12, 0, 0));
  const last = getHijriParts(new Date(year, monthIndex + 1, 0, 12, 0, 0));
  if (!first.month || !first.year) return '';
  if (!last.month || !last.year || (first.month === last.month && first.year === last.year)) {
    return `${first.month} ${first.year} هـ`;
  }
  if (first.year === last.year) {
    return `${first.month} – ${last.month} ${first.year} هـ`;
  }
  return `${first.month} ${first.year} – ${last.month} ${last.year} هـ`;
}

