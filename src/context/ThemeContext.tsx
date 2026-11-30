import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'midnight' | 'bordeaux' | 'obsidian';

export const APP_THEMES: {
  id: AppTheme;
  label: string;
  dotColor: string;
}[] = [
  { id: 'midnight', label: 'Midnight', dotColor: '#6366f1' },
  { id: 'bordeaux', label: 'Bordeaux', dotColor: '#9d174d' },
  { id: 'obsidian', label: 'Obsidian Gold', dotColor: '#d4af37' },
];

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const STORAGE_KEY = 'nw-danilo-theme';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as AppTheme | null;
    if (saved === 'midnight' || saved === 'bordeaux' || saved === 'obsidian') return saved;
    return 'midnight';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const setTheme = (next: AppTheme) => {
    setThemeState(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
