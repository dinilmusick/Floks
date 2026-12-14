import type { MonacoDiagnostic } from '@floks/contracts';

export interface JavaScriptLintOptions {
  /** Extra global variable names allowed in the script context. */
  allowedGlobals?: string[];
  /** Disable style/safety warnings and only report syntax errors. */
  syntaxOnly?: boolean;
}

function stripCommentsAndStringsPreservingLayout(code: string): string {
  const out: string[] = [];
  let i = 0;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === '/' && next === '/') {
      while (i < len && code[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out.push(' ', ' ');
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        out.push(code[i] === '\n' ? '\n' : ' ');
        i += 1;
      }
      if (i < len) {
        out.push(' ', ' ');
        i += 2;
      }
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      const quote = ch;
      out.push(' ');
      i += 1;
      while (i < len && code[i] !== quote) {
        if (code[i] === '\\' && i + 1 < len) {
          out.push(' ', code[i + 1] === '\n' ? '\n' : ' ');
          i += 2;
          continue;
        }
        out.push(code[i] === '\n' ? '\n' : ' ');
        i += 1;
      }
      if (i < len) {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    out.push(ch);
    i += 1;
  }
  return out.join('');
}

function offsetToLineColumn(code: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, code.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i += 1) {
    if (code[i] === '\n') {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

function checkSyntax(code: string): MonacoDiagnostic | null {
  try {
    // Parse-only check using Function constructor without executing code.
    new Function(code);
    return null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const lines = code.split('\n');
    const lineMatch = /line\s+(\d+)/i.exec(message);
    const colMatch = /column\s+(\d+)/i.exec(message);
    const parsedLine = lineMatch ? Number(lineMatch[1]) : Math.max(1, lines.length);
    const line = Math.max(1, Math.min(lines.length || 1, parsedLine));
    const col = colMatch ? Math.max(1, Number(colMatch[1])) : 1;
    const lineText = lines[line - 1] ?? '';
    return {
      code: 'js/syntax-error',
      severity: 'error',
      message: `SyntaxError: ${message}`,
      startLineNumber: line,
      startColumn: col,
      endLineNumber: line,
      endColumn: Math.max(col + 1, lineText.length + 1),
    };
  }
}

export function lintJavaScriptSource(
  code: string,
  options: JavaScriptLintOptions = {},
): MonacoDiagnostic[] {
  const diagnostics: MonacoDiagnostic[] = [];
  const syntaxError = checkSyntax(code);
  if (syntaxError) {
    diagnostics.push(syntaxError);
  }
  if (options.syntaxOnly) {
    return diagnostics;
  }

  const sanitized = stripCommentsAndStringsPreservingLayout(code);

  const patternRules: Array<{
    code: string;
    severity: MonacoDiagnostic['severity'];
    regex: RegExp;
    message: string;
  }> = [
    {
      code: 'js/no-eval',
      severity: 'error',
      regex: /\beval\s*\(/g,
      message: 'Avoid using eval(); it is unsafe and blocks optimization.',
    },
    {
      code: 'js/no-new-func',
      severity: 'warning',
      regex: /\bnew\s+Function\s*\(/g,
      message: 'Avoid dynamic Function constructor in code blocks.',
    },
    {
      code: 'js/no-debugger',
      severity: 'warning',
      regex: /\bdebugger\b/g,
      message: 'Unexpected debugger statement.',
    },
    {
      code: 'js/no-var',
      severity: 'warning',
      regex: /\bvar\b/g,
      message: 'Prefer let or const instead of var.',
    },
    {
      code: 'js/eqeqeq',
      severity: 'warning',
      regex: /(?<![=!<>])(==|!=)(?!=)/g,
      message: 'Use strict equality (=== / !==) instead of loose equality.',
    },
    {
      code: 'js/no-alert',
      severity: 'warning',
      regex: /\b(?:alert|confirm|prompt)\s*\(/g,
      message: 'Avoid blocking browser dialogs in code blocks.',
    },
    {
      code: 'js/no-empty-block',
      severity: 'info',
      regex: /\{\s*\}/g,
      message: 'Empty block statement.',
    },
  ];

  for (const rule of patternRules) {
    let match: RegExpExecArray | null;
    while ((match = rule.regex.exec(sanitized)) !== null) {
      const start = offsetToLineColumn(sanitized, match.index);
      const end = offsetToLineColumn(sanitized, match.index + match[0].length);
      diagnostics.push({
        code: rule.code,
        severity: rule.severity,
        message: rule.message,
        startLineNumber: start.line,
        startColumn: start.column,
        endLineNumber: end.line,
        endColumn: Math.max(start.column + 1, end.column),
      });
    }
  }

  const lines = sanitized.split('\n');
  for (let idx = 0; idx < lines.length - 1; idx += 1) {
    const trimmed = lines[idx]?.trim() ?? '';
    const nextTrimmed = lines[idx + 1]?.trim() ?? '';
    if (
      /^(return|throw)\b.*;\s*$/.test(trimmed) &&
      nextTrimmed.length > 0 &&
      !nextTrimmed.startsWith('}') &&
      !nextTrimmed.startsWith('case ') &&
      !nextTrimmed.startsWith('default:')
    ) {
      diagnostics.push({
        code: 'js/no-unreachable',
        severity: 'warning',
        message: 'Unreachable statement after return/throw.',
        startLineNumber: idx + 2,
        startColumn: 1,
        endLineNumber: idx + 2,
        endColumn: Math.max(2, (lines[idx + 1] ?? '').length + 1),
      });
    }
  }

  return diagnostics;
}
