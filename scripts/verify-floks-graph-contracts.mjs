#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.turbo', 'coverage', 'api']);
const GRAPH_COMPONENT_RE = /<\s*(?:FrnlEditableNodeGraph|NodeGraphCanvas)\b/g;
const BUTTON_TAG_RE = /<\s*(button|BaseButton|frnlButton|IconOnlyButton)\b/g;
const TEST_FILE_RE = /\.(?:test|spec)\.[jt]sx?$/;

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

function hasTruthyBooleanProp(tagText, propName) {
  const exprProp = extractJsxPropExpression(tagText, propName);
  if (exprProp) {
    return exprProp.expr !== 'false';
  }
  const bareRe = new RegExp(`\\b${propName}(?=\\s|/?>)`);
  return bareRe.test(tagText);
}

function extractJsxChildren(source, childrenStart, tagName) {
  const openRe = new RegExp(`<\\s*${tagName}\\b`);
  const closeRe = new RegExp(`</\\s*${tagName}\\s*>`);
  let depth = 1;
  let i = childrenStart;
  let braceDepth = 0;
  let quote = null;
  let escaped = false;

  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (braceDepth > 0) {
      if (ch === "'" || ch === '"' || ch === '`') quote = ch;
      else if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
      i += 1;
      continue;
    }
    if (ch === '{') {
      braceDepth = 1;
      i += 1;
      continue;
    }
    if (ch === '<') {
      const rest = source.slice(i);
      const closeMatch = closeRe.exec(rest);
      if (closeMatch && closeMatch.index === 0) {
        depth -= 1;
        if (depth === 0) {
          return source.slice(childrenStart, i);
        }
        i += closeMatch[0].length;
        continue;
      }
      const openMatch = openRe.exec(rest);
      if (openMatch && openMatch.index === 0) {
        const nestedTag = extractOpeningTag(source, i);
        if (!nestedTag.endsWith('/>')) {
          depth += 1;
        }
        i += nestedTag.length;
        continue;
      }
    }
    i += 1;
  }
  return '';
}

