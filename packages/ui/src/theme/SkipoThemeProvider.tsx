'use client';
import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type { SkipoThemePack, ThemeEngineStatus } from './types.js';
import { DEFAULT_DARK_THEME_PACK, DEFAULT_LIGHT_THEME_PACK, applyThemePack } from './ThemePackLoader.js';
import { ThemeEngine } from './engine.js';
import { getThemeEngineStatus } from './status.js';

type SkipoThemeMode = 'dark' | 'light';

export interface SkipoThemeContextValue {
  theme: SkipoThemeMode;
  themePack: SkipoThemePack;
  engine?: ThemeEngine;
  status?: ThemeEngineStatus;
  elementOverrides: Record<string, string>;
  setTheme: (theme: SkipoThemeMode) => void;
  setThemePack: (pack: SkipoThemePack) => void;
  toggleTheme: () => void;
  setElementOverride: (elementId: string, packId: string) => void;
  clearElementOverride: (elementId: string) => void;
}

const SkipoThemeContext = createContext<SkipoThemeContextValue | null>(null);

export interface SkipoThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: SkipoThemeMode;
  initialThemePack?: SkipoThemePack;
  engine?: ThemeEngine;
}

function getEngineThemePack(engine: ThemeEngine, fallback: SkipoThemePack): SkipoThemePack {
  const pack = engine.getThemePack(engine.getActiveBasePackId());
  if (!pack) return fallback;
  const variant = pack.variants?.[engine.getMode()];
  const tokens = variant?.tokens ?? pack.tokens ?? fallback.tokens;
  return {
    metadata: {
      id: pack.metadata.id ?? fallback.metadata.id,
      name: pack.metadata.name ?? fallback.metadata.name,
      version: pack.metadata.version ?? fallback.metadata.version,
      author: pack.metadata.author ?? fallback.metadata.author,
      description: pack.metadata.description ?? fallback.metadata.description,
      mode: engine.getMode(),
    },
    tokens,
    customCss: variant?.customCss ?? pack.customCss
  };
}

export function SkipoThemeProvider({
  children,
  defaultTheme = 'dark',
  initialThemePack,
  engine
}: SkipoThemeProviderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const initialPack = initialThemePack || (defaultTheme === 'dark' ? DEFAULT_DARK_THEME_PACK : DEFAULT_LIGHT_THEME_PACK);
  const [theme, setThemeState] = useState<SkipoThemeMode>(engine ? engine.getMode() : defaultTheme);
  const [themePack, setThemePackState] = useState<SkipoThemePack>(
    engine ? getEngineThemePack(engine, initialPack) : initialPack
  );
  const [elementOverrides, setElementOverrides] = useState<Record<string, string>>(
    engine ? engine.getElementOverrides() : {}
  );
  const [status, setStatus] = useState<ThemeEngineStatus | undefined>(
    engine ? getThemeEngineStatus(engine) : undefined
  );

  const applyPack = useCallback((pack: SkipoThemePack) => {
    if (engine) {
      if (!engine.getThemePack(pack.metadata.id)) {
        throw new Error(`Theme pack "${pack.metadata.id}" must be registered with the ThemeEngine before it can be selected.`);
      }
      engine.setBaseThemePack(pack.metadata.id);
      engine.setMode(pack.metadata.mode);
      setThemeState(engine.getMode());
      setThemePackState(getEngineThemePack(engine, pack));
      return;
    }
    setThemePackState(pack);
    setThemeState(pack.metadata.mode);
    if (typeof document !== 'undefined') applyThemePack(pack, rootRef.current ?? undefined);
  }, [engine]);

  const setTheme = useCallback((mode: SkipoThemeMode) => {
    if (engine) {
      engine.setMode(mode);
      setThemeState(mode);
      setThemePackState(getEngineThemePack(engine, themePack));
    } else {
      applyPack(mode === 'dark' ? DEFAULT_DARK_THEME_PACK : DEFAULT_LIGHT_THEME_PACK);
    }
  }, [engine, applyPack, themePack]);

  const toggleTheme = useCallback(() => {
    if (engine) {
      const next = engine.toggleMode();
      setThemeState(next);
      setThemePackState(getEngineThemePack(engine, themePack));
    } else {
      setTheme(theme === 'dark' ? 'light' : 'dark');
    }
  }, [engine, theme, themePack, setTheme]);

  const setElementOverride = useCallback((elementId: string, packId: string) => {
    if (!engine) throw new Error('Component theme overrides require a ThemeEngine.');
    engine.setElementOverride(elementId, packId);
    setElementOverrides(engine.getElementOverrides());
    setStatus(getThemeEngineStatus(engine));
  }, [engine]);

  const clearElementOverride = useCallback((elementId: string) => {
    if (!engine) return;
    engine.clearElementOverride(elementId);
    setElementOverrides(engine.getElementOverrides());
    setStatus(getThemeEngineStatus(engine));
  }, [engine]);

  useEffect(() => {
    if (engine) {
      engine.applyToDOM();
      setThemeState(engine.getMode());
      setThemePackState(getEngineThemePack(engine, initialPack));
      setElementOverrides(engine.getElementOverrides());
      setStatus(getThemeEngineStatus(engine));
      const unsubscribe = engine.subscribe((state) => {
        setThemeState(state.activeMode);
        setThemePackState(getEngineThemePack(engine, initialPack));
        setElementOverrides(state.elementOverrides);
        setStatus(getThemeEngineStatus(engine));
      });
      return unsubscribe;
    }
    applyPack(initialPack);
  }, [engine, applyPack, initialPack]);

  const value: SkipoThemeContextValue = useMemo(() => ({
    theme,
    themePack,
    engine,
    status,
    elementOverrides,
    setTheme,
    setThemePack: applyPack,
    toggleTheme,
    setElementOverride,
    clearElementOverride
  }), [theme, themePack, engine, status, elementOverrides, setTheme, applyPack, toggleTheme, setElementOverride, clearElementOverride]);

  return (
    <SkipoThemeContext.Provider value={value}>
      <div ref={rootRef} data-skipo-theme={theme} className="skipo-root">
        {children}
      </div>
    </SkipoThemeContext.Provider>
  );
}

export function useSkipoTheme(): SkipoThemeContextValue {
  const context = useContext(SkipoThemeContext);
  if (!context) throw new Error('useSkipoTheme must be used within <SkipoThemeProvider>');
  return context;
}
