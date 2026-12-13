import React from 'react';
import { CATEGORIES } from '../data/vaultData';
import { MlCategory, WorkspacePreferences, WorkspaceView } from '../types/kestrel';

interface SidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  selectedCategory: MlCategory | 'all';
  onSelectCategory: (cat: MlCategory | 'all') => void;
  totalVaultCount: number;
  categoryCounts: Record<MlCategory, number>;
  triagePendingCount: number;
  ciaScorePercent: number;
  confidentialityPercent: string;
  integrityPendingCount: number;
  preferences: WorkspacePreferences;
  onToggleColorMode: () => void;
  onOpenCustomize: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  selectedCategory,
  onSelectCategory,
  totalVaultCount,
  categoryCounts,
  triagePendingCount,
  ciaScorePercent,
  confidentialityPercent,
  integrityPendingCount,
  preferences,
  onToggleColorMode,
  onOpenCustomize,
}) => {
  const isDark =
    preferences.colorMode === 'dark' ||
    (preferences.colorMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <aside className="w-64 shrink-0 min-h-screen bg-light-surface-container-low dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-gutter-sm py-gutter-xs">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                shield_lock
              </span>
            </div>
            <div>
              <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface block">
                KestrelFS
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                ML Vault · v2.4
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleColorMode}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              {isDark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
        </div>

        {/* Primary App Navigation */}
        <nav aria-label="Workspace navigation" className="flex flex-col gap-gutter-xs">
          <span className="px-gutter-sm text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
            Workspace
          </span>

          <button
            type="button"
            onClick={() => onSelectView('explorer')}
            aria-current={activeView === 'explorer' ? 'page' : undefined}
            className={`flex items-center justify-between px-gutter-sm py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ${
              activeView === 'explorer'
                ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm whitespace-nowrap">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                folder_managed
              </span>
              <span>Smart Explorer</span>
            </span>
            <span className="font-mono text-mono-sm tabular-nums">{totalVaultCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('agent')}
            aria-current={activeView === 'agent' ? 'page' : undefined}
            className={`flex items-center justify-between px-gutter-sm py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ${
              activeView === 'agent'
                ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm whitespace-nowrap">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                auto_awesome
              </span>
              <span>AI Agent</span>
            </span>
            {triagePendingCount > 0 ? (
              <span className="px-gutter-xs py-0.5 rounded-full bg-warning-container text-on-warning-container text-label-sm tabular-nums">
                {triagePendingCount}
              </span>
            ) : (
              <span className="text-label-sm text-success dark:text-emerald-400">Synced</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectView('search')}
            aria-current={activeView === 'search' ? 'page' : undefined}
            className={`flex items-center justify-between px-gutter-sm py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ${
              activeView === 'search'
                ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm whitespace-nowrap">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                manage_search
              </span>
              <span>Smart Search</span>
            </span>
            <span className="font-mono text-mono-sm">NLQ</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('security')}
            aria-current={activeView === 'security' ? 'page' : undefined}
            className={`flex items-center justify-between px-gutter-sm py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ${
              activeView === 'security'
                ? 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm whitespace-nowrap">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                verified_user
              </span>
              <span>CIA Security</span>
            </span>
            <span className="text-label-sm text-success dark:text-emerald-400 tabular-nums">
              {ciaScorePercent}%
            </span>
          </button>
        </nav>

        {/* ML-Separated File Categories */}
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between px-gutter-sm">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
              ML Separation
            </span>
            <span className="text-label-sm text-light-primary dark:text-dark-primary">Auto</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`flex items-center justify-between px-gutter-sm py-gutter-xs rounded font-body text-body-sm text-left transition-colors duration-state-change ${
              selectedCategory === 'all'
                ? 'text-light-on-surface dark:text-dark-on-surface bg-light-surface-container dark:bg-dark-surface-container font-medium'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm whitespace-nowrap">
              <span
                className={`material-symbols-outlined text-body-md ${
                  selectedCategory === 'all' ? 'text-light-primary dark:text-dark-primary' : ''
                }`}
                aria-hidden="true"
              >
                apps
              </span>
              <span>All classified</span>
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {totalVaultCount}
            </span>
          </button>

          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`flex items-center justify-between px-gutter-sm py-gutter-xs rounded font-body text-body-sm text-left transition-colors duration-state-change ${
                  active
                    ? 'text-light-on-surface dark:text-dark-on-surface bg-light-surface-container dark:bg-dark-surface-container font-medium'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                <span className="flex items-center gap-gutter-sm whitespace-nowrap">
                  <span
                    className={`material-symbols-outlined text-body-md ${
                      active ? 'text-light-primary dark:text-dark-primary' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {cat.icon}
                  </span>
                  <span>{cat.label}</span>
                </span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {categoryCounts[cat.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Controls: Customization & CIA Triad Health */}
      <div className="flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={onOpenCustomize}
          className="w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-light-on-surface dark:text-dark-on-surface text-label-lg transition-colors duration-state-change"
        >
          <span className="flex items-center gap-gutter-sm">
            <span
              className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            >
              palette
            </span>
            <span>Themes &amp; Customize</span>
          </span>
          <span className="material-symbols-outlined text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
            tune
          </span>
        </button>

        <section
          aria-label="CIA Triad Posture"
          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              CIA Background Guard
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm">
              Enforcing
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs text-body-sm">
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-body-sm text-success dark:text-emerald-400" aria-hidden="true">
                  lock
                </span>
                <span>Confidentiality</span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {confidentialityPercent}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-gutter-xs">
                <span
                  className={`material-symbols-outlined text-body-sm ${
                    integrityPendingCount > 0 ? 'text-warning dark:text-amber-400' : 'text-success dark:text-emerald-400'
                  }`}
                  aria-hidden="true"
                >
                  fingerprint
                </span>
                <span>Integrity</span>
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  integrityPendingCount > 0 ? 'text-warning dark:text-amber-400' : 'text-success dark:text-emerald-400'
                }`}
              >
                {integrityPendingCount > 0 ? `${integrityPendingCount} pending` : 'Verified'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-gutter-xs">
                <span className="material-symbols-outlined text-body-sm text-success dark:text-emerald-400" aria-hidden="true">
                  cloud_done
                </span>
                <span>Availability</span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                3/3 nodes
              </span>
            </div>
          </div>
          <p className="pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Policy: Auto-seal · {preferences.hashOnWrite ? 'Hash on write' : 'Manual hash'}
          </p>
        </section>
      </div>
    </aside>
  );
};
