import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { lintJavaScriptSource } from './javascriptLint.js';

vi.mock('./useMonaco.js', () => ({
  useMonaco: () => null,
  configureJavaScriptDefaults: vi.fn(),
}));

import { FloksCodeBlockEditor } from './CodeBlockEditor.js';

afterEach(() => {
  cleanup();
});

describe('Floks JavaScript linter & CodeBlockEditor', () => {
  it('returns zero diagnostics for clean JavaScript', () => {
    const code = 'const note = 60;\nemitMidi([0x90, note, 100]);';
    expect(lintJavaScriptSource(code)).toEqual([]);
  });

  it('detects syntax errors and lint issues while ignoring strings and comments', () => {
    const code = [
      '// var eval("ignored") == 1',
      'const msg = "debugger var ==";',
      'var x = 1;',
      'if (x == 1) {',
      '  eval("1+1");',
      '}',
    ].join('\n');

    const diags = lintJavaScriptSource(code);
    const codes = diags.map((d) => d.code);
    expect(codes).toContain('js/no-var');
    expect(codes).toContain('js/eqeqeq');
    expect(codes).toContain('js/no-eval');
    expect(codes).not.toContain('js/no-debugger');
  });

  it('reports syntax errors cleanly', () => {
    const diags = lintJavaScriptSource('const broken = (1 + ;');
    expect(diags.some((d) => d.code === 'js/syntax-error' && d.severity === 'error')).toBe(true);
  });

  it('renders FloksCodeBlockEditor with live JavaScript check counts and diagnostics', () => {
    render(
      <FloksCodeBlockEditor
        value={'var velocity = 100;\nif (velocity == 100) {\n  eval("noop");\n}'}
        globals={{ emitMidi: '(bytes: number[]) => void' }}
      />,
    );

    expect(screen.getByLabelText('Code diagnostics')).toBeTruthy();
    expect(screen.getByText(/1 error/i)).toBeTruthy();
    expect(screen.getByText(/2 warnings/i)).toBeTruthy();
    expect(screen.getByText(/\[js\/no-eval\]/)).toBeTruthy();
  });
});