function extractInlineButtonText(childrenSource) {
  if (!childrenSource || !childrenSource.trim()) return '';
  // Remove JSX comments {/* ... */}
  let cleaned = childrenSource.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  // Extract text from JSX expressions {...} when they are string literals or non-icon expressions
  let out = '';
  let i = 0;
  while (i < cleaned.length) {
    if (cleaned[i] === '{') {
      let depth = 1;
      let j = i + 1;
      let quote = null;
      let escaped = false;
      while (j < cleaned.length && depth > 0) {
        const ch = cleaned[j];
        if (quote) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === quote) quote = null;
        } else if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
        }
        j += 1;
      }
      const inner = cleaned.slice(i + 1, j - 1).trim();
      const strMatch = inner.match(/^(['"`])([\s\S]*)\1$/);
      if (strMatch) {
        out += ` ${strMatch[2]} `;
      } else if (inner && !inner.includes('<') && !/\bicon\b/i.test(inner)) {
        out += ` {${inner}} `;
      }
      i = j;
      continue;
    }
    out += cleaned[i];
    i += 1;
  }
  // Strip SVG / icon tags and HTML tags while keeping inner text of span/strong/etc.
  out = out.replace(/<\s*(?:svg|img)\b[\s\S]*?(?:\/>|<\/\s*(?:svg|img)\s*>)/gi, ' ');
  out = out.replace(/<[^>]+>/g, ' ');
  return out.replace(/\s+/g, ' ').trim();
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

export function checkFloksButtonContractSource(source, filePath) {
  const violations = [];
  const warnings = [];
  const normalizedPath = filePath.replace(/\\/g, '/');

  if (
    TEST_FILE_RE.test(normalizedPath) ||
    normalizedPath.includes('packages/ui/src/components/base/') ||
    normalizedPath.includes('packages/ui/src/frnl/')
  ) {
    return { violations, warnings };
  }

  BUTTON_TAG_RE.lastIndex = 0;
  let match;
  while ((match = BUTTON_TAG_RE.exec(source)) !== null) {
    const tagName = match[1];
    const tagStart = match.index;
    const tagText = extractOpeningTag(source, tagStart);
    const line = lineNumberAt(source, tagStart);

    if (tagName === 'button') {
      violations.push({
        ruleId: 'floks/raw-html-button',
        filePath,
        line,
        message:
          'Raw <button> element is forbidden in app UI. Use <BaseButton> or <frnlButton> from @ultrst-armada/floks/ui so labels route to the bottom bar.',
      });
      continue;
    }

    const hasOverride = hasTruthyBooleanProp(tagText, 'allowTextLabel');
    if (hasOverride) {
      warnings.push({
        ruleId: 'floks/button-text-label-override',
        filePath,
        line,
        message:
          `Text-label override (allowTextLabel) on <${tagName}>; standard Floks/Skipo buttons must be icon-only with labels routed to the bottom bar.`,
      });
      continue;
    }

    if (!tagText.endsWith('/>')) {
      const childrenSource = extractJsxChildren(source, tagStart + tagText.length, tagName);
      const inlineText = extractInlineButtonText(childrenSource);
      if (inlineText) {
        violations.push({
          ruleId: 'floks/button-inline-text-forbidden',
          filePath,
          line,
          message:
            `Inline text "${inlineText}" on <${tagName}> without allowTextLabel. Move the text to the "label" prop (routed to the bottom bar) and provide an "icon" prop.`,
        });
      }
    }
  }

  return { violations, warnings };
}

const GRAPH_TOOLBAR_TAG_RE = /<\s*GraphToolbar\b/g;
const FLOATING_OVERLAY_STYLE_RE = /style\s*=\s*\{\{[^}]*position\s*:\s*['"](?:absolute|fixed)['"][^}]*\btop\s*:/g;
const FLOATING_OVERLAY_TAILWIND_RE = /className\s*=\s*['"][^'"]*\b(?:absolute|fixed)\b[^'"]*\btop-[^'"]*['"]/g;
const EXTERNAL_NODE_CONTROL_RE = /<\s*MidiInputControls\b|Decrease\s+(?:selector|multiplexer)|Increase\s+(?:selector|multiplexer)/g;

export function checkFloksNodeGraphControlsSource(source, filePath) {
  const violations = [];
  const warnings = [];
  const normalizedPath = filePath.replace(/\\/g, '/');

  if (
    TEST_FILE_RE.test(normalizedPath) ||
    normalizedPath.includes('packages/canvas-ui/src/')
  ) {
    return { violations, warnings };
  }

  GRAPH_TOOLBAR_TAG_RE.lastIndex = 0;
  let toolbarMatch;
  while ((toolbarMatch = GRAPH_TOOLBAR_TAG_RE.exec(source)) !== null) {
    const tagStart = toolbarMatch.index;
    const tagText = extractOpeningTag(source, tagStart);
    const line = lineNumberAt(source, tagStart);
    if (hasTruthyBooleanProp(tagText, 'allowLegacyFloatingToolbar')) {
      warnings.push({
        ruleId: 'floks/node-graph-floating-toolbar-override',
        filePath,
        line,
        message:
          'Legacy floating <GraphToolbar allowLegacyFloatingToolbar> is deprecated. Move node controls into FrnlEditableNodeGraph renderNodeDetails.',
      });
    } else {
      violations.push({
        ruleId: 'floks/node-graph-floating-toolbar-forbidden',
        filePath,
        line,
        message:
          'Floating <GraphToolbar> is forbidden on node graphs. Move all individual node controls into FrnlEditableNodeGraph renderNodeDetails.',
      });
    }
  }

  const hasGraph = /<\s*(?:FrnlEditableNodeGraph|NodeGraphCanvas)\b/.test(source);
  if (hasGraph) {
    FLOATING_OVERLAY_STYLE_RE.lastIndex = 0;
    let overlayMatch;
    while ((overlayMatch = FLOATING_OVERLAY_STYLE_RE.exec(source)) !== null) {
      violations.push({
        ruleId: 'floks/node-graph-floating-toolbar-forbidden',
        filePath,
        line: lineNumberAt(source, overlayMatch.index),
        message:
          'Floating top overlay toolbar over a node graph is forbidden. Place node controls inside FrnlEditableNodeGraph renderNodeDetails.',
      });
    }

    FLOATING_OVERLAY_TAILWIND_RE.lastIndex = 0;
    let twMatch;
    while ((twMatch = FLOATING_OVERLAY_TAILWIND_RE.exec(source)) !== null) {
      violations.push({
        ruleId: 'floks/node-graph-floating-toolbar-forbidden',
        filePath,
        line: lineNumberAt(source, twMatch.index),
        message:
          'Floating top overlay toolbar over a node graph is forbidden. Place node controls inside FrnlEditableNodeGraph renderNodeDetails.',
      });
    }

    EXTERNAL_NODE_CONTROL_RE.lastIndex = 0;
    let extMatch;
    while ((extMatch = EXTERNAL_NODE_CONTROL_RE.exec(source)) !== null) {
      warnings.push({
        ruleId: 'floks/node-graph-external-controls-warning',
        filePath,
        line: lineNumberAt(source, extMatch.index),
        message:
          'Node-specific controls or MIDI device toolbars must not be placed on node graph toolbars. Put individual node controls inside renderNodeDetails and MIDI device setup in the Sounds section.',
      });
    }
  }

  return { violations, warnings };
}

export function verifyFloksGraphContracts(rootDir = process.cwd()) {
  const absRoot = path.resolve(rootDir);
  const files = walkFiles(absRoot);
  const violations = [];
  const warnings = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(absRoot, file).split(path.sep).join('/');
    if (source.includes('FrnlEditableNodeGraph') || source.includes('NodeGraphCanvas') || source.includes('GraphToolbar')) {
      if (source.includes('FrnlEditableNodeGraph') || source.includes('NodeGraphCanvas')) {
        violations.push(...checkFloksGraphContractSource(source, relPath));
      }
      const controlsCheck = checkFloksNodeGraphControlsSource(source, relPath);
      violations.push(...controlsCheck.violations);
      warnings.push(...controlsCheck.warnings);
    }
    if (
      source.includes('<button') ||
      source.includes('<BaseButton') ||
      source.includes('<frnlButton') ||
      source.includes('<IconOnlyButton')
    ) {
      const buttonCheck = checkFloksButtonContractSource(source, relPath);
      violations.push(...buttonCheck.violations);
      warnings.push(...buttonCheck.warnings);
    }
  }
  return {
    ok: violations.length === 0,
    filesScanned: files.length,
    violations,
    warnings,
  };
}
