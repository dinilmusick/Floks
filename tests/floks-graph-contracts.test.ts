import { describe, expect, it } from 'vitest';
import { checkFloksGraphContractSource } from '../scripts/verify-floks-graph-contracts.mjs';

describe('floks-check static graph contract verifier', () => {
  it('flags Array.from(ids) conversion inside onSelectionChange (KONE regression)', () => {
    const src = `
      <FrnlEditableNodeGraph
        nodes={nodes}
        edges={edges}
        selectedNodeIds={selectedNodeIds}
        onSelectionChange={(ids) => setSelectedNodeIds(Array.from(ids))}
      />
    `;
    const violations = checkFloksGraphContractSource(src, 'src/Workspace.tsx');
    expect(violations.some((v: any) => v.ruleId === 'floks/selection-set-contract')).toBe(true);
  });

  it('flags spread-to-array conversion [...ids] inside onSelectionChange', () => {
    const src = `
      <NodeGraphCanvas
        nodes={nodes}
        edges={edges}
        selectedNodeIds={selectedNodeIds}
        onSelectionChange={(ids) => setSelectedNodeIds([...ids])}
      />
    `;
    const violations = checkFloksGraphContractSource(src, 'src/Canvas.tsx');
    expect(violations.some((v: any) => v.ruleId === 'floks/selection-set-contract')).toBe(true);
  });

  it('flags type escapes (as any / as unknown as) and array expressions in selectedNodeIds', () => {
    const src = `
      <FrnlEditableNodeGraph
        nodes={nodes}
        edges={edges}
        selectedNodeIds={['n1'] as any}
      />
    `;
    const violations = checkFloksGraphContractSource(src, 'src/Unsafe.tsx');
    const rules = new Set(violations.map((v: any) => v.ruleId));
    expect(rules.has('floks/selection-prop-type-escape')).toBe(true);
    expect(rules.has('floks/selection-set-contract')).toBe(true);
  });

  it('passes valid Set<string> selection state usage', () => {
    const src = `
      const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(() => new Set());
      return (
        <FrnlEditableNodeGraph
          nodes={nodes}
          edges={edges}
          selectedNodeIds={selectedNodeIds}
          onSelectionChange={(ids) => setSelectedNodeIds(new Set(ids))}
        />
      );
    `;
    const violations = checkFloksGraphContractSource(src, 'src/Valid.tsx');
    expect(violations).toEqual([]);
  });
});
