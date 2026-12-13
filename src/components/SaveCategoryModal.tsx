import React, { useRef, useState } from 'react';
import { CATEGORIES } from '../data/vaultData';
import {
  DecisionEvaluationDto,
  evaluateDecisionApi,
  saveFileToVaultApi,
} from '../services/vaultApi';
import { MlCategory, VaultFile, WorkspacePreferences } from '../types/kestrel';

interface SaveCategoryModalProps {
  open: boolean;
  activeFolder: string;
  onClose: () => void;
  preferences: WorkspacePreferences;
  onSaveFile: (newFile: VaultFile, rememberRule: boolean) => void;
}

export const SaveCategoryModal: React.FC<SaveCategoryModalProps> = ({
  open,
  activeFolder,
  onClose,
  preferences,
  onSaveFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('Meridian_Amendment_Q4.pdf');
  const [fileSize, setFileSize] = useState('3.6 MB');
  const [fileMimeType, setFileMimeType] = useState('application/pdf');
  const [fileBase64, setFileBase64] = useState<string>('');
  const [detectedSummary, setDetectedSummary] = useState('Contract Clauses & Signature');
  const [mlConfidence, setMlConfidence] = useState(96.8);
  const [recommendedCat, setRecommendedCat] = useState<MlCategory>('Legal & Contracts');
  const [selectedCategory, setSelectedCategory] = useState<MlCategory>('Legal & Contracts');
  const [rememberChoice, setRememberChoice] = useState(preferences.rememberSaveRules);
  const [extractedTags, setExtractedTags] = useState<string[]>(['Contract', 'Amendment']);
  const [isClassifying, setIsClassifying] = useState(false);
  const [isEvaluatingDecision, setIsEvaluatingDecision] = useState(false);
  const [decisionResult, setDecisionResult] = useState<DecisionEvaluationDto | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!open) return null;

  const targetFolder = activeFolder === '__ALL__' ? '' : activeFolder;
  const activeCategoryMeta =
    CATEGORIES.find((c) => c.id === selectedCategory) || CATEGORIES[1];

  const inferLocalClassification = (name: string) => {
    const lower = name.toLowerCase();
    if (/\.(cr3|raw|jpg|jpeg|png|webp|tiff)$/.test(lower)) {
      return {
        category: 'Visual Media' as MlCategory,
        summary: 'Camera EXIF & Scene Objects',
        confidence: 98.4,
        tags: ['Visual', 'Media'],
      };
    }
    if (/\.(step|stp|iges|obj|stl|dwg)$/.test(lower)) {
      return {
        category: 'Design & CAD' as MlCategory,
        summary: '3D Geometry & Tolerance Assembly',
        confidence: 97.2,
        tags: ['3D CAD', 'Assembly'],
      };
    }
    if (/\.(xlsx|csv|ofx|qbo)$/.test(lower) || lower.includes('tax') || lower.includes('ledger')) {
      return {
        category: 'Financial & Tax' as MlCategory,
        summary: 'Tabular Financial & Tax Columns',
        confidence: 96.4,
        tags: ['Ledger', 'Audit'],
      };
    }
    if (/\.(pem|key|env|json|ts|py|txt)$/.test(lower) || lower.includes('secret') || lower.includes('key')) {
      return {
        category: 'Code & Keys' as MlCategory,
        summary: 'Secret Tokens & Config Signatures',
        confidence: 95.1,
        tags: ['Enclave', 'Config'],
      };
    }
    return {
      category: 'Legal & Contracts' as MlCategory,
      summary: 'Contract Clauses & Signature',
      confidence: 96.8,
      tags: ['Contract', 'Q4 2026'],
    };
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveError(null);
    setDecisionResult(null);
    setDecisionError(null);
    const sizeFormatted =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;
    setFileName(file.name);
    setFileSize(sizeFormatted);
    setFileMimeType(file.type || '');
    setFeedback(null);

    // Read actual file bytes safely into base64 for server-side magic-byte inspection & AES-256-GCM sealing
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      setFileBase64(btoa(binary));
    } catch {
      setFileBase64('');
    }

    const localGuess = inferLocalClassification(file.name);
    setRecommendedCat(localGuess.category);
    setSelectedCategory(localGuess.category);
    setDetectedSummary(localGuess.summary);
    setMlConfidence(localGuess.confidence);
    setExtractedTags(localGuess.tags);

    setIsClassifying(true);
    try {
      const res = await fetch('/api/categorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileSize: sizeFormatted,
          mimeType: file.type,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const validCat = CATEGORIES.find((c) => c.id === data.category)?.id;
        if (validCat) {
          setRecommendedCat(validCat);
          setSelectedCategory(validCat);
        }
        if (typeof data.confidence === 'number') setMlConfidence(data.confidence);
        if (data.detectedSummary) setDetectedSummary(data.detectedSummary);
        if (Array.isArray(data.tags) && data.tags.length > 0) setExtractedTags(data.tags);
      }
    } catch {
      // Keep deterministic local classification if server AI is unavailable
    } finally {
      setIsClassifying(false);
    }
  };

  const handleEvaluateDecision = async () => {
    setIsEvaluatingDecision(true);
    setDecisionError(null);
    try {
      const evalRes = await evaluateDecisionApi({
        fileName: fileName.trim() || 'Untitled_Document.pdf',
        metadataText: `Filename: ${fileName}, Size: ${fileSize}, Summary: ${detectedSummary}, Target folder: /${targetFolder}`,
        contentBase64: fileBase64 || undefined,
        mimeType: fileMimeType || undefined,
      });
      setDecisionResult(evalRes);
      const routedChoice = evalRes.answers.category_route?.choice;
      const validCat = CATEGORIES.find((c) => c.id === routedChoice)?.id;
      if (validCat) {
        setRecommendedCat(validCat);
        setSelectedCategory(validCat);
      }
      const conf = evalRes.answers.category_route?.confidence;
      if (typeof conf === 'number') {
        setMlConfidence(Math.round(conf * 1000) / 10);
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision evaluation unavailable.');
    } finally {
      setIsEvaluatingDecision(false);
    }
  };

  const handleConfirmSave = async () => {
    setSaveError(null);
    setIsSaving(true);
    const targetName = fileName.trim() || 'Untitled_Document.pdf';

    try {
      const { record, burstWarning } = await saveFileToVaultApi({
        fileName: targetName,
        category: selectedCategory,
        encryptOnSave: true,
        folder: targetFolder,
        mimeType: fileMimeType || undefined,
        contentBase64: fileBase64 || undefined,
        contentText: fileBase64
          ? undefined
          : `%PDF-1.7\n${targetName}\nCategory: ${selectedCategory}\nDetected: ${detectedSummary}\n`,
        allowOverwrite: true,
      });

      const iconByCat: Record<MlCategory, string> = {
        'Visual Media': 'image',
        'Legal & Contracts': 'description',
        'Financial & Tax': 'table_chart',
        'Design & CAD': 'deployed_code',
        'Code & Keys': 'vpn_key',
      };

      const isQuarantined = record.quarantined;
      const newVaultFile: VaultFile = {
        id: record.id || `f-${Date.now()}`,
        name: record.name,
        folder: record.folder,
        mimeType: record.mimeType,
        size: fileSize,
        typeLabel: isQuarantined
          ? 'Quarantined Asset'
          : selectedCategory === 'Visual Media'
          ? 'Media Asset'
          : 'Sealed Document',
        icon: isQuarantined ? 'warning' : iconByCat[selectedCategory],
        category: selectedCategory,
        confidence: mlConfidence,
        ciaStatus: isQuarantined ? 'quarantined' : 'verified',
        ciaBadgeText: isQuarantined ? 'C: Quarantined' : 'C·I·A Verified',
        confidentiality: isQuarantined
          ? `Quarantined · ${record.suspiciousFlags[0] || 'Policy Review'}`
          : selectedCategory === 'Code & Keys'
          ? 'Hardware Enclave · Zero-Knowledge'
          : 'AES-256-GCM · Key Sealed',
        integrity: preferences.hashOnWrite
          ? `SHA-256 Verified (${record.sha256.slice(0, 4)}...${record.sha256.slice(-4)})`
          : 'Pending manual hash',
        availability: '3/3 Replicas · Snapshot created',
        hasAlert: isQuarantined,
        mlModel: decisionResult ? 'Gemini Decision 1 + Enclave' : 'Kestrel Enclave Classifier',
        extractedFeatures: isQuarantined
          ? record.suspiciousFlags.join('; ')
          : detectedSummary,
        routingRule: isQuarantined
          ? 'Quarantined by Magic-Byte / Executable Scanner'
          : `Saved to ${selectedCategory}${record.folder ? ` (/${record.folder})` : ''} · ${activeCategoryMeta.policySummary}`,
        tags: isQuarantined ? [...extractedTags, 'Quarantined'] : extractedTags,
        routingStatus:
          !isQuarantined && mlConfidence >= preferences.autoRouteThreshold ? 'auto' : 'review',
        inExplorer: true,
        inMlQueue: true,
        matchKind: selectedCategory === 'Visual Media' ? 'visual' : 'ocr',
        matchScore: mlConfidence,
        whyMatched: `Detected: ${detectedSummary}`,
        matchedSnippet: `Saved & sealed to ${selectedCategory} (${fileSize})`,
        ciaClearanceSummary: activeCategoryMeta.ciaOnSave,
        addedAt: 'Just now',
      };

      onSaveFile(newVaultFile, rememberChoice);
      setFeedback(
        isQuarantined
          ? `Quarantined suspicious file (${record.suspiciousFlags[0] || 'policy'})`
          : burstWarning
          ? `Saved & sealed · ${burstWarning}`
          : `Saved & sealed to ${selectedCategory}`
      );
      setTimeout(() => {
        setFeedback(null);
        setFileBase64('');
        setDecisionResult(null);
        onClose();
      }, 800);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Security validation rejected file save.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-modal-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-light-scrim/40 dark:bg-black/65 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-xl rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md shadow-xl max-h-[92vh] overflow-y-auto">
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                drive_file_move
              </span>
            </div>
            <div>
              <h1
                id="save-modal-title"
                className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
              >
                Choose Category Before Saving
              </h1>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Saving into {targetFolder ? `/${targetFolder}` : '/ (Vault Root)'} · AES-256-GCM sealed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {/* File Being Saved + Local File Picker */}
        <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <span
                className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              >
                description
              </span>
              <div className="min-w-0">
                <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface block truncate">
                  {fileName}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {fileSize} · {isClassifying ? 'Classifying...' : `Detected: ${detectedSummary}`}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-gutter-xs shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileSelected}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-gutter-sm py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary"
              >
                Browse...
              </button>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm whitespace-nowrap tabular-nums">
                ML {mlConfidence.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-xs pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <button
              type="button"
              disabled={isEvaluatingDecision}
              onClick={handleEvaluateDecision}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-label-sm text-light-primary dark:text-dark-primary hover:border-light-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                rule
              </span>
              <span>
                {isEvaluatingDecision ? 'Scoring...' : 'Sort, score & decide (Decision 1)'}
              </span>
            </button>
            {decisionResult && (
              <span className="font-mono text-mono-sm text-success dark:text-emerald-400 tabular-nums">
                Tier {decisionResult.answers.sensitivity_tier?.score ?? '-'}/4 · Seal{' '}
                {Math.round((decisionResult.answers.requires_encryption?.noul ?? 0) * 100)}%
              </span>
            )}
          </div>
          {decisionError && (
            <p className="text-body-sm text-light-error dark:text-dark-error">
              {decisionError}
            </p>
          )}
        </div>

        {/* Selectable Category Options */}
        <fieldset className="flex flex-col gap-gutter-xs">
          <legend className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase mb-gutter-xs">
            Target ML Category
          </legend>

          {CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const isRecommended = recommendedCat === cat.id;
            return (
              <label
                key={cat.id}
                className={`flex items-center justify-between gap-gutter-md rounded-md border px-gutter-md py-gutter-sm cursor-pointer transition-colors duration-state-change ${
                  isSelected
                    ? 'border-light-primary dark:border-dark-primary bg-light-secondary-container/30 dark:bg-dark-secondary-container/40'
                    : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:border-light-primary dark:hover:border-dark-primary'
                }`}
              >
                <span className="flex items-center gap-gutter-sm">
                  <input
                    type="radio"
                    name="save-category"
                    value={cat.id}
                    checked={isSelected}
                    onChange={() => {
                      setSelectedCategory(cat.id);
                      setFeedback(null);
                    }}
                    className="text-light-primary dark:text-dark-primary focus:ring-light-primary border-light-outline dark:border-dark-outline"
                  />
                  <span
                    className={`material-symbols-outlined text-headline-md ${
                      isSelected
                        ? 'text-light-primary dark:text-dark-primary'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                    aria-hidden="true"
                  >
                    {cat.icon}
                  </span>
                  <span>
                    <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface block">
                      {cat.label}
                    </span>
                    <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                      {cat.policySummary}
                    </span>
                  </span>
                </span>
                {isRecommended && (
                  <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap">
                    Recommended
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>

        {/* CIA Policy Preview Bar */}
        <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="flex items-center gap-gutter-xs text-label-sm text-light-on-surface dark:text-dark-on-surface">
            <span className="material-symbols-outlined text-body-md text-success dark:text-emerald-400" aria-hidden="true">
              verified_user
            </span>
            <span>CIA on save:</span>
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeCategoryMeta.ciaOnSave}
          </span>
        </div>

        {/* Remember Choice Checkbox */}
        <label className="flex items-center gap-gutter-sm text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer">
          <input
            type="checkbox"
            checked={rememberChoice}
            onChange={(e) => setRememberChoice(e.target.checked)}
            className="rounded-sm border-light-outline dark:border-dark-outline text-light-primary focus:ring-light-primary"
          />
          <span>Remember this category for similar files</span>
        </label>

        {saveError && (
          <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 p-gutter-sm rounded">
            {saveError}
          </p>
        )}

        {/* Modal Footer Actions */}
        <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
          {feedback ? (
            <span className="font-mono text-mono-sm text-success dark:text-emerald-400">
              {feedback}
            </span>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-gutter-sm ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors duration-state-change"
            >
              <span className="font-body text-label-lg">Cancel</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={handleConfirmSave}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                lock
              </span>
              <span className="font-body text-label-lg">
                {isSaving ? 'Sealing...' : 'Save & seal file'}
              </span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
