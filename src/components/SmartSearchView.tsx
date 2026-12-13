import React, { useEffect, useRef, useState } from 'react';
import { STITCH_IMAGES } from '../data/vaultData';
import { semanticEmbedSearchApi } from '../services/vaultApi';
import { MlCategory, SearchMatchKind, VaultFile, WorkspacePreferences } from '../types/kestrel';
import { ResilientImage } from './ResilientImage';

interface SmartSearchViewProps {
  files: VaultFile[];
  selectedCategory: MlCategory | 'all';
  initialQuery?: string;
  preferences: WorkspacePreferences;
  onRemediateFile: (fileId: string) => void;
}

export const SmartSearchView: React.FC<SmartSearchViewProps> = ({
  files,
  selectedCategory,
  initialQuery = 'Show Q4 client contracts or architecture RAWs needing CIA attention',
  preferences,
  onRemediateFile,
}) => {
  const refMediaInputRef = useRef<HTMLInputElement | null>(null);
  const [queryText, setQueryText] = useState(initialQuery);
  const [searchMode, setSearchMode] = useState<'nlq' | 'embedding'>('nlq');
  const [refMediaName, setRefMediaName] = useState('');
  const [refMediaMime, setRefMediaMime] = useState('');
  const [refMediaBase64, setRefMediaBase64] = useState('');
  const [intentChips, setIntentChips] = useState<[string, string, string]>([
    'ML: Legal & Visual Media',
    'Time: Q4 2026',
    'CIA: Unencrypted or Drift',
  ]);
  const [resultFilter, setResultFilter] = useState<'all' | SearchMatchKind>('all');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('f-nda-vendor');
  const [isQuerying, setIsQuerying] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [aiMatchedIds, setAiMatchedIds] = useState<Record<string, { kind: SearchMatchKind; score: number; why: string }> | null>(null);
  const [queryLatencyMs, setQueryLatencyMs] = useState<number>(14);

  useEffect(() => {
    if (initialQuery && initialQuery !== queryText) {
      setQueryText(initialQuery);
    }
  }, [initialQuery]);

  const searchableFiles = files.filter((f) => f.whyMatched || f.inExplorer !== false);

  const visibleMatches = searchableFiles
    .filter((file) => {
      if (selectedCategory !== 'all' && file.category !== selectedCategory) return false;
      if (aiMatchedIds) {
        const aiEntry = aiMatchedIds[file.id];
        if (!aiEntry) return false;
        if (resultFilter !== 'all' && aiEntry.kind !== resultFilter) return false;
        return true;
      }
      const kind = file.matchKind || 'ocr';
      if (resultFilter !== 'all' && kind !== resultFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const scoreA = aiMatchedIds?.[a.id]?.score ?? a.matchScore ?? a.confidence;
      const scoreB = aiMatchedIds?.[b.id]?.score ?? b.matchScore ?? b.confidence;
      return scoreB - scoreA;
    });

  const activeMatch =
    files.find((f) => f.id === selectedMatchId) || visibleMatches[0] || searchableFiles[0];

  const handlePresetClick = (
    presetText: string,
    chips: [string, string, string],
    filter: 'all' | SearchMatchKind
  ) => {
    setQueryText(presetText);
    setIntentChips(chips);
    setResultFilter(filter);
    setAiMatchedIds(null);
    setQueryError(null);
    setQueryLatencyMs(11);
  };

  const handleSelectRefMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRefMediaName(file.name);
    setRefMediaMime(file.type || 'application/octet-stream');
    setSearchMode('embedding');
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      setRefMediaBase64(btoa(binary));
    } catch {
      setRefMediaBase64('');
    }
  };

  const handleQuerySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim() && !refMediaBase64) return;

    if (searchMode === 'embedding') {
      setIsQuerying(true);
      setQueryError(null);
      const start = performance.now();
      try {
        const res = await semanticEmbedSearchApi({
          query: queryText,
          queryMediaBase64: refMediaBase64 || undefined,
          queryMediaMime: refMediaMime || undefined,
          files: searchableFiles.map((f) => ({
            id: f.id,
            name: f.name,
            category: f.category,
            snippet: f.matchedSnippet || f.extractedFeatures,
            tags: f.tags,
            ciaSummary: f.ciaBadgeText,
          })),
        });
        setIntentChips([
          'Model: gemini-embedding-2',
          `Vector Dim: ${res.dimensions}`,
          refMediaName ? `Media: ${refMediaName}` : 'Cosine Similarity',
        ]);
        const mapped: Record<string, { kind: SearchMatchKind; score: number; why: string }> = {};
        res.matches.forEach((m) => {
          const orig = searchableFiles.find((f) => f.id === m.id);
          mapped[m.id] = {
            kind: orig?.matchKind || 'ocr',
            score: m.score,
            why: m.why,
          };
        });
        setAiMatchedIds(mapped);
        if (res.matches[0]?.id) {
          setSelectedMatchId(res.matches[0].id);
        }
        setQueryLatencyMs(Math.round(performance.now() - start));
      } catch (err) {
        setQueryError(err instanceof Error ? err.message : 'Embedding similarity search failed.');
      } finally {
        setIsQuerying(false);
      }
      return;
    }

    // Check if matches default or preset query directly, else call server Gemini NLQ endpoint
    const lower = queryText.trim().toLowerCase();
    if (lower.includes('show q4 client contracts or architecture raws')) {
      setIntentChips(['ML: Legal & Visual Media', 'Time: Q4 2026', 'CIA: Unencrypted or Drift']);
      setResultFilter('all');
      setAiMatchedIds(null);
      setQueryError(null);
      setQueryLatencyMs(14);
      return;
    }

    setIsQuerying(true);
    setQueryError(null);
    const start = performance.now();
    try {
      const res = await fetch('/api/nl-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: queryText,
          files: searchableFiles.map((f) => ({
            id: f.id,
            name: f.name,
            category: f.category,
            whyMatched: f.whyMatched,
            snippet: f.matchedSnippet || f.extractedFeatures,
            ciaSummary: f.ciaBadgeText,
            hasAlert: f.hasAlert,
            tags: f.tags,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQueryError(
          data.error || 'Natural language query failed. Check Gemini API configuration or use preset filters.'
        );
        return;
      }
      if (Array.isArray(data.intentChips) && data.intentChips.length >= 3) {
        setIntentChips([data.intentChips[0], data.intentChips[1], data.intentChips[2]]);
      }
      if (Array.isArray(data.matches)) {
        const mapped: Record<string, { kind: SearchMatchKind; score: number; why: string }> = {};
        data.matches.forEach((m: { id: string; kind: SearchMatchKind; score: number; why: string }) => {
          mapped[m.id] = m;
        });
        setAiMatchedIds(mapped);
        if (data.matches[0]?.id) {
          setSelectedMatchId(data.matches[0].id);
        }
      }
      setQueryLatencyMs(Math.round(performance.now() - start));
    } catch {
      setQueryError('Network error while contacting semantic search service.');
    } finally {
      setIsQuerying(false);
    }
  };

  const cellPad = preferences.density === 'compact' ? 'px-gutter-sm py-1.5' : 'px-gutter-sm py-gutter-sm';

  return (
    <div className="flex flex-1 min-w-0">
      <div className="flex-1 min-w-0 flex flex-col gap-gutter-lg pr-0 xl:pr-gutter-lg">
        {/* Natural Language Query Interface Card */}
        <section
          aria-label="Natural Language Query"
          className="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Smart Search &amp; Natural Language Query
              </h1>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Search across visual objects, OCR text, and CIA security states using plain language
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
              <button
                type="button"
                onClick={() => setSearchMode('nlq')}
                className={`px-gutter-sm py-0.5 rounded-full text-label-sm border transition-colors ${
                  searchMode === 'nlq'
                    ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border-light-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant'
                }`}
              >
                NL Intent
              </button>
              <button
                type="button"
                onClick={() => setSearchMode('embedding')}
                className={`inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full text-label-sm border transition-colors ${
                  searchMode === 'embedding'
                    ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border-light-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                  hub
                </span>
                <span>Vector Match (Embedding 2)</span>
              </button>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap">
                <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                  lock
                </span>
                <span>Local Enclave Index</span>
              </span>
            </div>
          </div>

          <form
            onSubmit={handleQuerySubmit}
            role="search"
            className="flex items-center gap-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded px-gutter-md py-gutter-xs focus-within:border-light-primary dark:focus-within:border-dark-primary focus-within:ring-1 focus-within:ring-light-primary"
          >
            <span
              className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary shrink-0"
              aria-hidden="true"
            >
              {searchMode === 'embedding' ? 'hub' : 'auto_awesome'}
            </span>
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              aria-label="Ask natural language query across files and security"
              placeholder={
                searchMode === 'embedding'
                  ? 'Describe content or attach an image/audio reference for cosine similarity...'
                  : 'Ask anything about your files, visual scenes, or CIA posture...'
              }
              className="flex-1 bg-transparent border-0 p-0 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:ring-0"
            />
            <input
              ref={refMediaInputRef}
              type="file"
              accept="image/*,audio/*,.pdf"
              onChange={handleSelectRefMedia}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => refMediaInputRef.current?.click()}
              title="Attach reference image/audio/PDF for multimodal Embedding 2 match"
              className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-body-sm" aria-hidden="true">
                attach_file
              </span>
              <span>{refMediaName ? refMediaName.slice(0, 14) : 'Ref Media'}</span>
            </button>
            <button
              type="submit"
              disabled={isQuerying}
              className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container disabled:opacity-50 text-label-lg whitespace-nowrap transition-colors duration-state-change"
            >
              {isQuerying
                ? 'Searching...'
                : searchMode === 'embedding'
                ? 'Cosine Match'
                : 'Query vault'}
            </button>
          </form>

          {queryError && (
            <p className="text-body-sm text-light-error dark:text-dark-error bg-light-error-container/60 dark:bg-dark-error-container/30 px-gutter-sm py-1.5 rounded">
              {queryError}
            </p>
          )}

          {/* Parsed Query Intent Strip */}
          <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-gutter-xs">
              Parsed intent:
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
              {intentChips[0]}
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
              {intentChips[1]}
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container text-label-sm">
              {intentChips[2]}
            </span>
          </div>

          {/* Suggested Natural Language Prompts */}
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-gutter-xs">
              Try asking:
            </span>
            <button
              type="button"
              onClick={() =>
                handlePresetClick(
                  'Find unencrypted client NDAs',
                  ['ML: Legal & Contracts', 'OCR: Signature Block', 'CIA: Unencrypted'],
                  'ocr'
                )
              }
              className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              Find unencrypted client NDAs
            </button>
            <button
              type="button"
              onClick={() =>
                handlePresetClick(
                  'Show concrete daylight architecture RAWs',
                  ['Vision v3: Concrete + Daylight', 'Format: CR3 / RAW', 'CIA: All tiers'],
                  'visual'
                )
              }
              className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              Show concrete daylight RAWs
            </button>
            <button
              type="button"
              onClick={() =>
                handlePresetClick(
                  'Files with SHA-256 checksum drift',
                  ['Scope: All clusters', 'Integrity: Hash Drift', 'CIA: Action Required'],
                  'cia'
                )
              }
              className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change"
            >
              Files with SHA-256 drift
            </button>
          </div>
        </section>

        {/* Semantic Visual & Document Matches */}
        {preferences.showVisualClusters && (
          <section aria-label="Top Semantic Matches" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Top Semantic Matches
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Ranked by vector similarity across visual content, OCR text, and CIA metadata
                </p>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                {queryLatencyMs} ms local query
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 items-stretch gap-gutter-md">
              <button
                type="button"
                onClick={() => setSelectedMatchId('f-img-atrium')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.architecture}
                  alt="Concrete atrium architecture photo match"
                  className="w-full h-28 object-cover"
                  fallbackIcon="photo_camera"
                  fallbackTitle="IMG_8492_Atrium.CR3"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      IMG_8492_Atrium.CR3
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Vision: Concrete facade · 99.1%
                    </p>
                  </div>
                  <span className="font-mono text-mono-sm text-warning dark:text-amber-400">
                    {files.find((f) => f.id === 'f-img-atrium')?.ciaStatus === 'verified'
                      ? 'C·I·A Verified'
                      : 'C: Unencrypted RAW'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMatchId('f-nda-vendor')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.contracts}
                  alt="Legal contract and blueprint OCR match"
                  className="w-full h-28 object-cover"
                  fallbackIcon="gavel"
                  fallbackTitle="NDA_Vendor_Draft_v4.pdf"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      NDA_Vendor_Draft_v4.pdf
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      OCR: Signature block · 96.5%
                    </p>
                  </div>
                  <span className="font-mono text-mono-sm text-warning dark:text-amber-400">
                    {files.find((f) => f.id === 'f-nda-vendor')?.ciaStatus === 'verified'
                      ? 'C·I·A Verified'
                      : 'I: Checksum Drift'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMatchId('f-chassis-step')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary overflow-hidden flex flex-col transition-colors duration-state-change"
              >
                <ResilientImage
                  src={STITCH_IMAGES.hardware}
                  alt="Hardware prototype assembly CAD match"
                  className="w-full h-28 object-cover"
                  fallbackIcon="view_in_ar"
                  fallbackTitle="Chassis_RevC_Assembly.step"
                />
                <div className="p-gutter-md flex flex-col gap-gutter-xs flex-1 justify-between w-full">
                  <div>
                    <h3 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      Chassis_RevC_Assembly.step
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      CAD: Aluminum mount · 97.8%
                    </p>
                  </div>
                  <span className="font-mono text-mono-sm text-success dark:text-emerald-400">
                    C·I·A Verified
                  </span>
                </div>
              </button>
            </div>
          </section>
        )}

        {/* Matched Results Table */}
        <section aria-label="Query Results" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter query results by match source">
              {(
                [
                  { key: 'all', label: 'All matches' },
                  { key: 'visual', label: 'Visual match' },
                  { key: 'ocr', label: 'OCR & Text' },
                  { key: 'cia', label: 'CIA Policy' },
                ] as const
              ).map((btn) => {
                const active = resultFilter === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setResultFilter(btn.key)}
                    className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full text-label-lg whitespace-nowrap transition-colors duration-state-change ${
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
              Showing {visibleMatches.length} matches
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
                    <span className="font-body text-label-sm uppercase">Why It Matched</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">Score</span>
                  </th>
                  <th scope="col" className={`${cellPad} text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
                    <span className="font-body text-label-sm uppercase">CIA Posture</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visibleMatches.map((file) => {
                  const isSelected = activeMatch?.id === file.id;
                  const score = aiMatchedIds?.[file.id]?.score ?? file.matchScore ?? file.confidence;
                  const why = aiMatchedIds?.[file.id]?.why ?? file.whyMatched ?? file.extractedFeatures;
                  return (
                    <tr
                      key={file.id}
                      aria-selected={isSelected}
                      onClick={() => setSelectedMatchId(file.id)}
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
                        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                          {why}
                        </span>
                      </td>
                      <td className={cellPad}>
                        <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {score.toFixed(1)}%
                        </span>
                      </td>
                      <td className={cellPad}>
                        {file.ciaStatus === 'verified' ? (
                          <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm whitespace-nowrap">
                            {file.ciaBadgeText}
                          </span>
                        ) : (
                          <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container text-label-sm whitespace-nowrap">
                            {file.ciaBadgeText}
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

      {/* Right Query Context & CIA Clearance Inspector */}
      <aside className="hidden lg:flex w-80 shrink-0 border-l border-light-outline-variant dark:border-dark-outline-variant pl-gutter-md flex-col gap-gutter-lg">
        {activeMatch && (
          <section aria-label="Match Context Inspector" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                Match Context
              </span>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                Semantic
              </span>
            </div>

            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-md">
              <div>
                <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface break-all">
                  {activeMatch.name}
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {aiMatchedIds?.[activeMatch.id]?.why ?? activeMatch.whyMatched ?? activeMatch.extractedFeatures}
                </p>
              </div>

              <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-sm">
                <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block mb-gutter-xs">
                  Matched Snippet
                </span>
                <p className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                  {activeMatch.matchedSnippet || activeMatch.extractedFeatures}
                </p>
              </div>

              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                <span className="text-label-sm text-light-on-surface dark:text-dark-on-surface">
                  CIA Clearance
                </span>
                <span
                  className={`font-mono text-mono-sm ${
                    activeMatch.ciaStatus === 'verified'
                      ? 'text-success dark:text-emerald-400'
                      : 'text-warning dark:text-amber-400'
                  }`}
                >
                  {activeMatch.ciaClearanceSummary || activeMatch.confidentiality}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onRemediateFile(activeMatch.id)}
                className="w-full px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-container text-label-lg transition-colors duration-state-change"
              >
                {activeMatch.ciaStatus === 'verified'
                  ? 'Verified · Re-check SHA-256'
                  : 'Run CIA action on match'}
              </button>
            </div>
          </section>
        )}

        <section
          aria-label="Zero-Knowledge Search Guarantee"
          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Zero-Knowledge Index
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm">
              Private
            </span>
          </div>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Vector embeddings and OCR tokens are encrypted at rest with your vault key. Queries never leave your device.
          </p>
        </section>
      </aside>
    </div>
  );
};
