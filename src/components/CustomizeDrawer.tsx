import React from 'react';
import { DEFAULT_PREFERENCES, THEME_ACCENTS } from '../data/vaultData';
import { ColorMode, TableDensity, ThemeAccent, WorkspacePreferences } from '../types/kestrel';

interface CustomizeDrawerProps {
  open: boolean;
  onClose: () => void;
  preferences: WorkspacePreferences;
  onUpdate: (next: WorkspacePreferences) => void;
}

export const CustomizeDrawer: React.FC<CustomizeDrawerProps> = ({
  open,
  onClose,
  preferences,
  onUpdate,
}) => {
  if (!open) return null;

  const updateField = <K extends keyof WorkspacePreferences>(
    key: K,
    value: WorkspacePreferences[K]
  ) => {
    onUpdate({ ...preferences, [key]: value });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-drawer-title"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-light-scrim/35 dark:bg-black/60 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-l border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-lg overflow-y-auto shadow-2xl">
        <div className="flex flex-col gap-gutter-lg">
          <header className="flex items-start justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <h2
                id="customize-drawer-title"
                className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
              >
                Themes &amp; Workspace Customization
              </h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Personalize color theme, density, and ML vault automation
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customization drawer"
              className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
            >
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                close
              </span>
            </button>
          </header>

          {/* Appearance Mode */}
          <section className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Appearance Mode
            </span>
            <div className="grid grid-cols-3 gap-gutter-xs p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              {(
                [
                  { id: 'light', label: 'Light', icon: 'light_mode' },
                  { id: 'dark', label: 'Dark', icon: 'dark_mode' },
                  { id: 'system', label: 'System', icon: 'contrast' },
                ] as { id: ColorMode; label: string; icon: string }[]
              ).map((mode) => {
                const active = preferences.colorMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => updateField('colorMode', mode.id)}
                    className={`flex items-center justify-center gap-gutter-xs py-gutter-xs px-gutter-sm rounded text-label-lg transition-colors duration-state-change ${
                      active
                        ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      {mode.icon}
                    </span>
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Accent Theme Palettes */}
          <section className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Vault Accent Theme
            </span>
            <div className="flex flex-col gap-gutter-xs">
              {(Object.keys(THEME_ACCENTS) as ThemeAccent[]).map((key) => {
                const theme = THEME_ACCENTS[key];
                const active = preferences.accent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateField('accent', key)}
                    className={`flex items-center justify-between px-gutter-md py-gutter-sm rounded-md border text-left transition-colors duration-state-change ${
                      active
                        ? 'border-light-primary dark:border-dark-primary bg-light-secondary-container/30 dark:bg-dark-secondary-container/40'
                        : 'border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary'
                    }`}
                  >
                    <div className="flex items-center gap-gutter-sm">
                      <span
                        className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: theme.swatch }}
                        aria-hidden="true"
                      />
                      <div>
                        <span className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface block">
                          {theme.label}
                        </span>
                        <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                          {theme.description}
                        </span>
                      </div>
                    </div>
                    {active && (
                      <span
                        className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary"
                        aria-hidden="true"
                      >
                        check_circle
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Table Density */}
          <section className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Inventory Table Density
            </span>
            <div className="grid grid-cols-2 gap-gutter-xs p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              {(
                [
                  { id: 'comfortable', label: 'Comfortable' },
                  { id: 'compact', label: 'Compact' },
                ] as { id: TableDensity; label: string }[]
              ).map((d) => {
                const active = preferences.density === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => updateField('density', d.id)}
                    className={`py-gutter-xs px-gutter-sm rounded text-label-lg transition-colors duration-state-change ${
                      active
                        ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shadow-sm'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* ML Confidence Threshold */}
          <section className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <label
                htmlFor="threshold-slider"
                className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Auto-Route Confidence Threshold
              </label>
              <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">
                &gt;= {preferences.autoRouteThreshold}%
              </span>
            </div>
            <input
              id="threshold-slider"
              type="range"
              min={75}
              max={99}
              value={preferences.autoRouteThreshold}
              onChange={(e) => updateField('autoRouteThreshold', Number(e.target.value))}
              className="w-full accent-light-primary dark:accent-dark-primary"
            />
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Files below this threshold are held in the ML Needs Review queue.
            </p>
          </section>

          {/* Workspace Toggles */}
          <section className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            <label className="flex items-center justify-between gap-gutter-sm cursor-pointer">
              <div>
                <span className="text-body-md text-light-on-surface dark:text-dark-on-surface block">
                  Show visual cluster cards
                </span>
                <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Display ML cluster previews above tables
                </span>
              </div>
              <input
                type="checkbox"
                checked={preferences.showVisualClusters}
                onChange={(e) => updateField('showVisualClusters', e.target.checked)}
                className="rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-gutter-sm cursor-pointer">
              <div>
                <span className="text-body-md text-light-on-surface dark:text-dark-on-surface block">
                  Hash on write (SHA-256)
                </span>
                <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Sign every saved file immediately on ingest
                </span>
              </div>
              <input
                type="checkbox"
                checked={preferences.hashOnWrite}
                onChange={(e) => updateField('hashOnWrite', e.target.checked)}
                className="rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-gutter-sm cursor-pointer">
              <div>
                <span className="text-body-md text-light-on-surface dark:text-dark-on-surface block">
                  Remember save category rules
                </span>
                <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Default checkbox in Save File prompt
                </span>
              </div>
              <input
                type="checkbox"
                checked={preferences.rememberSaveRules}
                onChange={(e) => updateField('rememberSaveRules', e.target.checked)}
                className="rounded-sm border-light-outline text-light-primary focus:ring-light-primary"
              />
            </label>
          </section>
        </div>

        <footer className="flex items-center justify-between pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={() => onUpdate(DEFAULT_PREFERENCES)}
            className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
          >
            Reset defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg hover:bg-light-primary-container"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
};
