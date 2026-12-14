'use client';
import { useEffect, useState } from 'react';
import { skipoDarkTheme } from './themes.js';

export interface MonacoExtraLib {
  content: string;
  filePath?: string;
}

export interface JavaScriptDefaultsConfig {
  checkJs?: boolean;
  extraLibs?: MonacoExtraLib[];
}

const registeredExtraLibKeys = new Set<string>();

export function configureJavaScriptDefaults(
  monacoModule: any,
  config: JavaScriptDefaultsConfig = {},
): void {
  const jsDefaults = monacoModule?.languages?.typescript?.javascriptDefaults;
  if (!jsDefaults) return;

  try {
    jsDefaults.setDiagnosticsOptions?.({
      noSemanticValidation: false,
      noSyntaxValidation: false,
    });
    const scriptTarget = monacoModule?.languages?.typescript?.ScriptTarget?.ES2020 ?? 7;
    jsDefaults.setCompilerOptions?.({
      target: scriptTarget,
      allowNonTsExtensions: true,
      allowJs: true,
      checkJs: config.checkJs ?? true,
      noEmit: true,
    });

    if (config.extraLibs && typeof jsDefaults.addExtraLib === 'function') {
      for (let i = 0; i < config.extraLibs.length; i += 1) {
        const lib = config.extraLibs[i];
        if (!lib?.content) continue;
        const path = lib.filePath || `ts:floks-extra-lib-${i}.d.ts`;
        const cacheKey = `${path}::${lib.content}`;
        if (registeredExtraLibKeys.has(cacheKey)) continue;
        registeredExtraLibKeys.add(cacheKey);
        jsDefaults.addExtraLib(lib.content, path);
      }
    }
  } catch {
    // Ignore partial Monaco mocks or workerless environments.
  }
}

export function useMonaco() {
  const [monaco, setMonaco] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;
    
    // Lazy load monaco (optional peer dependency)
    const monacoPkg = 'monaco-editor';
    import(/* @vite-ignore */ monacoPkg).then(monacoModule => {
      if (!isMounted) return;
      
      // Register custom theme & enable JavaScript syntax/semantic checks
      monacoModule.editor?.defineTheme?.('skipo-dark', skipoDarkTheme as any);
      configureJavaScriptDefaults(monacoModule);
      
      setMonaco(monacoModule);
    }).catch(err => {
      console.warn('Failed to load monaco-editor', err);
    });

    return () => {
      isMounted = false;
    };
  }, []);

  return monaco;
}
