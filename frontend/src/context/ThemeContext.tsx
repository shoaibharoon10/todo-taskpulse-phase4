'use client';

import { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** The theme that is actually rendered right now ('light' | 'dark'). */
  resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'system',
  setTheme: () => {},
  resolvedTheme: 'light',
});

function getSystemPref(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Mutates the <html> classList immediately — no React re-render needed. */
function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  const resolved: 'light' | 'dark' = theme === 'system' ? getSystemPref() : theme;
  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('system');

  // Rehydrate from localStorage on first client render.
  // The inline <script> in layout.tsx already set the correct class server-side
  // so there is no flash of wrong theme even before this effect runs.
  useEffect(() => {
    const saved = (localStorage.getItem('app-theme') as Theme | null) ?? 'system';
    setThemeState(saved);
    applyTheme(saved);
  }, []);

  // Re-apply when the OS preference changes (only relevant while in 'system' mode).
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (theme === 'system') applyTheme('system');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);

  const setTheme = (t: Theme) => {
    setThemeState(t);
    localStorage.setItem('app-theme', t);
    applyTheme(t);
  };

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system' ? getSystemPref() : theme;

  return (
    <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
