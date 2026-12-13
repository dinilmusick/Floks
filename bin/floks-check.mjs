#!/usr/bin/env node
import { verifyFloksGraphContracts } from '../scripts/verify-floks-graph-contracts.mjs';

const targetDir = process.argv[2] || process.cwd();
const result = verifyFloksGraphContracts(targetDir);

for (const w of result.warnings ?? []) {
  console.warn(`[WARN] ${w.ruleId} ${w.filePath}:${w.line} — ${w.message}`);
}

if (!result.ok) {
  for (const v of result.violations) {
    console.error(`[ERROR] ${v.ruleId} ${v.filePath}:${v.line} — ${v.message}`);
  }
  process.exit(1);
}

const warningCount = result.warnings?.length ?? 0;
console.log(
  `floks-check: verified ${result.filesScanned} source files with 0 contract violations (${warningCount} warning(s)).`
);
