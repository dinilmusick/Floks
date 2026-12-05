'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { BaseBadge, BaseButton, BaseCard, BaseInput } from '@floks/ui';
import type { AikoAgentDefinition, AikoCapability, AikoKey, AikoRuntimeLike, EmbeddedAikoRuntime } from './AikoModule.js';

export function AgentWorkspace({ runtime, keyManager, workspaceId, className }: {
  runtime: EmbeddedAikoRuntime;
  keyManager?: AikoRuntimeLike;
  workspaceId: string;
  className?: string;
}) {
  const [agents, setAgents] = useState<AikoAgentDefinition[]>([]);
  const [capabilities, setCapabilities] = useState<AikoCapability[]>([]);
  const [keys, setKeys] = useState<AikoKey[]>([]);
  const [activeAgent, setActiveAgent] = useState<string>('');
  const [input, setInput] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [provider, setProvider] = useState(''); const [label, setLabel] = useState(''); const [secret, setSecret] = useState(''); const [group, setGroup] = useState('');
  const [customName, setCustomName] = useState('');
  const [customCapIds, setCustomCapIds] = useState<string[]>([]);
  const [customSpecId, setCustomSpecId] = useState('');

  const refresh = async () => {
    const [nextAgents, nextKeys, nextCaps] = await Promise.all([
      runtime.listAgents(),
      keyManager ? keyManager.listKeys() : Promise.resolve([]),
      runtime.listCapabilities ? runtime.listCapabilities() : Promise.resolve([]),
    ]);
    setAgents(nextAgents);
    setKeys(nextKeys);
    setCapabilities(nextCaps);
    if (!activeAgent && nextAgents[0]) setActiveAgent(nextAgents[0].id);
  };

  useEffect(() => { void refresh().catch(error => setMessage(error instanceof Error ? error.message : String(error))); }, [workspaceId, runtime]);

  const groups = useMemo(() => {
    const map = new Map<string, AikoAgentDefinition[]>();
    for (const agent of agents) {
      const key = agent.sourceKind ?? 'custom';
      const list = map.get(key) ?? [];
      list.push(agent);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [agents]);

  const execute = async () => {
    if (!activeAgent || !input.trim()) return;
    setBusy(true);
    try {
      setResult(JSON.stringify(await runtime.executeAgent(activeAgent, input), null, 2));
    } catch (error) {
      setResult(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const addKey = async () => {
    if (!keyManager?.addKey || !provider || !label || !secret) return;
    await keyManager.addKey({ providerId: provider, label, key: secret, emailGroup: group || undefined });
    setSecret('');
    await refresh();
  };

  const sync = async () => {
    if (!keyManager) return;
    setBusy(true);
    try {
      const response = await keyManager.syncFromAikoEngine();
      setMessage(response.message ?? ('Synced ' + response.synced + ' keys'));
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const createCustomAgent = async () => {
    if (!runtime.createCustomAgent || !customName.trim() || customCapIds.length === 0) return;
    setBusy(true);
    try {
      const created = await runtime.createCustomAgent(customName.trim(), customCapIds, customSpecId.trim() || undefined);
      setCustomName('');
      setCustomCapIds([]);
      setCustomSpecId('');
      await refresh();
      setActiveAgent(created.id);
      setMessage(`Created custom agent ${created.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const selectedAgent = agents.find(agent => agent.id === activeAgent);

  return (
    <div
      className={className}
      data-aiko-module="true"
      style={{
        display: 'grid',
        gridTemplateColumns: '300px 1fr',
        gridTemplateRows: '52px 1fr',
        height: '100%',
        minHeight: 500,
        backgroundColor: 'var(--skipo-bg, #16181d)',
        color: 'var(--skipo-text, #f1f5f9)',
        fontFamily: 'var(--skipo-font)',
      }}
    >
      <header
        style={{
          gridColumn: '1 / -1',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
          backgroundColor: 'var(--skipo-surface, rgba(26, 29, 36, 0.85))',
          borderBottom: '1px solid var(--skipo-border-color, #333)',
        }}
      >
        <strong style={{ fontSize: 13, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase' }}>AIKO</strong>
        <BaseBadge variant="neutral">{agents.length} agents</BaseBadge>
        {keyManager && (
          <BaseButton type="button" size="sm" variant="secondary" onClick={() => void sync()} disabled={busy}>
            Fetch from Aiko Engine
          </BaseButton>
        )}
        {message && (
          <span style={{ fontSize: 11, color: 'var(--skipo-text-muted, #8e95a5)', marginLeft: 'auto' }}>
            {message}
          </span>
        )}
      </header>

      <aside
        style={{
          overflow: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          backgroundColor: 'var(--skipo-surface, rgba(26, 29, 36, 0.85))',
          borderRight: '1px solid var(--skipo-border-color, #333)',
        }}
      >
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h4 style={{ margin: 0, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--skipo-text-muted, #8e95a5)' }}>
            Agents
          </h4>
          {groups.length === 0 && (
            <p style={{ margin: 0, fontSize: 11, color: 'var(--skipo-text-muted, #8e95a5)' }}>No agents available.</p>
          )}
          {groups.map(([groupName, list]) => (
            <section key={groupName} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--skipo-accent, #d4af37)', marginTop: 4 }}>
                {groupName}
              </strong>
              {list.map(agent => {
                const isActive = agent.id === activeAgent;
                return (
                  <BaseButton
                    key={agent.id}
                    type="button"
                    size="sm"
                    variant={isActive ? 'accent' : 'secondary'}
                    onClick={() => setActiveAgent(agent.id)}
                    style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left' }}
                  >
                    {agent.name} {agent.custom ? '(custom)' : ''}
                  </BaseButton>
                );
              })}
            </section>
          ))}
        </section>

        {runtime.createCustomAgent && (
          <BaseCard
            variant="surface"
            depth="sm"
            style={{
              padding: 12,
              border: '1px solid var(--skipo-border-color, #333)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <h5 style={{ margin: 0, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Create Custom Agent
            </h5>
            <BaseInput
              value={customName}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustomName(e.target.value)}
              placeholder="Agent name"
            />
            <BaseInput
              value={customSpecId}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustomSpecId(e.target.value)}
              placeholder="Optional Spec ID"
            />
            <div
              style={{
                maxHeight: 110,
                overflow: 'auto',
                fontSize: 11,
                padding: 6,
                border: '1px solid var(--skipo-border-color, #333)',
                borderRadius: 'var(--skipo-radius-sm, 6px)',
                backgroundColor: 'var(--skipo-bg, #16181d)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {capabilities.map(cap => (
                <label key={cap.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={customCapIds.includes(cap.id)}
                    onChange={e => {
                      setCustomCapIds(prev => e.target.checked ? [...prev, cap.id] : prev.filter(id => id !== cap.id));
                    }}
                  />
                  <span>{cap.name}</span>
                </label>
              ))}
            </div>
            <BaseButton
              type="button"
              size="sm"
              variant="accent"
              onClick={() => void createCustomAgent()}
              disabled={busy || !customName.trim() || customCapIds.length === 0}
            >
              Create Custom Agent
            </BaseButton>
          </BaseCard>
        )}

        {keyManager && (
          <BaseCard
            variant="surface"
            depth="sm"
            style={{
              padding: 12,
              border: '1px solid var(--skipo-border-color, #333)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <h4 style={{ margin: 0, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              API Keys
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <BaseInput value={provider} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setProvider(event.target.value)} placeholder="Provider" />
              <BaseInput value={label} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setLabel(event.target.value)} placeholder="Label" />
              <BaseInput value={group} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setGroup(event.target.value)} placeholder="Email group" />
              <BaseInput value={secret} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setSecret(event.target.value)} placeholder="API key" type="password" />
              <BaseButton type="button" size="sm" variant="secondary" onClick={() => void addKey()}>
                Add key
              </BaseButton>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              {keys.map(key => (
                <div
                  key={key.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    fontSize: 11,
                    backgroundColor: 'var(--skipo-bg, #16181d)',
                    border: '1px solid var(--skipo-border-color, #333)',
                    borderRadius: 'var(--skipo-radius-sm, 6px)',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {key.providerId}: {key.label} {key.isActive ? '(active)' : ''}
                  </span>
                  <BaseButton type="button" size="sm" variant="secondary" onClick={() => void keyManager.rotateKey(key.providerId)}>
                    Rotate
                  </BaseButton>
                </div>
              ))}
            </div>
          </BaseCard>
        )}
      </aside>

      <main style={{ padding: 20, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
        {selectedAgent ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--skipo-border-color, #333)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--skipo-text)' }}>{selectedAgent.name}</h3>
                {selectedAgent.description && (
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--skipo-text-muted, #8e95a5)' }}>{selectedAgent.description}</p>
                )}
              </div>
              <BaseBadge variant="neutral">{selectedAgent.agentType}</BaseBadge>
            </div>
            <pre
              style={{
                margin: 0,
                padding: 12,
                fontSize: 11,
                fontFamily: 'var(--skipo-font-mono)',
                backgroundColor: 'var(--skipo-surface, rgba(26, 29, 36, 0.85))',
                border: '1px solid var(--skipo-border-color, #333)',
                borderRadius: 'var(--skipo-radius-sm, 6px)',
                overflow: 'auto',
                maxHeight: 200,
              }}
            >
              {JSON.stringify(selectedAgent.intelligenceSpec, null, 2)}
            </pre>
            <textarea
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="Describe what you want the agent to do"
              rows={5}
              style={{
                width: '100%',
                padding: 10,
                fontSize: 12,
                fontFamily: 'var(--skipo-font-mono)',
                color: 'var(--skipo-text, #f1f5f9)',
                backgroundColor: 'var(--skipo-bg, #16181d)',
                border: '1px solid var(--skipo-border-color, #333)',
                borderRadius: 'var(--skipo-radius-sm, 6px)',
                resize: 'vertical',
              }}
            />
            <div>
              <BaseButton type="button" variant="accent" onClick={() => void execute()} disabled={busy || !input.trim()}>
                Execute
              </BaseButton>
            </div>
            {result && (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  fontSize: 12,
                  fontFamily: 'var(--skipo-font-mono)',
                  whiteSpace: 'pre-wrap',
                  backgroundColor: 'var(--skipo-surface, rgba(26, 29, 36, 0.85))',
                  border: '1px solid var(--skipo-border-color, #333)',
                  borderRadius: 'var(--skipo-radius-sm, 6px)',
                  overflow: 'auto',
                }}
              >
                {result}
              </pre>
            )}
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--skipo-text-muted, #8e95a5)' }}>No Aiko agent selected.</p>
        )}
      </main>
    </div>
  );
}
