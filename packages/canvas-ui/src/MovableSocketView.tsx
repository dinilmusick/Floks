'use client';
import type React from 'react';
import { useState, useRef } from 'react';
import type { Socket } from '@floks/contracts';
import { getBeamPoints } from '@floks/contracts';

export interface MovableSocketViewProps {
  key?: React.Key;
  nodeId: string;
  socket: Socket;
  isRight?: boolean;
  topOffset?: number;
  onMouseDown?: (e: React.MouseEvent, nodeId: string, socketId: string, type: 'input' | 'output') => void;
  onMouseUp?: (e: React.MouseEvent, nodeId: string, socketId: string, type: 'input' | 'output') => void;
  onPointerDown?: (e: React.PointerEvent, nodeId: string, socketId: string, type: 'input' | 'output') => void;
  onPointerUp?: (e: React.PointerEvent, nodeId: string, socketId: string, type: 'input' | 'output') => void;
  onSocketNudgeChange?: (nodeId: string, socketId: string, nudge: { x: number; y: number }) => void;
  signalTelemetryEnabled?: boolean;
  telemetry?: {
    audioMonoLevel?: number;
    audioStereoLevels?: { left: number; right: number };
    midi?: { active: boolean; velocity: number; note: number };
    trigger?: { active: boolean; intensity: number };
    osc?: { active: boolean; value: number; phase: number };
    gain?: { db: number; formatted: string; color: string };
    signalType?: string;
    value?: unknown;
    formatted?: string;
    active?: boolean;
    color?: string;
  };
}

const SIGNAL_COLORS: Record<string, string> = {
  trigger: '#fb923c',
  midi: '#ec4899',
  midi_stream: '#ec4899',
  midi_packet: '#f43f5e',
  audio: '#00ffff',
  audio_mono: '#38bdf8',
  audio_stereo: '#00ffff',
  audio_packet: '#818cf8',
  curve: '#10b981',
  curve_stream: '#10b981',
  curve_packet: '#34d399',
  string: '#e879f9',
  number: '#22c55e',
  boolean: '#ef4444',
  bool: '#ef4444',
  object: '#60a5fa',
  array: '#14b8a6',
};

function formatSignalReading(telemetry?: MovableSocketViewProps['telemetry']): string {
  if (!telemetry) return '';
  if (telemetry.formatted) return telemetry.formatted;
  if (telemetry.midi?.active) return `MIDI ${telemetry.midi.note}`;
  if (telemetry.gain?.formatted) return telemetry.gain.formatted;
  if (telemetry.trigger?.active) return 'TRIG';
  if (telemetry.osc?.active) return telemetry.osc.value.toFixed(2);
  if (telemetry.audioStereoLevels) {
    return `${Math.round(Math.max(telemetry.audioStereoLevels.left, telemetry.audioStereoLevels.right) * 100)}%`;
  }
  if (typeof telemetry.audioMonoLevel === 'number' && telemetry.audioMonoLevel > 0) {
    return `${Math.round(telemetry.audioMonoLevel * 100)}%`;
  }
  if (telemetry.value !== undefined && telemetry.value !== null && telemetry.value !== '') {
    if (typeof telemetry.value === 'string') {
      return telemetry.value.length > 14 ? `${telemetry.value.slice(0, 13)}…` : telemetry.value;
    }
    if (typeof telemetry.value === 'number' || typeof telemetry.value === 'boolean') {
      return String(telemetry.value);
    }
    try {
      const json = JSON.stringify(telemetry.value);
      return json.length > 16 ? `${json.slice(0, 15)}…` : json;
    } catch {
      return '[obj]';
    }
  }
  return '';
}

