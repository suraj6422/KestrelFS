import React, { useState } from 'react';
import { VaultFile } from '../types/kestrel';

interface DeleteConfirmModalProps {
  file: VaultFile | null;
  onCancel: () => void;
  onMoveToTrash: (file: VaultFile) => Promise<void>;
  onPermanentDelete: (file: VaultFile) => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  file,
  onCancel,
  onMoveToTrash,
  onPermanentDelete,
}) => {
  const [mode, setMode] = useState<'trash' | 'permanent'>('trash');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!file) return null;

  const isCriticalCategory =
    file.category === 'Code & Keys' || file.category === 'Legal & Contracts';

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'trash') {
        await onMoveToTrash(file);
      } else {
        await onPermanentDelete(file);
      }
      setConfirmChecked(false);
      setMode('trash');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation denied.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-confirm-title"
    >
      <div
        aria-hidden="true"
        onClick={onCancel}
        className="fixed inset-0 bg-light-scrim/40 dark:bg-black/65 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-md rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md shadow-xl">
        <header className="flex items-start justify-between gap-gutter-md">
          <div>
            <h2
              id="delete-confirm-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              Confirm File Removal
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
              {file.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel removal"
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {isCriticalCategory && (
          <div className="rounded bg-warning-container text-on-warning-container p-gutter-sm text-body-sm flex items-start gap-gutter-xs">
            <span className="material-symbols-outlined text-body-md shrink-0" aria-hidden="true">
              warning
            </span>
            <span>
              Sensitive {file.category} asset. Verify backup snapshots before removing.
            </span>
          </div>
        )}

        <div className="flex flex-col gap-gutter-xs">
          <label className="flex items-start gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer">
            <input
              type="radio"
              name="delete-mode"
              checked={mode === 'trash'}
              onChange={() => {
                setMode('trash');
                setConfirmChecked(false);
              }}
              className="mt-1"
            />
            <div>
              <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface block">
                Move to Vault Trash (Reversible)
              </span>
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Retains encrypted snapshot and allows one-click Undo / Restore.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer">
            <input
              type="radio"
              name="delete-mode"
              checked={mode === 'permanent'}
              onChange={() => setMode('permanent')}
              className="mt-1"
            />
            <div>
              <span className="font-body text-title-md text-light-error dark:text-dark-error block">
                Permanent Deletion (Irreversible)
              </span>
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Requires Admin role. Note: SSD physical wear-leveling erasure is not guaranteed.
              </span>
            </div>
          </label>
        </div>

        {mode === 'permanent' && (
          <label className="flex items-center gap-gutter-xs text-body-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
            />
            <span>I understand permanent deletion cannot be undone.</span>
          </label>
        )}

        {error && (
          <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 p-gutter-sm rounded">
            {error}
          </p>
        )}

        <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={onCancel}
            className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-lg text-light-on-surface dark:text-dark-on-surface"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || (mode === 'permanent' && !confirmChecked)}
            onClick={handleSubmit}
            className={`px-gutter-md py-gutter-xs rounded text-label-lg disabled:opacity-50 ${
              mode === 'permanent'
                ? 'bg-light-error text-light-on-error'
                : 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
            }`}
          >
            {submitting
              ? 'Processing...'
              : mode === 'trash'
              ? 'Move to Trash'
              : 'Permanently Delete'}
          </button>
        </footer>
      </div>
    </div>
  );
};
