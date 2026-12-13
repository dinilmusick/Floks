#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.turbo', 'coverage', 'api']);
const GRAPH_COMPONENT_RE = /<\s*(?:FrnlEditableNodeGraph|NodeGraphCanvas)\b/g;

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile() && CODE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * Extract the JSX opening tag substring starting at `tagStart` (`<ComponentName...>`),
 * balancing `{ ... }`, strings, and nested JSX expressions so `=>` inside props does not
 * prematurely terminate the tag.
 */
function extractOpeningTag(text, tagStart) {
  let braceDepth = 0;
  let quote = null;
  let escaped = false;
  for (let i = tagStart + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (ch === '>' && braceDepth === 0) {
      return text.slice(tagStart, i + 1);
    }
  }
  return text.slice(tagStart);
}

/**
 * Extract the JSX expression inside `propName={...}` from an opening tag string.
 */
function extractJsxPropExpression(tagText, propName) {
  const re = new RegExp(`\\b${propName}\\s*=\\s*\\{`);
  const match = re.exec(tagText);
  if (!match) return null;
  const exprStart = match.index + match[0].length;
  let depth = 1;
  let quote = null;
  let escaped = false;
  for (let i = exprStart; i < tagText.length; i += 1) {
    const ch = tagText[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          expr: tagText.slice(exprStart, i).trim(),
          offset: match.index,
        };
      }
    }
  }
  return null;
}

export function checkFloksGraphContractSource(source, filePath) {
  const violations = [];
  GRAPH_COMPONENT_RE.lastIndex = 0;

  let hasFloksGraph = false;
  let match;
  while ((match = GRAPH_COMPONENT_RE.exec(source)) !== null) {
    hasFloksGraph = true;
    const tagStart = match.index;
    const tagText = extractOpeningTag(source, tagStart);

    const selectedProp = extractJsxPropExpression(tagText, 'selectedNodeIds');
    if (selectedProp) {
      const expr = selectedProp.expr;
      const line = lineNumberAt(source, tagStart + selectedProp.offset);
      if (/\bas\s+any\b|\bas\s+unknown\s+as\b/.test(expr)) {
        violations.push({
          ruleId: 'floks/selection-prop-type-escape',
          filePath,
          line,
          message:
            'Do not cast "selectedNodeIds" with "as any" or "as unknown as ...". Pass a genuine Set<string>.',
        });
      }
      if (
        /^\[/.test(expr) ||
        /\bArray\.from\s*\(/.test(expr) ||
        /\.(?:map|filter|slice)\s*\(/.test(expr) ||
        /\bObject\.keys\s*\(/.test(expr)
      ) {
        violations.push({
          ruleId: 'floks/selection-set-contract',
          filePath,
          line,
          message:
            '"selectedNodeIds" must be a Set<string>, not an Array. Pass a Set<string> directly.',
        });
      }
    }

    const onChangeProp = extractJsxPropExpression(tagText, 'onSelectionChange');
    if (onChangeProp) {
      const expr = onChangeProp.expr;
      const line = lineNumberAt(source, tagStart + onChangeProp.offset);
      const paramMatch = expr.match(/^\s*(?:\(\s*([A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*))\s*(?::[^)=]+)?\)?\s*=>/);
      const paramName = paramMatch?.[1] || paramMatch?.[2];
      const convertsWithArrayFrom = paramName
        ? new RegExp(`\\bArray\\.from\\s*\\(\\s*${paramName}\\b`).test(expr)
        : /\bArray\.from\s*\(/.test(expr);
      const convertsWithSpread = paramName
        ? new RegExp(`\\[\\s*\\.\\.\\.${paramName}\\b`).test(expr)
        : /\[\s*\.\.\./.test(expr);

      if (convertsWithArrayFrom || convertsWithSpread) {
        violations.push({
          ruleId: 'floks/selection-set-contract',
          filePath,
          line,
          message:
            '"onSelectionChange" emits a Set<string>. Do not convert it into an Array with Array.from() or [...ids] when storing selection state.',
        });
      }
    }
  }

  if (hasFloksGraph) {
    const setterArrayRe = /\bsetSelectedNodeIds\s*\(\s*(?:Array\.from\s*\(|\[)/g;
    let setterMatch;
    while ((setterMatch = setterArrayRe.exec(source)) !== null) {
      const line = lineNumberAt(source, setterMatch.index);
      const alreadyReported = violations.some(
        (v) => v.ruleId === 'floks/selection-set-contract' && v.line === line
      );
      if (!alreadyReported) {
        violations.push({
          ruleId: 'floks/selection-set-contract',
          filePath,
          line,
          message:
            'Do not pass an Array or Array.from(...) to setSelectedNodeIds in a Floks graph component; keep selection state as Set<string>.',
        });
      }
    }
  }

  return violations;
}

export function verifyFloksGraphContracts(rootDir = process.cwd()) {
  const absRoot = path.resolve(rootDir);
  const files = walkFiles(absRoot);
  const violations = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    if (!source.includes('FrnlEditableNodeGraph') && !source.includes('NodeGraphCanvas')) {
      continue;
    }
    const relPath = path.relative(absRoot, file).split(path.sep).join('/');
    violations.push(...checkFloksGraphContractSource(source, relPath));
  }
  return {
    ok: violations.length === 0,
    filesScanned: files.length,
    violations,
  };
}
