import React, { useEffect, useRef, useState } from 'react';
import { CATEGORIES } from '../data/vaultData';
import {
  analyzeDocumentApi,
  DocumentAnalysisDto,
  saveFileToVaultApi,
} from '../services/vaultApi';
import { MlCategory, VaultFile } from '../types/kestrel';

interface DocumentAnalyzerModalProps {
  open: boolean;
  initialFile?: VaultFile | null;
  activeFolder: string;
  onClose: () => void;
  onSavedToVault: (file: VaultFile) => void;
}

export const DocumentAnalyzerModal: React.FC<DocumentAnalyzerModalProps> = ({
  open,
  initialFile,
  activeFolder,
  onClose,
  onSavedToVault,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedName, setSelectedName] = useState('');
  const [selectedMime, setSelectedMime] = useState('');
  const [selectedBase64, setSelectedBase64] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [question, setQuestion] = useState(
    'Summarize key points, structured data fields, and any security or compliance obligations.'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentAnalysisDto | null>(null);

  useEffect(() => {
    if (open) {
      setResult(null);
      setError(null);
      setSelectedBase64('');
      if (initialFile) {
        setSelectedName(initialFile.name);
        setSelectedMime(initialFile.mimeType || '');
        setSelectedSize(initialFile.size);
      } else {
        setSelectedName('');
        setSelectedMime('');
        setSelectedSize('');
      }
    }
  }, [open, initialFile]);

  if (!open) return null;

  const handleBrowseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setSelectedName(file.name);
    setSelectedMime(file.type || '');
    const sizeFormatted =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;
    setSelectedSize(sizeFormatted);

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      setSelectedBase64(btoa(binary));
    } catch {
      setError('Failed to read local file bytes.');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedName && !selectedBase64) {
      setError('Select a PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or vault file first.');
      return;
    }
    setIsAnalyzing(true);
    setError(null);
    try {
      const data = await analyzeDocumentApi({
        fileName: selectedName || undefined,
        contentBase64: selectedBase64 || undefined,
        mimeType: selectedMime || undefined,
        question,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveUploadedToVault = async () => {
    if (!selectedBase64 || !selectedName) return;
    setIsSaving(true);
    setError(null);
    try {
      const matchedCat =
        CATEGORIES.find((c) => c.id === result?.suggestedCategory)?.id || 'Legal & Contracts';
      const { record } = await saveFileToVaultApi({
        fileName: selectedName,
        category: matchedCat,
        encryptOnSave: true,
        folder: activeFolder,
        mimeType: selectedMime || undefined,
        contentBase64: selectedBase64,
        allowOverwrite: true,
      });

      const newFile: VaultFile = {
        id: record.id,
        name: record.name,
        folder: record.folder,
        mimeType: record.mimeType,
        size: selectedSize || '1 KB',
        typeLabel: record.quarantined ? 'Quarantined Asset' : 'Analyzed Document',
        icon: record.quarantined ? 'warning' : 'description',
        category: matchedCat as MlCategory,
        confidence: 97.5,
        ciaStatus: record.quarantined ? 'quarantined' : 'verified',
        ciaBadgeText: record.quarantined ? 'C: Quarantined' : 'C·I·A Verified',
        confidentiality: record.quarantined
          ? `Quarantined · ${record.suspiciousFlags[0] || 'Policy Review'}`
          : 'AES-256-GCM · Key Sealed',
        integrity: `SHA-256 Verified (${record.sha256.slice(0, 4)}...${record.sha256.slice(-4)})`,
        availability: '3/3 Replicas · Snapshot created',
        hasAlert: record.quarantined,
        mlModel: 'Gemini 4 Hydrogen · Doc Analyst',
        extractedFeatures: result?.summary || 'Analyzed & sealed document',
        routingRule: `Saved to ${matchedCat}${record.folder ? ` (${record.folder})` : ''}`,
        tags: result?.suggestedTags?.length ? result.suggestedTags : ['Analyzed'],
        routingStatus: record.quarantined ? 'review' : 'auto',
        inExplorer: true,
        inMlQueue: true,
        matchKind: 'ocr',
        matchScore: 97.5,
        whyMatched: result?.summary || 'Analyzed document',
        matchedSnippet: result?.answer || '',
        addedAt: 'Just now',
      };
      onSavedToVault(newFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save analyzed file to vault.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-lg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-analyzer-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-light-scrim/40 dark:bg-black/65 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-2xl rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md shadow-xl max-h-[90vh] overflow-y-auto">
        <header className="flex items-start justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                description
              </span>
            </div>
            <div>
              <h2
                id="doc-analyzer-title"
                className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
              >
                Analyze Docs &amp; Files
              </h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Upload PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) — or inspect a vault file
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document analyzer"
            className="p-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <form onSubmit={handleAnalyze} className="flex flex-col gap-gutter-sm">
          <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="min-w-0">
              <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface block truncate">
                {selectedName || 'No document selected yet'}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {selectedBase64
                  ? `${selectedSize} · Ready for inlineData analysis`
                  : selectedName
                  ? `${selectedSize || 'Vault file'} · Reads unsealed bytes securely on server`
                  : 'Supports .pdf, .docx, .xlsx, .pptx, .csv, .txt, images'}
              </span>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.json,.md,.png,.jpg,.jpeg,.webp"
                onChange={handleBrowseFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary"
              >
                Upload file...
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Question or Extraction Prompt
            </span>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question grounded in this document..."
              className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm">
            {selectedBase64 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveUploadedToVault}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container disabled:opacity-50"
              >
                {isSaving ? 'Sealing...' : 'Save & Seal to Vault'}
              </button>
            )}
            <button
              type="submit"
              disabled={isAnalyzing || (!selectedName && !selectedBase64)}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                auto_awesome
              </span>
              <span>{isAnalyzing ? 'Analyzing...' : 'Analyze Document'}</span>
            </button>
          </div>
        </form>

        {error && (
          <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 p-gutter-sm rounded">
            {error}
          </p>
        )}

        {result && (
          <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-label-sm text-light-primary dark:text-dark-primary uppercase">
                Grounded Analysis · {result.model}
              </span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                {result.suggestedCategory}
              </span>
            </div>

            <div>
              <h3 className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                Answer
              </h3>
              <p className="text-body-sm text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {result.answer}
              </p>
            </div>

            <div>
              <h3 className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                Executive Summary
              </h3>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                {result.summary}
              </p>
            </div>

            {result.keyPoints?.length > 0 && (
              <div>
                <h3 className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Key Points
                </h3>
                <ul className="list-disc pl-5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 space-y-0.5">
                  {result.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.extractedData?.length > 0 && (
              <div>
                <h3 className="text-label-sm text-light-on-surface dark:text-dark-on-surface mb-1">
                  Extracted Structured Fields
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {result.extractedData.map((row, idx) => (
                    <div
                      key={idx}
                      className="rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1.5"
                    >
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        {row.field}
                      </span>
                      <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.suggestedTags?.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {result.suggestedTags.map((t) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-label-sm text-light-on-surface dark:text-dark-on-surface"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
