import React, { useState } from 'react';
import { STITCH_IMAGES } from '../data/vaultData';
import {
  ActivityLogEntry,
  MlCategory,
  TriageItem,
  VaultFile,
  WorkspacePreferences,
} from '../types/kestrel';
import { ResilientImage } from './ResilientImage';

interface SmartExplorerViewProps {
  files: VaultFile[];
  totalVaultCount: number;
  selectedCategory: MlCategory | 'all';
  onSelectCategory: (cat: MlCategory | 'all') => void;
  searchQuery: string;
  agentBadgeText: string;
  queuedCount: number;
  triageItems: TriageItem[];
  activityLogs: ActivityLogEntry[];
  preferences: WorkspacePreferences;
  onExecuteAgentCommand: (command: string) => Promise<void>;
  isAgentRunning: boolean;
  agentError: string | null;
  onResolveTriage: (id: string) => void;
  onDismissTriage: (id: string) => void;
  onRemediateFile: (fileId: string) => void;
  onBulkAction: (ids: string[], action: 'encrypt' | 'verify') => void;
  onOpenSaveModal: () => void;
  onPreviewFile: (file: VaultFile) => void;
  onRequestDelete: (file: VaultFile) => void;
  folders: string[];
  activeFolder: string;
  onSelectFolder: (folder: string) => void;
  onCreateFolder: (folderPath: string) => Promise<void>;
  onAnalyzeFile: (file: VaultFile) => void;
  onMoveRenameFile: (file: VaultFile) => void;
  onCopyFile: (file: VaultFile) => void;
  onDownloadFile: (file: VaultFile) => void;
}

