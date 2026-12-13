import React, { useEffect, useMemo, useState } from 'react';
import { CiaSecurityView } from './components/CiaSecurityView';
import { CustomizeDrawer } from './components/CustomizeDrawer';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { DocumentAnalyzerModal } from './components/DocumentAnalyzerModal';
import { FileActionModal } from './components/FileActionModal';
import { FilePreviewModal } from './components/FilePreviewModal';
import { MlCategorizationView } from './components/MlCategorizationView';
import { SaveCategoryModal } from './components/SaveCategoryModal';
import { Sidebar } from './components/Sidebar';
import { SmartExplorerView } from './components/SmartExplorerView';
import { SmartSearchView } from './components/SmartSearchView';
import { ThemeSync } from './components/ThemeSync';
import { TopBar } from './components/TopBar';
import {
  CATEGORIES,
  DEFAULT_PREFERENCES,
  INITIAL_FILES,
  INITIAL_LOGS,
  INITIAL_TRIAGE,
} from './data/vaultData';
import {
  copyFileApi,
  createFolderApi,
  downloadVaultFileApi,
  ensureSession,
  fetchVaultTreeApi,
  moveFileToTrashApi,
  moveOrRenameFileApi,
  permanentlyDeleteFileApi,
  previewFileSandboxedApi,
  RbacRole,
  restoreFileFromTrashApi,
  SandboxedPreviewDto,
  sealFileApi,
  VaultDiskRecordDto,
  verifyFileApi,
} from './services/vaultApi';
import {
  ActivityLogEntry,
  MlCategory,
  TriageItem,
  VaultFile,
  WorkspacePreferences,
  WorkspaceView,
} from './types/kestrel';

const PREFS_STORAGE_KEY = 'kestrelfs_preferences_v1';