export function MovableSocketView({
  nodeId,
  socket,
  isRight = false,
  topOffset = 50,
  onMouseDown,
  onMouseUp,
  onPointerDown,
  onPointerUp,
  onSocketNudgeChange,
  signalTelemetryEnabled,
  telemetry
}: MovableSocketViewProps) {
  const [isHovered, setIsHovered] = useState(false);
  const isDraggingGizmo = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, origX: 0, origY: 0 });

  const nudge = socket.offset ?? { x: 0, y: 0 };
  const isDisplaced = nudge.x !== 0 || nudge.y !== 0;
  const sigKey = String(telemetry?.signalType || socket.signalType || socket.dataType || '').toLowerCase();
  const themeColor = telemetry?.color || SIGNAL_COLORS[sigKey] || (isRight ? 'var(--skipo-accent, #61afef)' : '#98c379');
  const beamPoints = isDisplaced ? getBeamPoints(nudge, 6, 1.5) : '';
  const readingText = formatSignalReading(telemetry);
  const typeTag = socket.dataType || socket.signalType || '';
  const directionLabel = isRight ? 'Output' : 'Input';
  const showInlineTelemetry = signalTelemetryEnabled ?? Boolean(telemetry);
  const inlineTelemetryText = showInlineTelemetry
    ? (telemetry?.gain?.formatted || (telemetry?.midi?.active ? `M${telemetry.midi.note}` : ''))
    : '';
  const inlineTelemetryColor = telemetry?.gain?.color ?? (telemetry?.midi?.active ? '#ec4899' : themeColor);
  const socketDisplayName = socket.label || socket.id;
  const inspectionLabel = `${directionLabel}: ${socketDisplayName}${typeTag ? ` (${typeTag})` : ''}${readingText ? ` [${readingText}]` : ''}${isDisplaced ? ` [Nudge: x:${nudge.x}, y:${nudge.y}]` : ''}`;
  const inspectionDescription = `${socketDisplayName} — ${directionLabel} socket${typeTag ? ` (${typeTag})` : ''}${readingText ? ` • Live: ${readingText}` : ''}`;

  const handleGizmoPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingGizmo.current = true;
    dragStart.current = { x: e.clientX, y: e.clientY, origX: nudge.x, origY: nudge.y };

    const handlePointerMove = (ev: PointerEvent) => {
      if (!isDraggingGizmo.current) return;
      const updated = {
        x: Math.round(dragStart.current.origX + (ev.clientX - dragStart.current.x)),
        y: Math.round(dragStart.current.origY + (ev.clientY - dragStart.current.y))
      };
      onSocketNudgeChange?.(nodeId, socket.id, updated);
    };

    const handlePointerUpDoc = () => {
      isDraggingGizmo.current = false;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUpDoc);
      window.removeEventListener('pointercancel', handlePointerUpDoc);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUpDoc);
    window.addEventListener('pointercancel', handlePointerUpDoc);
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: isRight ? '100%' : '0',
        top: `${topOffset}px`,
        transform: 'translate(-50%, -50%)',
        zIndex: 10,
        userSelect: 'none'
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Tapered Energy Beam Tether */}
      {isDisplaced && (
        <svg
          style={{
            position: 'absolute',
            left: nudge.x + 6,
            top: nudge.y + 6,
            overflow: 'visible',
            pointerEvents: 'none',
            zIndex: 1
          }}
        >
          <polygon points={beamPoints} fill={themeColor} opacity={0.5} />
          <polygon points={beamPoints} fill="#ffffff" opacity={0.8} transform="scale(0.5)" />
        </svg>
      )}

      {/* Socket Handle with expanded 36px touch hit target — zero permanent in-canvas label pill */}
      <div
        data-floks-socket-node={nodeId}
        data-floks-socket-id={socket.id}
        data-floks-socket-type={isRight ? 'output' : 'input'}
        data-skipo-tip={inspectionLabel}
        data-label={inspectionLabel}
        data-description={inspectionDescription}
        aria-label={inspectionLabel}
        tabIndex={0}
        style={{
          position: 'absolute',
          left: nudge.x - 18,
          top: nudge.y - 18,
          width: '36px',
          height: '36px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'crosshair',
          touchAction: 'none',
          zIndex: 4,
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch' || e.pointerType === 'pen') {
            e.stopPropagation();
            onPointerDown?.(e, nodeId, socket.id, isRight ? 'output' : 'input');
          }
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch' || e.pointerType === 'pen') {
            e.stopPropagation();
            onPointerUp?.(e, nodeId, socket.id, isRight ? 'output' : 'input');
          }
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          onMouseDown?.(e, nodeId, socket.id, isRight ? 'output' : 'input');
        }}
        onMouseUp={(e) => {
          e.stopPropagation();
          onMouseUp?.(e, nodeId, socket.id, isRight ? 'output' : 'input');
        }}
      >
        <div
          style={{
            width: inlineTelemetryText ? '24px' : '12px',
            height: inlineTelemetryText ? '24px' : '12px',
            borderRadius: '50%',
            backgroundColor: inlineTelemetryText ? 'rgba(15, 23, 42, 0.72)' : themeColor,
            border: `2px solid ${inlineTelemetryText ? inlineTelemetryColor : 'var(--skipo-surface, #222)'}`,
            boxShadow: isHovered ? `0 0 8px ${inlineTelemetryColor}` : '0 2px 4px rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            transition: 'box-shadow 0.15s ease',
          }}
        >
          {inlineTelemetryText && (
            <span
              style={{
                color: inlineTelemetryColor,
                fontSize: '7px',
                fontWeight: 900,
                fontFamily: 'monospace',
                lineHeight: 1,
                letterSpacing: '-0.04em',
              }}
            >
              {inlineTelemetryText}
            </span>
          )}
        </div>
      </div>

      {/* 4-Way Move Gizmo to displace handle without moving node body */}
      {isHovered && (
        <div
          data-skipo-tip="Drag gizmo to move handle without moving node"
          aria-label="Drag gizmo to move handle without moving node"
          style={{
            position: 'absolute',
            left: nudge.x + (isRight ? 10 : -22),
            top: nudge.y - 7,
            width: '20px',
            height: '20px',
            borderRadius: '3px',
            backgroundColor: 'var(--skipo-surface, #222)',
            border: '1px solid var(--skipo-accent, #d4af37)',
            cursor: 'grab',
            touchAction: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 6
          }}
          onPointerDown={handleGizmoPointerDown}
        >
          <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="var(--skipo-accent, #d4af37)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="5 9 2 12 5 15" /><polyline points="9 5 12 2 15 5" /><polyline points="15 19 12 22 9 19" /><polyline points="19 9 22 12 19 15" />
            <line x1="2" y1="12" x2="22" y2="12" /><line x1="12" y1="2" x2="12" y2="22" />
          </svg>
        </div>
      )}
    </div>
  );
}
