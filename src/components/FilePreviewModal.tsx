import React from 'react';
import { SandboxedPreviewDto } from '../services/vaultApi';

interface FilePreviewModalProps {
  open: boolean;
  fileName: string;
  preview: SandboxedPreviewDto | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  open,
  fileName,
  preview,
  loading,
  error,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sandbox-preview-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-light-scrim/40 dark:bg-black/65 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md shadow-xl max-h-[88vh]">
        <header className="flex items-start justify-between gap-gutter-md pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="min-w-0">
            <h2
              id="sandbox-preview-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate"
            >
              Sandboxed Preview · {fileName}
            </h2>
            <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Isolated plain-text/metadata parser · Scripts, macros &amp; auto-execution disabled
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sandboxed preview"
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {loading && (
          <div className="py-gutter-xl text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Decrypting &amp; inspecting file inside isolated preview sandbox...
          </div>
        )}

        {error && !loading && (
          <div className="rounded bg-light-error-container/60 dark:bg-dark-error-container/30 p-gutter-md text-body-sm text-light-error dark:text-dark-error">
            {error}
          </div>
        )}

        {preview && !loading && (
          <div className="flex flex-col gap-gutter-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs text-label-sm">
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Mode: {preview.safeMode} · Kind: {preview.detectedKind} · {preview.byteLength} bytes
              </span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container">
                Sandbox Enforced
              </span>
            </div>

            {preview.warnings.length > 0 && (
              <div className="rounded bg-warning-container text-on-warning-container p-gutter-sm text-body-sm flex flex-col gap-1">
                {preview.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-gutter-xs">
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      warning
                    </span>
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <pre className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface overflow-auto max-h-80 whitespace-pre-wrap break-words">
              {preview.contentPreview}
            </pre>

            {preview.truncated && (
              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Preview truncated by sandbox memory/character cap for DoS protection.
              </p>
            )}
          </div>
        )}

        <footer className="flex justify-end pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg"
          >
            Close preview
          </button>
        </footer>
      </div>
    </div>
  );
};
