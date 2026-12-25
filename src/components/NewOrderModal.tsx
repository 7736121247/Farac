import { X } from 'lucide-react';
import { useState } from 'react';
import type { OrderCategory, PaymentMethod, StudioMember } from '../types/studio';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeMember: StudioMember;
  onSubmit: (payload: {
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
  }) => Promise<void>;
}

export function NewOrderModal({ isOpen, onClose, activeMember, onSubmit }: NewOrderModalProps) {
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [category, setCategory] = useState<OrderCategory>('Women');
  const [garmentType, setGarmentType] = useState('');
  const [fabricNotes, setFabricNotes] = useState('');
  const [measurements, setMeasurements] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('2026-12-10');
  const [totalAmount, setTotalAmount] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceMethod, setAdvanceMethod] = useState<PaymentMethod>('UPI');
  const [assignedArtisan, setAssignedArtisan] = useState(activeMember.name || 'Aysha Fareedha');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const total = Number(totalAmount);
    const advance = Number(advanceAmount || 0);
    if (!clientName.trim() || !garmentType.trim() || !Number.isFinite(total) || total <= 0) {
      setError('Please enter client name, garment description, and a valid total price.');
      return;
    }
    if (advance < 0 || advance > total) {
      setError('Advance payment must be between 0 and total order price.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        category,
        garmentType: garmentType.trim(),
        fabricNotes: fabricNotes.trim(),
        measurements: measurements.trim(),
        deliveryDate,
        totalAmount: total,
        advanceAmount: advance,
        advanceMethod,
        assignedArtisan: assignedArtisan.trim(),
        recordedBy: activeMember.name,
      });
      setClientName('');
      setClientPhone('');
      setGarmentType('');
      setFabricNotes('');
      setMeasurements('');
      setTotalAmount('');
      setAdvanceAmount('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-order-title"
        className="w-full max-w-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <div>
            <h2 id="new-order-title" className="text-base font-semibold text-stone-900 dark:text-stone-100">
              New Custom Garment Order
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Logged by {activeMember.name} · Kozhikode Studio
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Client Name
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Aiswarya Menon"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="+91 98470 00000"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Client Line
              </label>
              <div className="flex p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
                {(['Women', 'Kids'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      category === cat
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Garment Style & Specification
              </label>
              <input
                type="text"
                required
                value={garmentType}
                onChange={(e) => setGarmentType(e.target.value)}
                placeholder={
                  category === 'Kids'
                    ? 'e.g., Kids Silk Pattu Pavadai (Age 5)'
                    : 'e.g., Custom Tissue Kasavu Bridal Saree & Blouse'
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Measurements & Fit Notes
            </label>
            <input
              type="text"
              value={measurements}
              onChange={(e) => setMeasurements(e.target.value)}
              placeholder='e.g., Bust 35" · Waist 28" · Length 41" · Puff sleeve'
              className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Fabric & Embroidery Notes
              </label>
              <input
                type="text"
                value={fabricNotes}
                onChange={(e) => setFabricNotes(e.target.value)}
                placeholder="e.g., Mulberry silk with pearl neckline"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Target Delivery Date
              </label>
              <input
                type="date"
                required
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-stone-200 dark:border-stone-800">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Total Order Price (₹)
              </label>
              <input
                type="number"
                min="1"
                required
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                placeholder="25000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Advance Paid (₹)
              </label>
              <input
                type="number"
                min="0"
                value={advanceAmount}
                onChange={(e) => setAdvanceAmount(e.target.value)}
                placeholder="10000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Payment Mode
              </label>
              <select
                value={advanceMethod}
                onChange={(e) => setAdvanceMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 cursor-pointer"
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash (Studio Till)</option>
                <option value="Card">Card</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Assigned Master / Artisan
            </label>
            <input
              type="text"
              value={assignedArtisan}
              onChange={(e) => setAssignedArtisan(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-stone-200 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saving Order...' : 'Create Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