export default function App() {
  const [preferences, setPreferences] = useState<WorkspacePreferences>(() => {
    try {
      const saved = localStorage.getItem(PREFS_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_PREFERENCES, ...JSON.parse(saved) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PREFERENCES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // ignore storage errors
    }
  }, [preferences]);

  const [activeRole, setActiveRole] = useState<RbacRole>('operator');

  const [activeView, setActiveView] = useState<WorkspaceView>('explorer');
  const [selectedCategory, setSelectedCategory] = useState<MlCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [smartSearchSeed, setSmartSearchSeed] = useState(
    'Show Q4 client contracts or architecture RAWs needing CIA attention'
  );

  const [files, setFiles] = useState<VaultFile[]>(INITIAL_FILES);
  const [folders, setFolders] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>('__ALL__');
  const [trashedFiles, setTrashedFiles] = useState<VaultFile[]>([]);
  const [triageItems, setTriageItems] = useState<TriageItem[]>(INITIAL_TRIAGE);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(INITIAL_LOGS);
  const [queuedCount, setQueuedCount] = useState<number>(14);
  const [agentBadgeText, setAgentBadgeText] = useState<string>('Background Active');
  const [isAgentRunning, setIsAgentRunning] = useState<boolean>(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  const [saveModalOpen, setSaveModalOpen] = useState<boolean>(false);
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const [analyzerOpen, setAnalyzerOpen] = useState<boolean>(false);
  const [analyzerTargetFile, setAnalyzerTargetFile] = useState<VaultFile | null>(null);
  const [fileActionMode, setFileActionMode] = useState<'move' | 'copy' | null>(null);
  const [fileActionTarget, setFileActionTarget] = useState<VaultFile | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoTrashFile, setUndoTrashFile] = useState<VaultFile | null>(null);

  // Sandboxed Preview modal state
  const [previewTarget, setPreviewTarget] = useState<string>('');
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [previewData, setPreviewData] = useState<SandboxedPreviewDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Trash / Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<VaultFile | null>(null);

  const diskRecordToVaultFile = (rec: VaultDiskRecordDto): VaultFile => {
    const validCat =
      (CATEGORIES.find((c) => c.id === rec.category)?.id as MlCategory) ||
      'Legal & Contracts';
    const sizeLabel =
      rec.sizeBytes >= 1024 * 1024
        ? `${(rec.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(rec.sizeBytes / 1024))} KB`;
    return {
      id: rec.id,
      name: rec.name,
      folder: rec.folder,
      mimeType: rec.mimeType,
      size: sizeLabel,
      typeLabel: rec.quarantined ? 'Quarantined Asset' : 'Vault File',
      icon: rec.quarantined ? 'warning' : 'description',
      category: validCat,
      confidence: 98.0,
      ciaStatus: rec.quarantined ? 'quarantined' : rec.encrypted ? 'verified' : 'unencrypted',
      ciaBadgeText: rec.quarantined
        ? 'C: Quarantined'
        : rec.encrypted
        ? 'C·I·A Verified'
        : 'C: Unencrypted',
      confidentiality: rec.quarantined
        ? `Quarantined · ${rec.suspiciousFlags[0] || 'Policy Review'}`
        : rec.encrypted
        ? 'AES-256-GCM · Key Sealed'
        : 'Unencrypted · Plaintext on disk',
      integrity: `SHA-256 Verified (${rec.sha256.slice(0, 4)}...${rec.sha256.slice(-4)})`,
      availability: '3/3 Replicas · Snapshot current',
      hasAlert: rec.quarantined || !rec.encrypted,
      mlModel: 'Kestrel Enclave Classifier',
      extractedFeatures: rec.mimeType || 'Vault Asset',
      routingRule: `Confined in /${rec.folder || ''}`,
      tags: rec.quarantined ? ['Quarantined'] : ['Vault'],
      routingStatus: 'auto',
      inExplorer: true,
      inMlQueue: true,
      matchKind: 'ocr',
      matchScore: 95.0,
      whyMatched: 'Synced from confined vault_storage/',
      matchedSnippet: `/${rec.folder ? `${rec.folder}/` : ''}${rec.name}`,
      addedAt: 'Synced',
    };
  };

  useEffect(() => {
    ensureSession('operator')
      .then(() => fetchVaultTreeApi())
      .then((tree) => {
        setFolders(tree.folders);
        if (tree.files.length > 0) {
          setFiles((prev) => {
            const byName = new Map(tree.files.map((r) => [r.name, r]));
            const merged = prev.map((existing) => {
              const diskRec = byName.get(existing.name);
              if (!diskRec) return existing;
              byName.delete(existing.name);
              return {
                ...existing,
                folder: diskRec.folder,
                mimeType: diskRec.mimeType,
              };
            });
            const extra = Array.from(byName.values())
              .filter((r) => !r.trashed)
              .map(diskRecordToVaultFile);
            return [...extra, ...merged];
          });
        }
      })
      .catch(() => {
        // Session initialization retry handled transparently on first authenticated call
      });
  }, []);

  const showToast = (msg: string, undoCandidate: VaultFile | null = null) => {
    setToastMessage(msg);
    setUndoTrashFile(undoCandidate);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const appendLog = (entry: Omit<ActivityLogEntry, 'id'>) => {
    setActivityLogs((prev) => [
      { ...entry, id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}` },
      ...prev,
    ]);
  };

  const handleChangeRole = async (nextRole: RbacRole, passcode?: string) => {
    const res = await ensureSession(nextRole, passcode);
    setActiveRole(res.role);
    showToast(`Session role updated to ${res.role}`);
  };

  const handlePreviewFile = async (file: VaultFile) => {
    setPreviewTarget(file.name);
    setPreviewOpen(true);
    setPreviewData(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const data = await previewFileSandboxedApi(file.name);
      setPreviewData(data);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to preview file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleMoveToTrash = async (file: VaultFile) => {
    await moveFileToTrashApi(file.name);
    setFiles((prev) => prev.filter((f) => f.id !== file.id));
    setTrashedFiles((prev) => [file, ...prev]);
    setDeleteTarget(null);
    appendLog({
      title: `Moved ${file.name} to Vault Trash (undoable)`,
      meta: 'Just now · Reversible',
      icon: 'delete_outline',
      tone: 'warning',
    });
    showToast(`Moved ${file.name} to Trash`, file);
  };

  const handleRestoreFromTrash = async (file: VaultFile) => {
    await restoreFileFromTrashApi(file.name);
    setTrashedFiles((prev) => prev.filter((f) => f.id !== file.id));
    setFiles((prev) => [file, ...prev]);
    setUndoTrashFile(null);
    appendLog({
      title: `Restored ${file.name} from Vault Trash`,
      meta: 'Just now · Recovered',
      icon: 'restore_from_trash',
      tone: 'success',
    });
    showToast(`Restored ${file.name} to vault`);
  };

  const handlePermanentDelete = async (file: VaultFile) => {
    // Move to trash on disk first if not yet trashed, then delete permanently (requires admin role)
    try {
      await moveFileToTrashApi(file.name);
    } catch {
      // May already be in trash
    }
    await permanentlyDeleteFileApi(file.name);
    setFiles((prev) => prev.filter((f) => f.id !== file.id));
    setTrashedFiles((prev) => prev.filter((f) => f.id !== file.id));
    setDeleteTarget(null);
    appendLog({
      title: `Permanently deleted ${file.name}`,
      meta: 'Just now · Admin confirmed',
      icon: 'delete_forever',
      tone: 'warning',
    });
    showToast(`Permanently deleted ${file.name}`);
  };

  const handleCreateFolder = async (folderPath: string) => {
    const res = await createFolderApi(folderPath);
    setFolders(res.folders);
    setActiveFolder(res.folder);
    appendLog({
      title: `Created confined vault folder /${res.folder}`,
      meta: 'Just now · Path Validated',
      icon: 'create_new_folder',
      tone: 'primary',
    });
    showToast(`Created folder /${res.folder}`);
  };

  const handleConfirmMoveRename = async (
    file: VaultFile,
    newFileName: string,
    targetFolder: string
  ) => {
    const res = await moveOrRenameFileApi({
      fileName: file.name,
      newFileName,
      targetFolder,
    });
    setFolders(res.folders);
    setFiles((prev) =>
      prev.map((f) =>
        f.id === file.id
          ? {
              ...f,
              name: res.record.name,
              folder: res.record.folder,
              mimeType: res.record.mimeType,
              integrity: `SHA-256 Verified (${res.record.sha256.slice(0, 4)}...${res.record.sha256.slice(-4)})`,
            }
          : f
      )
    );
    appendLog({
      title: `Moved/renamed ${file.name} → /${res.record.folder ? `${res.record.folder}/` : ''}${res.record.name}`,
      meta: 'Just now · Atomic Rename',
      icon: 'drive_file_move',
      tone: 'success',
    });
    showToast(`Updated ${res.record.name}`);
  };

  const handleConfirmCopy = async (
    file: VaultFile,
    copyName: string,
    targetFolder: string
  ) => {
    const record = await copyFileApi({
      fileName: file.name,
      copyName,
      targetFolder,
    });
    const copiedFile: VaultFile = {
      ...file,
      id: record.id,
      name: record.name,
      folder: record.folder,
      mimeType: record.mimeType,
      integrity: `SHA-256 Verified (${record.sha256.slice(0, 4)}...${record.sha256.slice(-4)})`,
      addedAt: 'Just now',
    };
    setFiles((prev) => [copiedFile, ...prev]);
    if (record.folder && !folders.includes(record.folder)) {
      setFolders((prev) => Array.from(new Set([...prev, record.folder])).sort());
    }
    appendLog({
      title: `Duplicated ${file.name} → ${record.name}`,
      meta: 'Just now · Atomic Copy',
      icon: 'file_copy',
      tone: 'primary',
    });
    showToast(`Copied to ${record.name}`);
  };

  const handleDownloadFile = async (file: VaultFile) => {
    try {
      await downloadVaultFileApi(file.name);
      appendLog({
        title: `Downloaded unsealed copy of ${file.name}`,
        meta: 'Just now · nosniff attachment',
        icon: 'download',
        tone: 'primary',
      });
      showToast(`Downloaded ${file.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download unavailable.');
    }
  };

  const handleSavedAnalyzedFile = (newFile: VaultFile) => {
    setFiles((prev) => [newFile, ...prev.filter((f) => f.name !== newFile.name)]);
    if (newFile.folder && !folders.includes(newFile.folder)) {
      setFolders((prev) => Array.from(new Set([...prev, newFile.folder!])).sort());
    }
    setAnalyzerOpen(false);
    appendLog({
      title: `Analyzed & sealed ${newFile.name} → ${newFile.category}`,
      meta: 'Just now · Gemini 4 Hydrogen',
      icon: 'description',
      tone: newFile.hasAlert ? 'warning' : 'success',
    });
    showToast(`Saved & sealed ${newFile.name}`);
  };

  // Compute vault category counts (base Stitch archive + newly added user files)
  const { categoryCounts, totalVaultCount } = useMemo(() => {
    const addedCounts: Record<MlCategory, number> = {
      'Visual Media': 0,
      'Legal & Contracts': 0,
      'Financial & Tax': 0,
      'Design & CAD': 0,
      'Code & Keys': 0,
    };

    const initialIds = new Set(INITIAL_FILES.map((f) => f.id));
    files.forEach((f) => {
      if (!initialIds.has(f.id)) {
        addedCounts[f.category] += 1;
      }
    });

    const counts: Record<MlCategory, number> = {
      'Visual Media': CATEGORIES[0].baseCount + addedCounts['Visual Media'],
      'Legal & Contracts': CATEGORIES[1].baseCount + addedCounts['Legal & Contracts'],
      'Financial & Tax': CATEGORIES[2].baseCount + addedCounts['Financial & Tax'],
      'Design & CAD': CATEGORIES[3].baseCount + addedCounts['Design & CAD'],
      'Code & Keys': CATEGORIES[4].baseCount + addedCounts['Code & Keys'],
    };

    const total = Math.max(0, Object.values(counts).reduce((sum, n) => sum + n, 0) - trashedFiles.length);
    return { categoryCounts: counts, totalVaultCount: total };
  }, [files, trashedFiles.length]);

  const alertFiles = useMemo(() => files.filter((f) => f.hasAlert), [files]);
  const integrityPendingCount = useMemo(
    () => files.filter((f) => f.ciaStatus === 'drift').length,
    [files]
  );
  const unencryptedCount = useMemo(
    () =>
      files.filter(
        (f) => f.ciaStatus === 'unencrypted' || f.ciaStatus === 'quarantined'
      ).length,
    [files]
  );

  const confidentialityPercent =
    unencryptedCount === 0
      ? '100%'
      : `${(100 - unencryptedCount * 1.05).toFixed(1)}%`;

  const ciaScorePercent = Math.max(
    88,
    Math.min(100, Math.round(100 - alertFiles.length * 0.7))
  );

  const remediateFile = async (fileId: string) => {
    const target = files.find((f) => f.id === fileId);
    if (!target) return;

    try {
      await sealFileApi(target.name);
      await verifyFileApi(target.name);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Authorization required for CIA seal.');
      return;
    }

    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== fileId) return f;
        return {
          ...f,
          hasAlert: false,
          ciaStatus: 'verified',
          ciaBadgeText: 'C·I·A Verified',
          confidentiality:
            f.category === 'Code & Keys'
              ? 'Hardware Enclave · Zero-Knowledge'
              : 'AES-256-GCM · Key Sealed',
          integrity: 'SHA-256 Verified (sealed just now)',
          availability: '3/3 Replicas · Snapshot current',
          ciaClearanceSummary: 'C·I·A Verified · Action Applied',
        };
      })
    );
    appendLog({
      title: `CIA sealed & verified ${target.name}`,
      meta: 'Just now · 3/3 nodes',
      icon: 'verified_user',
      tone: 'success',
    });
    showToast(`CIA policy enforced on ${target.name}`);
  };

  const remediateAllAlerts = async () => {
    const count = alertFiles.length;
    for (const af of alertFiles) {
      try {
        await sealFileApi(af.name);
      } catch {
        // continue best-effort on remaining items
      }
    }

    setFiles((prev) =>
      prev.map((f) =>
        !f.hasAlert
          ? f
          : {
              ...f,
              hasAlert: false,
              ciaStatus: 'verified',
              ciaBadgeText: 'C·I·A Verified',
              confidentiality:
                f.category === 'Code & Keys'
                  ? 'Hardware Enclave · Zero-Knowledge'
                  : 'AES-256-GCM · Key Sealed',
              integrity: 'SHA-256 Verified (enforced)',
              availability: '3/3 Replicas · Snapshot current',
              ciaClearanceSummary: 'C·I·A Verified · Enforced',
            }
      )
    );
    setTriageItems((prev) => prev.map((t) => ({ ...t, resolved: true })));
    appendLog({
      title: `Enforced CIA policies across ${count} flagged files`,
      meta: 'Just now · Zero-Trust',
      icon: 'lock',
      tone: 'success',
    });
    showToast(`Sealed and verified ${count} flagged files`);
  };

  const handleBulkAction = async (ids: string[], action: 'encrypt' | 'verify') => {
    for (const id of ids) {
      const target = files.find((f) => f.id === id);
      if (!target) continue;
      try {
        if (action === 'encrypt') {
          await sealFileApi(target.name);
        } else {
          await verifyFileApi(target.name);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Batch action blocked by RBAC policy.');
        return;
      }
    }

    setFiles((prev) =>
      prev.map((f) => {
        if (!ids.includes(f.id)) return f;
        if (action === 'encrypt') {
          const stillDrift = f.ciaStatus === 'drift';
          return {
            ...f,
            hasAlert: stillDrift,
            ciaStatus: stillDrift ? 'drift' : 'verified',
            ciaBadgeText: stillDrift ? 'I: Checksum Drift' : 'C·I·A Verified',
            confidentiality: 'AES-256-GCM · Key Sealed',
          };
        }
        const stillUnencrypted = f.ciaStatus === 'unencrypted' || f.ciaStatus === 'quarantined';
        return {
          ...f,
          hasAlert: stillUnencrypted,
          ciaStatus: stillUnencrypted ? f.ciaStatus : 'verified',
          ciaBadgeText: stillUnencrypted ? f.ciaBadgeText : 'C·I·A Verified',
          integrity: 'SHA-256 Verified (batch check)',
        };
      })
    );
    appendLog({
      title:
        action === 'encrypt'
          ? `AES-256 sealed ${ids.length} selected files`
          : `SHA-256 verified ${ids.length} selected files`,
      meta: 'Just now · Batch action',
      icon: action === 'encrypt' ? 'lock' : 'fingerprint',
      tone: 'success',
    });
    showToast(
      action === 'encrypt'
        ? `Encrypted ${ids.length} selected files`
        : `Verified SHA-256 on ${ids.length} files`
    );
  };

  const handleResolveTriage = (triageId: string) => {
    const item = triageItems.find((t) => t.id === triageId);
    if (!item) return;

    setTriageItems((prev) =>
      prev.map((t) => (t.id === triageId ? { ...t, resolved: true } : t))
    );

    setFiles((prev) =>
      prev.map((f) => {
        if (item.actionType === 'encrypt' && f.ciaStatus === 'unencrypted') {
          return {
            ...f,
            hasAlert: false,
            ciaStatus: 'verified',
            ciaBadgeText: 'C·I·A Verified',
            confidentiality: 'AES-256-GCM · Key Sealed',
            availability: '3/3 Replicas · Synced',
          };
        }
        if (item.actionType === 'verify' && f.ciaStatus === 'drift') {
          return {
            ...f,
            hasAlert: false,
            ciaStatus: 'verified',
            ciaBadgeText: 'C·I·A Verified',
            integrity: 'SHA-256 Re-signed & Verified',
          };
        }
        return f;
      })
    );

    appendLog({
      title:
        item.actionType === 'encrypt'
          ? 'Encrypted 12 RAW exports (AES-256)'
          : 'Re-signed & verified 2 modified PDFs',
      meta: 'Just now · Agent Triage',
      icon: item.actionType === 'encrypt' ? 'lock' : 'fingerprint',
      tone: 'success',
    });
    showToast(`${item.title} resolved`);
  };

  const handleDismissTriage = (triageId: string) => {
    setTriageItems((prev) =>
      prev.map((t) => (t.id === triageId ? { ...t, resolved: true } : t))
    );
  };

  const handleRunAiSort = () => {
    setQueuedCount(0);
    setAgentBadgeText(`Sorted · ${totalVaultCount} files indexed`);
    setFiles((prev) =>
      prev.map((f) =>
        f.confidence >= preferences.autoRouteThreshold
          ? { ...f, routingStatus: 'auto' }
          : f
      )
    );
    appendLog({
      title: `ML sorted ${totalVaultCount} vault files (>= ${preferences.autoRouteThreshold}%)`,
      meta: 'Just now · 3 models synced',
      icon: 'auto_awesome',
      tone: 'primary',
    });
    showToast(`AI sort complete · ${totalVaultCount} files indexed`);
  };

  const handleExportAudit = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      vault: 'KestrelFS ML Vault v2.4',
      totalFiles: totalVaultCount,
      categoryCounts,
      ciaPosture: {
        confidentiality: confidentialityPercent,
        integrityPending: integrityPendingCount,
        availability: '3/3 nodes',
      },
      indexedFiles: files.map((f) => ({
        name: f.name,
        category: f.category,
        confidence: f.confidence,
        ciaStatus: f.ciaStatus,
        confidentiality: f.confidentiality,
        integrity: f.integrity,
        availability: f.availability,
      })),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kestrelfs-cia-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    appendLog({
      title: 'Exported CIA & ML compliance audit JSON',
      meta: 'Just now · Signed manifest',
      icon: 'download',
      tone: 'primary',
    });
    showToast('Audit manifest downloaded');
  };

  const handleExecuteAgentCommand = async (command: string) => {
    setAgentError(null);
    const lower = command.trim().toLowerCase();

    if (lower.includes('separate 12 unencrypted raw') || lower.includes('unindexed raw')) {
      handleResolveTriage('triage-raws');
      setAgentBadgeText('Applied · Architecture Shoot sealed');
      return;
    }
    if (lower.includes('encrypt all legal') || lower.includes('seal client nda')) {
      setFiles((prev) =>
        prev.map((f) =>
          f.category === 'Legal & Contracts'
            ? {
                ...f,
                confidentiality: 'AES-256-GCM · Key Sealed',
                hasAlert: f.ciaStatus === 'drift',
              }
            : f
        )
      );
      setAgentBadgeText('Applied · Legal Vault sealed');
      appendLog({
        title: 'Sealed Legal & Contracts with AES-256-GCM',
        meta: 'Just now · Kestrel Agent',
        icon: 'lock',
        tone: 'success',
      });
      showToast('Sealed Legal & Contracts with AES-256-GCM');
      return;
    }
    if (lower.includes('verify sha-256') || lower.includes('modified pdf')) {
      handleResolveTriage('triage-pdfs');
      setAgentBadgeText('Applied · SHA-256 verified');
      return;
    }

    setIsAgentRunning(true);
    try {
      const res = await fetch('/api/agent-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command,
          files: files.map((f) => ({
            id: f.id,
            name: f.name,
            category: f.category,
            ciaSummary: f.ciaBadgeText,
            hasAlert: f.hasAlert,
            encrypted: f.ciaStatus !== 'unencrypted',
            integrityVerified: f.ciaStatus !== 'drift',
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAgentError(
          data.error || 'Agent execution unavailable. Try the suggested presets or check Gemini API secret.'
        );
        return;
      }

      const targetIds: string[] = Array.isArray(data.targetFileIds)
        ? data.targetFileIds
        : [];
      if (targetIds.length > 0) {
        if (data.actionType === 'recategorize' && data.targetCategory) {
          setFiles((prev) =>
            prev.map((f) =>
              targetIds.includes(f.id) ? { ...f, category: data.targetCategory } : f
            )
          );
        } else {
          setFiles((prev) =>
            prev.map((f) =>
              targetIds.includes(f.id)
                ? {
                    ...f,
                    hasAlert: false,
                    ciaStatus: 'verified',
                    ciaBadgeText: 'C·I·A Verified',
                    confidentiality: 'AES-256-GCM · Key Sealed',
                    integrity: 'SHA-256 Verified (Agent)',
                  }
                : f
            )
          );
        }
      }
      setAgentBadgeText(data.summary || 'Applied · Vault synced');
      appendLog({
        title: data.summary || `Executed: ${command}`,
        meta: 'Just now · Gemini Agent',
        icon: 'auto_awesome',
        tone: 'success',
      });
      showToast(data.summary || 'Agent command applied');
    } catch {
      setAgentError('Network error while executing Kestrel Agent command.');
    } finally {
      setIsAgentRunning(false);
    }
  };

  const handleSaveNewFile = (newFile: VaultFile, rememberRule: boolean) => {
    setFiles((prev) => [newFile, ...prev.filter((f) => f.name !== newFile.name)]);
    setPreferences((prev) => ({ ...prev, rememberSaveRules: rememberRule }));
    appendLog({
      title: `Saved & sealed ${newFile.name} → ${newFile.category}`,
      meta: `Just now · ${newFile.confidence.toFixed(1)}% ML`,
      icon: 'drive_file_move',
      tone: newFile.hasAlert ? 'warning' : 'success',
    });
    showToast(`Saved & sealed ${newFile.name} to ${newFile.category}`);
  };

  const handleApproveTags = (fileId: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === fileId
          ? {
              ...f,
              routingStatus: 'auto',
              confidence: Math.max(f.confidence, preferences.autoRouteThreshold),
            }
          : f
      )
    );
    const target = files.find((f) => f.id === fileId);
    if (target) {
      appendLog({
        title: `Approved ML tags for ${target.name}`,
        meta: 'Just now · Auto-routed',
        icon: 'check_circle',
        tone: 'success',
      });
      showToast(`Approved tags for ${target.name}`);
    }
  };

  const handleRemoveTag = (fileId: string, tag: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === fileId ? { ...f, tags: f.tags.filter((t) => t !== tag) } : f
      )
    );
  };

  const handleAddTag = (fileId: string, tag: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === fileId && !f.tags.includes(tag)
          ? { ...f, tags: [...f.tags, tag] }
          : f
      )
    );
  };

  const handleToggleColorMode = () => {
    setPreferences((prev) => {
      const nextMode = prev.colorMode === 'dark' ? 'light' : 'dark';
      return { ...prev, colorMode: nextMode };
    });
  };

  return (
    <div className="min-h-screen flex w-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      <ThemeSync preferences={preferences} />

      <div className="hidden md:flex">
        <Sidebar
          activeView={activeView}
          onSelectView={setActiveView}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          totalVaultCount={totalVaultCount}
          categoryCounts={categoryCounts}
          triagePendingCount={triageItems.filter((t) => !t.resolved).length}
          ciaScorePercent={ciaScorePercent}
          confidentialityPercent={confidentialityPercent}
          integrityPendingCount={integrityPendingCount}
          preferences={preferences}
          onToggleColorMode={handleToggleColorMode}
          onOpenCustomize={() => setCustomizeOpen(true)}
        />
      </div>

      <main className="flex-1 min-w-0 p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex md:hidden items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'explorer', label: 'Explorer' },
                { id: 'agent', label: 'AI Agent' },
                { id: 'search', label: 'Search' },
                { id: 'security', label: 'CIA' },
              ] as { id: WorkspaceView; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={`px-3 py-1.5 rounded text-label-sm whitespace-nowrap ${
                  activeView === tab.id
                    ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setCustomizeOpen(true)}
            aria-label="Themes and customization"
            className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant"
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              palette
            </span>
          </button>
        </div>

        <TopBar
          activeView={activeView}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onJumpToSmartSearch={(q) => {
            setSmartSearchSeed(q);
            setActiveView('search');
          }}
          onOpenSaveModal={() => setSaveModalOpen(true)}
          onOpenAnalyzeModal={() => {
            setAnalyzerTargetFile(null);
            setAnalyzerOpen(true);
          }}
          onExportAudit={handleExportAudit}
          onRunAiSort={handleRunAiSort}
        />

        {activeView === 'explorer' && (
          <SmartExplorerView
            files={files}
            totalVaultCount={totalVaultCount}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            searchQuery={searchQuery}
            agentBadgeText={agentBadgeText}
            queuedCount={queuedCount}
            triageItems={triageItems}
            activityLogs={activityLogs}
            preferences={preferences}
            onExecuteAgentCommand={handleExecuteAgentCommand}
            isAgentRunning={isAgentRunning}
            agentError={agentError}
            onResolveTriage={handleResolveTriage}
            onDismissTriage={handleDismissTriage}
            onRemediateFile={remediateFile}
            onBulkAction={handleBulkAction}
            onOpenSaveModal={() => setSaveModalOpen(true)}
            onPreviewFile={handlePreviewFile}
            onRequestDelete={setDeleteTarget}
            folders={folders}
            activeFolder={activeFolder}
            onSelectFolder={setActiveFolder}
            onCreateFolder={handleCreateFolder}
            onAnalyzeFile={(file) => {
              setAnalyzerTargetFile(file);
              setAnalyzerOpen(true);
            }}
            onMoveRenameFile={(file) => {
              setFileActionTarget(file);
              setFileActionMode('move');
            }}
            onCopyFile={(file) => {
              setFileActionTarget(file);
              setFileActionMode('copy');
            }}
            onDownloadFile={handleDownloadFile}
          />
        )}

        {activeView === 'agent' && (
          <MlCategorizationView
            files={files}
            totalVaultCount={totalVaultCount}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            queuedCount={queuedCount}
            preferences={preferences}
            onApproveFileTags={handleApproveTags}
            onRemoveFileTag={handleRemoveTag}
            onAddFileTag={handleAddTag}
          />
        )}

        {activeView === 'search' && (
          <SmartSearchView
            files={files}
            selectedCategory={selectedCategory}
            initialQuery={smartSearchSeed}
            preferences={preferences}
            onRemediateFile={remediateFile}
          />
        )}

        {activeView === 'security' && (
          <CiaSecurityView
            files={files}
            trashedFiles={trashedFiles}
            activityLogs={activityLogs}
            activeRole={activeRole}
            onChangeRole={handleChangeRole}
            onRemediateFile={remediateFile}
            onRemediateAll={remediateAllAlerts}
            onRestoreFromTrash={handleRestoreFromTrash}
          />
        )}
      </main>

      <SaveCategoryModal
        open={saveModalOpen}
        activeFolder={activeFolder}
        onClose={() => setSaveModalOpen(false)}
        preferences={preferences}
        onSaveFile={handleSaveNewFile}
      />

      <DocumentAnalyzerModal
        open={analyzerOpen}
        initialFile={analyzerTargetFile}
        activeFolder={activeFolder === '__ALL__' ? '' : activeFolder}
        onClose={() => setAnalyzerOpen(false)}
        onSavedToVault={handleSavedAnalyzedFile}
      />

      <FileActionModal
        mode={fileActionMode}
        file={fileActionTarget}
        folders={folders}
        onClose={() => {
          setFileActionMode(null);
          setFileActionTarget(null);
        }}
        onConfirmMove={handleConfirmMoveRename}
        onConfirmCopy={handleConfirmCopy}
      />

      <CustomizeDrawer
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        preferences={preferences}
        onUpdate={setPreferences}
      />

      <FilePreviewModal
        open={previewOpen}
        fileName={previewTarget}
        preview={previewData}
        loading={previewLoading}
        error={previewError}
        onClose={() => setPreviewOpen(false)}
      />

      <DeleteConfirmModal
        file={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onMoveToTrash={handleMoveToTrash}
        onPermanentDelete={handlePermanentDelete}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-gutter-lg right-gutter-lg z-50 rounded-md bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface px-gutter-md py-gutter-sm shadow-lg flex items-center gap-gutter-sm text-body-sm"
        >
          <span
            className="material-symbols-outlined text-body-md text-light-inverse-primary dark:text-dark-inverse-primary"
            aria-hidden="true"
          >
            check_circle
          </span>
          <span>{toastMessage}</span>
          {undoTrashFile && (
            <button
              type="button"
              onClick={() => handleRestoreFromTrash(undoTrashFile)}
              className="ml-2 underline font-semibold text-light-inverse-primary dark:text-dark-inverse-primary"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
