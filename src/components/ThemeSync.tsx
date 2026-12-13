import React, { useEffect } from 'react';
import { THEME_ACCENTS } from '../data/vaultData';
import { WorkspacePreferences } from '../types/kestrel';

interface ThemeSyncProps {
  preferences: WorkspacePreferences;
}

export const ThemeSync: React.FC<ThemeSyncProps> = ({ preferences }) => {
  useEffect(() => {
    const root = document.documentElement;
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark =
      preferences.colorMode === 'dark' ||
      (preferences.colorMode === 'system' && prefersDark);

    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const palette = THEME_ACCENTS[preferences.accent] || THEME_ACCENTS.teal;
    if (isDark) {
      root.style.setProperty('--color-dark-primary', palette.darkPrimary);
      root.style.setProperty('--color-dark-on-primary', palette.darkOnPrimary);
      root.style.setProperty('--color-dark-secondary-container', palette.darkSecondaryContainer);
      root.style.setProperty('--color-dark-on-secondary-container', palette.darkOnSecondaryContainer);
      root.style.setProperty('--color-light-primary', palette.lightPrimary);
      root.style.setProperty('--color-light-primary-container', palette.lightPrimaryHover);
      root.style.setProperty('--color-light-secondary-container', palette.lightSecondaryContainer);
      root.style.setProperty('--color-light-on-secondary-container', palette.lightOnSecondaryContainer);
    } else {
      root.style.setProperty('--color-light-primary', palette.lightPrimary);
      root.style.setProperty('--color-light-primary-container', palette.lightPrimaryHover);
      root.style.setProperty('--color-light-secondary-container', palette.lightSecondaryContainer);
      root.style.setProperty('--color-light-on-secondary-container', palette.lightOnSecondaryContainer);
    }
  }, [preferences.colorMode, preferences.accent]);

  return null;
};
