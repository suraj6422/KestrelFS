import React, { useEffect, useState } from 'react';
import { VaultFile } from '../types/kestrel';

interface FileActionModalProps {
  mode: 'move' | 'copy' | null;
  file: VaultFile | null;
  folders: string[];
  onClose: () => void;
  onConfirmMove: (file: VaultFile, newFileName: string, targetFolder: string) => Promise<void>;
  onConfirmCopy: (file: VaultFile, copyName: string, targetFolder: string) => Promise<void>;
}

export const FileActionModal: React.FC<FileActionModalProps> = ({
  mode,
  file,
  folders,
  onClose,
  onConfirmMove,
  onConfirmCopy,
}) => {
  const [targetName, setTargetName] = useState('');
  const [targetFolder, setTargetFolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (file && mode) {
      setError(null);
      setTargetFolder(file.folder || '');
      if (mode === 'copy') {
        const dotIdx = file.name.lastIndexOf('.');
        const suggested =
          dotIdx > 0
            ? `${file.name.slice(0, dotIdx)}_copy${file.name.slice(dotIdx)}`
            : `${file.name}_copy`;
        setTargetName(suggested);
      } else {
        setTargetName(file.name);
      }
    }
  }, [file, mode]);

  if (!mode || !file) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'move') {
        await onConfirmMove(file, targetName.trim(), targetFolder.trim());
      } else {
        await onConfirmCopy(file, targetName.trim(), targetFolder.trim());
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Filesystem operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-action-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-light-scrim/40 dark:bg-black/65 backdrop-blur-[1px]"
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md shadow-xl"
      >
        <header className="flex items-start justify-between gap-gutter-sm">
          <div>
            <h2
              id="file-action-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              {mode === 'move' ? 'Move / Rename File' : 'Duplicate File Copy'}
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Confined atomic operation inside vault_storage/
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded hover:bg-light-surface-container text-light-on-surface-variant"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <label className="flex flex-col gap-1">
          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {mode === 'move' ? 'New Filename' : 'Copy Filename'}
          </span>
          <input
            type="text"
            value={targetName}
            onChange={(e) => setTargetName(e.target.value)}
            required
            className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Destination Folder (empty = Vault Root)
          </span>
          <input
            type="text"
            list="vault-folder-options"
            value={targetFolder}
            onChange={(e) => setTargetFolder(e.target.value)}
            placeholder="e.g. Legal/Q4"
            className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary"
          />
          <datalist id="vault-folder-options">
            {folders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </label>

        {error && (
          <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 p-gutter-sm rounded">
            {error}
          </p>
        )}

        <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-lg text-light-on-surface dark:text-dark-on-surface"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg disabled:opacity-50"
          >
            {submitting ? 'Applying...' : mode === 'move' ? 'Move / Rename' : 'Create Copy'}
          </button>
        </footer>
      </form>
    </div>
  );
};
