import { Check, Lock, LockOpen, X } from 'lucide-react';
import { useState } from 'react';

interface PinPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  onVerify: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}

export function PinPromptModal({
  isOpen,
  onClose,
  title = 'Enter Edit PIN',
  description = 'This device is in read-only mode. Enter the studio edit PIN to create or update records.',
  onVerify,
}: PinPromptModalProps) {
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!trimmed) {
      setError('Please enter your PIN.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await onVerify(trimmed);
      if (!result.ok) {
        setError(result.error || 'Incorrect PIN. Please try again.');
        return;
      }
      setPin('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-prompt-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <h2
              id="pin-prompt-title"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin('');
              setError(null);
              onClose();
            }}
            aria-label="Close PIN dialog"
            className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
          {description}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="studio-edit-pin-input" className="sr-only">
              Studio Edit PIN
            </label>
            <input
              id="studio-edit-pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              autoComplete="one-time-code"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter PIN"
              className="w-full px-3 py-2 text-sm font-mono tracking-widest text-center bg-stone-50 dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
                onClose();
              }}
              className="px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Check className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <LockOpen className="w-3.5 h-3.5" />
              )}
              {submitting ? 'Verifying...' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
