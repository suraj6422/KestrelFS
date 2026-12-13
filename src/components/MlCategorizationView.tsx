import React, { useState } from 'react';
import { STITCH_IMAGES } from '../data/vaultData';
import { DecisionEvaluationDto, evaluateDecisionApi } from '../services/vaultApi';
import { MlCategory, VaultFile, WorkspacePreferences } from '../types/kestrel';
import { ResilientImage } from './ResilientImage';

interface MlCategorizationViewProps {
  files: VaultFile[];
  totalVaultCount: number;
  selectedCategory: MlCategory | 'all';
  searchQuery: string;
  queuedCount: number;
  preferences: WorkspacePreferences;
  onApproveFileTags: (fileId: string) => void;
  onRemoveFileTag: (fileId: string, tag: string) => void;
  onAddFileTag: (fileId: string, tag: string) => void;
}

export const MlCategorizationView: React.FC<MlCategorizationViewProps> = ({
  files,
  totalVaultCount,
  selectedCategory,
  searchQuery,
  queuedCount,
  preferences,
  onApproveFileTags,
  onRemoveFileTag,
  onAddFileTag,
}) => {
  const [queueFilter, setQueueFilter] = useState<'all' | 'review' | 'auto'>('all');
  const [selectedFileId, setSelectedFileId] = useState<string>('f-atrium-north');
  const [newTagInput, setNewTagInput] = useState('');
  const [decisionResult, setDecisionResult] = useState<DecisionEvaluationDto | null>(null);
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const mlFiles = files.filter((f) => f.inMlQueue || f.routingStatus === 'review');

  const computedNeedsReviewCount = mlFiles.filter(
    (f) => f.routingStatus === 'review' || f.confidence < preferences.autoRouteThreshold
  ).length;

  const filteredQueue = mlFiles.filter((file) => {
    const isNeedsReview =
      file.routingStatus === 'review' || file.confidence < preferences.autoRouteThreshold;
    const statusMatch =
      queueFilter === 'all' ||
      (queueFilter === 'review' ? isNeedsReview : !isNeedsReview);
    const catMatch = selectedCategory === 'all' || file.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const searchMatch =
      !q ||
      file.name.toLowerCase().includes(q) ||
      file.category.toLowerCase().includes(q) ||
      file.tags.some((t) => t.toLowerCase().includes(q)) ||
      file.extractedFeatures.toLowerCase().includes(q);
    return statusMatch && catMatch && searchMatch;
  });

  const activeFile =
    files.find((f) => f.id === selectedFileId) || filteredQueue[0] || mlFiles[0];

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile || !newTagInput.trim()) return;
    onAddFileTag(activeFile.id, newTagInput.trim());
    setNewTagInput('');
  };

  const handleRunDecisionScore = async () => {
    if (!activeFile) return;
    setDecisionLoading(true);
    setDecisionError(null);
    setDecisionResult(null);
    try {
      const res = await evaluateDecisionApi({
        fileName: activeFile.name,
        metadataText: `Category: ${activeFile.category} | Features: ${activeFile.extractedFeatures} | Tags: ${activeFile.tags.join(', ')} | Security: ${activeFile.confidentiality}`,
      });
      setDecisionResult(res);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision scoring failed.');
    } finally {
      setDecisionLoading(false);
    }
  };

  const cellPad = preferences.density === 'compact' ? 'px-gutter-sm py-1.5' : 'px-gutter-sm py-gutter-sm';

  return (
    <div className="flex flex-1 min-w-0">
      <div className="flex-1 min-w-0 flex flex-col gap-gutter-lg pr-0 xl:pr-gutter-lg">
        {/* Page Heading & ML Pipeline Summary Metrics */}
        <section aria-label="ML Categorization Overview" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Automated ML Categorization &amp; Tagging
              </h1>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Background vision, OCR, and binary signature models separating incoming files and applying CIA tags
              </p>
            </div>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap shrink-0">
              <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                {queuedCount === 0 ? 'check_circle' : 'sync'}
              </span>
              <span>
                {queuedCount === 0
                  ? 'Models Synced · 0 queued'
                  : `Models Running · ${queuedCount} queued`}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-gutter-md">
            <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-sm">
              <header className="flex items-start justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-body text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Auto-Categorized
                  </h2>
                  <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {totalVaultCount} files
                  </p>
                </div>
                <span
                  className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  category
                </span>
              </header>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                98.9% average classification confidence
              </p>
            </article>

            <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-sm">
              <header className="flex items-start justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-body text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Active ML Models
                  </h2>
                  <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                    3 pipelines
                  </p>
                </div>
                <span
                  className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  model_training
                </span>
              </header>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Vision v3 · DocOCR · CAD/MIME Inspector
              </p>
            </article>

            <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-sm">
              <header className="flex items-start justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-body text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Needs Review
                  </h2>
                  <p className="font-headline text-headline-lg text-warning dark:text-amber-400 tabular-nums">
                    {computedNeedsReviewCount} items
                  </p>
                </div>
                <span
                  className="material-symbols-outlined text-headline-md text-warning dark:text-amber-400"
                  aria-hidden="true"
                >
                  rule
                </span>
              </header>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Below {preferences.autoRouteThreshold}% threshold or mixed content
              </p>
            </article>
          </div>
        </section>

        {/* Visual & Semantic ML Tagging Clusters */}
        {preferences.showVisualClusters && (
          <section aria-label="ML Visual and Semantic Tag Clusters" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Smart Tagging Rules &amp; Visual Clusters
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ML extracts objects, text entities, and sensitivity tiers automatically on ingest
                </p>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap tabular-nums">
                Auto-route &gt;= {preferences.autoRouteThreshold}%
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-gutter-md">
              <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden flex flex-col">
                <ResilientImage
                  src={STITCH_IMAGES.architecture}
                  alt="Concrete and glass building facade detected by Vision v3"
                  className="w-full h-28 object-cover"
                  fallbackIcon="photo_camera"
                  fallbackTitle="Vision v3 · Architecture"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                      Vision v3 · Architecture
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Auto-tags RAW &amp; JPG shoots by scene
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-gutter-xs">
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      Facade
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      Daylight
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                      AES-256
                    </span>
                  </div>
                </div>
              </article>

              <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden flex flex-col">
                <ResilientImage
                  src={STITCH_IMAGES.hardware}
                  alt="Hardware prototype on studio desk detected by CAD Inspector"
                  className="w-full h-28 object-cover"
                  fallbackIcon="view_in_ar"
                  fallbackTitle="CAD & Prototype Classifier"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                      CAD &amp; Prototype Classifier
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Detects STEP assemblies &amp; renders
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-gutter-xs">
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      Aluminum
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      3D STEP
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                      Team Vault
                    </span>
                  </div>
                </div>
              </article>

              <article className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden flex flex-col">
                <ResilientImage
                  src={STITCH_IMAGES.contracts}
                  alt="Legal documents and blueprints detected by DocOCR"
                  className="w-full h-28 object-cover"
                  fallbackIcon="gavel"
                  fallbackTitle="DocOCR · Legal & NDA"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                      DocOCR · Legal &amp; NDA
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Extracts clauses, dates &amp; PII risk
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-gutter-xs">
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      Contract
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm">
                      PII Guard
                    </span>
                    <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container text-label-sm">
                      Strict CIA
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </section>
        )}

        {/* Automated Tagging & Separation Table */}
        <section aria-label="ML Tagging Queue" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs" role="group" aria-label="Filter ML tagging queue">
              {(
                [
                  { key: 'all', label: 'All tagged' },
                  { key: 'review', label: 'Needs review' },
                  { key: 'auto', label: 'Auto-routed' },
                ] as const
              ).map((btn) => {
                const active = queueFilter === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setQueueFilter(btn.key)}
                    className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full whitespace-nowrap transition-colors duration-state-change text-label-lg ${
                      active
                        ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border border-light-primary dark:border-dark-primary'
                        : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
              Showing {filteredQueue.length} items
            </span>
          </div>

          <div className="w-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">File</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">ML Tags</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">Confidence</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">Routing</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredQueue.map((file) => {
                  const isSelected = activeFile?.id === file.id;
                  const needsReview =
                    file.routingStatus === 'review' ||
                    file.confidence < preferences.autoRouteThreshold;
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
                      <td className={cellPad}>
                        <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface block">
                          {file.name}
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {file.category}
                        </span>
                      </td>
                      <td className={cellPad}>
                        <div className="flex flex-wrap gap-gutter-xs">
                          {file.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface text-label-sm"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className={cellPad}>
                        <span
                          className={`font-mono text-mono-sm tabular-nums ${
                            needsReview
                              ? 'text-warning dark:text-amber-400'
                              : 'text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {file.confidence.toFixed(1)}%
                        </span>
                      </td>
                      <td className={cellPad}>
                        {needsReview ? (
                          <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container text-label-sm whitespace-nowrap">
                            Needs review
                          </span>
                        ) : (
                          <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap">
                            Auto-routed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Right ML Feature & Tagging Inspector */}
      <aside className="hidden lg:flex w-80 shrink-0 border-l border-light-outline-variant dark:border-dark-outline-variant pl-gutter-md flex-col gap-gutter-lg">
        {activeFile && (
          <section aria-label="ML Tagging Inspector" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                ML Inspector
              </span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                Auto-Tag
              </span>
            </div>

            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-md">
              <div>
                <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface break-all">
                  {activeFile.name}
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeFile.mlModel}
                </p>
              </div>

              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Extracted Features
                </span>
                <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeFile.extractedFeatures}
                </p>
              </div>

              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Applied CIA &amp; Routing Rule
                </span>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeFile.routingRule}
                </p>
              </div>

              {/* Editable Tag Chips */}
              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  Assigned Tags
                </span>
                <div className="flex flex-wrap gap-gutter-xs">
                  {activeFile.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-gutter-xs pl-gutter-sm pr-gutter-xs py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <span className="font-body text-label-sm">{tag}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveFileTag(activeFile.id, tag)}
                        aria-label={`Remove ${tag} tag`}
                        className="inline-flex items-center justify-center rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high p-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                          close
                        </span>
                      </button>
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddTag} className="flex items-center gap-gutter-xs mt-1">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    placeholder="Add tag..."
                    aria-label="Add custom ML tag"
                    className="flex-1 min-w-0 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-1 text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="submit"
                    className="px-gutter-sm py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                  >
                    Add
                  </button>
                </form>
              </div>

              <div className="flex flex-col gap-gutter-xs pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => onApproveFileTags(activeFile.id)}
                  className="w-full px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container text-label-lg transition-colors duration-state-change"
                >
                  Approve tags
                </button>
                <button
                  type="button"
                  disabled={decisionLoading}
                  onClick={handleRunDecisionScore}
                  className="w-full inline-flex items-center justify-center gap-1 px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary disabled:opacity-50 transition-colors"
                >
                  <span className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                    checklist
                  </span>
                  <span>{decisionLoading ? 'Scoring...' : 'Sort, score & decide (Decision 1)'}</span>
                </button>
              </div>

              {decisionError && (
                <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/50 p-gutter-xs rounded">
                  {decisionError}
                </p>
              )}

              {decisionResult && (
                <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-sm flex flex-col gap-1.5">
                  <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                    {decisionResult.model} · Calibrated
                  </span>
                  {decisionResult.answers.category_route && (
                    <div className="text-body-sm text-light-on-surface dark:text-dark-on-surface flex justify-between">
                      <span>Route choice:</span>
                      <span className="font-mono">
                        {decisionResult.answers.category_route.choice} (
                        {(decisionResult.answers.category_route.confidence * 100).toFixed(0)}%)
                      </span>
                    </div>
                  )}
                  {decisionResult.answers.sensitivity_tier && (
                    <div className="text-body-sm text-light-on-surface dark:text-dark-on-surface flex justify-between">
                      <span>Rubric score:</span>
                      <span className="font-mono">
                        {decisionResult.answers.sensitivity_tier.score.toFixed(2)} /{' '}
                        {Math.max(1, decisionResult.rubricLegend.length - 1)}
                      </span>
                    </div>
                  )}
                  {decisionResult.answers.requires_encryption && (
                    <div className="text-body-sm text-light-on-surface dark:text-dark-on-surface flex justify-between">
                      <span>Needs AES-256:</span>
                      <span className="font-mono">
                        {(decisionResult.answers.requires_encryption.noul * 100).toFixed(0)}%
                      </span>
                    </div>
                  )}
                  {decisionResult.answers.safe_for_auto_route && (
                    <div className="text-body-sm text-light-on-surface dark:text-dark-on-surface flex justify-between">
                      <span>Auto-route safe:</span>
                      <span className="font-mono">
                        {(decisionResult.answers.safe_for_auto_route.noul * 100).toFixed(0)}%
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Automation Policy Card */}
        <section
          aria-label="Background ML Policy"
          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Security-Conscious ML
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm">
              On-Device
            </span>
          </div>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            All vision, OCR, and secret-scanning models run locally inside an encrypted enclave. No file bytes leave your vault.
          </p>
        </section>
      </aside>
    </div>
  );
};
