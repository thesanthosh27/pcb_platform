'use client';
import { useEffect } from 'react';

const EDITABLE_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="number"], input[type="password"], input:not([type]), textarea, select, [contenteditable="true"], iframe';

const INTERACTIVE_SELECTOR =
  'a, button, summary, label[for], [role="button"], input[type="checkbox"], input[type="radio"], input[type="range"], .dir-row, [data-interactive]';

export default function CustomCursor() {
  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || prefersReducedMotion) return;

    document.documentElement.classList.add('has-custom-cursor');
    const cursor = document.createElement('div');
    cursor.id = 'ssq-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML =
      '<svg width="20" height="22" viewBox="0 0 22 24" fill="none"><path d="M2 2L19 10.5L11.5 12.8L8.5 20.5L2 2Z"/></svg>';
    document.body.appendChild(cursor);

    let tx = 0;
    let ty = 0;
    let rafId: number | null = null;

    const render = () => {
      cursor.style.transform = `translate3d(${tx - 2}px, ${ty - 2}px, 0)`;
      rafId = null;
    };

    const updateStateFromTarget = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      const overEditable = Boolean(el && el.closest(EDITABLE_SELECTOR));
      cursor.classList.toggle('is-visible', !overEditable);
      const interactive = !overEditable && Boolean(el && el.closest(INTERACTIVE_SELECTOR));
      cursor.classList.toggle('is-hovering', interactive);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      tx = e.clientX;
      ty = e.clientY;
      updateStateFromTarget(e.target);
      if (rafId === null) rafId = window.requestAnimationFrame(render);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      updateStateFromTarget(e.target);
    };

    const hideCursor = () => {
      cursor.classList.remove('is-visible', 'is-hovering', 'is-pressed');
    };

    const onDown = () => cursor.classList.add('is-pressed');
    const onUp = () => cursor.classList.remove('is-pressed');
    const onVisibilityChange = () => {
      if (document.hidden) hideCursor();
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.documentElement.addEventListener('mouseleave', hideCursor);
    document.documentElement.addEventListener('pointerleave', hideCursor);
    window.addEventListener('blur', hideCursor);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerup', onUp);

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerover', onPointerOver);
      document.documentElement.removeEventListener('mouseleave', hideCursor);
      document.documentElement.removeEventListener('pointerleave', hideCursor);
      window.removeEventListener('blur', hideCursor);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      cursor.remove();
    };
  }, []);

  return null;
}
