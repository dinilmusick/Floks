'use client';
import React, { useCallback, useMemo, useState } from 'react';
import type { MonacoCompletionProvider, MonacoDiagnostic, MonacoDocument } from '@floks/contracts';
import { MonacoEditor, type MonacoIdeServicePort } from './MonacoEditor.js';
import type { MonacoExtraLib } from './useMonaco.js';

const EMPTY_DIAGNOSTICS: MonacoDiagnostic[] = [];

export interface FloksCodeBlockEditorProps {
  value: string;
  onChange?: (value: string) => void;
  language?: string;
  readOnly?: boolean;
  minimap?: boolean;
  theme?: string;
  fontSize?: number;
  height?: string | number;
  width?: string | number;
  sessionId?: string;
  uri?: string;
  ideService?: MonacoIdeServicePort;
  diagnostics?: MonacoDiagnostic[];
  completionProvider?: MonacoCompletionProvider;
  onValidate?: (document: MonacoDocument) => Promise<MonacoDiagnostic[]>;
  onDiagnosticsChange?: (diagnostics: MonacoDiagnostic[]) => void;
  onServiceError?: (error: unknown) => void;
  /** Enable JavaScript syntax & lint checks (default: true). */
  enableJsLint?: boolean;
  /** Host runtime globals map (e.g. `{ emitMidi: '(bytes: number[]) => void', bpm: 'number' }`) injected into Monaco IntelliSense. */
  globals?: Record<string, string>;
  extraLibs?: MonacoExtraLib[];
  /** Show live lint/syntax diagnostics strip below the editor (default: true). */
  showDiagnosticsPanel?: boolean;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}

function buildGlobalsExtraLib(globals: Record<string, string> | undefined): MonacoExtraLib | null {
  if (!globals) return null;
  const entries = Object.entries(globals);
  if (entries.length === 0) return null;
  const declarations = entries
    .map(([name, typeSig]) => `declare const ${name}: ${typeSig || 'any'};`)
    .join('\n');
  return {
    filePath: 'ts:floks-code-block-globals.d.ts',
    content: declarations,
  };
}

export const FloksCodeBlockEditor: React.FC<FloksCodeBlockEditorProps> = ({
  value,
  onChange,
  language = 'javascript',
  readOnly = false,
  minimap = false,
  theme = 'skipo-dark',
  fontSize = 13,
  height = 360,
  width = '100%',
  sessionId,
  uri,
  ideService,
  diagnostics = EMPTY_DIAGNOSTICS,
  completionProvider,
  onValidate,
  onDiagnosticsChange,
  onServiceError,
  enableJsLint = true,
  globals,
  extraLibs,
  showDiagnosticsPanel = true,
  ariaLabel = 'Code block editor',
  className,
  style,
}) => {
  const [liveDiagnostics, setLiveDiagnostics] = useState<MonacoDiagnostic[]>(diagnostics);

  const mergedExtraLibs = useMemo(() => {
    const libs: MonacoExtraLib[] = [...(extraLibs ?? [])];
    const globalsLib = buildGlobalsExtraLib(globals);
    if (globalsLib) libs.push(globalsLib);
    return libs;
  }, [extraLibs, globals]);

  const errorCount = useMemo(
    () => liveDiagnostics.filter((d) => d.severity === 'error').length,
    [liveDiagnostics],
  );
  const warningCount = useMemo(
    () => liveDiagnostics.filter((d) => d.severity === 'warning').length,
    [liveDiagnostics],
  );

  const handleDiagnostics = useCallback(
    (next: MonacoDiagnostic[]) => {
      setLiveDiagnostics(next);
      onDiagnosticsChange?.(next);
    },
    [onDiagnosticsChange],
  );

  return (
    <div
      data-floks-component="codeBlockEditor"
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width,
        ...style,
      }}
    >
      <MonacoEditor
        value={value}
        language={language}
        readOnly={readOnly}
        minimap={minimap}
        theme={theme}
        fontSize={fontSize}
        height={height}
        width="100%"
        sessionId={sessionId}
        uri={uri}
        ideService={ideService}
        diagnostics={diagnostics}
        completionProvider={completionProvider}
        onValidate={onValidate}
        onDiagnosticsChange={handleDiagnostics}
        onServiceError={onServiceError}
        onChange={onChange}
        enableJsLint={enableJsLint}
        extraLibs={mergedExtraLibs}
        ariaLabel={ariaLabel}
      />

      {showDiagnosticsPanel && (
        <div
          aria-label="Code diagnostics"
          style={{
            borderRadius: 6,
            border: '1px solid var(--skipo-border, rgba(148, 163, 184, 0.25))',
            backgroundColor: 'var(--skipo-surface-dark, rgba(15, 23, 42, 0.85))',
            padding: '8px 10px',
            fontSize: 12,
            color: 'var(--skipo-text, #f8fafc)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 11, textTransform: 'uppercase', opacity: 0.8 }}>
              {language.toUpperCase()} Checks
            </span>
            <div style={{ display: 'flex', gap: 8, fontSize: 11, fontFamily: 'monospace' }}>
              <span style={{ color: errorCount > 0 ? '#f87171' : '#94a3b8' }}>
                {errorCount} {errorCount === 1 ? 'error' : 'errors'}
              </span>
              <span style={{ color: warningCount > 0 ? '#fbbf24' : '#94a3b8' }}>
                {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
              </span>
            </div>
          </div>

          {liveDiagnostics.length > 0 && (
            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {liveDiagnostics.map((diag, idx) => (
                <li
                  key={`${diag.code ?? 'diag'}-${diag.startLineNumber}-${diag.startColumn}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    fontFamily: 'monospace',
                    fontSize: 11,
                    color:
                      diag.severity === 'error'
                        ? '#f87171'
                        : diag.severity === 'warning'
                          ? '#fbbf24'
                          : '#93c5fd',
                  }}
                >
                  <span style={{ opacity: 0.75, flexShrink: 0 }}>
                    L{diag.startLineNumber}:{diag.startColumn}
                  </span>
                  <span style={{ flex: 1 }}>{diag.message}</span>
                  {diag.code && <span style={{ opacity: 0.65, flexShrink: 0 }}>[{diag.code}]</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

FloksCodeBlockEditor.displayName = 'FloksCodeBlockEditor';
