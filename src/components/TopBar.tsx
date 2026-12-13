import React, { useState } from 'react';
import { WorkspaceView } from '../types/kestrel';

interface TopBarProps {
  activeView: WorkspaceView;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onJumpToSmartSearch: (q: string) => void;
  onOpenSaveModal: () => void;
  onOpenAnalyzeModal: () => void;
  onExportAudit: () => void;
  onRunAiSort: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  searchQuery,
  onSearchChange,
  onJumpToSmartSearch,
  onOpenSaveModal,
  onOpenAnalyzeModal,
  onExportAudit,
  onRunAiSort,
}) => {
  const [localInput, setLocalInput] = useState(searchQuery);

  const placeholder =
    activeView === 'agent'
      ? 'Search ML tags, visual labels, or MIME types...'
      : activeView === 'search'
      ? 'Quick jump to file, cluster, or SHA-256...'
      : 'Search files, visual objects, or SHA-256...';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchChange(localInput);
    if (localInput.trim() && activeView !== 'search') {
      onJumpToSmartSearch(localInput);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-gutter-md">
      <form
        onSubmit={handleSubmit}
        role="search"
        className="flex items-center w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded px-gutter-md py-gutter-xs focus-within:border-light-primary dark:focus-within:border-dark-primary focus-within:ring-1 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-colors duration-state-change"
      >
        <span
          className="material-symbols-outlined text-headline-md text-light-on-surface-variant dark:text-dark-on-surface-variant mr-gutter-sm"
          aria-hidden="true"
        >
          search
        </span>
        <input
          type="search"
          value={localInput}
          onChange={(e) => {
            setLocalInput(e.target.value);
            onSearchChange(e.target.value);
          }}
          aria-label={placeholder}
          placeholder={placeholder}
          className="w-full bg-transparent border-0 p-0 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:ring-0"
        />
        <button
          type="submit"
          aria-label="Submit search"
          className="inline-flex items-center justify-center p-1 text-light-primary dark:text-dark-primary hover:opacity-80"
        >
          <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
            arrow_forward
          </span>
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
        <button
          type="button"
          onClick={onOpenSaveModal}
          className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary" aria-hidden="true">
            drive_file_move
          </span>
          <span className="font-body text-label-lg">Save file</span>
        </button>

        <button
          type="button"
          onClick={onOpenAnalyzeModal}
          className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary" aria-hidden="true">
            document_scanner
          </span>
          <span className="font-body text-label-lg">Analyze doc</span>
        </button>

        <button
          type="button"
          onClick={onExportAudit}
          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap"
        >
          <span className="font-body text-label-lg">Export audit</span>
        </button>

        <button
          type="button"
          onClick={onRunAiSort}
          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container dark:hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
            auto_awesome
          </span>
          <span className="font-body text-label-lg">Run AI sort</span>
        </button>
      </div>
    </header>
  );
};
