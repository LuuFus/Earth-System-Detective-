// A grip on the edge of a panel or a card that changes its width: drag it, or focus it and use the
// arrow keys (Shift for bigger steps, Home and End for the narrowest and widest). The width is
// remembered for next time; a double click puts the default back. The width is also set as a CSS
// variable (`--<name>-w`) on the page's host, so what stands beside the panel moves with it.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

type Props = {
  /** Where the width is remembered, and the CSS variable's name. */
  name: string;
  /** The edge it sits on: a panel on the right of the page grows to the left. */
  edge: 'left' | 'right';
  min: number;
  /** The widest, as a share of the window. */
  maxShare?: number;
  label: string;
  /** The element the variable is set on (closest ancestor matching), so siblings can follow. */
  host?: string;
};

const key = (name: string) => `esd-width-${name}`;

function stored(name: string): number | null {
  try {
    const v = Number(localStorage.getItem(key(name)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function Resizer({ name, edge, min, maxShare = 0.6, label, host }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(() => stored(name));
  const [dragging, setDragging] = useState(false);
  const max = () => Math.max(min, Math.round(window.innerWidth * maxShare));
  const clamp = (w: number) => Math.round(Math.min(max(), Math.max(min, w)));

  // The width on the panel itself, and as a variable where its neighbours can read it.
  useLayoutEffect(() => {
    const panel = ref.current?.parentElement;
    if (!panel) return;
    const at = (host && panel.closest<HTMLElement>(host)) || null;
    if (width === null) {
      panel.style.removeProperty('width');
      at?.style.removeProperty(`--${name}-w`);
      return;
    }
    const w = clamp(width);
    panel.style.width = `${w}px`;
    at?.style.setProperty(`--${name}-w`, `${w}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, name, host]);
  // Remembered once the drag ends, not on every step of it.
  useEffect(() => {
    if (dragging) return;
    try {
      if (width === null) localStorage.removeItem(key(name));
      else localStorage.setItem(key(name), String(width));
    } catch {
      // Private mode: the width just is not remembered.
    }
  }, [width, dragging, name]);

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const panel = handle.parentElement!;
    const x0 = e.clientX;
    const w0 = panel.getBoundingClientRect().width;
    handle.setPointerCapture(e.pointerId);
    setDragging(true);
    panel.classList.add('is-resizing');
    const move = (ev: PointerEvent) => setWidth(clamp(edge === 'left' ? w0 + x0 - ev.clientX : w0 + ev.clientX - x0));
    const up = () => {
      setDragging(false);
      panel.classList.remove('is-resizing');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const now = e.currentTarget.parentElement!.getBoundingClientRect().width;
    const step = e.shiftKey ? 80 : 32;
    const grow = edge === 'left' ? 'ArrowLeft' : 'ArrowRight';
    const shrink = edge === 'left' ? 'ArrowRight' : 'ArrowLeft';
    const next = e.key === grow ? now + step : e.key === shrink ? now - step : e.key === 'Home' ? min : e.key === 'End' ? max() : null;
    if (next === null) return;
    e.preventDefault();
    setWidth(clamp(next));
  };

  return (
    <div
      ref={ref}
      className={`resizer resizer--${edge}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={label}
      tabIndex={0}
      onPointerDown={startDrag}
      onKeyDown={onKey}
      onDoubleClick={() => setWidth(null)}
    />
  );
}
