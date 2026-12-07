'use client';
import React, { useRef, useState } from 'react';
import type { Transform } from './types.js';

interface CanvasViewportProps {
  children: React.ReactNode;
  transform: Transform;
  onChange: (t: Transform) => void;
  minZoom?: number;
  maxZoom?: number;
}

export function CanvasViewport({
  children,
  transform,
  onChange,
  minZoom = 0.1,
  maxZoom = 5
}: CanvasViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ distance: number; midX: number; midY: number; transform: Transform } | null>(null);
  const singleTouchRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const lastTouchTimeRef = useRef(0);

  const isTouchLike = (e: React.PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';
  const recentlyTouched = () => Date.now() - lastTouchTimeRef.current < 450;

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!containerRef.current) return;

    const zoomDelta = e.deltaY * -0.001;
    let newScale = transform.scale + zoomDelta;
    newScale = Math.max(minZoom, Math.min(maxZoom, newScale));

    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const graphX = (mouseX - transform.x) / transform.scale;
    const graphY = (mouseY - transform.y) / transform.scale;

    const x = mouseX - graphX * newScale;
    const y = mouseY - graphY * newScale;

    onChange({ x, y, scale: newScale });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isTouchLike(e)) return;
    lastTouchTimeRef.current = Date.now();
    touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { containerRef.current?.setPointerCapture(e.pointerId); } catch {}

    if (touchPointersRef.current.size === 2) {
      const [p1, p2] = Array.from(touchPointersRef.current.values());
      const rect = containerRef.current?.getBoundingClientRect();
      pinchRef.current = {
        distance: Math.max(1, Math.hypot(p2!.x - p1!.x, p2!.y - p1!.y)),
        midX: ((p1!.x + p2!.x) / 2) - (rect?.left ?? 0),
        midY: ((p1!.y + p2!.y) / 2) - (rect?.top ?? 0),
        transform: { ...transform },
      };
      singleTouchRef.current = null;
      return;
    }

    if (touchPointersRef.current.size === 1) {
      singleTouchRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isTouchLike(e) || !touchPointersRef.current.has(e.pointerId)) return;
    lastTouchTimeRef.current = Date.now();
    touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (touchPointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = Array.from(touchPointersRef.current.values());
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = ((p1!.x + p2!.x) / 2) - (rect?.left ?? 0);
      const midY = ((p1!.y + p2!.y) / 2) - (rect?.top ?? 0);
      const distance = Math.max(1, Math.hypot(p2!.x - p1!.x, p2!.y - p1!.y));
      const initial = pinchRef.current;
      const newScale = Math.max(minZoom, Math.min(maxZoom, initial.transform.scale * (distance / initial.distance)));
      const graphX = (initial.midX - initial.transform.x) / initial.transform.scale;
      const graphY = (initial.midY - initial.transform.y) / initial.transform.scale;
      onChange({
        x: midX - graphX * newScale,
        y: midY - graphY * newScale,
        scale: newScale,
      });
      return;
    }

    if (singleTouchRef.current && singleTouchRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - singleTouchRef.current.x;
      const dy = e.clientY - singleTouchRef.current.y;
      singleTouchRef.current.x = e.clientX;
      singleTouchRef.current.y = e.clientY;
      onChange({
        ...transform,
        x: transform.x + dx,
        y: transform.y + dy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isTouchLike(e)) return;
    lastTouchTimeRef.current = Date.now();
    touchPointersRef.current.delete(e.pointerId);
    try { containerRef.current?.releasePointerCapture(e.pointerId); } catch {}
    if (touchPointersRef.current.size < 2) pinchRef.current = null;
    if (singleTouchRef.current?.pointerId === e.pointerId) singleTouchRef.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (recentlyTouched()) return;
    if (e.button === 1 || (e.button === 0 && (e.altKey || e.metaKey))) {
      setIsPanning(true);
      e.preventDefault();
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (recentlyTouched()) return;
    if (isPanning) {
      onChange({
        ...transform,
        x: transform.x + e.movementX,
        y: transform.y + e.movementY,
      });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        position: 'relative',
        touchAction: 'none',
        overscrollBehavior: 'contain',
      }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        transformOrigin: '0 0',
        transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
        willChange: 'transform'
      }}>
        {children}
      </div>
    </div>
  );
}