export const SmartExplorerView: React.FC<SmartExplorerViewProps> = ({
  files,
  totalVaultCount,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  agentBadgeText,
  queuedCount,
  triageItems,
  activityLogs,
  preferences,
  onExecuteAgentCommand,
  isAgentRunning,
  agentError,
  onResolveTriage,
  onDismissTriage,
  onRemediateFile,
  onBulkAction,
  onOpenSaveModal,
  onPreviewFile,
  onRequestDelete,
  folders,
  activeFolder,
  onSelectFolder,
  onCreateFolder,
  onAnalyzeFile,
  onMoveRenameFile,
  onCopyFile,
  onDownloadFile,
}) => {
  const [tableFilter, setTableFilter] = useState<'all' | 'Visual Media' | 'Legal & Contracts' | 'alert'>('all');
  const [selectedFileId, setSelectedFileId] = useState<string>('f-msa-meridian');
  const [checkedIds, setCheckedIds] = useState<string[]>(['f-msa-meridian']);
  const [commandInput, setCommandInput] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderError, setFolderError] = useState<string | null>(null);

  const effectiveFilter = selectedCategory !== 'all' ? selectedCategory : tableFilter;

  const explorerFiles = files.filter((f) => f.inExplorer !== false);
  const filteredFiles = explorerFiles.filter((file) => {
    const matchesFolder =
      activeFolder === '__ALL__' || (file.folder || '') === activeFolder;
    const matchesCategory =
      effectiveFilter === 'all' ||
      (effectiveFilter === 'alert' ? file.hasAlert : file.category === effectiveFilter);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      file.name.toLowerCase().includes(q) ||
      (file.folder || '').toLowerCase().includes(q) ||
      file.category.toLowerCase().includes(q) ||
      file.typeLabel.toLowerCase().includes(q) ||
      file.integrity.toLowerCase().includes(q) ||
      file.tags.some((t) => t.toLowerCase().includes(q));
    return matchesFolder && matchesCategory && matchesSearch;
  });

  const selectedFile =
    files.find((f) => f.id === selectedFileId) || filteredFiles[0] || explorerFiles[0];

  const allVisibleChecked =
    filteredFiles.length > 0 && filteredFiles.every((f) => checkedIds.includes(f.id));

  const toggleAllVisible = () => {
    if (allVisibleChecked) {
      setCheckedIds((prev) => prev.filter((id) => !filteredFiles.some((f) => f.id === id)));
    } else {
      const visibleIds = filteredFiles.map((f) => f.id);
      setCheckedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleRowCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleFilterClick = (filter: 'all' | 'Visual Media' | 'Legal & Contracts' | 'alert') => {
    setTableFilter(filter);
    if (filter === 'all' || filter === 'alert') {
      onSelectCategory('all');
    } else {
      onSelectCategory(filter);
    }
  };

  const handleAgentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim() || isAgentRunning) return;
    await onExecuteAgentCommand(commandInput);
    setCommandInput('');
  };

  const cellPad = preferences.density === 'compact' ? 'px-gutter-sm py-1.5' : 'px-gutter-sm py-gutter-sm';
  const activeTriage = triageItems.filter((t) => !t.resolved);

  const renderCiaBadge = (file: VaultFile) => {
    if (file.ciaStatus === 'verified') {
      return (
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-body text-label-sm whitespace-nowrap">
          <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
            verified_user
          </span>
          <span>{file.ciaBadgeText}</span>
        </span>
      );
    }
    const iconName =
      file.ciaStatus === 'unencrypted'
        ? 'lock_open'
        : file.ciaStatus === 'drift'
        ? 'fingerprint'
        : 'shield';
    return (
      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container font-body text-label-sm whitespace-nowrap">
        <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
          {iconName}
        </span>
        <span>{file.ciaBadgeText}</span>
      </span>
    );
  };

  return (
    <div className="flex flex-1 min-w-0">
      {/* Main Smart Explorer Canvas */}
      <div className="flex-1 min-w-0 flex flex-col gap-gutter-lg pr-0 xl:pr-gutter-lg">
        {/* Inline AI Agent Command Bar */}
        <section
          aria-label="AI Agent Command Bar"
          className="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <span
                className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              >
                smart_toy
              </span>
              <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                Kestrel Agent
              </h1>
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                Running ML separation &amp; CIA compliance in background
              </span>
            </div>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap shrink-0">
              <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                {isAgentRunning ? 'hourglass_top' : 'sync'}
              </span>
              <span>{isAgentRunning ? 'Executing command...' : agentBadgeText}</span>
            </span>
          </div>

          {/* Live Background ML & CIA Pipeline Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
            <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-gutter-xs flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface flex items-center gap-gutter-xs">
                  <span
                    className="material-symbols-outlined text-body-sm text-light-primary dark:text-dark-primary"
                    aria-hidden="true"
                  >
                    model_training
                  </span>
                  <span>ML Background Classifier</span>
                </span>
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">
                  {queuedCount} queued
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                <div
                  className="h-1.5 rounded-full bg-light-primary dark:bg-dark-primary transition-all duration-300"
                  style={{ width: queuedCount === 0 ? '100%' : '80%' }}
                />
              </div>
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Visual + Doc OCR · 98.9% avg confidence
              </span>
            </div>

            <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-gutter-xs flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface flex items-center gap-gutter-xs">
                  <span
                    className="material-symbols-outlined text-body-sm text-success dark:text-emerald-400"
                    aria-hidden="true"
                  >
                    security
                  </span>
                  <span>CIA Security Daemon</span>
                </span>
                <span className="font-mono text-mono-sm text-success dark:text-emerald-400 tabular-nums">
                  Zero-Trust
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                <div className="w-full h-1.5 rounded-full bg-success dark:bg-emerald-500" />
              </div>
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                AES-256 sealing &amp; {preferences.hashOnWrite ? 'SHA-256 watch active' : 'on-demand hash'}
              </span>
            </div>
          </div>

          <form onSubmit={handleAgentSubmit} className="flex items-center gap-gutter-sm">
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              aria-label="Ask AI agent to organize, encrypt, or verify files"
              placeholder="e.g., Move all 2026 client contracts to Legal Vault and verify SHA-256..."
              className="flex-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-1 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
            <button
              type="submit"
              disabled={isAgentRunning || !commandInput.trim()}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container dark:hover:opacity-90 disabled:opacity-50 text-label-lg transition-colors duration-state-change whitespace-nowrap"
            >
              {isAgentRunning ? 'Running...' : 'Execute'}
            </button>
          </form>

          {agentError && (
            <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/60 dark:bg-dark-error-container/30 px-gutter-sm py-1.5 rounded">
              {agentError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Suggested:
            </span>
            <button
              type="button"
              onClick={() =>
                setCommandInput('Separate 12 unencrypted RAW exports into Architecture Shoot')
              }
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              <span
                className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <span className="font-body text-label-lg">Separate unindexed RAWs</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setCommandInput('Encrypt all Legal & Contracts with AES-256-GCM')
              }
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              <span
                className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary"
                aria-hidden="true"
              >
                lock
              </span>
              <span className="font-body text-label-lg">Seal client NDAs</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setCommandInput('Verify SHA-256 integrity across 2 modified PDFs')
              }
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              <span
                className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary"
                aria-hidden="true"
              >
                fingerprint
              </span>
              <span className="font-body text-label-lg">Verify SHA-256</span>
            </button>
          </div>
        </section>

        {/* Top-Cluster Bento: ML-Separated Visual & Document Clusters */}
        {preferences.showVisualClusters && (
          <section aria-label="ML-Separated Clusters" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  ML-Separated Clusters
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Automatically grouped by visual recognition, document layout, and file signature
                </p>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                3 active clusters
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-gutter-md">
              <button
                type="button"
                onClick={() => handleFilterClick('Visual Media')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.architecture}
                  alt="Modern concrete and glass architecture shoot preview"
                  className="w-full h-32 object-cover"
                  fallbackIcon="photo_camera"
                  fallbackTitle="Architecture Shoot"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div>
                      <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                        Architecture Shoot
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        148 RAW + JPG · 99.2% match
                      </p>
                    </div>
                    <span
                      className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
                      aria-hidden="true"
                    >
                      photo_camera
                    </span>
                  </header>
                  <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-body text-label-sm text-success dark:text-emerald-400">
                      AES-256 · 3/3 Nodes
                    </span>
                    <span
                      className="material-symbols-outlined text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectCategory('Design & CAD')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.hardware}
                  alt="Brushed aluminum industrial hardware prototype on studio desk"
                  className="w-full h-32 object-cover"
                  fallbackIcon="view_in_ar"
                  fallbackTitle="Hardware Prototypes"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div>
                      <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                        Hardware Prototypes
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        86 STEP + PNG · 97.8% match
                      </p>
                    </div>
                    <span
                      className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
                      aria-hidden="true"
                    >
                      view_in_ar
                    </span>
                  </header>
                  <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-body text-label-sm text-success dark:text-emerald-400">
                      Team Vault · Verified
                    </span>
                    <span
                      className="material-symbols-outlined text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleFilterClick('Legal & Contracts')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.contracts}
                  alt="Architectural blueprints and legal field notes flatlay"
                  className="w-full h-32 object-cover"
                  fallbackIcon="gavel"
                  fallbackTitle="Client Contracts"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div>
                      <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                        Client Contracts
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        48 PDF + DOCX · 99.4% match
                      </p>
                    </div>
                    <span
                      className="material-symbols-outlined text-headline-md text-warning dark:text-amber-400"
                      aria-hidden="true"
                    >
                      gavel
                    </span>
                  </header>
                  <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-body text-label-sm text-warning dark:text-amber-400">
                      2 Integrity Checks
                    </span>
                    <span
                      className="material-symbols-outlined text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </div>
                </div>
              </button>
            </div>
          </section>
        )}

        {/* Confined Filesystem Directory Bar & File Inventory Table */}
        <section aria-label="Classified File Inventory" className="flex flex-col gap-gutter-md">
          <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-xs flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                folder_open
              </span>
              <button
                type="button"
                onClick={() => onSelectFolder('__ALL__')}
                className={`px-2 py-0.5 rounded text-label-sm transition-colors ${
                  activeFolder === '__ALL__'
                    ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container'
                }`}
              >
                All Vault
              </button>
              <button
                type="button"
                onClick={() => onSelectFolder('')}
                className={`px-2 py-0.5 rounded text-label-sm transition-colors ${
                  activeFolder === ''
                    ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container'
                }`}
              >
                / (Root)
              </button>
              {folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => onSelectFolder(folder)}
                  className={`px-2 py-0.5 rounded text-label-sm font-mono transition-colors ${
                    activeFolder === folder
                      ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  /{folder}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-gutter-xs">
              {newFolderOpen ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newFolderName.trim()) return;
                    setFolderError(null);
                    try {
                      await onCreateFolder(newFolderName.trim());
                      setNewFolderName('');
                      setNewFolderOpen(false);
                    } catch (err) {
                      setFolderError(err instanceof Error ? err.message : 'Folder creation blocked.');
                    }
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder or Legal/Q4"
                    aria-label="New folder path"
                    className="w-36 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-2 py-0.5 text-body-sm"
                  />
                  <button
                    type="submit"
                    className="px-2 py-0.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-sm"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewFolderOpen(false);
                      setFolderError(null);
                    }}
                    className="px-1.5 py-0.5 text-label-sm text-light-on-surface-variant"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary"
                >
                  <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                    create_new_folder
                  </span>
                  <span>New Folder</span>
                </button>
              )}
            </div>
          </div>
          {folderError && (
            <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 px-gutter-sm py-1 rounded">
              {folderError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter files by category or security">
              {(
                [
                  { key: 'all', label: 'All files' },
                  { key: 'Visual Media', label: 'Visual Media' },
                  { key: 'Legal & Contracts', label: 'Legal & Contracts' },
                  { key: 'alert', label: 'CIA Attention' },
                ] as const
              ).map((chip) => {
                const pressed = effectiveFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => handleFilterClick(chip.key)}
                    className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full whitespace-nowrap transition-colors duration-state-change font-body text-label-lg ${
                      pressed
                        ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border border-light-primary dark:border-dark-primary'
                        : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}

              {selectedCategory !== 'all' &&
                selectedCategory !== 'Visual Media' &&
                selectedCategory !== 'Legal & Contracts' && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('all')}
                    className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border border-light-primary dark:border-dark-primary text-label-lg whitespace-nowrap"
                  >
                    <span>{selectedCategory}</span>
                    <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                      close
                    </span>
                  </button>
                )}
            </div>

            <div className="flex items-center gap-gutter-sm">
              {checkedIds.length > 0 && (
                <div className="flex items-center gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => onBulkAction(checkedIds, 'encrypt')}
                    className="px-gutter-sm py-1 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm whitespace-nowrap"
                  >
                    Seal ({checkedIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onBulkAction(checkedIds, 'verify')}
                    className="px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm whitespace-nowrap"
                  >
                    Verify SHA
                  </button>
                </div>
              )}
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                Showing {filteredFiles.length} of {totalVaultCount}
              </span>
            </div>
          </div>

          <div className="w-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className={`w-10 ${cellPad}`}>
                    <input
                      type="checkbox"
                      checked={allVisibleChecked}
                      onChange={toggleAllVisible}
                      aria-label="Select all visible files"
                      className="rounded-sm border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary"
                    />
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">File Name</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">ML Cluster</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">Confidence</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">CIA Triad</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredFiles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-gutter-lg text-center">
                      <p className="text-body-md text-light-on-surface dark:text-dark-on-surface mb-2">
                        No files match the active filter or search query.
                      </p>
                      <div className="flex items-center justify-center gap-gutter-sm">
                        <button
                          type="button"
                          onClick={() => handleFilterClick('all')}
                          className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-lg text-light-on-surface dark:text-dark-on-surface"
                        >
                          Reset filters
                        </button>
                        <button
                          type="button"
                          onClick={onOpenSaveModal}
                          className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg"
                        >
                          Save new file
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredFiles.map((file) => {
                    const isSelected = selectedFile?.id === file.id;
                    const isChecked = checkedIds.includes(file.id);
                    return (
                      <tr
                        key={file.id}
                        aria-selected={isSelected}
                        onClick={() => setSelectedFileId(file.id)}
                        className={`cursor-pointer transition-colors duration-state-change ${
                          isSelected
                            ? 'bg-light-secondary-container/30 dark:bg-dark-secondary-container/40'
                            : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <td className={cellPad} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowCheck(file.id)}
                            aria-label={`Select ${file.name}`}
                            className="rounded-sm border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary"
                          />
                        </td>
                        <td className={cellPad}>
                          <div className="flex items-center gap-gutter-sm">
                            <span
                              className={`material-symbols-outlined text-headline-md ${
                                file.hasAlert
                                  ? 'text-warning dark:text-amber-400'
                                  : 'text-light-primary dark:text-dark-primary'
                              }`}
                              aria-hidden="true"
                            >
                              {file.icon}
                            </span>
                            <div>
                              <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface block">
                                {file.name}
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                {file.size}
                                {file.folder ? ` · /${file.folder}` : ''}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className={cellPad}>
                          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                            {file.category}
                          </span>
                        </td>
                        <td className={cellPad}>
                          <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                            {file.confidence.toFixed(1)}%
                          </span>
                        </td>
                        <td className={cellPad}>{renderCiaBadge(file)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Right Inspector & AI Agent Triage Drawer */}
      <aside className="hidden lg:flex w-80 shrink-0 border-l border-light-outline-variant dark:border-dark-outline-variant pl-gutter-md flex-col gap-gutter-lg">
        {/* Selected File CIA Inspector */}
        {selectedFile && (
          <section aria-label="File CIA Inspector" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                File Inspector
              </span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                ML Tagged
              </span>
            </div>

            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-md">
              <div>
                <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface break-all">
                  {selectedFile.name}
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {selectedFile.size} · {selectedFile.typeLabel} · {selectedFile.confidence.toFixed(1)}% ML Match
                </p>
              </div>

              <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-start gap-gutter-sm">
                  <span
                    className={`material-symbols-outlined text-headline-md ${
                      selectedFile.ciaStatus === 'unencrypted' || selectedFile.ciaStatus === 'quarantined'
                        ? 'text-warning dark:text-amber-400'
                        : 'text-success dark:text-emerald-400'
                    }`}
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <div>
                    <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface block">
                      Confidentiality
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                      {selectedFile.confidentiality}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-gutter-sm">
                  <span
                    className={`material-symbols-outlined text-headline-md ${
                      selectedFile.ciaStatus === 'drift'
                        ? 'text-warning dark:text-amber-400'
                        : 'text-success dark:text-emerald-400'
                    }`}
                    aria-hidden="true"
                  >
                    fingerprint
                  </span>
                  <div>
                    <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface block">
                      Integrity
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                      {selectedFile.integrity}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-gutter-sm">
                  <span
                    className="material-symbols-outlined text-headline-md text-success dark:text-emerald-400"
                    aria-hidden="true"
                  >
                    cloud_done
                  </span>
                  <div>
                    <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface block">
                      Availability
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                      {selectedFile.availability}
                    </span>
                  </div>
                </div>
              </div>

              {selectedFile.hasAlert && (
                <button
                  type="button"
                  onClick={() => onRemediateFile(selectedFile.id)}
                  className="w-full px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container text-label-lg transition-colors duration-state-change"
                >
                  Apply CIA seal &amp; verify
                </button>
              )}

              <div className="grid grid-cols-2 gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => onPreviewFile(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    visibility
                  </span>
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAnalyzeFile(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-primary dark:text-dark-primary hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    description
                  </span>
                  <span>Analyze Doc</span>
                </button>
                <button
                  type="button"
                  onClick={() => onMoveRenameFile(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    drive_file_rename_outline
                  </span>
                  <span>Move/Rename</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCopyFile(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    content_copy
                  </span>
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadFile(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    download
                  </span>
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRequestDelete(selectedFile)}
                  className="inline-flex items-center justify-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-error dark:text-dark-error hover:bg-light-error-container/40 transition-colors"
                  aria-label={`Remove ${selectedFile.name}`}
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    delete_outline
                  </span>
                  <span>Trash</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* AI Agent Triage Queue */}
        <section aria-label="AI Agent Recommendations" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
              AI Agent Queue
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {activeTriage.length} actions
            </span>
          </div>

          {activeTriage.length === 0 ? (
            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              All triage actions resolved. Vault posture verified.
            </div>
          ) : (
            activeTriage.map((item) => (
              <article
                key={item.id}
                className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
              >
                <header className="flex items-start justify-between gap-gutter-sm">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {item.title}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {item.subtitle}
                    </p>
                  </div>
                  <span
                    className="material-symbols-outlined text-headline-md text-warning dark:text-amber-400"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                </header>
                <div>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.description}
                  </p>
                </div>
                <footer className="flex items-center gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    onClick={() => onResolveTriage(item.id)}
                    className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
                  >
                    {item.actionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissTriage(item.id)}
                    className="px-gutter-md py-gutter-xs rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-label-lg transition-colors duration-state-change"
                  >
                    Dismiss
                  </button>
                </footer>
              </article>
            ))
          )}
        </section>

        {/* Autonomous Background Activity Log */}
        <section aria-label="Background ML and CIA Activity" className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
              Background Log
            </span>
            <span className="font-mono text-mono-sm text-success dark:text-emerald-400">Live</span>
          </div>
          <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-sm flex flex-col gap-gutter-sm">
            {activityLogs.slice(0, 4).map((log, idx) => (
              <div
                key={log.id}
                className={`flex items-start gap-gutter-sm ${
                  idx > 0
                    ? 'pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant'
                    : ''
                }`}
              >
                <span
                  className={`material-symbols-outlined text-body-md shrink-0 ${
                    log.tone === 'success'
                      ? 'text-success dark:text-emerald-400'
                      : log.tone === 'warning'
                      ? 'text-warning dark:text-amber-400'
                      : 'text-light-primary dark:text-dark-primary'
                  }`}
                  aria-hidden="true"
                >
                  {log.icon}
                </span>
                <div>
                  <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface block">
                    {log.title}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {log.meta}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
};
